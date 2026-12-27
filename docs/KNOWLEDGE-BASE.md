# 千帆助手 · 知识库总入口

更新时间：2026-12-27 · 当前代码：**v1.3.21** · 测试基线：**140 unit / 47 browser**（v1.3.21 变更后以实跑为准）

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

## 5. 当前现场状态（21:45，自动读取本地扩展存储）

- 全天32品｜讲解48次 1时30分｜弹卡165｜语音31｜抽奖 skipped 1 / uncertain 1；最新本场26品/35讲/129卡/24语音
- 平台指标 0/32，全部数据不足 —— 不能凭讲解活跃度判爆款
- 21:25/21:36 语音 misses：`换到神灵碎光先`→27号；`加一下换到胡人小花`→91号；`换到日木边尾给你们装到这两`→139号（v1.3.21 已加 ASR 别名）；21:27 已有一次非手动 switch 71
- 平台探测已读 iframe 12 列表头，但 `bySku=0`；v1.3.21 补表头表/表体表拆分支持、序号回填
- 20:00 抽奖 elapsed 217s 被 deadline 拦下；21:00 elapsed 20.3s 仍 uncertain；v1.3.21 增强成功/等待/校验检测
- 诊断显示 v1.3.18：需在 `chrome://extensions` 重新加载，确认 background 与页面都到 v1.3.21

## 6. 文档去重 / 历史标记

现行只看本页、DATA-RULES、README、QA-REPORT、skills。以下旧文档只作历史：

- ANALYTICS-BLUEPRINT.md、HOT-PRODUCT-ALGORITHM.md、EXPLAIN-WINDOW-METRIC.md（旧爆款/窗口口径）
- TALK-TRACK-FEATURE.md、TALK-TRACK-V2-DESIGN.md（旧三条话术/长格式）
- validation.md（旧验证记录）

## 7. 后续待验证（按优先级）

1. v1.3.21 重新加载后： 抽奖下一轮是否 success / autofilled 明确
2. `平台数据探测` 的 `bySku` 是否非0、`tableHeads` 是否正常
3. 语音：`换到神灵碎光先`、`换到胡人小花` 是否命中
4. 持续记录真实现场日志，日报/知识库只写证据，不写想象

## 8. 维护规则

- 任何真实修复：补测试 → 更新 incident ledger/lessons → 更新本页或 DATA-RULES → 升版本 → 推 GitHub
- 日报：只更新 `日报/YYYY-MM-DD.md` 与模板，历史不覆盖
- 本地临时测试输出、浏览器 profile、临时截图不入库；数据只进日报这一个入口
