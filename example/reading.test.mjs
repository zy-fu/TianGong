import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readingStats } from './reading.mjs';

test('输入不是数组时按空数组统计且结果只含约定字段', () => {
  const expected = { total: 0, finished: 0, remaining: 0, minutes: 0 };
  const inputs = [
    null,
    undefined,
    0,
    '',
    true,
    {},
    { length: 1, 0: { title: '类数组', done: false, minutes: 10 } },
    new Set([{ title: '集合', done: false, minutes: 5 }]),
  ];

  for (const input of inputs) {
    assert.deepEqual(readingStats(input), expected);
  }

  const empty = readingStats([]);
  assert.deepEqual(empty, expected);
  assert.deepEqual(Object.keys(empty).sort(), [
    'finished',
    'minutes',
    'remaining',
    'total',
  ]);
});

test('分别统计完成与未完成条目并只累加未完成条目的分钟', () => {
  const items = [
    { title: '已读完的小说', done: true, minutes: 30 },
    { title: '读到一半的散文', done: false, minutes: 45 },
    { title: '刚开始的传记', done: false, minutes: 0 },
    { title: '已读完的诗集', done: true, minutes: 120 },
  ];

  const result = readingStats(items);

  assert.deepEqual(result, {
    total: 4,
    finished: 2,
    remaining: 2,
    minutes: 45,
  });
  assert.deepEqual(Object.keys(result).sort(), [
    'finished',
    'minutes',
    'remaining',
    'total',
  ]);
});

test('done 必须严格等于 true 才算完成', () => {
  const items = [
    { title: '数字一', done: 1, minutes: 10 },
    { title: '字符串真', done: 'true', minutes: 5 },
    { title: '对象真', done: {}, minutes: 7 },
    { title: '显式假', done: false, minutes: 3 },
    { title: '缺少 done 字段', minutes: 2 },
  ];

  assert.deepEqual(readingStats(items), {
    total: 5,
    finished: 0,
    remaining: 5,
    minutes: 27,
  });
});

test('忽略空值、非对象、数组以及标题不是非空字符串的条目', () => {
  const arrayWithTitle = Object.assign(['数组带标题'], {
    title: '数组带标题',
    done: false,
    minutes: 9,
  });
  const items = [
    null,
    undefined,
    0,
    '书',
    true,
    ['数组条目'],
    arrayWithTitle,
    { done: true, minutes: 9 },
    { title: '', done: true, minutes: 9 },
    { title: 123, done: false, minutes: 9 },
    { title: null, done: false, minutes: 9 },
    { title: undefined, done: false, minutes: 9 },
    { title: '唯一有效条目', done: false, minutes: 15 },
  ];

  assert.deepEqual(readingStats(items), {
    total: 1,
    finished: 0,
    remaining: 1,
    minutes: 15,
  });
});

test('剩余分钟只累加未完成条目的非负安全整数', () => {
  const items = [
    { title: '有效一', done: false, minutes: 12 },
    { title: '有效零', done: false, minutes: 0 },
    { title: '负数', done: false, minutes: -5 },
    { title: '小数', done: false, minutes: 3.5 },
    { title: '非数', done: false, minutes: NaN },
    { title: '无穷', done: false, minutes: Infinity },
    { title: '数字字符串', done: false, minutes: '10' },
    { title: '空值', done: false, minutes: null },
    { title: '缺省', done: false },
    { title: '超出安全整数', done: false, minutes: Number.MAX_SAFE_INTEGER + 1 },
    { title: '已完成大额', done: true, minutes: 99 },
  ];

  assert.deepEqual(readingStats(items), {
    total: 11,
    finished: 1,
    remaining: 10,
    minutes: 12,
  });
});

test('重复标题分别计数', () => {
  const items = [
    { title: '小王子', done: true, minutes: 30 },
    { title: '小王子', done: false, minutes: 20 },
    { title: '小王子', done: false, minutes: 10 },
    { title: '论语', done: false, minutes: 5 },
  ];

  assert.deepEqual(readingStats(items), {
    total: 4,
    finished: 1,
    remaining: 3,
    minutes: 35,
  });
});

test('不修改输入数组及其中的条目对象', () => {
  const items = [
    { title: '甲', done: false, minutes: 15 },
    { title: '', done: true, minutes: 30 },
    null,
    { title: '乙', done: true, minutes: 5 },
    { title: '丙', done: false, minutes: -1 },
    ['数组条目'],
  ];
  const originalRefs = items.slice();
  const snapshot = structuredClone(items);

  const result = readingStats(items);

  assert.deepEqual(result, {
    total: 3,
    finished: 1,
    remaining: 2,
    minutes: 15,
  });
  assert.deepEqual(items, snapshot);
  assert.strictEqual(items.length, originalRefs.length);
  items.forEach((item, index) => {
    assert.strictEqual(item, originalRefs[index]);
  });
});
