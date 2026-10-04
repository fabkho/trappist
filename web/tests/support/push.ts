import { createECDH, createHmac, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import type {
  BrowserPushManager,
  BrowserSubscription,
  KeyValueStorage,
  PushPlatform,
  SubscriptionJson,
} from '../../app/data/push'

/**
 * A browser for `createPush` in plain Node (#18): permission, a push manager
 * and subscriptions with real P-256 keys and an auth secret, so a push sent to
 * one can be decrypted here (`decryptPush`). `endpointBase` is where its
 * subscriptions point (a capture server in the delivery test).
 */
export class FakeBrowser {
  permissionState: NotificationPermission = 'default'
  /** What the "Allow?" prompt answers. */
  answer: NotificationPermission = 'granted'
  supported = true
  needsInstall = false
  hasWorker = true
  asked = 0
  subscription: FakeSubscription | null = null
  readonly userAgent = 'Vitest (Push-Test)'

  constructor(public endpointBase = 'https://push.example.test/vitest') {}

  readonly manager: BrowserPushManager = {
    getSubscription: async () => this.subscription,
    subscribe: async ({ applicationServerKey }) => {
      if (this.permissionState !== 'granted') throw new Error('NotAllowedError')
      this.subscription = new FakeSubscription(this, `${this.endpointBase}/${randomUUID()}`, applicationServerKey)
      return this.subscription
    },
  }

  platform(): PushPlatform {
    return {
      supported: this.supported,
      needsInstall: this.needsInstall,
      permission: () => this.permissionState,
      requestPermission: async () => {
        this.asked++
        this.permissionState = this.answer
        return this.answer
      },
      pushManager: async () => (this.hasWorker ? this.manager : null),
      userAgent: this.userAgent,
    }
  }
}

export class FakeSubscription implements BrowserSubscription {
  readonly ecdh = createECDH('prime256v1')
  readonly authSecret = randomBytes(16)
  readonly options: { applicationServerKey: ArrayBuffer }
  unsubscribed = false

  constructor(
    private browser: FakeBrowser,
    readonly endpoint: string,
    serverKey: Uint8Array,
  ) {
    this.ecdh.generateKeys()
    this.options = { applicationServerKey: serverKey.slice().buffer }
  }

  toJSON(): SubscriptionJson {
    return {
      endpoint: this.endpoint,
      keys: {
        p256dh: this.ecdh.getPublicKey().toString('base64url'),
        auth: this.authSecret.toString('base64url'),
      },
    }
  }

  async unsubscribe(): Promise<boolean> {
    this.unsubscribed = true
    if (this.browser.subscription === this) this.browser.subscription = null
    return true
  }
}

/** localStorage for one test. */
export function memoryStorage(): KeyValueStorage & { map: Map<string, string> } {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
  }
}

/** A VAPID-shaped public key (an uncompressed P-256 point, base64url), for tests that never send. */
export function throwawayVapidKey(): string {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  return ecdh.getPublicKey().toString('base64url')
}

// ------------------------------------------------------------- decrypting

const hmac = (key: Buffer, data: Buffer) => createHmac('sha256', key).update(data).digest()

/**
 * Decrypts a Web Push body as the device would (RFC 8291 over RFC 8188,
 * `aes128gcm`, one record): salt, record size and the server's public key
 * from the header, the keys from HKDF over the shared ECDH secret and the
 * subscription's auth secret.
 */
export function decryptPush(body: Buffer, sub: FakeSubscription): { plaintext: string; serverKey: Buffer } {
  const salt = body.subarray(0, 16)
  const idlen = body.readUInt8(20)
  const serverKey = body.subarray(21, 21 + idlen)
  const record = body.subarray(21 + idlen)

  const uaPublic = sub.ecdh.getPublicKey()
  const ecdhSecret = sub.ecdh.computeSecret(serverKey)
  const prkKey = hmac(sub.authSecret, ecdhSecret)
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, serverKey, Buffer.from([1])])
  const ikm = hmac(prkKey, keyInfo)
  const prk = hmac(salt, ikm)
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16)
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12)

  const decipher = createDecipheriv('aes-128-gcm', cek, nonce)
  decipher.setAuthTag(record.subarray(record.length - 16))
  const padded = Buffer.concat([decipher.update(record.subarray(0, record.length - 16)), decipher.final()])
  // The last record ends with the delimiter 0x02, then zero padding.
  let end = padded.length - 1
  while (end >= 0 && padded[end] === 0) end--
  if (padded[end] !== 2) throw new Error('No last-record delimiter in the push body')
  return { plaintext: padded.subarray(0, end).toString('utf8'), serverKey: Buffer.from(serverKey) }
}
