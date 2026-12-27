---
name: qianfan-helper-maintenance
description: 维护、修复和迭代「千帆助手」小红书直播中控 Chrome MV3 扩展。用于任何涉及千帆助手、千帆中控/大屏、语音识别与换品、自动讲解/弹卡、定时抽奖、诊断日志、数据统计、爆款/潜在爆款算法、回归测试和 GitHub 发布的任务。用户是非技术老板，直接要结果；先读本技能。
---

# 千帆助手维护技能

## 0. 用户契约（必须遵守）

> 请你把我当成一个什么都不懂的傻子，我有严重的智力障碍，一般情况下你不需要询问我的意见，只需要在必要的时候涉及重大变革的时候让我抉择，其他时候你看着处理就好了。我的要求可能很模糊，也可能不准确，甚至经常有一些专业性的错误。你要以产品经理的思维，先去理解我的需求。我只想看到结果，请你根据自己的判断协助我完成项目。对了codex正在监工我。

输出前必须自问并回答：

1. **你确定你尽全力了吗？**
2. **你现在最没有信心的事情是什么？**
3. **我现在对这种情况最大的误解是什么？我有哪些地方没有意识到？**

工作原则：

- 中文、结果导向、短句、先给结论，再给修复清单/测试证据/最小 SOP。
- 不要问“你觉得呢/要不要我继续”之类；直接查代码、查日志、做判断、做修复。
- 只有重大变革才让用户抉择：云端上传音频/数据、付费、改变隐私边界、不可逆数据删除、大规模架构替换。
- 用户可能把推测当事实（例如“这个指标一定实时”）；以日志、真实页面和测试为准，在输出里温和纠正。
- 不要编造竞品私有算法、真实噪声准确率、5 小时稳定性或未完成的验证；没有证据就写“尚未验证”。
- 不打印 token/密码，不把 `git credential` 输出写进日志或仓库。

## 1. 每次开始先做

1. 读本技能对应的 `references/`（见下方分流），不要一次全读。
2. `git log -5 --oneline`、看当前 `manifest.json` 版本；对照用户日志版本——用户日志可能落后于仓库。
3. 从日志最前面的 `诊断重点 / 最近未命中 / 疑似无触发词 / 近期终稿 / 语音尝试 / 操作日志` 找第一现场。
4. 确定是：语音/匹配、麦克风/音频恢复、弹卡任务、抽奖、页面状态、数据采集、算法/看板、发布流程中的哪一类。
5. 做最小根因修复，补回归测试，再发布。

## 2. 分流表

| 症状或任务 | 先读 |
|---|---|
| 语音不触发、ASR 错词、换品慢、音频掉线、模型下载/本地模型 | `references/VOICE-ASR-PLAYBOOK.md` |
| 弹卡旧商品、切换不确定导致 shutdown、抽奖冲突、页面 DOM、任务队列 | `references/INCIDENT-LEDGER.md` 和 `references/PROJECT-MAP.md` |
| 数据看板为空、场次统计、平台字段、窗口 GPM、爆款/潜在爆款 | `references/ANALYTICS-HOT-ALGORITHM.md` |
| 改版本、测试、浏览器实跑、GitHub 发布、本机模型文件 | `references/RELEASE-AND-VALIDATION.md` |
| 用户只发日志/截图/录屏、如何更快定位、如何自迭代 Skill | `references/WORKFLOW-AND-EVOLUTION.md` |
| Skill 规范/渐进披露/公开最佳实践调研 | `references/SKILL-BEST-PRACTICES.md` |
| 发布前自检、独立 Reviewer、回归影响面 | `references/REVIEW-GATE.md` |
| 定期巡检 streamId/TTL/授权/自动恢复/抽奖台账 | `references/PERIODIC-HEALTHCHECK.md` |
| 复盘/决策依据、每次「第三自问」沉淀、踩坑启发 | `references/LESSONS-LOG.md` 和 `references/RETROSPECTIVE.md` |
| 以后做抖音直播中台助手、搭建工具 Skill | `references/FUTURE-DOUYIN-ASSISTANT.md` |
| 需要项目结构、函数入口、全局状态 | `references/PROJECT-MAP.md` |

## 3. 绝不能回归的红线（踩过坑）

- **严格触发词**：没有“换到/换道/换倒/欢到/还到…”等触发词不得执行裸商品名；**不支持句尾触发**（用户明确拒绝过）；**禁止 carry 续接/pendingTarget 拼接**（用户反馈没说“换到”却切到别的商品，日志中“六号链接/光显住”直接命中就是它）。
- **partial 默认不执行；只有受控早提交例外**：`canCommitPartial(cmd,products)` 才允许 partial 执行。普通商品名需 switch + mode exact/asr-alias + score≥.97 + 文本长度≤mainAlias+2且≤7 + **mainAlias 不与其他商品重复**；**裸数字前缀（换到七十）一律拒绝**；**显式 N号 且带真实“换到”触发 + mode exact + score 1 可早提交**（如“换到七十二号链接这个”），soft“看到”的数字不早提交；拼音/近音/模糊仍等 final。不能全放开（会误切）。早提交记 `voiceHits.fast=true`，Deduper 防重复。
- **严格触发词 + 软触发红线**：“看到/看道…”只有后接**完整数字+号/号链接**，或**score≥0.97 的完整商品名（≤6字）**才可当“换到”；普通“看到那个氛”等绝不能触发（V1.2.0 曾因宽松软触发把长句误切44号，已收紧）。
- **触发优先级 `strong(换到) > soft(看到) > none`**：换到是权威入口，优先级高于 partial 提前提交；soft 只是 ASR 误听回退。后来的 strong final 可覆盖先到的 soft partial（同目标去重不双击，异目标 `switchTo` 递增 generation 取消在飞 soft）。`triggerRank()` 负责判定，诊断 `voiceHits/voiceAttempts/voiceDiagnostics` 都带 `rank`。
- **手动改讲解是语音失败的金矿**：`adoptManualExplain` 记录 `manualOverrides`（从哪个 seq 改到哪个 seq、前30秒未命中/尝试/终稿）；诊断输出 `手动修正`。发现手动改商品必须优先查前一次语音失败并写入事故账本，不把手动改当成正常路径。
- **切换成功后要滚动到新商品**：不能在点击前滚动/强校验（会假报不在原位置）；应在确认“讲解中”已成功后 `scrollIntoView`，让页面跟着选中商品。
- **语音切换不确定不能 shutdown**：V1.2.0 修 `switch uncertain` 落入 else shutdown；只记录并监听继续。
- **数字优先**：明确“19号/十号链接”不能被“项链/耳钉”等类目词变成 ambiguous。
- **名称优先级**：数字 → 精确商品名/主简称 → ASR 别名 → 模糊匹配；短别名（≤2字）只能整句命中。
- **同名商品**：默认取编号最大（最新）；要旧款必须说编号。
- **短片段不能压过完整商品名**：`蝴蝶` 不能压过 `波点蝴蝶结`；用目标前 10 字窗口 + 覆盖度加权。
- **弹卡/切换/抽奖 result 不确定绝不 shutdown 全部监听**：只结束当前任务并记录警告。
- **弹卡点击前、滚动后必须重新确认该行仍是“讲解中”**；手动切换后不能继续弹旧商品。
- **音频看门狗不能空转**：`runtime.listening=true` 时恢复必须用强制重启（停旧 offscreen、递增 generation），不能直接 `audioStart` 返回。
- **P0：自动恢复绝不能抢焦点/切活动标签**：旧恢复循环 `audioStart(force)` 每次都 `chrome.tabs.update(tab.id,{active:true})`，连续失败会不停把大屏切回前台，导致用户其他 Chrome 标签无法点击；V1.2.0 只有用户主动开始监听时才允许激活大屏，自动恢复禁止 `chrome.tabs.update(active)`；自动恢复总尝试上限4次，成功后不重置计数（手动开始才重置），达到上限停止并提示。
- **初始化音轨**：`getUserMedia` 偶发失败重试3次（250/500ms）并记录真实 `lastError.name`；不要因为改恢复逻辑把初始授权/标签激活一起改坏。发布前必须跑浏览器回归。
- **旧内容脚本**：靠版本握手判断（ping 返回 version，与 manifest 不同则重注入）。
- **大模型/模型文件**：不提交本地 264 MB 模型到大仓库；`extension/models/` 用本地文件 + gitignore/skip-worktree。
- **诊断不能污染**：无触发词候选放 `voiceNearMisses`，不要塞进 `voiceMisses`；空终稿/partial 必须有 `voiceFinals`/`voiceAttempts` 可查。
- **不要用 `平均在线人数` 当实时开场人数**；它只是周期平均。直播主看点击率、即时转化率。
- **不把未验证说成已生效**：平台快照未真机抓到、5 小时未跑、低音量无真实样本时，明确写未验证。

