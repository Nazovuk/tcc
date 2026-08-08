import "server-only";

export type AIRequestScope = "ai-coach" | "visual-progress" | "provider-validation";
export type AISecurityEvent = "unauthenticated-attempt" | "ownership-rejected" | "rate-limit-rejected" | "provider-started" | "provider-succeeded" | "provider-output-rejected" | "fallback-served" | "provider-failed";

type RateLimitPolicy = { limit: number; windowMs: number };
export type RateLimitDecision = { allowed: boolean; retryAfterSeconds: number; implementation: "in-memory-non-durable" };
export interface AuthenticatedRateLimiter {
  consume(scope: AIRequestScope, userId: string): Promise<RateLimitDecision>;
}

const policies: Record<AIRequestScope, RateLimitPolicy> = {
  "ai-coach": { limit: 5, windowMs: 10 * 60_000 },
  "visual-progress": { limit: 3, windowMs: 10 * 60_000 },
  "provider-validation": { limit: 6, windowMs: 10 * 60_000 }
};

type WindowEntry = { count: number; startedAt: number };

export function createInMemoryAuthenticatedRateLimiter(
  now: () => number = Date.now
): AuthenticatedRateLimiter {
  const entries = new Map<string, WindowEntry>();
  return {
    async consume(scope, userId) {
      const policy = policies[scope];
      const key = `${scope}:${userId}`;
      const timestamp = now();
      const previous = entries.get(key);
      if (!previous || timestamp - previous.startedAt >= policy.windowMs) {
        entries.set(key, { count: 1, startedAt: timestamp });
        return { allowed: true, retryAfterSeconds: 0, implementation: "in-memory-non-durable" };
      }
      if (previous.count >= policy.limit) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((policy.windowMs - (timestamp - previous.startedAt)) / 1_000)),
          implementation: "in-memory-non-durable"
        };
      }
      previous.count += 1;
      return { allowed: true, retryAfterSeconds: 0, implementation: "in-memory-non-durable" };
    }
  };
}

const limiter = createInMemoryAuthenticatedRateLimiter();

export async function consumeAuthenticatedAIRateLimit(scope: AIRequestScope, userId: string) {
  return limiter.consume(scope, userId);
}

export function aiRateLimitResponse(retryAfterSeconds: number): Response {
  return Response.json(
    { ok: false, code: "rate-limited", message: "Too many requests. Try again shortly." },
    {
      status: 429,
      headers: {
        "cache-control": "no-store",
        "retry-after": String(Math.max(1, retryAfterSeconds))
      }
    }
  );
}

function safeRequestId(value: string | null | undefined) {
  const candidate = value?.trim() || "";
  return /^[A-Za-z0-9_-]{8,80}$/.test(candidate) ? candidate : crypto.randomUUID();
}

/** Logs categorical security telemetry only; no identity, prompt, token, key, photo, or health data. */
export function recordAISecurityEvent(event: AISecurityEvent, input: { route: string; request?: Request; provider?: "gemini" | "openai"; scope?: AIRequestScope }) {
  console.info("[tcc-ai-security]", {
    event,
    requestId: safeRequestId(input.request?.headers.get("x-request-id")),
    route: input.route,
    ...(input.provider ? { provider: input.provider } : {}),
    ...(input.scope ? { scope: input.scope } : {})
  });
}
