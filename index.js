import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { createBot } from './bot.mjs'
import { createAdmin, adminPath } from './admin.mjs'

// One bot per DSH home, stored as a credentials record (never in plugin config or plugin files).
export const RECORD = credentialKey('dsh-plugin-feishu-bot', 'bot')
// Marks that the one-time import from pre-feishu-bot files has run.
export const MIGRATED = credentialKey('dsh-plugin-feishu-bot', 'migrated')
export const inject = ['credentials', 'connection', 'webServer']

export function apply(ctx) {
  const bot = createBot({ credentials: ctx.credentials, key: RECORD, markerKey: MIGRATED, logger: console })
  ctx.effect(() => {
    // feishuBot: the full capability set; feishuOwnerMessenger: the narrow send-to-owner view existing consumers use.
    ctx.provide('feishuBot', {
      status: bot.status, sendOwnerText: bot.sendOwnerText, beginVerification: bot.beginVerification,
      verify: bot.verify, onChange: bot.onChange,
    })
    // The only service that hands out the secret: for the Feishu long-connection client (dsh-plugin-feishu-session).
    ctx.provide('feishuBotSdk', { binding: bot.sdkBinding, onChange: bot.onChange })
    ctx.provide('feishuOwnerMessenger', { sendOwnerText: (text, uuid) => bot.sendOwnerText(text, uuid) })
  })
  ctx.effect(() => ctx.on('credentials/record-updated', key => { if (key === RECORD) void bot.reload() }))
  void bot.reload()
  ctx.effect(() => {
    const admin = createAdmin({ bot, connection: ctx.connection, upstreamOrigin: ctx.webServer.getOrigin() })
    const unregister = ctx.webServer.register({ kind: 'exact', path: adminPath, handler: admin.handler })
    return () => { admin.close(); unregister() }
  })
}
