function formatUuid(bytes: Uint8Array): string {
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createClientId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    return formatUuid(globalThis.crypto.getRandomValues(new Uint8Array(16)));
  }

  const timestamp = Date.now().toString(16).padStart(12, "0");
  const entropy = `${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`;
  const hex = `${timestamp}${entropy}`.padEnd(32, "0").slice(0, 32);
  return formatUuid(Uint8Array.from(hex.match(/.{2}/g) || [], (value) => Number.parseInt(value, 16)));
}
