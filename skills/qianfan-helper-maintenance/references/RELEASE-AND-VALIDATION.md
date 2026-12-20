# 发布与验证手册

## 本机测试

```powershell
cd F:\xhs-live-helper-project\public-source
$node='C:\Users\12453\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
& $node --check extension/background.js
& $node --check extension/content.js
& $node --check extension/asr-worker.js
& $node --test tests/*.test.mjs

$env:M0_PLAYWRIGHT='C:\Users\12453\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules\playwright-core'
& $node tests/browser.mjs
```

- 浏览器集成用 Playwright + 本机 Chrome，加载 `extension/` 和合成页面；测试失败先看 `FAIL` 名称，它常是状态恢复/时序/模型版本导致的级联。
- 扩展加载用 CDP `Extensions.loadUnpacked`（见 `tests/browser.mjs` 顶部）。模型准备用 Playwright 打开的 sidepanel 发 `chrome.runtime.sendMessage({to:'background',type:'model',data:{}})`，轮询 state 到 `runtime.model.state==='已下载'`。
- 合成 ASR 验证可参考（workspace 临时文件，不提交）：`sv-e2e-server.cjs` 用本地 HTTP worker 加载真实 `asr-worker.js` + vendor WASM + `extension/models`，发送 TTS PCM，验证 stream→SenseVoice 文本与 `refineMs`。
- 真实日志/CSV/截图在 `C:\Users\12453\Downloads\`，可读取但不能当成仓库文件提交。用户日志版本可能落后仓库 1-2 个版本。

## 版本与提交

- 每次行为改动同时改 `extension/manifest.json` 和 `package.json` 的 version。
- `git log -5 --oneline` 看当前本地；remote 可能因 API 提交而与本地 hash 不同（tree 可相同）。
- `git push` 在这台机器经常连接失败；使用 GitHub API（需 token；不要写进日志）：
  1. 取 `https://api.github.com/repos/ZhaoZhe-Saber/xhs-live-helper-project/git/ref/heads/main` 的当前 parent SHA（**不能用旧 parent，会 422 Update is not a fast forward**）；
  2. 对改动文件创建 `git/blobs`（base64）、建 tree（`base_tree=parent commit tree`）、建 commit（`parents:[remoteHead]`）、PATCH ref；或使用 skill `scripts/publish-via-api.cjs`。
  3. 用 API 校验新 commit 下 `extension/manifest.json` 的 version，而不是相信 `contents/main` 的缓存字段（GitHub 可能缓存旧内容）。
- token 取得方式（本机已登录）：PowerShell 用临时 credential 文件喂 `git credential fill`，输出含 `password=`；**不要打印或提交**。API 脚本可从环境变量 `GITHUB_TOKEN` 或临时文件读。
- 本地 commit 与 remote 不同步是常态；后续 API 推送以 remote ref 为 parent，不能直接 `git push` 覆盖。

## 本地模型文件 / Git 忽略

- `extension/models/` 本地有四个文件（约264 MB）：`model.int8.onnx`(237MB)、`tokens.txt`、`stream-model.int8.onnx`(26MB)、`stream-tokens.txt`。
- 原始旧 `extension/models/model.int8.onnx`/`tokens.txt` 曾是 tracked（26MB）；本地已覆盖为新模型并 `git update-index --skip-worktree`，`.gitignore` 也 ignore `extension/models/`。**不要 `git add -A`/强行 add 模型**。如需更新 `extension/models/README.txt` 这类小文件，用 `git add -f` 单独加小文件。
- 模型准备：`background` 存 `modelPrepared:true,modelVersion:'sensevoice-2025-09-09-v2'`；没有该版本时旧缓存不算 ready；点「准备语音模型」会走 `bundledModel()` 读扩展 `models/`，约4秒（本机 Playwright 实测）。
- 如果要分发给别台电脑：需单独打一个模型包/或走下载镜像；不要把 264MB commit 进 github 仓库。

## 测试/改动检查清单

- 语音/匹配：`tests/core.test.mjs` 的触发词/数字/近音/同名/句尾不触发测试全过。
- 弹卡/切换：重复卡循环不双点；手动切换后旧卡不弹；uncertain 不 shutdown；抽奖优先并保持 current。
- 音频：看门狗 force 恢复；offscreen `outstanding`/`dropped` 不升高；模型版本校验；`watch`/`unwatch`/版本握手。
- 分析：`recordAnalytics` session、`recordExplainEnd` 在 voice 切换前；平台探测失败不影响监听。
- 诊断：`诊断重点`、真实未命中不被 `voiceNearMisses` 污染；`voiceFinals`/`voiceAttempts` 能看空终稿/首次尝试。
- 若数据/算法文档有改动，保留“未真机验证/未5h验证”的诚实声明。
