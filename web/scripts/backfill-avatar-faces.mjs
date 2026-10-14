#!/usr/bin/env node
/**
 * One-off backfill of the 256 px faces (docs/plans/storage-egress.md §5.2, the audit of 2026-10-14, row 5).
 *
 * Since 1.25.0 the lists draw `{id}/avatar-256.jpg` instead of the 1024 px photo, but the face is made on the member's
 * own phone, the next time she opens the app — so 74 of 94 members had none, and every draw of her avatar cost a
 * failed request and then the full 297 kB photo. This script makes the missing ones on the owner's Mac: it reads
 * every `profiles.avatar_path`, skips the faces that exist, downloads the photo, cuts the same face the client
 * cuts (`resizeToFace`, `app/data/avatarFace.ts`: the biggest centred square, 256 px, JPEG quality 86) with the
 * macOS `sips` tool, and uploads it next to the photo with a year of `Cache-Control` (`AVATAR_CACHE_CONTROL`).
 *
 *   node scripts/backfill-avatar-faces.mjs --url https://<project>.supabase.co --dry-run   # look first
 *   node scripts/backfill-avatar-faces.mjs --url https://<project>.supabase.co             # then do it
 *
 * Flags
 *   --url <https://….supabase.co>   the project (or SUPABASE_URL); never a key
 *   --dry-run                        read and report only: nothing is downloaded or written
 *   --force                          make the face again even where one exists
 *   --recache-originals              also re-upload each stored photo, unchanged, with the year of `Cache-Control`
 *                                    (the old ones were stored with one hour, so the browser asks again every hour)
 *   --keychain-service <name>        the Keychain item that holds the service-role key (default below)
 *
 * The service-role key is read from the macOS Keychain and never printed, logged or passed on a command line:
 *   security add-generic-password -a "$USER" -s trappist-supabase-service-role -w     # asks for the key once
 *   security find-generic-password -s trappist-supabase-service-role -w               # what this script runs
 * Service name: `trappist-supabase-service-role` (override with --keychain-service). Run it from `web/`.
 * Safe to run twice: a face that exists is skipped.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const EDGE = 256 // AVATAR_FACE_EDGE
const QUALITY = 86 // AVATAR_FACE_QUALITY (0.86)
const SUFFIX = '-256' // AVATAR_FACE_SUFFIX
const CACHE_CONTROL = '31536000' // AVATAR_CACHE_CONTROL: a year
const DEFAULT_KEYCHAIN_SERVICE = 'trappist-supabase-service-role'
const PATH = /^([0-9a-f-]{36})\/([^/]+?)(\.[A-Za-z0-9]+)$/i

/** `{id}/avatar-1.jpg` → `{id}/avatar-1-256.jpg` (`avatarFacePath`); a face stays itself; null for anything else. */
export function facePathOf(path) {
  const match = PATH.exec(path ?? '')
  if (!match) return null
  const [, folder, name, extension] = match
  return name.endsWith(SUFFIX) ? path : `${folder}/${name}${SUFFIX}${extension}`
}

export function parseArgs(argv, env = process.env) {
  const out = { url: env.SUPABASE_URL ?? '', dryRun: false, force: false, recache: false, service: DEFAULT_KEYCHAIN_SERVICE }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') out.dryRun = true
    else if (a === '--force') out.force = true
    else if (a === '--recache-originals') out.recache = true
    else if (a === '--url') out.url = argv[++i] ?? ''
    else if (a === '--keychain-service') out.service = argv[++i] ?? ''
    else throw new Error(`unknown argument: ${a}`)
  }
  out.url = out.url.replace(/\/$/, '')
  return out
}

