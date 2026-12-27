# 千帆助手「遵义会议」式全量复盘（v1.0.0 → V1.2.0+）

这是一次生死存亡式复盘：不是罗列版本，而是回答“哪些决策是对的、哪些是弯路、现在还剩什么硬骨头、下一步怎么走”。所有结论都要能指导后续代码与 skill。

## 一、三条主线

千帆助手的复杂性来自三条互相咬合的主线，历史 bug 基本都是它们交叉处漏掉了：

1. **语音到动作**：音频采集 → 两段式 ASR → 触发词/商品匹配 → 任务队列 → 页面点击。
2. **页面状态机**：中控/大屏 attach、liveInfo、讲解/弹卡/抽奖、manual 切换、版本握手。
3. **观测与数据**：诊断日志、analytics、平台快照、爆款/话术。

## 二、关键转折点（每个都是“命门”）

| 版本 | 转折 | 决策 | 教训 |
|---|---|---|---|
| v1.0.0 启航 | 正式发版 | 用 Chrome MV3 + 本地模型 | 基础架构方向正确 |
| V1.2.0 | 只执行 final ASR | partial 不执行 | 后来证明过于绝对，V1.2.0 加了受控例外 |
| V1.2.0 | 精确名优先于 ASR 别名 | 防“花”抢花印鎏章 | 优先级永远要显式，不能靠顺序侥幸 |
| V1.2.0 | 两段式 SenseVoice | 流式端点 + 离线终审 | 质量 vs 延迟的正确取舍 |
| V1.2.0→22 | 句尾触发撤销 | 用户否决 | 产品意图 > 技术便利 |
| V1.2.0 | 音频看门狗 force 恢复 | 停旧 offscreen 重建 | 但漏了“不抢焦点”，成为 P0 源头 |
| V1.2.0 | 流式+SenseVoice 双文本 alternate | 终稿丢触发词用流式兜底 | 双通道冗余是语音可靠性关键 |
| V1.2.0 | 删点击前 scroll | 修假“不在原位置” | 引入“页面不跟随”回归，证明要回归影响面 |
| V1.2.0 | 删 carry/pendingTarget | 用户反馈误切 | 严格触发是正确方向 |
| V1.2.0 | 自动恢复不再激活标签 | 修 P0 焦点被抢 | 资源/焦点类必须做巡检 |
| V1.2.0 | 抽奖分支补 return | 修 success 后二次执行误报 | **控制流缺失比文案错误更致命** |
| V1.2.0 | 受控 partial 早提交 | 修 partial 对、final 丢触发 | 用 strict 条件换召回，不用全放开 |

## 三、最痛的四个弯路（必须刻进 DNA）

1. **P0 抢焦点**：自动恢复每次 `chrome.tabs.update(active:true)`，失败循环下用户其它 Chrome 标签全被抢走，只能重启。根因是“恢复成功即重置计数”导致无限循环 + 每次都激活标签。
2. **抽奖 fall-through**：`processQueue` lottery 分支缺 return，成功后掉进商品 execute，约 300ms 后二次 lottery 报“中控未读到确定发起”。前几版只改日志文案，没查控制流。
3. **删滚动回归**：为了修假“不在原位置”删了点击前 scroll，却忘了“成功切换后页面要跟随”，页面停在旧商品。
4. **软触发过宽**：V1.2.0“看到”软触发允许 fuzzy 匹配，长句“你看到那个氛”误切 44 号。

## 四、现在还没解决的硬骨头（诚实清单）

- **拉丝金环 / 蝶结礼物 / 花甸藏珠 的 real ASR 完整收音**：匹配器都能命中（本地已验证），问题在真实低音量/快语速下 ASR 没把“换到+商品”完整送进 voice()。partial 早提交只能缓解，不能根治。
- **屏幕/列表加载滞后**：千帆 Ant 虚拟列表自身刷新，滚动延迟 vs 平台加载慢尚未分离。
- **5 小时长播稳定性**：未验证。
- **平台 SKU 快照真实值**：CSV 平台列历史为空，V1.2.0 强制 probePlatform 但未真机确认。
- **真机后台无手势 streamId**：AbortError 自动重试依赖 Chrome 是否允许后台 getMediaStreamId，未验证。

## 五、去芜存菁：什么要保留、什么要砍

**保留（经真实验证的资产）**：
- 严格触发词 + 数字优先 + 名称优先级 + 同名取最新。
- 两段式 SenseVoice + streaming alternate。
- 受控 partial 早提交（`canCommitPartial`）。
- 触发优先级 rank（strong > soft > none）。
- 任务队列单线程 + 抽奖优先 + 取消代际。
- 诊断结构化（voiceFinals/voiceAttempts/voiceNearMisses/手动修正/rank/fast）。
- skill 渐进披露（主文件短 + references 按需）。

