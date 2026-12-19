import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INTERVAL_DAYS, newCard, isNew, gradeCorrect, markWrong, markRetryCorrect,
  pickSession, pickPractice, summary, dueCards, setBox,
} from '../src/core/scheduler.js';

const NOW = new Date(2026, 10, 10, 15, 30); // 2026-11-10 15:30 本地时间
const day = (offset) => { const d = new Date(2026, 10, 10 + offset); return d.getTime(); };
const card = (over = {}) => ({ ...newCard({ en: 'cat', zh: '猫', batch: 'L8' }, NOW), ...over });

test('newCard 初始为新词', () => {
  const c = newCard({ en: 'cat', zh: '猫', batch: 'L8' }, NOW);
  assert.equal(c.box, 0);
  assert.equal(c.firstSeenAt, null);
  assert.ok(isNew(c));
  assert.ok(c.id);
});

test('gradeCorrect: 盒子 +1，按间隔算到期日（当天零点起算）', () => {
  const c = gradeCorrect(card(), NOW);
  assert.equal(c.box, 1);
  assert.equal(c.dueAt, day(1));
  assert.equal(c.reps, 1);
  assert.equal(c.firstSeenAt, NOW.getTime());
  assert.ok(!isNew(c));
});

test('gradeCorrect: 逐级拉长间隔，封顶 30 天（不同天依次写对）', () => {
  let c = card();
  const dues = [];
  for (let i = 0; i < 7; i++) {
    c = gradeCorrect(c, new Date(2026, 10, 10 + i, 15, 30));
    dues.push([c.box, c.dueAt]);
  }
  assert.deepEqual(dues.map((d) => d[0]), [1, 2, 3, 4, 5, 5, 5]);
  assert.deepEqual(dues.map((d) => d[1]), [day(1), day(4), day(9), day(17), day(34), day(35), day(36)]);
  assert.deepEqual(INTERVAL_DAYS, [0, 1, 3, 7, 14, 30]);
});

test('gradeCorrect: 同一天多次写对只升一级，到期时间不变', () => {
  const a = gradeCorrect(card(), NOW);
  assert.equal(a.box, 1);
  const b = gradeCorrect(a, new Date(2026, 10, 10, 21, 0)); // 同一天晚上
  assert.equal(b.box, 1);
  assert.equal(b.dueAt, day(1));
  const c = gradeCorrect(b, new Date(2026, 10, 11, 8, 0)); // 第二天
  assert.equal(c.box, 2);
  assert.equal(c.dueAt, day(4));
});

test('gradeCorrect: 旧数据没有 lastCorrectOn 字段时照常升级', () => {
  const old = card();
  delete old.lastCorrectOn;
  assert.equal(gradeCorrect(old, NOW).box, 1);
});

test('gradeCorrect: 写错后重试写对也算当天已写对，同一天再写对不升级', () => {
  const c = markRetryCorrect(markWrong(card({ box: 2 }), NOW), NOW);
  assert.equal(c.box, 0);
  const sameDay = gradeCorrect(c, new Date(2026, 10, 10, 20, 0));
  assert.equal(sameDay.box, 0);
  assert.equal(sameDay.dueAt, day(1)); // 仍是明天，不会变成今天到期
  assert.equal(gradeCorrect(c, new Date(2026, 10, 11, 8, 0)).box, 1);
});

test('markWrong: 盒子归 0，lapses +1，立即到期', () => {
  const c = markWrong(card({ box: 3, reps: 3 }), NOW);
  assert.equal(c.box, 0);
  assert.equal(c.lapses, 1);
  assert.equal(c.dueAt, NOW.getTime());
  assert.equal(c.reps, 3);
  assert.equal(c.firstSeenAt, NOW.getTime());
});

test('markRetryCorrect: 盒子保持 0，明天到期', () => {
  const c = markRetryCorrect(markWrong(card(), NOW), NOW);
  assert.equal(c.box, 0);
  assert.equal(c.dueAt, day(1));
  assert.equal(c.lapses, 1);
});

test('函数不修改入参', () => {
  const c = card();
  gradeCorrect(c, NOW);
  assert.equal(c.box, 0);
});

const SETTINGS = { sessionSize: 10, newPerRound: 5 };
const seen = (over) => card({ firstSeenAt: day(-3), ...over });

test('pickSession: 先取到期词，盒子低优先，同盒子按到期时间', () => {
  const a = seen({ id: 'a', box: 2, dueAt: day(-1) });
  const b = seen({ id: 'b', box: 0, dueAt: day(-2) });
  const c = seen({ id: 'c', box: 0, dueAt: day(-5) });
  const notDue = seen({ id: 'd', box: 1, dueAt: day(2) });
  const ids = pickSession([a, b, c, notDue], NOW, SETTINGS).map((x) => x.id);
  assert.deepEqual(ids, ['c', 'b', 'a']);
});

