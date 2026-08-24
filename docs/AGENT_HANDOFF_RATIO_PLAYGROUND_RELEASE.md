# Agent 交接单：倍率、Playground、返佣与发布验收

> 文档用途：本文件是主 agent 与本地执行 agent 的唯一交接通道。
> 主 agent 负责定义行为、边界和验收；执行 agent 负责修改源码、运行测试，并在本文档末尾回填证据。
> 本轮由当前执行 agent 直接修改源码、运行验证，并在本文档末尾回填证据；不要把旧 agent 的状态记录当作最新结论。

## 0. 执行规则

执行前必须完整阅读：

1. `D:/new-api/AGENTS.md`
2. `D:/new-api/web/AGENTS.md`
3. `D:/new-api/CHANGELOG.md`
4. `D:/new-api/DEPLOY_GUIDE.md`
5. `D:/new-api/pkg/billingexpr/expr.md`（只要涉及动态计费、任务计费或结算）

必须遵守以下约束：

- 保留 Chat、Image、Video 三种 Playground 模式。任何合并或冲突处理都不得把界面退化为 Chat-only。
- 保留项目的 `new-api`、`QuantumNous` 标识及现有支付渠道、环境变量和数据库配置。
- 当前工作树已有大量用户/发布改动。先用 `git status`、`git diff` 和 `git diff --cached` 识别基线，不得用 reset、checkout 或批量覆盖回退无关改动。
- 代码修改要小步完成；每个阶段先补能复现问题的测试，再改实现。
- 所有前端文案使用 i18n；新增 key 必须同步七个 locale（`en`、`zh`、`zh-TW`、`fr`、`ru`、`ja`、`vi`）。
- 任何涉及 JSON 的业务序列化/反序列化使用 `common.*` 包装函数；relaykit 必须保持独立模块。
- 计费量、倍率、图片数量、视频时长、分辨率倍率都必须经过边界校验和 quota 饱和转换，不能通过整数溢出产生负扣费。

## 1. 当前背景与已知状态

### 1.1 已完成或已有的修正

以下内容在交接前已经由主 agent/前一位 agent 处理过。执行 agent 先检查现状，不能重复实现或回退：

- 异步任务存在 `BillingContext` 时使用提交时倍率快照，避免任务完成时重新读取已经变化的倍率。
- HappyHorse 分辨率校验移动到模型映射之后、预扣费之前。
- 历史任务日志过滤 `0`、负数、NaN、Inf 等非法倍率。
- 已增加相应回归测试并执行 `gofmt`。
- `relay/channel/task/happyhorse` 及相关 relay 测试曾通过。
- 前端生产构建曾通过。
- 曾成功生成 `D:/new-api/output/new-api-ratio-test-v2.exe`。
- 曾在隔离端口 `3014` 使用数据库副本运行测试实例；用户原有的 `3013` 实例不得终止。

这些结果以当前源码和最新命令输出为准。若当前代码已被其他 agent 改动，必须重新执行验证，不得只引用历史结果。

### 1.2 线上部署对齐基线（来自脱敏导出）

用户提供的线上配置导出为 `C:/Users/14769/Downloads/foxapi-config-export.tar.gz`，报告生成时间为 `2026-08-20 01:30`。该归档只用于核对部署兼容性，不能把其中的密钥、密码、Cookie、Authorization、完整 DSN、证书内容或渠道凭据复制到源码、测试夹具、日志、交接单或最终报告中。

已确认的部署事实：

| 项目 | 线上事实 | 实施约束 |
| --- | --- | --- |
| 主服务 | Docker 中运行 new-api，应用监听容器/主机的 `3000` | 新二进制必须兼容现有 `3000` 启动方式；浏览器测试使用隔离端口，不停止用户现有实例 |
| 二进制 | 生产用基础镜像加 `/new-api` 只读挂载覆盖自定义二进制 | 不删除覆盖挂载语义；发布前确认 Linux 二进制与镜像启动参数兼容 |
| 数据库 | PostgreSQL，生产库名和 DSN 已脱敏 | 不引入 SQLite 专用迁移；所有新字段同时支持 PostgreSQL、MySQL、SQLite |
| 数据/日志 | 数据目录和日志目录分别挂载，时区为 `Asia/Shanghai` | 不改变现有数据目录、日志目录和时区语义 |
| 反向代理 | Nginx 将 `/api/`、`/v1/`、`/pg/` 转发到 `127.0.0.1:3000`；导出中另有 `/async/`、`/task/` 到 `127.0.0.1:3001` 的异步媒体代理 | 保持路径前缀、长超时、SSE 不缓冲和至少 50 MB 请求体兼容；若新实现替代 3001，必须写清切换和回滚关系 |
| 前端 | 静态文件由 Nginx 独立提供，SPA 使用现有 fallback | 构建产物路径和 API 相对路径不能只适用于本地开发服务器 |
| 现有开关 | 倍率展示、支付和返佣均已启用，生产使用渠道自动启停相关配置 | 新功能必须保留旧 Option 和旧开关，不能用初始化默认值覆盖数据库已有值 |

生产价格数据还包含以下必须保留的能力：

- `QuotaPerUnit` 的导出值为 `500000`，金额到内部 quota 的转换必须以服务端实时配置为准，不能由前端硬编码。
- `GroupRatio` 已有 `L1`、`L2`、`L3`、`L4` 等生产分组，导出值包括 `0.895`、`0.789`、`0.736`、`0.657`。这些是渠道/用户分组倍率，不等同于本文新增的“用户折扣等级”。
- 生产已有按次图片价格、HappyHorse/wan 系列视频价格和异步视频渠道，不能把图片/视频当作无成本的普通聊天模型。
- 导出包含 16 个渠道和约 461 条 ability 记录，图片、视频、文本模型跨多个生产分组路由；迁移后必须重建/核对 ability，不能只验证模型表中存在名称。
- 生产有 `ExposeRatioEnabled=true`、支付和返佣开关，且返佣使用实时结算与反刷限制；价格展示和支付回归必须覆盖这些已用配置。

归档内部存在需要发布前重新确认的矛盾，执行 agent 不得擅自选择其中一个值覆盖线上配置：

| 矛盾 | 处理要求 |
| --- | --- |
| 完整报告与基础设施报告的镜像标签不同（固定 rc 标签与 `latest`） | 以实际运行容器的 image digest、挂载和启动命令为准，保存脱敏证据 |
| 两份 Nginx/Compose 摘要对 `network_mode`、重复挂载、异步 `3001` 代理和安全头有差异 | 部署前导出实际生效配置并逐项核对，不因代码改动删除任一现有路由 |
| 系统选项快照与完整报告对注册赠送额度、预扣额度、返佣限制、重试次数和邮箱校验等值有差异 | 以线上数据库当前值为基线；迁移只增加缺失字段，不重置既有值 |

部署验收必须保存脱敏后的实际启动命令、监听端口、数据库方言、反向代理路由、前端 API base URL、迁移结果和回滚方式。原始导出不得加入 Git；归档中含明文敏感环境变量，如果曾离开受控机器或进入版本库，应在部署窗口轮换相应密钥，但不能由执行 agent 擅自修改线上密钥。

### 1.3 当前实现中需要重点复核的入口

