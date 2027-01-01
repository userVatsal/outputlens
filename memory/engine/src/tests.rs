use super::*;

fn state(v: Value) -> State { serde_json::from_value(v).unwrap() }
fn draft(v: Value) -> Draft { serde_json::from_value(v).unwrap() }
fn codes(f: &[Finding]) -> Vec<&str> { f.iter().map(|f| f.code).collect() }

fn lost_apple() -> Value {
    json!({"id":"a","asset":"AAPL","side":"down","price":200,"reason":"iPhone sales look weak in China","wrong_price":210,
           "opened":"2026-06-16","status":"closed","closed":"2026-06-24","exit_price":214,"lesson":"Wait for the results first"})
}

#[test]
fn days_cross_leap_years_and_year_ends() {
    assert_eq!(date::day("1970-01-01"), Some(0));
    assert_eq!(date::between("2028-02-28", "2028-03-01"), Some(2));
    assert_eq!(date::between("2026-12-31", "2027-01-01"), Some(1));
    assert_eq!(date::day("nonsense"), None);
    assert_eq!(date::day("2026-13-01"), None);
}

#[test]
fn an_empty_form_says_nothing() {
    let s = state(json!({"trades":[lost_apple()],"rules":{"need_wrong":true,"max_open":1}}));
    assert!(review(&s, &Draft::default(), "2026-06-25").is_empty());
}

#[test]
fn reads_back_the_lesson_and_the_same_losing_reason() {
    let s = state(json!({"trades":[lost_apple()]}));
    let f = review(&s, &draft(json!({"asset":"aapl ","side":"up","reason":"weak iPhone sale numbers"})), "2026-07-20");
    assert_eq!(codes(&f), ["lesson", "same_reason"]);
    assert_eq!(f[0].quote.as_deref(), Some("Wait for the results first"));
    assert!(f[1].text.contains("It lost 7%"), "{}", f[1].text);
}

#[test]
fn one_shared_word_is_not_the_same_reason() {
    assert_eq!(alike("earnings beat", "earnings look expensive"), 0.0);
    assert!(alike("earnings beat coming", "expecting an earnings beat") >= 0.5);
}

#[test]
fn rules_fire_only_when_broken() {
    let s = state(json!({"trades":[lost_apple()],"rules":{"need_wrong":true,"max_size":5,"cooldown_days":7,"max_open":3}}));
    let d = json!({"asset":"AAPL","side":"up","price":214,"size":8});
    assert_eq!(codes(&review(&s, &draft(d), "2026-06-26")), ["need_wrong", "max_size", "cooldown", "lesson"]);
    let d = json!({"asset":"AAPL","side":"up","price":214,"size":5,"wrong_price":205});
    assert_eq!(codes(&review(&s, &draft(d), "2026-07-01")), ["lesson"]);
}

#[test]
fn opposite_open_trade_is_a_contradiction() {
    let s = state(json!({"trades":[{"id":"b","asset":"MSFT","side":"up","price":400,"reason":"cloud","opened":"2026-06-01","status":"open"}]}));
    assert_eq!(codes(&review(&s, &draft(json!({"asset":"MSFT","side":"down"})), "2026-06-02")), ["contradiction"]);
    assert_eq!(codes(&review(&s, &draft(json!({"asset":"MSFT","side":"up"})), "2026-06-02")), ["adding"]);
    assert!(review(&s, &draft(json!({"asset":"MSFT"})), "2026-06-02").is_empty());
}

#[test]
fn line_on_the_wrong_side_must_be_fixed() {
    let s = State::default();
    for (side, wrong, bad) in [("up", 110, true), ("up", 100, true), ("up", 90, false), ("down", 90, true), ("down", 110, false)] {
        let f = review(&s, &draft(json!({"asset":"X","side":side,"price":100,"wrong_price":wrong})), "2026-06-02");
        assert_eq!(f.iter().any(|f| f.kind == "fix"), bad, "{side} {wrong}");
    }
}

#[test]
fn standing_follows_the_written_line_then_the_clock() {
    let mut t: Trade = serde_json::from_value(json!({"id":"c","asset":"X","side":"up","price":100,"wrong_price":90,"days":10,"opened":"2026-06-01","status":"open"})).unwrap();
    let s = |t: &Trade, d: &str| standing(t, d)["state"].as_str().unwrap().to_string();
    assert_eq!(s(&t, "2026-06-02"), "unchecked");
    assert_eq!(s(&t, "2026-06-11"), "time");
    t.checks.push(Check { date: "2026-06-03".into(), price: 95.0 });
    assert_eq!(s(&t, "2026-06-04"), "fine");
    t.checks.push(Check { date: "2026-06-04".into(), price: 90.0 });
    assert_eq!(s(&t, "2026-06-11"), "wrong");
    assert_eq!(standing(&t, "2026-06-11")["move"], -10.0);
}

#[test]
fn habits_use_the_first_line_not_the_moved_one() {
    let mut a = lost_apple();
    a["wrong_price"] = json!(220);
    a["line_moves"] = json!([{"date":"2026-06-20","from":210,"to":220}]);
    let win = json!({"id":"w","asset":"Y","side":"up","price":10,"exit_price":11,"opened":"2026-06-01","status":"closed"});
    let s = state(json!({"trades":[a, win.clone(), win]}));
    assert_eq!(habits(&s), ["You stayed in past your own line on 1 of 1 losing trade."]);
}

#[test]
fn brief_carries_rules_history_and_the_new_trade() {
    let s = state(json!({"trades":[lost_apple()],"rules":{"max_size":5,"own":["No trades on a Friday"]}}));
    let b = brief(&s, &draft(json!({"asset":"AAPL","side":"up","price":189.5,"reason":"new phone"})), "2026-07-01");
    for want in ["No more than 5% of my money", "No trades on a Friday", "iPhone sales look weak", "It lost 7%", "AAPL going up from 189.50", "\"new phone\""] {
        assert!(b.contains(want), "missing {want} in\n{b}");
    }
}

#[test]
fn bad_input_is_an_error_not_a_crash() {
    assert!(handle("{").contains("error"));
    assert!(handle(r#"{"op":"nope"}"#).contains("error"));
}

#[test]
fn percentages_read_naturally() {
    assert_eq!((pct(10.44), pct(-7.0), pct(100.0)), ("10.4%".into(), "7%".into(), "100%".into()));
}
