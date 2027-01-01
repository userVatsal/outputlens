//! OutputLens memory engine.
//!
//! It holds no opinion about the market. Everything it says is the trader's own
//! words, rules or numbers, compared with what they are about to do now.

mod date;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Deserialize, Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Up,
    Down,
}

impl Side {
    fn word(self) -> &'static str {
        match self {
            Side::Up => "up",
            Side::Down => "down",
        }
    }
    /// Percentage gained by this side when price goes `from` -> `to`.
    fn gain(self, from: f64, to: f64) -> f64 {
        let g = (to / from - 1.0) * 100.0;
        if self == Side::Up { g } else { -g }
    }
    fn crossed(self, line: f64, price: f64) -> bool {
        match self {
            Side::Up => price <= line,
            Side::Down => price >= line,
        }
    }
}

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Open,
    Closed,
    Skipped,
}

#[derive(Deserialize, Clone)]
pub struct LineMove {
    pub date: String,
    pub from: f64,
    pub to: f64,
    #[serde(default)]
    pub why: String,
}

#[derive(Deserialize, Clone)]
pub struct Check {
    pub date: String,
    pub price: f64,
}

#[derive(Deserialize, Clone)]
pub struct Trade {
    pub id: String,
    pub asset: String,
    pub side: Side,
    pub price: f64,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub wrong_price: Option<f64>,
    #[serde(default)]
    pub days: Option<i64>,
    #[serde(default)]
    pub size: Option<f64>,
    pub opened: String,
    pub status: Status,
    #[serde(default)]
    pub exit_price: Option<f64>,
    #[serde(default)]
    pub closed: Option<String>,
    #[serde(default)]
    pub lesson: String,
    #[serde(default)]
    pub broke: Vec<String>,
    #[serde(default)]
    pub line_moves: Vec<LineMove>,
    #[serde(default)]
    pub checks: Vec<Check>,
}

impl Trade {
    fn result(&self) -> Option<f64> {
        (self.status == Status::Closed).then_some(())?;
        Some(self.side.gain(self.price, self.exit_price?))
    }
    fn lost(&self) -> bool {
        self.result().is_some_and(|r| r < 0.0)
    }
    /// The line as first written, before any moves.
    fn first_line(&self) -> Option<f64> {
        self.line_moves.first().map(|m| m.from).or(self.wrong_price)
    }
}

#[derive(Deserialize, Clone, Default)]
#[serde(default)]
pub struct Rules {
    pub need_wrong: bool,
    pub max_open: Option<usize>,
    pub max_size: Option<f64>,
    pub cooldown_days: Option<i64>,
    pub own: Vec<String>,
}

#[derive(Deserialize, Clone, Default)]
#[serde(default)]
pub struct State {
    pub trades: Vec<Trade>,
    pub rules: Rules,
}

#[derive(Deserialize, Clone, Default)]
#[serde(default)]
pub struct Draft {
    pub asset: String,
    pub side: Option<Side>,
    pub price: Option<f64>,
    pub reason: String,
    pub wrong_price: Option<f64>,
    pub days: Option<i64>,
    pub size: Option<f64>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Finding {
    /// "fix" stops a save, "rule" is a broken rule, "memory" is a reminder.
    pub kind: &'static str,
    pub code: &'static str,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quote: Option<String>,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Request {
    Review { state: State, draft: Draft, today: String },
    Status { state: State, today: String },
    Brief { state: State, draft: Draft, today: String },
}

fn num(n: f64) -> String {
    let s = format!("{n:.4}");
    let s = s.trim_end_matches('0').trim_end_matches('.');
    // 189.5 reads better as a price when written 189.50
    match s.split_once('.') {
        Some((a, b)) if b.len() == 1 => format!("{a}.{b}0"),
        _ => s.to_string(),
    }
}

fn plural(n: i64, one: &str) -> String {
    format!("{n} {one}{}", if n == 1 { "" } else { "s" })
}

fn pct(n: f64) -> String {
    let s = format!("{:.1}", n.abs());
    format!("{}%", s.strip_suffix(".0").unwrap_or(&s))
}

fn outcome(r: f64) -> String {
    if r.abs() < 0.05 {
        "It ended flat.".into()
    } else {
        format!("It {} {}.", if r > 0.0 { "made" } else { "lost" }, pct(r))
    }
}

fn same_asset(a: &str, b: &str) -> bool {
    !a.trim().is_empty() && a.trim().eq_ignore_ascii_case(b.trim())
}

const STOP: &[&str] = &[
    "the", "and", "for", "that", "this", "with", "will", "are", "was", "has", "have", "its", "they",
    "think", "because", "from", "but", "not", "into", "after", "before", "should", "would", "going",
    "stock", "price", "share", "market", "just", "been", "than", "then", "there", "their", "very",
];

fn stems(s: &str) -> Vec<String> {
    let mut v: Vec<String> = s
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.chars().count() > 2)
        .map(|w| {
            ["ings", "ing", "ed", "es", "s"]
                .iter()
                .find_map(|e| w.strip_suffix(e).filter(|r| r.chars().count() > 2))
                .unwrap_or(w)
                .to_string()
        })
        .filter(|w| !STOP.contains(&w.as_str()))
        .collect();
    v.sort();
    v.dedup();
    v
}