test('pickSession: 先取新词，名额有剩余再用到期词补', () => {
  const due = seen({ id: 'due', dueAt: day(-1) });
  const fresh = [1, 2, 3, 4].map((i) => card({ id: 'n' + i, createdAt: i }));
  const ids = pickSession([due, ...fresh], NOW, { sessionSize: 3, newPerRound: 5 }).map((x) => x.id);
  assert.deepEqual(ids, ['n1', 'n2', 'n3']); // 新词已占满，到期词排不上
  const more = pickSession([due, ...fresh], NOW, { sessionSize: 10, newPerRound: 2 }).map((x) => x.id);
  assert.deepEqual(more, ['n1', 'n2', 'due']); // 新词受每轮新词上限约束，余下名额给到期词
});

test('pickSession: 每轮新词上限按轮算，不扣当天已出现过的新词', () => {
  const todays = [1, 2].map((i) => card({ id: 't' + i, firstSeenAt: NOW.getTime(), dueAt: day(1), box: 1 }));
  const fresh = [1, 2, 3, 4].map((i) => card({ id: 'n' + i, createdAt: i }));
  const ids = pickSession([...todays, ...fresh], NOW, { sessionSize: 10, newPerRound: 3 }).map((x) => x.id);
  assert.deepEqual(ids, ['n1', 'n2', 'n3']);
  // 这一轮答完后再开下一轮，仍然可以出 3 个新词
  const after = [...todays.map((c) => ({ ...c, box: 2, dueAt: day(2) })), ...fresh.map((c, i) => (i < 3 ? { ...c, firstSeenAt: NOW.getTime(), box: 1, dueAt: day(1) } : c))];
  assert.deepEqual(pickSession(after, new Date(2026, 10, 10, 16, 0), { sessionSize: 10, newPerRound: 3 }).map((x) => x.id), ['n4']);
});

test('pickSession: 没有可出的词返回空数组', () => {
  assert.deepEqual(pickSession([], NOW, SETTINGS), []);
});

test('summary: 统计到期词与下一轮可出的新词数（受每轮词数和每轮新词上限限制）', () => {
  const due = seen({ id: 'due', dueAt: day(-1) });
  const fresh = [1, 2, 3].map((i) => card({ id: 'n' + i }));
  assert.deepEqual(summary([due, ...fresh], NOW, { sessionSize: 10, newPerRound: 2 }), { due: 1, newAvail: 2 });
  assert.deepEqual(summary([due, ...fresh], NOW, { sessionSize: 2, newPerRound: 5 }), { due: 1, newAvail: 2 });
  assert.deepEqual(summary([due, ...fresh], NOW, { sessionSize: 'all', newPerRound: 5 }), { due: 1, newAvail: 3 });
});

test('newCard: 没有 crypto.randomUUID（局域网 http）时仍能生成不重复的 id', () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
  try {
    const a = newCard({ en: 'a', zh: '啊', batch: 'x' }, NOW);
    const b = newCard({ en: 'b', zh: '波', batch: 'x' }, NOW);
    assert.ok(a.id && b.id);
    assert.notEqual(a.id, b.id);
  } finally {
    Object.defineProperty(globalThis, 'crypto', desc);
  }
});

test('pickSession: 新词优先从最近导入的批次选，批内保持导入顺序', () => {
  const mk = (id, batch, createdAt) => card({ id, batch, createdAt });
  const cards = [
    mk('old1', 'L7', 100), mk('old2', 'L7', 101),
    mk('new2', 'L8', 201), mk('new1', 'L8', 200),
  ];
  const ids = pickSession(cards, NOW, { sessionSize: 3, newPerRound: 5 }).map((x) => x.id);
  assert.deepEqual(ids, ['new1', 'new2', 'old1']);
});

test('pickSession: 到期词同一盒子、到期时间相同时，最近导入的批次优先，批内保持导入顺序', () => {
  const mk = (id, batch, createdAt) => seen({ id, batch, createdAt, box: 1, dueAt: day(-1) });
  const cards = [mk('old1', 'L7', 100), mk('old2', 'L7', 101), mk('new2', 'L8', 201), mk('new1', 'L8', 200), mk('oldest', 'L6', 50)];
  const ids = pickSession(cards, NOW, { sessionSize: 10, newPerRound: 0 }).map((x) => x.id);
  assert.deepEqual(ids, ['new1', 'new2', 'old1', 'old2', 'oldest']);
});

test('pickSession: 同盒子内到期早的仍然在前，不受导入时间影响', () => {
  const newer = seen({ id: 'newer', batch: 'L9', createdAt: 900, box: 1, dueAt: day(0) });
  const overdue = seen({ id: 'overdue', batch: 'L7', createdAt: 100, box: 1, dueAt: day(-2) });
  const ids = pickSession([newer, overdue], NOW, { sessionSize: 10, newPerRound: 0 }).map((x) => x.id);
  assert.deepEqual(ids, ['overdue', 'newer']);
});

