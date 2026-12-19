import { h, mount } from './dom.js';
import { getAllCards, putCards, deleteCard } from '../data/store.js';
import { isNew, setBox, INTERVAL_DAYS } from '../core/scheduler.js';
import { setPicked } from './selection.js';

// 勾选的词；改/重置/删之后页面会重新渲染，所以放在模块里保留
const chosen = new Set();
let query = ''; // 搜索词；改词后重新渲染时保留
const BOX_OPTIONS = INTERVAL_DAYS.map((days, box) => ({
  box, short: `盒${box}`, label: days === 0 ? `盒${box}（今天）` : `盒${box}（${days} 天后）`,
}));

// 搜索词按空格拆成多个关键词，全部出现在 英文 / 中文 / 批次名 里才算匹配
const terms = (q) => q.trim().toLowerCase().split(/\s+/).filter(Boolean);
const matches = (c, ts) => {
  if (!ts.length) return true;
  const hay = `${c.en} ${c.zh} ${c.batch}`.toLowerCase();
  return ts.every((t) => hay.includes(t));
};

function dueText(c, now) {
  if (isNew(c)) return '新词';
  const days = Math.ceil((c.dueAt - now) / 86400000);
  return days <= 0 ? '今天' : `${days} 天后`;
}

export async function render(root, { navigate }) {
  const cards = await getAllCards();
  const now = Date.now();
  const existing = new Set(cards.map((c) => c.id));
  for (const id of [...chosen]) if (!existing.has(id)) chosen.delete(id); // 已删除的词不再保留勾选
  const batches = new Map();
  for (const c of cards.sort((a, b) => a.createdAt - b.createdAt)) (batches.get(c.batch) ?? batches.set(c.batch, []).get(c.batch)).push(c);
  // 最近导入的批次排在最上面；list 已按 createdAt 升序，末尾那个就是该批次最近导入的词
  const newestFirst = [...batches.entries()].sort((a, b) => b[1].at(-1).createdAt - a[1].at(-1).createdAt);

  const reload = () => render(root, { navigate });
  const edit = async (c) => {
    const en = prompt('英文', c.en); if (en === null) return;
    const zh = prompt('中文', c.zh); if (zh === null) return;
    if (en.trim() && zh.trim()) { await putCards([{ ...c, en: en.trim(), zh: zh.trim() }]); reload(); }
  };
  // 单个词改盒子：到期日按盒子间隔自动算
  const changeBox = async (c, box) => {
    await putCards([setBox(c, box, new Date())]);
    reload();
  };
  const boxSelect = (c) => {
    const sel = h('select', { class: 'box-select', 'aria-label': `调整 ${c.en} 的盒子` },
      ...(isNew(c) ? [h('option', { value: '', selected: true }, '新词')] : []),
      ...BOX_OPTIONS.map((o) => h('option', { value: o.box, selected: !isNew(c) && o.box === c.box }, o.short)));
    sel.addEventListener('change', () => { if (sel.value !== '') changeBox(c, Number(sel.value)); });
    return sel;
  };

  // 勾选只更新底部栏和各批次的“全选”，不重画整页
  const startBtn = h('button', { onclick: () => { setPicked([...chosen]); navigate('dictation'); } });
  const clearBtn = h('button', { class: 'secondary', onclick: () => { chosen.clear(); syncBoxes(); } }, '清空');
  const batchBoxSel = h('select', { class: 'box-select', 'aria-label': '批量调整盒子' },
    ...BOX_OPTIONS.map((o) => h('option', { value: o.box }, o.label)));
  const batchBoxBtn = h('button', { class: 'secondary' }, '批量调整盒子');
  batchBoxBtn.addEventListener('click', async () => {
    const box = Number(batchBoxSel.value);
    const now = new Date();
    await putCards(cards.filter((c) => chosen.has(c.id)).map((c) => setBox(c, box, now)));
    reload();
  });
  const selbar = h('div', { class: 'selbar' },
    h('div', { class: 'row' }, startBtn, clearBtn),
    h('div', { class: 'row batch-row' }, batchBoxSel, batchBoxBtn));
  const rowBoxes = new Map(); // id -> checkbox
  const batchViews = []; // [{ card, box, list, rows: [{ c, tr }] }]
  function syncBoxes() {
    const ts = terms(query);
    for (const [id, box] of rowBoxes) box.checked = chosen.has(id);
    for (const { box, list } of batchViews) {
      const vis = list.filter((c) => matches(c, ts));
      const picked = vis.filter((c) => chosen.has(c.id)).length;
      box.checked = vis.length > 0 && picked === vis.length;
      box.indeterminate = picked > 0 && picked < vis.length;
    }
    startBtn.textContent = `听写选中的 ${chosen.size} 个词`;
    startBtn.disabled = chosen.size === 0;
    clearBtn.disabled = chosen.size === 0;
    batchBoxBtn.disabled = chosen.size === 0;
    batchBoxSel.disabled = chosen.size === 0;
  }
  const toggle = (id, on) => { if (on) chosen.add(id); else chosen.delete(id); syncBoxes(); };

  const title = h('h1');
  const noResult = h('div', { class: 'notice' }, '没有找到匹配的词');
  const searchInput = h('input', {
    type: 'search', placeholder: '搜索英文、中文或批次名', value: query,
    autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
  });
  const clearSearch = h('button', { class: 'secondary small', onclick: () => { query = ''; searchInput.value = ''; applyFilter(); searchInput.focus(); } }, '清除');
  searchInput.addEventListener('input', () => { query = searchInput.value; applyFilter(); });

  function applyFilter() {
    const ts = terms(query);
    let shown = 0;
    for (const v of batchViews) {
      let n = 0;
      for (const { c, tr } of v.rows) {
        const ok = matches(c, ts);
        tr.style.display = ok ? '' : 'none';
        if (ok) n++;
      }
      v.card.style.display = n ? '' : 'none';
      v.box.disabled = n === 0;
      shown += n;
    }
    title.textContent = ts.length ? `词表（找到 ${shown} / 共 ${cards.length}）` : `词表（${cards.length}）`;
    noResult.style.display = ts.length && shown === 0 ? '' : 'none';
    clearSearch.style.display = query ? '' : 'none';
    syncBoxes();
  }

  mount(root,
    title,
    h('div', { class: 'row search-row' }, searchInput, clearSearch),
    noResult,
    selbar,
    h('div', { class: 'muted' }, '勾选今天要听写的词，再点上面的按钮开始；也可以勾选多个词后批量调整盒子。'),
    ...newestFirst.map(([batch, list]) => {
      const allBox = h('input', { type: 'checkbox', 'aria-label': `全选 ${batch}` });
      allBox.addEventListener('change', () => {
        const ts = terms(query);
        for (const c of list) {
          if (!matches(c, ts)) continue; // 搜索时只全选当前显示出来的词
          if (allBox.checked) chosen.add(c.id); else chosen.delete(c.id);
        }
        syncBoxes();
      });
      const rows = [];
      const card = h('div', { class: 'card' },
        h('h2', { class: 'batch-title' }, allBox, `${batch}（${list.length}）`),
        h('table', {}, ...list.map((c) => {
          const box = h('input', { type: 'checkbox', 'aria-label': `选择 ${c.en}` });
          box.addEventListener('change', () => toggle(c.id, box.checked));
          rowBoxes.set(c.id, box);
          const tr = h('tr', {},
            h('td', { class: 'pick' }, box),
            h('td', {}, c.en), h('td', {}, c.zh),
            h('td', {}, h('div', { class: 'row box-cell' }, boxSelect(c), h('span', { class: 'muted' }, dueText(c, now)))),
            h('td', {}, h('div', { class: 'row' },
              h('button', { class: 'small secondary', onclick: () => edit(c) }, '改'),
              h('button', { class: 'small secondary', onclick: async () => { await putCards([{ ...c, box: 0, dueAt: 0, reps: 0, lapses: 0, firstSeenAt: null, lastCorrectOn: null }]); reload(); } }, '重置'),
              h('button', { class: 'small danger', onclick: async () => { if (confirm(`删除 ${c.en}？`)) { await deleteCard(c.id); reload(); } } }, '删'))));
          rows.push({ c, tr });
          return tr;
        })));
      batchViews.push({ card, box: allBox, list, rows });
      return card;
    }),
    h('button', { class: 'secondary', onclick: () => navigate('home') }, '返回'),
  );
  applyFilter();
}
