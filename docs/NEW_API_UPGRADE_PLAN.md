# 类脑公益站 new-api 升级改造方案

> 文档状态：实施前设计稿  
> 基线：`new-api-latest@69a50029819a`（2026-09-15）  
> 现网参考：`new-api-gongyi@9772121497fd`（2026-02-28）  
> 目标：以最新版 new-api 为唯一主线，重新实现公益站必要能力，不把旧仓库整体合并回最新版。

## 1. 结论摘要

本次升级应采用“最新版 + 小范围扩展”的方式：

1. 签到功能不移植旧实现。最新版已经具备签到表、随机奖励、并发防重复、Turnstile、签到日历和后台配置，只需在最新版签到事务中增加“余额低于阈值才可签到”的资格条件。
2. Discord 不移植旧 `controller/discord.go`。最新版已经把 OAuth 重构为统一 Provider、服务端一次性 AuthFlow、显式 `login / bind / verify` 意图、绑定前重新验证和安全审计。应在该框架上增加 Discord 服务器及身份组校验。
3. “该 Discord 账户已被绑定”问题的主要根因是旧版用回调时的 session 状态猜测登录意图。最新版的显式意图模型正好消除这类误判；同时还应让“绑定到当前用户的同一 Discord 账号”幂等成功。
4. 上线前必须先检查 Discord 重复绑定和签到历史。当前两个版本的 `users.discord_id` 都只有普通索引，不具备数据库级唯一性；旧代码的 `RowsAffected == 1` 在存在多条重复数据时还可能错误地返回“未占用”。
5. 数据升级应只新增、回填，不在首个版本删除旧字段、旧配置或 `checkin_logs`，以保留快速回滚能力。

本文将用户描述中的“指定的 IP”按旧代码实际功能理解为“指定的身份组 ID（Role ID）”。旧仓库没有 Discord IP 校验实现；如果确实需要登录来源 IP 白名单，应作为另一项需求单独设计，不能混入 Discord 身份组校验。

## 2. 现状差异

| 能力 | 公益站旧版 | 最新版 | 改造判断 |
|---|---|---|---|
| 签到 | 自建 `checkin_logs`，固定奖励，余额阈值，UTC+8 | 内置 `checkins`，随机奖励区间，日历统计，服务端本地时区，Turnstile | 以最新版为准，补阈值和明确时区 |
| Discord OAuth | 独立 Controller；session 中有 `id` 就进入绑定；state 存 session | 统一 OAuth Provider；服务端 AuthFlow；显式意图；10 分钟有效；原子消费；绑定与发起会话绑定 | 只扩展最新版 Provider |
| 服务器校验 | `guilds` + `guilds.members.read`，注册和登录均校验 | 未实现 | 增加 Provider 级准入校验钩子 |
| 身份组校验 | 多个 Role ID，满足任意一个即可 | 未实现 | 保持 any-of 语义并做输入校验 |
| Discord 归属唯一性 | `discord_id` 普通索引，先查后写 | 仍为普通索引；最新版对 Telegram 已引入原子归属表 | 将 Discord 纳入原子 ExternalIdentityClaim 机制 |
| 前端 | React 18 / Semi UI | React 19 / TypeScript / Base UI / Tailwind | 在最新版组件内重做，不复制 JSX 页面 |

不建议执行目录级 diff 后批量拷贝。九个月间，认证、会话、权限、前端、数据库迁移和账务安全均已有结构性变化，整块移植会重新引入旧路径和已修复风险。

## 3. 已定位的 Discord 绑定故障

旧版回调的核心分支是：

```text
Discord 回调
  └─ session.id 存在？
       ├─ 是：DiscordBind → Discord ID 已存在 → “该 Discord 账户已被绑定”
       └─ 否：DiscordOAuth → 按 Discord ID 查找用户并登录
```

这会把“浏览器里还留有 session”错误地等同于“用户正在执行绑定”。旧版登录页发起 Discord OAuth 前没有可靠地结束已有会话，因此以下情况都可能触发误判：退出请求未成功、旧 Cookie 未清掉、多域名/反向代理导致 Cookie 不一致，或用户在仍登录时打开登录页。

