# DSH 飞书机器人

本机所有飞书功能共用的**唯一**飞书机器人。绑定新机器人会顶替旧的。

| 使用方 | 用到的能力 |
| --- | --- |
| [DSH 飞书会话](../dsh-plugin-feishu-session) | 私聊长连接（需要机器人凭据打开 WebSocket） |
| [DSH 远程访问](../dsh-plugin-remote-access) | 登录验证码：只存绑定指纹，不存凭据 |
| 消耗日报、记忆整理提醒等 | `feishuOwnerMessenger.sendOwnerText`：只能发给绑定人 |

## 绑定

在 DSH 原生主人网页打开 **设置 → 飞书机器人**：

- **扫码绑定**：用国内飞书扫码注册个人机器人（PersonalAgent），机器人私聊你 6 位验证码，回到原页面输入即完成。会得到一个**新的** App ID。
- **绑定已有应用（保留同一个 App ID）**：填写已有应用的 App ID、App Secret 和你本人在该应用下的 `open_id`，机器人私聊验证码确认。用于恢复原机器人的菜单、事件订阅和已发布版本。
- **发送测试消息**：确认机器人仍能私聊你；状态会显示最近一次发送结果（凭据被拒、无法私聊、无法连接飞书）。
- **扫码换绑 / 解除绑定**：顶替或停用当前机器人。换绑后远程访问的飞书验证方式需要在「设置 → 远程访问」重新验证，解绑后所有飞书功能停止。

## 存储与迁移

凭据保存为 DSH 凭据记录 `dsh-plugin-feishu-bot/bot`（`~/.dsh/.credentials.yaml`，0600，所有 profile 共用），不写入插件配置，也不会发给浏览器。设置页只显示 App ID、脱敏的 open_id 和绑定指纹。

首次启用且凭据记录不存在时，自动导入「飞书会话」正在使用的绑定：

- 飞书会话是独立扫码绑定的：导入 `~/.dsh/feishu-session/grant.json` 中的凭据；
- 飞书会话复用的是远程登录绑定：从 `~/.dsh/remote-access/auth.sqlite` 读取，且只在授权的修订号仍匹配时导入。

导入只读，旧文件保持不变（可作回滚）。没有授权给飞书会话的远程登录绑定不会被导入。导入最多执行一次：完成后写入标记记录 `dsh-plugin-feishu-bot/migrated`，此后即使绑定记录被删除或解绑，也不会再从旧文件导入。只读取飞书会话实际使用的那个目录（`DSH_FEISHU_SESSION_DIR`，否则 `$DSH_PROFILE_DIR/feishu-session`，否则 `~/.dsh/feishu-session`）。旧文件里仍有明文凭据的副本；确认新绑定正常后，可删除 `~/.dsh/feishu-session/grant.json`，远程访问改用机器人验证后旧凭据也会被替换。

## 给其他 Host 插件

```js
ctx.inject(['feishuBot'], sub => {
  sub.feishuBot.status()                          // { state, appId, openId(脱敏), fingerprint, source, boundAt } —— 不含凭据
  await sub.feishuBot.sendOwnerText(text, uuid, { expectFingerprint })  // 只发给绑定人；指纹不符时拒绝（binding_changed）
  const { nonce } = await sub.feishuBot.beginVerification({ label: '某功能绑定' })  // 私聊发 6 位码
  sub.feishuBot.verify(nonce, code)               // 一次性；5 次错误作废；换绑后作废
  sub.feishuBot.onChange(listener)                // 绑定变化时回调，返回取消函数
})
```

`feishuOwnerMessenger.sendOwnerText(text, uuid)` 保持旧接口不变。含 App Secret 的绑定只通过单独的 `feishuBotSdk.binding()` 服务提供，**只供飞书会话的长连接注入**（飞书 SDK 打开长连接必须用它）；其他插件不要注入它。DSH 凭据服务本身不区分调用方，这一约束靠约定与代码评审保证。

发送走飞书开放平台 REST 接口，不依赖飞书会话的长连接：长连接断开时，日报、提醒和登录验证码照样能发出。

## 开发

```sh
mkdir -p node_modules/@deepseek-ai && ln -sfn ~/.local/share/dsh/node_modules/@deepseek-ai/dsh-credentials node_modules/@deepseek-ai/dsh-credentials
npm install --ignore-scripts && npm test
```