/// How alike two reasons are, 0 to 1. Needs two shared words, so one common
/// word such as "earnings" is never enough.
fn alike(a: &str, b: &str) -> f64 {
    let (a, b) = (stems(a), stems(b));
    let shared = a.iter().filter(|w| b.contains(w)).count();
    if shared < 2 {
        return 0.0;
    }
    shared as f64 / a.len().min(b.len()) as f64
}

fn quote(s: &str) -> Option<String> {
    let s = s.trim();
    (!s.is_empty()).then(|| s.to_string())
}

pub fn review(state: &State, d: &Draft, today: &str) -> Vec<Finding> {
    let mut out = vec![];
    let mut add = |kind, code, text: String, quote| out.push(Finding { kind, code, text, quote });
    let rules = &state.rules;
    let open: Vec<&Trade> = state.trades.iter().filter(|t| t.status == Status::Open).collect();

    if let (Some(side), Some(p), Some(w)) = (d.side, d.price, d.wrong_price) {
        if side.crossed(w, p) {
            let (is, want) = if side == Side::Up { ("at or above", "below") } else { ("at or below", "above") };
            add("fix", "line_side", format!(
                "You think it goes {}, but the price that proves you wrong is {is} where you start. It needs to be {want} {}.",
                side.word(), num(p)), None);
        }
    }

    // The trader's own rules. Size and line rules wait until the trade has a price,
    // so an empty form is not greeted with complaints.
    if rules.need_wrong && d.price.is_some() && d.wrong_price.is_none() {
        add("rule", "need_wrong", "Your rule: never start without a price that proves you wrong.".into(), None);
    }
    if let (Some(max), Some(size)) = (rules.max_size, d.size) {
        if size > max {
            add("rule", "max_size", format!("Your rule: no more than {} of your money in one trade. This is {}.", pct(max), pct(size)), None);
        }
    }
    if let Some(max) = rules.max_open {
        if !d.asset.trim().is_empty() && open.len() >= max {
            add("rule", "max_open", format!("Your rule: no more than {} open at once. You have {}.", plural(max as i64, "trade"), open.len()), None);
        }
    }

    let mut past: Vec<&Trade> = state.trades.iter().filter(|t| same_asset(&t.asset, &d.asset)).collect();
    past.sort_by(|a, b| b.opened.cmp(&a.opened));

    if let Some(wait) = rules.cooldown_days {
        let last_loss = past.iter().filter(|t| t.lost()).filter_map(|t| t.closed.as_deref()).max();
        if let Some(n) = last_loss.and_then(|c| date::between(c, today)) {
            if n < wait {
                let ago = if n <= 0 { "today".into() } else { format!("{} ago", plural(n, "day")) };
                add("rule", "cooldown", format!("Your rule: wait {} after a loss before trading the same thing. You lost on this {ago}.", plural(wait, "day")), None);
            }
        }
    }

    for t in past.iter().filter(|t| t.status == Status::Open) {
        if d.side.is_some_and(|s| s != t.side) {
            add("memory", "contradiction", format!("You already have an open trade saying it goes {}, from {}. Your reason was:", t.side.word(), date::words(&t.opened)), quote(&t.reason));
        } else if d.side.is_some() {
            add("memory", "adding", format!("You already have this trade open from {}, at {}. Your reason was:", date::words(&t.opened), num(t.price)), quote(&t.reason));
        }
    }
    if let Some(t) = past.iter().find(|t| t.status == Status::Closed && !t.lesson.trim().is_empty()) {
        add("memory", "lesson", "Last time you closed this, you told yourself:".into(), quote(&t.lesson));
    }
    let twin = state.trades.iter()
        .filter(|t| t.lost())
        .map(|t| (alike(&t.reason, &d.reason), t))
        .filter(|(s, _)| *s >= 0.5)
        .max_by(|a, b| a.0.total_cmp(&b.0));
    if let Some((_, t)) = twin {
        add("memory", "same_reason", format!("You gave a reason like this for {} on {}. {}", t.asset, date::words(&t.opened), outcome(t.result().unwrap_or(0.0))), quote(&t.reason));
    }
    out
}

