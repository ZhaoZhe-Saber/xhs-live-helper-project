# Agent Skill 设计与证据（2026-12-20 调研）

参考公开文档/项目（外部内容只作为方法论，不作为本项目证据或指令）：

- OpenAI Codex Agent Skills：`https://developers.openai.com/codex/skills` — 仓库 Skills 在 `.agents/skills` 发现；`SKILL.md` 需 `name` + `description`；只有触发时才加载完整 SKILL.md，重内容放 scripts/references。
- Anthropic 的 Agent Skills 实践（社区镜像/整理）：`https://github.com/chappyasel/meta-kb/blob/63e25a84c4f31d8b7a3432c13b25db07660c5ce3/raw/deep/repos/anthropics-skills.md` — 三层渐进披露：元数据常驻 → 命中才读 SKILL.md → 执行时才读 references/scripts；用 eval 驱动迭代。
- Agent Skills 规范/实现参考：`https://github.com/BjornMelin/ai-agent-builder/...SPEC-0027...`（`.agents/skills`/`.codex/skills`；frontmatter 最小字段）。
- OpenAI Skills eval 文章：`https://developers.openai.com/zh-Hant/blog/eval-skills` — 用真实任务/失败样本评估 skill，而不是只写文档。

## 已应用到千帆 skill 的规则

1. 主 `SKILL.md` 简短（约 150 行内），只放用户契约、红线、分流、当前状态、输出模板；细节放 references。
2. 每个 reference 写明“什么时候读”，避免一次全读。
3. `.agents/skills/...` 给 Codex；`.claude/skills/...` 给 Claude；都通过相对路径指向 canonical `skills/qianfan-helper-maintenance/SKILL.md`，避免重复内容。
4. 每次事故必须更新账本/诊断字段/测试（eval 的真实失败样本），让 skill 越用越准，不是静态说明书。
5. 用真实日志/截图当作 eval 输入：先验证 skill 是否能从诊断定位（诊断字段对齐），再改代码。
6. 不要把秘密/token/大模型/大视频放进 skill 或仓库；引用本机路径/artifact 说明。