旧仓库 2025-12-24 至 12-28 的三次修复主要调整了 redirect URI 和判断 session 字段，仍未改变“从 session 猜意图”的根本模型。当前代码还保留了以下问题：

- OAuth state 没有可靠地单次消费；
- 客户端可通过查询参数影响 token exchange 使用的 `redirect_uri`；
- 登录和绑定共用同一回调分支，绑定缺少明确的发起上下文；
- `discord_id` 没有数据库级唯一归属保证，先查后写存在竞态；
- `IsDiscordIdAlreadyTaken` 使用 `RowsAffected == 1`，重复数据超过一条时会判断错误；
- Discord API 错误处理、超时、限流和审计粒度不足。

### 目标行为

- 登录流程只能使用服务端创建的 `intent=login` AuthFlow，与浏览器是否残留登录 session 无关。
- 绑定流程只能使用 `intent=bind` AuthFlow，且必须匹配发起时的 user ID、session ID、session version 和一次性安全证明。
- state 过期、重放、provider 不匹配、intent 不匹配或会话改变时一律拒绝。
- 同一 Discord ID 已归属当前用户时，绑定接口幂等返回成功；归属其他用户时拒绝。
- 已软删除用户的 Discord 归属默认继续保留，防止删除账号后身份被接管；释放必须走显式管理员恢复/处置流程。

## 4. 目标架构

### 4.1 Discord OAuth 与准入验证

```mermaid
sequenceDiagram
    participant B as 浏览器
    participant N as new-api
    participant D as Discord
    participant DB as 数据库

    B->>N: POST /api/oauth/state {provider: discord, intent}
    N->>DB: 创建一次性 AuthFlow（10 分钟）
    N-->>B: state
    B->>D: Authorization Code + 所需 scopes + state
    D-->>B: code + state
    B->>N: GET /api/oauth/discord?code&state
    N->>DB: 校验 provider/intent/会话/有效期
    N->>D: 服务端用固定 redirect URI 换 token
    N->>D: /users/@me
    N->>D: /users/@me/guilds/{guild_id}/member
    N->>N: 校验服务器、pending 状态及 Role ID
    N->>DB: 原子消费 AuthFlow，并登录或写入身份归属
    N-->>B: 登录/绑定结果
```

实现原则：

1. 在 `oauth.Provider` 旁增加可选能力接口，例如 `AccessVerifier`，接收 `context.Context`、`OAuthToken`、`OAuthUser` 和 intent。只有 Discord 实现它，避免迫使其他 Provider 添加空实现。
2. 验证应发生在 `ExchangeToken`、`GetUserInfo` 成功之后，创建用户、建立绑定或 `setupLogin` 之前。无论验证成功或业务拒绝，流程都必须按设计消费，避免同一个 state 重试。
3. 已知目标 Guild ID 时，直接调用 Discord `GET /users/@me/guilds/{guild.id}/member`。它同时证明成员关系并返回 roles，因此只需 `identify` 和 `guilds.members.read`，不必额外读取用户全部服务器列表。Discord 官方文档说明该端点需要 `guilds.members.read`；`identify` 用于读取当前用户资料。
4. Access Token 仅在本次请求内存中使用，不入库、不返回前端、不写日志。Client Secret 继续使用最新版的掩码更新逻辑。
5. Discord API 请求统一使用带 context 的 HTTP request、合理的总超时、响应体大小上限，并区分 `401/403`、`404`、`429`、`5xx`、超时和响应格式错误。外部服务异常时失败关闭，但向用户返回可重试的通用错误。
6. 公开状态接口只暴露 `discord_guild_verify_enabled`，供前端选择 scope；不得暴露 Guild ID、Role ID 或 Client Secret。
7. redirect URI 只能由服务端 `ServerAddress` 和固定回调路径生成，前端传入的 `redirect_uri` 不参与 token exchange。Discord Developer Portal 必须登记完全相同的 HTTPS 地址。
8. 最新版 AuthFlow 已实现随机 state、服务端存储、过期和原子单次消费，但登录型 flow 当前不记录已登录用户身份。实施时还应把它绑定到发起浏览器的匿名预认证 session（或等价的 HttpOnly、Secure、SameSite=Lax flow cookie），回调时比对后再消费；不能用 localStorage 充当安全绑定。

