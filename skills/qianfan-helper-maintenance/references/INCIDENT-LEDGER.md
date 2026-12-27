# 事故/修复账本（第一版到 V1.2.0）

按“症状 → 根因 → 修复/测试 → 不要回退”记录。复盘新问题时先查这里，避免重复走弯路。

## 语音/识别/模型

| 症状 | 根因 | 修复/回归 |
|---|---|---|
| 语音“换到19号”被 ambiguous | 句中“项链”等类目词命中了其他商品 | 数字唯一命中优先于 exact 类目冲突；`parser` 测试 |
| 语音“播点蝴蝶解”错切 22 号日落蝴蝶 | 短片段“蝴蝶”的 exact 分数压过全名 pinyin | 目标前 10 字窗口 + 匹配覆盖度权重（`0.3+0.7*coverage`） |
| 花印鎏章说成花印流张 → 18 号花甸藏珠 | 旧 `TRIGGER_ONLY_ALIASES` 的单字“花”在 exact 名称前命中 | ASR 别名降级到 exact/数字之后；≤2字别名整句匹配 |
| 波点蝴蝶结 126/127 ambiguous | 两个商品同名 | 同 mainAlias 取最大 seq（最新）；显式编号仍可选旧款 |
| 其他近音 ambiguous | 相似商品/留白阈值 | 近音同分取较早 seq；覆盖度/焦点窗口；仍不冒然选 |
| “换到拉丝金环”等近音错 | 小模型 streaming zipformer small-ctc（26MB）错觉 | 换为两段式：streaming + SenseVoice-int8 2025-09-09 整句复识别（V1.2.0） |
| 识别后响应慢 | 旧端点 `rule1MinTrailingSilence:2.4`；匹配本身 2-4ms | 端点收紧；V1.2.0 0.4s 完整句；V1.2.0 不完整句最多 0.8s（避免“来换到母”截断） |
| 某次命令日志完全没有 | 空终稿、无触发词、partial 没被记录 | 增加 `voiceFinals`（空态也记）与 `voiceAttempts`（partial/final 带触发尝试）；诊断顶部 `近期终稿/语音尝试` |
| `no-trigger-candidate` 把未命中刷成20条 | 对普通口语也记录 near candidate | 单独 `voiceNearMisses`、仅高置信；不污染 `voiceMisses` |
| 花印鎏章第一次没触发，第二次好 | SenseVoice 终稿漏了“换到”，只剩商品名 | V1.2.0 流式终稿作 alternate：终稿没触发但流式有触发且匹配≥.9才用；仍严格触发词 |
| 句尾“换到”支持（V1.2.0） | 误加的能力 | 用户明确说不需要、不是业务条件；V1.2.0 已撤销，测试断言不得反向触发 |
| `来换到母` no-match | 0.4s 静音截断，只收到“母” | 自适应端点：不足6字/无号最多等0.8s；回复“贝母四叶”等 |
| 低音量/快语速 | RMS 门槛/预录/端点 | V1.2.0 门槛 0.003→0.0015、预录 0.3→0.6s；真实噪声/低音量 ground truth 仍未确认 |
| audio `dropped:2/outstanding:12` | SenseVoice 终审阻塞 Worker 时音频队列 12 溢出 | V1.2.0 队列上限 120；`dropped` 应监控 |
| 模型下载慢，刷新页面停止 | 264MB 走网络/offscreen；旧缓存误报已下载 | 本机把 4 个模型放 `extension/models/`；模型版本 `sensevoice-2025-09-09-v2`；旧 26MB 缓存不再算就绪；本机 prepare 实测约4秒 |
| 长播与自动恢复 | 看门狗 `audioStart` 在 `runtime.listening=true` 时直接返回却写“已恢复” | V1.2.0 force 模式：停旧 offscreen/递增 generation/重建；失败 4 次提示；更新 `lastAudioTickAt` |

## 页面点击/任务/掉线

