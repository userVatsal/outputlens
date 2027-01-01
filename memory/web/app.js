import { ask, load } from './engine.js';
import * as store from './store.js';

const $ = (s, root = document) => root.querySelector(s);
const main = $('#main');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const nice = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const money = n => n.toLocaleString('en-GB', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 4 });
const number = v => { const s = String(v).replace(/[,\s$£€%]/g, ''); const n = Number(s); return s && Number.isFinite(n) && n > 0 ? n : null; };
const blank = () => ({ asset: '', side: null, price: '', reason: '', wrong_price: '', days: '', size: '' });

let state, draft = blank(), isExample = false, open = null; // open: which trade has a form showing

// Builds elements without innerHTML, so nothing a person types can become markup.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  return el;
}

let toastTimer;
function toast(message) {
  const t = $('#toast');
  t.textContent = message; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4000);
}

function save() {
  if (isExample) return true;
  try { store.write(state); return true; } catch { toast("This browser wouldn't save that. Download a backup from My rules."); return false; }
}

const cleanDraft = () => ({ asset: draft.asset.trim(), side: draft.side, reason: draft.reason.trim(), price: number(draft.price), wrong_price: number(draft.wrong_price), days: number(draft.days) && Math.max(1, Math.round(number(draft.days))), size: number(draft.size) });

async function copyBrief() {
  const { text } = ask({ op: 'brief', state, draft: cleanDraft(), today: today() });
  const box = $('#brief');
  $('textarea', box).value = text;
  box.showModal();
}
$('#brief-close').onclick = () => $('#brief').close();
$('#brief-copy').onclick = async () => {
  const area = $('#brief textarea');
  try { await navigator.clipboard.writeText(area.value); } catch { area.select(); if (!document.execCommand('copy')) return; }
  $('#brief').close(); toast('Copied. Paste it into any chatbot.');
};

/* ---------- New trade ---------- */
// On a phone the reminders sit just above the save button, so they can't be missed.
const narrow = matchMedia('(max-width: 860px)');
narrow.addEventListener('change', () => { if (state && !['#trades', '#rules'].includes(location.hash)) render(); });