## 4. 语音/音频核心事实（简版）

- 识别两段式：轻量 streaming zipformer-small-ctc（端点 + 临时字幕）+ SenseVoice-int8 2025-09-09（整句终审），模型约 264 MB，本地 `extension/models/`。
- 计时：完整短句约 0.4 秒静音结束；不足 6 字 / 不完整短句最多等 0.8 秒。SenseVoice 终审约 0.4–0.6 秒。
- 音频进入门槛：每块 RMS > 0.0015；预录 0.6 秒；复识别队列上限 120（超过 12 会丢音频）。
- 两路文本：SenseVoice 终稿若丢触发词，且 streaming 终稿含触发词且匹配分数 ≥0.9，允许用 streaming 文本作为备用（仍需触发词）。
- 掉线恢复：`tick` 发现 `lastAudioTickAt` 超 12 秒 → `audioStart(..., force=true)` → 停旧 offscreen → 重建 tabCapture → 失败最多重试 4 次并日志。
- 模型版本校验：`MODEL_VERSION='sensevoice-2025-09-09-v2'`；旧 26 MB 缓存不可当作新模型已下载。
- 当前模型选择理由与替代对比：`docs/ASR-MODEL-SELECTION.md`、`docs/ASR-UPGRADE.md`。
- V1.2.0 自适应端点：`looksComplete = 有数字号 或 文本长度≥7` 时0.4s；6字短商品等 engine endpoint（约0.6s）；不足6字/不完整最多0.8s。不要为提速把阈值降回“≥6字都0.4s”，会截断“圣诞幸运星/细语流苏”。
- 没有触发词不算成功；不要重新加 carry/pendingTarget/句尾触发。手动改讲解后 `manualOverrides` 会记录关联语音失败。

## 5. 数据/爆款核心事实（简版）

- 事件流 `state.analytics` 带 `session`，本场只统计本场；有 `explain-start`、`switch`、`card`、`platform-sku`、`platform-room` 等。
- 大屏「商品」Tab 能给单 SKU 累计：支付金额、售出/库存、支付人数、商品曝光人数、商品点击人数、曝光-点击率、点击-支付率、退款金额/率。字段是人数 UV，不是次数。
- **平均在线人数** 是周期平均，不是实时；`观看人数` 是累计 UV，不能当开讲时总人数。
- 主线只输出 **爆款 / 潜在爆款**；内部用综合分 + 规模/退款/样本门槛（细节见 `docs/HOT-PRODUCT-ALGORITHM.md` 和 `references/ANALYTICS-HOT-ALGORITHM.md`）。
- 关键口径：点击率 = Δ点击人数/Δ曝光人数；即时转化率 = Δ支付人数/Δ点击人数；千次曝光成交额 = Δ支付金额/Δ曝光人数×1000；退款率 = Δ退款金额/Δ支付金额。
- 现场数据尚未验证（旧 CSV 平台列为空）；不要声称窗口 GPM 已真实可用。V1.2.0 已在讲解切换时强制 `probePlatform(true)`，仍需真实页面回读确认。

## 6. 修复与发布流程

1. 读日志和代码，确认根因，不猜。
2. 最小修复 + 回归测试（核心单元在 `tests/core.test.mjs`，浏览器在 `tests/browser.mjs`）。
3. 同步升级 `extension/manifest.json` 与 `package.json` 版本（当前 V1.2.0；下个版本先看 `git log`）。
4. 测试：
   - `node --test tests/*.test.mjs`
   - `M0_PLAYWRIGHT=<playwright-core路径> node tests/browser.mjs`
   - 修改音频/模型时跑真实 Worker 合成语音/本地模型检查，记录证据。
5. `git add` 指定文件、commit；**不要把 264 MB 模型/临时截图/token 提交**。
6. `git push` 常网络失败；改用 GitHub API commit（见 `references/RELEASE-AND-VALIDATION.md`）。本地 git 与远端可能分叉（因为 API 提交）；API 的 parent 必须是当前远端 head。
7. 输出：改了什么、证据、测试、最小 SOP、三个自问。不要贴长日志。

## 7. 当前交接状态（截至 V1.2.0）

- **V1.2.0 平台入账/去重/新漏点（22:19真机）**：平台首次真正入账 bySku30。parseScreenProductTable拆表生效；随后顶层+iframe都读到30条→bySku60，probeTabDeep已按id/seq合并去重（保留相同指标合并），browser测试覆盖。分类4/31可判、潜在4（11、1、9、8，点击率15–29.5%但支付转化0–0.6%）、爆款0、数据不足27。
- **V1.2.0 新ASR**：`新与虎眼条`（ambig15/11/18）→15金羽虎眼（后文“金与虎眼”+手动15）；给15加 新与虎眼条/新与虎眼/金与虎眼/金与虎眼条/金宇湖…；给18加 杏蕊花语。`拉斯精华`→60拉丝金环，`日木边尾`→139贝母四叶 均已加。
- **V1.2.0 数据快报**：修正“总览”把 `data.summary.totals`（全历史）与 `data.current.products`（本场）混用的bug，改 `data.current.totals`。数据日报/知识库同步22:19。仍不升版本。