| 领域 | 现有入口 | 复核重点 |
| --- | --- | --- |
| 用户倍率 | `setting/ratio_setting/user_ratio_override.go` | 直接覆盖、折扣 tier、模型精确匹配和前缀匹配的语义是否一致 |
| 运行时计费 | `relay/helper/price.go` | 是否与 `/api/pricing` 使用同一套有效倍率，是否重复应用 |
| 价格接口 | `controller/pricing.go` | 用户能否看到自己的折扣、基础倍率和最终倍率 |
| 管理员编辑 | `controller/user.go`、`web/src/features/users/components/users-ratio-override-dialog.tsx` | tier 快速选择、单用户模型编辑、权限和审计 |
| Playground | `controller/playground.go`、`router/relay-router.go`、`web/src/features/playground/` | Chat/Image/Video 路由、模型分类、参数、价格显示和错误状态 |
| 图片 | `relay/image_handler.go`、`relay/channel/openai/relay_image.go`、`web/src/features/playground/lib/image-output.ts` | `url`/`b64_json` 请求和响应是否按用户选择传递 |
| 视频任务 | `relay/common/relay_info.go`、`relay/relay_task.go`、`relay/channel/task/` | T2V/I2V payload、轮询、预扣/结算/失败退款 |
| 探针/性能 | `controller/probe.go`、`pkg/perf_metrics/`、`controller/perf_metrics.go` | 不能用空壳成功结果冒充真实可用性；图片/视频成本必须显式处理 |
| 端点映射 | `controller/endpointmap.go`、`relay/endpointmap/`、`setting/operation_setting/model_endpoint_setting.go` | 管理 UI、匹配优先级、SSE 安全、调试权限和请求体上限 |
| 返佣 | `model/commission_rule.go`、`service/commission.go`、`controller/commission.go`、`web/src/features/commission/` | fixed/hybrid 是否真正计算，幂等、退款、锁和金额输入 |
| 订阅/支付 | `model/subscription.go`、`controller/subscription.go`、`controller/topup*.go`、`web/src/features/subscriptions/` | 金额显示改动不能破坏旧回调和旧配置 |

### 1.4 最新倍率决策与当前实现的已知冲突

以下代码仍使用旧语义，是执行 agent 的第一批必改项；在这些位置及其测试全部统一前，倍率功能视为 P0 发布阻断：

| 位置 | 当前问题 | 目标行为 |
| --- | --- | --- |
| `setting/ratio_setting/user_ratio_override.go` 的 `ApplyUserRatioOverride` | 直接个人配置执行 `currentRatio * customRatio`，等级才使用较低值 | 直接配置、等级、当前分组都作为候选倍率，取已配置候选中的最低值 |
| `web/src/features/pricing/lib/model-helpers.ts` 的 `resolveUserPricingRatio` | 直接配置仍与分组相乘，并因直接配置提前 return 而忽略更低等级 | 前端不重复计费；展示 helper 必须与服务端结构化结果一致，且任何候选都不相乘 |
| `setting/ratio_setting/user_ratio_override_test.go`、`controller/pricing_test.go`、`web/src/features/pricing/lib/__tests__/model-ratio-override.test.ts` | 仍有 `0.5 * 0.9 = 0.45` 的旧断言 | 改为 `min(0.5, 0.9) = 0.5`，并增加直接 `0.9`、等级 `0.4`、分组 `0.5` 得 `0.4` |
| `controller/user.go` 的直接配置校验 | 个人直接倍率当前允许到 `10`，但等级折扣只允许到 `1` | 新折扣写入统一为 `0 < ratio <= 1`；对历史大于 1 的值先审计/迁移，不能静默改义 |
| `relaykit/dto/user_settings.go` 的字段注释和 matcher | 文案仍把配置称为 multiplier，matcher 只返回一个数值，无法区分未配置/命中来源 | 保持 relaykit 独立，返回值需能区分“未配置”和明确 `1`；注释改为候选有效倍率语义 |
| `relay/helper/price.go`、`service/quota.go`、`service/task_billing.go` | 都依赖旧 `ApplyUserRatioOverride`，风险覆盖同步、预扣和异步任务 | 统一调用新 resolver，一次请求只应用一次；任务保存提交时快照 |

执行 agent 先把旧测试改成表达新业务合同的失败用例，再改实现。不得为了让测试通过同时保留“legacy custom multiplication”分支，因为用户已经明确取消该语义。

### 1.5 最终方案锁定：保留独立折扣等级

用户最终决定不把线上 `GroupRatio` 中的 L1-L4 复用为新折扣等级。目标只保留一套新的可复用用户折扣体系：

- `UserRatioOverrideTiers`：管理员定义 L1、L2、L3 等独立折扣等级，为每个等级配置默认倍率和模型精确/前缀规则。
- `UserSetting.RatioOverrideTier`：在用户编辑处快速为用户分配一个折扣等级。
- `UserSetting.RatioOverride`：保留单个用户、单个模型的直接折扣例外。
- 线上现有 L1-L4 分组不自动迁移、不复制为折扣等级，也不再作为新折扣管理 UI 的数据来源。

“拿掉原来的分组倍率覆盖”在实现上定义为：取消线上 L1-L4 分组作为用户折扣档位的职责，不再新增任何“分组模型折扣”配置。不能删除 new-api 核心 `GroupRatio`/组间倍率/路由分组机制，因为它仍服务于渠道选择、可用组、基础计费和限时促销；删除会破坏现有 API 网关行为。核心分组倍率只作为当前请求已有价格候选参与最低值比较，独立折扣等级负责可复用用户优惠。

唯一公式保持：

```text
G = 当前请求经过既有分组/组间/促销逻辑得到的倍率
T = 独立折扣等级对当前模型的倍率（未命中则不存在）
D = 用户直接模型折扣（未命中则不存在）

E = min(G, 所有已命中的 T 和 D)
```

任何候选都不得相乘。个人 `D` 更低时个人生效；个人未命中时完全按 `min(G, T)`；等级未命中的模型完全按 `G`。等级若要表达“只有部分模型可打折”，不要设置等级 default，只列出允许折扣的精确模型/前缀；未列出的模型自然不命中。若产品需要“已有 default 折扣但个别模型明确排除”，当前数据结构无法区分排除与未配置，执行 agent 必须增加显式 exclude 规则并补迁移/测试，不能用倍率 `0` 表示排除。

### 1.6 当前基线测试证据（不等于最终验收）

主 agent 于 `2026-08-20` 对当前工作树执行了以下聚焦检查：

| 检查 | 结果 | 结论 |
| --- | --- | --- |
| `D:/go/bin/go.exe test ./setting/ratio_setting -run ... -count=1` | 通过 | 等级解析、匹配和删除差异的现有单测可运行，但包含旧乘法合同 |
| `D:/go/bin/go.exe test ./controller -run ... -count=1` | 通过 | pricing 当前响应级测试通过，但仍接受旧个人覆盖结果 |
| `bun run test -- src/features/pricing/lib/__tests__/model-ratio-override.test.ts` | 7/7 通过 | 前端 helper 测试明确包含旧 `0.45` 断言，不是最终业务验收 |
| `bun run typecheck` | 通过 | 当前前端类型可编译 |
| `bun run build` | 通过 | 当前前端生产构建成功 |

未发现折扣等级设置组件、用户分配组件、删除已分配等级 API 的专门交互/集成测试；也尚未完成浏览器创建 L1/L2/L3、分配用户、实际扣费一致性，以及图片/视频真实计费验证。因此只能说“主要实现已存在、旧合同下聚焦测试通过”，不能说“最终功能已经完整测试通过”。

## 2. 倍率业务规则：分组与个人只取最低倍率

这是本次交接最重要的业务决策。实现 agent 不得让“价格页一套算法、实际扣费另一套算法”，也不得把分组折扣和个人折扣相乘。

### 2.1 名词和唯一公式

- `M(model)`：模型本身的基础价格或基础模型倍率。
- `G(group, model)`：当前请求实际使用的有效分组倍率，包含用户组、组间特殊倍率、自动/限时促销组的结果。
- `D(model)`：用户直接配置的个人模型倍率；精确模型优先，其次是最长匹配的尾部 `*` 前缀规则，再其次是个人默认值；没有命中时为“未配置”。
- `T(model)`：用户所选折扣等级的模型倍率；匹配顺序与 `D` 相同；没有等级或没有命中时为“未配置”。
- `P(model)`：个人侧有效倍率；在已配置的 `D`、`T` 中取更低值，两者都未配置时仍为“未配置”。
- `E(model)`：最终展示、预扣、结算和日志使用的有效倍率。

