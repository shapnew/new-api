# Code Review Summary (Round 4 → Round 5 fixes)

## Review Round 4 Issues → Fix Status

### A 章 · 阻断上线
| 条目 | 状态 | 说明 |
|---|---|---|
| A1【P0·编译失败】 | 不适用 | 误报：`components/chat/` 目录存在，import 路径正确 |
| A2【P0·类型错误】 | 不适用 | PlaygroundChatProps 已有全部所需 props |
| A3【P0·进度条死代码】 | ✅ 已修 | handleGenerate 先 push generating task → 成功 done / 失败 error |

### B 章 · 安全与资金
| 条目 | 状态 | 说明 |
|---|---|---|
| B1【P0·probe空壳】 | ✅ 已摘除 | 删除路由+前端按钮；model_probes 表保留（无害） |
| B2【P0·probe无限流】 | ✅ 随B1消除 | 探针路由已删除 |
| B3【P1·无body限制】 | ✅ 已修 | playground 路由组挂 AnonymousRequestBodyLimit |
| B4【P1·IsPlayground】 | ✅ 已修 | 补注释：GenRelayInfo 副作用置位，用户钱包照扣 |
| B5【P1·violation豁免】 | ✅ 已修 | 补注释：playground 不豁免政策违规费 |

### C 章 · endpointmap
| 条目 | 状态 | 说明 |
|---|---|---|
| C1【P1·端点改写对部分适配器无效】 | 未修 | 需适配器层面改动，代码保留，文档写明实验性 |
| C2【P1·建议先只启用embedding+rerank】 | 文档建议 | 代码不限制，管理员自行决定 |
| C3【P1·缺测试】 | 未修 | 表规则+embed_format共存、usage兜底计费两条单测待补 |

### D 章 · 前端
| 条目 | 状态 | 说明 |
|---|---|---|
| D2【P1·视频错误消息不显示】 | ✅ 已修 | 轮询提取 error/error_msg/message |
| D5【P1·localStorage撑爆】 | ✅ 已修 | data: URL截断500字符+写入失败warn |
| D6【P1·重复size值】 | ✅ 已修 | 4K改为真实分辨率(3840x2160等) |
| D8【P1·映射表保存无反馈】 | 未修 | 需form提交逻辑改动，后续补 |
| D9【P1·假进度条】 | ✅ 已修 | 视频改为spinner+elapsed，图片保留calibrated(明确标注) |
| D10【P1·死代码】 | ✅ 已修 | 删除components/playground-input.tsx |
| D11【P1·i18n违规】 | ✅ 已修 | 3处硬编码中文改英文key+翻译系统 |
| D12【P2·体验项】 | 未修 | probe弹窗/下载改进等低优先 |

### E 章 · 后端代码质量
| 条目 | 状态 | 说明 |
|---|---|---|
| E1【P1·裸类型断言panic】 | ✅ 已修 | 4处resp.(*http.Response)加ok检查 |
| E2【P1·resp.Body未关闭】 | ✅ 已修 | embedding/rerank改defer.Close() |
| E3【P2·JSON规范】 | 未修 | 本轮碰过的replicate文件待改common.* |
| E4【P2·probe相关】 | 未修 | 随B1摘除，无需处理 |

## Commits (20 total, since baseline a918797)

```
e5c4448 fix(D11): resolve hardcoded Chinese i18n violations
efb778e fix: address review round 4 issues (A3/B3/B4/B5/D2/D5/D6/D9/D10/E1/E2)
d72d998 fix: address P0/P1 review issues (A3 + B1)
d94ccf0 fix(playground): remove model selectors from image/video tabs, add image sizes
ea39194 fix(playground): always enable Image/Video tabs regardless of pricing data
4e7f78a chore: final i18n keys for all playground features
f13f8cd feat(playground): file attachments (image + text) + multimodal messages
1528851 feat(playground): rewrite image/video panels + shared history + UI polish
88f529a chore: add i18n keys for playground features (image/video/probe)
4bf3a87 feat(playground): probe button in playground model selector
e40f4d1 feat(playground): video generation panel with task polling
df67f25 feat(probe): model probe API + model_probes table
cae9675 feat(playground): mode switcher, image generation panel, pricing integration
1faced0 feat(playground): add image/video generation routes
3f2d794 feat(endpointmap M3-M5): responses/claude/gemini/audio handler endpoint rewrite
160fbc4 feat(endpointmap M2): chat handler (TextHelper) endpoint-only rewrite
06dfe4b feat(endpointmap M1): expand whitelist to all formats with endpoint-only safety
6089e2f feat: configurable model-endpoint mapping table (endpointmap)
81ade2a feat: commission system backend WIP + ratio override
```

## Build Verification
```bash
# Backend: OK
go build ./... && go vet ./relay/... ./controller/... ./model/...
go test ./relay/endpointmap/... ./relay/channel/dashscope/... ./setting/...

# Frontend: OK
cd web/default && bunx tsc --noEmit && bun run build

# i18n: No violations (hardcoded Chinese removed)
```

## Key Design Decisions (preserved)
- endpointmap: enabled=false by default, fail-safe on unknown converter
- endpoint-only formats (chat/responses/claude/gemini/audio): no converter allowed, endpoint rewrite only
- Probe: removed (was empty shell with hardcoded success); table kept for future re-implementation
- Playground: no model selector in image/video tabs; auto-route by pricing category