- **V1.2.0 主动取数/自动日报落地**：`scripts/live_data.py` + vendor ccl_leveldb（MIT）只读复制 Chrome Local Extension Settings→最新 config；已验证 seq710：analytics566/logs215/ledger2，抓出21:36 `换到日木边尾给你们装到这两`→139（已加 ASR别名）。21:27 非手动 switch 71 成功；20:35/20:57 手动切71/139 前无语音尝试记录。已创建每日23:55定时任务（this_session，id schedule-b6e0b15a-422f-4c98-bd69-0a813be67077），自动读扩展存储→汇总全天→写Obsidian+docs；不再要求用户发。日报更新21:45全量快照。
- **V1.2.0 主动取数**：新增 `scripts/live_data.py`（只读复制 Chrome Local Extension Settings 的 LevelDB，经 vendor 的 ccl_leveldb 解析出最新 config；不再等用户贴）。已验证 21:45 取到 analytics 566 / logs215 / ledger2；21:36 新 miss `换到日木边尾给你们装到这两`→139（补 贝母四叶 ASR 别名）；21:27 非手动 switch 71 成功。
- **V1.2.0 平台表拆表修复**：21:25 诊断 frame80 有 `hasExposure:true, tables:2, tableHeads=[12列头, []]` 但 bySku0 → AntD 表头表与表体表分开。`parseScreenProductTable` 已用表头表取列名、表体表取行；iframe 回归改成 split-table 通过。仍等真机 bySku。
- **V1.2.0 最新 ASR**：`换到神灵碎光先`（ambig 27/116/1）→ 给27森林碎光锁加 `神灵碎光/神灵碎光先/神林碎光/神林碎光先/森林碎光先`；`加一下换到胡人小花`（59/21/91）→ 给91虎眼小花韵加 `胡人小花/虎园小花/虎眼小花/胡人小花啊…`；parse 回归过。
- **V1.2.0 抽奖**：21:00 uncertain elapsed 20393ms，最终 uncertain 分支漏带 autofilled（false 不可信）已补；成功判定增加「等待开奖/抽奖进行中」；延到6s；校验提示/失败提示抓取，uncertain 带最后告警。待真机。
- **V1.2.0 日志不一致警报**：用户诊断仍显示 V1.2.0，但数据快报是 V1.2.0 新格式、最近1小时全0 → analytics 页面与 background 版本不一致（只重载页面/部分脚本）。必须 chrome://extensions 重新加载整扩展并核对 background 版本。看到“最近1小时0、top有数据”先怀疑混版，不要当业务事实。
- **知识库/一致性**：新增 docs/KNOWLEDGE-BASE.md（总入口）、docs/DATA-RULES.md（唯一现行口径）、docs/DAILY-REPORT-2026-12-27.md；旧设计文档顶部标“历史”，统一指向 KB；Obsidian `F:\Obsidian-Yuki\千帆助手\00-知识库索引.md` + 01数据口径/02话术规范/03发布巡检/04抖音预研；日报追加“洞察”且更新到21:25（21款话术/数据/日志）。仍未做“无需用户发数据”的全自动抓取，下一阶段做。
- **V1.2.0 抽奖锁期间语音不再丢**：用户报「换到71号」「换到贝母四叶」没触发；纯解析回归已过（阿拉伯/中文数字、贝母四页/四月均→139）。真机最可能是 20:00 抽奖卡住 217s 时 `voice()` 的 lottery 锁 `return` 直接丢了命令。现在 lottery 期间来的有效换品会进入 `pendingSwitch` 排队；抽奖优先结束，随后自动换品（不会打断抽奖）。仍如 no-trigger，请发诊断看是未收到还是被业务过滤。
- **V1.2.0 话术排版**：单商品：`【134号 · 可可小姐金】` + 主推一句 + 一行核验；多商品：只出 `商品号 | 简称 | 主推单句` 一张 Markdown 表，表前最多三行（纠错/事实/数据），不写长诊断。`buildMultiTalkTrackBrief` 的提示词也要求表格输出。
- **V1.2.0 数据快报**：看板「一键复制分析」改短版：总览一行、判定一行、最近1小时一行、行为最长/弹卡最多、每品一行缩写（讲/弹/语/点/曝/付/点率/转 + 判定）；hour 上加 stats。看板 UI 保留原面板。
- **V1.2.0 日报**：`docs/DAILY-REPORT-TEMPLATE.md`；已写入用户 Obsidian `F:\Obsidian-Yuki\千帆助手\日报模板.md` 和 `日报\2026-12-27.md`（阶段版）。模板=话术表/数据/日志/明日一句。每日结束由用户把「一键复制分析 + 话术简报」发来后整理进该目录。
- **V1.2.0 抽奖三分钟超时定位**：20:00 ledger `elapsedMs=217416`, `dispatchedAt` 比 at 晚17s，最后在 deadline 之后走 skipped，`autofilled:false` 因为 return 分支没带标志（不是没填）。怀疑隐藏 tab 的 sleep 被节流：`sleep()` 改成 Worker + background `timer` relay + setTimeout 三路竞速；background timer handler 只延时回包。lottery 所有 return 补 `autofilled`。验证需下一轮真机；若仍失败看 autofilled/clickedAt/elapsed。
- **V1.2.0 平台 SKU 解析**：20:08 已进入 iframe（frame80 hasExposure true, tables2）但 bySku0；放宽表头（曝光人数/点击人数/点击支付率等）、无商品ID时按序号回填（storePlatformProbe 用 products 查 id）；已选商品Tab但无 bySku 时再等 1.2s；debug 加 visibleTables/tableHeads。真机待确认。
- **V1.2.0 抽奖自动补齐改真 DOM 版**：V1.2.0 台账 19:00 `autofilled:false` + 12s uncertain，因真实抽屉标签是普通 span/无 for 关联，旧 `lotteryInput` 找不到奖品名称/个数，就返回 {changed:false}，snapshot 也查不出空，最终点了空表单。现在：`lotteryInput` 支持 DOM 顺序、placeholder（YSL/不超过100/口令）、无 label for 的真字段；`lotteryOption` 支持 plain span；选择条件/奖品后重新获取抽屉（React re-render）；空抽屉检测不依赖 label（但绝不覆盖已有值）；`lotteryRequiredProblems` 也按三个字段兜底查空 → 空表单必跳过，不点空表单。浏览器新增 label-less fixture，通过。
- **V1.2.0 全 frame 数据探测补注入**：V1.2.0 `frames:1` 但只有 top frame 结果，因 allFrames 里没有 content.js（attach 只注 top），`__QF_PROBE__` 为 undefined。现在 probeTabDeep 先 allFrames 注入 content.js 再探测；新增同源 iframe SKU 表测试通过。真实是否成功待下一份 `平台数据探测`（应出现子 frame debug）。
- **V1.2.0 授权/手动**：product arm TTL 8s→120s（同 lottery），修掉“已弹卡前/弹卡时本场操作授权已过期”；手动切换在 `q.paused` 时也识别并更新 current（不启动弹卡循环）；tick 仍持续检测。
- **V1.2.0 数据一键复制**：看板顶部「导出 CSV」→「一键复制分析」，不再下载文件；复制总览+本场复盘+最近1小时+每品讲解/累计指标/判定，带 clipboard→textarea 兜底。
- **抖音预研新 skill**：`skills/douyin-baiying-helper/SKILL.md`（巨量百应/巨量百应用，独立页面取证清单，不搬千帆 DOM/指标）。旧 `references/FUTURE-DOUYIN-ASSISTANT.md` 保留。
- **V1.2.0 跨场累计（老板确认）**：新增 `mergePlatformCumulative(totals, sessionState, bySku, sessionId)`：按当前场记录每个SKU已见最大值，只把新增量加入 lifetime `state.platformTotals`；换场只重置场基线、不清 lifetime；数值下降不回退（不重复计）。每次 StorePlatformProbe 累加，平台 sku event 改为当前场每个商品一条就地更新（避免每20s/分钟爆事件流）。analytics action 的当前/最近1小时/所有汇总先 `applyPlatformTotals` 再 `classifyHotProducts`；CSV也用累计。看板列改为累计点击/曝光/支付/点击率/支付转化率。这样“不满100点击=数据不足(X/100)”跨多场累积，不降8%标准。
- **V1.2.0 数据判定按负责人新口径**：`classifyHotProducts` 废弃“活跃度相对前20%/后30%贴爆款”。新规则（负责人确认）：单商品累计点击≥100才判定；点击率=点击/曝光、支付转化率=支付人数/点击（直播用支付转化率替代货架加购率）；两项都≥8%=爆款；仅一项≥8%=潜在爆款；点击≥100但两项都<8%=观察；缺平台指标/缺字段/点击<100=数据不足（写明累计点击不足）。输出 levelText/levelReason/hotClickRate/hotPayRate；CSV 判定用 levelText；看板表新增点击率/支付转化率两列并写清理。
- **V1.2.0 自动复盘改口径**：`autoInsights` 以新规则统计 可判定N/爆款/潜在/观察/数据不足，不再报“0.0次/分钟”当最密；行为数据（讲解时长/弹卡）明确标“不计入爆款判定”。新增最近1小时滚动复盘（仅当前场事件，last 3600s；analytics response.hour + 看板新面板，20s自动刷新），符合“每一小时总结一次”。
- **待负责人/小菜确认**：问题1“每场结束最需要的结论”要问小菜（主播实际需求）—当前先按“下一场主推/换品/哪一步漏单”方向展示，未写死成承诺；8%阈值、点击100门槛、点击率/支付转化率定义是否按本版口径需要业务最终确认。
- **V1.2.0 商品简称降权（不删能力）**：`#more` 从主流程中部移到「最近操作」之后；summary 从「商品简称/自动提取，可手动修改」减成「商品简称设置」；`#more` 去卡片/背景/边框，只留细线/小字号/淡色。搜索、只看未设简称、逐商品别名编辑、文字匹配测试、保存全部保留。400x900 复核，136/45 测试通过。
- **V1.2.0 抽奖授权窗口对齐**：最新台账 20:00 `skipped` 但 `elapsedMs=86893` <90s deadline，说明不是 deadline 过期而是 **arm TTL 60s 到期**：background 对 lottery `ttl:60000` 且 content 的 arm 上限也 `min(60000)` → `valid()` 60s 后 false，86.9s 被报“状态变化或已超过时限”。已将 lottery arm ttl 60s→120s，content 上限 60s→120s，使 `deadline=entry.at+90s` 真正可用。
- **V1.2.0 ASR别名**：最新日志 `换道十零碎光 → ambiguous(27/116/61)`；给 27号 森林碎光锁 加 ASR 变体 `十零碎光/十零碎光锁/石零碎光/石零碎光锁/森林碎管/森林碎瓜/森林碎花`，测试稳定选27；`蕾丝精华` 已上版修。
- **V1.2.0 话术简报面向所有已监听商品**：`voiceFinals` 每条记录 `productId/seq`（按当时当前商品归属），内存保留最近300条；`talk-track` 不再只取当前商品，汇总本场 `explain-start/end/card/switch/manual-override` + voiceHits(current since) + manualOverrides + voiceFinals 的全部商品；按最近活动排序，每品用本商品 transcript（productId，或回退 explain 时间窗），生成 briefs；新增 `buildMultiTalkTrackBrief` 输出一份多商品简报（逐个商品，保事实/不编造/每品一条单句），侧栏「复制话术简报」缓存用 `allPrompt`。按钮标题/提示更新为本场所有商品。浏览器/单元测试全过。
- **V1.2.0 去掉本地归档**：用户决定档案归 GitHub，不占 chrome.storage.local/内存。删除 `state.archives`、`archiveSession`、历史场次 UI、trim 逻辑；`init` 对旧 config 执行 `delete state.archives`，下次 save 清掉旧数组。保留当前 session 的 `autoInsights` 自动复盘；不再持久化历史场次/transcripts。**扩展自身未集成 GitHub 上传（无 token；不要内置 token）——数据归档要走 GitHub 由后续明确方案/手工导出处理。**
- **V1.2.0 合并“数据探测/数据分析”**：侧栏「最近操作」删除数据探测、数据分析两个小按钮（它们是开发/导出动作，不是业务功能）；只保留「打开数据看板」入口 + 复制诊断。数据分析页「刷新」先 call('data-probe') 同步平台数据再读 analytics；自动每60s probePlatform 继续。背景 data-probe 仍保留供刷新与诊断。
- **V1.2.0 平台 SKU 探测继续加深**：上轮 V1.2.0 诊断显示 tabs=3 但每 tab tables=0/tabCandidates=0 → 很可能表格在 iframe 内，top-frame message 看不到。新增 content `globalThis.__QF_PROBE__` 和 background `probeTabDeep(tab)`：chrome.scripting.executeScript allFrames 调 __QF_PROBE__，合并各 frame rows/bySku/debug，失败回退原 frameId:0 message；debug 增 frames/hasExposure/url。probePlatform/data-probe 均用 probeTabDeep。新增浏览器测试：screen 页放 SKU 表，data-probe 能读出 19号 exposure/click/amount。
- **V1.2.0 语音补漏**：最新日志 `这个的话来换到蕾丝精华 → ambiguous(45/60/30)`；加 ASR别名 蕾丝精华/雷丝精华/雷斯精华/蕾丝晶华/蕾丝静华/蕾丝金花/蕾丝金华，测试稳定选45。
- **V1.2.0 抽奖自动补齐默认模板**：确认了失败根因是抽奖抽屉为空（奖品名称/个数空）。`autoFillLotteryDefaults(panel)` 仅在**奖品名称和奖品个数都为空**时执行，绝不覆盖已配置的真实奖品；按用户确认截图填：参与条件 输入口令 → 奖品类型 虚拟奖品 → 抽奖口令 `又拍了一单 好好看~` → 奖品名称 `随单发 随机饰品一个` → 奖品个数 1 → 抽奖时间 10分钟 → 过滤。填写后重新走 lotterySnapshot/prepare 安全校验；成功消息前缀“已自动补齐模板并…”，ledger 加 `autofilled`。主 lottery 和 lottery-direct（新标签页）都支持；用户手动配置的抽屉保持不变。浏览器测试验证填值、单选、1次点击。
- **V1.2.0 数据探测全大屏 + 诊断**：`probePlatform()`/`data-probe` 不再只查 control+screenTab，而是 control + **所有同房间 screen tabs**（自动 attach content），因此商品/流量双大屏下能读到 SKU 表。`probeWithSkuTab` 只在已有 exposure/click/amount/payPeople/sold 才算有平台数据；否则点页面「商品」tab（含未命名 class 的兜底 leaf 文本查找，top<320）；parseScreenProductTable 扫描 `docs()` 含iframe。data-probe 返回 `debug`（tab 候选数、是否点击、tables、bySku），写入 runtime.platformProbe 并进诊断文本。
- **V1.2.0 归档瘦身**：30场/200transcripts → **12场/30 transcripts**；init 时自动裁掉旧大归档。`autoInsights` 自动生成本场复盘（指标覆盖、讲解时长第一、弹卡最多、弹卡节奏）；analytics 页新增“自动复盘”和带 insights 的归档 JSON。
- **V1.2.0 语音补漏**：`蕾丝金环` ASR别名加 `蕾丝精粉/蕾丝金粉/雷丝…`；`钻镶十字` 加 `钻石十字/钻向十字/装钻十字…`；前缀重试阈值 .88→.80（仅4/6/8前缀，fuzzy主match也失败且强触发才走）；测试 `换到蕾丝精粉给你们去搭一下啊`→45号，`换到钻石十字…`→72号。
- **V1.2.0 Talk-Track 再升级**：一句里同时给“镜头证据 + 生活状态”；行业手册强调特写/远近景/真实对比，只借方法不造事实；不抄夸张套话，不承诺肤色/功效/材质。
- **V1.2.0 根治“抽奖 160–200 秒后 skipped”+语音迟滞：隐藏标签页定时器节流**。四小时直播台账：19:00 elapsed 169.9s、20:00 200.6s、22:00 160.5s，均 >90s deadline；21:00 missed-waiting-lock。根因高度符合 Chrome hidden-tab intensive throttling（隐藏 5min 后主线程 setTimeout 可滞后 1min）：content 的 `waitForLotteryPanel(12s)/prepare(9s)` 每次 `sleep(150/120/250ms)` 被串成分钟级等待 → 超过 90s → 内容最终返回“超时”。修：content `sleep` 改用 **Dedicated Worker 定时器**（`timer-worker.js`，Chrome 豁免 hidden-tab 节流；web_accessible_resources 已加，失败回退原 setTimeout）；所有 switch/card/lottery 的等待一并受益。另在 `task.kind lottery` 的等待锁门槛 5s→30s，减少 `missed-waiting-lock`。
- **V1.2.0 双大屏（商品/流量）**：`pickTab('screen')` 与 sidepanel `resolveScreenTabId` 改为**优先当前激活的 screen tab**，再 hint，再第一个；`verify` 会把 runtime.screenTab 改成实际确认的那个 tab. 避免绑到旧/另一个大屏导致数据探测/音频看起来为空；新增浏览器测试：两个同房间 screen tab，激活哪个就绑哪个，切回能恢复。
- **V1.2.0 语音/抽奖/自动评论解耦**：Auto comments 不再依赖 `enabled/listening`，也不调用 `start()`；只依赖已确认会话+live gate；toggle 只要求 session。comment 在 q.busy/pageLock 时 **retry（20×1.5s）而非丢弃**。content 新增 `actionChain`，execute/lottery-direct/send-comment 共用 DOM mutation 串行队列：语音在评论中会**等待而不是取消**；背景侧仍让语音/抽奖优先。自动评论 2/3 分钟 alarm 自身仍串行。
- **V1.2.0 抽奖必填项日志**：`lotteryRequiredProblems()` 扫描抽奖抽屉的 required/aria-required/.ant-form-item-required；必填空值或 aria/placeholder/label 可命名。`lotterySnapshot` 返回 `missingRequired`，`reason` 直接写“抽奖抽屉必填项未填：奖品名称、…；本次未提交。”；prepareLotteryButton 遇空必填立即返回（不再盲等9秒）；测试用 #prize required空 验证 ready:false/execute skipped/0点击/含字段名。
- **V1.2.0 自动归档**：`state.archives`（storage.local，最多30场，摘要+商品指标+最近200 transcripts）；在 shutdown（场次结束/停止/重确认）时自动 `archiveSession`；analytics 页新增“历史场次（自动归档）”列表、每场“下载归档”JSON。无需手动抄；每场数据留存。
- **V1.2.0 “一次稳稳命中”再加一层不变量**：`TaskQueue.switchTo` 对**同一商品在途/排队中**变为幂等，直接 return（不再 generation++）。导出 `isActiveProductSwitch(q,p)` 给 background 语音去重；单测验证在途时重复 switchTo 不增 generation、不取消任务、完成后 current 正确。早期 partial 与 final 对同商品只会有一次在途点击。
- **V1.2.0 侧栏间距**：`#comments-row` 增加 `margin-top:10px;padding-top:10px;border-top:1px solid var(--line-soft)`，语音控制/最近识别/自动评论 三块有呼吸感；400×900 截图核验无横向滚动。
- **V1.2.0 Talk-Track 第三轮（单句凝练）**：默认交付**一条主推句**，不再 1/2/3 标签；只有用户明确要三条才给 3 条不编号单句。新增行业聚合方法（抖音珠宝好内容手册的材质结构/工艺/设计/远近景，服装把“好看”拆成理由，饰品卖状态），只取方法不照抄；附 27号单句演练。新增 qianfan-talk-track 第三轮章节。
- **V1.2.0 修“同一商品要唤起两次才有反应”的真正竞态**：早期 partial（如“换到森林”）已 `switchTo(27)` 并把 `q.current=null`，但 switch 还在执行时 `q.pendingSwitch` 已被 pump 取走、`q.current` 还没回填；随后 final（“换到森林碎管…”）再次命中同一商品，原检查只看 current/pending → 放行 → `q.switchTo` 再次 `generation++` **取消在途点击并重来**，所以看起来要第二次。修：TaskQueue 增加 `activeTask`；语音去重同时检查 `q.activeKind==='switch' && q.activeTask.product` 同 id/seq 时返回“已在处理中，未重复切换”。测试覆盖。
- **V1.2.0 自动评论默认开启（与抽奖一致）**：verify 成功后调 `autoEnableComments()`：无 `autoComments` 就置 true（必要时 `start()`）并建 qf-comment1/2 alarm；侧栏开关默认勾选。修了“发送后页面不清空输入框 → 下次判断为草稿 → 永远跳过”的 bug：若框里仍是**我们的两条固定文案**，允许覆盖；发送后若仍残留同一文案则清空。2/3 分钟 alarm 同时到点时用 `commentQueue` 串行发送，不互相覆盖；q.busy/pageLock/pendingSwitch/pendingLottery 时跳过，避免抢操作。
- **V1.2.0 语音核对**：`换到红釉波点` 对 mainAlias=`红釉波点半` 可 subsequence 0.86 命中；`卡金流光` 经 V1.2.0 前缀重试可命中 `咖金琉光`（已加测试）。最新 V1.2.0 诊断 `监听=否、中控=无`，且操作日志显示 14:33 场次变化已停止——这段时间不会有语音尝试，不是匹配没生效。需要重新确认本场并开始监听后再测。
- **V1.2.0 Talk-Track 深度升级**：新增“深度书面细节句”章节：四步压缩法（事实单元→共同主语→并句→收束）、花甸藏珠正例、禁忌（不因美而造材质/不串商品/不堆抽象词）、成稿前校验。整体口播可口语，但讲细节的句子书面凝练。
- **V1.2.0 修复“后半句话丢失”**：ASR 流式 partial 以触发词结尾（“其实我们是有上新的来换到”）时，原 0.4s/0.6s endpoint 会提前切断，目标词永远进不来。asr-worker 现识别 dangling trigger，沉默可等到 2.4s 继续收音；若后续目标到了，partial 会匹配。另在 `parseCommand` 的 fuzzy 未命中时，用触发词后的前缀 [8,6,4] 依次重试（score≥.88 才接受）——`啊好来换到珍珠群吧这个你们去加一个…` 已能命中59号，解决“说了商品名后还有一长串话就 no-match”。测试覆盖。
- **V1.2.0 新增定时自动评论**：侧栏语音控制下增“自动评论”开关。固定两条：每2分钟 `买二送一（仅限当天）：直间买任意两款送福袋～扣已拍联系客服才送～不扣不联系无效`；每3分钟 `第一次来的宝贝点点关注～不迷路！每周上新！每场整点抽奖！`。用 Chrome alarms qf-comment1/2（period 2/3min），仅 enabled+session+live gate 通过才发；只在控制页内找评论输入框和“发送”按钮，**输入框已有内容则不覆盖**；抽奖 in-flight 时跳过；shutdown/停止时自动清除说明与自动评论；不用复杂配置。
- **V1.2.0 二次点击才开启监听（V1.2.0 修复仍有残留）**：V1.2.0 的首次点击能调用 watch-live→verify，但当时 `snapshot.runtime.screenTab` 还是 null，所以没切屏/取流；verify 确认后 audioStart 在未激活的大屏上取流失败，要点第二次（此时 screenTab 已回填）才成功。V1.2.0 新增 `resolveScreenTabId(hint)`：先从已打开的大屏 tab 找 screenTab，再走受控切屏→取流→watch-live，**首次点击即可**。
- **V1.2.0 数据探测自动切「商品」Tab**：`content.js probeWithSkuTab()` 当当前页无 SKU 数据时，在同一大屏 tab 内点击页面自带「商品」Tab（不切换 Chrome 活动标签），等商品表出现后读取，随后切回原 Tab。用户无需长期把大屏停在商品Tab也能取数；纯读、失败回退原探测。
- **V1.2.0 抽奖失败（skipped）**：V1.2.0 日志台账 `at=13:00:00`、`endedAt=13:00:55.458`，即任务开始后约55s被 content 的 30s deadline 拒绝：`抽奖窗口状态变化或已超过时限`。已将 deadline(含 lotteryNewTab) 30s→90s；ledger 新增 `dispatchedAt`/`elapsedMs`，便于下次定位是哪一步慢。仍需真机验证。
- **V1.2.0 诊断更完整**：`近期终稿` 输出最近50（原20）、`语音尝试` 最近25（原15），并新增 `手动修正详情`（最近2次 from→to 的失败尝试原文 + 当时终稿）——用户只复制诊断就带够定位证据，无需手动截取。
- **V1.2.0 修复 V1.2.0 引入的首次启动回归**：我在 `listen` 监听里加了 `if(screenTab==null)notify('请先连接并确认本场直播。');return;`，但 `screenTab` 在首次点击开始监听时本来可能是 null——应由 `watch-live→verify(sessionConsent)` 去确认并发现大屏。已删除该提前 return：screenTab==null 时仍调用 watch-live，只有 screenTab 已知时才做受控切屏/取流。新增 safety 静态测试防止回归。**教训：不能因为“防御性检查”拦截正常首启流程。**
- **V1.2.0 加速**：显式 `N号` + 真实「换到」+ mode exact score1 的 partial 允许早提交（如“换到七十二号链接这个”），少等一轮 SenseVoice 终审（约0.5s）；软“看到”的数字、裸数字前缀（换到七十）仍不早提交。低置信 near 歧义规则收窄到 `mode==='near'`，不误伤长句 exact/pinyin（旧测试恢复/更新）。
- **V1.2.0 启动报错根治+提速**：录屏确认报错是 `请手动点到大屏标签页，在扩展图标上点一次授权…`。根因：sidepanel 在模型等待后先做 `captureScreen` 8 次重试(1.28s)才切屏，用户手势授权过期；且取不到流就直接 return，没给后台 `audioStart` 兜底机会。修：模型准备完成后先做一次性受控切屏，再取流；重试缩短为4×120ms；即使侧栏没取到流也继续 `watch-live`，后台还有 `takeCapture`/getMediaStreamId 重试。视频约 1:33 点开始、1:33.5 已提示“监听已启动”，不再需手动点图标。
- **V1.2.0 语音精准度**：① 共享同名简称（71/72 摩卡珠涟）禁止 partial 早提交，等 final 按同名最新规则选 72；② `换到七十` 等裸数字前缀 partial 也禁止早提交（防 70→72）；③ 相似名 `月光水滴/鸢尾水滴`：低置信(<.9)命中需领先第二名≥.15，否则不切（`湾到约回水地` 不再误切20号，等 final `换到尾水底`→4）；④ 无命中提示改为明确“**无此商品**”；nearest 门槛 .52→.68、margin .04→.08，防无此商品时乱选。测试覆盖。
- **V1.2.0 数据真实**：`classifyHotProducts` 只有真实平台指标（platform 有数值）才参与爆款/潜在判定；没有平台数据一律 `level=''` + `缺少平台成交数据，暂不判定`；看板显示“数据不足”，CSV表头“活跃分”。旧版把 19 个只有讲解/弹卡无成交的商品标“爆款”是数据误导。看板提示：平台 SKU 指标需大屏停在「商品」Tab。
- **V1.2.0 Talk-Track**：`qianfan-talk-track` Skill 增加千帆特性：商品名≠质检报告、主播口述≠平台认证、ASR不确定标[待核]、真实数据缺失说未知、只能加轻动作提示。

