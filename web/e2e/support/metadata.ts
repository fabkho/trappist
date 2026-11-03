/**
 * `hasMetadata` for the Playwright specs: whether the bytes carry EXIF or similar metadata (a JPEG APP1 "Exif"/XMP segment, a PNG
 * eXIf or text chunk, a WebP EXIF or XMP chunk). The app's own is in the chat layer (@fabkho/chat, `app/utils/photo.ts`), which
 * Playwright's loader cannot import: a TypeScript file inside node_modules is not transformed and Node refuses to strip its types.
 * `tests/chat-media.test.ts` checks that this one and the layer's agree, so the oracle cannot drift.
 */
export function hasMetadata(bytes: Uint8Array): boolean {
  const ascii = (at: number, n: number) => String.fromCharCode(...bytes.slice(at, at + n))
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2
    while (i + 4 <= bytes.length && bytes[i] === 0xff) {
      const marker = bytes[i + 1]!
      if (marker === 0xda || marker === 0xd9) break
      const length = (bytes[i + 2]! << 8) | bytes[i + 3]!
      if (marker === 0xe1) {
        const id = ascii(i + 4, 4)
        if (id === 'Exif' || id === 'http') return true
      }
      i += 2 + length
    }
    return false
  }
  if (bytes[0] === 0x89 && ascii(1, 3) === 'PNG') {
    for (let i = 8; i + 8 <= bytes.length; ) {
      const length = ((bytes[i]! << 24) | (bytes[i + 1]! << 16) | (bytes[i + 2]! << 8) | bytes[i + 3]!) >>> 0
      const type = ascii(i + 4, 4)
      if (type === 'eXIf' || type === 'tEXt' || type === 'iTXt' || type === 'zTXt') return true
      i += 12 + length
    }
    return false
  }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    for (let i = 12; i + 8 <= bytes.length; ) {
      const type = ascii(i, 4)
      const length = (bytes[i + 4]! | (bytes[i + 5]! << 8) | (bytes[i + 6]! << 16) | (bytes[i + 7]! << 24)) >>> 0
      if (type === 'EXIF' || type === 'XMP ') return true
      i += 8 + length + (length % 2)
    }
  }
  return false
}
