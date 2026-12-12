// The only place that talks to the Feishu Open API with the bot secret.
// Errors carry a stable code and, at most, Feishu's short message; never a request config.
const BASE = 'https://open.feishu.cn/open-apis/';
// Token rejected by the message API: refresh once and retry.
const STALE_TOKEN = new Set([99991661, 99991663, 99991668]);

export class FeishuError extends Error {
  constructor(code, detail) { super(code); this.code = code; if (detail) this.detail = detail; }
}
const detailOf = d => typeof d?.msg === 'string' && d.msg.trim() && d.msg.length <= 200 ? d.msg.trim() : undefined;

async function post(fetchImpl, path, body, token) {
  let data;
  try {
    const res = await fetchImpl(BASE + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/json; charset=utf-8', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    });
    data = await res.json();
  } catch { throw new FeishuError('feishu_unavailable'); }
  if (!data || typeof data.code !== 'number') throw new FeishuError('feishu_unavailable');
  return data;
}

/** Plain-text sender with an in-memory tenant token cache keyed by the exact credentials. */
export function createSender({ fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  let cache = null;
  async function token(c, force) {
    if (!force && cache && cache.appId === c.appId && cache.appSecret === c.appSecret && cache.exp > now()) return cache.token;
    cache = null;
    const d = await post(fetchImpl, 'auth/v3/tenant_access_token/internal', { app_id: c.appId, app_secret: c.appSecret });
    if (d.code !== 0 || typeof d.tenant_access_token !== 'string' || !d.tenant_access_token) throw new FeishuError('feishu_credentials_rejected', detailOf(d));
    const ttl = Math.max(60, (Number.isFinite(d.expire) ? d.expire : 7200) - 300);
    cache = { appId: c.appId, appSecret: c.appSecret, token: d.tenant_access_token, exp: now() + ttl * 1000 };
    return cache.token;
  }
  async function sendText(c, text, uuid) {
    for (const force of [false, true]) {
      const t = await token(c, force);
      const d = await post(fetchImpl, 'im/v1/messages?receive_id_type=open_id',
        { receive_id: c.openId, msg_type: 'text', content: JSON.stringify({ text }), ...(uuid ? { uuid } : {}) }, t);
      if (d.code === 0 && /^om_[\w-]+$/.test(d.data?.message_id ?? '')) return d.data.message_id;
      if (!force && STALE_TOKEN.has(d.code)) continue;
      throw new FeishuError('feishu_message_rejected', detailOf(d));
    }
  }
  return { sendText, reset() { cache = null; } };
}
