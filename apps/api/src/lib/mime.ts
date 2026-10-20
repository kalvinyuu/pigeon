export interface MimeAttachment {
  filename: string
  contentType: string
  bytes: Uint8Array
  cid?: string | null
}

function sanitize(s: string): string {
  return (s || "").replace(/[\r\n]+/g, " ").trim()
}

function b64(bytes: Uint8Array): string {
  let bin = ""
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(bin)
}

export function buildMimeMessage(opts: {
  from: string
  to: string[]
  cc?: string[]
  bcc?: string[]
  replyTo?: string
  messageId?: string
  subject: string
  text?: string
  html?: string
  attachments?: MimeAttachment[]
  headers?: Record<string, string>
}): string {
  const lines: string[] = []
  lines.push(`From: ${sanitize(opts.from)}`)
  lines.push(`To: ${opts.to.map(sanitize).join(", ")}`)
  if (opts.cc?.length) lines.push(`Cc: ${opts.cc.map(sanitize).join(", ")}`)
  if (opts.bcc?.length) lines.push(`Bcc: ${opts.bcc.map(sanitize).join(", ")}`)
  if (opts.replyTo) lines.push(`Reply-To: ${sanitize(opts.replyTo)}`)
  if (opts.messageId) lines.push(`Message-ID: ${sanitize(opts.messageId)}`)
  lines.push(`Subject: ${sanitize(opts.subject)}`)
  for (const [key, value] of Object.entries(opts.headers ?? {})) {
    lines.push(`${sanitize(key)}: ${sanitize(value)}`)
  }
  lines.push("MIME-Version: 1.0")

  const atts = opts.attachments || []
  const boundary = `----=_Pigeon_${crypto.randomUUID().replace(/-/g, "")}`
  const altBoundary = `----=_Pigeon_alt_${crypto.randomUUID().replace(/-/g, "")}`

  const body: string[] = []
  body.push(
    `--${altBoundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 7bit",
    "",
    opts.text || "",
  )
  if (opts.html) {
    body.push(
      `--${altBoundary}`,
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: 7bit",
      "",
      opts.html,
    )
  }
  body.push(`--${altBoundary}--`, "")

  if (atts.length) {
    lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`, "")
    lines.push(
      `--${boundary}`,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      "",
    )
    for (const l of body) lines.push(l)
    for (const a of atts) {
      lines.push(`--${boundary}`)
      lines.push(
        `Content-Type: ${a.contentType || "application/octet-stream"}; name="${a.filename}"`,
      )
      lines.push(
        `Content-Disposition: ${a.cid ? "inline" : "attachment"}; filename="${a.filename}"`,
      )
      if (a.cid) lines.push(`Content-ID: <${a.cid}>`)
      lines.push("Content-Transfer-Encoding: base64", "", b64(a.bytes))
    }
    lines.push(`--${boundary}--`)
  } else {
    lines.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`, "")
    for (const l of body) lines.push(l)
  }

  return lines.join("\r\n") + "\r\n"
}