| 症状 | 根因 | 修复/回归 |
|---|---|---|
| 弹卡后页面状态中断→突然不监听 | `card uncertain` 落到 `else shutdown` | V1.2.0 起 card uncertain 只停当前 card，不 shutdown |
| 41→40 后还弹41卡 | card 点击前没复查 41 是否仍讲解；手动切换 adopter 与 card 竞争 | V1.2.0 card 点击前、滚动后复查 explaining；products-changed 后立即 `adoptManualExplain`；旧任务不清理新 current |
| 切换讲解后 `点击后页面状态中断` 再次全停 | `switch uncertain` 仍落入 `else shutdown`（V1.2.0 截图） | **V1.2.0** 对 switch 不确定只 log/返回，不 shutdown；监听保持 |
| 手动切换未及时 adopt | 仅 tick 轮询；q.busy/pumping/时序 | products-changed 触发 `adoptManualExplain`；content 重新校验当前商品 |
| 2026-12-20：`准备点击时119/127号已不在原位置` 频繁假失败 | switch 分支 `scrollIntoView`+150ms 后重新 `productRow` 强校验；Ant 行重排/短暂分离/已讲解状态导致 false skip | V1.2.0 移除点击前滚动与 sleep；用已匹配且 connected 的 row，缺失重试最多3次，若旧 row 仍“讲解中”返回 already；card 分支也取消滚动 |
| 2026-12-20：没说“换到”却切到别的商品（如“六号链接”→“6号”、“光显住”→“100号”） | `carry` 续接 + `pendingTarget` 拼接把近期触发词的短句当命令 | V1.2.0 设 `carry=false` 并删除 pendingTarget 拼接/设置；严格触发词 only；不得恢复 |
| 2026-12-20：已触发成功仍显示“语音未命中/ambiguous”的假报错 | 前一次长句/旧任务 miss 日志留存；切换/旧任务与手动已讲解竞争，且 content 返回 skipped 而非 already | 去掉点击前 scroll 的 false skip；旧 row 仍讲解返回 already（info）；V1.2.0 switch uncertain 不 shutdown；诊断保留 `语音尝试` 看 P/F 验证是否真的已成功 |
| 2026-12-20：触发延迟严重 | switch/card 点击前 `scrollIntoView+150ms`，且端点/终审等待 | V1.2.0 移除 scroll+150ms；完整短句0.4s、其他最多0.8s；SenseVoice终审0.4-0.6s；匹配本身毫秒 |
| 2026-12-20：V1.2.0 日志显示 P:switch(81) 等但无实际切换 | partial 的 P: 记录只是诊断，不执行；携带/旧任务也可能造成假报错 | 仍只 final 执行；不要把 `语音尝试` 的 P: 当成功/失败 |
| 2026-12-20：长句“你看到那个氛…”被软触发切成44号南瓜半圈 | V1.2.0 的“看到”软触发允许 fuzzy .825 商品匹配 | V1.2.0 收紧：仅完整数字号/号链接，或商品匹配 `score≥.97` 且≤6字；普通“看到…”不切换；测试覆盖 |
| 2026-12-20：圣诞幸运星/细语流苏说的清楚但没完整获取 | 0.4s 阈值把 6 字商品中途截断（如“换到圣诞幸运”）；端点判定 `looksComplete` 修 | V1.2.0 `looksComplete` 需有号或≥7字；6字短名等 engine endpoint（约0.6s）；<6字/不完整等0.8s；不得简单改回6字0.4s |
| 2026-12-20：手动从110改41（浅翠心屿/圣诞幸运星等）后仍在旧位置/旧卡/页面不跟 | 手动改是语音失败信号，之前未记录；删滚动后成功切换页面不跟随 | V1.2.0 adoptManualExplain 写 `manualOverrides`（from/to/近30s misses/attempts/finals）并日志；点击确认成功后再 `scrollIntoView`（不在点击前，避免 false 不在原位置）；诊断显示 `手动修正` |
| 2026-12-20：细语流苏触发成功但页面还停在110 | 为修“不在原位置”把点击前 scroll 删除且没有事后滚动 | V1.2.0 成功后滚动到确认行；不要重新加点击前滚动后强 productRow 校验 |
| P0 2026-12-20：其他 Chrome 标签都无法鼠标点击，停止/移除扩展亦无效，只能重启 | 自动恢复循环每次 force `audioStart` 都 `chrome.tabs.update(active:true)` 把大屏抢回前台；失败后不断重试 | V1.2.0 自动恢复 force 不再激活标签；只有用户主动开始监听才允许激活一次；自动恢复总尝试上限4次、成功后不重置（手动开始才重置），超限停止并提示；不要恢复 focus-steal |
| 2026-12-20：初始化报错“监听未启动。无法打开大屏音轨…”（前两版没有） | getUserMedia 瞬间失败无重试；offscreen 错误笼统无原因 | V1.2.0 `offscreen.start` getUserMedia 重试3次（250/500ms）并把 `error.name` 写入提示；不要为修恢复破坏初始 user-gesture audioStart |
| 2026-12-20：抽奖已 success，日志仍有“中控未读到确定发起”误导 | 同一时段后续重复/窗口检查 skipped 被当 warn 原样记录 | V1.2.0 processQueue lottery：若120秒内已有 success，把该 skipped 文案改成“同一时段已有抽奖成功记录，本次重复检查已跳过”，skipped 以 info 级别记录；不把抽奖 skipped 当语音失败 |
| 2026-12-20：手动修正显示 `无→105号` 但不知上次说了什么 | 旧 manual override 只显示数量 | V1.2.0 诊断行追加“最后: <voiceAttempt raw>”；告警/手动改商品必须结合近期 misses/attempts/finals 分析 |
| 2026-12-20：日志大量“看到星光轨迹/看到钻香十字” | ASR 把换到听成看到；V1.2.0 软触发 score≥.97 后可用 | `看到`仅完整数字号或完整商品名≥.97（≤6字）；不是裸商品名自动切换 |
| 2026-12-20：用户要求弹卡间隔放宽，避免讲完/切换后过早弹卡造成错位 | 原18秒过短；触发后页面确认延迟 | V1.2.0 全链 `18000→20000`、日志“20秒后开始弹卡循环”；用户明确要求，不要回退 |
| 2026-12-20：初始化第一次“无法打开大屏音轨（AbortError）”，再点一次才好 | `pendingCapture` 120s 可能过期/已被消费；后台直接失败没有用新 streamId 重试 | V1.2.0：TTL→30s；offscreen start 返回 AbortError/无法打开时，background 停旧 offscreen、重新 `tabCapture.getMediaStreamId` 并内部重试一次；仍失败才报错 |
| 2026-12-20：128号弹卡/切换报“页面状态中断”瞬时误报 | valid() 瞬时读 page state 为假；直接判 uncertain | V1.2.0 switch/card 点击后用 `settledValid(500ms)` 连续检查，仍失效才 uncertain；不重试点击，不把瞬时波动当全局停止 |
| 2026-12-20：手动修正把先前成功切到1号关联到无→114号 | 手动修正拿最近30s所有 attempts 包括成功 switch | V1.2.0 只取 type==='none' 的失败尝试；手动改商品=语音失败证据，但不得拿其它成功的 switch 乱关联 |
| 2026-12-20：reviewer发现恢复上限分支未释放音轨；自动重试未校验 current；抽奖日志降级过宽 | 达到4次只改 runtime.listening=false，offscreen 可能仍 active；重试 await 后用户停止/新开可能被旧调用竞争；所有 skipped 都降 info | V1.2.0 修复：上限分支先 stopAudio/清 wantListening；每个 await 后 current() 校验；只有同 ruleId+120s success+“中控未读到确定发起”才改写并 info；其它 skipped warn。真实音频通道需后续真机/浏览器测试补覆盖。 |
| **2026-12-20：抽奖 success 后约300ms 又报“中控未读到确定发起”**（V1.2.0 仍复现，台账只有 success） | **`processQueue` 的 lottery 分支没有 return，完结后落到下方商品 execute**，300ms后再次执行 lottery；页面已关闭抽奖窗口→返回 skipped reason→line 363 记 warn；同时产生重复 analytics | **V1.2.0** 保存 lotteryResult 并在 lottery 分支 `return lotteryResult;`；禁止 fall-through。这是真根因，之前只改文案没治本；修后必须检查抽奖 analytics 只有一条。 |
| 2026-12-20：手动切到130/拉丝金环后“日志没有任何提示或变化” | 只在有近期 misses/attempts 时才写手动日志；无关联时只有 adopt 的“检测到讲解”，看不出手动修正 | V1.2.0 手动切换始终写 `检测到手动切到X号（从Y号）；本次自动语音未命中N条，已记入手动修正。`；诊断 `手动修正` 仍列出。 |
| 2026-12-20：讲解已切换成功，但屏幕仍然慢/加载后才定位 | 成功后滚动只在确认 explaining 后发生，确认循环有时500ms+ | V1.2.0 点击讲解后立刻 `scrollIntoView`（不等确认），确认后再滚一次；仍保留点击前不滚动以免假位置。 |
| 2026-12-20：花甸藏珠 final 不触发，但日志 `P:switch(18):看到花电`（partial 已完整命中） | 只信 final；SenseVoice final 丢失“看到/换到”或换成别的文本；partial `看到花电` 是 score1 的 asr-alias 完整名 | **V1.2.0** 新增受控 early commit `canCommitPartial`：只允许 switch + exact/asr-alias + score≥.97 + 不含数字号 + 文本≤mainAlias+2且≤7；数字/拼音/near 等仍等 final；`voiceHits.fast=true` 记录；Deduper防重。不要放宽到全部 partial。 |
| 2026-12-21：拉丝金环/蝶结礼物仍不触发（真实 ASR 把“拉丝金环”听成“拉斯金环”、“蝶结礼物”听成“叠结/碟结礼物”，pinyin 模式无法提前提交） | 缺 ASR_ALIASES 条目，pinyin mode 被 `canCommitPartial` 拒绝，导致 partial 无法早提交 | V1.2.0 新增 ASR_ALIASES：`拉丝金环:['拉斯金环','拉斯金管','拉丝金管','辣丝金环']`、`蝶结礼物:['叠结礼物','碟结礼物','铁结礼物','蝶节礼物','叠节礼物']`，让常见误听变成 asr-alias 可提前提交；`拉斯金管/铁结礼物` 因 soft 触发 gate 用 matchProductText（不查 ASR_ALIASES）仍不会过，记入待办，不能只靠别名表覆盖所有。 |
| 抽奖与弹卡互相抢 | 抽奖 pending 期间旧 card stop → card uncertain 被 shutdown；q.current 被清 | pendingLottery 时保留 current；card error 不 shutdown；抽奖后 `startCardLoop`；抽奖结果不确定只影响抽奖 |
| 定时抽奖偶发 skipped/未读到确定发起 | 抽屉状态变化/超时；属独立安全跳过 | 不重试、不把抽奖失败当语音掉线；仍需单独调抽奖抽屉时序 |
| 内容脚本旧版本/旧文案 | extension reload 后旧 content 仍响应 ping | attach 比较 `alive.version === manifest.version`；不一致清 `__QF_HELPER__` 重注入 |
| `tabs.sendMessage... No matching signature` | API invocation 同步/异步错误未兜住 | `message()` 用 `try/await/catch` 返回 null |
| `runtime.listening` 是 true 但实际无音频 | 看门狗空转（见上） | force audioStart；成功后 `lastAudioTickAt=now`；日志明确成功/失败 |
| 语音切走后讲解时长 0 | `voice()` 先清 `r.current`，旧 explain-start 未闭合 | 在 `r.current=null` 前 `recordExplainEnd(r.current)`；分析会话带 session |

