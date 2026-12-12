import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, chmodSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createBot, fingerprintOf } from '../bot.mjs';
import { createSender, FeishuError } from '../feishu-api.mjs';
import { readLegacyBinding } from '../legacy.mjs';

const C = { appId: 'cli_a1b2c3d4e5f60718', appSecret: 's3cret', openId: 'ou_owner123456' };
function store(initial) {
  let record = initial; const writes = [];
  return { writes, get record() { return record; },
    async readRecord() { return record; },
    async modifyRecord(_k, fn) { const next = await fn(record); if (next !== undefined) { record = next; writes.push(next); } return record; } };
}
function fakeSender() {
  const sent = []; let fail = null;
  return { sent, failWith(e) { fail = e; }, reset() {}, async sendText(c, text, uuid) { if (fail) throw fail; sent.push({ c, text, uuid }); return 'om_1'; } };
}
const setup = ({ record, legacy = () => null } = {}) => {
  const credentials = store(record), sender = fakeSender();
  const bot = createBot({ credentials, key: 'dsh-plugin-feishu-bot/bot', sender, legacy, logger: { info() {}, warn() {} } });
  return { bot, credentials, sender };
};

test('imports the legacy binding once, then never again after an unbind', async () => {
  let reads = 0;
  const { bot, credentials } = setup({ legacy: () => { reads++; return { ...C, source: 'migrated-remote' }; } });
  await bot.reload();
  assert.equal(credentials.record.payload.source, 'migrated-remote');
  assert.equal(bot.status().state, 'bound'); assert.equal(bot.sdkBinding().appSecret, 's3cret');
  await bot.unbind();
  assert.equal(credentials.record.payload.unbound, true); assert.equal(bot.status().state, 'unbound');
  await bot.reload(); assert.equal(bot.sdkBinding(), null); assert.equal(reads, 1);
});

test('status never reveals the secret; owner text goes only to the bound owner', async () => {
  const { bot, sender } = setup({ legacy: () => ({ ...C, source: 'migrated-session-scan' }) });
  await bot.reload();
  assert.ok(!JSON.stringify(bot.status()).includes('s3cret')); assert.ok(!JSON.stringify(bot.status()).includes(C.openId));
  await bot.sendOwnerText('hello', 'u1');
  assert.deepEqual(sender.sent[0].c, { ...C, revision: bot.sdkBinding().revision, source: 'migrated-session-scan', boundAt: sender.sent[0].c.boundAt });
  assert.equal(bot.status().state, 'ok');
  for (const [text, uuid] of [['', 'u'], ['x', 'bad uuid'], ['x'.repeat(12001), 'u']]) await assert.rejects(bot.sendOwnerText(text, uuid), { code: 'invalid_message' });
  await assert.rejects(bot.sendOwnerText('x', 'u2', { expectFingerprint: 'other' }), { code: 'binding_changed' });
  await bot.sendOwnerText('x', 'u3', { expectFingerprint: bot.status().fingerprint });
});

test('send failures map to a visible state and keep a stable error code', async () => {
  const { bot, sender } = setup({ legacy: () => ({ ...C, source: 'scan' }) });
  await bot.reload();
  sender.failWith(new FeishuError('feishu_credentials_rejected', 'app secret invalid'));
  await assert.rejects(bot.sendOwnerText('x', 'u'), { code: 'feishu_credentials_rejected' });
  assert.equal(bot.status().state, 'credentials_rejected'); assert.equal(bot.status().detail, 'app secret invalid');
  sender.failWith(new Error('raw axios config with Authorization'));
  await assert.rejects(bot.sendOwnerText('x', 'u'), e => e.code === 'feishu_unavailable' && !e.message.includes('Authorization'));
});

test('verification is one-shot, limited to five tries, and void after a rebind', async () => {
  const { bot, sender } = setup({ legacy: () => ({ ...C, source: 'scan' }) });
  await bot.reload();
  const v = await bot.beginVerification({ label: '远程登录绑定' });
  const code = sender.sent.at(-1).text.match(/(\d{6})/)[1];
  assert.match(sender.sent.at(-1).text, /^DSH 远程登录绑定验证码：\d{6}/);
  assert.equal(bot.verify(v.nonce, code === '000000' ? '111111' : '000000'), null);
  assert.deepEqual(bot.verify(v.nonce, code), { fingerprint: v.fingerprint, appId: C.appId, openId: C.openId });
  assert.equal(bot.verify(v.nonce, code), null, 'one-shot');
  const w = await bot.beginVerification({ label: 'x' }), wcode = sender.sent.at(-1).text.match(/(\d{6})/)[1];
  for (let i = 0; i < 5; i++) bot.verify(w.nonce, wcode === '000000' ? '111111' : '000000');
  assert.equal(bot.verify(w.nonce, wcode), null, 'voided after five tries');
  const x = await bot.beginVerification({ label: 'x' }), xcode = sender.sent.at(-1).text.match(/(\d{6})/)[1];
  await bot.bind({ ...C, appSecret: 'new' }, 'scan');
  assert.equal(bot.verify(x.nonce, xcode), null, 'void after rebind');
  await assert.rejects(bot.beginVerification({ label: 'a\nb' }), { code: 'invalid_label' });
});

test('binding a new bot replaces the old one, changes the fingerprint and notifies listeners', async () => {
  const { bot } = setup({ legacy: () => ({ ...C, source: 'scan' }) });
  await bot.reload();
  const before = bot.status().fingerprint; let changes = 0; const off = bot.onChange(() => changes++);
  await bot.bind({ ...C, appId: 'cli_ffffffffffffffff' }, 'scan');
  assert.notEqual(bot.status().fingerprint, before); assert.equal(bot.status().appId, 'cli_ffffffffffffffff'); assert.equal(changes, 1);
  off(); await bot.unbind(); assert.equal(changes, 1);
  await assert.rejects(bot.bind({ appId: 'x' }, 'scan'), { code: 'invalid_binding' });
});