推荐的配置模型：

```go
type DiscordSettings struct {
    Enabled            bool
    ClientId           string
    ClientSecret       string
    GuildVerifyEnabled bool
    RequiredGuildId    string
    RequiredRoleIds    string // 逗号分隔，any-of
}
```

配置约束：

- 开启服务器验证时 `RequiredGuildId` 必填；
- Role ID 非必填；填写多个时，用户具备任意一个即通过；
- Guild ID 和 Role ID 必须是可解析的 Discord Snowflake，无空项、无重复项，并限制总数量；
- Role ID 存在但 Guild ID 为空时禁止保存；
- Discord 返回的 member `pending=true` 时默认不通过，待用户完成服务器成员筛选后再登录；
- 配置读取失败或运行时配置矛盾时失败关闭，不允许静默跳过验证。

建议注册、登录均执行校验，绑定也执行同一校验，避免先绑定一个不合格账号再通过其他路径触发异常状态。需要注意：这只限制“使用 Discord 登录/绑定”，不会自动踢出已有 session，也不会阻止用户使用密码、Passkey 或其他 OAuth 登录。如果业务要求“所有访问都必须持续保有 Discord 身份组”，需要另行设计周期复验和 session 撤销策略。

### 4.2 Discord 身份唯一归属

不要仅依赖 `users.discord_id` 的“先查询、后更新”。建议复用最新版已有的 `external_identity_claims`：

- 新增 provider 常量 `discord`；
- 启动迁移时将所有非空 `users.discord_id` 回填为 `(provider=discord, subject=discord_id, user_id=id)`；
- 依靠 `(provider, subject)` 和 `(provider, user_id)` 两个唯一索引保证一个 Discord 账号只属于一个本地用户、一个本地用户只绑定一个 Discord 账号；
- Discord 登录、注册、绑定、解绑、删除用户均在同一事务中维护 claim 和兼容列；
- 首个版本继续保留 `users.discord_id` 作为兼容读模型，避免大范围改动和方便回滚。

回填遇到重复 Discord ID 时必须中止启动/迁移并报告冲突用户 ID，不能自动选择最早或最新用户。重复归属属于账号安全事件，必须人工核查。

同时将 `IsDiscordIdAlreadyTaken` 改为 `count > 0` 或返回明确 error，查询用户时对 0、1、多条分别处理，不再吞掉数据库错误。

### 4.3 签到额度阈值

以最新版 `operation_setting.CheckinSetting` 为基础新增：

```go
QuotaThreshold int    // 只有 current_quota < threshold 才可签到
Timezone       string // 默认 Asia/Shanghai
```

保留最新版 `MinQuota` / `MaxQuota` 随机奖励能力。公益站原来的固定奖励通过 `MinQuota = MaxQuota = checkin.reward_quota` 等价迁移。阈值语义固定为严格小于，不再保留容易误配的 inclusive 开关：

| 当前额度 | 结果 |
|---:|---|
| `< QuotaThreshold` | 可签到 |
| `= QuotaThreshold` | 不可签到 |
| `> QuotaThreshold` | 不可签到 |

资格校验不能只在 Controller 或事务前执行，否则并发消费/充值会造成检查时与写入时状态不一致。签到记录写入、阈值条件更新余额必须位于同一数据库事务：

1. 校验配置快照：`0 <= min <= max`、`threshold > 0`，且奖励不会使额度溢出；
2. 生成服务端奖励值和配置时区下的 `checkin_date`；
3. 使用条件更新：仅当 `users.id = ? AND quota < threshold` 时增加额度，并检查 `RowsAffected == 1`；
4. 在同一事务插入 `(user_id, checkin_date)` 唯一签到记录；任一步失败整体回滚；
5. 提交成功后再更新缓存和写系统日志。