## 识别/模型事实与坑

- 早期：streaming-zipformer-small-ctc-zh-int8-2025-04-01（26MB），适合做 VAD/端点，但中文原始错字太多；仅加别名无效，必须以强 ASR 为主。
- 现行：streaming small 端点+临时字幕，SenseVoice-int8 2025-09-09（237MB）整句复识别；模型路径 `extension/models/model.int8.onnx`、`tokens.txt`、`stream-model.int8.onnx`、`stream-tokens.txt`；哈希/大小见 `VOICE-ASR-PLAYBOOK.md`。
- SenseVoice 仍有同音错误（贝母四叶→贝母四夜、花甸藏珠→花店藏珠），由商品词典/近音匹配补；不能保证所有低音量/噪声。
- 绝对不要退回只做别名补丁、取消触发词、或把 partial 直接执行。

## 测试/发布坑

- 浏览器测试会因模型版本校验提前重置状态 etc.；V1.2.0 改模型版本时曾因把 `modelReady` 加到 session restore 条件导致 browser test 失败，已恢复为只影响 model state/listening，不阻止 session restore。
- V1.2.0 曾把诊断 payload 的错误候选塞入 `voiceMisses`，导致未命中=20 的假象；已拆 `voiceNearMisses`。
- 本地 git 历史与 GitHub remote 常分叉（remote 由 API 生成不同 commit hash）：推新版本必须用当前 remote head 作 parent，不能复用旧 parent（会 422 not fast-forward）。
- 本地 `extension/models/model.int8.onnx`/`tokens.txt` 是旧 tracked 文件被本地覆盖后 `skip-worktree`；不要 `git add -A` 提交 237MB 模型；模型目录在 `.gitignore`。