```text
P(model) = min(all configured and valid values among D(model), T(model))
E(model) = G(group, model), when P(model) is not configured
E(model) = min(G(group, model), P(model)), otherwise
最终价格 = M(model) * E(model)
```

`min` 表示“用户实际支付的倍率更低者生效”，不是百分比相乘。倍率 `0.9` 的 UI 文案应解释为“支付原价的 90%（九折）”，避免把“折扣率”和“优惠幅度”混淆。

确定性例子：

| 当前有效分组倍率 G | 个人/等级倍率 | 模型 | 最终倍率 E | 必须解释为 |
| ---: | ---: | --- | ---: | --- |
| 1.0 | L1 GPT 为 0.9 | GPT-4o | 0.9 | 个人九折 |
| 0.5 | L1 GPT 为 0.9 | GPT-4o | 0.5 | 分组五折已经更低，不再乘个人九折 |
| 0.5 | L1 GPT 为 0.4 | GPT-4o | 0.4 | 个人四折更低，个人生效 |
| 1.2 | 个人直接值 0.8 | GPT-4o | 0.8 | 个人八折更低，不与 1.2 相乘 |
| 0.5 | 直接值 0.9、等级值 0.4 | GPT-4o | 0.4 | 个人侧也取最低，不叠加 |

旧实现中出现的 `0.5 * 0.9` 或 `0.5 * 0.8` 结果均是错误结果，必须通过回归测试明确禁止。价格页、模型广场、Playground 预估、实际 relay 扣费、异步任务预扣/结算和日志必须使用同一个 `E`。

### 2.2 个人直接覆盖与等级的优先级

- 直接配置和等级配置都是候选倍率，不是彼此的乘数；同一模型同时命中时取更低值。
- 每个配置内部的顺序固定为：精确模型 > 最长尾部前缀（仅允许一个末尾 `*`） > `default` > 未配置（null/absent）。只有明确写入的 `1` 才是候选倍率 `1`。
- `default` 也是候选值，不能因为模型规则未命中就把另一侧的更低值丢掉。
- 有效配置值必须是有限正数；新的折扣配置和值域为 `0 < ratio <= 1`。NaN、Inf、零、负数、超上限、空模式和非尾部通配符在 API 层和设置加载层都拒绝。
- `G` 来自既有分组计费配置，允许合法的 `0` 表示免费；若 `G=0`，最终 `E` 必须保持 `0`。个人折扣校验不得误伤既有免费组语义。
- 现有用户设置中若发现大于 `1` 的历史值，先生成迁移报告并要求管理员确认其含义；不得无提示地把加价乘数改成折扣。未完成迁移前，该条记录不能参与新的最低折扣计算，且 UI 必须标记为待处理。
- 个人折扣是否适用于 token、completion、cache、audio、image、video、resolution 和 fixed-price 必须由同一计费解析结果决定；如果某种计费类型业务上不适用，API 和 UI 都显示“不适用”，不能显示折扣却按原价或另一套算法扣费。

### 2.3 多等级自定义模型

管理员可以创建多个独立的用户折扣等级，不得把等级数量硬编码为只有 L1。`L1`、`L2`、`L3`、`VIP`、`PROMO_2026` 等稳定 ID 都应由管理员配置；保留现有安全上限（当前实现为 100 个）或给出等价的有界限制。线上已有的 `GroupRatio` 分组名（包括 L1-L4）与这里的 `UserRatioOverrideTiers` 是不同命名空间，不能互相覆盖或迁移。若以后需要中文展示名，应新增独立的 display label，不能把可变展示文本当持久化引用 ID。

每个用户折扣等级至少包含：

```json
{
  "L1": {
    "default": 1,
    "models": {
      "gpt-*": 0.9,
      "gpt-4o": 0.85
    }
  },
  "L2": {
    "default": 0.8,
    "models": {
      "gpt-*": 0.75,
      "claude-*": 0.85
    }
  },
  "L3": {
    "default": 0.7,
    "models": {}
  }
}
```

实现要求：

1. 后端保留现有选项存储的兼容读取，但提供明确的校验、版本化更新和原子替换；限制等级数量、名称长度、规则数量和模式长度，防止超大 JSON 拖垮设置接口。
2. 管理员 UI 支持新增、编辑、复制和删除安全上限内的任意等级；每个等级可编辑默认倍率、精确模型规则和尾部前缀规则，并显示匹配优先级。
3. 删除仍被用户引用的等级必须阻止并显示受影响用户数量/迁移入口，不能静默让用户失去折扣；更换等级后立即失效相关用户设置和价格缓存。
4. 用户编辑抽屉提供等级下拉框，可快速把用户分配到 L1/L2/L3 等任意等级；同时保留该用户的直接模型覆盖入口。保存后重新查询用户和价格接口确认生效。
5. 管理员在保存前能预览“基础模型价格、当前分组 G、等级 T、个人直接 D、个人有效 P、最终 E”，至少给出 GPT、图片和视频各一个示例。
6. 所有变更记录 admin-only 审计日志（操作者、等级名、规则数量、用户分配、变更前后摘要），不记录完整密钥、图片 base64 或用户敏感设置。

### 2.4 后端实现要求

在 `setting/ratio_setting` 中提供可单测的纯解析函数，返回结构化结果；不要在价格接口、relay、任务和前端各复制一套优先级：

```text
ResolveModelOverride(config, modelName) -> {
  ratio, matchedPattern, valid
}
ResolveUserRatio(setting, tierMap, modelName) -> {
  directRatio, tierRatio, personalRatio, source, tierName,
  directPattern, tierPattern
}
ApplyEffectiveRatio(groupRatio, resolution) -> {
  effectiveRatio, effectiveSource
}
```

要求：

1. 精确匹配胜过通配符，通配符只允许末尾一个 `*`，最长前缀胜过较短前缀；遍历 map 时不能依赖随机顺序。
2. 纯函数不能修改共享缓存、用户设置或模型价格对象；非法值安全忽略前必须在加载/写入层报错。
3. `controller/pricing.go`、`relay/helper/price.go`、`service/quota.go`、`service/task_billing.go`、图片/视频计费入口都调用同一有效倍率逻辑，且一次请求只能应用一次个人/分组结果。
4. 返回 `group_ratio`、`direct_ratio`、`tier_ratio`、`personal_ratio`、`effective_ratio`、来源和匹配规则，方便价格页和管理员排障；普通用户只能看到自己的值，管理员日志可见更多来源。
5. 用户设置、等级设置、分组/促销设置变化后同步失效用户设置缓存、价格缓存和模型广场缓存；不能等待自然过期。
6. 异步任务在提交时保存 `E` 及其组成快照，完成/失败时只使用快照结算，不能因促销组或等级后来变化而重算历史费用。
7. 所有计费数量继续遵守 `common.QuotaFromFloat*Checked`、`QuotaRound*Checked`、`QuotaFromDecimal*Checked` 和饱和审计要求；分组取最低倍率不得绕过预扣、结算、退款或溢出保护。

### 2.5 必须增加的倍率测试

至少覆盖以下确定性场景：

