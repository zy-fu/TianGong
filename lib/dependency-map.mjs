import { posix as P } from 'node:path';
const JS_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'];
const norm = p => { const n = P.normalize(p); return n.length > 1 ? n.replace(/\/+$/, '') : n; };
const isId = t => typeof t === 'string' && /^[A-Za-z_]\w*$/.test(t);
const isTest = p => { const a = p.split('/'), f = a.pop(); return a.some(x => ['test', 'tests', '__tests__', 'spec', 'specs'].includes(x)) || /\.(test|spec)\.[^.]+$/.test(f) || /^(test|spec)\.[^.]+$/.test(f) || /^test_.*\.py$/.test(f) || /_test\.py$/.test(f); };
function lexJS(s) {
  const T = [], idc = c => c && (/[A-Za-z_$]/.test(c) || c >= '\u0080'), rePrev = t => t === undefined || typeof t === 'object' || '(,=:[!?&|+-*%^~<>;{'.includes(t) || ['return', 'throw', 'case', 'delete', 'typeof', 'void', 'new', 'in', 'of', 'yield', 'await', 'else', 'do'].includes(t);
  let i = 0; const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (c === '/' && s[i + 1] === '*') { i += 2; while (i < n && !(s[i] === '*' && s[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '/' && rePrev(T[T.length - 1])) { let cls = false; for (i++; i < n && (cls || s[i] !== '/'); i++) { if (s[i] === '\\') i++; else if (s[i] === '[') cls = true; else if (s[i] === ']') cls = false; } i++; continue; }
    if (c === '"' || c === "'" || c === '`') { const q = c; let j = i + 1, v = ''; while (j < n && s[j] !== q) { if (s[j] === '\\') { v += s[j + 1] ?? ''; j += 2; } else v += s[j++]; } i = j + 1; if (q !== '`' || !v.includes('${')) T.push({ s: v }); continue; }
    if (idc(c)) { let j = i + 1; while (j < n && (idc(s[j]) || /[0-9]/.test(s[j]))) j++; T.push(s.slice(i, j)); i = j; continue; }
    if (!/\s/.test(c)) T.push(c); i++;
  }
  return T;
}
function jsSpecs(s) {
  const T = lexJS(s), R = [], val = t => t && typeof t === 'object' ? t.s : null;
  const from = i => { for (let j = i + 1; j < T.length; j++) { const u = T[j]; if (u === ';' || u === '=' || u === 'import' || u === 'export') return null; if (u === 'from' && T[j + 1] && typeof T[j + 1] === 'object') return T[j + 1].s; } return null; };
  for (let i = 0; i < T.length; i++) {
    const t = T[i], a = T[i + 1];
    if ((t === 'import' || t === 'export') && T[i - 1] !== '.') {
      if (t === 'import' && a && typeof a === 'object') R.push(a.s);
      else if (t === 'import' && a === '(') { const v = val(T[i + 2]); if (v !== null) R.push(v); }
      else if (!(t === 'import' && a === '.')) { const v = from(i); if (v !== null) R.push(v); }
    } else if (t === 'require' && T[i - 1] !== '.' && a === '(') { const v = val(T[i + 2]); if (v !== null) R.push(v); }
  }
  return R;
}
function lexPy(s) {
  const T = []; let i = 0; const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '#') { while (i < n && s[i] !== '\n') i++; continue; }
    if (c === '"' || c === "'") { const q = c.repeat(3), t3 = s.startsWith(q, i); let j = i + (t3 ? 3 : 1); while (j < n && !(t3 ? s.startsWith(q, j) : s[j] === c)) j += s[j] === '\\' ? 2 : 1; i = j + (t3 ? 3 : 1); continue; }
    if (/[A-Za-z_]/.test(c)) { let j = i + 1; while (j < n && /\w/.test(s[j])) j++; T.push(s.slice(i, j)); i = j; continue; }
    if (!/\s/.test(c)) T.push(c); i++;
  }
  return T;
}
function pySpecs(s) {
  const T = lexPy(s), R = [], kw = t => t === 'as' || t === 'import' || t === 'from';
  const dotted = j => { if (!isId(T[j]) || kw(T[j])) return ['', j]; let m = T[j++]; while (T[j] === '.' && isId(T[j + 1])) { m += '.' + T[j + 1]; j += 2; } return [m, j]; };
  for (let i = 0, n = T.length; i < n;) {
    if (T[i] === 'import') {
      let j = i + 1; while (j < n) { const [m, k] = dotted(j); if (!m) { j = k; break; } R.push({ dots: 0, mod: m, names: null }); j = k; if (T[j] === 'as') j += 2; if (T[j] !== ',') break; j++; }
      i = j; continue;
    }
    if (T[i++] !== 'from') continue;
    let j = i, dots = 0, mod = ''; while (T[j] === '.') { dots++; j++; }
    if (T[j] !== 'import') ([mod, j] = dotted(j));
    if ((!dots && !mod) || T[j] !== 'import') continue;
    j++; let names = [], par = false; if (T[j] === '(') { par = true; j++; }
    while (j < n) { if (T[j] === ')') { j++; break; } if (T[j] === '*') { names.push('*'); j++; } else if (isId(T[j]) && !kw(T[j])) { names.push(T[j++]); if (T[j] === 'as') j += 2; } else break; if (T[j] !== ',') break; j++; }
    if (par && T[j] === ')') j++; R.push({ dots, mod, names }); i = j;
  }
  return R;
}
function jsResolve(from, spec, set) {
  if (!(spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..')) return null;
  const dirOnly = spec.endsWith('/'), t = norm(P.join(P.dirname(from), spec));
  if (set.has(t)) return t;
  const ext = P.extname(t).toLowerCase(), map = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };
  if (ext) { if (map[ext] && !dirOnly) for (const e of map[ext]) { const c = t.slice(0, -ext.length) + e; if (set.has(c)) return c; } return null; }
  if (!dirOnly) for (const e of JS_EXT) if (set.has(t + e)) return t + e;
  for (const e of JS_EXT) { const c = P.join(t, 'index' + e); if (set.has(c)) return c; }
  return null;
}
function pyPick(base, set) { const b = norm(base), C = b === '.' ? ['__init__.py', '__init__.pyi'] : [b + '.py', b + '.pyi', b + '/__init__.py', b + '/__init__.pyi']; return C.map(norm).find(x => set.has(x)) || null; }
function pyTargets(from, d, set) {
  const rel = d.mod ? d.mod.split('.').join('/') : '', base = norm(d.dots ? P.join(P.dirname(from), ...Array(d.dots - 1).fill('..'), rel) : rel);
  if (d.names) { const hits = d.names.filter(x => x !== '*').map(x => pyPick(P.join(base, x), set)).filter(Boolean); if (hits.length) return hits; }
  const r = pyPick(base, set); return r ? [r] : [];
}
export function dependencyMap(files, targets = []) {
  const set = new Set(files.map(f => norm(f.name))), out = new Map();
  const add = (from, to) => { if (!to || !set.has(to)) return; if (!out.has(from)) out.set(from, new Set()); out.get(from).add(to); };
  for (const f of files) { const from = norm(f.name), ext = P.extname(from).toLowerCase(); if (ext === '.py' || ext === '.pyi') for (const d of pySpecs(f.text || '')) for (const to of pyTargets(from, d, set)) add(from, to); else for (const sp of jsSpecs(f.text || '')) add(from, jsResolve(from, sp, set)); }
  const edges = []; for (const from of [...out.keys()].sort()) for (const to of [...out.get(from)].sort()) edges.push({ from, to });
  const rev = new Map(); for (const { from, to } of edges) { if (!rev.has(to)) rev.set(to, new Set()); rev.get(to).add(from); }
  const T = new Set(targets.map(norm)), aff = new Set(), q = [...T]; for (let i = 0; i < q.length; i++) for (const p of rev.get(q[i]) || []) if (!T.has(p) && !aff.has(p)) { aff.add(p); q.push(p); }
  const affected = [...aff].sort(), tests = affected.filter(isTest);
  const refs = new Map(); for (const { to, from } of edges) { if (!refs.has(to)) refs.set(to, new Set()); refs.get(to).add(from); }
  const shared = [...refs].filter(([, s]) => s.size >= 3).map(([p]) => p).sort();
  return { edges, affected, tests, shared };
}