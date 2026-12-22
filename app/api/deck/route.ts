import { env } from "cloudflare:workers"
import { identity, writeAllowed, json } from "../identity"

export const dynamic = "force-dynamic"
export async function GET(req: Request) {
  const user = identity(req)
  if (!user) return json({ error: "Sign in to study" }, 401)
  const url = new URL(req.url)
  const after = url.searchParams.get("after") || ""
  const { results } = await env
    .DB!.prepare("SELECT id, body FROM records WHERE owner=? AND id>? ORDER BY id LIMIT 500")
    .bind(user, after)
    .all<{ id: string; body: string }>()
  return json({
    user,
    data: results.map((r) => JSON.parse(r.body)),
    more: results.length === 500 ? results.at(-1)!.id : "",
  })
}
export async function POST(req: Request) {
  const user = identity(req)
  if (!user || !writeAllowed(req)) return json({ error: "Sign in to sync" }, 401)
  const { data, owner } = (await req.json()) as any
  if (user !== owner) return json({ error: "Account changed" }, 409)
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.length > 80 ||
    !data.every(
      (r) =>
        r &&
        typeof r.id === "string" &&
        /^[\w-]{1,120}$/.test(r.id) &&
        Number.isSafeInteger(r.at) &&
        r.at > 0 &&
        ["word", "chapter", "day", "settings", "removed"].includes(r.kind) &&
        JSON.stringify(r).length < 40000,
    )
  )
    return json({ error: "Invalid changes" }, 400)
  const stmt = env.DB!.prepare(
    "INSERT INTO records (owner,id,changed,body) VALUES (?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET changed=excluded.changed,body=excluded.body WHERE excluded.changed>records.changed",
  )
  await env.DB!.batch(data.map((r) => stmt.bind(user, r.id, r.at, JSON.stringify(r))))
  return json({ ok: true })
}