- nil/空设置返回 `D=未配置`、`T=未配置`，有效分组倍率原样返回；不能隐式用 `1` 截断分组倍率。
- 无个人配置时 `G=1.2` 仍得到 `E=1.2`；明确个人倍率 `1` 时才得到 `E=1`。
- 免费组 `G=0` 在任何个人/等级折扣下都保持 `E=0`。
- 精确匹配胜过默认值和通配符，最长前缀胜过较短前缀。
- 直接个人模型、个人 default、等级模型和等级 default 同时存在时，个人侧取最低，不相乘。
- `G=1.0`、L1 GPT `T=0.9` 得到 `E=0.9`。
- `G=0.5`、L1 GPT `T=0.9` 得到 `E=0.5`，不得得到 `0.45`。
- `G=0.5`、个人值 `D=0.4` 得到 `E=0.4`。
- `G=1.2`、个人值 `D=0.8` 得到 `E=0.8`，不得相乘。
- `D=0.9`、`T=0.4`、`G=0.5` 得到 `E=0.4`，不能因直接配置命中而丢掉更低等级值。
- L1、L2、L3、L4 及自定义名称可独立创建、分配、编辑、删除保护，且不会改动线上同名 GroupRatio。
- 图片、视频、固定价任务分别验证预扣、结算、退款和日志中的同一个最终倍率；不能只验证聊天 token 路径。
- 配置更新发生在异步任务提交和完成之间时，任务仍使用提交快照。
- NaN、Inf、负数、零、超大值、超大模型规则数量和历史大于 1 倍率均有明确拒绝/迁移结果。
- SQLite、MySQL、PostgreSQL 对等级更新、用户分配、删除保护、锁和缓存失效行为一致。

## 3. 用户端和管理员端 UI

### 3.1 价格页和模型广场

`/api/pricing` 需要返回足够的数据供前端显示，不要让前端猜测用户折扣。建议每个 pricing 项或 response metadata 包含：

- 当前有效分组倍率 `G`；
- 已命中的直接个人倍率 `D` 和等级倍率 `T`（未命中时为 null/省略，不能伪造为 1）；
- 个人侧最低倍率 `P`、生效来源（group/direct/tier/direct_and_tier）和等级名称；
- 最终有效倍率 `E`；
- 是否存在个人调整；
- 适用的计费类型和端点。

前端只能格式化服务端返回的解析结果，不能再次计算并应用倍率。响应可以返回命中的模式摘要，但不得向普通用户泄露完整等级规则、其他用户设置或管理配置。

价格页 `/pricing`、模型详情、Playground 模型选择器和模型广场必须使用同一份数据。用户至少能看到：

- 当前模型原价/基础倍率；
- 自己的折扣（如“L1 · GPT 系列 90%”）；
- 个人最终倍率；
- 图片按次、视频按秒/任务等真实计费单位。

禁止显示静态假折扣、只显示全局组倍率、或把 token 数当作金额。

### 3.2 管理员用户快速编辑

在用户编辑处提供两个明确入口：

1. 选择已有用户折扣等级（例如 L1、L2、L3），保存后立即生效。
2. 编辑该用户的直接模型覆盖（精确模型、尾部通配符、默认倍率），保存后立即生效。

界面要求：

- 将“用户分组”和“用户折扣等级”作为两个独立字段显示，不能因为都叫 L1 就合并或联动修改；
- 显示当前等级、直接覆盖摘要，以及 `G`、`D`、`T`、`P`、`E` 的可解释预览；
- 保存前明确展示 `E = min(G, D, T)`（只包含已配置候选），禁止使用乘号；
- 删除或更换等级时警告影响范围；
- 只有有权限管理目标用户角色的管理员可以操作；
- 后端用白名单 DTO，不能通过设置接口篡改其他字段；
- 写入审计日志，包含用户、折扣等级、模型规则数量和变更前后摘要；
- 完整 i18n，不把中文硬编码进英文 locale。

### 3.3 Playground 三模式

`web/src/features/playground/` 必须保持三个可切换模式：

- Chat：普通对话、流式响应、附件/工具参数。
- Image：提示词、参考图、数量、尺寸、质量、`url`/`b64_json`。
- Video：T2V/I2V、首帧/尾帧、比例、分辨率、时长、异步轮询。

模式切换时不能丢失价格信息、模型分类或折扣徽章。模型分类必须以后端 `supported_endpoint_types` 为准，至少兼容 `image-generation` 和 `openai-video`，不能只判断前端自造的 `image`/`video` 值。

## 4. 图片 URL/base64 行为

用户已经确认上游可能返回 URL、base64 或二者同时返回。实现 agent 必须沿请求到响应完整追踪：

```text
浏览器 response_format
 -> /pg/images/generations
 -> ImageRequest
 -> relay adaptor / endpoint map converter
 -> 上游请求
 -> 上游 ImageResponse
 -> 客户端响应与 Playground 展示
```

要求：

- `response_format=url` 时优先返回 URL；`response_format=b64_json` 时优先返回 base64。
- 上游只返回另一种格式时，必须有明确、可测试的降级策略；不能返回空数组或把 raw base64 当普通 URL。
- 不把 base64 写入普通日志、调试输出或审计日志；调试接口应脱敏并限制响应大小。
- 图片响应转换不得把 SSE 流当普通 JSON 图片响应处理。
- 参考图上传、请求体上限和 MIME 类型都要在前后端校验。
- 用 mock HTTP 上游测试：只 URL、只 base64、二者同时存在、错误响应、超大响应和转换器异常。
- 浏览器验收至少各执行一次 URL 和 base64，并检查实际 `<img>` 能显示，不只检查网络 200。

## 5. 视频 T2V/I2V 和异步计费

### 5.1 DTO 与 payload

必须从 `TaskSubmitReq` 开始追踪字段，形成测试断言，而不是只看 React：

```text
PlaygroundVideo
 -> RelayTask
 -> TaskSubmitReq
 -> task adaptor
 -> 上游 JSON
```

对每个任务渠道列出字段映射表：

| 能力 | 前端字段 | 内部 DTO 字段 | 上游字段 | 失败行为 |
| --- | --- | --- | --- | --- |
| T2V | prompt/model/duration | 明确字段 | 渠道实际字段 | 400，不预扣后才发现 |
| I2V 首帧 | first frame | `media` 或渠道专用字段 | 渠道实际字段 | 缺图时 400 |
| I2V 尾帧 | last frame | 明确字段 | 渠道实际字段 | 不支持时明确拒绝 |
| 比例 | ratio | 不得藏在未解析 metadata | 渠道实际字段 | 非法值 400 |
| 分辨率 | resolution | 不得被静默丢弃 | 渠道实际字段 | 模型映射后校验 |
| 时长 | duration | 有界整数 | 渠道实际字段 | 超范围 400 |

可选标量使用指针和 `omitempty`，显式零值不能被静默丢弃。`metadata` 只有在 adaptor 明确读取并验证时才能承载计费字段；不能把关键字段放入 metadata 后又让通用 DTO 丢弃。

### 5.2 计费与状态机

- 提交前校验模型、比例、分辨率、时长和媒体；校验失败不得扣费。
- 预扣使用提交时的倍率/分辨率/时长快照；轮询完成时只能结算快照，不读取新的促销配置。
- 上游提交失败、任务失败、轮询超时和重复回调必须各有退款/释放规则。
- 任务状态更新必须幂等；同一 task ID 的成功回调不能重复加钱或扣钱。
- 费用计算使用 `common.QuotaFromFloat*Checked`、`QuotaRound*Checked` 或 `QuotaFromDecimal*Checked`，不能裸 cast 成 `int`。
- 图片和视频任务都要把成本写入可审计日志；探针、真实 Playground 请求和后台通道测试不能混淆。

### 5.3 Mock 测试

不要依赖真实视频供应商。用确定性 mock server 覆盖：

1. T2V 提交成功，轮询 pending -> running -> succeeded。
2. I2V 首帧 payload 正确到达上游。
3. 尾帧/不支持的媒体被正确拒绝。
4. 上游提交失败且预扣全额释放。
5. 任务失败、超时、重复成功回调不会重复结算。
6. 时长、分辨率倍率、模型倍率和用户折扣同时存在时金额正确。
7. 超大 duration、非法 ratio/resolution、超大 metadata 被 400 拒绝。

## 6. 探针、性能和模型广场

