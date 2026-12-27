# 项目地图（千帆助手）

## 路径与命令

- 仓库：`F:\xhs-live-helper-project\public-source`
- 扩展：`extension/`（Chrome MV3，加载此目录）
- 本地模型：`extension/models/`（不提交 264 MB `.onnx`；本机已就位）
- 核心单测：`tests/core.test.mjs`；浏览器集成：`tests/browser.mjs`
- 文档：`docs/`

当前 Node（本机）：`C:\Users\12453\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`
Playwright：设置 `M0_PLAYWRIGHT=C:\Users\12453\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules\playwright-core`
Chrome：`C:/Program Files/Google/Chrome/Application/chrome.exe`

## 文件职责

| 文件 | 关键内容 |
|---|---|
| `extension/background.js` | Service Worker；`init` 恢复状态；`tick` 心跳/门控/抽奖/平台探测；`voice` 语音命令；`audioStart`/`stopAudio`/`scheduleAudioRecovery` 音频；`processQueue` 串行任务；`adoptManualExplain` 手动切换检测；`diagnosticText`；`dispatchAction` 消息入口 |
| `extension/content.js` | 注入中控/大屏；`liveInfo` 直播状态；`snapshot` 商品；`rows/rowData/buttons/cardButton/cardState`；`execute` 点击讲解/弹卡；`probeMetrics` 包含大屏商品表解析与 room 指标；心跳和版本 ping |
| `extension/asr-worker.js` | 两段式 ASR；流式小模型端点/临时字幕；SenseVoice-int8 终句复识别；音频 RMS/预录/自适应端点；`voiceFinals`/segment 输出 |
| `extension/offscreen.js` | tabCapture/offscreen 音频；PCM 队列；模型预下载与 model-state；`audio-error`/`tick` 上报 |
| `extension/core.js` | `parseCommand`、`matchProductText`、触发词/数字/别名/同音匹配；`TaskQueue`、`gate`、`Deduplicator`、分析聚合 `summarizeAnalytics`/`aggregateAnalytics`/`analyticsCsv`/`classifyHotProducts` |
| `extension/pinyin.js` + `pinyin-data.js` | 拼音读音与 `pinyinSimilarity` |
| `extension/sidepanel.js/html/css` | UI、开始监听/自动开启语音控制、模型准备、导出/诊断、本场数据 |
| `extension/analytics.*` | 独立数据看板 |
| `extension/network-capture.js` | MAIN world fetch/XHR 指标抽取 |
| `extension/manifest.json` | MV3 版本、权限、host permissions、side panel |
| `extension/models/` | 本地模型：`model.int8.onnx`（SenseVoice 237MB）、`tokens.txt`、`stream-model.int8.onnx`（26MB）、`stream-tokens.txt` |
| `tests/core.test.mjs` | 单元/匹配/分析/队列回归 |
| `tests/browser.mjs` | Playwright Chrome 集成（用合成千帆页面），覆盖绑定、门控、试运行、弹卡、抽奖、诊断、商品刷新等 |
| `docs/HOT-PRODUCT-ALGORITHM.md` | 爆款/潜力算法长文档 |
| `docs/EXPLAIN-WINDOW-METRIC.md` | 讲解窗口指标口径/公式/风险 |
| `docs/ASR-UPGRADE.md`、`docs/ASR-MODEL-SELECTION.md` | ASR 升级证据与选型 |

## 全局状态与任务

- `state.runtime`：enabled/listening/session/controlTab/screenTab/products/current/liveWrites/pageLock/model/audioPhase/voiceHits/voiceMisses/voiceNearMisses/voiceFinals/voiceAttempts/…
- `state.analytics`：事件流（`session` 字段），上限 5000；`recordAnalytics` 自动加 session；`recordExplainEnd` 闭合 explain-start。
- `q = new TaskQueue()`：`switch`、`card`、`lottery` 串行；`pendingLottery` 优先；`q.current` 当前讲解商品；`q.generation` 取消旧任务。
- `epoch`、`audioGeneration`、`voiceRequest` 用于异步结果防过期；`pumping`/`tickBusy`/`preparingModel` 等互斥标志。
- `lastAudio={`streamId,source`}` 只保存最近授权；恢复必须用强制模式。

## 主流程

1. `绑定中控` → `attach(control/screen)` → ping 版本握手 → 拿快照/账号/场次。
2. 确认本场 → `start()` 开启自动运行（试运行默认）→ 语音控制手动或监听后自动开启 → `watch` 两个页面。
3. 开始监听 → `audioStart(consent,streamId,source)` → offscreen + asr-worker 准备 → `listening=true`。
4. ASR final → `voice(text, at, partial, alternate)` → `parseCommand` 严格触发/数字/名称 → `q.switchTo` → `processQueue` → content `execute(switch)`。
5. 切换成功 → `startCardLoop()` 每 18 秒 → `q.current` card → content 再次确认当前行仍在讲解 → 点击弹卡。
6. 定时抽奖到点 → `q.lottery`；card/switch 活跃时 `q.generation++` + content stop；抽奖结束后 `startCardLoop()` 恢复，保留 current（如果 pendingLottery）。
7. 手动切换/商品 DOM 变化 → `products-changed`/`tick`/`adoptManualExplain` 更新 current；旧 card 任务不得清掉新 current。
8. 页面异常/门控失败 → `shutdown`；**card/switch 的普通不确定结果不能 shutdown**（只清当前任务/记录）。

## 关键常量/入口（容易踩坑）

- `attach` ping 返回 `version` 必须等于 `chrome.runtime.getManifest().version`，否则清旧脚本重注入。
- `message(tab,m)` 必须 `try{await chrome.tabs.sendMessage(...)}catch{return null;}`。
- `audioStart(consent,providedStreamId,source='tab',force=false)`：force=true 时必须先停旧 offscreen、`audioGeneration++`、清 `lastAudioTickAt`；否则恢复会因 `runtime.listening` true 直接 return（已修，不要回退）。
- `products-changed` 处理器刷新产品后调用 `adoptManualExplain()`；content 的 card 点击前/滚动后都要检查 `buttons(current.row).explain`。
- `processQueue` 的 switch 分支 `res.type uncertain / skipped`（非 transient）现在只 log 并返回，不 shutdown；card 分支看 `q.pendingLottery` 决定是否保留 current（抽奖让路）。
- `recordAnalytics` 在语音切换前没有记 explain-end 会导致时长 0：`voice()` 在 `r.current=null` 前先 `recordExplainEnd(r.current)`。
- 音频阈值：`asr-worker.js` `loud=Math.sqrt(...)>0.0015`；preRoll 6 块；`looksComplete=有号或文本长度>=7`，`nearlyComplete=长度>=6`；`quiet>=6400&&looksComplete` 或 `endpoint&&(looksComplete||nearlyComplete)` 或 `quiet>=12800` 或 frames>=112000 → final（V1.2.0）。不要把6字全改回0.4s，会截断圣诞幸运星/细语流苏。
- SenseVoice 丢触发词时：worker post `streamText`，background `voice(...,alternate)` 用 streaming 文本，仅当 alternate 得 `switch` 且 score≥0.9；不放松触发词。
- 不要提交 `extension/models/model.int8.onnx`/`tokens.txt`（本地已覆盖旧 tracked 文件并被 `skip-worktree`，`.gitignore` 有 `extension/models/`）；要提交模型 README 时可单独 add -f 小文件。
