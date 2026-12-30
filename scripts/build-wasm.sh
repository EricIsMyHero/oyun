#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
rustc --edition=2021 --crate-type=cdylib --target wasm32-unknown-unknown \
  -C opt-level=3 -C panic=abort -C strip=symbols -C link-arg=-zstack-size=65536 \
  rust/separation.rs -o arena/js/separation.wasm
chmod 644 arena/js/separation.wasm
