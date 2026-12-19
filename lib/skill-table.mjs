/**
 * lib/skill-table.mjs
 * 无外部依赖的 ES 模块。
 *
 * 评分算法（accepted >= 5 时给出，否则为 null）：
 *   平滑完成率     = (completed + 5) / (calls + 10)
 *   平滑首次通过率 = (firstPass + 5) / (accepted + 10)
 *   两项各按 0.5 加权后乘 100 并四舍五入：score = round(50 * (完成率 + 首次通过率))
 *   先验 0.5、伪样本量 10，避免小样本一次成功即接近满分；firstPass 只计 accepted 行。
 * avgMs、tokens、issues、tests 只累计有限且 >= 0 的数字，无有效数据时为 null。
 */

const METRICS = ['completed', 'accepted', 'returned', 'failed', 'timeout'];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

export function skillTable(rows) {
  const groups = new Map();

  for (const row of rows ?? []) {
    if (!row || row.called !== true) continue;
    const { who, model, category } = row;
    const key = JSON.stringify([who, model, category]);
    let g = groups.get(key);
    if (!g) {
      g = {
        who, model, category,
        calls: 0, completed: 0, accepted: 0, firstPass: 0,
        returned: 0, failed: 0, timeout: 0,
        msSum: 0, msCount: 0, tokensSum: 0, tokensCount: 0,
        issuesSum: 0, issuesCount: 0, testsSum: 0, testsCount: 0,
      };
      groups.set(key, g);
    }

    g.calls += 1;
    for (const name of METRICS) {
      if (row[name] === true) g[name] += 1;
    }
    if (row.accepted === true && row.firstPass === true) g.firstPass += 1;

    if (isNum(row.ms)) { g.msSum += row.ms; g.msCount += 1; }
    if (isNum(row.tokens)) { g.tokensSum += row.tokens; g.tokensCount += 1; }
    if (isNum(row.issues)) { g.issuesSum += row.issues; g.issuesCount += 1; }
    if (isNum(row.tests)) { g.testsSum += row.tests; g.testsCount += 1; }
  }

  return Array.from(groups.values(), (g) => {
    const sampleSmall = g.accepted < 5;
    const score = sampleSmall ? null : Math.round(
      50 * ((g.completed + 5) / (g.calls + 10) + (g.firstPass + 5) / (g.accepted + 10)),
    );
    return {
      who: g.who, model: g.model, category: g.category,
      calls: g.calls, completed: g.completed, accepted: g.accepted, firstPass: g.firstPass,
      returned: g.returned, failed: g.failed, timeout: g.timeout,
      avgMs: g.msCount ? g.msSum / g.msCount : null,
      tokens: g.tokensCount ? g.tokensSum : null,
      issues: g.issuesCount ? g.issuesSum : null,
      tests: g.testsCount ? g.testsSum : null,
      sampleSmall, score,
    };
  });
}