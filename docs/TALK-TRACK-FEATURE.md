# 主播讲解话术生成（Talk-Track）功能设计与落地计划

> **历史文档（仅作沿革）：现行口径以 [KNOWLEDGE-BASE.md](KNOWLEDGE-BASE.md) 与 [DATA-RULES.md](DATA-RULES.md) 为准。**


目标：直播过程中获取监听详细内容 → 语境纠错（错别字专业化处理）→ 结合当下与历史成交等一手数据 → 深度分析 → 给主播生成口语化、不重复、可照读的讲解话术，提升转化与成交。

硬约束：**不影响现有切换/弹卡/抽奖/语音路径，不产生新 bug，不虚构数据**。数据真实可信是第二阶段分析的前提。

## 一、数据来源（全部只读）

| 数据 | 位置 | 用途 |
|---|---|---|
| 主播原话/终稿 | `state.runtime.voiceFinals`（近50条）+ `voiceDiagnostics` | 语境原文、错字清洗 |
| 当前/相关商品 | `state.runtime.current` / `state.runtime.products` | 商品名、卖点词、主简称 |
| 成交/曝光/点击 | `state.analytics` 的 `platform-sku`（当前商品最新 metrics） | 转化佐证（缺则留空，不编造） |
| 历史讲解 | `explain-start/end`、`switch`、`card` | 讲解次数/时长/是否已讲 |

## 二、处理流水线

1. **采集（已做）**：`background` 新增只读 action `talk-track`，聚合当前商品 + 近50条终稿 + 最新 `platform-sku` metrics，调用 `core.buildTalkTrackBrief()`。
2. **语境纠错**：本地先做 `<unk>` 移除、空白/标点归一、去重（`cleanedTranscripts`）；真实“错别字专业化纠正”由下游 agent/LLM 完成，标记 `correctionStatus:'local-normalized'` 表示尚未过 LLM。
3. **卖点抽取**：从商品名中抽取 `ALIAS_MODIFIERS`（轻奢/复古/镶钻/珍珠…）与 `ALIAS_CATEGORIES`（耳钉/项链/手链…）。
4. **深度分析**：把 brief 发给专业 agent/skill/LLM，结合平台公开口径与本店历史分位（点击率、即时转化率、千次曝光成交额、退款率），产出可解释结论——**不把未验证成交当事实**。
5. **话术生成**：`brief.prompt` 是一段给下游 agent 的模板，要求 3 条口语化、不重复、15-40 字、可直接照读。

## 三、当前状态（Phase 1 已落地，读-only）

- `core.buildTalkTrackBrief()`：纯函数，可单测；只聚合不修改任何状态。
- `background` `talk-track` action：只读返回 `{brief, collectedAt}`。
- `history` 摘要（V1.2.0）：按当前商品从 `state.analytics` 只读汇总 `explainCount/switchCount/cardCount/explainDurationMs`，写入 brief 与 prompt；不修改 analytics、不虚构。
- 本地词典纠错（V1.2.0）：`correctTalkTranscripts()` 用 `ASR_ALIASES` 把已知 ASR 误听（拉斯金环/叠结礼物…）还原为规范商品词；`correctionStatus` 变为 `local-dictionary` 或 `local-normalized`；纯本地、无网络、无副作用。真正语义级纠错仍留给 Phase 3 的 LLM/agent。
- 当前商品讲解窗口过滤（V1.2.0）：`talk-track` action 优先取当前商品最近一次 `explain-start` 之后的 `voiceFinals`，避免把别的商品的口播混进本商品话术；`history.windowStart` 记录窗口起点。
- 已加单测：验证清洗/去重/卖点/不虚构 metrics/history 透传/本地词典纠错。

## 四、后续 Phase

- Phase 2（V1.2.0 已做，只读）：Side Panel 新增「讲解话术」折叠块 → 「生成话术简报」按钮，调用 `talk-track` action 显示/复制简报；不改现有切换/弹卡/抽奖路径，浏览器渲染测试通过。
- Phase 3（**已由用户选定，2026-12-21**）：**不接外部 LLM、扩展保持完全离线**；扩展只导出话术简报（含监听原话、本地词典纠错、卖点、本场讲解历史、Prompt），用户复制后粘贴给 agent（我）生成语义级纠错 + 深度分析 + 口语化话术。复制按钮已自动加一行“请基于以下简报生成3条话术”的指令。不产生联网/上传/成本。
- Phase 4（未实施）：把成交/曝光/点击/退款等真实平台指标纳入分析（前提：`platform-sku` 真机确认有值，历史 CSV 平台列一直为空）。
- Phase 5（未实施）：把主播采纳的话术与后续成交关联回灌，形成闭环学习（可回写 analytics，但不得改变现有切换/抽奖路径）。

## 五、安全边界

- 只读聚合，不写 runtime，不触发页面点击。
- 平台指标缺则 `metrics:null`，绝不伪造。
- 话术生成依赖外部 agent/LLM，先确认授权与隐私再落地。
