// The single owner of the Feishu bot binding. One bot per DSH home: binding a
// new one replaces the old. Consumers get capabilities, not the secret, except
// the long-connection client (sdkBinding), which the Feishu SDK cannot run without.
import { randomUUID, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { FeishuError, createSender } from './feishu-api.mjs';
import { validCreds, creds, readLegacyBinding } from './legacy.mjs';

export { FeishuError };
const VERIFY_MS = 180000, MAX_TRIES = 5, MAX_PENDING = 16;
const sha = s => createHash('sha256').update(s).digest();
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && timingSafeEqual(sha(a), sha(b));
export const fingerprintOf = b => createHash('sha256').update([b.appId, b.openId, b.revision].join('|')).digest('base64url').slice(0, 16);
const maskOpenId = id => id.length > 10 ? `${id.slice(0, 5)}…${id.slice(-4)}` : 'ou_…';
const STATES = { feishu_credentials_rejected: 'credentials_rejected', feishu_message_rejected: 'message_rejected', feishu_unavailable: 'unreachable' };

function fromRecord(record) {
  const p = record?.kind === 'grant' ? record.payload : null;
  if (!p || p.version !== 1 || p.unbound || !validCreds(p) || typeof p.revision !== 'string' || !p.revision) return null;
  return { ...creds(p), revision: p.revision, source: typeof p.source === 'string' ? p.source : 'unknown', boundAt: Number.isSafeInteger(p.boundAt) ? p.boundAt : null };
}
const same = (a, b) => a === b || (!!a && !!b && a.revision === b.revision && a.appId === b.appId && a.appSecret === b.appSecret && a.openId === b.openId);

/**
 * @param credentials - DSH credentials service (readRecord/modifyRecord).
 * @param key - this plugin's record key.
 */
export function createBot({ credentials, key, markerKey, sender = createSender(), now = Date.now, legacy = readLegacyBinding, logger = console }) {
  let binding = null, loaded = false, state = 'unbound', detail, loading = null;
  const listeners = new Set(), pending = new Map();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch (e) { logger.warn?.('[dsh-feishu-bot] listener failed', e?.message); } } };

  // The legacy import runs at most once per DSH home: a marker record outlives a deleted binding record,
  // so deleting the record (or unbinding) never resurrects the old files' binding.
  async function migrate() {
    if (markerKey && await credentials.readRecord(markerKey)) return;
    const old = legacy();
    if (old) {
      await credentials.modifyRecord(key, async current => current ? undefined
        : { kind: 'grant', payload: { version: 1, ...creds(old), revision: randomUUID(), boundAt: now(), source: old.source } });
      logger.info?.(`[dsh-feishu-bot] imported the existing Feishu binding (${old.source}); old files were left unchanged.`);
    }
    if (markerKey) await credentials.modifyRecord(markerKey, async current => current ? undefined : { kind: 'grant', payload: { version: 1, legacyImport: old ? old.source : 'none', at: now() } });
  }
  async function load() {
    let record = await credentials.readRecord(key);
    if (!record && !loaded) { await migrate(); record = await credentials.readRecord(key); }
    const next = fromRecord(record);
    loaded = true;
    if (same(next, binding)) return;
    binding = next; sender.reset(); pending.clear();
    state = binding ? 'bound' : 'unbound'; detail = undefined;
    emit();
  }
  // Serialize reloads so a slow read cannot overwrite a newer one.
  function reload() { const run = (loading ?? Promise.resolve()).then(load, load); loading = run.catch(e => { logger.warn?.('[dsh-feishu-bot] could not read the binding', e?.message); }); return loading; }

  function track(b, error) {
    if (binding !== b) return;
    const next = STATES[error?.code];
    if (next) { state = next; detail = error.detail; }
  }
  async function deliver(b, text, uuid) {
    try { await sender.sendText(b, text, uuid); if (binding === b) { state = 'ok'; detail = undefined; } }
    catch (e) { track(b, e); throw new FeishuError(e instanceof FeishuError ? e.code : 'feishu_unavailable', e?.detail); }
  }

  /** Send plain text to the bound owner only. */
  async function sendOwnerText(text, uuid, opts = {}) {
    if (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text) > 12000
      || typeof uuid !== 'string' || !/^[a-zA-Z0-9_-]{1,50}$/.test(uuid)) throw new FeishuError('invalid_message');
    const b = binding;
    if (!b) throw new FeishuError('feishu_unbound');
    // Passing the option at all means "only to this binding": a missing or empty fingerprint never matches.
    if (opts && Object.hasOwn(opts, 'expectFingerprint') && (typeof opts.expectFingerprint !== 'string' || !opts.expectFingerprint || opts.expectFingerprint !== fingerprintOf(b))) throw new FeishuError('binding_changed');
    await deliver(b, text, uuid);
  }

  /** Send a one-time code to the owner; the caller proves possession later with verify(). */
  async function beginVerification({ label } = {}) {
    if (typeof label !== 'string' || !label.trim() || label.length > 40 || /[\r\n]/.test(label)) throw new FeishuError('invalid_label');
    const b = binding;
    if (!b) throw new FeishuError('feishu_unbound');
    for (const [n, v] of pending) if (v.expiresAt <= now()) pending.delete(n);
    if (pending.size >= MAX_PENDING) throw new FeishuError('rate_limited');
    const code = String(randomInt(1000000)).padStart(6, '0'), nonce = randomUUID(), fingerprint = fingerprintOf(b);
    // Reserve before the await so concurrent callers cannot exceed the cap; a failed send releases it.
    const entry = { code, fingerprint, expiresAt: now() + VERIFY_MS, tries: 0, reserved: true };
    pending.set(nonce, entry);
    try { await deliver(b, `DSH ${label.trim()}验证码：${code}（3 分钟有效）。请勿转发。`, nonce.replace(/-/g, '').slice(0, 32)); }
    catch (e) { pending.delete(nonce); throw e; }
    if (pending.get(nonce) !== entry) throw new FeishuError('binding_changed'); // rebound while sending
    entry.reserved = false; entry.expiresAt = now() + VERIFY_MS;
    return { nonce, expiresAt: entry.expiresAt, fingerprint, appId: b.appId, openId: b.openId };
  }
  /** One-shot check; returns the verified identity, or null. Five wrong codes void the attempt. */
  function verify(nonce, code) {
    const v = typeof nonce === 'string' ? pending.get(nonce) : undefined;
    if (!v || v.reserved) return null;
    const b = binding;
    if (v.expiresAt <= now() || !b || fingerprintOf(b) !== v.fingerprint) { pending.delete(nonce); return null; }
    if (typeof code !== 'string' || !/^\d{6}$/.test(code) || !equal(code, v.code)) { if (++v.tries >= MAX_TRIES) pending.delete(nonce); return null; }
    pending.delete(nonce);
    return { fingerprint: v.fingerprint, appId: b.appId, openId: b.openId };
  }

  /** Replace the binding (one bot only). */
  async function bind(c, source) {
    if (!validCreds(c) || typeof source !== 'string') throw new FeishuError('invalid_binding');
    await credentials.modifyRecord(key, async () => ({ kind: 'grant', payload: { version: 1, ...creds(c), revision: randomUUID(), boundAt: now(), source } }));
    await reload();
  }
  /** A tombstone, not a deletion: an unbound bot must not be re-imported from old files. */
  async function unbind() {
    await credentials.modifyRecord(key, async () => ({ kind: 'grant', payload: { version: 1, unbound: true, at: now() } }));
    await reload();
  }

  function status() {
    const b = binding;
    return b ? { state, appId: b.appId, openId: maskOpenId(b.openId), fingerprint: fingerprintOf(b), source: b.source, boundAt: b.boundAt, ...(detail ? { detail } : {}) }
      : { state: loaded ? 'unbound' : 'loading' };
  }
  /** For the Feishu long-connection client only: it needs the secret to open the WebSocket. */
  function sdkBinding() { const b = binding; return b ? { ...creds(b), revision: b.revision, fingerprint: fingerprintOf(b) } : null; }
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  return { reload, sendOwnerText, beginVerification, verify, bind, unbind, status, sdkBinding, onChange, get loaded() { return loaded; } };
}
