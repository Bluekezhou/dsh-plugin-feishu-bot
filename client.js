(() => {
  'use strict';
  const path = '/_vpn-admin/feishu-bot', id = 'feishu-bot';
  const actions = { manual: 'manual-start', start: 'qr-start', poll: 'qr-poll', cancel: 'qr-cancel', confirm: 'confirm', test: 'test', unbind: 'unbind' };
  const words = {
    zh: { menuLabel: '飞书机器人', title: 'DSH 飞书机器人', intro: '这里绑定的机器人是本机所有飞书功能共用的唯一机器人：飞书会话、远程登录验证码、消耗日报和记忆提醒都通过它发给你本人。只能绑定一个，扫码绑定新机器人会顶替当前机器人。凭据保存在 DSH 凭据存储中，不会发给浏览器或其他插件的设置。',
      'state.loading': '正在读取…', 'state.unbound': '未绑定', 'state.bound': '已绑定（尚未发送过消息）', 'state.ok': '已绑定 · 最近一次发送成功', 'state.credentials_rejected': '飞书拒绝了机器人凭据（Secret 可能已重置或应用被停用），请重新扫码绑定。', 'state.message_rejected': '凭据有效，但机器人无法私聊你（应用未发布、无发消息权限或你不在可用范围内）。', 'state.unreachable': '最近一次无法连接飞书，请检查网络。',
      app: '应用：', owner: '接收人：', fingerprint: '绑定指纹：', source: '来源：', boundAt: '绑定时间：',
      'source.scan': '扫码绑定', 'source.manual': '填写已有应用凭据', 'source.migrated-session-scan': '从飞书会话的扫码绑定导入', 'source.migrated-remote': '从远程登录绑定导入', 'source.unknown': '未知',
      start: '扫码绑定', rebind: '扫码换绑（顶替当前机器人）', rebindConfirm: '新机器人会顶替当前机器人：飞书会话、远程登录验证码和通知都会改用新机器人，远程登录需要重新验证飞书。继续吗？', test: '发送测试消息', tested: '测试消息已发出。', unbind: '解除绑定', unbindConfirm: '解除后，飞书会话、飞书登录验证码、日报和提醒都会停止。继续吗？', refresh: '刷新状态', wait: '正在处理…',
      pending: '请用本人的飞书扫描私密二维码，在手机上确认，并保留本页面。', qr: 'DSH 飞书机器人绑定二维码，请勿分享', expires: '本次绑定截止：', code: '输入新机器人私聊发送的 6 位验证码', confirm: '确认绑定', cancel: '取消绑定',
      denied: '仅可在已登录的 DSH 原生入口管理飞书机器人。', verify: '验证码不正确或已过期。', expired: '本次绑定已过期，请重新扫码。', error: '操作未完成，请刷新状态后重试。', network: '无法连接管理服务，请确认插件已启用。', busy: '已有操作进行中，请稍后重试。', unavailable: '暂时无法连接飞书，请检查网络后重试。', rejected: '飞书拒绝了这次发送，请查看上方状态。', config: 'App ID、App Secret 或 open_id 格式不正确。', manualTitle: '绑定已有应用（保留同一个 App ID）', manualIntro: '扫码会注册一个新的个人机器人（新的 App ID），原应用的菜单和事件订阅不会带过去。要继续使用某个已有应用，在这里填写它的凭据：App ID 与 App Secret 在开放平台该应用的「凭证与基础信息」；open_id 是你本人在该应用下的标识（API 调试台「发送消息」接口 → 查询参数 user_id_type=open_id → 快速复制 open_id）。提交后机器人会私聊你一个验证码。', appId: 'App ID（cli_ 开头）', appSecret: 'App Secret', openId: '你的 open_id（ou_ 开头）', manualStart: '发送验证码', manualCode: '输入该机器人私聊发送的 6 位验证码', cfgRejected: '飞书拒绝了应用凭据：请核对 App ID 与 App Secret 是否来自同一个应用、Secret 是否已重置。', msgRejected: '凭据有效，但机器人无法私聊你：请确认 open_id 属于该应用视角、应用已开启机器人能力并发布版本。' },
    en: { menuLabel: 'Feishu bot', title: 'DSH Feishu bot', intro: 'The bot bound here is the single bot every Feishu feature on this machine shares: Feishu sessions, remote sign-in codes, daily cost reports and memory reminders all reach you through it. Only one bot can be bound; scanning a new one replaces the current one. Credentials stay in the DSH credential store and never reach the browser.',
      'state.loading': 'Loading…', 'state.unbound': 'Not bound', 'state.bound': 'Bound (nothing sent yet)', 'state.ok': 'Bound · last send succeeded', 'state.credentials_rejected': 'Feishu rejected the bot credentials (the secret may have been reset or the app disabled). Scan to bind again.', 'state.message_rejected': 'Credentials are valid, but the bot cannot message you privately (app unpublished, missing permission, or you are outside its availability).', 'state.unreachable': 'Feishu was unreachable on the last attempt. Check the network.',
      app: 'App: ', owner: 'Recipient: ', fingerprint: 'Binding fingerprint: ', source: 'Source: ', boundAt: 'Bound at: ',
      'source.scan': 'QR binding', 'source.manual': 'Existing app credentials', 'source.migrated-session-scan': 'Imported from the Feishu sessions QR binding', 'source.migrated-remote': 'Imported from the remote sign-in binding', 'source.unknown': 'Unknown',
      start: 'Scan to bind', rebind: 'Scan to replace the current bot', rebindConfirm: 'The new bot replaces the current one: Feishu sessions, remote sign-in codes and notices all switch to it, and remote sign-in must verify Feishu again. Continue?', test: 'Send a test message', tested: 'Test message sent.', unbind: 'Unbind', unbindConfirm: 'Unbinding stops Feishu sessions, Feishu sign-in codes, daily reports and reminders. Continue?', refresh: 'Refresh status', wait: 'Working…',
      pending: 'Scan this private code with your Feishu account, confirm on your phone, and keep this page open.', qr: 'Private Feishu bot binding code; do not share', expires: 'Expires: ', code: 'Enter the 6-digit code the new bot sent you', confirm: 'Confirm binding', cancel: 'Cancel',
      denied: 'Manage the Feishu bot from the signed-in native DSH page.', verify: 'Incorrect or expired code.', expired: 'This request expired. Scan a new code.', error: 'Operation failed. Refresh the status and try again.', network: 'Cannot reach the management service. Verify the plugin is enabled.', busy: 'Another operation is in progress. Try again later.', unavailable: 'Feishu is unreachable. Check the network and retry.', rejected: 'Feishu rejected the send; see the status above.', config: 'App ID, App Secret or open_id has an invalid format.', manualTitle: 'Bind an existing app (keep the same App ID)', manualIntro: 'Scanning registers a new personal bot (a new App ID); menus and event subscriptions of the old app do not carry over. To keep using an existing app, enter its credentials: App ID and App Secret are under Credentials & Basic Info of the app in the open platform; open_id is your id as seen by that app (API Explorer, Send message, query parameter user_id_type=open_id, quick-copy open_id). The bot then sends you a code privately.', appId: 'App ID (starts with cli_)', appSecret: 'App Secret', openId: 'Your open_id (starts with ou_)', manualStart: 'Send code', manualCode: 'Enter the 6-digit code that bot sent you', cfgRejected: 'Feishu rejected the app credentials: check that App ID and App Secret belong to the same app and the secret was not reset.', msgRejected: 'Credentials are valid but the bot cannot message you: check that the open_id is from this app and the bot is enabled and published.' },
  };
  const STATES = ['loading', 'unbound', 'bound', 'ok', 'credentials_rejected', 'message_rejected', 'unreachable'];
  async function request(fetcher, action, fields = {}, signal) {
    const opts = { method: action ? 'POST' : 'GET', signal, mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store', headers: { Accept: 'application/json' } };
    if (action) { if (!actions[action]) throw Error('error'); opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify({ action: actions[action], ...fields }); }
    const res = await fetcher(path, opts); const raw = await res.json().catch(() => null);
    if (!res.ok) { const key = raw?.error; throw Error(res.status === 410 ? 'expired' : res.status === 403 ? 'denied' : key === 'invalid_code' ? 'verify' : key === 'busy' ? 'busy' : key === 'feishu_unavailable' ? 'unavailable' : key === 'invalid_feishu_config' ? 'config' : key === 'feishu_credentials_rejected' ? (action === 'manual' ? 'cfgRejected' : 'rejected') : key === 'feishu_message_rejected' ? (action === 'manual' ? 'msgRejected' : 'rejected') : 'error'); }
    const b = raw?.bot;
    if (!b || !STATES.includes(b.state)) throw Error('error');
    const state = { state: b.state, ...(typeof b.appId === 'string' ? { appId: b.appId, openId: String(b.openId ?? ''), fingerprint: String(b.fingerprint ?? ''), source: String(b.source ?? 'unknown'), boundAt: Number.isSafeInteger(b.boundAt) ? b.boundAt : null } : {}) };
    let extra;
    if (action === 'start') { const { bindingId, expiresAt, qr } = raw.extra ?? {}; if (typeof bindingId !== 'string' || !bindingId || bindingId.length > 512 || !Number.isSafeInteger(expiresAt) || typeof qr !== 'string' || !/^data:image\/(?:gif|png);base64,[\w+/=]+$/i.test(qr)) throw Error('error'); extra = { bindingId, expiresAt, qr }; }
    if (action === 'manual') { const { bindingId, expiresAt, phase } = raw.extra ?? {}; if (phase !== 'confirm' || typeof bindingId !== 'string' || !bindingId || bindingId.length > 512 || !Number.isSafeInteger(expiresAt)) throw Error('error'); extra = { bindingId, expiresAt, qr: '' }; }
    if (action === 'poll') { const { phase, expiresAt } = raw.extra ?? {}; if (!['pending', 'confirm'].includes(phase) || !Number.isSafeInteger(expiresAt)) throw Error('error'); extra = { phase, expiresAt }; }
    return { state, extra };
  }
  // Each mounted panel owns one flow; no credential or QR is placed in browser storage.
  function makeFlow({ rpc, show, fail, now = Date.now, later = setTimeout, clear = clearTimeout, visible }) {
    let entry, job, expiry, disposed = false, starting = false, tail = Promise.resolve();
    const call = fn => { const p = tail.then(fn); tail = p.catch(() => {}); return p; };
    const reset = () => { entry = null; clear(job); clear(expiry); if (!disposed) show(null); };
    async function cancel() { const e = entry; reset(); if (e) await call(() => rpc('cancel', { bindingId: e.bindingId })).catch(() => {}); }
    const paint = e => show({ qr: e.qr, phase: e.phase, expiresAt: e.expiresAt });
    function armExpiry(e) { clear(expiry); const deadline = e.expiresAt; expiry = later(() => { if (entry !== e || deadline !== e.expiresAt || e.polling || e.saving) return; fail(Error('expired')); void cancel(); }, Math.max(0, deadline - now())); }
    function schedule() {
      clear(job); const e = entry; if (disposed || !visible() || !e || e.phase !== 'pending' || e.polling) return;
      job = later(async () => { if (e !== entry || !visible()) return; e.polling = true; try { const { extra } = await call(() => rpc('poll', { bindingId: e.bindingId })); if (entry === e) { e.expiresAt = extra.expiresAt; e.phase = extra.phase; if (e.phase === 'confirm') e.qr = ''; armExpiry(e); paint(e); } } catch (err) { if (entry === e) { fail(err); await cancel(); } } finally { e.polling = false; if (entry === e) schedule(); } }, 2000);
    }
    return { schedule, cancel,
      async start() { if (entry || starting || disposed) return; starting = true; try { const { extra } = await call(() => rpc('start')); entry = { ...extra, phase: 'pending' }; if (disposed) { await cancel(); return; } paint(entry); armExpiry(entry); schedule(); } finally { starting = false; } },
      async manual(fields) { if (entry || starting || disposed) return; starting = true; try { const { extra } = await call(() => rpc('manual', fields)); entry = { ...extra, phase: 'confirm' }; if (disposed) { await cancel(); return; } paint(entry); armExpiry(entry); } finally { starting = false; } },
      async confirm(code) { const e = entry; if (!e || e.phase !== 'confirm' || disposed || e.saving) return; if (e.expiresAt <= now()) { await cancel(); throw Error('expired'); } e.saving = true; try { const result = await call(() => rpc('confirm', { bindingId: e.bindingId, code })); if (e === entry) { reset(); return result; } } catch (err) { if (entry === e && err?.message === 'expired') reset(); throw err; } finally { e.saving = false; if (entry === e) armExpiry(e); } },
      dispose() { disposed = true; return cancel(); } };
  }
  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = { request, makeFlow }; return; }
  window.__ModuleLoader__.load({ id: 'dsh-plugin-feishu-bot', factory(require) {
    const { createElement: h, useState, useRef, useEffect } = require('react');
    return { inject: ['slots', 'locale'], apply(ctx) {
      ctx.effect(() => ctx.locale.register(id, words)); const t = ctx.locale.bind(id);
      function Panel() {
        const [state, setState] = useState(null), [scan, setScan] = useState(null), [message, setMessage] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
        const flow = useRef(null), lock = useRef(false), owner = useRef(null);
        const rpc = (a, f) => request(window.fetch.bind(window), a, f);
        const report = e => setMessage(e instanceof TypeError ? 'network' : Object.hasOwn(words.en, e?.message) ? e.message : 'error');
        async function run(fn, done) { const mounted = owner.current; if (!mounted || lock.current) return; lock.current = true; setBusy(true); setMessage(''); setNote(''); try { const r = await fn(); if (owner.current === mounted && r?.state) { setState(r.state); if (done) setNote(done); } } catch (e) { if (owner.current === mounted) { report(e); rpc().then(r => { if (owner.current === mounted) setState(r.state); }).catch(() => {}); } } finally { if (owner.current === mounted) { lock.current = false; setBusy(false); } } }
        useEffect(() => { const c = new AbortController(); owner.current = c; lock.current = false; const f = makeFlow({ rpc, show: setScan, fail: report, visible: () => !document.hidden }); flow.current = f; document.addEventListener('visibilitychange', f.schedule); run(() => request(window.fetch.bind(window), null, {}, c.signal)); return () => { owner.current = null; flow.current = null; c.abort(); document.removeEventListener('visibilitychange', f.schedule); void f.dispose(); }; }, []);
        const btn = (key, fn, done) => h('button', { type: 'button', disabled: busy, onClick: () => run(fn, done) }, t(key));
        const bound = state && state.appId;
        const line = (label, value) => h('p', null, t(label) + value);
        return h('section', { className: 'fbot-admin' },
          h('style', null, '.fbot-admin{max-width:44rem;overflow-wrap:anywhere;font:var(--dsw-font-s-14)}.fbot-admin h2{font:var(--dsw-font-base-strong-16)}.fbot-admin button{font:inherit;margin:.25rem .5rem .25rem 0;min-height:2.25rem}.fbot-admin label,.fbot-admin input,.fbot-admin img{display:block}.fbot-admin input{max-width:100%;font:inherit;padding:.4rem}.fbot-admin img{width:12rem;max-width:100%;height:auto;image-rendering:pixelated}.fbot-admin p{margin:.25rem 0}'),
          h('h2', null, t('title')), h('p', null, t('intro')),
          state && h('p', { role: 'status' }, h('strong', null, t('state.' + state.state))),
          bound && h('div', null, line('app', state.appId), line('owner', state.openId), line('fingerprint', state.fingerprint), line('source', t('source.' + state.source) || state.source), state.boundAt && line('boundAt', new Date(state.boundAt).toLocaleString())),
          message && h('p', { role: 'alert' }, t(message)), note && h('p', { role: 'status' }, t(note)), busy && h('p', { role: 'status' }, t('wait')),
          scan ? h('div', null,
            scan.phase === 'pending' ? h('div', null, h('p', null, t('pending')), h('img', { src: scan.qr, alt: t('qr') }))
              : h('form', { onSubmit: e => { e.preventDefault(); const code = new FormData(e.currentTarget).get('code'); void run(() => flow.current.confirm(code)); } }, h('label', null, t('code'), h('input', { name: 'code', inputMode: 'numeric', autoComplete: 'one-time-code', pattern: '[0-9]{6}', required: true, maxLength: 6 })), h('button', { type: 'submit', disabled: busy }, t('confirm'))),
            h('p', null, t('expires') + new Date(scan.expiresAt).toLocaleString()), btn('cancel', () => flow.current.cancel()))
            : h('div', null,
              state && (bound
                ? h('div', null, btn('test', () => rpc('test'), 'tested'), btn('rebind', () => window.confirm(t('rebindConfirm')) ? flow.current.start() : null), btn('unbind', () => window.confirm(t('unbindConfirm')) ? rpc('unbind') : null))
                : btn('start', () => flow.current.start())),
              btn('refresh', () => rpc()),
              state && h('details', null, h('summary', null, t('manualTitle')), h('p', null, t('manualIntro')),
                h('form', { onSubmit: e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); if (bound && !window.confirm(t('rebindConfirm'))) return; void run(() => flow.current.manual({ appId: String(f.appId).trim(), appSecret: String(f.appSecret).trim(), openId: String(f.openId).trim() })); } },
                  h('label', null, t('appId'), h('input', { name: 'appId', required: true, autoComplete: 'off', spellCheck: false, pattern: 'cli_[A-Za-z0-9_-]{1,64}' })),
                  h('label', null, t('appSecret'), h('input', { name: 'appSecret', type: 'password', required: true, autoComplete: 'off' })),
                  h('label', null, t('openId'), h('input', { name: 'openId', required: true, autoComplete: 'off', spellCheck: false, pattern: 'ou_[A-Za-z0-9_-]{1,64}' })),
                  h('button', { type: 'submit', disabled: busy }, t('manualStart'))))));
      }
      ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id, order: 28, label: () => t('menuLabel') }, Panel)));
    } };
  } });
})();