function viewNew() {
  const input = (id, label, placeholder, extra = {}) => h('input', {
    id, 'aria-label': label, placeholder, value: draft[id], autocomplete: 'off', size: Math.max(placeholder.length, 4),
    oninput: e => { draft[id] = e.target.value; refresh(); }, ...extra,
  });
  const numeric = { inputmode: 'decimal' };
  const side = (v, word) => h('label', {}, h('input', { type: 'radio', name: 'side', value: v, checked: draft.side === v, onchange: () => { draft.side = v; refresh(); } }), word);
  const own = state.rules.own;
  const error = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'main' }, 'Remember this trade');
  const recall = h('aside', { class: 'recall', 'aria-label': 'What you said before', 'aria-live': 'polite' });
  let seen = new Set(), shown;

  const ticks = own.map(rule => ({ rule, box: h('input', { type: 'checkbox', onchange: refresh }) }));
  const unkept = () => ticks.filter(t => !t.box.checked).map(t => t.rule);

  function findings() { return ask({ op: 'review', state, draft: cleanDraft(), today: today() }).findings; }

  function refresh() {
    const found = findings();
    const started = draft.asset.trim();
    const past = state.trades.filter(t => t.asset === started.toUpperCase());
    recall.classList.toggle('has', found.length > 0);
    const next = new Set(found.map(f => f.code + f.text));
    const items = found.map(f => h('li', { class: `${f.kind} ${seen.has(f.code + f.text) ? '' : 'fresh'}` }, h('p', {}, f.text), f.quote && h('p', {}, h('mark', {}, f.quote))));
    seen = next;

    let title, lead;
    if (found.length) title = 'Before you do';
    else if (!state.trades.length) { title = 'Nothing remembered yet'; lead = 'Save a trade and your reason waits here. Type the same stock again and you will see what you said last time, and how it went.'; }
    else if (!started) { title = `${state.trades.length} trade${state.trades.length > 1 ? 's' : ''} remembered`; lead = 'Type what you are trading and anything you said about it before will show up here.'; }
    else if (past.length) { title = `You've traded ${started.toUpperCase()} before`; lead = `${past.length} time${past.length > 1 ? 's' : ''}. Nothing you wrote then goes against this.`; }
    else { title = `First time with ${started.toUpperCase()}`; lead = 'Next time, what you write now will be here.'; }

    // Redraw only on a real change, so screen readers aren't interrupted on every key.
    const now = JSON.stringify([title, lead, found]);
    if (now !== shown) recall.replaceChildren(
      h('h2', {}, title), lead ? h('p', { class: 'soft' }, lead) : '', items.length ? h('ul', {}, items) : '',
      state.trades.length ? h('div', { class: 'actions' }, h('button', { type: 'button', class: 'plain', onclick: copyBrief }, 'Copy it all for ChatGPT')) : '',
    );
    shown = now;
    const breaking = found.some(f => f.kind === 'rule') || (started && unkept().length > 0);
    submit.textContent = breaking ? 'Break my rule and save it' : 'Remember this trade';
    error.textContent = '';
  }

  function keep(status) {
    const d = cleanDraft();
    const need = [['asset', d.asset, 'What are you trading?'], ['side', d.side, 'Do you think it goes up or down?'], ['price', d.price, 'What price are you starting from?'], ['reason', d.reason, 'Write your reason. It is the part worth remembering.']];
    const miss = need.find(n => !n[1]);
    const unreadable = ['wrong_price', 'days', 'size'].find(k => draft[k].trim() && !d[k]);
    const found = findings();
    const fix = status === 'open' && found.find(f => f.kind === 'fix');
    if (miss || unreadable || fix) {
      error.textContent = miss ? miss[2] : unreadable ? 'That needs to be a number above zero.' : fix.text;
      const id = miss ? miss[0] : unreadable || 'wrong_price';
      (id === 'side' ? $('.side input') : $(`#${id}`)).focus();
      return;
    }
    const broke = status === 'open' ? [...found.filter(f => f.kind === 'rule').map(f => f.code), ...unkept()] : [];
    state.trades.push({ ...d, id: crypto.randomUUID(), asset: d.asset.toUpperCase(), opened: today(), status, broke, line_moves: [], checks: [], lesson: '', exit_price: null, closed: null });
    if (!save() && !isExample) { state.trades.pop(); return; }
    draft = blank();
    if (status === 'open') location.hash = '#trades'; else render();
    toast(status === 'open' ? 'Remembered.' : "Remembered that you didn't take it, and why you nearly did.");
  }

  const form = h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); keep('open'); } },
    h('div', { class: 'sentence' },
      h('p', {}, 'I think ', input('asset', 'What you are trading', 'a stock', { maxlength: 20, autocapitalize: 'characters', spellcheck: 'false' }), ' will go ',
        h('span', { class: 'side', role: 'radiogroup', 'aria-label': 'Direction' }, side('up', 'up'), side('down', 'down')), ' from ', input('price', 'Price now', 'price', numeric), '.'),
      h('p', {}, 'Because ', h('textarea', { id: 'reason', 'aria-label': 'Your reason', placeholder: 'your reason, in your own words', maxlength: 2000, rows: 2, value: draft.reason, oninput: e => { draft.reason = e.target.value; refresh(); } })),
      h('p', {}, 'I’m wrong if it hits ', input('wrong_price', 'Price that proves you wrong', 'price', numeric), ', or if nothing has happened in ', input('days', 'Days to give it', '14', { inputmode: 'numeric' }), ' days.'),
      h('p', {}, 'I’m putting in ', input('size', 'Percent of your money', '5', numeric), '% of my money.')),
    ticks.length ? h('fieldset', { class: 'own' }, h('legend', {}, 'Your own rules. Tick the ones you’ve kept.'), ticks.map(t => h('label', { class: 'tick' }, t.box, t.rule))) : null,
    narrow.matches ? recall : null,
    error,
    h('div', { class: 'actions' }, submit, h('button', { type: 'button', class: 'link', onclick: () => keep('skipped') }, 'I’ve decided not to')));

  const first = !state.trades.length;
  main.replaceChildren(h('div', { class: 'new' }, [
    h('section', {}, h('h1', {}, first ? 'Say why once. Hear it back next time.' : 'What’s the trade?'),
      h('p', { class: 'lead' }, first ? 'Finish the sentence below. Before your next trade, OutputLens reads your own words back to you.' : 'Finish the sentence. Your own words will answer you.'),
      first ? h('p', { class: 'try' }, h('button', { type: 'button', class: 'plain', onclick: startExample }, 'Show me with made-up trades')) : null, form),
    narrow.matches ? null : recall].filter(Boolean)));
  refresh();
}