test('an existing record wins over legacy files', async () => {
  let reads = 0;
  const payload = { version: 1, ...C, revision: 'r1', boundAt: 1, source: 'scan' };
  const { bot } = setup({ record: { kind: 'grant', payload }, legacy: () => { reads++; return null; } });
  await bot.reload();
  assert.equal(reads, 0); assert.equal(bot.status().fingerprint, fingerprintOf({ ...C, revision: 'r1' }));
});

test('sender caches the tenant token, refreshes a stale one once, and classifies failures', async () => {
  const calls = []; let tokenN = 0; let msgCode = [99991663, 0];
  const fetchImpl = async (url, init) => {
    const path = url.split('/open-apis/')[1]; calls.push([path, init.headers.authorization]);
    const json = path.startsWith('auth') ? { code: 0, tenant_access_token: 't' + (++tokenN), expire: 7200 } : { code: msgCode.shift() ?? 0, data: { message_id: 'om_x' } };
    return { json: async () => json };
  };
  const s = createSender({ fetchImpl });
  await s.sendText(C, 'hi');
  assert.deepEqual(calls.map(c => c[0]), ['auth/v3/tenant_access_token/internal', 'im/v1/messages?receive_id_type=open_id', 'auth/v3/tenant_access_token/internal', 'im/v1/messages?receive_id_type=open_id']);
  await s.sendText(C, 'again'); assert.equal(tokenN, 2, 'cached token reused');
  const reject = createSender({ fetchImpl: async () => ({ json: async () => ({ code: 10014, msg: 'app secret invalid' }) }) });
  await assert.rejects(reject.sendText(C, 'x'), e => e.code === 'feishu_credentials_rejected' && e.detail === 'app secret invalid');
  const down = createSender({ fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  await assert.rejects(down.sendText(C, 'x'), { code: 'feishu_unavailable' });
});

test('legacy import reads feishu-session grants read-only and ignores stale remote grants', t => {
  const home = mkdtempSync(join(tmpdir(), 'fbot-legacy-'));
  t.after(() => { if (realpathSync(home).startsWith(realpathSync(tmpdir()))) rmSync(home, { recursive: true, force: true }); });
  const fs = join(home, '.dsh', 'feishu-session'), ra = join(home, '.dsh', 'remote-access');
  mkdirSync(fs, { recursive: true, mode: 0o700 }); mkdirSync(ra, { recursive: true, mode: 0o700 });
  const env = {};
  assert.equal(readLegacyBinding({ env, home }), null);
  writeFileSync(join(fs, 'grant.json'), JSON.stringify({ version: 1, source: 'scan', revision: 'x', config: C }), { mode: 0o600 });
  assert.deepEqual(readLegacyBinding({ env, home }), { ...C, source: 'migrated-session-scan' });
  const db = new DatabaseSync(join(ra, 'auth.sqlite')); db.exec('CREATE TABLE cfg(k TEXT PRIMARY KEY, v TEXT)');
  db.prepare('INSERT INTO cfg VALUES(?,?)').run('feishu', JSON.stringify({ ...C, appSecret: 'remote', revision: 'rr' })); db.close();
  writeFileSync(join(fs, 'grant.json'), JSON.stringify({ version: 1, source: 'remote', revision: 'x', remoteRevision: 'stale' }), { mode: 0o600 });
  assert.equal(readLegacyBinding({ env, home }), null, 'stale remote grant is not bound');
  chmodSync(join(ra, 'auth.sqlite'), 0o600);
  const remoteRevision = createHash('sha256').update(JSON.stringify([C.appId, C.openId, 'remote', 'rr'])).digest('hex');
  writeFileSync(join(fs, 'grant.json'), JSON.stringify({ version: 1, source: 'remote', revision: 'x', remoteRevision }), { mode: 0o600 });
  assert.deepEqual(readLegacyBinding({ env, home }), { ...C, appSecret: 'remote', source: 'migrated-remote' });
});

test('review fixes: marker stops re-import after record deletion; empty fingerprint never matches; cap holds under concurrency', async () => {
  let reads = 0; const records = new Map();
  const credentials = { async readRecord(k) { return records.get(k); }, async modifyRecord(k, fn) { const n = await fn(records.get(k)); if (n !== undefined) records.set(k, n); }, };
  const sender = fakeSender();
  const make = () => createBot({ credentials, key: 'k/bot', markerKey: 'k/migrated', sender, legacy: () => { reads++; return { ...C, source: 'migrated-remote' }; }, logger: { info() {}, warn() {} } });
  const bot = make(); await bot.reload();
  assert.equal(reads, 1); assert.equal(records.get('k/migrated').payload.legacyImport, 'migrated-remote');
  records.delete('k/bot');
  const restarted = make(); await restarted.reload();
  assert.equal(reads, 1, 'no second import'); assert.equal(restarted.sdkBinding(), null);
  await restarted.bind(C, 'scan');
  for (const fp of [undefined, '', null]) await assert.rejects(restarted.sendOwnerText('x', 'u', { expectFingerprint: fp }), { code: 'binding_changed' });
  const waiting = []; sender.sendText = () => new Promise(r => waiting.push(r));
  const many = Array.from({ length: 20 }, () => restarted.beginVerification({ label: 'x' }).catch(e => e.code));
  await new Promise(r => setImmediate(r));
  assert.equal(waiting.length, 16, 'only reserved slots reach Feishu');
  waiting.forEach(r => r('om_1'));
  const results = await Promise.all(many);
  assert.equal(results.filter(r => r === 'rate_limited').length, 4);
});
