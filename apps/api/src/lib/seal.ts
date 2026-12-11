// AES-GCM for JMAP app passwords. The same master key shopG41 uses for
// integration configs; sealed values are stored in Postgres and the KV account
// registry, never returned to the browser.

const ALGO = "AES-GCM"
const KEY_BYTES = 32
const IV_BYTES = 12

let keyPromise: Promise<any> | null = null

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ""
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(bin)
}

function masterKey(): Promise<any> {
  if (keyPromise) return keyPromise
  const b64 = process.env.INTEGRATIONS_MASTER_KEY
  if (!b64) {
    throw new Error(
      "INTEGRATIONS_MASTER_KEY is not set. Generate one with: openssl rand -base64 32",
    )
  }
  const raw = base64ToBytes(b64)
  if (raw.byteLength !== KEY_BYTES) {
    throw new Error(
      `INTEGRATIONS_MASTER_KEY must decode to ${KEY_BYTES} bytes (got ${raw.byteLength})`,
    )
  }
  keyPromise = crypto.subtle.importKey("raw", raw, ALGO, false, ["encrypt", "decrypt"])
  return keyPromise
}

export async function seal(plaintext: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const cipher = await crypto.subtle.encrypt(
    { name: ALGO, iv },
    await masterKey(),
    new TextEncoder().encode(plaintext),
  )
  return `v1.${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(cipher))}`
}

export async function unseal(sealed: string): Promise<string> {
  const [version, ivB64, cipherB64] = sealed.split(".")
  if (version !== "v1" || !ivB64 || !cipherB64) throw new Error("Unknown sealed value")
  const plain = await crypto.subtle.decrypt(
    { name: ALGO, iv: base64ToBytes(ivB64) },
    await masterKey(),
    base64ToBytes(cipherB64),
  )
  return new TextDecoder().decode(plain)
}