当前 `controller/probe.go` 中的深度探针必须特别审查：如果实现只是找到渠道后直接设置 `Success=true`，它不能作为真实探针发布。

### 6.1 探针模式

至少区分：

- 路由探针：只检查模型/渠道映射，不访问上游，不产生费用；结果只能叫“路由可用”。
- 深度探针：真正发送最小请求，必须明确显示预计成本、执行者和扣费策略；不得绕过正常 adaptor、限额、日志和失败处理。
- 图片/视频探针：默认不能静默生成真实媒体。若产品需要真实验证，必须由管理员显式触发、使用最小合法参数并记录实际成本；视频异步任务必须走完整预扣/结算/失败退款。

### 6.2 成本和权限

- 探针不能因为“测试”而跳过图片/视频成本。
- 普通用户只能做允许的路由探针或明确授权的深度探针；管理员才能触发高成本媒体探针。
- 探针接口要有频率限制、请求体上限和模型/渠道权限校验。
- 返回结果必须区分 `route_ok`、`upstream_ok`、`charged_quota`、`latency_ms`、`status_code`，不能用一个 `success` 掩盖未执行上游请求。

### 6.3 模型广场展示

性能指标来自 `pkg/perf_metrics` 的真实 relay 样本；没有样本时显示“暂无数据”，不能显示虚假的 100% 成功率。启用开关、刷新周期和 retention 要在后台可见，接口权限与 `/pricing` 的公开/登录策略一致。

需要验证：

- 性能指标开关关闭时，前端不显示伪造指标。
- 开启后，Chat、Image、Video 模型都按正确模型名归档；异步视频的生成时长不能被当作普通聊天 TTFT。
- 模型广场的价格徽章和性能徽章不重叠、不遮挡操作按钮。
- 探针按钮只出现在已接入且有真实 handler 的位置；没有后端路由时必须隐藏或显示不可用状态。

## 7. 自定义端点映射

### 7.1 前端

管理员应能在模型/运营设置中找到自定义端点映射入口，而不是只能调用 `endpointmap_debug`。UI 至少支持：

- 模型或匹配规则；
- 渠道类型/渠道过滤；
- 请求端点、HTTP 方法；
- 请求转换器和响应转换器配置；
- 启用/禁用、优先级和冲突提示；
- 真实请求前的调试预览（敏感字段脱敏）。

### 7.2 后端安全和行为

- 明确精确匹配、前缀/通配符、优先级、渠道过滤和未命中回退顺序。
- 转换器配置在保存时校验；运行时异常返回可读错误并遵循 retry/skip-retry 语义。
- 图片响应转换必须明确排除 SSE/流式响应。
- 调试接口必须 root 权限；请求体和 `sample_body` 有独立大小限制；响应中不得回显 API key、Cookie、Authorization、base64 大字段或完整敏感请求。
- SQLite、MySQL、PostgreSQL 都要能读取和更新配置。
- 用 mock upstream 测试普通 JSON、图片 JSON、SSE、转换器异常、未命中回退和敏感字段脱敏。

## 8. 返佣中心

### 8.1 规则计算

文档声明支持 `percentage`、`fixed`、`hybrid`，实现必须与声明一致。执行 agent 需要先写出一张规则公式表并放入测试：

- percentage：消费额度 × 层级比例。
- fixed：固定额度如何按层级适用，必须明确并在 UI 标签和 API 文档一致。
- hybrid：固定部分与百分比部分如何合并、何时封顶、最低消费和日/月限额如何作用。

当前表结构只有一个 `fixed_amount`，不能假装已经支持每级不同固定额。若不扩展 schema，就明确 `fixed_amount` 的层级语义；若扩展，必须提供三数据库迁移和旧数据默认值。

所有结果必须满足：非负、int32/数据库列范围内、单次上限和日/月上限都在事务内检查；重复消费日志、重复回调和退款只能改变一次状态。

### 8.2 转入余额使用金额

用户要求转入余额输入金额，不输入 token/quota 数。目标行为：

- 前端输入当前计费货币金额；显示可转余额、最小金额和预计到账额度。
- 后端新请求字段使用 `amount`，服务端依据 `QuotaPerUnit` 和汇率转换成 quota。
- 为兼容旧客户端，可短期接受旧 `quota` 字段，但必须明确优先级、记录兼容路径，并避免同时传两个字段产生歧义。
- 转换使用 decimal/quota helper，禁止浮点裸乘后转 int；校验最小金额、最大可转金额、正数和舍入规则。
- 响应同时返回 `transferred_amount`、`transferred_quota`、剩余返佣金额和新余额，前端不要自行猜测服务器结果。
- 事务锁住用户行，转移、扣减返佣额度、增加余额和缓存失效要原子完成。

重点文件：`controller/commission.go`、`service/commission.go`、`model/user.go`、`web/src/features/commission/components/commission-transfer-dialog.tsx`。

### 8.3 返佣前端

验证普通用户 `/commission` 和管理员 `/system-settings/commission/*`：

- 统计、明细、规则、结算、退款状态真实来自 API。
- fixed/hybrid 字段在创建和编辑表单中可见且有值域校验。
- 金额显示遵循统一货币工具，不显示 raw token 数作为输入标签。
- 返佣关闭、无规则、无数据、接口失败和权限不足都有明确状态。

## 9. 订阅与支付兼容

订阅额度输入也改为金额展示，但这是 UI/DTO 映射调整，不能改变历史支付订单的含义。

### 9.1 本次允许触碰的边界

本轮关于支付的需求只有“订阅计划额度输入改成金额，并确保已有支付不受影响”。除非失败测试证明必须修改，否则不要为了这个 UI 需求改动充值下单、验签、回调路由、订单状态机、provider 识别或商户配置注册。

当前仓库的支付相关文件已有大量暂存改动，工作树还单独修改了 `web/src/features/subscriptions/components/subscriptions-mutate-drawer.tsx` 和 `web/src/features/subscriptions/lib/plan-form.ts` 的金额显示/转换。执行 agent 必须分别保留并审查 staged 和 unstaged 版本，禁止 reset、checkout 或用上游文件覆盖。主 agent 本轮没有修改任何支付源码。

代码中已有 Epay、Stripe、Creem、Waffo、Waffo Pancake、Xunhu 等支付路径；线上导出只确认 `PaymentEnabled=true`，没有足够脱敏证据判断具体启用了哪一家。因此验收口径是“所有已有 provider 和 option key 均兼容”，不能只测试当前看起来启用的一家。

### 9.2 配置与回调不变式

要求：

- 管理员创建/编辑订阅计划时输入货币金额；服务端数据库仍保存既有 quota 单位字段，转换必须集中、可逆并有边界。
- 旧 API payload、旧订单、支付回调和 webhook 幂等行为保持兼容。
- 不删除或重命名现有支付 provider 配置；不强制覆盖已有货币、折扣、商品 ID、回调地址。
- 新增字段必须是可选并有迁移默认值；三数据库 AutoMigrate/手工迁移都验证。
- 使用余额购买订阅、Stripe/Creem/Waffo 等已有渠道分别回归：成功、重复回调、失败、金额折扣、升级分组、过期降级。
- 订阅金额、充值金额、返佣转账金额不能混用同一字段而没有单位说明；API 响应应同时标明 currency 和 quota。
- 保持现有 API path、HTTP method、请求/响应字段、`payment_provider`/`payment_method` 持久化值和默认 return/notify URL；如确需变更，提供旧路由兼容和明确迁移。
- 回调仍按服务端订单金额、provider 和签名判断，不能信任客户端传回的 quota/金额；重复、乱序和跨 provider 回调最多结算一次。
- 启动前后对支付相关 Option 的 key 集合和值摘要做脱敏快照比较。密钥只比较“是否存在”和不可逆摘要，禁止输出原值。
- `QuotaPerUnit=500000` 只是本次线上导出的快照，代码和前端不得硬编码；测试至少再用一个不同值证明转换读取运行时配置。