## 2026-12-21 视频/日志复盘（V1.2.0）

- **首次开始监听报“请手动点到大屏标签页…点扩展图标授权”**（录屏 1:04 出现；1:33 再点才成功）：V1.2.0/V1.2.0 的 `captureScreen` 8×160ms 重试在主流程里先消耗 1.28s，再激活标签，用户手势/捕获授权已过期；而且 `if(!streamId) return` 阻止了后台 audioStart 的 `takeCapture`/getMediaStreamId 兜底。V1.2.0：模型准备后先做一次受控切屏（`activateScreenTabOnce`）再取流，重试4×120ms；侧栏取不到也继续 `watch-live` 让后台兜底；不再提前报这个错。
- **71/72 同名简称 摩卡珠涟**：partial `来换到摩卡`→72(其实按 partial 早期输出曾快速切换)，final `换到摩卡珠链`→72；共享 mainAlias 时 partial 可能早切错/双切。V1.2.0 `canCommitPartial` 检测到 mainAlias 共享 → 不早提交，等 final（同名默认 newest=72）。
- **`换到七十` partial 早切 70**：`spokenNumbers` 把无“号”的裸数字前缀当 70，早提交后最终 72 又切。V1.2.0 `canCommitPartial` 拒绝裸数字结尾（`/[0-9零...]+$/`）和显式“号”数字（仍等 final）。
- **`弯到约回水地` 误切20号月光水滴（应4号鸢尾水滴）**：低置信 near 0.75 击败第二名 4号0.6305，因差值<.05规则没触发。V1.2.0 低置信(<.9)需领先≥.15，否则 ambiguous，等 final `换到原尾水底`(pinyin .97)→4。高置信 tie 仍沿用旧逻辑。
- **72号没有触发（`万道摩卡珠链哦不对换道` no-trigger）**：语句尾部触发词后无目标；这是 ASR 文本丢掉/错序导致。V1.2.0 无法根治 ASR，但 `canCommitPartial` 同名禁止早提交减少中间错切。
- **“当前列表无此商品却像跳转/日志不明”**：`matchProductText` nearest 门槛 .52 太低且可乱选；V1.2.0 提到 .68、margin .08；`commandHint no-match` 明确写“当前商品列表里没有这个商品（无此商品），未切换”。
- **数据看板：无平台指标却显示爆款**：classifyHotProducts 只按讲解/弹卡/切换打分并按相对20%贴“爆款”——数据误导。V1.2.0 只有有数值 platform 指标才参与 labels；无数据 `level=''` + `缺少平台成交数据，暂不判定`；看板显示“数据不足”；CSV“热度分”改“活跃分”；并提示平台SKU需大屏停「商品」Tab。
- **数据探测失败**：可能大屏不在商品 Tab/内容脚本失效；看板已提示平台 SKU 需「商品」Tab。仍待真机确认。