test('pickPractice: 同一优先级内最近导入的批次优先', () => {
  const a = seen({ id: 'a', batch: 'L7', createdAt: 100, box: 1, dueAt: day(1) });
  const b = seen({ id: 'b', batch: 'L8', createdAt: 200, box: 1, dueAt: day(1) });
  assert.deepEqual(pickPractice([a, b], 10).map((x) => x.id), ['b', 'a']);
});

test('pickPractice: 只练学过的词，盒子低的优先，同盒子按到期时间', () => {
  const a = seen({ id: 'a', box: 3, dueAt: day(5) });
  const b = seen({ id: 'b', box: 1, dueAt: day(4) });
  const c = seen({ id: 'c', box: 1, dueAt: day(2) });
  const fresh = card({ id: 'new' });
  const ids = pickPractice([a, b, c, fresh], 10).map((x) => x.id);
  assert.deepEqual(ids, ['c', 'b', 'a']);
});

test('pickPractice: 受 size 限制；排除的词排到后面，名额不够时才补', () => {
  const cards = ['a', 'b', 'c', 'd'].map((id, i) => seen({ id, box: 1, dueAt: day(i + 1) }));
  assert.deepEqual(pickPractice(cards, 2).map((x) => x.id), ['a', 'b']);
  assert.deepEqual(pickPractice(cards, 2, new Set(['a', 'b'])).map((x) => x.id), ['c', 'd']);
  assert.deepEqual(pickPractice(cards, 3, new Set(['a', 'b', 'c'])).map((x) => x.id), ['d', 'a', 'b']);
});

test('pickPractice: 没有学过的词返回空数组', () => {
  assert.deepEqual(pickPractice([card({ id: 'n' })], 10), []);
  assert.deepEqual(pickPractice([], 10), []);
});

test('dueCards: 只含今天到期的学过的词，按复习优先级排序（盒子低→到期早→最近导入批次）', () => {
  const overdue = seen({ id: 'overdue', box: 0, dueAt: day(-2), batch: 'L6', createdAt: 10 });
  const a = seen({ id: 'a', box: 1, dueAt: day(-1), batch: 'L7', createdAt: 100 });
  const b = seen({ id: 'b', box: 1, dueAt: day(-1), batch: 'L8', createdAt: 200 });
  const future = seen({ id: 'future', box: 0, dueAt: day(1) });
  const fresh = card({ id: 'fresh' });
  assert.deepEqual(dueCards([a, b, overdue, future, fresh], NOW).map((x) => x.id), ['overdue', 'b', 'a']);
  assert.equal(dueCards([future, fresh], NOW).length, 0);
});

test('pickSession: sessionSize 为 all 时，新词（受每天上限）和到期词全部选出', () => {
  const due = [1, 2, 3].map((i) => seen({ id: 'd' + i, dueAt: day(-i), box: 1 }));
  const fresh = [1, 2, 3, 4].map((i) => card({ id: 'n' + i, createdAt: i }));
  const ids = pickSession([...due, ...fresh], NOW, { sessionSize: 'all', newPerRound: 2 }).map((x) => x.id);
  assert.deepEqual(ids, ['n1', 'n2', 'd3', 'd2', 'd1']);
});

test('pickPractice: size 为 all 时返回所有学过的词', () => {
  const learned = [1, 2, 3].map((i) => seen({ id: 'l' + i, box: i, dueAt: day(i) }));
  assert.equal(pickPractice(learned, 'all').length, 3);
});

test('setBox: 设置盒子并自动按间隔算到期日（盒 0 今天，盒 1 明天，盒 2 三天后……）', () => {
  const c = seen({ box: 2, dueAt: day(5) });
  assert.equal(setBox(c, 0, NOW).box, 0);
  assert.equal(setBox(c, 0, NOW).dueAt, day(0));
  assert.equal(setBox(c, 1, NOW).dueAt, day(1));
  assert.equal(setBox(c, 2, NOW).dueAt, day(3));
  assert.equal(setBox(c, 4, NOW).dueAt, day(14));
  assert.equal(setBox(c, 5, NOW).dueAt, day(30));
});

test('setBox: 新词设了盒子就变成已学词；清掉当天已写对记录；不修改入参', () => {
  const fresh = card();
  const c = setBox(fresh, 2, NOW);
  assert.equal(c.box, 2);
  assert.equal(c.firstSeenAt, NOW.getTime());
  assert.ok(!isNew(c));
  assert.equal(c.dueAt, day(3));
  const d = setBox(seen({ lastCorrectOn: day(0) }), 1, NOW);
  assert.equal(d.lastCorrectOn, null);
  assert.equal(fresh.box, 0);
  assert.equal(fresh.firstSeenAt, null);
});

test('setBox: 超出 0–5 的范围会夹到边界', () => {
  const c = seen({ box: 1 });
  assert.equal(setBox(c, 9, NOW).box, 5);
  assert.equal(setBox(c, -1, NOW).box, 0);
});