/* ---------- My trades ---------- */
const broken = { need_wrong: 'no price that proves you wrong', max_size: 'too much of your money', max_open: 'too many open at once', cooldown: 'too soon after a loss' };
const facts = t => `${t.side === 'up' ? 'goes up' : 'goes down'} from ${money(t.price)}, ${nice(t.opened)}`;
const find = id => state.trades.find(t => t.id === id);
const swap = (id, form) => { open = form ? { id, form } : null; render(); const f = $('.stack input, .stack textarea'); if (f) f.focus(); };

function closeForm(t) {
  const last = t.checks.at(-1)?.price;
  const err = h('p', { class: 'error', role: 'alert' });
  const price = h('input', { inputmode: 'decimal', value: last ? String(last) : '', autocomplete: 'off' });
  const lesson = h('textarea', { maxlength: 2000, placeholder: 'You will see this next time you trade it' });
  return h('form', { class: 'stack', novalidate: true, onsubmit: e => {
    e.preventDefault();
    const x = number(price.value);
    if (!x) { err.textContent = 'What price did you get out at?'; price.focus(); return; }
    Object.assign(t, { status: 'closed', exit_price: x, closed: today(), lesson: lesson.value.trim() });
    save(); open = null; render(); toast('Closed. You’ll hear that back next time.');
  } },
  h('label', { class: 'field' }, 'Price you got out at', price),
  h('label', { class: 'field' }, 'What should you remember next time?', lesson), err,
  h('div', { class: 'actions' }, h('button', { class: 'main' }, 'Close this trade'), h('button', { type: 'button', class: 'link', onclick: () => swap() }, 'Cancel')));
}

function lineForm(t) {
  const err = h('p', { class: 'error', role: 'alert' });
  const price = h('input', { inputmode: 'decimal', autocomplete: 'off' });
  const why = h('textarea', { maxlength: 2000 });
  return h('form', { class: 'stack', novalidate: true, onsubmit: e => {
    e.preventDefault();
    const x = number(price.value);
    if (!x) { err.textContent = 'What is the new price?'; price.focus(); return; }
    if (t.wrong_price && !why.value.trim()) { err.textContent = 'Write why. You will want to know later.'; why.focus(); return; }
    if (t.wrong_price) t.line_moves.push({ date: today(), from: t.wrong_price, to: x, why: why.value.trim() });
    t.wrong_price = x;
    save(); open = null; render(); toast('Line changed. The old one is remembered too.');
  } },
  h('label', { class: 'field' }, t.wrong_price ? `New price that proves you wrong. It was ${money(t.wrong_price)}.` : 'Price that proves you wrong', price),
  t.wrong_price ? h('label', { class: 'field' }, 'What changed?', why) : null, err,
  h('div', { class: 'actions' }, h('button', { class: 'main' }, 'Change it'), h('button', { type: 'button', class: 'link', onclick: () => swap() }, 'Cancel')));
}

function forget(t) {
  const b = h('button', { type: 'button', class: 'link soft', onclick: () => {
    if (b.dataset.sure) { state.trades = state.trades.filter(x => x !== t); save(); render(); toast('Forgotten.'); } else { b.dataset.sure = '1'; b.textContent = 'Press again to delete it for good'; }
  } }, 'Forget it');
  return b;
}

