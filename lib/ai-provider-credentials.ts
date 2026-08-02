import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type AIProviderName = "gemini" | "openai";

type EncryptedCredential = {
  encrypted_api_key: string;
  encryption_iv: string;
  encryption_tag: string;
  model: string;
};

function encryptionKey(): Buffer {
  const encoded = process.env.AI_PROVIDER_ENCRYPTION_KEY?.trim();
  if (!encoded) throw new Error("AI_PROVIDER_ENCRYPTION_KEY is required.");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("AI_PROVIDER_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  return key;
}

export function encryptProviderKey(apiKey: string, model: string): EncryptedCredential {
  const nonce = randomBytes(12);
  const replacement = createCipheriv("aes-256-gcm", encryptionKey(), nonce);
  const encrypted = Buffer.concat([replacement.update(apiKey, "utf8"), replacement.final()]);
  return {
    encrypted_api_key: encrypted.toString("base64"),
    encryption_iv: nonce.toString("base64"),
    encryption_tag: replacement.getAuthTag().toString("base64"),
    model
  };
}

export function decryptProviderKey(row: { encrypted_api_key: string; encryption_iv: string; encryption_tag: string }): string {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(row.encryption_iv, "base64"));
  decipher.setAuthTag(Buffer.from(row.encryption_tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(row.encrypted_api_key, "base64")), decipher.final()]).toString("utf8");
}

export async function getStoredProviderCredential(userId: string, provider: AIProviderName) {
  const { data, error } = await createSupabaseAdminClient().from("ai_provider_credentials").select("provider, encrypted_api_key, encryption_iv, encryption_tag, model, updated_at").eq("user_id", userId).eq("provider", provider).maybeSingle();
  if (error) throw error;
  if (!data) return undefined;
  return { provider, apiKey: decryptProviderKey(data), model: data.model };
}

export async function upsertStoredProviderCredential(userId: string, provider: AIProviderName, apiKey: string, model: string) {
  const encrypted = encryptProviderKey(apiKey, model);
  const { error } = await createSupabaseAdminClient().from("ai_provider_credentials").upsert({ user_id: userId, provider, ...encrypted }, { onConflict: "user_id,provider" });
  if (error) throw error;
}

export async function deleteStoredProviderCredential(userId: string, provider: AIProviderName) {
  const { error } = await createSupabaseAdminClient().from("ai_provider_credentials").delete().eq("user_id", userId).eq("provider", provider);
  if (error) throw error;
}

export function maskProviderKey(apiKey: string): string {
  return `Configured ·••••${apiKey.slice(-4)}`;
}
