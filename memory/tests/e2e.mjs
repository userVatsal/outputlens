// Drives the real site in Chromium, with the same security headers as production.
// node tests/e2e.mjs [screenshot folder]
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = fileURLToPath(new URL('../web/', import.meta.url));
const headers = Object.fromEntries(JSON.parse(readFileSync(root + 'vercel.json')).headers[0].headers.map(h => [h.key, h.value]));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname;
  try { const f = readFileSync(join(root, path === '/' ? 'index.html' : path)); r.writeHead(200, { ...headers, 'Content-Type': types[extname(path)] || 'text/html' }); r.end(f); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const shots = process.argv[2]; if (shots) mkdirSync(shots, { recursive: true });
const browser = await pw.chromium.launch();

for (const [name, viewport] of [['laptop', { width: 1366, height: 820 }], ['phone', { width: 390, height: 844 }]]) {
  const page = await (await browser.newContext({ viewport, acceptDownloads: true })).newPage(); page.setDefaultTimeout(5000);
  const problems = []; page.on('pageerror', e => problems.push(e.message)); page.on('console', m => m.type() === 'error' && problems.push(m.text()));
  const shot = async n => { await page.waitForTimeout(700); if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png`, fullPage: true }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name} ${n} scrolls sideways`); };
  const main = page.locator('main'), recall = page.locator('.recall');
  const sees = async (loc, text) => { await loc.getByText(text, { exact: false }).first().waitFor({ timeout: 3000 }); };
  const write = async t => { for (const [k, v] of Object.entries(t)) k === 'side' ? await page.check(`input[value=${v}]`) : await page.fill('#' + k, v); };
  const go = n => page.getByRole('navigation').getByRole('link', { name: n }).click();

  await page.goto(url); await sees(recall, 'Nothing remembered yet'); await shot('1-first-visit');

  await page.click('text=Show me with made-up trades'); await sees(recall, 'no more than 5%'); await sees(recall, 'Wait until the results are out');
  await sees(recall, 'wait 14 days after a loss'); await shot('2-example');
  await go('My trades'); await sees(main, '56 would prove you wrong'); await sees(main, 'past your own line on 2 of 2'); await shot('3-example-trades');
  await go('My rules'); await shot('4-rules');
  await page.click('text=Start with my own'); await sees(recall, 'Nothing remembered yet');
  assert.equal(await page.evaluate(() => localStorage.length), 0, 'the example must not be saved');

  // Refuses a trade with no reason, and a line on the wrong side.
  await write({ asset: 'aapl', side: 'up', price: '200' }); await page.click('text=Break my rule and save it'); await sees(main, 'Write your reason');
  await write({ reason: '<img src=x onerror=alert(1)> weak iPhone sales will recover', wrong_price: '210' }); await page.click('button.main'); await sees(page.locator('form .error'), 'needs to be below 200');
  await write({ wrong_price: '190', days: '14' }); await page.click('text=Remember this trade'); await sees(main, '190 would prove you wrong');

  // Price check, moving the line, closing with a lesson.
  await page.fill('[data-price]', '195'); await page.click('text=Check it'); await sees(main, 'Your line is 190');
  await page.click('text=Move my line'); await page.fill('.stack input', '185'); await page.click('text=Change it'); await sees(main, 'Write why');
  await page.fill('.stack textarea', 'noise'); await page.click('text=Change it'); await sees(main, 'Your line is 185');
  await page.fill('[data-price]', '184.5'); await page.click('text=Check it'); await sees(main, 'By your own words, this one is over');
  await page.click('text=I closed it'); await page.fill('.stack textarea', 'Stop buying phones'); await page.click('text=Close this trade'); await sees(main, 'Lost 7.8%');

  // It survives a reload and answers back, with markup shown as plain text.
  await go('My rules'); await page.fill('.add input', 'Slept on it'); await page.click('text=Add rule');
  await page.reload(); await go('New trade'); await write({ asset: 'AAPL', side: 'down', reason: 'iPhone sales are weak' });
  await sees(recall, 'Stop buying phones'); await sees(recall, 'You gave a reason like this'); await sees(recall, '<img src=x'); await shot('5-own-words-back');
  await page.click('text=Copy it all for ChatGPT');
  const brief = await page.inputValue('#brief textarea'); for (const w of ['Slept on it', 'moved that line from 190 to 185', 'AAPL going down']) assert.ok(brief.includes(w), w);
  await shot('6-brief'); await page.click('#brief-close');

  // Backup, wipe, restore. A bad file changes nothing.
  await go('My rules');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download a copy' }).click()]); const path = await file.path();
  await page.click('text=Delete everything'); await page.click('text=Press again to delete everything'); await sees(page.locator('#toast'), 'Everything is deleted');
  await page.setInputFiles('input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await sees(page.locator('#toast'), 'isn’t an OutputLens backup');
  await page.setInputFiles('input[type=file]', path); await sees(page.locator('#toast'), 'Added 1 trade'); await sees(main, 'Slept on it');
  await go('My trades'); await sees(main, 'Stop buying phones');
  assert.deepEqual(problems, []); console.log(name, 'ok');
}
await browser.close(); server.close();
