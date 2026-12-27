# 语音/ASR playbook

## 当前架构（V1.2.0）

- 音频入口：`offscreen.js` 用 `tabCapture.getMediaStreamId` + `getUserMedia` 捕获大屏标签音频；`AudioWorkletNode('qf-capture')` 重采样 48k→16k，每 0.1s 送 1600 samples 到 `asr-worker.js`；PCM 队列 `outstanding` 上限 120（超过才 drop，避免终审时丢音频）。
- Worker：`asr-worker.js` 经典 Worker，`importScripts('vendor/sherpa-onnx-wasm-nodejs.js','vendor/sherpa-onnx-asr.js','vendor/bzip2.js')`。
- 两段式：
  1. `engine=createOnlineRecognizer(...)`：`zipformer2Ctc` 流式小模型，`stream-model.int8.onnx` + `stream-tokens.txt`；端点/临时字幕；`maxActivePaths:4, enableEndpoint:1, rule1MinTrailingSilence:0.6, rule2MinTrailingSilence:0.3, rule3MinUtteranceLength:4`。
  2. `offlineEngine=new OfflineRecognizer(...)`：SenseVoice-int8（`model.int8.onnx` + `tokens.txt`，language:'zh', useInverseTextNormalization:1）整句复识别；在 endpoint 时将缓存 PCM 送入，约 0.4–0.6s（实测 `refineMs` 377–563）。
- 暂态/终态：partial 默认只用于显示/诊断不执行；V1.2.0 起仅有 `canCommitPartial` 的受控早提交可执行：switch + exact/asr-alias + score≥.97 + 不含数字号 + 文本≤mainAlias+2且≤7；数字/拼音/近音/fuzzy 一律等 final。早提交记录 `voiceHits.fast=true`。
- 流式终稿和 SenseVoice 终稿双路：`post('text',{text(high),streamText,...})`；background `voice(text,at,partial,alternate)`；若 SenseVoice 终稿 `cmd.type==='none'` 且 alternate 产生 `switch` 且 score≥0.9 则用 alternate（仍需触发词/数字规则）。
- V1.2.0 起严格禁止 carry / pendingTarget 续接；V1.2.0 软触发“看到/看道…”仅允许完整数字+号/号链接，或 score≥.97 完整商品名（≤6字）；普通长句中的“看到那个氛”不得触发 44号。
- 手动改讲解：`adoptManualExplain` 写 `manualOverrides`（from/to、近30秒 misses/attempts/finals）并在诊断输出 `手动修正`；这是语音失败的一等证据，不改别名词表、但必须排查并写账本。
- 缓存/端点：`utterance` 从 voice 开始保存 PCM；`preRoll` 6 块（0.6s）；`loud = RMS > 0.0015`；`looksComplete = 有[数字...]+号 || 文本长度>=7`；`nearlyComplete = 文本长度>=6`；final 条件：numberEnded || (quiet>=6400 && looksComplete) || (endpoint && (looksComplete||nearlyComplete)) || quiet>=12800 || frames>=112000。静音单位 16k samples。V1.2.0 起6字短名等 engine endpoint（约0.6s），不要回退≥6字全部0.4s，否则“圣诞幸运星/细语流苏”会被截。
- 模型下载/本地：`extension/models/` 已有四文件（本地）；worker/offscreen `MODEL_FILES` 校验大小+SHA256；`MODEL_VERSION='sensevoice-2025-09-09-v2'`；旧 26MB 模型不再算 ready。准备模型优先 `bundledModel()`（扩展 `models/`），离线无网也 4s。

### 模型文件与哈希（2025-09-09 SenseVoice）

| 文件 | 大小 | SHA256 |
|---|---:|---|
| `model.int8.onnx` | 237115547 | `12ca1a2ae7ecf3e0019ef2822307ee0b5cadc9196569e379b4c4026f8205276d` |
| `tokens.txt` | 315894 | `f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc` |
| `stream-model.int8.onnx` | 26342340 | `68c9c943840f7d9cf3e8a4970ba50f404feb5277f611fa82b7e72267786fa84a` |
| `stream-tokens.txt` | 13366 | `6fed8c6c248516f38e7faa19404b57413e8ce259f1cbc1fa4aebc86eac32fdfd` |

