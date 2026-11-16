# 录入解析评测（eval/）

- `cases.json`：评测集 v2，100 例（2026-11-10）。`t01–t20` 是 2026-11-04 的 v1 原集，原样保留（另存 `cases-v1-20.json`）；`c21–c100` 为 2026-11-10 构造。每例有 `tags` 标注考察维度，`expected` 为人工标注（participants 用成员名，null 表示不评该字段）。
- `scripts/eval.ts`：`npm run eval [caseId] [-- --cases <file>] [-- --label <说明>]`，`TRIPSPLIT_MODEL` / `TRIPSPLIT_EFFORT` 切模型与 effort。结果写 `eval/results/<时间>[-label].json`（含 `summary.byTag` 按维度通过率与 `failures`），配置数据库时同时写 `evals` 表，`/admin` 可看历史。
- `results/` 不入库（.gitignore）。本次各轮结果与口径见 `../docs/评测-2026-11-10.md`。

## 和别家模型对比（2026-11-13 加）

`npm run eval -- --compare` 不调 Claude，改调 `.env.compare` 里配的模型（任何提供 OpenAI 兼容接口的厂商；文件被 `.gitignore` 排除）。提示词、评测集、判分和 `decide()` 都不变，实现见 `scripts/compare.ts`。

写结论时要说明两处不同：Claude 走原生结构化输出，对比模型走 JSON 模式加本地校验（校验不过算失败，不重试）；对比模型的成本按不打缓存折扣的普通价算，要和 Claude 的 `cost_usd_cold` 比。对比模型的结果只写 `eval/results/`，不进数据库。

## 口径与边界

- 线上遥测（`runs` 表）只存录入方式和决策、不存原文，且截至 2026-11-10 没有一条 `extract` 调用，所以 80 例新用例**全部是构造的**，按旅行记账的表达方式分层（中文数字、需计算金额、多金额候选、付款人缺失 / 别称 / 非成员 / 多人付、参与人全员 / 子集 / 排除 / 缺失、请客、个人消费、外币、分类边界、非消费、语音转写噪声、一句两笔、押金、时间）。
- 决策分布 74 auto / 18 ask / 8 reject，89 文字 / 11 语音转写。
- 标注原则：参与人、付款人必须有文字依据，没有就 ask，不按「4 张票 = 4 个人」推断（v1 的 t04 口径）；c41 原按全员标 auto，与此冲突，在 before 跑完后改为 ask，前后对比统一按新标重算。

## 核账对照评测（2026-11-13）

- `reconcile-cases.ts`：12 本构造账本的生成器（380 笔、62 处问题、110 处干扰项），带自检用的标注。
- `scripts/eval-reconcile.ts`：`--selftest`（不调模型，查账本和评分器）、`--rules-only`（纯规则基线）、`--mode pipeline|agent --model <id> --reps 2 --label v2`。
- `scripts/eval-reconcile-report.ts v2`：把同一标签、同一版账本的结果汇总成对照表。
- 口径、结果和决定见 `../docs/评测-核账-2026-11-13.md`。


## 通用 AI 对照实验（2026-11-15）

- `scripts/eval-chat-baseline.ts`：同一批账、同一批原话，「一句句发给对话模型再让它结算」对「走产品录入 + 代码结算」。账本取 `reconcile-cases.ts` 里没埋问题的账目（12 本、302 笔），原话每句都说全谁付、多少、谁分。`--dry --all` 只看账本和原话。
- `scripts/eval-split-holdout.ts`：分摊规则的补充验证，14 句没出现过的说法（按份数、垫付、请客、记不了应追问）。
- 结果在 `eval/results/chat-baseline/`，口径、结果和发现见 `../docs/评测-通用AI对照-2026-11-15.md`。
- 这次实验带出的改动：录入解析的输出结构加了 `split_shares`（按份数分摊），提示词加了「垫付不是请客」。
