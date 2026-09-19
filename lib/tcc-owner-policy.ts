export const TCC_OWNER_USER_ID_ENV = "TCC_OWNER_USER_ID";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type TccOwnerDecision =
  | { allowed: true }
  | { allowed: false; reason: "owner-not-configured" | "not-owner" };

export function configuredTccOwnerId(environment: Record<string, string | undefined> = process.env) {
  const value = environment[TCC_OWNER_USER_ID_ENV]?.trim();
  return value && UUID.test(value) ? value : null;
}

export function authorizeTccOwnerId(
  userId: string,
  environment: Record<string, string | undefined> = process.env
): TccOwnerDecision {
  const ownerId = configuredTccOwnerId(environment);
  if (!ownerId) return { allowed: false, reason: "owner-not-configured" };
  return userId === ownerId ? { allowed: true } : { allowed: false, reason: "not-owner" };
}