### V1.2.0 补：显式N号早提交提速
- `换到七十二号链接这个` 这类 **带真实换到+显式N号+exact score1** 的 partial 允许早提交，少等约0.5s SenseVoice 终审；`换到七十`（无号）、`看到七十二号链接`（软触发）仍不早提交。其余 pinyin/near/模糊不变。为满足“响应更快”。

### V1.2.0 修复：首次点击「开始监听」报“请先连接并确认本场直播。”
- 截图显示 直播连接● “请到数据大屏确认本场”，点开始监听弹红字“请先连接并确认本场直播。”——这是 V1.2.0 的回归：我在 sidepanel listen handler 加了 `if(screenTab==null) notify(...); return;`，但首次点击时 screenTab 还未被 verify 发现；正常流程应由 `watch-live→verify(sessionConsent)` 自动确认并找大屏。
- V1.2.0 删除提前 return：只有 screenTab 已知时才切屏/取流，否则直接调用 watch-live 让 verify 完成确认。新增 safety 测试防止该 return 再出现。

## V1.2.0（2026-12-21 晚）

- **首次点开始监听仍要两次**：V1.2.0 的首次点击在 screenTab=null 时跳过切屏/取流，watch-live→verify 虽确认本场，但 audioStart 在非活动大屏上取流失败；第二次 snapshot.screenTab 回填后才成功。V1.2.0 新增 `resolveScreenTabId(hint)`（查已打开 tab 的 URL）先找到大屏，再受控切屏→capture→watch-live。首次即可。
- **数据面板平台列长期为空/用户不想停商品Tab**：新增 `probeWithSkuTab()`：content data-probe 发现在无 bySku 时，在同一大屏页面内点击它自己的「商品」Tab（不是切 Chrome 标签），等待表格出现，读取后恢复原 Tab。仍只读、失败回退。
- **抽奖又失败**：V1.2.0 台账 at=13:00:00, endedAt=13:00:55.458（55秒）后返回 skipped“抽奖窗口状态变化或已超过时限，本次未提交”。content 的 deadline 是 entry.at+30000，所以被超时拒绝。V1.2.0 把 deadline（含 lotteryNewTab 的）30s→90s，并新增 dispatchedAt/elapsedMs 记录各阶段（下次能定位哪一步慢）。尚不能从日志判断哪一步占用了 55s；需要在放大后的超时里看是否成功/日志。
- **日志看不出问题/要手动截取**：近期终稿显示从20→50、语音尝试15→25，新增“手动修正详情(最近2)”包含 attempts 原文和当时 finals；以后直接复制诊断即可。

## V1.2.0（2026-12-21 晚）

- **后半句丢失/图2森林碎光锁**：V1.2.0 日志 `F:none:其实我们是有上新的来换到` 后，后续终稿是“光我给你们上行了一条这种四细的…”——目标词被 endpointer 在“来换到”处截断。修复：asr-worker 对 dangling trigger 等 2.4s 再 final；if partial ends with 换到/换道/看到… don't endpoint at 0.4s.
- **带尾巴的完整口令 no-match**：`啊好来换到珍珠群吧这个你们去加一个你们喜欢这种金色` 在 V1.2.0 是 no-match，但单独 `换到珍珠群吧` → 59号 near .9125。修复：parseCommand 在 fuzzy none 时，用触发词后的 8/6/4 字前缀重试，score≥.88 才接受；实测该句→59号。
- **新增自动评论**：两条固定文本，2/3 分钟 via chrome.alarms qf-comment1/2，侧栏开关，content 找输入框和发送按钮；输入框已有内容跳过；抽奖进行中跳过；停用/shutdown 清掉。
- 抽奖 V1.2.0 的 dispatchedAt/elapsedMs 字段在 V1.2.0 的旧台账记录中不存在（旧记录生成于字段上线前）。下次抽奖才会带；此前 55s 仍只能判定为超过30s deadline。

## V1.2.0（2026-12-21 深夜）

- 自动评论默认开启：verify 成功 → autoEnableComments()（必要时 start）→ autoComments=true + alarms。与抽奖一致本场默认。
- 自动评论输入框残留：日志 14:25:16 warn“评论输入框里已有内容未覆盖”，紧接 14:25:17 成功 3 分钟评论；原因是页面发送后不清空我们填过的文字。修：若当前值以两条固定自动文案开头，视为陈旧可覆盖，发送后若仍等于本次 text 则写空；用户真实草稿仍然不覆盖。
- 两个 alarm 在每 6 分钟同时触发会抢输入框：加 `commentQueue` 串行；`sendScheduledComment` 遇 pageLock/q.busy/q.activeKind/pendingSwitch/pendingLottery 跳过，避免与商品/抽奖动抢操作。
- 语音：红釉波点（mainAlias 红釉波点半）和卡金流光→咖金琉光 匹配由测试覆盖；最新诊断监听=否/中控=无 → 不会有新语音日志，先重新确认本场/开始监听。
- Talk-Track 第二轮升级：深度书面细节句、四步压缩法、正例与禁忌，避免“形容词堆砌、套话肤浅”。

