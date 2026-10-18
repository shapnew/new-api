# REPORT-A2（首页改版 + 开关 + 游乐场）

- 先决条件：属于"**已经按旧版 A2 做完了**"（首页补丁 + 开关补丁已打、校验通过；未编译）；本机**未部署**第六版或旧版 A2
- 已做过 A2 的检查：HOME-NEW **17/17 OK** ／ SWITCH-NEW **2/2 OK**
- 第 1 步：跳过（旧版 A2 已通过）
- 第 2 步：跳过（旧版 A2 已通过，本次复核 HOME-NEW 仍 17/17 OK）
- 第 2b 步：跳过（旧版 A2 已通过，本次复核 SWITCH-NEW 仍 2/2 OK）
- 第 2c 步：
  - PG-BASE：**ALL 17 OK**
  - `git apply --check -v` 两个补丁均无报错；两次 `git apply` 均无输出
  - PG-NEW：**ALL 25 OK**
  - `git diff --quiet -- go.mod go.sum` → **go.mod 未改动**
  - `go vet ./relay/ ./relay/channel/novelai/`：无输出，退出码 0
  - `go test -count=1 ./relay/ ./relay/channel/novelai/`：
    ```
    ok  github.com/QuantumNous/new-api/relay                     11.794s
    ok  github.com/QuantumNous/new-api/relay/channel/novelai      5.330s
    ```
  - （2b 补测，旧版 A2 阶段）`go vet ./model/` 无输出；`go test -count=1 -run RequestPolicy ./model/` → `ok 6.181s`；`go test -count=1 ./model/ ./controller/` → `model ok 11.715s`，`controller FAIL`（失败全部为 Windows 平台限制，见"其他异常"）
- 第 3 步：
  - `bun install --frozen-lockfile`：成功，`Checked 1219 installs across 1334 packages (no changes)`（bun 1.4.3）
  - `bun run typecheck`：只有 1 个原有错误 `src/features/channels/api.ts(150,29): error TS2558`
  - `npx oxlint -c .oxlintrc.json`（21 个文件）：**0 error，退出码 0**（无 `fixed_size.rs` 崩溃）
  - 定向测试 `bun run test -- src/features/fox-home src/features/playground`：**13 files / 64 tests 全过**
  - 全量测试：**191 个文件通过 / 3 个失败，2256 用例通过 / 5 个失败（共 194 文件 2261 用例）**
    - 允许清单内 4 个：`oauth-settings` 2 个（zh/zh-TW Well-Known）、`detail-preview` 2 个
    - 允许清单外 1 个：`src/features/system-settings/models/__tests__/visual-billing-editor.test.tsx` → `builds weekday peak pricing with two time ranges from an empty visual form`，报 `Test timed out in 20000ms`。**单独重跑通过（35/35）**，判定为并行负载下的偶发超时，与本次改动无关
- 第 4 步：`bun run build` 成功；index 文件名 = **`index.f5c8051d2b.js`**（作者为 `index.a4c15f23c8.js`，正常差异）；**未用备用 dist**
- 第 5 步：
  - sha256 = `ec249b9417d833b156867359deb7c78214a9409e3189f9e70fae1c68bc7225e7`
  - 大小 = 164,187,084 字节
  - vcs.revision = `792eba7679079c6c792b95761f66a664fba2c7bd` ／ vcs.time = `2026-10-08T04:39:22Z` ／ vcs.modified = `true`
  - 七个关键词计数：`image.novelai.net`=2 ／ `use_lightweight_test`=4 ／ `Fox Serif SC`=1 ／ `/v1/ai/generate-image`=1 ／ `did not return an image archive`=1 ／ `returns one image per request`=1 ／ `invalid image archive`=1，**全部 ≥ 1**
  - 最后三行：`connects every model` = **1**，`can be generating or queued at once` = **1**，`Three steps to drop the needle` = **1**（旧翻译仍在语言文件里，不影响页面）
  - 二进制内嵌前端已确认替换：`index.f5c8051d2b.js` 出现 3 次，旧 `index.5ee5d5d8d7.js` 出现 0 次；`monitor_setting.use_lightweight_test` 出现 3 次；`Kept in this browser for 24 hours` 出现 2 次
  - 前端产物与二进制时间：`web/dist` index 构建于 23:40 前后，二进制编译于 23:41:46，晚于构建
- 第 6 步：**用户指示跳过本机冒烟，直接编译 Linux 交给服务器验收**。Windows 测试版未重新编译、未启动；首页/开关/游乐场的浏览器验证全部移交服务器（见 `SERVER-TASKS-addon-9940d91.md` 第 4 步，即验收清单第 67–81 项）
- 其他异常：
  1. `controller` 包 Go 测试在 Windows 上大批失败（本次 2c 阶段未重跑全包，2b 阶段 237 条），逐条核对全部是 `t.TempDir()` 清理时 SQLite 文件被占用（`unlinkat ... The process cannot access the file because it is being used by another process`），无任何逻辑失败。工单提到的 `TestSecurityAccountDeletionConcurrentRequestsHaveOneWinner` 按建议重跑 3 次，3 次均为同一 Windows 清理报错，非偶发逻辑问题。
  2. 全量前端测试里 `visual-billing-editor` 的偶发超时见第 3 步说明。
  3. `rtk cmd //c build-linux.bat` 在此环境无法调用 .bat，改用等价的直接编译命令（与工单一致）：`GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -o new-api-linux-amd64 .`
  4. 交付包内 zip 的中文文件名是 GBK 编码，直接用 `unzip`/Python 默认解码会出现乱码，已按 GBK 解码解压（内容完好，不影响任何校验）。
  5. 备份：`/d/new-api-backup/before-addon-20261010_232621.tar`（20,572,160 字节，含 web、model、relay）。

---

**状态**：✅ 四个补丁全部打完并通过校验；前端构建成功；Linux 程序已编译。本机冒烟按用户指示跳过，验收移交测试服务器。
**日期**：2026-10-10
**交付物**：`new-api-linux-amd64`（sha256 `ec249b94…`）、`SERVER-TASKS-addon-9940d91.md`
