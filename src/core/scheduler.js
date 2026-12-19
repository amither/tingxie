export const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];
export const MAX_BOX = INTERVAL_DAYS.length - 1;

// 本地时间 now 所在日往后 offset 天的零点时间戳
function dayStart(now, offset = 0) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d.getTime();
}

// crypto.randomUUID 只在 HTTPS/localhost 下可用；局域网 http 访问时退回到随机串
export function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
}

export function newCard({ en, zh, batch }, now = new Date()) {
  return {
    id: newId(),
    en, zh, batch,
    box: 0, dueAt: 0, reps: 0, lapses: 0,
    createdAt: now.getTime(),
    firstSeenAt: null,
    lastCorrectOn: null, // 上次写对（计入升级）的本地日期零点；同一个词每天最多升一级
  };
}

export const isNew = (c) => c.firstSeenAt == null;

const seenAt = (c, now) => (c.firstSeenAt == null ? now.getTime() : c.firstSeenAt);

// 写对：盒子 +1，按间隔算下次到期日。同一个词同一天最多升一级：当天已经写对过，就不再升级、到期日也不变
export function gradeCorrect(c, now) {
  const today = dayStart(now, 0);
  if (c.lastCorrectOn === today) return { ...c, reps: c.reps + 1 };
  const box = Math.min(c.box + 1, MAX_BOX);
  return {
    ...c, box, dueAt: dayStart(now, INTERVAL_DAYS[box]), reps: c.reps + 1,
    firstSeenAt: seenAt(c, now), lastCorrectOn: today,
  };
}

// 写错：归零，本轮原地重写
export function markWrong(c, now) {
  return { ...c, box: 0, lapses: c.lapses + 1, dueAt: now.getTime(), firstSeenAt: seenAt(c, now) };
}

// 写错后重试才写对：盒子保持 0，明天再考；也算当天已经写对过，同一天再写对不升级
export function markRetryCorrect(c, now) {
  return {
    ...c, box: 0, dueAt: dayStart(now, 1),
    firstSeenAt: seenAt(c, now), lastCorrectOn: dayStart(now, 0),
  };
}

// 手动设置盒子（词表里单个或批量调整）：到期日按盒子的间隔自动算（盒 0 = 今天，盒 1 = 1 天后，…）。
// 新词设了盒子就当成已学词；清掉当天已写对记录，之后写对可以正常升级
export function setBox(c, box, now = new Date()) {
  const b = Math.max(0, Math.min(MAX_BOX, Math.round(Number(box))));
  return {
    ...c, box: b, dueAt: dayStart(now, INTERVAL_DAYS[b]),
    firstSeenAt: c.firstSeenAt ?? now.getTime(), lastCorrectOn: null,
  };
}

function newAvailable(cards, now, newPerDay) {
  const today = dayStart(now, 0);
  const newToday = cards.filter((c) => !isNew(c) && c.firstSeenAt >= today).length;
  return Math.max(0, newPerDay - newToday);
}

// 最近导入的批次排前面（批次的“导入时间”取批内最晚的 createdAt）；同一批按导入顺序
function batchOrder(cards) {
  const latest = new Map();
  for (const c of cards) latest.set(c.batch, Math.max(latest.get(c.batch) ?? 0, c.createdAt));
  return (a, b) => latest.get(b.batch) - latest.get(a.batch)
    || (a.batch < b.batch ? -1 : a.batch > b.batch ? 1 : 0)
    || a.createdAt - b.createdAt;
}

// 复习优先级：盒子低的优先，同盒子按到期时间早的优先；都相同时最近导入的批次优先
const reviewOrder = (byBatch) => (a, b) => a.box - b.box || a.dueAt - b.dueAt || byBatch(a, b);

// 今天到期要复习的词（学过的、到期时间已到），按听写时挑词的顺序排好
export function dueCards(cards, now) {
  const t = now instanceof Date ? now.getTime() : now;
  return cards.filter((c) => !isNew(c) && c.dueAt <= t).sort(reviewOrder(batchOrder(cards)));
}

// 每轮词数：正整数，或 'all' 表示全部要复习的词（不限每轮词数）
const roundSize = (sessionSize) => (sessionSize === 'all' ? Infinity : sessionSize);

export function pickSession(cards, now, { sessionSize, newPerDay }) {
  const byBatch = batchOrder(cards);
  const size = roundSize(sessionSize);
  // 先取新词：最近导入的批次优先
  const pool = cards.filter(isNew).sort(byBatch);
  const fresh = pool.slice(0, Math.min(size, newAvailable(cards, now, newPerDay)));
  // 名额有剩余再用到期词补
  const due = dueCards(cards, now).slice(0, size - fresh.length);
  return fresh.concat(due);
}

// 今天的任务做完后的“额外练习”：只练学过的词，最容易忘的优先（盒子低、到期早）。
// exclude 里是已经练过的词，排到后面；名额不够时才补回来。
export function pickPractice(cards, size, exclude = new Set()) {
  const learned = cards
    .filter((c) => !isNew(c))
    .sort(reviewOrder(batchOrder(cards)));
  const fresh = learned.filter((c) => !exclude.has(c.id));
  const repeats = learned.filter((c) => exclude.has(c.id));
  return fresh.concat(repeats).slice(0, roundSize(size));
}

export function summary(cards, now, { newPerDay }) {
  const due = dueCards(cards, now).length;
  const freshCount = cards.filter(isNew).length;
  return { due, newAvail: Math.min(freshCount, newAvailable(cards, now, newPerDay)) };
}