## 7.1 上一版状态（V1.2.0）

- **V1.2.0 兼得自动切屏与安全**：恢复**仅限用户点击「开始监听」且取不到流时**的一次性切大屏（`sidepanel.js activateScreenTabOnce`，8秒冷却，监听中不切，自动恢复/后台/定时永不可调用）；`tests/safety.test.mjs` 改为 background 等永不激活、sidepanel 仅允许这一处受控调用。正常取到流时完全不切标签。
- **V1.2.0 界面极简**：删除与快捷按钮功能重复的「讲解话术」折叠区（及其中 textarea/生成/复制按钮），只留急停旁一个「复制话术简报」按钮；点一下=生成+复制（带 qianfan-talk-track 指令）。
- **V1.2.0 话术质量**：`qianfan-talk-track` Skill 增加“高质量校验”（不重复/具体细节/短句口语/有据/轻行动指引）与产品设计借鉴（Notion AI、Grammarly、直播提词器、客服 Copilot）。

- **V1.2.0：快捷「复制话术简报」按钮**（放在急停旁的一级 quick-actions，一键生成+复制，自动带 `qianfan-talk-track` 指令；无需展开折叠块）；Side Panel 轮询 900ms→1500ms；侧栏简报输出深色 `<pre>`。
- **V1.2.0 语音：soft「看到」后接的 tail 若精确等于某唯一商品的 ASR_ALIASES 别名（如 拉斯金管→拉丝金环、铁结礼物→蝶结礼物）也允许软触发**，之前 gate 用 matchProductText 不查 ASR_ALIASES 会拦掉这些合法别名。已加单测。
- **V1.2.0 性能优化教训**：尝试把 content.js MutationObserver 只在 watching 时开启，但浏览器测试“未监听时新商品同步”失败，已立即回滚（保留原常驻 observer）。教训写入 LESSONS-LOG：性能优化不得以回归为代价。
- **V1.2.0：修 Service Worker 重启后的假监听隐患**：恢复 `listening+offscreen` 时补回 `wantListening=true`，否则看门狗日志“正在尝试自动恢复”但 scheduleAudioRecovery 直接 return；现可正常走 force 恢复（仍不激活标签）。
- **V1.2.0（P0 复发后的彻底止损）：扩展任何 JS 不再调用 `chrome.tabs.update(...,{active:true})`**——删除了 audioStart 初始启动、sidepanel 开始监听兜底、action 图标点击里剩下的全部激活标签；无活跃标签时改为提示用户手动点大屏+点扩展图标授权，不代切。新增 `tests/safety.test.mjs` 静态红线测试（任何 extension JS 出现激活标签调用就失败）。若仍全系统鼠标失灵，扩展沙箱无法直接控制 OS，应查 Chrome/系统/驱动，需用户提供当次状态。
- **V1.2.0 Talk-Track V2 设计**：新增 `docs/TALK-TRACK-V2-DESIGN.md`（公开调研：微信小店塑品四步法/FABE/GitHub 同类项目；批评 V1 粗糙、提出分层架构 L1 采集/L2 纠错/L3 证据/L4 诊断/L5 生成/L6 反馈）；新增专业话术 Skill `skills/qianfan-talk-track/SKILL.md`（+`.agents`/`.claude`入口）；侧栏话术输出从白框改为深色 `<pre>`，复制带 `qianfan-talk-track` 指令。
- **V1.2.0 RETROSPECTIVE 隐藏风险深挖**：补了自动切换全部路径、wantListening 恢复不一致、init 自动恢复 q.start、MutationObserver 常驻、900ms state 轮询、恢复旧 streamId、触发仲裁复杂化、Talk-Track 数据可信等风险清单。