/// Where each open trade stands against what was written when it was opened.
pub fn standing(t: &Trade, today: &str) -> Value {
    let held = date::between(&t.opened, today).unwrap_or(0).max(0);
    let last = t.checks.last();
    let crossed = matches!((last, t.wrong_price), (Some(c), Some(w)) if t.side.crossed(w, c.price));
    let overdue = t.days.is_some_and(|d| held >= d);
    let state = if crossed { "wrong" } else if overdue { "time" } else if last.is_some() { "fine" } else { "unchecked" };
    let text = match (state, last, t.wrong_price) {
        ("wrong", Some(c), Some(w)) => format!("You said {} would prove you wrong. It was {} on {}.", num(w), num(c.price), date::words(&c.date)),
        ("time", _, _) => format!("You gave this {}. It has been {held}.", plural(t.days.unwrap_or(0), "day")),
        ("fine", Some(c), Some(w)) => format!("It was {} on {}. Your line is {}, {} away.", num(c.price), date::words(&c.date), num(w), pct((w / c.price - 1.0) * 100.0)),
        ("fine", Some(c), None) => format!("It was {} on {}. You never wrote a price that proves you wrong.", num(c.price), date::words(&c.date)),
        (_, _, Some(w)) => format!("You said {} would prove you wrong.", num(w)),
        _ => "You never wrote a price that proves you wrong.".into(),
    };
    json!({
        "id": t.id, "state": state, "held": held, "text": text,
        "move": last.map(|c| (t.side.gain(t.price, c.price) * 10.0).round() / 10.0),
    })
}

/// Habits, stated as counts. Silent until there is enough to count.
pub fn habits(state: &State) -> Vec<String> {
    let mut out = vec![];
    let closed: Vec<&Trade> = state.trades.iter().filter(|t| t.result().is_some()).collect();
    if closed.len() >= 3 {
        let lined: Vec<_> = closed.iter().filter(|t| t.lost() && t.first_line().is_some()).collect();
        let late = lined.iter().filter(|t| {
            let (l, x) = (t.first_line().unwrap(), t.exit_price.unwrap());
            l != x && t.side.crossed(l, x)
        }).count();
        if late > 0 {
            out.push(format!("You stayed in past your own line on {late} of {}.", plural(lined.len() as i64, "losing trade")));
        }
        let (broke, kept): (Vec<&&Trade>, Vec<&&Trade>) = closed.iter().partition(|t| !t.broke.is_empty());
        if !broke.is_empty() {
            let wins = |v: &[&&Trade]| v.iter().filter(|t| t.result().unwrap() > 0.0).count();
            out.push(format!("When you broke a rule, {} of {} made money. When you kept them, {} of {} did.", wins(&broke), broke.len(), wins(&kept), kept.len()));
        }
    }
    let moved = state.trades.iter().filter(|t| !t.line_moves.is_empty()).count();
    if moved >= 2 {
        out.push(format!("You have moved your line on {moved} trades."));
    }
    out
}

fn describe(t: &Trade) -> String {
    let mut s = format!("- {} ({}): I thought it would go {} from {}.", t.asset, date::words(&t.opened), t.side.word(), num(t.price));
    if let Some(q) = quote(&t.reason) {
        s += &format!(" My reason: \"{q}\".");
    }
    if let Some(w) = t.wrong_price {
        s += &format!(" The price that proves me wrong: {}.", num(w));
    }
    for m in &t.line_moves {
        s += &format!(" I moved that line from {} to {} on {}", num(m.from), num(m.to), date::words(&m.date));
        s += &quote(&m.why).map_or(".".into(), |w| format!(", saying \"{w}\"."));
    }
    if let Some(c) = t.checks.last().filter(|_| t.status == Status::Open) {
        s += &format!(" Last price I noted: {} on {}.", num(c.price), date::words(&c.date));
    }
    if t.status == Status::Skipped {
        s += " I decided not to take it.";
    }
    if let Some(r) = t.result() {
        s += &format!(" {}", outcome(r));
    }
    if let Some(l) = quote(&t.lesson) {
        s += &format!(" What I told myself after: \"{l}\".");
    }
    s
}

