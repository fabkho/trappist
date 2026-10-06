/**
 * A small animated GIF made here (no binary fixture in the repo): 160 × 120,
 * two frames, the app's paper, accent and sea colours with a dot that moves.
 * Written "uncompressed" (8-bit codes with a clear code every 100 pixels, so
 * the LZW code size never grows): valid for every decoder, just not small.
 */
const PALETTE: Array<[number, number, number]> = [
  [0xf7, 0xf8, 0xfc],
  [0xd4, 0xac, 0xa0],
  [0xa2, 0xba, 0xb8],
  [0x3d, 0x50, 0x80],
  [0xe2, 0xc4, 0x9a],
]

function frame(width: number, height: number, t: number): number[] {
  const pixels: number[] = []
  const cx = width * (0.3 + 0.4 * t)
  const cy = height / 2
  const r = height / 4
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) pixels.push(3)
      else if (y < height / 2) pixels.push(t < 0.5 ? 1 : 4)
      else pixels.push(2)
    }
  }
  return pixels
}

function imageData(pixels: number[]): number[] {
  const CLEAR = 128
  const END = 129
  const codes: number[] = [CLEAR]
  pixels.forEach((p, i) => {
    if (i > 0 && i % 100 === 0) codes.push(CLEAR)
    codes.push(p)
  })
  codes.push(END)
  const out: number[] = [7]
  for (let i = 0; i < codes.length; i += 255) {
    const block = codes.slice(i, i + 255)
    out.push(block.length, ...block)
  }
  out.push(0)
  return out
}

export function sampleGif(width = 160, height = 120): Buffer {
  const bytes: number[] = [...Buffer.from('GIF89a')]
  bytes.push(width & 255, width >> 8, height & 255, height >> 8, 0xf6, 0, 0) // global table, 128 colours
  for (let i = 0; i < 128; i++) bytes.push(...(PALETTE[i] ?? [0, 0, 0]))
  bytes.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0) // loop forever
  for (const t of [0, 1]) {
    bytes.push(0x21, 0xf9, 4, 0, 50, 0, 0, 0) // half a second a frame
    bytes.push(0x2c, 0, 0, 0, 0, width & 255, width >> 8, height & 255, height >> 8, 0)
    bytes.push(...imageData(frame(width, height, t)))
  }
  bytes.push(0x3b)
  return Buffer.from(bytes)
}
