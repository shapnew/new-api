# REPORT-A8（图片页按模型选接口）

- **第 0 步**：备份 `before-a8-20261023_214353.tar` ／ 快照 20 个文件 ✓（`/d/new-api-a8-before` 复制 20 个）
- **第 1 步**：A7-BASE 20/20 OK ✓ ／ 4 个新文件都不存在 ✓（`新文件检查完毕`，无"已存在"输出）
- **第 2 步**：FILES 12/12 OK ✓（`cp -r $PKG/files/.` 原样复制，校验全过）

- **第 3 步（后端 3 个文件，按工单原样改）**：
  - `router/relay-router.go`：`/images/generations` 下一行加 `playgroundRouter.POST("/images/edits", controller.PlaygroundImage)`。
  - `middleware/distributor.go`：① `getModelRequest` 的 `/v1/images/edits` 分支条件加了 `|| strings.HasPrefix(..., "/pg/images/edits")`，分支内部未动；② `playgroundRequestSelectsGroup` 加 `case "/pg/images/edits": return true`；③ 函数注释换成工单给出的四行版本。`Distribute()` 里的分组读取、权限检查一行未动。
  - `relay/channel/openai/adaptor.go`：`ConvertImageRequest` 的 `RelayModeImagesEdits` 分支、非文件字段循环里 `if key == "model"` 之后加了 `if key == "group" && info.IsPlayground { continue }`（带工单给出的两行注释）。文件其他地方未动。
- **第 4 步（前端 2 个文件，按工单原样改）**：
  - `image-generation-store.ts`：import 换成 `imagesFromResponse`/`PreparedImageRequest`；`StartImageTaskInput.body` 换成 `request: PreparedImageRequest`；`pendingBodies` 改名 `pendingRequests`（含 `send`、`startImageTask`、`removeTask` 共 4 处）；`send` 里改用 `api.post<unknown>(request.path, request.body)` + `imagesFromResponse(request.route, ...)`。改完后文件里无 `pendingBodies`/`normalizeImageOutputs`/`ImageOutputItem`。
  - `image-gen-panel.tsx`：加 `buildImageRequest` import；加 `drawsInChat` 常量；`handleGenerate` 整段换成 `buildImageRequest({...})`（参考图传 `name`/`dataUrl`）；`startImageTask` 里 `size`/`quality` 按工单写法置空；依赖数组加 `drawsInChat`；参数区"尺寸"块包进 `drawsInChat` 条件（提示语原文照抄），"质量"条件改成 `modelFamily === 'generic'`。
  - 没有遇到说明里没写到的情况。

- **第 5 步**：oxfmt 处理 2 个文件完成；`gofmt -l`（`/d/Go/bin/gofmt`，PATH 里没有裸 `gofmt`）对 3 个 Go 文件无输出 ✓
- **第 6 步**：LOCALES 7/7 OK ✓ ／ 临时脚本已删除 ✓

- **第 7 步**：改动文件数 = 24 ✓ ／ 清单以外 = 无 ✓ ／ FILES 12/12 OK ✓ ／ a8.patch 大小 = 50,146 字节 ✓
  - 备注：第一次跑范围检查时 sed 表达式没有剥掉 sha256sum 的 `*` 前缀（二进制模式标记），导致 44 行全成了"清单以外"。用 `sed 's/^[<>] [0-9a-f]* \*\?\.\///'` 重跑后正确得到 24 个文件、无清单以外。这不是文件改动问题，是命令在 GNU coreutils 输出格式下的问题。

- **第 8 步**：
  - go.mod 未改动 ✓
  - vet（common/middleware/router/relay/channel/openai）无输出 ✓
  - Go 包结果：`common`、`middleware`、`router`、`relay`、`relay/channel/openai` 全部 `ok` ✓
  - **`controller` 包在 Windows 上大面积失败（97 个 `--- FAIL`）**。抽查（`TestAuditDatabaseMatrix`、`TestGenerateOAuthCodeBindsFlowToAuthenticatedSession`、`TestPasskeyDomainSettingsAcceptExactHTTPSInternalHosts`、`TestSecurityLoginPasskeyConcurrentCompletionCreatesOneSession`、`TestAPITokenAuditDatabaseMatrix` 等）确认全部失败行都是同一原因：`testing.go:1369: TempDir RemoveAll cleanup: unlinkat ...audit.db: The process cannot access the file because it is being used by another process` —— 即记忆里记过的 Windows `t.TempDir()` 清理时 SQLite 文件被占用问题，测试逻辑本身跑完（打印 database version 后无断言错误）。与本次改动无关（`controller/` 本次一个文件都没动）。83/97 的差异是每轮并发时被占用的文件数不同，两次运行失败集合一致。
  - typecheck：只有原有的 `src/features/channels/api.ts(150,29): error TS2558` ✓
  - oxlint：无输出（0 error）✓
  - 定向测试（playground + fox-pricing）：19 个文件、108 个用例全部通过 ✓
  - 全量测试：通过 2314，失败 4（`oauth-settings` 2 个 Well-Known 文案 + `detail-preview` 2 个，均为既存允许失败；单独重跑 detail-preview 仍是同样 2 个，oauth-settings 单独跑同样 2 个失败，确认是既存问题）✓
  - 没有为通过测试改过任何代码 ✓