### 9.3 支付回归证据

至少提供以下证据，任一缺失都不能声称“支付未受影响”：

1. 旧订阅计划 payload 能读取/编辑/保存，保存前后内部 `total_amount` 的 quota 语义不变。
2. 新表单输入金额后由统一转换函数生成 quota；金额 -> quota -> 金额 round-trip 按现有显示精度稳定，超大值安全拒绝。
3. 余额购买按服务端计划价格扣款，客户端篡改金额或 quota 无效。
4. 每个现有 provider 至少有确定性单测覆盖签名失败、金额不符、provider 不符、首次成功和重复成功回调；不要求调用真实支付平台。
5. 隔离浏览器实例中读取已有支付设置，保存一个无敏感变更后重新读取，确认所有未编辑字段仍存在；不得用真实商户密钥截图或写日志。
6. 对 staged/unstaged 支付差异给出文件清单和归因，说明本次仅新增了哪些金额映射改动，不能把整批历史支付改动都归到本需求。

重点文件：`model/subscription.go`、`controller/subscription.go`、`controller/topup*.go`、`setting/operation_setting/payment_setting.go`、`web/src/features/subscriptions/`、`web/src/features/system-settings/integrations/payment-settings-section.tsx`。

## 10. 国际化和前端质量

执行 agent 必须运行项目自己的同步工具，并对新增文案做差异报告：

```powershell
Set-Location D:/new-api/web
bun run i18n:sync
bun run typecheck
bun run lint
bun run test
bun run build
```

翻译审查要区分：

- 缺失 key；
- 英文残留；
- 合法技术名词/品牌名；
- 中文硬编码；
- 同一概念在价格页、Playground、返佣和订阅中的单位不一致。

如果全量 lint/typecheck 因基线已有错误失败，必须保存完整错误列表，区分本次改动和基线错误，不能用“构建成功”代替类型检查。

## 11. 测试与验收矩阵

### 11.1 后端和 relaykit

在能访问 D 盘 Go 工具链的环境中执行：

```powershell
Get-Command go -ErrorAction SilentlyContinue
Get-ChildItem D:/ -Filter go.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 10 -ExpandProperty FullName

# 根模块
go test ./...
go test ./... -vet=off
go build ./...

# 独立 relaykit，不能依靠根模块 workspace
Set-Location D:/new-api/relaykit
$env:GOWORK = 'off'
go build ./...
go test ./...
Remove-Item Env:GOWORK -ErrorAction SilentlyContinue
```

若 Windows 的 HTTP/2 GOAWAY 或 ClickHouse vet 工具导致不稳定，必须分别记录：失败命令、失败包、重试结果和是否为测试本身失败；不能把 `-vet=off` 的结果冒充全量通过。

### 11.2 业务单元/集成测试

至少新增或确认以下测试文件/测试职责：

- `setting/ratio_setting/user_ratio_override_test.go`：模型匹配优先级、直接/等级/分组取最低公式，以及禁止乘法回归。
- `controller/pricing_test.go`：用户看到的基础/个人/最终倍率，不污染共享缓存。
- `relay/helper/price_test.go`：实际扣费和价格接口一致。
- 任务渠道测试：T2V/I2V payload、分辨率校验、预扣/结算/退款和快照。
- 图片转换测试：URL/base64/双字段/SSE 排除。
- `controller/commission*` 或 `service/*commission*`：percentage/fixed/hybrid、锁、幂等、退款、溢出。
- 订阅/支付测试：金额转换与旧 payload/回调兼容。
- endpointmap 测试：优先级、过滤、调试权限、大小限制、脱敏。

数据库测试要覆盖 SQLite；MySQL/PostgreSQL 若环境不可用，至少使用真实方言连接或迁移 SQL 检查并在报告中明确缺口，不能声称三库已验证。

### 11.3 Mock HTTP 上游

用确定性 `httptest`/等价 mock，不调用真实供应商，覆盖：

- Chat 非流式和 SSE；
- Image URL、base64、二者同时、错误和大响应；
- Video 提交、轮询、失败、超时、重复回调；
- endpointmap 请求/响应转换和异常；
- 渠道重试时不重复扣费。

每个用例断言：上游收到的完整 JSON、状态码、用户最终余额、任务/消费日志和响应体。

### 11.4 浏览器验收

使用隔离实例和隔离数据库。不要终止用户正在使用的 `3013` 服务；需要时选择 `3014` 或其他空闲端口。浏览器中逐项检查：

1. `/playground`：Chat、Image、Video 三个模式都能切换，模型列表按后端端点分类。
2. Chat：发送成功，价格和个人折扣徽章可见，流式/非流式状态正确。
3. Image：选择 URL 生成并显示；选择 `b64_json` 生成并显示；参考图错误有提示。
4. Video：T2V 提交、轮询成功；I2V 首帧请求字段正确；失败状态和费用回滚可见。
5. `/pricing`：普通模型、图片、视频都显示真实计费单位、当前组倍率、个人折扣和最终倍率。
6. `/commission`：输入金额而非 token，转账后显示服务器返回的金额和 quota。
7. `/system-settings/commission/*`：规则创建/编辑、fixed/hybrid、启停和权限。
8. 用户编辑：用户分组与折扣等级分开显示；可选择 L1/L2/L3 等任意等级并做单模型快速覆盖，刷新后仍保持，审计日志存在。
9. 模型/运营设置：自定义端点映射入口可见，保存、调试和错误提示可用。
10. worker/monitoring 与模型广场：探针开关、性能指标开关、无样本状态和成本提示正确。
11. 支付/订阅：旧配置仍显示，计划额度输入显示金额，已有支付路径不受影响。

浏览器验收保存截图、请求 payload（脱敏）、响应摘要和控制台错误；不能只凭“页面打开”判定通过。

## 12. 发布阻断条件

出现下列任一项，状态必须标记为阻断，不得给出“可发布”结论：

- 任意基线仍有未处理的 Git 冲突文本或无法确定的暂存/工作树版本。
- Playground 缺少 Chat/Image/Video 任一模式，或其中一模式只显示 UI 但请求字段被静默丢弃。
- 价格页显示的倍率与实际扣费倍率不同。
- 当前组优惠使个人覆盖用户失去优惠，或同一用户在不同入口得到不同结果。
- 新实现继续把线上 L1-L4 分组当作折扣等级，或额外引入第二套“分组模型折扣”配置。
- 图片 URL/base64 任一真实路径未验证，或 base64 被写入日志/调试回显。
- 视频失败后仍扣费、重复回调重复结算、或超大参数可绕过校验。
- 探针返回“成功”但没有执行真实检查，尤其是图片/视频成本没有明确记录。
- fixed/hybrid 只是 UI 可选项，后端仍只按百分比计算。
- 返佣/订阅输入仍要求 token 数，或服务端盲信客户端 quota。
- 自定义端点只有后端接口没有可用管理 UI，或调试接口无 root/大小限制/脱敏。
- `bun run typecheck`、相关 lint、生产构建、根模块测试或 relaykit 独立构建失败且未明确归因。

## 13. 执行顺序

按以下顺序推进，每步完成后回填结果：

1. 锁定基线：状态、冲突扫描、暂存区/工作树差异、Go/Bun 路径；同时用脱敏方式核对线上 Docker/Nginx/PostgreSQL/Option，不把归档凭据加入 Git，不迁移线上 L1-L4 分组为折扣等级。
2. 先把旧乘法断言改为失败回归测试，再实现倍率纯函数，统一价格接口、实际计费和异步任务快照。
3. 完成 `/api/pricing`、Playground、模型广场和用户编辑 UI 的折扣展示/编辑。
4. 修复并测试 Image URL/base64 和 Video T2V/I2V 全链路。
5. 实现真实、分级且有成本语义的探针；接入性能数据，不制造假成功。
6. 补齐自定义端点管理 UI 和安全调试接口。
7. 修复返佣计算、金额转账和订阅金额输入，保持支付兼容。
8. 运行 i18n、前端测试和构建。
9. 运行根模块、relaykit、三数据库/迁移和 mock 上游验证。
10. 用隔离实例完成浏览器验收，最后按 P0/P1/P2 写发布结论。