具体语句优先由 GORM 表达，并同时支持 SQLite、MySQL 5.7.8+、PostgreSQL 9.6+。不要沿用旧版“先写签到日志，额度增加失败也返回成功”的行为；该行为可能产生记录与余额不一致。

状态接口在最新版数据基础上增加：

```json
{
  "current_quota": 900000,
  "quota_threshold": 1000000,
  "can_checkin": true,
  "ineligible_reason": ""
}
```

前端按钮是否禁用只用于体验，后端必须独立执行同样的资格检查。错误码建议稳定区分 `CHECKIN_DISABLED`、`CHECKIN_ALREADY_DONE`、`CHECKIN_QUOTA_NOT_BELOW_THRESHOLD` 和 `CHECKIN_TEMPORARILY_UNAVAILABLE`，显示文案走现有 i18n。

## 5. 数据与配置迁移

### 5.1 上线前只读审计

至少执行以下检查，并保存结果：

```sql
SELECT discord_id, COUNT(*) AS cnt
FROM users
WHERE discord_id IS NOT NULL AND discord_id <> ''
GROUP BY discord_id
HAVING COUNT(*) > 1;

SELECT user_id, checkin_date, COUNT(*) AS cnt
FROM checkin_logs
GROUP BY user_id, checkin_date
HAVING COUNT(*) > 1;
```

另需统计：非空 Discord 绑定数、软删除用户绑定数、`checkin_logs` 总数和日期范围、无对应用户的签到记录数、当前签到配置值。生产库先做一致性快照和可恢复备份，再执行任何迁移。

### 5.2 配置映射

| 旧配置 | 新配置 | 规则 |
|---|---|---|
| `checkin.enabled` | `checkin_setting.enabled` | 原值复制 |
| `checkin.reward_quota` | `checkin_setting.min_quota`、`max_quota` | 两者设为相同值，保持固定奖励 |
| `checkin.quota_threshold` | `checkin_setting.quota_threshold` | 原值复制 |
| `checkin.quota_threshold_inclusive` | 不迁移 | 目标语义固定为严格 `<`；若旧值为 true，迁移前告警 |
| `discord.guild_verify_enabled` | 同名 | 新版结构重新注册后直接读取 |
| `discord.required_guild_id` | 同名 | 校验 Snowflake 后保留 |
| `discord.required_role_ids` | 同名 | 去空格、去重后保留 |

迁移必须幂等：仅当新键不存在时从旧键导入，并记录“已迁移版本”；重复启动不得覆盖管理员在新版后台保存的新值。旧键首版保留但不再作为运行时来源。

### 5.3 签到历史

旧表 `checkin_logs` 与新版 `checkins` 不同。建议回填：

- `user_id` → `user_id`
- `checkin_date` → `checkin_date`
- `reward_quota` → `quota_awarded`
- `created_at` → Unix 秒 `created_at`

`quota_before`、`quota_after` 在新表没有对应字段，保留在旧表用于审计，不强行丢弃。目标记录已存在时比较奖励值：完全一致则跳过，不一致则中止并输出冲突清单。迁移后核对每用户总次数与总奖励额度。

### 5.4 会话处理

切换到新版时建议使旧版 Web session 全部失效，要求用户重新登录，避免把旧 cookie 和旧会话语义带入新认证框架。不要仅靠前端清理 localStorage。是否轮换 session secret 取决于密钥是否可能泄露；正常升级无需顺带轮换所有密钥。

## 6. 预计代码改动位置

后端：

- `setting/operation_setting/checkin_setting.go`：签到阈值、时区和配置校验；
- `model/checkin.go`：同事务资格判断、奖励入账和唯一签到；
- `controller/checkin.go`：稳定错误码及状态字段；
- `setting/system_setting/discord.go`：Guild/Role 配置及规范化；
- `oauth/provider.go`、`oauth/discord.go`：可选验证接口、Discord member 请求与校验；
- `controller/oauth.go`：在登录/注册/绑定落库前调用验证，并正确消费失败流程；
- `model/external_identity_claim.go`、`model/account_security.go`、`model/main.go`：Discord 原子归属及幂等回填；
- `controller/misc.go`：仅公开“是否需要额外 scope”的布尔值；
- `i18n/`：后端错误码和中英文文案；
- 新增一个聚合的升级迁移实现，包含配置、签到历史和 Discord claim 的幂等迁移。

