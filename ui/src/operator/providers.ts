import { useEffect, useState } from "react";
import { api } from "./api";

export type Provider = { id: string; label: string };

let cached: Provider[] = [];

/** The AI services Nnwom can talk to. */
export function useProviders() {
  const [providers, setProviders] = useState<Provider[]>(cached);
  useEffect(() => {
    if (cached.length) return;
    api<{ providers: Provider[] }>("GET", "/assistant/status")
      .then((status) => {
        cached = status.providers ?? [];
        setProviders(cached);
      })
      .catch(() => {});
  }, []);
  return providers;
}

/** Is this key working? One tiny question to the service. */
export async function testKey(provider: string, key: string, model: string): Promise<{ ok: boolean; message: string }> {
  try {
    return await api("POST", "/assistant/check", { provider, key, model });
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not check the key." };
  }
}
