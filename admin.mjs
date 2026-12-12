// Owner-only settings API. Mounted under /_vpn-admin so the remote-access gateway never forwards it.
import qr from 'qrcode-generator';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { createFeishuQR } from './feishu-qr.mjs';
import { createSender, FeishuError } from './feishu-api.mjs';
import { validCreds } from './legacy.mjs';

export const adminPath = '/_vpn-admin/feishu-bot';
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };
const makeQR = url => { const m = qr(0, 'M'); m.addData(url); m.make(); return m.createDataURL(5, 20); };
const STATUS = { feishu_unavailable: 503, feishu_credentials_rejected: 422, feishu_message_rejected: 422, feishu_unbound: 409 };

async function body(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') fail(415, 'expected_json');
  const chunks = []; let size = 0;
  for await (const chunk of req) { if ((size += chunk.length) > 8192) fail(413, 'too_large'); chunks.push(chunk); }
  try { const o = JSON.parse(Buffer.concat(chunks)); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch {}
  fail(400, 'invalid_json');
}
// A freshly scanned bot proves it can reach the scanning user before it replaces the current one.
async function sendBindCode(c, code, sender = createSender()) {
  await sender.sendText(c, `DSH 飞书机器人绑定验证码：${code}（3 分钟有效）。仅在原 DSH 设置页输入。`);
}

export function createAdmin({ bot, connection, upstreamOrigin, registration = createFeishuQR(), deliver = sendBindCode }) {
  let current = null, busy = false, closed = false;
  const cancel = () => { registration.cancel(); clearTimeout(current?.timer); current = null; };
  const expire = at => { clearTimeout(current.timer); current.expiresAt = at; current.timer = setTimeout(cancel, Math.max(1, at - Date.now())); current.timer.unref?.(); };
  const check = id => { if (!current || current.id !== id || current.expiresAt <= Date.now()) fail(410, 'feishu_qr_expired'); };
  const reply = (res, status, obj) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" });
    res.end(JSON.stringify(obj));
  };
  const handler = async (req, res) => {
    let lock = false;
    try {
      if (req.url !== adminPath || closed) fail(404, 'not_found');
      const a = connection.admit(req); if (a.rejection) fail(a.rejection, 'native_login_required');
      if (!a.peer || a.peer.id !== connection.browserPeer.id || a.peer.principal.kind !== 'owner') fail(403, 'native_browser_required');
      if (req.method === 'GET') return reply(res, 200, { bot: bot.status() });
      if (req.method !== 'POST') fail(405, 'method_not_allowed');
      if (req.headers.origin !== new URL(upstreamOrigin).protocol + '//' + req.headers.host || req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'same_origin_required');
      const d = await body(req); if (closed) fail(410, 'feishu_qr_expired'); if (busy) fail(409, 'busy'); busy = lock = true;
      let extra;
      switch (d.action) {
        case 'qr-start': { cancel(); const r = await registration.start(); if (closed) fail(410, 'feishu_qr_expired'); current = { id: randomBytes(32).toString('base64url') }; expire(r.expiresAt); extra = { bindingId: current.id, qr: makeQR(r.url), expiresAt: r.expiresAt }; break; }
        case 'qr-cancel': check(d.bindingId); cancel(); break;
        // Re-bind an existing app (same App ID, menus and event subscriptions) instead of registering a new one.
        case 'manual-start': {
          const c = { appId: d.appId, appSecret: d.appSecret, openId: d.openId };
          if (!validCreds(c)) fail(400, 'invalid_feishu_config');
          cancel(); const code = String(randomInt(1000000)).padStart(6, '0');
          await deliver(c, code);
          current = { id: randomBytes(32).toString('base64url'), config: c, code, tries: 0, source: 'manual' }; expire(Date.now() + 180000);
          extra = { bindingId: current.id, phase: 'confirm', expiresAt: current.expiresAt }; break;
        }
        case 'qr-poll': {
          check(d.bindingId);
          if (!current.config) {
            const r = await registration.poll(); check(d.bindingId);
            if (r.status === 'ready') {
              const code = String(randomInt(1000000)).padStart(6, '0');
              try { await deliver(r.credentials, code); check(d.bindingId); } catch (e) { cancel(); throw e; }
              Object.assign(current, { config: r.credentials, code, tries: 0, source: 'scan' }); expire(Date.now() + 180000);
            }
          }
          extra = { phase: current.config ? 'confirm' : 'pending', expiresAt: current.expiresAt }; break;
        }
        case 'confirm': {
          check(d.bindingId); if (!current.config) fail(409, 'scan_required');
          if (typeof d.code !== 'string' || !/^\d{6}$/.test(d.code) || !timingSafeEqual(Buffer.from(d.code), Buffer.from(current.code))) { if (++current.tries >= 5) cancel(); fail(401, 'invalid_code'); }
          const { config, source } = current; cancel(); await bot.bind(config, source); break;
        }
        case 'test': await bot.sendOwnerText('DSH 飞书机器人测试消息：收到这条即说明绑定可用。', randomBytes(16).toString('hex')); break;
        case 'unbind': cancel(); await bot.unbind(); break;
        default: fail(400, 'invalid_action');
      }
      return reply(res, 200, { bot: bot.status(), ...(extra ? { extra } : {}) });
    } catch (e) {
      const status = e instanceof FeishuError ? STATUS[e.code] ?? 502 : e.status >= 400 && e.status <= 599 ? e.status : 500;
      return reply(res, status, { error: typeof e.code === 'string' && /^[a-z0-9_]{1,60}$/.test(e.code) ? e.code : 'operation_failed' });
    } finally { if (lock) busy = false; }
  };
  return { handler, close() { closed = true; cancel(); } };
}
