import { h, mount } from './dom.js';
import { INTERVAL_DAYS } from '../core/scheduler.js';
import { getSettings } from '../data/store.js';

// 盒子 1..5 对应的间隔天数（来自 scheduler.js 的 INTERVAL_DAYS，避免两处不一致）
const BOX_ROWS = [1, 2, 3, 4, 5].map((box) => [box, INTERVAL_DAYS[box]]);

export async function render(root, { navigate }) {
  const { sessionSize, newPerDay } = await getSettings();
  mount(root,
    h('h1', {}, '复习规则'),
    h('div', { class: 'card' },
      h('h2', {}, '1. 每个词有 0–5 个“盒子”'),
      h('div', { class: 'muted' }, '盒子越高，说明越熟了，隔得越久再考。一次写对升一级，写错退回 0。'),
      h('table', {},
        h('tr', {}, h('th', {}, '写对后盒子'), h('th', {}, '下次复习')),
        ...BOX_ROWS.map(([box, days]) => h('tr', {}, h('td', {}, `盒 ${box}`), h('td', {}, `${days} 天后${box === 5 ? '（最高）' : ''}`)))),
      h('div', { class: 'muted' }, '“1 天后”指从第二天零点起算。'),
    ),
    h('div', { class: 'card' },
      h('h2', {}, '2. 写对、写错怎么变'),
      h('table', {},
        h('tr', {}, h('th', {}, '这次听写'), h('th', {}, '盒子'), h('th', {}, '下次出现')),
        h('tr', {}, h('td', {}, '一次写对'), h('td', {}, '升一级（最高 5）'), h('td', {}, '按上表的间隔')),
        h('tr', {}, h('td', {}, '写错'), h('td', {}, '归 0'), h('td', {}, '不跳下一个，马上重写同一个词，直到写对')),
        h('tr', {}, h('td', {}, '写错后重试写对'), h('td', {}, '保持 0'), h('td', {}, '明天再考')),
      ),
      h('div', { class: 'muted' }, '同一个词同一天最多升一级：当天已经写对过的词（包括写错后重试写对的），再写对不会继续升级。'),
    ),
    h('div', { class: 'card' },
      h('h2', {}, '3. 每次听写怎么挑词'),
      h('div', {}, sessionSize === 'all'
        ? '每轮词数设为“全部要复习的词”：每轮把当天的新词和到期要复习的词全部听完（设置里可改）。'
        : `每轮最多 ${sessionSize} 个词（设置里可手动改数字，或选“全部要复习的词”）。`),
      h('div', {}, `先放新词：每天最多 ${newPerDay} 个（设置里可改）。当天已经出现过的新词也算进这个上限。`),
      h('div', {}, '名额还有剩，再用到期要复习的词补。'),
      h('div', { class: 'muted' }, '新词顺序：最近导入的批次优先，同一批按导入顺序。'),
      h('div', { class: 'muted' }, '到期词顺序：① 盒子低的优先 → ② 同盒子到期早的优先 → ③ 都一样时最近导入的批次优先，同一批按导入顺序。'),
      h('div', { class: 'muted' }, '新词直接进入听写，不需要先预习。'),
    ),
    h('div', { class: 'card' },
      h('h2', {}, '4. 首页的数字'),
      h('div', {}, '“今天要复习 N 个词”：学过的、到期时间已到的词的总数，点“查看今天要复习的词”可以看到具体是哪些。'),
      h('div', {}, '“新词 M 个”：今天还能出的新词数，受每天新词上限和剩余新词数限制。'),
    ),
    h('div', { class: 'card' },
      h('h2', {}, '5. 今天的任务做完后'),
      h('div', {}, '首页按钮会变成“再练一轮”：只练学过的词，按盒子低、到期早、最近导入批次的顺序轮流练。'),
      h('div', {}, '再练一轮和正常听写一样：写对会升级盒子，但同一个词同一天最多升一级（当天已经写对过的词再写对不会继续升）；写错照常记录（盒子归 0，明天再考）。'),
    ),
    h('div', { class: 'card' },
      h('h2', {}, '6. 其他'),
      h('div', {}, '词表里的“重置”会把词变回新词，盒子归 0，重新安排。'),
      h('div', {}, '在词表里勾选自选听写时：新词和已到期的词写对照常记录；还没到期的词写对不改变计划，写错照常记录。'),
    ),
    h('div', { class: 'row' },
      h('button', { onclick: () => navigate('review') }, '看今天要复习的词'),
      h('button', { class: 'secondary', onclick: () => navigate('home') }, '返回')),
  );
}
