import { kaixue } from "./kaixue"
import { audioIndex } from "../../../lib/kaixue"
import { env } from "cloudflare:workers"
import { identity, writeAllowed, json } from "../identity"

export const dynamic = "force-dynamic"
const supported = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/webm",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/flac",
  "audio/opus",
  "audio/x-flac",
  "audio/m4a",
])
function key(req: Request) {
  const u = identity(req)
  const params = new URL(req.url).searchParams
  const id = params.get("id") || ""
  return u && params.get("owner") === u && /^[a-z0-9-]{24,45}$/i.test(id)
    ? "recordings/" + encodeURIComponent(u) + "/" + id
    : null
}
export async function GET(req: Request) {
  const k = key(req)
  if (!k) return json({ error: "Access denied" }, 403)
  const embedded = audioIndex(new URL(req.url).searchParams.get("id")!)
  if (embedded >= 0) {
    const bytes = Uint8Array.from(atob(kaixue[embedded]), (c) => c.charCodeAt(0))
    return new Response(bytes, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  }
  const obj = await env.BUCKET!.get(k)
  if (!obj) return json({ error: "No recording" }, 404)
  return new Response(obj.body as any, {
    headers: {
      "Content-Type": obj.httpMetadata?.contentType || "audio/mpeg",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  })
}
export async function PUT(req: Request) {
  const k = key(req)
  if (!k || audioIndex(new URL(req.url).searchParams.get("id")!) >= 0 || !writeAllowed(req))
    return json({ error: "Access denied" }, 403)
  const type = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase()
  if (!supported.has(type)) return json({ error: "Unsupported file" }, 415)
  const length = Number(req.headers.get("Content-Length"))
  if (!length || length > 12 * 1024 * 1024) return json({ error: "Size limit" }, 413)
  const data = await req.arrayBuffer()
  if (data.byteLength !== length) return json({ error: "Incomplete file" }, 400)
  await env.BUCKET!.put(k, data, { httpMetadata: { contentType: type } })
  return json({ ok: true })
}
export async function DELETE(req: Request) {
  const k = key(req)
  if (!k || audioIndex(new URL(req.url).searchParams.get("id")!) >= 0 || !writeAllowed(req))
    return json({ error: "Access denied" }, 403)
  const owner = identity(req)!
  const id = new URL(req.url).searchParams.get("id")
  const used = await env
    .DB!.prepare("SELECT id FROM records WHERE owner=? AND json_extract(body,'$.sound')=? LIMIT 1")
    .bind(owner, id)
    .first()
  if (!used) await env.BUCKET!.delete(k)
  return json({ ok: true })
}
