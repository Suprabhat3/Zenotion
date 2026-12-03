"use client";

import { useSyncExternalStore } from "react";
import {
  AI_PROVIDER_META,
  DEFAULT_AI_CONFIG,
  type AiConfig,
  type AiProviderId,
  type ProviderCredentials,
} from "@/lib/ai-providers";

export const AI_CONFIG_STORAGE_KEY = "zenotion-ai-config";
export const AI_CONFIG_CHANGE_EVENT = "zenotion-ai-config-change";
export const AI_SETTINGS_OPEN_EVENT = "zenotion-ai-settings-open";

// ---------------------------------------------------------------------------
// AES-GCM client-side encryption helpers — API keys are encrypted at rest in
// localStorage via Web Crypto (PBKDF2 + 256-bit AES-GCM with a random 12-byte IV).
// Combined with strict CSP headers in next.config.ts to prevent XSS access.
// ---------------------------------------------------------------------------

const CRYPTO_SALT = "zenotion-ai-salt-v1";
const CRYPTO_ITERATIONS = 100_000;
const ENC_PREFIX = "enc:";

let cachedDerivedKeyPromise: Promise<CryptoKey> | null = null;

function getDerivedKey(): Promise<CryptoKey> {
  if (cachedDerivedKeyPromise) return cachedDerivedKeyPromise;

  cachedDerivedKeyPromise = (async () => {
    const raw = new TextEncoder().encode(
      `${window.location.origin}::${CRYPTO_SALT}`,
    );
    const baseKey = await crypto.subtle.importKey("raw", raw, "PBKDF2", false, [
      "deriveKey",
    ]);
    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: new TextEncoder().encode(CRYPTO_SALT),
        iterations: CRYPTO_ITERATIONS,
        hash: "SHA-256",
      },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  })().catch((err) => {
    cachedDerivedKeyPromise = null;
    throw err;
  });

  return cachedDerivedKeyPromise;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(""));
}

async function encryptString(plaintext: string): Promise<string> {
  const key = await getDerivedKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded,
  );
  // Combine iv + ciphertext and base64-encode for storage.
  const combined = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.byteLength);
  return bytesToBase64(combined);
}

async function decryptString(stored: string): Promise<string> {
  const key = await getDerivedKey();
  const combined = Uint8Array.from(atob(stored), (c) => c.charCodeAt(0));
  if (combined.byteLength <= 12) {
    throw new Error("Invalid encrypted payload.");
  }
  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext,
  );
  return new TextDecoder().decode(plaintext);
}

function subscribe(onStoreChange: () => void): () => void {
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(AI_CONFIG_CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(AI_CONFIG_CHANGE_EVENT, handler);
  };
}

// Stored shape — apiKey is AES-GCM encrypted, prefixed with "enc:" so we can
// detect legacy plaintext entries and migrate them automatically.
type StoredEntry = { apiKey: string; model: string };
type StoredConfig = {
  activeProvider?: string;
  providers?: Record<string, StoredEntry>;
};

async function decryptApiKey(
  stored: string,
): Promise<{ key: string; wasPlaintext: boolean }> {
  if (!stored.startsWith(ENC_PREFIX)) {
    return { key: stored, wasPlaintext: Boolean(stored.trim()) };
  }
  try {
    return {
      key: await decryptString(stored.slice(ENC_PREFIX.length)),
      wasPlaintext: false,
    };
  } catch {
    return { key: "", wasPlaintext: false };
  }
}

async function encryptApiKey(plaintext: string): Promise<string> {
  return ENC_PREFIX + (await encryptString(plaintext));
}

async function parseStoredConfig(raw: string | null): Promise<AiConfig> {
  if (!raw) return DEFAULT_AI_CONFIG;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return DEFAULT_AI_CONFIG;

    const record = parsed as StoredConfig;

    const activeProviderRaw =
      record.activeProvider === "grok" ? "groq" : record.activeProvider;
    const activeProvider =
      activeProviderRaw && activeProviderRaw in AI_PROVIDER_META
        ? (activeProviderRaw as AiProviderId)
        : DEFAULT_AI_CONFIG.activeProvider;

    const providers: AiConfig["providers"] = {};
    let needsMigration = false;

    if (record.providers && typeof record.providers === "object") {
      for (const [rawId, entry] of Object.entries(record.providers)) {
        const id = (rawId === "grok" ? "groq" : rawId) as AiProviderId;
        if (!(id in AI_PROVIDER_META)) continue;
        if (!entry || typeof entry !== "object") continue;
        if (typeof entry.apiKey !== "string") continue;

        const { key: apiKey, wasPlaintext } = await decryptApiKey(entry.apiKey);
        if (!apiKey) continue;
        if (wasPlaintext) needsMigration = true;

        providers[id] = {
          apiKey,
          model:
            typeof entry.model === "string" && entry.model.trim()
              ? entry.model.trim()
              : AI_PROVIDER_META[id].defaultModel,
        };
      }
    }

    const config: AiConfig = { activeProvider, providers };

    // Automatically encrypt any legacy plaintext keys in storage.
    if (needsMigration) {
      void writeAiConfig(config);
    }

    return config;
  } catch {
    return DEFAULT_AI_CONFIG;
  }
}