/** The service-role key from the Keychain. The error never carries it. */
function readKey(service) {
  try {
    return execFileSync('security', ['find-generic-password', '-s', service, '-w'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    throw new Error(`no Keychain item "${service}" (security add-generic-password -a "$USER" -s ${service} -w)`)
  }
}

/** The face of a photo, as `resizeToFace` makes it: the biggest centred square, 256 px, JPEG 86. */
export function makeFace(bytes, dir) {
  const input = join(dir, 'photo')
  const output = join(dir, 'face.jpg')
  writeFileSync(input, bytes)
  const info = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', input], { encoding: 'utf8' })
  const width = Number(/pixelWidth:\s*(\d+)/.exec(info)?.[1])
  const height = Number(/pixelHeight:\s*(\d+)/.exec(info)?.[1])
  const edge = Math.min(width, height)
  if (!(edge > 0)) throw new Error('not a picture')
  // Two calls: sips does not apply a crop and a resize in the order they are given when they share one.
  const square = join(dir, 'square')
  execFileSync('sips', ['-c', String(edge), String(edge), input, '--out', square], { stdio: 'ignore' })
  execFileSync(
    'sips',
    ['-z', String(EDGE), String(EDGE), '-s', 'format', 'jpeg', '-s', 'formatOptions', String(QUALITY), square, '--out', output],
    { stdio: 'ignore' },
  )
  return readFileSync(output)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!/^https:\/\/[^/]+$/.test(args.url)) throw new Error('--url https://<project>.supabase.co is required')
  const client = createClient(args.url, readKey(args.service), { auth: { persistSession: false, autoRefreshToken: false } })
  const bucket = client.storage.from('avatars')

  const rows = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from('profiles').select('id, avatar_path').not('avatar_path', 'is', null).order('id').range(from, from + 999)
    if (error) throw new Error(`profiles: ${error.message}`)
    rows.push(...data)
    if (data.length < 1000) break
  }
  console.log(`${rows.length} members with a photo${args.dryRun ? ' (dry run: nothing is written)' : ''}`)

  const dir = mkdtempSync(join(tmpdir(), 'avatar-faces-'))
  const count = { made: 0, skipped: 0, failed: 0, recached: 0 }
  let bytesIn = 0
  let bytesOut = 0
  try {
    for (const [index, row] of rows.entries()) {
      const label = `[${index + 1}/${rows.length}] ${row.avatar_path}`
      const face = facePathOf(row.avatar_path)
      if (!face) {
        console.log(`${label}: not an avatar path, skipped`)
        count.failed++
        continue
      }
      try {
        const folder = face.slice(0, face.lastIndexOf('/'))
        const name = face.slice(face.lastIndexOf('/') + 1)
        const { data: found, error: listError } = await bucket.list(folder, { search: name, limit: 5 })
        if (listError) throw new Error(listError.message)
        const there = (found ?? []).some((o) => o.name === name)
        if (there && !args.force && !args.recache) {
          count.skipped++
          continue
        }
        if (args.dryRun) {
          console.log(`${label}: ${there ? 'face exists' : 'face missing: would make it'}${args.recache ? ', would re-cache the photo' : ''}`)
          if (!there) count.made++
          continue
        }
        const { data: blob, error: downloadError } = await bucket.download(row.avatar_path)
        if (downloadError || !blob) throw new Error(downloadError?.message ?? 'download failed')
        const photo = Buffer.from(await blob.arrayBuffer())
        if (!there || args.force) {
          const bytes = makeFace(photo, dir)
          const { error } = await bucket.upload(face, bytes, { upsert: true, contentType: 'image/jpeg', cacheControl: CACHE_CONTROL })
          if (error) throw new Error(error.message)
          bytesIn += photo.length
          bytesOut += bytes.length
          count.made++
          console.log(`${label}: face made (${Math.round(photo.length / 1024)} kB → ${Math.round(bytes.length / 1024)} kB)`)
        } else {
          count.skipped++
        }
        if (args.recache) {
          const { error } = await bucket.upload(row.avatar_path, photo, { upsert: true, contentType: blob.type || 'image/jpeg', cacheControl: CACHE_CONTROL })
          if (error) throw new Error(error.message)
          count.recached++
        }
      } catch (error) {
        count.failed++
        console.log(`${label}: FAILED ${error instanceof Error ? error.message : 'unknown'}`)
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const saved = bytesIn ? `, ${Math.round(bytesIn / 1024)} kB of photos → ${Math.round(bytesOut / 1024)} kB of faces` : ''
  console.log(`done: ${count.made} ${args.dryRun ? 'to make' : 'made'}, ${count.skipped} already there, ${count.recached} re-cached, ${count.failed} failed${saved}`)
  if (count.failed) process.exitCode = 1
}

import { fileURLToPath } from 'node:url'
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`backfill-avatar-faces: ${error instanceof Error ? error.message : 'failed'}`)
    process.exit(1)
  })
}