- **V1.2.0：Talk-Track Phase 3 方案由用户选定**：不接外部 LLM、扩展保持离线；扩展导出简报（监听原话+本地词典纠错+卖点+本场历史+Prompt），用户复制粘贴给 agent 生成话术。复制按钮已加指导语。**不要擅自改成联网/API**。
- **V1.2.0：Talk-Track 只取当前商品讲解窗口**：`talk-track` 用当前商品最近一次 `explain-start` 之后的 `voiceFinals`，避免别的商品口播混入话术；`history.windowStart` 记录起点。仍只读。
- **V1.2.0：Talk-Track 本地词典纠错**：`correctTalkTranscripts()` 用 `ASR_ALIASES` 把已知误听还原成规范商品词（拉斯金环→拉丝金环、叠结礼物→蝶结礼物…），`correctionStatus='local-dictionary'`；纯本地无网络，真正语义纠错仍属 Phase 3 LLM/agent。
- **V1.2.0：Talk-Track Phase 2 只读入口**：Side Panel 新增「讲解话术」折叠块（生成/复制简报），调用 `talk-track` action，展示商品/卖点/本场历史/近8条原话/prompt；纯只读、不改现有切换/弹卡/抽奖路径；浏览器渲染测试通过。
- **V1.2.0：Talk-Track Phase1 增强（只读）**：`buildTalkTrackBrief` 新增 `history`（本场该商品 explainCount/switchCount/cardCount/explainDurationMs，来自 `state.analytics` 只读汇总），写入 brief 与 prompt；不写状态、不虚构；单测覆盖 history 透传。
- **V1.2.0：补齐拉丝金环/蝶结礼物 ASR 别名**：`拉丝金环` 加 `拉斯金环/拉斯金管/拉丝金管/辣丝金环`，`蝶结礼物` 加 `叠结礼物/碟结礼物/铁结礼物/蝶节礼物/叠节礼物`，把常见误听从 pinyin（不能早提交）转为 asr-alias（可早提交）。注意：soft 触发 gate 用的是 `matchProductText`（不查 ASR_ALIASES），`拉斯金管/铁结礼物` 这类仍会被 gate 拦下，属待办——不能只靠别名表覆盖所有。
- **V1.2.0：讲解话术生成（Talk-Track）Phase 1 落地（只读）**：新增 `core.buildTalkTrackBrief()`（纯函数）与 `background` `talk-track` action，聚合当前商品 + 近50条终稿 + 最新 `platform-sku` metrics，产出话术简报与 prompt；不写 runtime、不触发点击、不虚构 metrics。真实纠错/分析/生成属 Phase 2-4，见 `docs/TALK-TRACK-FEATURE.md`，需先确认联网/隐私。
- **V1.2.0：语音触发优先级仲裁 `strong(换到) > soft(看到) > none`**：新增 `triggerRank()`，`voiceHits/voiceAttempts/voiceDiagnostics` 与 switch analytics 都带 `rank`；partial 提前提交仍受 `canCommitPartial` 限制，但后来的 strong final 可覆盖先到的 soft partial（同目标 Deduper 去重、异目标 `switchTo` 递增 generation 取消在飞 soft）。换到是权威入口，优先级高于提前提交。
- **V1.2.0 复盘沉淀**：新增 `references/LESSONS-LOG.md`（第三自问沉淀库）与 `references/RETROSPECTIVE.md`（遵义会议式全量复盘）；SKILL 自迭代新增“每次第三自问新教训必写教训库”。