- 镜像：`https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/resolve/main/`
- 本地 `release-artifacts/sv-int8/` 有模型、tokens、TTS 测试 wav；`release-artifacts/two-pass/` 有流式小模型/词表。
- 不要把 `.onnx` 提交 Git（`.gitignore` + skip-worktree）；如需分享，用 release artifact/本地目录。

## 诊断字段怎么读（优先顺序）

1. `诊断重点: 最终文本=... 终审=SenseVoice/流式 终审耗时=...ms 丢弃音频=... dropped... 未命中记录=N`
2. `最近未命中`：**真实触发失败**（有触发词但 no-match/ambiguous/missing-number 等）。
3. `疑似无触发词`：`voiceNearMisses`，高置信商品名但没触发词；不是真实命令未命中。
4. `近期终稿`：`voiceFinals` 最近 20 条终稿（含 `speech`/`empty`/`no-trigger`）；空态显示 `<空>`。
5. `语音尝试`：`voiceAttempts` 最近 40 条带触发词/命中/未命中的 partial(P) 与 final(F)；看第一次尝试是否只到 partial。
6. `语音诊断`：最近 20 条 raw/normalized/trigger/timing/latency/rms/outstanding。
7. `操作日志`：成功点击/弹卡/未命中；`最近识别/最近命令/最近商品点击`。
8. `音频`：`dropped`、`outstanding`、`rms`、`lastSoundAt`、`context`。`outstanding` 0-1 正常；持续高需看队列/推理。

## 常见症状 → 定位

| 现象 | 先看 | 判断/处理 |
|---|---|---|
| 完全没反应，日志无未命中 | `近期终稿` 是否有 `<空>`；`语音尝试` 是否只有 P 没有 F | 空/无触发：收音或端点；调 RMS/预录/端点；不要把裸商品名当指令 |
| 只听到部分商品名（如“来换到母”） | `最近未命中` + `近期终稿` | 端点截断；检查 `looksComplete`/quiet 阈值；当前不完整段等 0.8s |
| 说了两次第二次成功 | `语音尝试`第一次的 P/F | SenseVoice 丢触发词时 alternate 机制；若仍无 F 是收音 |
| 识别到但匹配错商品 | `语音已命中` raw + mode/score；`related` 商品 | 检查 exact/alias 优先级、同音/序列、重复名 policy；加回归测试 |
| 开始/停止慢 | `诊断重点` refineMs、音频 tick 间隔；日志 latencyMs | 匹配 latency 2-4ms 正常；慢在静音等待/复识别；不要乱改匹配 |
| 声音掉线/监听 UI 仍“是” | 操作日志 `音频心跳超过12秒...`、`大屏音频已自动恢复`/失败 | 看门狗 force 重启；若反复，查 offscreen/worker 存活、tabCapture 占用；5h 尚未验证 |
| dropped/outstanding 升高 | 音频 JSON + `voiceFinals` | 模型终审阻塞；队列 120；不要降低到 12；查是否异常长音频/worker死亡 |
| 模型准备 73% 卡住/刷新停止 | `模型 state`/准备日志 | 本地 `extension/models` 优先；文件校验；模型版本；旧缓存作废；无需下载时 4s 就绪 |

## 已验证证据

- Node + Chrome Worker：SenseVoice 加载/推理；真实 `asr-worker.js` e2e：流式“换到拉斯金环”→终审“换到拉丝金环”，refineMs 约 543–563ms；`ready.refine:true`, 内存约 334MB。
- TTS 关键词测试：波点蝴蝶结/拉丝金环/蕾丝金环/金枝麦穗/银杏裙摆/贝母四叶/花甸藏珠/花印鎏章/十号链接；部分近音经匹配补中。
- 本机扩展 `chrome.runtime` `model` 消息：bundled prepare 4s，`已下载` bytes 263787147。
- **未验证**：真实噪声 ground truth、5 小时 soak、真实低音量/快语速；不要写成已确认。

## 调参/改动时必须回归

- `parseCommand` 核心单测；尤其：数字优先、短片段不压全名、同名取最新、句尾换到不得触发、花印不被单字别名劫持。
- `asr-worker` 改动后至少 `node --check` + 真实 Worker e2e（可用 workspace 的 `sv-e2e-server.cjs` 思路；不要提交临时脚本/模型）。
- 不要重新加入“句尾触发”“裸商品名直接执行”“partial直接执行”。
- 做模型/阈值调整时同步更新 `docs/ASR-MODEL-SELECTION.md` 或升级文档。
