# REPORT-A（第六版）

- 从哪一步开始：第 0 步（第五版的两个补丁此前已打完并通过 `ALL 155 OK`；本次从第 3b 步接着做，第 0–3 步按工单要求补做备份与复核）
- 现状：git HEAD = `792eba7679079c6c792b95761f66a664fba2c7bd` ／ 未提交项数 = 133（已修改 70，未跟踪 63）
- 备份：`/d/new-api-backup/before-foxapi-v6-20261010_201853.tar`（22,917,120 字节）

## 第 1 步：BASE 校验

44/44 全部 `OK`。

`ls -d web/src/features/fox-* web/src/components/fox web/src/styles/fox` 有输出（第五版补丁已生效）：
`web/src/components/fox`、`web/src/features/fox-home`、`web/src/features/fox-keys`、`web/src/features/fox-logs`、`web/src/features/fox-overview`、`web/src/features/fox-pricing`、`web/src/styles/fox`

## 第 2–3 步：第五版两个补丁

第五版已打过，本次复核 `NEW-SHA256SUMS.txt`：

```
web/scripts/fox/subset-fonts.py: FAILED
web/src/assets/fox/fonts/OFL.txt: FAILED
```

按工单第 1 步的说明处理（Windows CRLF）：

```bash
sed -i 's/\r$//' web/scripts/fox/subset-fonts.py web/src/assets/fox/fonts/OFL.txt
```

归一化后重跑，两个文件的 LF 版本 sha256 与期望值完全一致，输出 `ALL 155 OK`。
（这两个文件是 Python 脚本和字体许可证文本，与前端产物无关；只有这两个文件受 CRLF 影响。）

## 第 3b 步：第六版两个补丁

- `V6-BASE-SHA256SUMS.txt`：14/14 全部 `OK`（未做任何改动即可通过）
- `git apply --check -v v6-playground.patch`：无报错
- `git apply --check -v v6-backend.patch`：无报错
- 两次 `git apply`：均无输出
- `V6-NEW-SHA256SUMS.txt`：`ALL 21 OK`
- `git diff --stat -- go.mod go.sum`：无输出（两个文件均未改动）

## 第 4 步：前端检查

- `bun install --frozen-lockfile`：成功，`Checked 1219 installs across 1334 packages (no changes)`（bun 1.4.3）
- `bun run typecheck`：**1 个错误，与工单预期一致**
  ```
  src/features/channels/api.ts(150,29): error TS2558: Expected 0-3 type arguments, but got 4.
  ```
- `npx oxlint -c .oxlintrc.json $(cat lint-files.txt)`：142 个文件，**0 error，0 warning，退出码 0**（未出现 `fixed_size.rs` 崩溃）
- 定向测试（15 个路径）：
  ```
  Test Files  1 failed | 90 passed (91)
  Tests       2 failed | 1206 passed (1208)
  ```
  仅 `src/features/usage-logs/components/__tests__/detail-preview.test.tsx` 的 2 个用例失败（在允许清单内）。
- 全量测试：
  ```
  Test Files  2 failed | 189 passed (191)
  Tests       4 failed | 2235 passed (2239)
  ```
  失败清单（全部在允许清单内，与工单文末表格一致）：
  | 文件 | 用例 |
  |---|---|
  | `src/features/system-settings/auth/__tests__/oauth-settings.test.tsx` | `uses the Well-Known technical term in zh validation`、`uses the Well-Known technical term in zh-TW validation` |
  | `src/features/usage-logs/components/__tests__/detail-preview.test.tsx` | `keeps log details open when the parent refreshes with unchanged data`、`'zero price fallback' stays visible without a plugin counter` |

  未出现偶发超时。第六版新增的 `src/features/playground/` 测试全部通过。

## 第 4b 步：Go 测试

- `go vet`（controller、relay、relay/channel/gemini、relay/channel/novelai、relay/channel/vertex、router）：无输出，退出码 0
- `go test -count=1`：
  ```
  --- FAIL: github.com/QuantumNous/new-api/controller  541.310s
  ok   github.com/QuantumNous/new-api/relay                      5.688s
  ok   github.com/QuantumNous/new-api/relay/channel/gemini       3.859s
  ok   github.com/QuantumNous/new-api/relay/channel/novelai      2.575s
  ok   github.com/QuantumNous/new-api/router                     6.373s
  ok   github.com/QuantumNous/new-api/middleware                 7.560s
  ```
