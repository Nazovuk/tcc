export const AUTH_STARTUP_TIMEOUT_MS = 5_000;

export class AuthUnavailableError extends Error {
  constructor() { super("Authentication is temporarily unavailable."); this.name = "AuthUnavailableError"; }
}

/** Bound the whole SDK operation, including initialisation, refresh and retries. */
export async function withAuthDeadline<T>(operation: (signal: AbortSignal) => Promise<T>, timeoutMs = AUTH_STARTUP_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new AuthUnavailableError()); }, timeoutMs);
  });
  try { return await Promise.race([operation(controller.signal), deadline]); }
  finally { clearTimeout(timer); controller.abort(); }
}

export function authFetch(signal: AbortSignal): typeof fetch {
  return (input, init) => {
    const incoming = init?.signal || (input instanceof Request ? input.signal : undefined);
    if (!incoming) return fetch(input, { ...init, signal });
    const combined = new AbortController();
    for (const source of [signal, incoming]) {
      if (source.aborted) combined.abort();
      else source.addEventListener("abort", () => combined.abort(), { once: true });
    }
    return fetch(input, { ...init, signal: combined.signal });
  };
}

export function authServiceUnavailable(error: { status?: number; name?: string }): boolean {
  return error.status === undefined || error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500;
}