前端：

- `web/src/features/auth/lib/oauth.ts`：启用验证时请求以空格分隔的 `identify guilds.members.read`（交给 `URLSearchParams` 编码，不手写 `+`）；
- `web/src/features/auth/types` 及状态读取：接收验证开关；
- `web/src/features/system-settings/auth/oauth-section.tsx`：Guild ID、Role ID 和开关；
- `web/src/features/system-settings/general/checkin-settings-section.tsx`：阈值与时区；
- `web/src/features/profile/components/checkin-calendar-card.tsx`：展示资格原因并禁用按钮；
- `web/src/i18n/locales/*.json`：同步所有现有语言键。

## 7. 安全基线

本改造至少按 OWASP ASVS 5.0 Level 2 的认证、会话与 OAuth 控制设计，并参考 OWASP OAuth2、Authentication、Session Management Cheat Sheet。直接适用的控制包括 V10.1.1（token 仅交给必要组件）、V10.1.2（回调绑定同一 user-agent session 与 transaction）、V7.2.1（后端可信服务验证 session）、V7.2.4（认证后轮换 session）、V7.5.1（修改认证属性前重新认证）以及 V7.4.1（登出后终止 session）：

- 使用 Authorization Code flow；如 Discord 客户端能力和现有架构允许，应加入 PKCE S256；
- state 必须随机、短时、单次使用，并绑定 provider、intent 和发起会话；
- redirect URI 使用服务端固定值并与 Discord 注册值精确匹配，禁止任意回调地址；
- 绑定属于敏感账号操作，保留最新版的重新验证、安全证明、会话版本检查和安全通知；
- 登录成功后沿用最新版 session 轮换/创建逻辑；登出必须服务端终止会话；
- 对 OAuth state、Discord API 和签到端点设置速率限制；签到继续保留 Turnstile；
- 日志不得包含 authorization code、access/refresh token、client secret、session ID、state 原文或安全证明；
- 审计记录只包含本地用户 ID、操作类型、provider、结果码和时间等非秘密上下文；
- 用户可见错误避免泄露某 Discord ID 具体绑定到哪个本地账号；
- 所有校验在后端执行，前端 scope 和按钮状态不构成安全边界。

参考：

