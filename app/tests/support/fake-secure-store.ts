/**
 * Stands in for expo-secure-store, which is a native module and cannot run
 * under Node. Only the three calls src/lib/secureStorage.ts makes are provided,
 * with the same shape (missing key -> null), so the chunking adapter itself is
 * the real one under test.
 *
 * Wired in through resolve.alias in vitest.config.ts.
 */
const keychain = new Map<string, string>()

export async function getItemAsync(key: string): Promise<string | null> {
  return keychain.has(key) ? keychain.get(key)! : null
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  keychain.set(key, value)
}

export async function deleteItemAsync(key: string): Promise<void> {
  keychain.delete(key)
}

/** Test-only window into the fake keychain. */
export function keychainKeys(): string[] {
  return [...keychain.keys()].sort()
}

export function clearKeychain(): void {
  keychain.clear()
}
