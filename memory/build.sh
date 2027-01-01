#!/bin/sh
# Rebuild the engine that the website loads.
set -e
cd "$(dirname "$0")/engine"
cargo test
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/outputlens_memory.wasm ../web/engine.wasm
