// Talks to the Rust engine (../engine) compiled to WebAssembly.
let wasm;

export async function load(source = fetch('engine.wasm')) {
  const response = await source;
  if (!response.ok) throw new Error(`engine ${response.status}`);
  wasm = (await WebAssembly.instantiate(await response.arrayBuffer())).instance.exports;
}

export function ask(request) {
  const input = new TextEncoder().encode(JSON.stringify(request));
  const at = wasm.alloc(input.length);
  new Uint8Array(wasm.memory.buffer, at, input.length).set(input);
  const packed = BigInt.asUintN(64, wasm.run(at, input.length));
  const out = Number(packed >> 32n), len = Number(packed & 0xffffffffn);
  const text = new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, out, len));
  wasm.release(out, len);
  const answer = JSON.parse(text);
  if (answer.error) throw new Error(answer.error);
  return answer;
}