- [OWASP OAuth2 Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/OAuth2_Cheat_Sheet.html)
- [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [OWASP ASVS 5.0 Level 2 controls](https://cornucopia.owasp.org/taxonomy/asvs-5.0/level-2-controls)
- [Discord OAuth2 and Permissions](https://docs.discord.com/developers/platform/oauth2-and-permissions)
- [Discord User Resource / Current User Guild Member](https://docs.discord.com/developers/resources/user)

升级到最新版能够减少旧分支长期不维护带来的暴露面，但不能据此宣称“已无安全问题”。实施阶段仍需对 Go、前端依赖、容器镜像、配置和部署入口执行漏洞扫描，并逐项处理可达漏洞。

## 8. 测试与验收

### 8.1 Discord 必测用例

- 已绑定用户正常 `intent=login`，即使浏览器存在旧/其他 session，也只能登录，不能进入绑定分支；
- 未绑定用户在允许注册时创建账号并建立唯一 claim；关闭注册时不创建；
- Guild 成员且具有任一允许 Role 时通过；非成员、缺 Role、`pending=true` 时拒绝；
- Discord 返回 401、403、404、429、5xx、超时、空 token、畸形 JSON 时均失败关闭且不泄露 token；
- state 缺失、过期、重放、provider/intent 不匹配时拒绝；
- 绑定回调与发起 user/session 不匹配、会话已撤销或安全证明失效时拒绝；
- 同一用户重复绑定同一 Discord ID 幂等成功；绑定其他用户占用的 ID 拒绝；
- 两个用户并发抢占同一 Discord ID，数据库最终只能有一个 owner；
- 软删除用户的 Discord ID 不可被新用户接管；
- Guild/Role 配置为空、非法、重复、超长时后台拒绝保存。

### 8.2 签到必测用例

- 余额分别为 `threshold-1`、`threshold`、`threshold+1`；只允许第一种；
- `min=max` 时严格保持旧版固定奖励；随机区间边界正确；
- 同一用户并发签到只成功一次，记录与额度变更原子一致；
- 阈值判断与并发充值/消费交错时，事务后状态符合规则；
- 奖励或额度接近整数上限时不溢出、不产生负额度；
- Asia/Shanghai 跨日、月末和夏令时型时区边界正确；
- 功能关闭、Turnstile 失败、数据库失败时不发奖励；
- 历史迁移重复执行不新增重复记录，统计总数与额度一致。

### 8.3 验证矩阵

必须在真实 SQLite、MySQL 5.7.8+、PostgreSQL 9.6+ 上分别验证：

1. 空库首次启动；
2. 从最新版数据库升级；
3. 从脱敏的公益站数据库副本升级；
4. 连续启动两次，确认迁移幂等；
5. 回滚旧二进制，确认未删除的旧表与旧配置仍可读。

工程检查至少包括 `go test ./...`、`go build ./...`、前端 typecheck/build/test、OAuth 定向回归测试和数据库迁移测试。依赖安全检查建议加入 `govulncheck`、前端依赖审计和容器镜像扫描，并记录工具版本、日期与处置结果。

## 9. 上线步骤与回滚

1. 从 `new-api-latest` 建立长期维护分支；公益站仓库只作为行为参考，不再接收上游合并。
2. 先实现数据库审计命令/迁移 dry-run，在生产只读副本运行并人工处理 Discord 冲突。
3. 完成功能和三数据库测试，使用脱敏生产快照做两次完整演练并记录耗时。
4. 在 Discord Developer Portal 登记新站点精确 HTTPS callback URI；暂不删除旧 URI。
5. 维护窗口停止旧实例写入，备份数据库和配置，记录旧镜像 digest/二进制版本。
6. 运行迁移，新功能初始保持关闭；完成行数、唯一归属、签到汇总和基础登录检查。
7. 先开启 Discord OAuth，再开启 Guild/Role 校验；用允许和拒绝账号各验证一次。最后开启签到阈值。
8. 灰度观察 OAuth 成功率、各类拒绝码、Discord 429/5xx、签到冲突率和额度异常，再全量。

回滚时停止新版写入，恢复旧应用与升级前数据库快照。首版虽然保留旧表和旧键，但新版期间新增的用户、绑定、签到和额度变更无法由旧版完整理解，因此不能只替换二进制而忽略数据回滚。任何产生过真实业务写入的回滚都应先导出增量并制定对账方案。

## 10. 实施拆分

建议拆为四个可独立审查的变更：

1. **迁移与数据安全**：只读审计、Discord claim、配置映射、签到历史迁移；
2. **签到阈值**：后端原子事务、API/i18n、后台和个人页；
3. **Discord 准入**：Provider 验证、scope、后台配置、错误处理；
4. **认证回归与上线保障**：幂等绑定、并发测试、三数据库矩阵、部署与回滚脚本。

每个变更均应可在功能开关关闭时部署。Discord 唯一归属和旧数据冲突检查属于认证完整性修复，不应依赖 Guild 验证开关。

## 11. 完成标准

只有同时满足以下条件才可认为升级完成：

- 两项公益功能均基于最新版架构实现，旧 Controller/页面未被整块复制；
- 已解释并覆盖“登录误入绑定”的回归场景；
- Discord 归属在数据库层可证明单一且迁移无冲突；
- 签到阈值与奖励入账在同一事务中，余额等于阈值时明确拒绝；
- 旧配置和签到历史完成幂等迁移及对账；
- SQLite、MySQL、PostgreSQL 的新装、升级、重复启动验证均通过；
- OAuth 的失败、过期、重放、会话错配、并发抢占和外部 API 异常测试通过；
- 生产备份、灰度指标、告警阈值和数据级回滚方案已演练。