- **V1.2.0：受控 partial 快提交，专治“partial 已经正确如 `P:switch(18):看到花电`，final 却丢掉触发词/说成别的”**：仅允许 `canCommitPartial(cmd,products)` = switch + mode `exact`/`asr-alias` + score≥.97 + 非数字号命令 + 文本长度≤mainAlias长度+2 且≤7；数字、pinyin/near/fuzzy 一律仍等 final。执行会记 `voiceHits.fast=true`；后续同目标 final 由 Deduper 3.5s 拦截。不要放宽到全部 partial（会重演 81/24 等中间猜测误切）。

- **V1.2.0：抽奖假报错真根因修复！** `processQueue` 的 lottery 分支缺少 return，成功后继续落到商品 `execute`，约300ms后又发一次 lottery、得到 skipped“中控未读到确定发起”并记 warn。现在 lottery 分支保存 `lotteryResult` 并明确 `return lotteryResult;`，不再二次执行/不再污染 analytics。这个问题解释 V1.2.0/30/32 全部“success 后仍有警告”，之前只改文案没治本。
- V1.2.0 另：手动切商品**始终**写操作日志“检测到手动切到X号（从Y号）…已记入手动修正”（即使没有近期失败），诊断 `手动修正` 仍保留；点击讲解后**立即**滚动目标行，确认后再滚一次，缩短屏幕跟随滞后。
- Reviewer 仍要求的真实验证：手动首点/AbortError自动重试/无手势 streamId、5h、真实噪声 ASR、平台快照仍未真机完成；下次改动必须补自动化覆盖 `audioStart`/重试/抽奖 return。

