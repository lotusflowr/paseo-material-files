import { useRpc } from "@getpaseo/plugin/client";
import { useEffect, useSyncExternalStore } from "react";
import { fetchIcons, type IconPayload, MAX_ICON_KEYS } from "../shared/files";

const cache: IconPayload = { icons: {}, light: {} };
const asked = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

export function iconCache(): IconPayload {
  return cache;
}

export function missingIcons(keys: Iterable<string | undefined>): string[] {
  const missing = new Set<string>();
  for (const key of keys) if (key && !asked.has(key)) missing.add(key);
  return [...missing];
}

export function storeIcons(requested: readonly string[], payload: IconPayload): void {
  for (const key of requested) asked.add(key);
  Object.assign(cache.icons, payload.icons);
  Object.assign(cache.light, payload.light);
  version++;
  for (const listener of listeners) listener();
}

function forget(requested: readonly string[]): void {
  for (const key of requested) asked.delete(key);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useIcons(keys: readonly (string | undefined)[]): number {
  const load = useRpc(fetchIcons);
  const current = useSyncExternalStore(subscribe, () => version);
  const missing = missingIcons(keys).slice(0, MAX_ICON_KEYS);
  const wanted = missing.join("\0");
  useEffect(() => {
    if (!wanted) return;
    const requested = wanted.split("\0");
    for (const key of requested) asked.add(key);
    load({ keys: requested }).then(
      (payload) => storeIcons(requested, payload),
      () => forget(requested),
    );
  }, [wanted, load]);
  return current;
}