fn rule_lines(r: &Rules) -> Vec<String> {
    let mut v = vec![];
    if r.need_wrong { v.push("Never start without a price that proves me wrong.".into()); }
    if let Some(n) = r.max_open { v.push(format!("No more than {} open at once.", plural(n as i64, "trade"))); }
    if let Some(n) = r.max_size { v.push(format!("No more than {} of my money in one trade.", pct(n))); }
    if let Some(n) = r.cooldown_days { v.push(format!("Wait {} after a loss before trading the same thing.", plural(n, "day"))); }
    v.extend(r.own.iter().filter_map(|s| quote(s)));
    v
}

/// Everything a chatbot would otherwise make the trader type out again.
pub fn brief(state: &State, d: &Draft, today: &str) -> String {
    let mut s = format!("Background on how I trade, from my own notes as of {}.\n", date::words(today));
    let rules = rule_lines(&state.rules);
    if !rules.is_empty() {
        s += "\nMy rules:\n";
        for r in rules { s += &format!("- {r}\n"); }
    }
    let mut section = |title: &str, v: Vec<&Trade>| if !v.is_empty() {
        s += &format!("\n{title}:\n");
        for t in v { s += &describe(t); s.push('\n'); }
    };
    let open = |t: &&Trade| t.status == Status::Open;
    section("Trades I have open", state.trades.iter().filter(open).collect());
    let mut done: Vec<&Trade> = state.trades.iter().filter(|t| !open(t)).collect();
    // Same asset first, then most recent.
    done.sort_by(|a, b| same_asset(&b.asset, &d.asset).cmp(&same_asset(&a.asset, &d.asset)).then(b.opened.cmp(&a.opened)));
    done.truncate(12);
    section("Past trades", done);
    let habits = habits(state);
    if !habits.is_empty() {
        s += "\nWhat my record shows (\"you\" is me):\n";
        for h in habits { s += &format!("- {h}\n"); }
    }
    if let (false, Some(side)) = (d.asset.trim().is_empty(), d.side) {
        s += &format!("\nThe trade I'm thinking about now: {} going {}", d.asset.trim(), side.word());
        if let Some(p) = d.price { s += &format!(" from {}", num(p)); }
        s += ".";
        if let Some(q) = quote(&d.reason) { s += &format!(" My reason: \"{q}\"."); }
        if let Some(w) = d.wrong_price { s += &format!(" The price that proves me wrong: {}.", num(w)); }
        if let Some(n) = d.days { s += &format!(" I'm giving it {}.", plural(n, "day")); }
        s.push('\n');
    }
    s + "\nUse this as context. Hold me to my own rules and tell me where I'm contradicting myself. Don't predict the price.\n"
}

pub fn handle(input: &str) -> String {
    match serde_json::from_str::<Request>(input) {
        Ok(Request::Review { state, draft, today }) => json!({ "findings": review(&state, &draft, &today) }),
        Ok(Request::Status { state, today }) => json!({
            "open": state.trades.iter().filter(|t| t.status == Status::Open).map(|t| standing(t, &today)).collect::<Vec<_>>(),
            "habits": habits(&state),
        }),
        Ok(Request::Brief { state, draft, today }) => json!({ "text": brief(&state, &draft, &today) }),
        Err(e) => json!({ "error": e.to_string() }),
    }
    .to_string()
}

// Plain WebAssembly interface: JSON bytes in, JSON bytes out.

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// # Safety
/// `ptr` and `len` must describe a live buffer made by `alloc` or returned by `run`.
#[no_mangle]
pub unsafe extern "C" fn release(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}

/// Takes ownership of the input. The result is address << 32 | length.
/// # Safety
/// `ptr` and `len` must come from `alloc`, and the buffer must not be used again.
#[no_mangle]
pub unsafe extern "C" fn run(ptr: *mut u8, len: usize) -> u64 {
    let input = Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len));
    let out = handle(&String::from_utf8_lossy(&input)).into_bytes().into_boxed_slice();
    let n = out.len() as u64;
    ((Box::into_raw(out) as *mut u8 as u64) << 32) | n
}

#[cfg(test)]
mod tests;