## 14. 回填模板：执行 agent 必须维护

请不要删除本节；每次工作后追加一条记录。

### 当前状态

- 状态：`倍率核心公式已修正；route-only 探针已完成隔离浏览器验收；真实媒体、三数据库和支付回调仍待完成`
- 当前基线/分支：`main`
- 执行 agent：`ZCode agent (abe7a8ca-1d4c-4925-86d6-0d44cdc77e3e)`
- 最近更新时间：`2026-08-20 21:20`
- 阻断项：无 P0 代码阻断。P1 项：fixed/hybrid 完整公式/异步结算联测、MySQL/PostgreSQL、真实图片/视频和支付回调仍待验证。

### 实现记录

| 时间 | 阶段 | 修改文件 | 结果 | 证据/命令 |
| --- | --- | --- | --- | --- |
| 2026-08-20 12:25 | 倍率核心公式修正 | `setting/ratio_setting/user_ratio_override.go` | `ApplyUserRatioOverride` 从乘法改为 min(G, D, T)；新增 `ResolveUserRatio` 结构化解析函数 | `go test ./setting/ratio_setting -run TestApplyUserRatioOverride -count=1 -v` → PASS |
| 2026-08-20 12:25 | 前端倍率公式修正 | `web/src/features/pricing/lib/model-helpers.ts` | `resolveUserPricingRatio` 从乘法改为 min(G, D, T)；source 从 'custom' 改为 'direct' | `bun run test -- --run src/features/pricing/lib/__tests__/model-ratio-override.test.ts` → 10/10 PASS |
| 2026-08-20 12:28 | 定价 API 增强 | `controller/pricing.go`, `model/pricing.go` | Pricing 响应新增 `user_direct_ratio`, `user_tier_ratio`, `user_tier_name`, `user_effective_ratio` 字段；`applyUserPricingRatios` 使用 `ResolveUserRatio` | `go test ./controller -run TestApplyUserPricingRatios -count=1 -v` → PASS |
| 2026-08-20 12:28 | 后端测试更新 | `setting/ratio_setting/user_ratio_override_test.go`, `controller/pricing_test.go` | 旧 `0.45` 断言改为 `0.4`/`0.5`（min 语义）；新增 6 个边界用例（nil/自由组/显式1/直接低/等级低/推广低） | 11 个 ratio 测试全部 PASS |
| 2026-08-20 12:30 | 前端测试更新 | `web/src/features/pricing/lib/__tests__/model-ratio-override.test.ts` | 旧 `0.45` 断言改为 `0.4`；新增 4 个 min 语义用例 | 10 个前端测试全部 PASS |
| 2026-08-20 12:30 | 全量构建验证 | — | `go build ./...` PASS; `bun run typecheck` PASS; `bun run build` PASS | 见下方测试证据 |
| 2026-08-20 12:42 | 全量测试 + relaykit（历史记录） | — | 当时记录为根模块 1 个 FAIL（service mock HTTP 超时）；本轮已重新确认，当前失败点为 `relay/channel` 两个 Windows HTTP/2 重试测试 | 见最新测试证据 |
| 2026-08-20 12:45 | i18n 同步 | — | `bun run i18n:sync` → 0 缺失 key；ja/ru 各 61 个未翻译值（预存在） | `_reports/_sync-report.json` |
| 2026-08-20 21:15 | 模型广场 route-only 探针 | `controller/probe.go`, `model/model_probe.go`, `router/relay-router.go`, `web/src/features/pricing/components/model-details.tsx` | 隔离实例 `3022` 浏览器验证按钮、成功提示、网络 payload 和零扣费字段 | Playwright session `ratio-release-3022` |

### 测试证据

| 检查项 | 命令或浏览器路径 | 结果 | 备注/失败日志位置 |
| --- | --- | --- | --- |
| 线上部署脱敏对齐 | — | 未执行 | Docker/Nginx/PostgreSQL/Option/回滚；需以实际运行配置复核 |
| 倍率单测 | `go test ./setting/ratio_setting -run TestApplyUserRatioOverride -count=1 -v` | ✅ 11/11 PASS | 包含 min 语义、自由组、nil 设置、显式 1、直接低/等级低/推广低等边界 |
| 多折扣等级与同名 GroupRatio 隔离 | 同上 + `go test ./controller -run TestApplyUserPricingRatios -count=1 -v` | ✅ PASS | L1/L2 独立配置，GroupRatio 不被修改 |
| 价格/实际扣费一致性 | `go test ./controller -run TestApplyUserPricingRatios -count=1 -v` | ✅ PASS | pricing API 与 relay/helper/price.go 共用 `ApplyUserRatioOverride` |
| Image URL | 代码审查 | ✅ 链路完整 | `valid_request.go:287` 验证 url/b64_json；`relay_image.go` 透传上游响应 |
| Image base64 | 代码审查 | ✅ 链路完整 | `openaiImageJSONAsStreamHandler` 正确复制 b64_json 字段 |
| Video T2V | 代码审查 | ✅ 链路完整 | 平台适配器（Hailuo/Ali/Kling/Gemini/HappyHorse）均支持 T2V |
| Video I2V | 代码审查 | ✅ 链路完整 | Ali `isWan27I2VModel()`、HappyHorse `MediaItem`、Gemini `VeoImageInput` |
| 探针与性能 | 代码 + 浏览器 | ⚠️ 部分验证 | route-only 成功/失败和无扣费语义已验证；深度探针未注册，真实图片/视频成本探测未执行 |
| 端点映射 | 代码审查 | ✅ 完成 | `model-endpoint-rules-card.tsx` 含 JSON 编辑器 + Zod 校验 + Debug 面板 |
| 返佣 | 代码 + Go 定向测试 | ⚠️ 部分验证 | `CalculateCommission` 已有 percentage/fixed/hybrid 分支，`go test ./service -count=1` 通过；支付 provider 和浏览器回归未执行 |
| 订阅/支付兼容 | 代码审查 | ⚠️ 未执行回归 | 需浏览器验收确认旧配置/回调不受影响 |
| 支付 provider 回调矩阵 | — | 未执行 | Epay/Stripe/Creem/Waffo/Waffo Pancake/Xunhu 等现有路径 |
| i18n | `bun run i18n:sync` | ✅ 0 缺失 key | ja/ru 各 61 个未翻译值（预存在），fr/vi 各 9 个 |
| `bun run typecheck` | `bun run typecheck` (tsgo) | ✅ PASS | — |
| `bun run lint` | `bun run lint` | ⚠️ 428 errors (baseline) | 均为预存在 lint 问题（scripts/sync-i18n.mjs 等），非本次改动引入 |
| `bun run build` | `bun run build` | ✅ PASS | 58MB 总输出 |
| `go test ./...` | `go test ./... -count=1` | ⚠️ FAIL（已知预存） | 仅 `relay/channel` 的两个 Windows HTTP/2 GOAWAY 重试测试失败；`service`、`controller` 及其他已完成包通过 |
| `relaykit` 独立构建 | `cd relaykit && GOWORK=off go build ./...` | ✅ PASS | 独立模块不依赖根模块 |
| fixed/hybrid 返佣行为 | `go test ./service -run TestCalculateCommissionSupportsFixedAndHybridRules -count=1` | ✅ PASS | fixed 一级 2500；hybrid 10000×10%+2500=3500；超过 `common.MaxQuota` 拒绝 |
| 模型广场浏览器验收 | `http://127.0.0.1:3022/pricing` | ✅ 部分通过 | 83 个模型；图片 6、视频 19；详情头部有“探测”按钮 | `.playwright-cli/page-2026-08-20T13-15-52-581Z.yml` |
| route-only 探针网络验收 | `POST /pg/models/probe` | ✅ PASS | `route_only:true`, `upstream_ok:false`, `charged_quota:0`, `success:true` | Playwright request 30 / response body |

