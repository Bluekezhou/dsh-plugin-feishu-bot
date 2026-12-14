import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createAdmin, adminPath } from '../admin.mjs';

import { createRequire } from 'node:module';
const load = createRequire(process.env.DSH_INSTALL_DIR + '/package.json');
const { apply: callback } = load('@deepseek-ai/dsh-host-authentication-token');
const owner = { id: 'login', principal: { kind: 'owner' }, interactions: 'answer', signal: new AbortController().signal,
  ctx: { fiber: { parent: { fiber: { runtime: { callback } } } } } };

function harness({ peer = owner } = {}) {
  const binds = [], codes = [];
  const bot = { status: () => ({ state: binds.length ? 'bound' : 'unbound' }), async bind(c, s) { binds.push([c, s]); }, async unbind() { binds.length = 0; }, async sendOwnerText() {} };
  const registration = { cancel() {}, async start() { return { url: 'https://open.feishu.cn/x', expiresAt: Date.now() + 60000 }; }, async poll() { return { status: 'ready', credentials: { appId: 'cli_a', appSecret: 's', openId: 'ou_b' } }; } };
  const ctx = { get: () => ({ lookup: p => p.bound !== false && {} }) };
  const admin = createAdmin({ bot, ctx, upstreamOrigin: 'http://127.0.0.1:7891', registration, deliver: async (_c, code) => codes.push(code) });
  async function call(method, body) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    Object.assign(req, { url: adminPath, method, headers: { host: '127.0.0.1:7891', origin: 'http://127.0.0.1:7891', 'content-type': 'application/json' } });
    let status, out; const res = { writeHead(s) { status = s; }, end(b) { out = JSON.parse(b); } };
    await admin.handler(req, res, peer); return { status, body: out };
  }
  return { call, binds, codes, admin };
}

test('scan, prove with the new bot, then replace the binding', async () => {
  const h = harness();
  assert.deepEqual((await h.call('GET')).body, { bot: { state: 'unbound' } });
  const { body: { extra } } = await h.call('POST', { action: 'qr-start' });
  assert.match(extra.qr, /^data:image\/gif;base64,/);
  assert.equal((await h.call('POST', { action: 'qr-poll', bindingId: extra.bindingId })).body.extra.phase, 'confirm');
  assert.equal(h.binds.length, 0, 'not bound before the code is confirmed');
  assert.equal((await h.call('POST', { action: 'confirm', bindingId: extra.bindingId, code: h.codes[0] === '000000' ? '111111' : '000000' })).status, 401);
  assert.equal((await h.call('POST', { action: 'confirm', bindingId: extra.bindingId, code: h.codes[0] })).status, 200);
  assert.deepEqual(h.binds, [[{ appId: 'cli_a', appSecret: 's', openId: 'ou_b' }, 'scan']]);
  assert.equal((await h.call('POST', { action: 'confirm', bindingId: extra.bindingId, code: h.codes[0] })).status, 410, 'one-shot');
  h.admin.close();
});

test('only the native owner browser may read or change the binding', async () => {
  for (const peer of [null, { ...owner, ctx: {} }, { ...owner, bound: false }, { ...owner, signal: AbortSignal.abort() }, { ...owner, principal: { kind: 'guest' } }]) {
    assert.equal((await harness({ peer }).call('GET')).status, 403);
    assert.equal((await harness({ peer }).call('POST', {action:'unbind'})).status, 403);
  }
});

test('an existing app can be re-bound by its credentials, still proven by a code', async () => {
  const h = harness();
  assert.equal((await h.call('POST', { action: 'manual-start', appId: 'bad', appSecret: 's', openId: 'ou_b' })).status, 400);
  const c = { appId: 'cli_a1b2c3d4e5f60718', appSecret: 'sec', openId: 'ou_me' };
  const { body: { extra } } = await h.call('POST', { action: 'manual-start', ...c });
  assert.equal(extra.phase, 'confirm'); assert.equal(h.binds.length, 0);
  assert.equal((await h.call('POST', { action: 'confirm', bindingId: extra.bindingId, code: h.codes[0] })).status, 200);
  assert.deepEqual(h.binds, [[c, 'manual']]);
});
