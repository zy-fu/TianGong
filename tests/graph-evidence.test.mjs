import test from 'node:test';
import assert from 'node:assert/strict';
import { graph } from '../lib/graph.mjs';
import { compareEvidence } from '../lib/evidence.mjs';

test('graph returns dependency levels and dispatchable nodes', () => {
  const result = graph([
    { id: 'A', needs: [], status: '已交付', optional: false },
    { id: 'B', needs: ['A'], status: '待派发', optional: false },
    { id: 'C', needs: [], status: '待派发', optional: false },
  ]);
  assert.deepEqual(result.levels, [['A', 'C'], ['B']]);
  assert.deepEqual(result.ready, ['B', 'C']);
});

test('graph counts completed work and excludes skipped optional nodes', () => {
  const result = graph([
    { id: 'done', needs: [], status: '已验收', optional: false },
    { id: 'skip', needs: [], status: '已跳过', optional: true },
    { id: 'next', needs: ['skip'], status: '待派发', optional: false },
  ]);
  assert.equal(result.done, 1);
  assert.equal(result.total, 2);
  assert.equal(result.percent, 50);
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.ready, ['next']);
});

test('graph rejects empty, cyclic, and unknown-dependency inputs', () => {
  assert.throws(() => graph([]), Error);
  assert.throws(() => graph([
    { id: 'a', needs: ['b'], status: '待派发', optional: false },
    { id: 'b', needs: ['a'], status: '待派发', optional: false },
  ]), Error);
  assert.throws(() => graph([
    { id: 'a', needs: ['missing'], status: '待派发', optional: false },
  ]), Error);
});

test('compareEvidence sorts and classifies file changes', () => {
  const result = compareEvidence(
    { files: [{ name: 'b', hash: 'old' }, { name: 'gone', hash: 'x' }], checks: [], metrics: [] },
    { files: [{ name: 'new', hash: 'x' }, { name: 'b', hash: 'new' }], checks: [], metrics: [] },
  );
  assert.deepEqual(result.changes, [
    { name: 'b', kind: '修改' },
    { name: 'gone', kind: '删除' },
    { name: 'new', kind: '新增' },
  ]);
});

test('compareEvidence labels missing, regressed, and repaired checks', () => {
  const result = compareEvidence(
    { files: [], checks: [{ name: 'regress', ok: true }, { name: 'repair', ok: false }], metrics: [] },
    { files: [], checks: [{ name: 'repair', ok: true }, { name: 'regress', ok: false }], metrics: [] },
  );
  assert.deepEqual(result.checks, [
    { name: 'regress', before: true, after: false, label: '退步' },
    { name: 'repair', before: false, after: true, label: '修复' },
  ]);
});

test('compareEvidence marks missing checks and computes sorted finite metric deltas', () => {
  const result = compareEvidence(
    { files: [], checks: [{ name: 'old', ok: null }], metrics: [
      { name: 'z', value: 4, unit: 'ms' }, { name: 'a', value: 2, unit: 'count' },
      { name: 'invalid', value: NaN, unit: 'x' },
    ] },
    { files: [], checks: [], metrics: [
      { name: 'z', value: 7, unit: 'ms' }, { name: 'a', value: 5, unit: 'count' },
      { name: 'invalid', value: 1, unit: 'x' },
    ] },
  );
  assert.deepEqual(result.checks, [{ name: 'old', before: null, after: null, label: '待核对' }]);
  assert.deepEqual(result.metrics, [
    { name: 'a', unit: 'count', before: 2, after: 5, delta: 3 },
    { name: 'z', unit: 'ms', before: 4, after: 7, delta: 3 },
  ]);
});
