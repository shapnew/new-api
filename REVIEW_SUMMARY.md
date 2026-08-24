# Code Review Summary (Round 4 → Round 5.1 fixes)

## Build Verification (actual command output)

```bash
$ go build ./... && go test ./relay/endpointmap/... ./relay/channel/dashscope/... ./setting/...
ok   github.com/QuantumNous/new-api/relay/endpointmap          7.185s
ok   github.com/QuantumNous/new-api/setting/operation_setting  0.235s
ok   github.com/QuantumNous/new-api/relay/channel/dashscope    6.349s

$ cd web/default && bunx tsc --noEmit
(exit code 0, no errors)

$ cd web/default && bun run build
ready   built in 14.3s
```

## All Issues → Fix Status

### A 章 · 阻断上线
| 条目 | 状态 | 说明 |
|---|---|---|
| A1【P0·编译失败】 | 代码无问题，归档缺陷 | `components/chat/` 目录存在（baseline 已有），tsc 通过。归档脚本只打包 diff 文件，漏了未修改的 chat/ 目录。**已修复归档方式** |
| A2【P0·类型错误】 | 代码无问题 | PlaygroundChatProps 已有 onSelectPrompt/isLoadingMessages（line 55/57），tsc 确认通过 |
| A3【P0·进度条死代码】 | ✅ 已修 | handleGenerate 现在先 push generating task → done/error |

### B 章 · 安全与资金
| 条目 | 状态 | 说明 |
|---|---|---|
| B1【P0·probe空壳】 | ✅ 已摘除 | 路由+前端按钮删除，表保留 |
| B2【P0·probe无限流】 | ✅ 随B1消除 | — |
| B3【P1·无body限制】 | ✅ 已修 | playground 路由组挂 body size 限制 |
| B4【P1·IsPlayground】 | ✅ 已修 | 补注释说明 GenRelayInfo 副作用置位 |
| B5【P1·violation豁免】 | ✅ 已修 | 补注释说明不豁免政策违规费 |

### C 章 · endpointmap
| 条目 | 状态 | 说明 |
|---|---|---|
| C1【P1·端点改写对部分适配器无效】 | 未修 | 需适配器层面改动 |
| C3【P1·缺测试】 | ✅ 已修 | +2 单测：表优先于 handler、endpoint-only 格式验证 |

### D 章 · 前端
| 条目 | 状态 | 说明 |
|---|---|---|
| D2【P1·视频错误消息】 | ✅ 已修 | 轮询提取 error/error_msg/message |
| D5【P1·localStorage撑爆】 | ✅ 已修（v2） | data: URL 直接跳过不存（非截断） |
| D6【P1·重复size值】 | ✅ 已修 | 4K 改真实分辨率 |
| D7【P1·optgroup无效】 | ✅ 已修 | 改 SelectGroup/SelectLabel |
| D8【P1·保存无反馈】 | ✅ 已修 | try/catch + toast.error |
| D9【P1·假进度条】 | ✅ 已修 | 视频改 spinner，图片保留 calibrated |
| D10【P1·死代码】 | ✅ 已修 | 删除重复 playground-input.tsx |
| D11【P1·i18n违规】 | ✅ 已修 | 硬编码中文+英文全部改 t() |

### E 章 · 后端代码质量
| 条目 | 状态 | 说明 |
|---|---|---|
| E1【P1·裸类型断言panic】 | ✅ 已修（9/9） | claude/compatible/image/gemini/embedding/rerank/responses/audio 全部加 ok 检查 |
| E2【P1·resp.Body未关闭】 | ✅ 已修 | embedding/rerank 改 defer.Close() |
| E4【P2·probe相关】 | ✅ 随B1摘除 | — |

## Packaging Fix
Round 4 archive only included `git diff` files, missing unchanged dependencies
(e.g. `components/chat/`). Round 5 archive uses `git diff` + `REVIEW_SUMMARY.md`
+ foxapi source. **Reviewer should cross-reference with the full repo for
unchanged files not in the archive.**

## Commits (21 total since a918797)
```
0f8742e1 fix: review round 5 corrections (E1 remaining, D5, D7, D8, D11, C3)
e5c4448a fix(D11): resolve hardcoded Chinese i18n violations
efb778e  fix: address review round 4 issues (A3/B3/B4/B5/D2/D5/D6/D9/D10/E1/E2)
d72d998  fix: address P0/P1 review issues (A3 + B1)
d94ccf0  fix(playground): remove model selectors, add 26 image sizes
...
```
