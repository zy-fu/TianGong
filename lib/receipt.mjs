// lib/receipt.mjs
// 任务回执生成：无依赖纯函数，输出精简中文纯文本，最长 700 字符。

const MAX_CHARS = 700;

function clip(value, max) {
  const chars = Array.from(value == null ? '' : String(value));
  if (max <= 0) return '';
  if (chars.length <= max) return chars.join('');
  return chars.slice(0, Math.max(0, max - 1)).join('') + '…';
}

function oneLine(value, max) {
  let s = value == null ? '' : String(value);
  s = s.replace(/\r\n?/g, '\n').replace(/```[\s\S]*?```/g, ' ').replace(/\s+/g, ' ').trim();
  return clip(s, max);
}

// 清除代码块、堆栈与 diff 片段，避免把源码或大段日志写进摘要
function stripNoise(value) {
  let s = value == null ? '' : String(value);
  s = s.replace(/\r\n?/g, '\n').replace(/```[\s\S]*?```/g, ' ');
  const kept = [];
  for (const line of s.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (/^at\s+\S+/.test(t)) continue;
    if (/^Traceback\b/.test(t) || /^File\s+".*",\s+line\s+\d+/.test(t)) continue;
    if (/^diff --git\b/.test(t) || /^index\s+[0-9a-f]{6,}/i.test(t) || /^@@\s/.test(t) || /^[-+]{3}\s/.test(t)) continue;
    kept.push(t.length > 400 ? t.slice(0, 400) : t);
  }
  return kept.join(' ').replace(/\s+/g, ' ').trim();
}

function parseReply(reply) {
  if (reply && typeof reply === 'object' && !Array.isArray(reply)) {
    const summary = typeof reply.summary === 'string' ? stripNoise(reply.summary) : '';
    return { summary, structured: true };
  }
  const raw = reply == null ? '' : String(reply);
  const trimmed = raw.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i,'$1');
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        const summary = typeof obj.summary === 'string' ? stripNoise(obj.summary) : '';
        return { summary, structured: true };
      }
    } catch {
      // 格式异常时按普通正文保守降级
    }
  }
  if (/^\s*[\[{]|"files"\s*:|^diff --git|^(?:import |export |const |function )/.test(trimmed))
    return { summary: '', structured:true };
  return { summary: stripNoise(raw), structured: false };
}

function pickReport(task, reports) {
  const list = Array.isArray(reports) ? reports : [];
  const id = task && typeof task === 'object' ? task.id : undefined;
  if (id === undefined || id === null || id === '') return null;
  let found = null;
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const rt = r.task;
    if (rt === undefined || rt === null) continue;
    if (rt !== id || r.draftKey && r.draftKey !== task.draft?.key) continue;
    if (!found || (r.time || 0) > (found.time || 0)) found = r;
  }
  return found;
}

function readCounts(report) {
  const items = Array.isArray(report.items)
    ? report.items.filter((i) => i && typeof i === 'object')
    : [];
  const toCount = (v) => {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
  };
  const pass = toCount(report.pass);
  const fail = toCount(report.fail);
  const pending = toCount(report.pending);
  return {
    pass: pass === null ? items.filter((i) => i.ok === true).length : pass,
    fail: fail === null ? items.filter((i) => i.ok === false).length : fail,
    pending: pending === null ? items.filter((i) => i.ok !== true && i.ok !== false).length : pending,
    items,
  };
}

function describeItem(item) {
  const name = oneLine(item && item.name, 40);
  const info = oneLine(item && item.info, 80);
  if (name && info) return `${name}：${info}`;
  return name || info || '未命名项';
}

export function compactReceipt(t, reports = []) {
  const task = t && typeof t === 'object' ? t : {};
  const title = oneLine(task.title, 50) || '未命名任务';
  const status = oneLine(task.status, 16) || '未知状态';

  const draft = task.draft && typeof task.draft === 'object' ? task.draft : null;
  const draftFiles = draft && Array.isArray(draft.files)
    ? draft.files
        .filter((f) => f && typeof f === 'object' && typeof f.name === 'string' && f.name.trim())
        .map((f) => f.name.trim())
    : [];
  const uniqueNames = Array.from(new Set(draftFiles));
  const applied = !!(draft && draft.applied === true);
  const prior = task.flowId && Array.isArray(task.history) && task.history.find(h => h.text?.endsWith(' · 已交付') && /^副本提交 [a-f0-9]{8}，未改动项目$/.test(h.detail));
  const saved = !!(task.flowId && !task.imported && draft?.checked && draft.checked === draft.key && (task.laneCommit || prior));
  const place = applied ? '已写入' : draft?.reverted ? '已撤回' : saved ? '已保存到开发分支，主项目待确认合并' : '未写入';

  let fileLine;
  if (uniqueNames.length) {
    const names = clip(uniqueNames.map((n) => oneLine(n, 40)).join('、'), 80);
    fileLine = `改动文件：${names}（${place}）`;
  } else if (draft && applied) {
    fileLine = '改动文件：未列出（标记已写入，待核实）';
  } else {
    fileLine = '改动文件：无（未写入）';
  }

  const report = pickReport(task, reports);
  const c = report ? readCounts(report) : null;
  const failedItem = c ? (c.items.find((i) => i.ok === false) || null) : null;
  const pendingItem = c ? (c.items.find((i) => i.ok !== true && i.ok !== false) || null) : null;

  let reportLine;
  if (!c) {
    reportLine = '报告：未找到关联报告（结果待验证）';
  } else {
    let issue = '无失败或待核查项';
    if (failedItem) issue = `首个失败：${describeItem(failedItem)}`;
    else if (pendingItem) issue = `首个待核查：${describeItem(pendingItem)}`;
    else if (c.fail > 0) issue = `失败${c.fail}项，明细缺失待核查`;
    else if (c.pending > 0) issue = `待核查${c.pending}项，明细缺失待核查`;
    reportLine = clip(`报告：通过${c.pass} 失败${c.fail} 待核查${c.pending}；${issue}`, 150);
  }

  const reply = parseReply(task.reply);
  const replyText = reply.summary
    ? clip(reply.summary, 180)
    : (reply.structured ? '（JSON回复未含摘要，未提取）' : '（无摘要）');

  const pending = [];
  if (!c) {
    pending.push('无关联报告，结果待验证');
  } else {
    if (failedItem || c.fail > 0) pending.push('存在失败项，需修复后复测');
    if (pendingItem || c.pending > 0) pending.push('存在待核查项，需人工确认');
    if (!failedItem && !pendingItem && c.fail === 0 && c.pending === 0) {
      pending.push(c.pass > 0 ? '报告计数无失败/待核查，仍需人工抽查' : '报告无有效通过项，结果待验证');
    }
  }
  if (uniqueNames.length && !applied) pending.push(saved ? '主项目合并后仍需回归' : draft?.reverted ? '改动已撤回' : '草稿未写入，改动未落盘');
  if (!pending.length) pending.push('无明确待核查信息，需人工复核');
  const pendingLine = `待验证点：${clip(pending.join('；'), 140)}`;

  const lines = [
    `任务：${title}（${status}）`,
    fileLine,
    reportLine,
    `回复：${replyText}`,
    pendingLine,
  ];
  let out = lines.join('\n').trim();
  if (Array.from(out).length > MAX_CHARS) {
    out = Array.from(out).slice(0, MAX_CHARS - 1).join('') + '…';
  }
  return out;
}
