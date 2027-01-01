// Everything lives in this browser. Nothing is sent anywhere.
const KEY = 'outputlens.memory.v1';
export const empty = () => ({ trades: [], rules: { need_wrong: true, max_open: null, max_size: null, cooldown_days: null, own: [] } });

const text = (v, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const above0 = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const whole = v => (above0(v) && Math.round(v) >= 1 ? Math.round(v) : null);
const date = v => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const list = v => (Array.isArray(v) ? v : []);

function trade(t) {
  const ok = t && text(t.asset, 20).trim() && ['up', 'down'].includes(t.side) && above0(t.price) && date(t.opened)
    && ['open', 'closed', 'skipped'].includes(t.status) && (t.status !== 'closed' || above0(t.exit_price));
  if (!ok) return null;
  return {
    id: text(t.id, 60) || crypto.randomUUID(), asset: t.asset.slice(0, 20).trim().toUpperCase(), side: t.side, price: t.price,
    reason: text(t.reason), wrong_price: above0(t.wrong_price), days: whole(t.days), size: above0(t.size),
    opened: t.opened, status: t.status, exit_price: above0(t.exit_price), closed: date(t.closed), lesson: text(t.lesson),
    broke: list(t.broke).map(b => text(b, 300)).filter(Boolean),
    line_moves: list(t.line_moves).filter(m => m && date(m.date) && above0(m.from) && above0(m.to)).map(m => ({ date: m.date, from: m.from, to: m.to, why: text(m.why) })),
    checks: list(t.checks).filter(c => c && date(c.date) && above0(c.price)).map(c => ({ date: c.date, price: c.price })),
  };
}

// Used for saved notes and for backup files, which may have been edited by hand.
export function clean(raw) {
  if (!raw || !Array.isArray(raw.trades)) throw new Error('not a backup');
  const r = raw.rules || {};
  const trades = raw.trades.map(trade);
  return {
    state: {
      trades: trades.filter(Boolean),
      rules: { need_wrong: !!r.need_wrong, max_open: whole(r.max_open), max_size: above0(r.max_size), cooldown_days: whole(r.cooldown_days), own: list(r.own).map(s => text(s, 300).trim()).filter(Boolean) },
    },
    dropped: trades.filter(t => !t).length,
  };
}

export function read() {
  const saved = localStorage.getItem(KEY);
  return saved ? clean(JSON.parse(saved)).state : empty();
}
export const write = state => localStorage.setItem(KEY, JSON.stringify(state));
// Keep notes that can't be read, rather than writing over them.
export const setAside = () => { try { localStorage.setItem(`${KEY}.unreadable`, localStorage.getItem(KEY)); } catch {} };
export const onOtherTab = fn => addEventListener('storage', e => { if (e.key === KEY || e.key === null) fn(); });

export function example(today) {
  const ago = n => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  return clean({
    rules: { need_wrong: true, max_open: 3, max_size: 5, cooldown_days: 14, own: ['I have slept on it'] },
    trades: [
      { id: 'e1', asset: 'ACME', side: 'up', price: 182, wrong_price: 174, days: 14, size: 5, opened: ago(23), status: 'closed', closed: ago(9), exit_price: 163,
        reason: 'Results are out next week and everyone expects a strong quarter', lesson: 'I bought because everyone else was excited. Wait until the results are out.', line_moves: [{ date: ago(12), from: 174, to: 165, why: 'It will bounce' }] },
      { id: 'e2', asset: 'GLOBEX', side: 'up', price: 61, wrong_price: 56, days: 30, size: 4, opened: ago(12), status: 'open', reason: 'New factory opens this month, costs should drop', checks: [{ date: ago(1), price: 55.4 }] },
      { id: 'e3', asset: 'INITECH', side: 'down', price: 40, wrong_price: 44, days: 30, size: 3, opened: ago(70), status: 'closed', closed: ago(51), exit_price: 35, reason: 'Two big customers left', lesson: 'Good one. I had a real fact, not a feeling.' },
      { id: 'e4', asset: 'HOOLI', side: 'up', price: 118, wrong_price: 110, days: 7, size: 9, opened: ago(44), status: 'closed', closed: ago(40), exit_price: 104, reason: 'It fell a lot so it must come back', lesson: 'Cheap is not a reason.', broke: ['max_size'] },
    ],
  }).state;
}