function openTrade(s) {
  const t = find(s.id);
  const late = s.state === 'wrong' || s.state === 'time';
  const price = h('input', { inputmode: 'decimal', autocomplete: 'off', 'data-price': t.id });
  return h('article', { class: 'trade' },
    h('h3', {}, t.asset, ' ', h('span', {}, facts(t))),
    h('p', {}, h('mark', {}, t.reason)),
    h('p', { class: late ? 'alert' : '' }, s.text, late ? ' By your own words, this one is over.' : ''),
    s.move != null && h('p', { class: 'soft' }, s.move === 0 ? 'No change since you started.' : `${Math.abs(s.move)}% ${s.move > 0 ? 'ahead' : 'behind'} so far.`),
    t.broke.length ? h('p', { class: 'soft' }, `You broke a rule to start this: ${t.broke.map(b => broken[b] || b).join(', ')}.`) : null,
    open?.id === t.id ? (open.form === 'close' ? closeForm(t) : lineForm(t)) : [
      h('form', { class: 'row', novalidate: true, onsubmit: e => {
        e.preventDefault();
        const x = number(price.value);
        if (!x) { toast('Type the price it is at now.'); price.focus(); return; }
        t.checks.push({ date: today(), price: x }); save(); render();
      } }, h('label', { class: 'field' }, 'Price now', price), h('button', { class: 'plain' }, 'Check it')),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: late ? 'main' : 'link', onclick: () => swap(t.id, 'close') }, 'I closed it'),
        h('button', { type: 'button', class: 'link', onclick: () => swap(t.id, 'line') }, t.wrong_price ? 'Move my line' : 'Set a price that proves me wrong')),
    ]);
}

function pastTrade(t) {
  const gain = t.status === 'closed' ? (t.exit_price / t.price - 1) * 100 * (t.side === 'up' ? 1 : -1) : null;
  const size = gain == null ? '' : `${Math.abs(gain).toFixed(1).replace('.0', '')}%`;
  return h('article', { class: 'trade' },
    h('h3', {}, t.asset, ' ', h('span', {}, facts(t))),
    h('p', {}, h('mark', {}, t.reason)),
    h('p', {}, gain == null ? 'You didn’t take it.' : Math.abs(gain) < 0.05 ? 'Ended flat.' : `${gain > 0 ? 'Made' : 'Lost'} ${size}.`, t.lesson ? [' You told yourself: ', h('mark', {}, t.lesson)] : ''),
    h('div', { class: 'actions' }, forget(t)));
}

function viewTrades() {
  const { open: standing, habits } = ask({ op: 'status', state, today: today() });
  const rank = { wrong: 0, time: 1, unchecked: 2, fine: 3 };
  standing.sort((a, b) => rank[a.state] - rank[b.state]);
  const past = state.trades.filter(t => t.status !== 'open').reverse().sort((a, b) => (b.closed || b.opened).localeCompare(a.closed || a.opened));
  const none = !state.trades.length;
  main.replaceChildren(h('div', { class: 'page' },
    h('h1', {}, none ? 'No trades yet' : 'What you said, and what happened'),
    none ? [h('p', { class: 'para soft' }, 'Save one and it will wait here with your reason attached.'), h('div', { class: 'actions' }, h('a', { href: '#new' }, 'Write your first one'))]
      : h('div', { class: 'actions' }, h('button', { type: 'button', class: 'plain', onclick: copyBrief }, 'Copy it all for ChatGPT')),
    habits.length ? h('ul', { class: 'habits' }, habits.map(x => h('li', {}, x))) : null,
    standing.length ? [h('h2', {}, 'Open'), standing.map(openTrade)] : null,
    past.length ? [h('h2', {}, 'Finished'), past.map(pastTrade)] : null));
}