## V1.2.0（2026-12-21 深夜）

- 重复唤起两次的竞态：日志 `换到森林` fast：true 22ms 命中27；约3秒后 final `换到森林碎管我给大家稍微讲一下` 也命中27。不是ASR重复，也不是前面超时；是在途 switch 期间 q.current=null、q.pendingSwitch 已取走，最后命中未被去重，再次 switchTo→generation++取消在途任务并重启。修：TaskQueue.activeTask；语音判断 activeKind=switch 且 activeTask.product id/seq 相同即“已在处理中，未重复切换”。新增单元测试。
- 自动评论默认开启、过期文案残留修复、串行队列与忙碌跳过见 V1.2.0。

## V1.2.0（2026-12-21 深夜）

- 用户指出两块控制拥挤：为 #comments-row 增加 margin-top/padding-top 10px 与细分隔线；400x900 截图复核通过。
- “要一次稳稳命中”：V1.2.0 在 background 语音路径检查 activeTask；本次进一步让 TaskQueue.switchTo 对同一商品 active/pending 幂等（不 generation++）；导出 isActiveProductSwitch，单测验证重复 switchTo 不取消在途任务。partial+final 不再二次取消。
- Talk-Track 第三轮：默认一句主推（不编号），行业方法采集（抖音珠宝好内容手册、服装优质四步、饰品卖状态）→ 单句浓缩；27号一句演练。

## V1.2.0（2026-12-25，四小时真机直播反馈）

- 抽奖四次台账：19:00 elapsed 169.9s / 20:00 200.6s / 21:00 missed-waiting-lock / 22:00 160.5s，全部超时；高度符合 Chrome hidden-tab intensive throttling 将 content 的 sleep 拉长到分钟级。修：content sleep 改用 Dedicated Worker `timer-worker.js`，manifest web_accessible_resources；等待锁门槛 5s→30s。
- 双大屏：优先当前激活的 screen tab（sidepanel resolveScreenTabId & background pickTab），verify 实际绑定激活 tab；新增浏览器回归测试。
- 解耦：auto comments 不再需要 enabled/start；q busy 时 retry 20×1.5s；content actionChain 串行 execute/lottery-direct/send-comment，语音等待不取消。
- 抽奖必填项：lotteryRequiredProblems 输出字段名，lotterySnapshot/ reason 与 prepare快速返回；日志“抽奖抽屉必填项未填：…”。
- 自动归档：shutdown archiveSession → state.archives 最近30场 summary/products/transcripts，analytics 页历史场次 + 下载 JSON。

## V1.2.0（2026-12-25 晚）

- 用户反馈蕾丝金环(45)/钻镶十字(72)没识别。存储原话：`语音未命中：换到蕾丝精粉给你们去搭一下啊 → no-match`；matchProductText(蕾丝精粉)本身 near .825，但前缀重试阈值 .88 拒绝。修：阈值 .80 + 加 ASR别名 蕾丝精粉/金粉等 + 钻镶十字变体（钻石十字/钻向十字/装钻十字…），测试覆盖。
- 用户反馈归档太占本地内存：V1.2.0 归档30场×200transcripts；改 12场×30transcripts，init 自动裁旧，另加 autoInsights 自动复盘（覆盖/时长/弹卡/节奏），analytics 新增自动复盘区。
- 数据探测仍未取到 SKU：CSV56商品平台列全空。修：probePlatform 改为 control + 所有同房间 screen tabs；probeWithSkuTab 的已有bySku必须含具体平台指标；tab查找加覆盖 class/top<320 文本兜底；parseScreenProductTable 扫 docs() 含iframe；data-probe 返回 debug，runtime.platformProbe 进诊断。未真实页面复验，待下一轮诊断。

## V1.2.0（2026-12-25 晚）

- 用户确认前一晚抽奖失败根因是抽屉为空（奖品名称/个数为空导致未自动触发并报错）。新增 autoFillLotteryDefaults：仅当奖品名称+奖品个数都空时，按截图填 输入口令/虚拟奖品/抽奖口令“又拍了一单 好好看~”/奖品名称“随单发 随机饰品一个”/个数1/10分钟/过滤，再走原有安全准备点击确定发起。手动有值的不覆盖；主 lottery + lottery-direct 都支持；成功消息带“已自动补齐模板并…”，ledger.autofilled。新增浏览器测试：空抽屉自动填→成功点击1次、字段值完全正确；旧队列测试仍通过。

## V1.2.0（2026-12-25 晚）

