//! Just enough calendar maths to count days between ISO dates.

const MONTHS: [&str; 12] = [
    "January", "February", "March", "April", "May", "June", "July", "August", "September",
    "October", "November", "December",
];

fn parts(iso: &str) -> Option<(i64, i64, i64)> {
    let mut it = iso.get(..10)?.split('-').map(|p| p.parse::<i64>().ok());
    let (y, m, d) = (it.next()??, it.next()??, it.next()??);
    ((1..=12).contains(&m) && (1..=31).contains(&d)).then_some((y, m, d))
}

/// Days since 1970-01-01.
pub fn day(iso: &str) -> Option<i64> {
    let (y, m, d) = parts(iso)?;
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

pub fn between(from: &str, to: &str) -> Option<i64> {
    Some(day(to)? - day(from)?)
}

pub fn words(iso: &str) -> String {
    match parts(iso) {
        Some((y, m, d)) => format!("{d} {} {y}", MONTHS[(m - 1) as usize]),
        None => "an unknown date".into(),
    }
}
