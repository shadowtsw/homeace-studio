// Checks that this Node runs without Wasm SIMD, like on a CPU without SSE4.1. The job "without SIMD" in
// .github/workflows/checks.yml starts with it: without this check it could pass for the wrong reason.
//
// Usage (from the project root): node --no-enable-sse4-1 scripts/check-simd-off.mjs   → exit 1 when SIMD works

/** The smallest module that needs SIMD: one function, "i8x16.splat" and "i8x16.popcnt". */
const SIMD_MODULE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
  253, 98, 11,
]);

if (WebAssembly.validate(SIMD_MODULE)) {
  console.error("Wasm SIMD works here, so this run says nothing about a CPU without it.");
  process.exit(1);
}

console.log(`No Wasm SIMD (Node ${process.version}), as intended.`);
