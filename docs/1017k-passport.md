# 1017K Passport / 1017K 统一通行证

## Deployment

For a Cloudflare deployment, set the instance build variables `EDGE_EVER_1017K_APP_ORIGIN` and `EDGE_EVER_1017K_AUTH_ORIGIN` to the registered HTTPS origins on first deployment. The generated Wrangler configuration uses app ID `edgeever`, the `1017-key.AuthService` service binding, and runs the Worker first for `/auth/*`. Subsequent deployments inherit the production origins. Provision `APP_SECRET`, `TX_SECRET` and a dedicated `EDGE_EVER_CREDENTIALS_ENCRYPTION_KEY` as runtime secrets.

Apply migration 0060. Register the exact callback `<APP_ORIGIN>/auth/callback` at the center and grant the intended user before enabling the application. Associate a previously verified center subject ID with the existing EdgeEver user ID in `passport_identities`. The IDs are unique and the local workspace membership remains authoritative for data ownership. Granting an existing user requires an operator to confirm this association. Never derive it from username equality.

| Entry point | Authorization |
| --- | --- |
| Public shares, public forms, health and release | Existing public rules, including share passwords |
| Workspace data API | Verified 1017K app role admin or member, linked enabled local account, existing workspace checks; CSRF for browser mutations |
| Instance administration | 1017K admin role and existing local owner membership |
| Account credentials and sessions | Managed through the center; legacy password and session API disabled for passport instances |
| API tokens and MCP | Existing scoped machine tokens and workspace checks |

After the new login is verified, revoke/delete legacy human sessions and login attempts, invalidate local password hashes, and remove obsolete password secrets. Check stored AI and external storage credentials first; existing data encrypted under the original password must be migrated to the dedicated encryption key before removing it. Maintain the existing local users and workspace IDs. Native clients using legacy interactive bearer sessions require a separate client-authentication integration; the Cloudflare browser flow uses host-only cookies. Local and self-hosted installations without passport configuration continue to use their existing authentication.

The browser UI vendors `1017k-ui.js` from the same SDK commit as the server. It mounts the official login button and account menu on the signed-out screen, workspace sidebar and account settings. EdgeEver applies its own font, theme, accent and control styling through the host and Shadow DOM adapter. The SDK handles account navigation and confirmed local/global logout; `/signed-out` is a public landing route.

## 部署与授权

Cloudflare 首次接入时设置实例构建变量 `EDGE_EVER_1017K_APP_ORIGIN` 和 `EDGE_EVER_1017K_AUTH_ORIGIN`，填写已经登记的 HTTPS origin。生成配置使用应用标识 `edgeever`、`1017-key.AuthService` 服务绑定，并使 `/auth/*` 优先经过 Worker。后续部署继承生产 origin。将 `APP_SECRET`、`TX_SECRET` 和独立的 `EDGE_EVER_CREDENTIALS_ENCRYPTION_KEY` 配置为运行时 Secret。

应用迁移 0060。在中心登记精确回调地址 `<APP_ORIGIN>/auth/callback`，授予目标用户角色后启用应用。在 `passport_identities` 中将核实后的中心稳定用户 ID 关联已有 EdgeEver 用户 ID，两者均唯一，业务工作区成员关系继续决定数据归属。后续授权既有账户时，操作者应先确认关联关系，不能依据同名自动合并账户。

| 入口 | 鉴权规则 |
| --- | --- |
| 公开分享、公开表单、健康检查与版本信息 | 原有公开规则及分享密码 |
| 工作区数据 API | 验证通行证应用 admin 或 member 角色、已关联且未停用的本地账户、现有工作区权限；浏览器写操作验证 CSRF |
| 实例管理员操作 | 通行证 admin 角色且本地工作区 owner |
| 账户凭证和登录会话 | 通过中心管理；通行证实例禁用旧密码及会话 API |
| API Token 与 MCP | 原有机器 Token、作用域和工作区权限 |

新登录验收后撤销或清除旧人工会话、登录失败记录，使本地密码散列失效并删除过时的密码 Secret。删除前先检查 AI 与外部存储凭证，若存在使用旧密码加密的数据，应先迁移至独立加密密钥。保留已有用户、工作区及其数据。使用旧交互式 Bearer 会话的原生客户端需要单独接入客户端登录流程，Cloudflare Web 端使用 Host-only Cookie。无通行证配置的本地及自托管实例继续使用原有鉴权方式。

Web 端采用与服务端 SDK 同次提交的 `1017k-ui.js`，在登录界面、工作区侧边栏及账户设置中接入官方登录按钮和账号菜单。通过宿主和 Shadow DOM 样式适配同步 EdgeEver 的字体、主题、强调色及控件样式。SDK 提供账号导航、单应用与全局退出确认，`/signed-out` 为公开退出落地页。