- 用户要求归档不要占本地，全部 GitHub：删除 state.archives / archiveSession / 历史 UI / trim；init delete state.archives，save不再写 archives。保留当前场 autoInsights；未集成 GitHub 上传（不内置token）。
- 合并数据入口：侧栏去掉“数据探测/数据分析”两按钮（数据探测是开发工具、数据分析只是复制CSV）；只留「打开数据看板」+「复制诊断」。看板刷新先 data-probe 再 analytics。
- V1.2.0 诊断平台 debug tabs=3但 tables=0/tabCandidates=0 → frame 内容；V1.2.0 增 content __QF_PROBE__ + background probeTabDeep：chrome.scripting.executeScript target:{tabId,allFrames:true} merge all frames + debug frames/hasExposure/url；失败回退 message。首次写错 allFrames 顶层，浏览器测试抓到 Unexpected property，已改 target.tabId+allFrames。浏览器测试用 fixture 表验证 data-probe 读出 19号 20/7/12。
- 语音最新 miss `来换到蕾丝精华 → ambiguous(45/60/30)`；加 ASR别名 蕾丝精华/雷丝精华/雷斯精华/蕾丝晶华/蕾丝静华/蕾丝金花/蕾丝金华，测试选45。

## V1.2.0（2026-12-25 晚）

- 用户要求话术简报覆盖所有监听到商品。背景 voiceFinals 现在在 segment 记录时带当时 r.current/q.current 的 productId/seq（运行内存保留300条，不落地）。talk-track 从本场 explain/card/switch/manual-override + since 内 voiceHits/manualOverrides/voiceFinals 汇总商品；按最近活动排；每品按 productId 归属 transcript（无则回退 explain 时间窗）；新增 core.buildMultiTalkTrackBrief 一份多商品 prompt（统一指令+每品一节+最多4条原话+每品一句），sidepanel 复制优先用 allPrompt，通知显示N个商品，title 更新。
- 重新验证：V1.2.0 data-probe fixture测试+allFrames修正通过；全部 135 unit / 45 browser 通过。移除未用 archive CSS。

## V1.2.0（2026-12-25 晚）

- 最新台账 20:00 skipped elapsed 86893ms (<90s deadline) → 不是 deadline 而是 arm TTL：background lottery ttl 60000，content clamp Math.min(60000)。修正为 120000（两边），让 90s deadline 真正可用。21:00 success 4.636s，19:00 uncertain 17.5s 属 V1.2.0 自动模板上线前的 record。
- 新 ambiguous：换道十零碎光 27/116/61 → 给森林碎光锁加 ASR变体（十零碎光/十零碎光锁/石零碎光/石零碎光锁/森林碎管/森林碎瓜/森林碎花），测试命中27 asr-alias。
- 回归 136 unit /45 browser pass。

## V1.2.0（2026-12-25 深夜）

- 用户反馈「商品简称」极少用。保留全部能力（#more、搜索、过滤、测试、手动修改）但降低UI比重：从主流程中部移到「最近操作」之后；摘要文案由「商品简称/自动提取，可手动修改」缩成「商品简称设置」；#more 去卡片背景/边框，只留细分隔线、较小字号/淡色；展开后功能不变。400x900 截图已复核，136 unit/45 browser pass。

## V1.2.0（2026-12-25 深夜，负责人业务口径）

- 负责人/老板 gave: 爆款看点击率与支付转化率（直播代替货架加购率）；每款要累计100点击才准；每小时总结一次。classifyHotProducts 重写为：单商品点击≥100才判定，clickRate=click/exposure≥8%、payRate=payPeople/click≥8% → hot；仅一项≥8% → potential；都<8% → watch；缺指标或click<100 → insufficient；levelText/Reason/rates存到row。不再用活跃度的相对排名。看板加点击率/支付转化率两列；CSV判定用levelText。
- autoInsights 重写按新口径计数；无行为量不再出0.0次/分钟；加滚动 last 1h session-only复盘 (analytics hour + 看板 panel), 符合每小时看。
- 开放项：角色“小菜”的问题1需求未获回复，先不写死；8%/100/公式待最终业务确认。

## V1.2.0（2026-12-25 深夜）

- 老板同意“不降8%标准，同一商品跨场累计到100点击再判定”。新增 mergePlatformCumulative：按当前场记录各SKU已见最大值，只把增量加进 lifetime platformTotals，换场只重置 session baseline、不清 lifetime，下降不回退。storePlatformProbe 累加；platform-sku事件就地更新每场每品一条，避免5000事件上限被打爆。analytics action/CSV applyPlatformTotals 后再 classify；看板列改累计点击/曝光/支付/点击率/支付转化率；hour仍用当前场最近1h事件+跨场累计平台指标。137 unit/45 browser pass。

## V1.2.0（2026-12-27 晚）

- 真实 19:00 抽奖：autofilled:false, 12s uncertain。根因=真实抽屉 label 是普通 span/无 for，lotteryInput 找不到奖品名称/个数 → autoFill changed:false；snapshot 也没有 required attr 所以 ready。修复 lotteryInput（DOM 顺序/placeholder）、lotteryOption（span）、选择条件/奖品后重取 panel、lotteryRequiredProblems 给三个字段查空兜底；空 drawer 必先补齐，否则不点。
- 平台 data-probe V1.2.0 仍 0：frames:1 但只有 top 结果，因为 attach 只注 top；probeTabDeep 先 allFrames 注入 content.js。新增同源 iframe SKU 表格测试 pass。
- 产品 arm TTL 8s→120s；paused 时手动切品也 adopt current；不改播放循环。
- 看板导出CSV改「一键复制分析」。
- 新建 skills/douyin-baiying-helper/SKILL.md（抖音巨量百应预研）。
- 全测 137 unit / 47 browser pass。

