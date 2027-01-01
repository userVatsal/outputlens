# Security

## Reporting a problem

Please don't open a public issue. Email [userVatsal@outlook.com](mailto:userVatsal@outlook.com) with what you found and how to repeat it.

## Guardrails in this repo

- Every push is scanned for leaked keys, including all past commits ([LeakGuard](https://github.com/userVatsal/leakguard)).
- Row level security is turned on for the database tables, so the database itself limits who can read or change each row.
- Payment, AI and service role keys live in Supabase's function settings. They must never be committed or given a `VITE_` prefix.
- The risk engine's maths is covered by tests that run on every pull request.