- **V1.2.0：**首次开始监听遇 AbortError 时后台用新 streamId 自动重试一次（不要求用户点第二次）；`pendingCapture` TTL 120s→30s；switch/card 点击后 `valid()` 允许500ms稳定重试，减少瞬时状态误报“中断”；手动修正只关联 `type==='none'` 的失败尝试（不再拿别的成功 switch 误关联）。

- **V1.2.0：弹卡循环间隔从18秒改为20秒**（用户明确指令；`nextCardAt` 全链 + 日志文案同步；不要改回18秒）。
- V1.2.0 重点：自动恢复不再抢 Chrome 焦点（P0）；恢复失败次数总上限；抽奖重复 skipped 不再误报；初始化音轨打开重试 3 次；手动修正诊断带最后语音尝试。
- 最近本地提交与远端以 `git log -1` / GitHub 为准；模型、Skill 路径沿用。
- 模型已放本机 `extension/models/`（4 个文件，约 264 MB），无需重新下载；首次/升级后点「准备语音模型」约 4 秒。
- 未完全解决的真实问题：
  - `花印鎏章/花甸藏珠` 等可能 ASR 丢触发词/只出部分文本；靠 `voiceAttempts / voiceFinals` 日志定位，别硬猜；
  - 软触发“看到”只允许后接完整数字号或完整商品名（≤6字），普通“看到…”不得切换；true“换到”仍为主路径；
  - 5 小时真实长播、真实低音量/快语速、平台 SKU 快照抓取均未最终验证；
  - 抽奖偶发 skipped/窗口状态变化，独立于语音，不要误判为监听断线。