// ---------------------------------------------------------------------------
// Sync snapshot for useSyncExternalStore — we keep a cached decrypted config
// so re-renders don't trigger repeated decryption round-trips.
// ---------------------------------------------------------------------------

let cachedRaw: string | null = null;
let cachedConfig: AiConfig = DEFAULT_AI_CONFIG;
// Promise in flight so concurrent calls coalesce onto a single decryption run.
let pendingLoad: Promise<AiConfig> | null = null;

export function readAiConfig(): AiConfig {
  if (typeof window === "undefined") return DEFAULT_AI_CONFIG;
  const raw = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
  if (raw === cachedRaw) return cachedConfig;

  // Kick off async decryption in the background; return stale cache immediately
  // so the synchronous snapshot stays stable for React.
  if (!pendingLoad) {
    pendingLoad = parseStoredConfig(raw).then((config) => {
      cachedRaw = raw;
      cachedConfig = config;
      pendingLoad = null;
      // Notify subscribers so React re-renders with the decrypted values.
      window.dispatchEvent(new Event(AI_CONFIG_CHANGE_EVENT));
      return config;
    });
  }

  return cachedConfig;
}

/** Resolves once the stored config is fully decrypted. Use before AI calls. */
export async function readAiConfigAsync(): Promise<AiConfig> {
  if (typeof window === "undefined") return DEFAULT_AI_CONFIG;
  if (pendingLoad) return pendingLoad;
  const raw = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
  if (raw === cachedRaw) return cachedConfig;
  return parseStoredConfig(raw).then((config) => {
    cachedRaw = raw;
    cachedConfig = config;
    return config;
  });
}

function getServerSnapshot(): AiConfig {
  return DEFAULT_AI_CONFIG;
}

export async function writeAiConfig(config: AiConfig): Promise<void> {
  // Encrypt each apiKey before persisting.
  const encryptedProviders: Record<string, StoredEntry> = {};
  for (const [id, creds] of Object.entries(config.providers)) {
    encryptedProviders[id] = {
      apiKey: await encryptApiKey(creds.apiKey),
      model: creds.model,
    };
  }
  const stored: StoredConfig = {
    activeProvider: config.activeProvider,
    providers: encryptedProviders,
  };
  const serialized = JSON.stringify(stored);
  localStorage.setItem(AI_CONFIG_STORAGE_KEY, serialized);
  // Update cache with the plaintext config so the next readAiConfig() is fast.
  cachedRaw = serialized;
  cachedConfig = config;
  window.dispatchEvent(new Event(AI_CONFIG_CHANGE_EVENT));
}

export async function updateProviderCredentials(
  provider: AiProviderId,
  credentials: ProviderCredentials,
): Promise<AiConfig> {
  const current = await readAiConfigAsync();
  const next: AiConfig = {
    ...current,
    providers: {
      ...current.providers,
      [provider]: {
        apiKey: credentials.apiKey.trim(),
        model:
          credentials.model.trim() || AI_PROVIDER_META[provider].defaultModel,
      },
    },
  };
  await writeAiConfig(next);
  return next;
}

export async function setActiveProvider(
  provider: AiProviderId,
): Promise<AiConfig> {
  const current = await readAiConfigAsync();
  const next: AiConfig = { ...current, activeProvider: provider };
  await writeAiConfig(next);
  return next;
}

export async function clearProviderCredentials(
  provider: AiProviderId,
): Promise<AiConfig> {
  const current = await readAiConfigAsync();
  const providers = { ...current.providers };
  delete providers[provider];
  const next: AiConfig = { ...current, providers };
  await writeAiConfig(next);
  return next;
}

export function clearAllAiConfig(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(AI_CONFIG_STORAGE_KEY);
  cachedRaw = null;
  cachedConfig = DEFAULT_AI_CONFIG;
  cachedDerivedKeyPromise = null;
  window.dispatchEvent(new Event(AI_CONFIG_CHANGE_EVENT));
}

export function openAiSettings(): void {
  window.dispatchEvent(new Event(AI_SETTINGS_OPEN_EVENT));
}

export function useAiConfig(): AiConfig {
  return useSyncExternalStore(subscribe, readAiConfig, getServerSnapshot);
}
