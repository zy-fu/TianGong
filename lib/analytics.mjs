const COMPLETED = new Set(['已验收', '已审查', '已交付', '已汇总', '已分工', '已修订']);

const isMetric = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const isRework = (event) => {
  const text = typeof event === 'string' ? event : event?.text;
  return typeof text === 'string' && text.endsWith(' · 待返工');
};

export function analytics(p) {
  const tasks = Array.isArray(p?.tasks) ? p.tasks : [];
  const usage = Array.isArray(p?.usage) ? p.usage : [];
  const reports = Array.isArray(p?.reports) ? p.reports : [];
  const members = new Map();

  const getMember = (who) => {
    if (!members.has(who)) {
      members.set(who, {
        who,
        calls: 0,
        tasks: 0,
        accepted: 0,
        completed: 0,
        firstPass: 0,
        reworks: 0,
        durationMs: 0,
        timed: 0,
        tokens: 0,
        metered: 0,
      });
    }
    return members.get(who);
  };

  for (const task of tasks) {
    if (!task || task.probe || typeof task.who !== 'string' || !task.who) continue;
    const member = getMember(task.who);
    // 替换的工单保留实际消耗。该轮的完成率只用现行分工。
    const history = Array.isArray(task.history) ? task.history : [];
    const returns = history.filter(isRework).length;
    const reworks = task.flowId ? (task.review ? 0 : Math.min(returns,1)) : returns;
    member.reworks += reworks;
    if (task.superseded) continue;
    member.tasks += 1;
    if (task.status === '已验收') member.accepted += 1;
    if (COMPLETED.has(task.status)) member.completed += 1;

    if (task.status === '已验收' && reworks === 0 && !task.reworkOf) member.firstPass += 1;
  }

  for (const call of usage) {
    if (!call || typeof call.who !== 'string' || !call.who) continue;
    const member = getMember(call.who);
    member.calls += 1;

    if (isMetric(call.ms)) {
      member.durationMs += call.ms;
      member.timed += 1;
    }
    if (isMetric(call.tokens) && call.tokens > 0) {
      member.tokens += call.tokens;
      member.metered += 1;
    }
  }

  const tests = { pass: 0, fail: 0, pending: 0 };
  for (const report of reports) {
    if (!report) continue;
    for (const key of ['pass', 'fail', 'pending']) {
      if (isMetric(report[key])) tests[key] += report[key];
    }
  }

  return { members: [...members.values()], tests };
}
