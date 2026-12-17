#!/bin/sh
set -eu
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# Reuse local wasm-bindgen & sysroot from sibling orbit-lab if not globally installed
if ! command -v wasm-bindgen >/dev/null 2>&1; then
  if [ -x "$SCRIPT_DIR/../../orbit-lab/target/bin/wasm-bindgen" ]; then
    export PATH="$SCRIPT_DIR/../../orbit-lab/target/bin:$PATH"
  fi
fi

if [ -d "$SCRIPT_DIR/../../orbit-lab/target/sysroot/lib/rustlib/wasm32-unknown-unknown" ]; then
  export CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS="--sysroot=$SCRIPT_DIR/../../orbit-lab/target/sysroot"
fi

cargo build --lib --release --target wasm32-unknown-unknown
wasm-bindgen target/wasm32-unknown-unknown/release/rf_plasma_engine.wasm \
  --target web \
  --out-dir ../web/src/pkg
