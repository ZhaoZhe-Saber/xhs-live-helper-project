# 千帆助手 · V1.2.0

**主播只管讲：千帆助手 V1.2.0 会自动换品、跟着讲解弹卡、到点抽奖，还把每个商品的点击、支付和爆款机会实时算出来，一个人就能稳稳跑完直播中控。**

> 主脚本在 `extension/`。模型约 264MB，不放进 Git（GitHub 单文件大小限制）；首次使用点「准备语音模型」自动下载并校验，或把已有模型放到 `extension/models/`。音频、识别都不离开本机。

**知识库总入口：[docs/KNOWLEDGE-BASE.md](docs/KNOWLEDGE-BASE.md)** ｜ 数据口径：[docs/DATA-RULES.md](docs/DATA-RULES.md) ｜ 今日日报：[docs/DAILY-REPORT-2026-12-27.md](docs/DAILY-REPORT-2026-12-27.md)

**一键下载：[qianfan-helper-v1.2.0.zip](https://github.com/ZhaoZhe-Saber/xhs-live-helper-project/releases/download/v1.2.0/qianfan-helper-v1.2.0.zip)**
给其他用户一键更新：[docs/USER-UPDATE-PROMPT.md](docs/USER-UPDATE-PROMPT.md)

## 从 GitHub 部署

在仓库目录执行（Windows PowerShell）：

```powershell
.\scripts\deploy-from-github.ps1
```

脚本会 `git clone` 或 `git pull` 到指定目录，然后提示你在 Chrome 加载扩展。手工方式：

1. 下载 / clone 仓库：`git clone https://github.com/ZhaoZhe-Saber/xhs-live-helper-project.git`
2. 打开 `chrome://extensions`，开启「开发者模式」
3. 点「加载已解压的扩展程序」，选择仓库里的 `extension` 文件夹
4. 打开千帆直播中控和大屏，从大屏点扩展图标 → 「连接并准备」
5. 第一次使用语音点「准备语音模型」，下载/校验本地识别模型

已安装用户更新：`git pull` 后在 `chrome://extensions` 点该扩展的「重新加载」。

## 推荐流程

```text
大屏页面点扩展图标 → 连接并准备 → 确认本场 → 开始监听 → 开启语音控制
```

建议从数据大屏打开侧栏，Chrome 的 `tabCapture` 需要在大屏标签页拿一次 activeTab 授权。控制台打开后再切大屏也可以。

## 核心能力

- **语音换品**：本地 SenseVoice 终稿 + 流式端点；严格「换到 / 换道」触发，支持编号、商品简称、真实 ASR 别名；部分命中只在完整、唯一、高置信时提前，数字和同名款等终稿。
- **自动讲解 / 弹卡**：每场单独核验、授权、单线程执行；同一商品重复命令幂等；语音、手动切品都能接管循环；授权 TTL 120 秒覆盖慢任务。
- **定时抽奖**：统一时间槽、只提交一次；空抽屉自动补齐模板（输入口令 → 虚拟奖品 → 口令 → 「随单发 随机饰品一个」 → 1个 → 10分钟 → 过滤）；已手填奖品名称/个数的抽屉绝不覆盖；填不上或校验不过就跳过，不点空表单。
- **平台数据探测**：读取控制台/大屏的 frame；allFrames 注入 content 后合并 SKU 表；支持无商品 ID 时按序号回填；平台点击/曝光/支付按场累计。
- **数据看板**：本场 + 最近1小时复盘；顶部「一键复制分析」复制总览、复盘、每个商品的累计指标与判定，不再导出 CSV。
- **话术简报**：覆盖本场所有已监听商品（讲解、语音命中、手动切品、弹卡事件并集）；每品一条主推单句。
- **稳定保活**：本地模型、音频 watchdog、Worker + background 双通道计时；页面刷新/场次变化重新核验；结果不明不重复提交。

## 数据口径

负责人确认（2026-12-25）：

- 点击率 = 商品点击人数 ÷ 商品曝光人数
- 支付转化率 = 支付人数 ÷ 商品点击人数（直播场景替代「加购率」）
- 同一商品跨场累计点击 ≥ 100 才判定
- 两项都 ≥ 8% = 爆款；仅一项 ≥ 8% = 潜在爆款；两项都 < 8% = 观察；点击 < 100 或缺平台指标 = 数据不足
- 讲解/弹卡/语音切换只作行为观察，不参与爆款判定

## 日报\n\n精简日报模板：[docs/DAILY-REPORT-TEMPLATE.md](docs/DAILY-REPORT-TEMPLATE.md)。本机已沉淀到 `F:\Obsidian-Yuki\千帆助手\日报\`。不要求用户复制：`scripts/live_data.py` 只读读取 Chrome 扩展本地存储，每天 23:55 的定时任务会自动汇总数据/日志/话术，更新 Obsidian 并同步到 `docs/DAILY-REPORT-YYYY-MM-DD.md`。\n\n## 测试

```powershell
npm test
$env:M0_PLAYWRIGHT='<playwright-core 路径>'; npm run test:browser
```

当前基线：**142 项单元测试 / 47 项浏览器测试**。模拟页面测试不能替代真机 4 小时长播、真实抽奖与模型推理验证。

## 目录

- `extension/` — Chrome MV3 扩展源码
- `tests/` — 单元与浏览器回归
- `skills/` — 维护 / 话术 / 抖音巨量百应预研技能
- `docs/` — 设计、指标口径、阶段复盘
- `scripts/` — 模型运行时准备、GitHub 部署脚本

## 维护技能

- `skills/qianfan-helper-maintenance/SKILL.md` — 千帆维护、事故账本、数据口径
- `skills/qianfan-talk-track/SKILL.md` — 话术单句、事实核验、防串款
- `skills/douyin-baiying-helper/SKILL.md` — 抖音巨量百应（巨量百应用）预研与取证清单

## 许可

第三方运行时与模型许可见 `THIRD-PARTY-NOTICES.md`、`LICENSE-NOTICE.txt`、`extension/vendor/`。
