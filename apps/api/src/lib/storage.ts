import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3"
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises"
import { dirname, join } from "node:path"

// The Worker has an R2 binding (`STORAGE`); Bun dev and anything without a
// binding falls back to the S3 API or the local filesystem. Without the binding
// a Worker cannot write at all: node:fs is unavailable there, and the API
// deployment does not carry R2_* secrets.
export interface R2Like {
  get(key: string): Promise<{
    body: ReadableStream | null
    size?: number
    httpMetadata?: { contentType?: string }
    text(): Promise<string>
    arrayBuffer(): Promise<ArrayBuffer>
  } | null>
  put(
    key: string,
    value: string | Uint8Array | ArrayBuffer,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>
  delete(key: string): Promise<void>
}

let r2Binding: R2Like | null = null

export function configureStorage(binding: R2Like | undefined | null): void {
  r2Binding = binding ?? null
}

const endpoint = process.env.R2_ENDPOINT
const accessKeyId = process.env.R2_ACCESS_KEY_ID
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
const bucket = process.env.R2_BUCKET

// The chain doubles as a narrowing guard: R2_* are optional strings, but the
// AWS SDK's credentials require both keys, so only construct the client when
// every variable is really set.
const s3 =
  endpoint && accessKeyId && secretAccessKey && bucket
    ? new S3Client({
        region: "auto",
        endpoint,
        credentials: { accessKeyId, secretAccessKey },
      })
    : null

const useR2 = s3 !== null

const localDir = process.env.LOCAL_STORAGE_DIR || join(process.cwd(), ".data", "storage")

export function bodyKey(r2Key: string): string {
  return r2Key.replace(/\.eml$/, "") + "/body.json"
}

async function localRead(key: string): Promise<{ text: string; html: string } | null> {
  try {
    const str = await readFile(join(localDir, key), "utf8")
    const parsed = JSON.parse(str)
    return { text: parsed.text || "", html: parsed.html || "" }
  } catch {
    return null
  }
}

async function localWrite(key: string, text: string, html: string): Promise<void> {
  const file = join(localDir, key)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify({ text: text || "", html: html || "" }))
}

export async function getObject(key: string): Promise<{ text: string; html: string } | null> {
  if (r2Binding) {
    try {
      const obj = await r2Binding.get(key)
      if (!obj) return { text: "", html: "" }
      const parsed = JSON.parse(await obj.text())
      return { text: parsed.text || "", html: parsed.html || "" }
    } catch {
      return { text: "", html: "" }
    }
  }
  if (!useR2) return (await localRead(key)) ?? { text: "", html: "" }
  try {
    const cmd = new GetObjectCommand({ Bucket: bucket, Key: key })
    const res = await s3!.send(cmd)
    const str = await res.Body?.transformToString()
    if (!str) return { text: "", html: "" }
    const parsed = JSON.parse(str)
    return { text: parsed.text || "", html: parsed.html || "" }
  } catch {
    return { text: "", html: "" }
  }
}

export async function putObject(
  key: string,
  text: string,
  html: string,
  contentType = "message/rfc822",
): Promise<void> {
  if (r2Binding) {
    await r2Binding.put(key, JSON.stringify({ text: text || "", html: html || "" }), {
      httpMetadata: { contentType },
    })
    return
  }
  if (!useR2) return localWrite(key, text, html)
  await s3!.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: JSON.stringify({ text: text || "", html: html || "" }),
      ContentType: contentType,
    }),
  )
}

export async function putBody(key: string, text: string, html: string): Promise<void> {
  if (r2Binding) {
    await r2Binding.put(bodyKey(key), JSON.stringify({ text: text || "", html: html || "" }), {
      httpMetadata: { contentType: "application/json" },
    })
    return
  }
  if (!useR2) return localWrite(bodyKey(key), text, html)
  await s3!.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: bodyKey(key),
      Body: JSON.stringify({ text: text || "", html: html || "" }),
      ContentType: "application/json",
    }),
  )
}

export async function putBinary(
  key: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  if (r2Binding) {
    await r2Binding.put(key, bytes, { httpMetadata: { contentType } })
    return
  }
  if (!useR2) {
    const file = join(localDir, key)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, bytes)
    return
  }
  await s3!.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: bytes,
      ContentType: contentType,
    }),
  )
}

export async function getBinary(key: string): Promise<Uint8Array | null> {
  if (r2Binding) {
    try {
      const obj = await r2Binding.get(key)
      return obj ? new Uint8Array(await obj.arrayBuffer()) : null
    } catch {
      return null
    }
  }
  if (!useR2) {
    try {
      return new Uint8Array(await readFile(join(localDir, key)))
    } catch {
      return null
    }
  }
  try {
    const res = await s3!.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
    const bytes = await res.Body?.transformToByteArray()
    return bytes ? new Uint8Array(bytes) : null
  } catch {
    return null
  }
}

export async function deleteObjects(keys: string[]): Promise<void> {
  if (r2Binding) {
    for (const key of keys) {
      try {
        await r2Binding.delete(key)
      } catch {}
    }
    return
  }
  if (!useR2) {
    for (const key of keys) {
      try {
        await unlink(join(localDir, key))
      } catch {}
    }
    return
  }
  for (const key of keys) {
    try {
      await s3!.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    } catch {}
  }
}

export async function getObjectStream(key: string): Promise<{
  body: ReadableStream | null
  contentType: string | undefined
  size: number | undefined
} | null> {
  if (r2Binding) {
    try {
      const obj = await r2Binding.get(key)
      if (!obj) return null
      return {
        body: obj.body,
        contentType: obj.httpMetadata?.contentType,
        size: obj.size,
      }
    } catch {
      return null
    }
  }
  if (!useR2) {
    try {
      const bytes = await readFile(join(localDir, key))
      const toStream = (b: Uint8Array) =>
        new ReadableStream({
          start(controller) {
            controller.enqueue(b)
            controller.close()
          },
        })
      if (key.endsWith("body.json")) {
        const parsed = JSON.parse(bytes.toString("utf8"))
        const encoded = new TextEncoder().encode(
          JSON.stringify({ text: parsed.text || "", html: parsed.html || "" }),
        )
        return {
          body: toStream(encoded),
          contentType: "application/json",
          size: encoded.length,
        }
      }
      return {
        body: toStream(bytes),
        contentType: undefined,
        size: bytes.length,
      }
    } catch {
      return null
    }
  }
  try {
    const cmd = new GetObjectCommand({ Bucket: bucket, Key: key })
    const res = await s3!.send(cmd)
    return {
      body: res.Body as any as ReadableStream | null,
      contentType: res.ContentType,
      size: res.ContentLength,
    }
  } catch {
    return null
  }
}
