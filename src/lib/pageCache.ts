import { AuthService } from "./auth";

const cacheStore = new Map<string, unknown>();

function scopedKey(key: string): string {
  const userId = AuthService.getCurrentUser()?.id || "anon";
  return `${userId}::${key}`;
}

export function getPageCache<T>(key: string): T | null {
  const fullKey = scopedKey(key);
  if (!cacheStore.has(fullKey)) return null;
  return cacheStore.get(fullKey) as T;
}

export function setPageCache<T>(key: string, value: T): void {
  cacheStore.set(scopedKey(key), value);
}

export function clearPageCache(): void {
  cacheStore.clear();
}
