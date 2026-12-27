# 1017K Passport / 1017K 统一通行证

## Deployment

For a Cloudflare deployment, set the instance build variables `EDGE_EVER_1017K_APP_ORIGIN` and `EDGE_EVER_1017K_AUTH_ORIGIN` to the registered HTTPS origins on first deployment. The generated Wrangler configuration uses app ID `edgeever`, the `1017-key.AuthService` service binding, and runs the Worker first for `/auth/*`. Subsequent deployments inherit the production origins. Provision `APP_SECRET`, `TX_SECRET` and a dedicated `EDGE_EVER_CREDENTIALS_ENCRYPTION_KEY` as runtime secrets.

Apply migration 0060. Register the exact callback `<APP_ORIGIN>/auth/callback` at the center and grant the intended user before enabling the application. Associate a previously verified center subject ID with the existing EdgeEver user ID in `passport_identities`. The IDs are unique and the local workspace membership remains authoritative for data ownership. When a previously unseen passport subject has a matching `admin` or `user` grant, the first authenticated workspace request creates a new isolated workspace and its stable identity mapping. Guests have no local account or workspace provisioned. A username collision with an existing local account requires an operator-verified association; no existing workspace is claimed by name.

| Entry point | Authorization |
| --- | --- |
| Public shares, public forms, health and release | Existing public rules, including share passwords |
| Workspace data API | Verified `admin` or `user` role and matching permission, linked enabled local account and existing workspace checks; CSRF for browser mutations |
| Instance administration | Matching `admin` role and permission; data access remains scoped to the administrator’s own workspace |
| Account credentials and sessions | Managed through the center; legacy password and session API disabled for passport instances |
| API tokens and MCP | Existing scoped machine tokens and workspace checks |

### Application permissions

Enter the same single value in the 1017K application's Role and Permissions fields.

| Role | Permission | Access |
| --- | --- | --- |
| `admin` | `admin` | All own-workspace features and instance-level management |
| `user` | `user` | All features in the user's own workspace, including AI, plugins, sharing, data export, tokens and MCP |
| `guest` | `guest` | Public content and forms under the same rules as an anonymous visitor; no local account or workspace |

An unmatched role or permission is denied. A user demoted to guest loses access to their workspace, and its existing data is retained until they are authorized again. Existing scoped machine tokens, public shares and public forms have independent credentials; revoke those separately when necessary.

After the new login is verified, revoke/delete legacy human sessions and login attempts, invalidate local password hashes, and remove obsolete password secrets. Check stored AI and external storage credentials first; existing data encrypted under the original password must be migrated to the dedicated encryption key before removing it. Maintain the existing local users and workspace IDs. Native clients using legacy interactive bearer sessions require a separate client-authentication integration; the Cloudflare browser flow uses host-only cookies. Local and self-hosted installations without passport configuration continue to use their existing authentication.

The browser UI vendors `1017k-ui.js` from the same SDK commit as the server. It mounts the official login button and account menu on the signed-out screen, workspace sidebar and account settings. EdgeEver applies its own font, theme, accent and control styling through the host and Shadow DOM adapter. The SDK handles account navigation and confirmed local/global logout; `/signed-out` is a public landing route.

## 部署与授权

Cloudflare 首次接入时设置实例构建变量 `EDGE_EVER_1017K_APP_ORIGIN` 和 `EDGE_EVER_1017K_AUTH_ORIGIN`，填写已经登记的 HTTPS origin。生成配置使用应用标识 `edgeever`、`1017-key.AuthService` 服务绑定，并使 `/auth/*` 优先经过 Worker。后续部署继承生产 origin。将 `APP_SECRET`、`TX_SECRET` 和独立的 `EDGE_EVER_CREDENTIALS_ENCRYPTION_KEY` 配置为运行时 Secret。

应用迁移 0060。在中心登记精确回调地址 `<APP_ORIGIN>/auth/callback`，授予目标用户角色后启用应用。在 `passport_identities` 中将核实后的中心稳定用户 ID 关联已有 EdgeEver 用户 ID，两者均唯一，业务工作区成员关系继续决定数据归属。中心为新账号授予匹配的 `admin` 或 `user` 角色和权限后，首次登录自动创建独立工作区和稳定身份映射。`guest` 不创建本地账号或工作区。若用户名与既有本地账户冲突，必须由操作者核实稳定 ID 并建立关联，禁止按用户名合并或认领工作区。

| 入口 | 鉴权规则 |
| --- | --- |
| 公开分享、公开表单、健康检查与版本信息 | 原有公开规则及分享密码 |
| 工作区数据 API | 验证匹配的 `admin` 或 `user` 角色与权限、已关联且未停用的本地账户、现有工作区权限；浏览器写操作验证 CSRF |
| 实例管理员操作 | 匹配的 `admin` 角色与权限；业务数据仍隔离在自己的工作区 |
| 账户凭证和登录会话 | 通过中心管理；通行证实例禁用旧密码及会话 API |
| API Token 与 MCP | 原有机器 Token、作用域和工作区权限 |

### 应用权限清单

在 1017K 的应用授权中，角色和权限填写同一个值即可。

| 角色 | 权限 | 可用功能 |
| --- | --- | --- |
| `admin` | `admin` | 自己工作区的全部功能及实例级管理 |
| `user` | `user` | 自己工作区的全部功能，包括 AI、插件、分享、导出、API Token 和 MCP |
| `guest` | `guest` | 与游客相同的公开内容及表单权限，不创建本地账号或工作区 |

角色与权限必须匹配。原有用户降为 guest 后即失去工作区访问权限，已有数据保留，重新授权后可恢复访问。已经签发的机器 Token、公开分享及公开表单继续按独立凭据校验，需要撤销时单独处理。

新登录验收后撤销或清除旧人工会话、登录失败记录，使本地密码散列失效并删除过时的密码 Secret。删除前先检查 AI 与外部存储凭证，若存在使用旧密码加密的数据，应先迁移至独立加密密钥。保留已有用户、工作区及其数据。使用旧交互式 Bearer 会话的原生客户端需要单独接入客户端登录流程，Cloudflare Web 端使用 Host-only Cookie。无通行证配置的本地及自托管实例继续使用原有鉴权方式。

Web 端采用与服务端 SDK 同次提交的 `1017k-ui.js`，在登录界面、工作区侧边栏及账户设置中接入官方登录按钮和账号菜单。通过宿主和 Shadow DOM 样式适配同步 EdgeEver 的字体、主题、强调色及控件样式。SDK 提供账号导航、单应用与全局退出确认，`/signed-out` 为公开退出落地页。
