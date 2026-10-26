# REPORT-A9（NovelAI 参考图）

- **A8 是否已完成第 0–8 步**：是，这次一起做的（A8 第 0–8 步先做完、范围检查与 a8.patch 已生成，然后按本工单在 A8 之上继续；A8 的第 9、10 步与本工单第 9、10 步一次联合构建/冒烟完成）。
- **第 0 步**：备份 `before-a9-20261023_230417.tar` ／ 快照 12 个文件 ✓（`/d/new-api-a9-before` 复制 12 个）
- **第 1 步**：A8-BASE 12/12 OK ✓ ／ 2 个新文件都不存在 ✓
- **第 2 步**：FILES 5/5 OK ✓（`img2img.go`、`img2img_test.go` 新增；`dto.go`、`image-request.ts`、`image-request.test.ts` 替换完整新版）

- **第 3 步（后端 1 处）**：`relay/channel/novelai/adaptor.go` 的 `ConvertImageRequest` 末尾、`applyV4Parameters` 的 `if` 块之后、`return novelReq, nil` 之前，加了工单原文的 3 行（`applyImg2Img(novelReq, request)`，出错返回 `nil, err`），带工单注释。顺序在 `applyV4Parameters` 之后 ✓。文件其他地方未动。
- **第 4 步（前端 1 个文件 7 处）**：`image-gen-panel.tsx` 按工单逐条改：
  1. import 换成 `DEFAULT_NOVELAI_STRENGTH`、`NOVELAI_STRENGTHS`、`buildImageRequest`；
  2. `quality` state 下加 `strength` state（默认 `DEFAULT_NOVELAI_STRENGTH`）；
  3. `refInputRef` 下加 `novelaiReference`（在 `refImages` 声明之后）✓；
  4. `taskPrompt` 改为 NovelAI 时不拼 `refContext`；
  5. `buildImageRequest` 参数加 `strength`，依赖数组加 `modelFamily`、`strength`；
  6. 参考图缩略图块之后、外层 `</div>` 之前加 `novelaiReference` 提示段；
  7. "格式"块之前加 `novelaiReference` 的"变化程度"选择器（0.3/0.5/0.7/0.9）。
  - 没有遇到说明里没写到的情况。
- **第 5 步**：oxfmt 完成；`/d/Go/bin/gofmt -l` 对 `adaptor.go`/`img2img.go`/`dto.go` 无输出 ✓（PATH 里没有裸 `gofmt`，用 `/d/Go/bin/gofmt`）
- **第 6 步**：LOCALES 7/7 OK ✓ ／ 临时脚本已删除 ✓（新增"变化程度"与参考图提示两条翻译）

- **第 7 步**：改动文件数 = 14 ✓ ／ 清单以外 = 无 ✓ ／ FILES 5/5 OK ✓ ／ a9.patch 大小 = 36,502 字节 ✓
  - 备注：工单第 7 步的 sed 同样需要加 `\*\?` 处理 sha256sum 的 `*` 前缀（同 A8 备注），重跑后结果正确。
- **第 8 步**：
  - go.mod 未改动 ✓（`golang.org/x/image` 本来就有，无新依赖）
  - vet（`relay/channel/novelai/`）无输出 ✓
  - Go 包结果：`relay/channel/novelai`、`relay`、`relay/channel/openai`、`middleware`、`common` 全部 `ok` ✓
  - **`controller` 包在 Windows 上大面积失败（83–97 个 `--- FAIL`，两次运行集合一致）**。抽查确认全部失败行均为 `testing.go:1369: TempDir RemoveAll cleanup: unlinkat ...audit.db: The process cannot access the file because it is being used by another process` —— 已知的 Windows `t.TempDir()` 清理时 SQLite 文件被占用问题（记忆里有记录），测试逻辑本身跑完、无断言失败。`controller/` 本次一个文件都没动，与本次改动无关。两次运行失败数不同（97 vs 83）是并发时被占用文件数不同。
  - typecheck：只有原有的 `src/features/channels/api.ts(150,29): error TS2558` ✓
  - oxlint：无输出（0 error）✓
  - 定向测试（playground + fox-pricing）：19 个文件、110 个用例全部通过 ✓（比 A8 多出的 2 个正是本工单 `image-request.test.ts` 新增的 NovelAI 用例）
  - 全量测试：通过 2316，失败 4（`oauth-settings` 2 个 Well-Known 文案 + `detail-preview` 2 个，均为既存允许失败）✓
  - 没有为通过测试改过任何代码 ✓
- **第 9 步**（联合构建，A8+A9 一起，只编译一次）：
  - `bun run build` 成功；`index.35991be14e.js`
  - `new-api-linux-amd64` sha256 `9a884ef920a1e585e8412e0481bbe511ec39ea85c5c73d663fb2577c2a0dc8e4`，大小 164,667,651 字节
  - `go1.25.1`；`vcs.revision=99195e9839f84eabd24240e70a91f5da460550dc`、`vcs.time=2026-10-18T11:47:03Z`、`vcs.modified=true`
    - **注意**：工单预期 revision 为 `792eba767...`，但仓库 HEAD 是 `99195e983`（A7 交付后的下一个提交）。关键词计数证明本次改动都在二进制里，不是旧版本。
  - 三个关键词计数：`playgroundRequestSelectsGroup`=2、`IsChatNativeImageModel`=2、`NovelAI image-to-image takes one reference image`=1，都 ≥ 1 ✓
  - `grep -l '/pg/images/edits'`（A8 前端）= 1 ✓；`grep -l 'Change strength'`（本次前端）= 2 ✓
- **第 10 步**：
  - Windows 测试版编译成功；临时库全新初始化、登录正常。
  - `/pg/images/edits` 返回 **400 + `Model name not specified`**（预期，临时库无模型；未 200/未返回网页，路由生效）✓
  - 图片页 HTTP 200；未配置任何 NovelAI 渠道、未调用任何真实上游 ✓
  - 临时数据库 `one-api.db`（及 -shm/-wal）已删除 ✓
- **其他异常**：
  1. 首次冒烟 3023 被遗留 `new-api-test.exe` 进程占用（`bind` 报错），`taskkill` 后重启正常；已确认无遗留进程。
  2. 一次 `/pg/images/edits` 探针碰到 `503 system cpu overloaded`（本机 CPU 满载，SystemPerformanceCheck 正常工作），20 秒后重试即得预期 400。
  3. `controller` 的 TempDir 失败中 6 条 `database: sqlite 3.50.4` 行是测试自报版本的日志，非失败原因。
  4. 全程未访问真实 NovelAI、未配置渠道。

交回文件：本报告、`/d/a8.patch`、`/d/a8-scope-changed.txt`（A8）、`/d/a9.patch`、`/d/a9-scope-changed.txt`（A9）。新编译的 `new-api-linux-amd64`（sha256 见上）已保存，等待审查后部署。
