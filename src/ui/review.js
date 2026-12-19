import { h, mount } from './dom.js';
import { getAllCards } from '../data/store.js';
import { dueCards } from '../core/scheduler.js';

export async function render(root, { navigate }) {
  const cards = await getAllCards();
  const due = dueCards(cards, new Date());
  mount(root,
    h('h1', {}, `今天要复习的词（${due.length}）`),
    due.length === 0
      ? h('div', { class: 'notice' }, '今天没有要复习的词 🎉')
      : h('div', { class: 'card' },
        h('div', { class: 'muted' }, '按复习优先级排序：盒子低的在前，同盒子到期早的在前。'),
        h('table', {}, ...due.map((c) => h('tr', {},
          h('td', {}, c.en),
          h('td', {}, c.zh),
          h('td', { class: 'muted' }, c.batch),
          h('td', { class: 'muted' }, `盒${c.box}`))))),
    h('div', { class: 'row' },
      due.length ? h('button', { onclick: () => navigate('dictation') }, '开始听写') : '',
      h('button', { class: 'secondary', onclick: () => navigate('rules') }, '复习规则'),
      h('button', { class: 'secondary', onclick: () => navigate('home') }, '返回')),
  );
}