## V1.2.0（2026-12-27 晚，发布前巡检）

- 20:00 台账 elapsed 217416ms、dispatchedAt 比 at 晚17s、skipped、autofilled:false：不是 deadline 调小，而是隐藏 tab 的短 sleep 被拖长并累积；return 分支没带 autofilled 造成误读。sleep 改 Worker+background timer relay+setTimeout 三路竞速；background 加 timer(只等ms回包)；所有 lottery 返回带 autofilled；arm TTL 统一 120s。
- 20:08 data-probe：frame80 hasExposure true/tables2/tabCandidates2（iframe 注入已生效），但 bySku0。放宽表头、允许无商品ID按序号回填、storePlatformProbe 按seq找id；已选商品Tab再等1.2s；debug 增 visibleTables/tableHeads。待真机。
- README 重写至 V1.2.0（旧安装/模型/数据说法过期）；加 scripts/deploy-from-github.ps1；docs/QA-REPORT-2026-12-27.md 为唯一阶段体检汇总；删 ignored 缓存约10.9MB；移除 GitHub 上的旧 26MB 模型（GitHub 超限且陈旧；本地文件保留，按需下载）。
- 137 unit/47 browser pass；无 TODO/debugger 残留。

## V1.2.0（2026-12-27 晚）

- 71号/贝母四叶语音纯解析全过；真机最可能被 V1.2.0 的抽奖217s锁挡掉且旧代码return丢弃。改：抽奖中有效换品进pendingSwitch排队，抽奖结束自动换；不抢抽奖。加parse回归。
- 看板一键复制改紧凑数据快报（总览/判定/1小时/行为/每品缩写行）；hour补stats。talk-track skill多商品只出表格；buildMulti prompt同步；单商品短卡格式。
- 日报模板 & Obsidian: F:\Obsidian-Yuki\千帆助手\日报模板.md、日报\2026-12-27.md（阶段版，截至20:09，含6条话术/数据/日志/明日一句）。
- 新增unit回归 → 138 unit /47 browser 待测试。

## V1.2.0（2026-12-27 晚）

- 21:25 diag (V1.2.0): ambiguous 神灵碎光先→27/116/1、胡人小花→59/21/91 → 补ASR别名+回归（139 unit）。
- 21:00 lottery uncertain 20.393s，autofilled false 不可信；补最终 uncertain return autofilled；loop 6s、等待开奖/抽奖进行中判定、校验/失败提示、uncertain带最后告警。
- frame80 tableHeads [12列头,[]], bySku0 → 表头表/表体表拆开；parse 用 header table heads + rows table rows；回归改 split-table 通过。
- 诊断版本V1.2.0 与数据快报新格式/最近1小时0冲突 → 完整重载扩展。
- 建 docs/KNOWLEDGE-BASE.md, docs/DATA-RULES.md, docs/DAILY-REPORT-2026-12-27.md；旧设计文件标历史；Obsidian索引/口径/话术/巡检/抖音。日报更新到21:25。

### V1.2.0 主动读本地扩展存储 + 新miss
- scripts/live_data.py（vendor ccl_leveldb+ccl_simplesnappy，MIT许可）从 Chrome Local Extension Settings 复制后读最新 config；已读到 21:45 seq710，analytics566/logs215/ledger2/platformTotals0。后续日报不等用户发。
- 读到21:36新miss：换到日木边尾给你们装到这两→no-match；归为139贝母四叶；ASR别名加 日木边尾/整句/日木四叶/贝木四叶/贝姆四叶 并过parse。
- 最新全天：32品/48讲/1时30分/165弹卡/31语音/抽奖skip1+uncertain1；platformTotals0全部数据不足。最新session 26品/35讲/129卡/24语音。
- 20:35:55 manual 71、20:57:53 manual139 前无语音尝试；21:27:00 非手动 switch71 成功点击讲解。日报已更新21:45全量快照。

### 2026-12-27 22:19 V1.2.0 真机（平台入账）
- 平台 bySku30 成功；4/31可判，4潜在（11、1、9、8），爆款0、数据不足27；点击率15–29.5%但支付转化0–0.6%。
- bySku一度60=顶层30+iframe30：probeTabDeep按id/seq去重；browser测试叠顶层+iframe同表断言仅1条。
- 新ambig：新与虎眼条→15（手动15/后文金与虎眼）；加15和18(杏蕊花语) ASR别名；139日木边尾、60拉斯精华在V1.2.0。
- data快报总览改current.totals，之前混全历史summary与current行；142 unit/47 browser pass。版本仍V1.2.0，不升号。
