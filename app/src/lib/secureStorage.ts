import * as SecureStore from 'expo-secure-store'

/**
 * SecureStore adapter for supabase-js.
 *
 * iOS keychain items are rejected somewhere above ~2 KB and a Supabase session
 * (two JWTs plus user metadata) regularly passes that, so values are split into
 * numbered chunks. Chunk 0 holds the count, which is also what `getItem` reads
 * first — a key that was never written simply returns null.
 */
const CHUNK = 1536

const chunkKey = (key: string, i: number) => `${key}.${i}`

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const count = await SecureStore.getItemAsync(key)
    if (!count) return null

    const parts = await Promise.all(
      Array.from({ length: Number(count) }, (_, i) => SecureStore.getItemAsync(chunkKey(key, i))),
    )
    // A partially written value is unusable; treat it as absent rather than
    // handing supabase-js a truncated session.
    return parts.some((p) => p === null) ? null : parts.join('')
  },

  async setItem(key: string, value: string): Promise<void> {
    await this.removeItem(key)

    const parts: string[] = []
    for (let i = 0; i < value.length; i += CHUNK) parts.push(value.slice(i, i + CHUNK))

    await Promise.all(parts.map((part, i) => SecureStore.setItemAsync(chunkKey(key, i), part)))
    await SecureStore.setItemAsync(key, String(parts.length))
  },

  async removeItem(key: string): Promise<void> {
    const count = await SecureStore.getItemAsync(key)
    if (!count) return

    await Promise.all(
      Array.from({ length: Number(count) }, (_, i) => SecureStore.deleteItemAsync(chunkKey(key, i))),
    )
    await SecureStore.deleteItemAsync(key)
  },
}
