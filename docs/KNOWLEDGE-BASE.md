# 千帆助手 · 知识库总入口

更新时间：2026-12-27 · 当前代码：**V1.2.0** · 测试基线：**142 unit / 47 browser**（V1.2.0 变更后以实跑为准）

**主播只管讲：千帆助手 V1.2.0 会自动换品、跟着讲解弹卡、到点抽奖，还把每个商品的点击、支付和爆款机会实时算出来，一个人就能稳稳跑完直播中控。**

## 1. 真相层级（发生冲突时按这个顺序）

1. **现场诊断 / 真实数据**（`平台数据探测`、`语音尝试`、`台账`、CSV）
2. **代码与回归**（`extension/`, `tests/`）
3. **负责人确认的业务口径**（[DATA-RULES.md](DATA-RULES.md)）
4. 历史设计 / 旧版文档（只用于回溯，不作现行规范）

## 2. 现行入口

| 主题 | 权威文件 |
|---|---|
| 安装、从 GitHub 部署 | [README.md](../README.md)、`scripts/deploy-from-github.ps1` |
| 数据指标、累计、时间窗口 | [DATA-RULES.md](DATA-RULES.md) |
| 2026-12-27 当天日报 | [DAILY-REPORT-2026-12-27.md](DAILY-REPORT-2026-12-27.md) |
| 发布前阶段巡检 | [QA-REPORT-2026-12-27.md](QA-REPORT-2026-12-27.md) |
| 维护 / 事故 / 教训 | `../skills/qianfan-helper-maintenance/`（SKILL、INCIDENT-LEDGER、LESSONS-LOG） |
| 话术规范 / 一次生成 | `../skills/qianfan-talk-track/SKILL.md` |
| 抖音巨量百应预研 | `../skills/douyin-baiying-helper/SKILL.md` |
| 小红书→抖音百应直播商品导入 | [DOUYIN-PRODUCT-IMPORT.md](DOUYIN-PRODUCT-IMPORT.md) |
| 2026-12-28 当天日报（无数据） | [DAILY-REPORT-2026-12-28.md](DAILY-REPORT-2026-12-28.md) |
| 2026-12-29 当天日报 | [DAILY-REPORT-2026-12-29.md](DAILY-REPORT-2026-12-29.md) |
| 日报模板 | [DAILY-REPORT-TEMPLATE.md](DAILY-REPORT-TEMPLATE.md) |

## 3. 现行数据口径（必须遵守）

- 点击率 = 点击 ÷ 曝光；支付转化率 = 支付人数 ÷ 点击
- 同一商品跨场累计点击 ≥ 100 才判定
- 点击率、支付转化率都 ≥ 8% = 爆款；仅一项 ≥ 8% = 潜在爆款；都 < 8% = 观察
- 平台指标缺失/累计点击 <100 = 数据不足；讲解、弹卡、语音切换只是行为观察

完整定义见 [DATA-RULES.md](DATA-RULES.md)。

## 4. 现行话术格式

- 多商品：**一张 Markdown 表**，列为 `商品号 | 简称 | 主推单句`；表前最多三行（纠错/事实/数据）
- 单商品：`【134号 · 可可小姐金】` + 主推一句 + 一行核验
- 每品 1 条，15–40 字；未知材质、价格、成交、功效不写；串款原话剔除
- 规则全文：`../skills/qianfan-talk-track/SKILL.md`

## 5. 当前现场状态（2026-12-29 23:48）

- 全天73品｜讲解119次 3时53分｜弹卡545｜语音81｜抽奖 success2 / uncertain1；最新本场118讲/540卡/81语音
- 可判11/73：爆款0，潜在11，观察0，数据不足62；42个SKU累计入账
- 11个潜在款全是点击率达标、支付转化未达标（0%–4.31%）
- 18号讲解14分21秒、弹卡40次，仍数据不足 → 活跃不等于爆款
- 语音未命中7条；抽奖20:00/21:00成功，22:00又uncertain 27.9秒
- 当天日报：[DAILY-REPORT-2026-12-29.md](DAILY-REPORT-2026-12-29.md)

## 6. 文档去重 / 历史标记

现行只看本页、DATA-RULES、README、QA-REPORT、skills。以下旧文档只作历史：

- ANALYTICS-BLUEPRINT.md、HOT-PRODUCT-ALGORITHM.md、EXPLAIN-WINDOW-METRIC.md（旧爆款/窗口口径）
- TALK-TRACK-FEATURE.md、TALK-TRACK-V2-DESIGN.md（旧三条话术/长格式）
- validation.md（旧验证记录）

## 7. 后续待验证（按优先级）

1. V1.2.0 重新加载后： 抽奖下一轮是否 success / autofilled 明确
2. `平台数据探测` 的 `bySku` 是否非0、`tableHeads` 是否正常
3. 语音：`换到神灵碎光先`、`换到胡人小花` 是否命中
4. 持续记录真实现场日志，日报/知识库只写证据，不写想象

## 8. 维护规则

- 任何真实修复：补测试 → 更新 incident ledger/lessons → 更新本页或 DATA-RULES → 升版本 → 推 GitHub
- 日报：只更新 `日报/YYYY-MM-DD.md` 与模板，历史不覆盖
- 本地临时测试输出、浏览器 profile、临时截图不入库；数据只进日报这一个入口