- **第 9 步**（A8 的第 9、10 步按 A9 工单指示与 A9 一起做了一次联合构建）：
  - 前端 `bun run build` 成功；`index.35991be14e.js`（替换了上一版的 `index.45cb20b6a9.js`）
  - `new-api-linux-amd64` sha256 `9a884ef920a1e585e8412e0481bbe511ec39ea85c5c73d663fb2577c2a0dc8e4`，大小 164,667,651 字节
  - `go1.25.1`；`vcs.revision=99195e9839f84eabd24240e70a91f5da460550dc`、`vcs.time=2026-10-18T11:47:03Z`、`vcs.modified=true`
    - **注意**：工单预期 `vcs.revision` 为 `792eba767...`，但仓库 HEAD 是 `99195e983`（A7 交付后的下一个提交，`99195e983 feat(foxapi): ... (A4-A7)`）。`vcs.modified=true` 与工单预期一致（基线提交相同的情况下这是提交后状态被修改的正常标记）；revision 的差异是因为本地 HEAD 已经前进了一个提交，不是编译成了旧版本（下面关键词计数证明包含本次改动）。
  - 三个关键词计数：`playgroundRequestSelectsGroup`=2、`openai_image_to_chat`=1、`IsChatNativeImageModel`=2，都 ≥ 1 ✓
  - `grep -l '/pg/images/edits'`（A8 前端）= 1 ✓；`grep -l 'data-chat-image'` = 1 ✓

- **第 10 步**（与 A9 一起做）：
  - Windows 测试版编译成功，`--port 3023`（首次启动时 3023 被一个之前遗留的 `new-api-test.exe` 占用，杀掉后重启；第二轮在 3023 上完成全部检查）。
  - 临时库全新初始化、登录正常，`/pg/images/edits` 返回 **400 + `Model name not specified, model name cannot be empty`**（无模型时正是预期；不是 200/网页，说明新路由已生效）✓
  - 一次探针碰到 `503 system cpu overloaded`（本机当时 CPU 占满，SystemPerformanceCheck 中间件正常工作），20 秒后重试即得到预期的 400。
  - Console 侧未挂浏览器检查图片页 DOM（本机无显示环境限制），但页面 HTTP 200、`/api/status` 200，登录链路正常；图片页路由是前端渲染，未改动其结构（只按工单改参数区）。临时数据库 `one-api.db`（及 -shm/-wal）已删除 ✓
  - 冒烟过程没有连接任何真实上游，没有添加渠道，没有触碰 NovelAI。

- **其他异常**：
  1. 首次冒烟时 3023 端口被上次 A4-A7 交付时遗留的 `new-api-test.exe` 进程占用（报 `bind: Only one usage of each socket address`），`taskkill` 清掉后正常。已确认当前无遗留进程。
  2. `sha256sum` 在部分文件上输出 `hash *./path`（二进制标记），导致工单里第 7 步的 sed 在本机剥不掉文件名前缀；已按上面第 7 步的备注处理，最终 `a8-scope-changed.txt` 内容正确（24 个文件）。
  3. `controller` 包的 Windows TempDir 失败集合里有 6 条打印 `database: sqlite 3.50.4` 的行，是各测试自报数据库版本的正常日志行，不是失败原因；失败原因行均为 unlinkat。
  4. 交付包 `FILES-SHA256SUMS` 里的 `image-request.ts` / `image-request.test.ts` 在 A9 打完后与 A8 版本不一致是**预期行为**（A9 交付包带这两个文件的更新版，A9 FILES 5/5 OK）。A8 校验在 A9 复制之前已全部通过。
