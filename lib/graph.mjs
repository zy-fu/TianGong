const DONE = new Set(['已交付', '已审查', '已验收']);
const READY = '待派发';
const SKIPPED = '已跳过';

export function graph(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    throw new Error('节点列表必须是非空数组');
  }
  if (nodes.length > 12) {
    throw new Error('节点数量不能超过 12 个');
  }

  const nodeById = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!node || typeof node !== 'object') {
      throw new Error(`第 ${i + 1} 个节点不是对象`);
    }
    if (typeof node.id !== 'string' || node.id.trim() === '') {
      throw new Error(`第 ${i + 1} 个节点的 id 不能为空白`);
    }
    if (nodeById.has(node.id)) {
      throw new Error(`节点 id 重复：${node.id}`);
    }
    if (!Array.isArray(node.needs)) {
      throw new Error(`节点 ${node.id} 的 needs 必须是数组`);
    }
    for (const dep of node.needs) {
      if (typeof dep !== 'string' || dep.trim() === '') {
        throw new Error(`节点 ${node.id} 的前置 id 必须是非空字符串`);
      }
      if (dep === node.id) {
        throw new Error(`节点 ${node.id} 不能依赖自身`);
      }
    }
    if (new Set(node.needs).size !== node.needs.length) {
      throw new Error(`节点 ${node.id} 存在重复前置`);
    }
    if (typeof node.status !== 'string') {
      throw new Error(`节点 ${node.id} 的 status 必须是字符串`);
    }
    if (typeof node.optional !== 'boolean') {
      throw new Error(`节点 ${node.id} 的 optional 必须是布尔值`);
    }
    nodeById.set(node.id, node);
  }

  for (const node of nodes) {
    for (const dep of node.needs) {
      if (!nodeById.has(dep)) {
        throw new Error(`节点 ${node.id} 依赖了未知前置：${dep}`);
      }
    }
  }

  const levelById = new Map();
  const visiting = new Set();
  const path = [];

  const resolveLevel = (id) => {
    if (levelById.has(id)) return levelById.get(id);
    if (visiting.has(id)) {
      const cycle = path.slice(path.indexOf(id)).concat(id);
      throw new Error(`依赖关系存在环：${cycle.join(' -> ')}`);
    }
    visiting.add(id);
    path.push(id);
    let level = 0;
    for (const dep of nodeById.get(id).needs) {
      level = Math.max(level, resolveLevel(dep) + 1);
    }
    path.pop();
    visiting.delete(id);
    levelById.set(id, level);
    return level;
  };

  const levels = [];
  for (const node of nodes) {
    const level = resolveLevel(node.id);
    while (levels.length <= level) levels.push([]);
    levels[level].push(node.id);
  }

  const isDone = (node) => DONE.has(node.status);
  const isSkipped = (node) => node.optional && node.status === SKIPPED;

  const ready = nodes
    .filter((node) => node.status === READY && node.needs.every((dep) => {
      const from = nodeById.get(dep);
      return isDone(from) || isSkipped(from);
    }))
    .map((node) => node.id);

  const done = nodes.filter(isDone).length;
  const skipped = nodes.filter(isSkipped).length;
  const total = nodes.length - skipped;
  const percent = total === 0 ? 0 : Math.floor((done * 100) / total);

  return { levels, ready, done, total, percent, skipped };
}
