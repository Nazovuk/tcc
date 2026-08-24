const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const { createClientId } = require("../lib/client-id.ts");

const originalCrypto = globalThis.crypto;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
try {
  const nativeId = "00000000-0000-4000-8000-000000000001";
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { randomUUID: () => nativeId } });
  assert.equal(createClientId(), nativeId, "native randomUUID is preferred");

  let call = 0;
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues: (bytes) => { call += 1; bytes.fill(call); return bytes; } } });
  const secureFallback = createClientId();
  assert.match(secureFallback, uuidPattern, "getRandomValues fallback remains UUID-compatible");

  Object.defineProperty(globalThis, "crypto", { configurable: true, value: {} });
  const first = createClientId();
  const second = createClientId();
  assert.match(first, uuidPattern, "final fallback remains UUID-compatible");
  assert.match(second, uuidPattern, "final fallback remains UUID-compatible");
  assert.notEqual(first, second, "fallback client IDs remain unique across consecutive calls");

  Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
  assert.match(createClientId(), uuidPattern, "client ID generation remains safe when the crypto object is unavailable");
} finally {
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: originalCrypto });
}

console.log("client-id tests passed");