/* ---------- My rules ---------- */
function viewRules() {
  const r = state.rules;
  const limit = (key, start, before, after) => {
    const n = h('input', { type: 'number', min: 1, step: key === 'max_size' ? 'any' : 1, value: r[key] ?? start, 'aria-label': `${before} … ${after}`, onchange: () => {
      const v = number(n.value);
      if (!v) n.value = r[key] ?? start; else { const x = key === 'max_size' ? v : Math.max(1, Math.round(v)); n.value = x; r[key] = x; box.checked = true; save(); }
    } });
    const box = h('input', { type: 'checkbox', checked: r[key] != null, 'aria-label': `${before} ${start} ${after}`, onchange: () => { r[key] = box.checked ? number(n.value) || start : null; save(); } });
    return h('li', {}, h('div', { class: 'tick rule' }, box, h('span', {}, before, ' ', n, ' ', after)));
  };
  const own = h('input', { 'aria-label': 'A rule of your own', placeholder: 'No trades when I’m tired', maxlength: 300 });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    try {
      const got = store.clean(JSON.parse(await file.files[0].text()));
      const have = new Set(state.trades.map(t => t.id));
      const added = got.state.trades.filter(t => !have.has(t.id));
      state.trades.push(...added);
      if (!have.size) state.rules = got.state.rules;
      save(); render(); toast(`Added ${added.length} trade${added.length === 1 ? '' : 's'}.${got.dropped ? ` ${got.dropped} couldn’t be read.` : ''}`);
    } catch { toast('That file isn’t an OutputLens backup.'); file.value = ''; }
  } });
  const wipe = h('button', { type: 'button', class: 'link', onclick: () => {
    if (!wipe.dataset.sure) { wipe.dataset.sure = '1'; wipe.textContent = 'Press again to delete everything'; return; }
    state = store.empty(); save(); render(); toast('Everything is deleted.');
  } }, 'Delete everything');

  main.replaceChildren(h('div', { class: 'page' },
    h('h1', {}, 'Rules you set for yourself'),
    h('p', { class: 'para soft' }, 'You’ll be told when a new trade breaks one. You can still save it, and that gets remembered too.'),
    h('ul', { class: 'rules' },
      h('li', {}, h('label', { class: 'tick rule' }, h('input', { type: 'checkbox', checked: r.need_wrong, onchange: e => { r.need_wrong = e.target.checked; save(); } }), 'Never start without a price that proves me wrong')),
      limit('max_open', 3, 'No more than', 'trades open at once'),
      limit('max_size', 5, 'No more than', '% of my money in one trade'),
      limit('cooldown_days', 7, 'Wait', 'days after a loss before trading the same thing'),
      r.own.map((rule, i) => h('li', {}, h('span', { class: 'rule' }, rule), h('button', { type: 'button', class: 'link soft', 'aria-label': `Remove rule: ${rule}`, onclick: () => { r.own.splice(i, 1); save(); render(); } }, 'Remove')))),
    h('form', { class: 'add', onsubmit: e => { e.preventDefault(); const v = own.value.trim(); if (v && !r.own.includes(v)) { r.own.push(v); save(); render(); $('.add input').focus(); } } }, own, h('button', { class: 'plain' }, 'Add rule')),
    h('h2', {}, 'Your notes'),
    h('p', { class: 'para' }, 'They are kept in this browser only. Clearing your browsing data deletes them, so download a copy now and then. Use the same file to move them to another device.'),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'plain', onclick: () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
        h('a', { href: url, download: `outputlens-${today()}.json` }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      } }, 'Download a copy'),
      h('button', { type: 'button', class: 'plain', onclick: () => file.click() }, 'Load a copy'), file, wipe)));
}

/* ---------- Shell ---------- */
function startExample() {
  isExample = true; state = store.example(today());
  draft = { ...blank(), asset: 'ACME', side: 'up', price: '171', reason: 'Everyone expects strong results next quarter', size: '8' };
  render();
  if (narrow.matches) $('.recall').scrollIntoView({ block: 'center' }); else scrollTo(0, 0);
}
$('#leave-example').onclick = () => { isExample = false; state = store.read(); draft = blank(); open = null; if (location.hash !== '#new' && location.hash) location.hash = '#new'; else render(); };

const views = { '#new': viewNew, '#trades': viewTrades, '#rules': viewRules };
function render() {
  const here = views[location.hash] ? location.hash : '#new';
  for (const a of document.querySelectorAll('nav a')) a.getAttribute('href') === here ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  $('#example').hidden = !isExample;
  views[here]();
}
addEventListener('hashchange', () => { if (location.hash === '#main') return; open = null; render(); scrollTo(0, 0); main.focus({ preventScroll: true }); });
store.onOtherTab(() => { if (!isExample) { state = store.read(); open = null; if (location.hash === '#trades' || location.hash === '#rules') render(); } });

try {
  await load();
  try { state = store.read(); } catch { store.setAside(); state = store.empty(); toast('Your saved notes couldn’t be read, so this is a fresh start.'); }
  render();
} catch (e) {
  console.error(e);
  main.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'That didn’t load'), h('p', { class: 'para' }, 'Your notes are safe in this browser. Reload the page to try again.')));
}