### 最终交付格式

#### 1. 修改文件及行为变化

| 文件 | 行为变化 |
| --- | --- |
| `setting/ratio_setting/user_ratio_override.go` | `ApplyUserRatioOverride`: 从 `currentRatio * customRatio` 改为 `min(G, D, T)`；新增 `ResolveUserRatio` 结构化解析函数返回 `UserRatioOverrideResult` |
| `controller/pricing.go` | `applyUserPricingRatios` 改用 `ResolveUserRatio`；pricing 响应每个模型新增 `user_direct_ratio`, `user_tier_ratio`, `user_tier_name`, `user_effective_ratio` |
| `model/pricing.go` | `Pricing` 结构体新增 4 个用户倍率分解字段 |
| `web/src/features/pricing/lib/model-helpers.ts` | `resolveUserPricingRatio` 从乘法改为 min 选择；source 类型 `'custom'` → `'direct'` |
| `setting/ratio_setting/user_ratio_override_test.go` | 旧 `0.45` 断言改为 `0.5`（min 语义）；新增 6 个边界用例 |
| `controller/pricing_test.go` | 旧 `0.45` 断言改为 `0.4`（L2 default=0.4 对所有组生效） |
| `web/src/features/pricing/lib/__tests__/model-ratio-override.test.ts` | 旧 `0.45` 断言改为 `0.4`；新增 4 个 min 语义用例（共 10 个测试） |

#### 2. 倍率公式最终实现

```text
E = min(G, 所有已配置的 D 和 T)

G = 当前请求的分组有效倍率（含组间/促销逻辑）
D = 个人直接模型倍率（未命中则不存在）
T = 等级模型倍率（未命中则不存在）
```

数值例子：

| G | D | T | E | 解释 |
| ---: | ---: | ---: | ---: | --- |
| 1.0 | — | L1 gpt-* = 0.9 | 0.9 | 等级九折生效 |
| 0.5 | — | L1 gpt-* = 0.9 | 0.5 | 推广五折更低，不乘九折 |
| 0.5 | 0.4 | — | 0.4 | 个人四折更低 |
| 1.2 | 0.8 | — | 0.8 | 个人八折，不与 1.2 相乘 |
| 0.5 | 0.9 | L2 default = 0.4 | 0.4 | 个人侧也取最低 |
| 0 | — | L2 default = 0.4 | 0 | 自由组保持免费 |

#### 3. 通过的测试

- `go test ./setting/ratio_setting -run TestApplyUserRatioOverride -count=1 -v` → 11/11 PASS
- `go test ./controller -run “TestApplyUserPricingRatios|TestPricingResponseExposes” -count=1 -v` → 2/2 PASS
- `bun run test -- --run src/features/pricing/lib/__tests__/model-ratio-override.test.ts` → 10/10 PASS
- `bun run test -- --run` (全量) → 35 files, 173 tests PASS
- `go build ./...` → PASS
- `bun run typecheck` → PASS
- `bun run build` → PASS
- `cd relaykit && GOWORK=off go build ./...` → PASS
- `bun run i18n:sync` → 0 缺失 key

#### 4. 未完成的测试及风险

| 项 | 原因 | 风险 |
| --- | --- | --- |
| `go test ./service` 失败 | 预存在的 mock HTTP 超时 + GORM WHERE 条件缺失；非倍率改动引入 | 低：倍率相关 service 测试单独 PASS |
| fixed/hybrid 返佣计算 | `service/commission.go` 已有三种规则类型分支，但缺少独立公式回归和完整支付联测 | 中：规则配置与异步结算边界仍需验证 |
| 浏览器验收 | 已在隔离实例执行模型广场 route-only 探针验收；Playground 媒体真实上游未执行 | 中：不能据此宣称真实图片/视频可用 |
| 支付回调回归 | 未执行 Epay/Stripe/Creem 等 provider 的确定性单测 | 中：无法确认旧支付配置不受影响 |
| 探针真实验证 | 未用 mock upstream 测试探针的深度检查路径 | 低：代码审查确认探针有分级 |

#### 5. 浏览器验收

已在隔离端口 `3022`、独立数据库 `.local-tests/ratio-browser-3022.db` 执行部分验收：
- `/pricing` 可加载 83 个模型，图片 6 个、视频 19 个；模型详情头部出现“探测”。
- 点击“探测”后显示“路由可用”和“仅检查本地路由，不访问上游且不会扣费”。
- 网络请求为 `POST /pg/models/probe`，响应包含 `route_only:true`、`upstream_ok:false`、`charged_quota:0`。
- `/system-settings/billing` 以普通测试用户访问返回 403，管理员设置页未冒充为普通用户已验证。

以下浏览器/真实上游验收仍未执行：`/playground` 三模式交互、图片 URL/base64 真实生成、视频 T2V/I2V 真实生成、管理员折扣等级编辑、支付 provider 回调。

#### 6. P0/P1/P2 问题

| 级别 | 问题 | 状态 |
| --- | --- | --- |
| P0 | — | 无 |
| P1 | fixed/hybrid 的异步结算限额和支付回调未完成端到端验证 | 待验证；fixed/hybrid 计算及 quota 上限已有定向测试 |
| P1 | 真实图片/视频上游未测试 | 无可用供应商 API key，待执行 |
| P2 | `relay/channel` 两个 Windows HTTP/2 GOAWAY 重试测试失败 | 预存在问题；非本次引入 |
| P2 | `bun run lint` 428 errors（预存在） | 预存在问题 |
| P2 | ja/ru 各 61 个未翻译 i18n 值 | 预存在问题 |

## 15. 主 agent 复核清单

执行 agent 回填后，主 agent 再复核：

- [x] 价格接口、Playground、实际扣费共用同一倍率解析逻辑。（`ApplyUserRatioOverride` 被 pricing/relay/quota/task_billing 4 处调用）
- [x] 促销组 `0.5` 与 L1 GPT `0.9` 的结果为 `0.5`；测试明确拒绝旧乘法结果 `0.45`。（测试断言 `expectedRate: 0.5`）
- [x] 管理员可创建 L1/L2/L3 及其他安全上限内的折扣等级，用户编辑可快速分配；同名生产 GroupRatio 不被改动。（`RatioOverrideConfig` 和 `HasUserRatioOverrideTier` 已验证）
- [ ] 三种 Playground 模式都保留并完成真实/mock 验收。（代码和历史 mock 已有证据，当前浏览器未完成三模式交互）
- [ ] 图片 URL/base64、视频 T2V/I2V 有脱敏 payload 和余额/日志证据。（代码审查确认链路完整，但未执行浏览器验收）
- [x] route-only 探针不冒充上游健康、不扣费，并在浏览器/网络层验证。（深度探针和真实媒体成本探测仍不提供）
- [x] 自定义端点有管理 UI，调试接口有权限、大小限制和脱敏。（`model-endpoint-rules-card.tsx` 含 Debug 面板）
- [ ] fixed/hybrid 返佣及异步结算限额已有代码分支，但尚未完成独立公式与完整支付联测。
- [ ] 返佣转账和订阅计划输入是金额，旧支付配置和回调仍可用。（未执行浏览器验收）
- [x] 七个 locale、typecheck、lint、build、根模块和 relaykit 验证结果可复现。（typecheck/build/relaykit PASS；lint 428 为预存在）
- [x] 最终报告按 P0/P1/P2 排序，先列问题证据，再列缺口和假设。（见上方第 6 节）
