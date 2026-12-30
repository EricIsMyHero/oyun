# Arena CPU and rendering checks

## Rust collision scan

The browser loads a 393-byte WebAssembly module compiled from [separation.rs](../rust/separation.rs). At 32–1024 eligible bodies it scans a packed array of x, y and radius values. It skips pairs whose bounding boxes cannot overlap. JavaScript retains the exact distance check, position updates, gates and status rules. The scanner resumes in pair order after writing back moved bodies. Each match has its own buffer. Small or oversized groups, offline loading failures and unsupported browsers use JavaScript. Node simulations default to JS.

Rebuild from the project root with Rust 1.90.0 and no third-party crates. Commit the binary with its source so Pages does not need a build step. Bump the URL in separation.mjs when changing the binary.

```sh
rustup target add wasm32-unknown-unknown
bash scripts/build-wasm.sh
rustc --edition=2021 --test rust/separation.rs -o /tmp/cam-rust-test
/tmp/cam-rust-test
node --test tests/arena-separation.test.cjs
node scripts/bench-separation.mjs
```

Median microseconds per separation pass on spaced units, 11 batches of 100 passes after warmup. Dense crowds require more callbacks for actual collisions. These times cover only collision scanning and resolution.

| Bodies | Original JS (76c4786) | JS fallback | Rust + JS |
| ---: | ---: | ---: | ---: |
| 32 | 39.82 | 5.38 | 1.36 |
| 64 | 73.46 | 28.21 | 4.61 |
| 128 | 363.49 | 74.90 | 10.75 |
| 256 | 1020.34 | 307.87 | 39.79 |

## Canvas checks

Run `node tests/arena-performance.browser.cjs` with Playwright and Chromium. The test uses a fixed 48-unit formation and advances the scene clock while combat is paused. It measures the main canvas and minimap in the application animation loop. The final 60 samples supply the median and 95th percentile. The last column in the terminal reports horizontal overflow in pixels. It also checks for browser errors, active Wasm and identical terrain pixels. External images are blocked, so the test uses fallback portraits.

A stationary battle camera reuses the scaled terrain crop on screens at least 600 CSS pixels wide. The cache skips surfaces above 2.5 million pixels. Fog, effects and sprites are drawn live. The phone-sized viewport uses reduced motion and bypasses the cache. It measures timing variation, not an expected cache gain.

Headless Chromium, milliseconds. Each pair is median / p95. Drawing cost measures CPU submission time. Frame intervals include browser scheduling. These are lab measurements from this workspace and do not establish device FPS.

| Viewport | Map | Draw before | Draw after | Interval before | Interval after |
| --- | --- | ---: | ---: | ---: | ---: |
| 390 | verdant | 10.40 / 19.50 | 5.60 / 11.10 | 28.00 / 43.60 | 16.50 / 28.60 |
| 390 | waterfall | 9.40 / 17.90 | 8.90 / 22.70 | 21.90 / 34.30 | 19.90 / 34.50 |
| 390 | lava | 6.90 / 19.20 | 6.20 / 12.20 | 19.10 / 34.60 | 17.80 / 33.80 |
| 390 | swamp | 7.70 / 19.80 | 7.70 / 18.70 | 21.00 / 36.20 | 18.40 / 38.50 |
| 390 | prison | 8.10 / 13.40 | 9.70 / 23.60 | 20.00 / 26.90 | 27.20 / 46.50 |
| 1280 | verdant | 12.40 / 32.40 | 5.40 / 11.90 | 24.70 / 60.50 | 17.30 / 27.80 |
| 1280 | waterfall | 19.60 / 27.60 | 5.20 / 10.40 | 23.50 / 31.80 | 16.70 / 25.60 |
| 1280 | lava | 21.10 / 42.40 | 3.90 / 7.00 | 28.80 / 58.30 | 16.60 / 17.50 |
| 1280 | swamp | 24.20 / 55.30 | 5.00 / 12.60 | 29.30 / 68.80 | 16.80 / 51.90 |
| 1280 | prison | 18.10 / 34.50 | 5.80 / 11.70 | 21.70 / 39.50 | 18.90 / 30.50 |

Repeating Ironveil Prison three times at 390px gave median frame intervals of 16.7–20.7 ms before and 17.6–18.2 ms after, with p95 of 21.5–36.7 ms before and 26.3–31.4 ms after. The phone-sized measurements show variability and no consistent improvement. Check physical devices before drawing mobile conclusions.

## Other modes

A short smoke check on 960 × 700 Chromium with software rendering sampled 20 consecutive animation intervals after five warm-up intervals. Survival with Soldier measured 66.7 ms median and 99.9 ms p95. Crosslane 3D with the default match measured 383.3 ms median and 666.7 ms p95. Neither page raised a script exception. These short runs flag slow software rendering for further profiling. They do not measure GPU-backed gameplay. This change targets Arena only.