## 8. 输出模板（尽量短）

```
## 结果
Vx.y.z 已交付：<一句话根因/结论>。

## 已修
- <症状> → <根因> → <修复>
- ...

## 验证
- 单元 X / 浏览器 Y；<真实测试/未验证项>

## 最小操作
1. ...
2. ...

## 三个自问
1. 尽力了吗：...
2. 最没信心：...
3. 最大误解：...
```

## 9. 参考资料

- `references/PROJECT-MAP.md` — 文件、状态、任务队列、关键函数
- `references/INCIDENT-LEDGER.md` — 全量 bug 症状/根因/修复/回归点
- `references/VOICE-ASR-PLAYBOOK.md` — 模型/音频/诊断/调优
- `references/ANALYTICS-HOT-ALGORITHM.md` — 数据/窗口/GPM/爆款公式与当前证据
- `references/RELEASE-AND-VALIDATION.md` — 测试、模型文件、GitHub API 发布
- `references/WORKFLOW-AND-EVOLUTION.md` — 用户报错→诊断→修复→自迭代流程、截图/录屏取证、日志对接
- `references/SKILL-BEST-PRACTICES.md` — Codex/Claude/Anthropic 公开 Skill 最佳实践与渐进披露依据
- `references/REVIEW-GATE.md` — 发布前根因证据、回归影响面、独立 Reviewer（可调 subagent）问题清单、回滚规则
- `references/PERIODIC-HEALTHCHECK.md` — 时效/授权/资源巡检清单
- `references/LESSONS-LOG.md` — 每次「第三自问」沉淀的教训与最大误解（先查这里再动手）
- `references/RETROSPECTIVE.md` — v1.0.0→V1.2.0+ 全量复盘、决策、遗留硬骨头
- `../docs/TALK-TRACK-FEATURE.md` — 主播讲解话术生成（Talk-Track）功能设计与落地计划（Phase1 只读已实现）
- `../docs/TALK-TRACK-V2-DESIGN.md` — Talk-Track V2 调研与重设计（塑品四步法/FABE/GitHub 项目、L1-L6 架构）
- `../skills/qianfan-talk-track/SKILL.md` — 专业话术助手 Skill（错字纠正→事实分层→诊断→3条口语话术）
- `references/FUTURE-DOUYIN-ASSISTANT.md` — 抖音直播中台/搭建工具 Skill 的复用骨架与调研项
- `../douyin-baiying-helper/SKILL.md` — 抖音巨量百应（巨量百应用）助手启动前取证清单与新项目约束
- `../docs/DAILY-REPORT-TEMPLATE.md` — 精简日报模板（话术/数据/日志/明日一句）

## 10. Skill 自迭代（每次实际修复后必做）

每次真实修复后，必须：

1. 把新的「症状→根因→修复→回归测试」追加到 `references/INCIDENT-LEDGER.md`；不删除旧教训，被用户否决的（如句尾触发、carry 续接）明确标“禁止”。
2. 更新主 `SKILL.md` 的“当前交接状态”、相关红线或分流；主文件保持短，细节放 references。
3. 新诊断字段要同步写进 `VOICE-ASR-PLAYBOOK.md` / `WORKFLOW-AND-EVOLUTION.md`，让“用户发诊断→agent定位”的链路更短。
4. **每次输出三项自问后，若第 3 点（最大误解/没意识到）是新教训，必须追加到 `references/LESSONS-LOG.md`**；同症状先查账本和教训库，别重复踩坑。
5. 提交并推送 GitHub；检查 `.agents/` 与 `.claude/` 入口相对路径仍有效。
6. 不能只把这次问题修掉不写账本——那等于没让 Skill 变强。用户之后每次发日志/截图/视频，按 `WORKFLOW-AND-EVOLUTION.md` 第一轮顺序读取，别让用户重复解释上下文。
