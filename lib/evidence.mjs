const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const okOf = (v) => (v === true || v === false ? v : null);
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const toMap = (list) => new Map((list ?? []).map((x) => [x.name, x]));

export function compareEvidence(before, after) {
  const bFiles = toMap(before && before.files);
  const aFiles = toMap(after && after.files);
  const fileNames = new Set([...bFiles.keys(), ...aFiles.keys()]);
  const changes = [...fileNames]
    .map((name) => {
      const inB = bFiles.has(name);
      const inA = aFiles.has(name);
      if (!inB) return { name, kind: '新增' };
      if (!inA) return { name, kind: '删除' };
      if (bFiles.get(name).hash === aFiles.get(name).hash) return null;
      return { name, kind: '修改' };
    })
    .filter(Boolean)
    .sort(byName);

  const bChecks = new Map((before && before.checks ? before.checks : []).map((c) => [c.name, okOf(c.ok)]));
  const aChecks = new Map((after && after.checks ? after.checks : []).map((c) => [c.name, okOf(c.ok)]));
  const checkNames = new Set([...bChecks.keys(), ...aChecks.keys()]);
  const checks = [...checkNames]
    .map((name) => {
      const b = bChecks.has(name) ? bChecks.get(name) : null;
      const a = aChecks.has(name) ? aChecks.get(name) : null;
      let label = '待核对';
      if (b === true && a === false) label = '退步';
      else if (b === false && a === true) label = '修复';
      else if (b === false && a === false) label = '仍失败';
      else if (b === true && a === true) label = '保持通过';
      return { name, before: b, after: a, label };
    })
    .sort(byName);

  const bMetrics = toMap(before && before.metrics);
  const aMetrics = toMap(after && after.metrics);
  const metrics = [...bMetrics.keys()]
    .filter((name) => aMetrics.has(name))
    .map((name) => {
      const b = bMetrics.get(name);
      const a = aMetrics.get(name);
      if (b.unit !== a.unit || !isNum(b.value) || !isNum(a.value)) return null;
      return { name, unit: b.unit, before: b.value, after: a.value, delta: a.value - b.value };
    })
    .filter(Boolean)
    .sort(byName);

  return { changes, checks, metrics };
}
