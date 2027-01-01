# OutputLens, rebuilt as a trade memory

A chatbot forgets why you made a trade. This version of OutputLens doesn't.

You finish one sentence: *I think ACME will go up from 171, because …, and I'm wrong if it hits 160.* Type the same stock again and your own words come back before you can save:

- what you told yourself last time you closed it
- whether you've used a reason like this before, and what happened
- an open trade that says the opposite
- any of your own rules this one breaks

It keeps the line you drew, and every time you moved it. One button copies all of it for ChatGPT, so you never type the background out again.

It doesn't predict prices, suggest trades or show live prices. Notes stay in the browser, with a backup file to move them.

## How it's built

| Part | What it does |
| --- | --- |
| `engine/` | Rust. All the checks, with no opinions about the market. Compiled to WebAssembly. |
| `web/` | The site. Plain HTML, CSS and JavaScript, no framework and no build step. |
| `tests/` | Drives the whole site in a real browser, at laptop and phone size. |

```sh
rustup target add wasm32-unknown-unknown
./build.sh                       # test the engine, rebuild web/engine.wasm
node tests/e2e.mjs screenshots   # needs Playwright
npx serve web                    # run it
```

The original OutputLens is in the rest of this repository and is unchanged.