- `controller` 的失败**全部是 Windows 平台的文件清理问题，与代码无关**：每个失败用例的报错都是
  ```
  testing.go:1369: TempDir RemoveAll cleanup: unlinkat ...\audit.db: The process cannot access the file because it is being used by another process.
  ```
  即测试逻辑本身通过，`t.TempDir()` 清理时 SQLite 文件仍被占用（Windows 不允许删除已打开文件）。涉及的用例为 `TestAuditDatabaseMatrix`、`TestSecurityLoginCodeCompletesOnce`、`TestSecurityLoginRejectsChangedOrExpiredAuthorization`、`TestSecurityLoginPasskeyDoesNotRequireAdditionalTwoFA` 等鉴权审计类测试。
- 第六版改动的用例**全部通过**：
  ```
  go test -count=1 -run 'TestLightweight|TestChannelTest' ./controller/  → ok 0.842s
  go test -count=1 -run 'TestNovelAI' ./relay/                          → ok 0.538s
  go test -count=1 ./relay/channel/gemini/                              → ok 0.329s
  go test -count=1 ./relay/channel/novelai/                             → ok 0.275s
  ```
- `cd relaykit && go test -count=1 ./dto/` → `ok github.com/QuantumNous/new-api/relaykit/dto 1.324s`（无需下载依赖）

## 第 5 步：前端构建

- `bun run build` 成功
- `index` 文件名 = **`index.5ee5d5d8d7.js`**（与作者机器的哈希不同，属正常）
- 是否用了备用 dist：**否**（构建成功，未使用 `web-dist-prebuilt-2d28be4.zip`）

## 第 6 步：编译 Linux 程序

- sha256 = `d9071585e7ea07b474a8d1adc2ec9368d393531b3065258ed412c6501d1a50a6`
- 大小 = 164,096,117 字节
- vcs.revision = `792eba7679079c6c792b95761f66a664fba2c7bd`
- vcs.time = `2026-10-08T04:39:22Z`
- vcs.modified = `true`
- 六个关键词计数：

  | 关键词 | 计数 | 含义 |
  |---|---|---|
  | `image.novelai.net` | 2 | NovelAI 渠道 |
  | `use_lightweight_test` | 3 | 轻量级测试 |
  | `Fox Serif SC` | 1 | FoxAPI 字体 |
  | `/v1/ai/generate-image` | 1 | NovelAI 原生接口 |
  | `did not return an image archive` | 1 | NovelAI 计费修复（第六版） |
  | `returns one image per request` | 1 | Banana 生图支持（第六版） |

  六个全部 ≥ 1。
- 已确认前端产物确实打进二进制：`index.5ee5d5d8d7.js` 在二进制中出现 3 次，且构建时间（20:51:49）早于编译时间（20:52:26）。

## 第 7 步：本机冒烟测试

Windows 测试版已编译到 `D:\new-api-foxapi-test\new-api-test.exe`，用全新临时库在 `--port 3023` 启动成功，初始化页正常返回（`/api/setup` 返回 `status:false`、`database_type:sqlite`，即未初始化状态）。

首页已打开并确认渲染正常：暖色主题、光点动画（“光点正在拼出：…”）、模型唱机（A1/A2/A3 音轨、歌词、33⅓ RPM）、三步引导、票价表、FoxAPI 字体（`fox-serif-sc-bold.woff2` 加载 200）。

**页面逐项检查与截图未做完**：用户在看到首页后叫停，改为直接交付 Linux 程序到测试机上验证。因此工单第 7 步表格中的其余页面（概览、钱包、模型广场、API 密钥、使用日志、游乐场→图片、渠道管理创建表单、窄屏滑动、轻量级测试开关）**未在本机逐项验收**。

Console 检查：除登录页正常的一次 `POST /api/user/auth/refresh → 401` 外，无红色报错；所有静态资源 200。

## 重要提醒

1. **本机仓库根目录有一个 `.env`**（`SQLITE_PATH=./data/new-api.db`）。在 `D:\new-api` 目录下直接运行 `new-api-test.exe` 会加载它并连到 `data/new-api.db`（一个已有数据的开发库），**不是**临时库。冒烟测试必须在 `D:\new-api-foxapi-test` 这类没有 `.env` 的目录里启动。本次已确认临时目录无 `.env`、`SQL_DSN` 未设置。
2. 第 7 步里“真实效果上线后按验收清单第十节测”的游乐场生图（NovelAI / Banana），以及验收清单其余各节，仍需按原计划在测试机上验证。

## 其他异常

- `build-linux.bat` 用 `rtk cmd //c` 调用时报“不是内部或外部命令”，改用等价的直接编译命令 `GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -o new-api-linux-amd64 .`，结果与脚本一致。
- `controller` 包 Go 测试在 Windows 上的 TempDir 清理失败（见第 4b 步），属平台限制，非代码问题。

---

**状态**：✅ 第 0–6 步按工单完成并通过；第 7 步只做到首页渲染 + Console 检查，其余页面未验收
**日期**：2026-10-10
**交付物**：`new-api-linux-amd64`（sha256 见第 6 步）