**砍/禁（已证明有害）**：
- carry / pendingTarget / 句尾触发。
- 点击前 scroll 后强校验。
- 自动恢复抢焦点。
- 全 partial 放开。
- 把所有 skipped 当 warn。

## 六、下一步（话术生成新功能）要守的边界

- 新功能只读观测数据，不改变现有切换/弹卡/抽奖路径。
- 先采集（监听文本 + 语境纠错 + 成交数据），后分析（专业 agent/skill/外部项目），再生成口语化话术。
- 绝不把未验证的成交结论当事实；数据真实可信是第二阶段的前提。
- 详见 `references/TALK-TRACK-FEATURE.md`（落地时创建）。

## 七、V1.2.0 隐藏风险深挖（用户 P0 复发后补）

用户反馈 V1.2.0 时代电脑鼠标又全部无法点击、重启多次才恢复。上一轮只去掉“自动恢复抢焦点”仍不够，这次把**所有会导致标签切换/失焦的调用全部清掉**，并继续挖隐藏风险。

### 已确认并处理

1. **不只自动恢复会抢焦点**：V1.2.0 只修了 `audioStart(force=true)`，但 `audioStart(force=false)` 初始启动、sidepanel「开始监听」兜底、`chrome.action.onClicked` 点击扩展图标 里仍有 `chrome.tabs.update(...,{active:true})`。V1.2.0 全部删除：扩展任何 JS 不再激活标签（新增 `tests/safety.test.mjs` 静态红线，防回归）。
2. **无活跃标签时捕获可能失败** → 显式提示用户手动点大屏标签并在扩展图标点一次授权，而不是程序代切。宁可多一步操作，不能抢焦点。
3. **启动辅助写死**：旧 `captureScreen` 兜底先激活标签再取流；删除激活，只重试 `tabCapture.getMediaStreamId({targetTabId})`；失败给清晰提示。

### 仍未根治 / 需真机确认的潜在风险

- **扩展本身跑在 Chrome 沙箱，无法直接控制“整台电脑鼠标”**。若删除所有标签激活后仍出现全系统鼠标失灵，最可能是 Chrome/系统层（驱动、Chrome 进程卡死、音频捕获/显卡驱动冲突）或操作系统问题，不能单靠扩展代码宣称 100% 修复；需要用户提供当次是否正在监听/是否刚启动/任务管理器 CPU/内存、chrome://extensions 报错。扩展侧能做的是**不主动切标签、不无上限重试、失败即停**。
- **`wantListening` 不随 session 恢复**：Service Worker 重启后 `runtime.listening` 可能仍 true、offscreen 仍在，但 `wantListening=false`，tick 会反复写“正在尝试自动恢复”而 `scheduleAudioRecovery` 直接 return，形成假监听/日志刷屏。**V1.2.0 已修：恢复 listening+offscreen 时把 wantListening 置 true。**
- **`init()` 会从 storage.session 恢复 enabled/session 并自动 `q.start()`**：浏览器/扩展重启后可能自动恢复弹卡循环，虽省事但有“用户没看见就开始自动操作”的隐患；应评估是否要显式确认。
- **content.js 的 MutationObserver 从注入即开始**：即使没点监听，也会观察 body 的 childList/characterData，命中 goods-card 后 350ms 触发 `products-changed`/refreshProducts。直播评论区高频变化可能带来无谓 CPU。建议只 watching 时开启，unwatch 时 disconnect。
- **sidepanel 每 900ms 发 `state` 消息**：长期打开面板有持续开销；暂未证实与 P0 有关。
- **`scheduleAudioRecovery` 闭包捕获旧 streamId**：每次自动恢复先拿旧 id 试 3 次 getUserMedia 再取新 id，增加延迟/重试消耗。
- **触发仲裁复杂化风险**：strong/soft/rank 规则越多越难维护；必须保持“主播只记：换到+商品/编号”，内部规则由测试兜底，不能要求主播背规则。
- **Talk-Track 数据可信风险**：旧 CSV 平台列为空、`platform-sku` 未真机有值；目前 `metrics=null` 时绝不计算转化。不能拿单次快照当窗口指标。
- **数据污染**：抽奖 fall-through 曾重复记 analytics；已修，但仍要定期核对事件数与真实操作。

### 这次行动原则

- 任何“自动切换/自动重试/自动恢复”都要有上限、可解释、可停止；禁止抢用户焦点。
- 所有新规则先写安全红线测试（静态/单测），不靠人记。
- 宁缺勿滥：未验证的“智能功能”不发布成默认主路径；Talk-Track 先退回只读简报+专业 Skill，不直接碰自动操作。
