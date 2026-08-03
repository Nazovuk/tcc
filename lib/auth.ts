export function safeAuthRedirectPath(candidate: string | null | undefined, fallback = "/?tab=settings"): string {
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) return fallback;
  return candidate;
}

export type AuthViewState = "unavailable" | "loading" | "refreshing" | "signed-out" | "signed-in" | "error";
