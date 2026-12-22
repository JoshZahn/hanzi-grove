import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { DatabaseSync } from "node:sqlite"
import { initial } from "../lib/study.ts"
const db = new DatabaseSync(":memory:")
db.exec(readFileSync("drizzle/0000_sturdy_wendigo.sql", "utf8"))
const objects = new Map()
globalThis.__bindings = {
  DB: {
    prepare(sql) {
      const stmt = db.prepare(sql)
      return {
        bind(...args) {
          return {
            all: async () => ({ results: stmt.all(...args) }),
            first: async () => stmt.get(...args),
            run: () => stmt.run(...args),
          }
        },
      }
    },
    batch: async (stmts) => stmts.map((stmt) => stmt.run()),
  },
  BUCKET: {
    get: async (k) => objects.get(k),
    put: async (k, body, opts) => objects.set(k, { body, ...opts }),
    delete: async (k) => objects.delete(k),
  },
}
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers")
      return { url: "data:text/javascript,export const env=globalThis.__bindings", shortCircuit: true }
    return next(specifier, context)
  },
})
const deck = await import("../app/api/deck/route.ts"),
  sound = await import("../app/api/sound/route.ts")
const request = (method, user, body, headers = {}, query = "") =>
  new Request("https://test.local/path" + query, {
    method,
    headers: { ...(user ? { "oai-authenticated-user-id": user } : {}), "x-grove": "1", ...headers },
    body,
  })
const put = async (data, user = "me") =>
  deck.POST(request("POST", user, JSON.stringify({ owner: "me", data })))
const list = async (user) => (await deck.GET(request("GET", user))).json()
test("schema, signed-in reads, owner isolation, inserts and stale updates", async () => {
  assert.equal((await deck.GET(request("GET", ""))).status, 401)
  assert.equal((await put(initial(), "other")).status, 409)
  assert.equal((await put(initial())).status, 200)
  assert.equal((await list("me")).data.length, 22)
  assert.equal((await list("other")).data.length, 0)
  const first = initial()[2]
  await put([{ ...first, step: 3, at: 2 }])
  await put([first])
  assert.equal((await list("me")).data.find((r) => r.id === first.id).step, 3)
})
test("recordings are stored privately and unlinked clips are deletable", async () => {
  const id = crypto.randomUUID(),
    path = "?owner=me&id=" + id
  const req = (method, user = "me", type = "audio/mpeg") =>
    request(
      method,
      user,
      method === "PUT" ? "abcdef" : null,
      { "content-type": type, "content-length": "6" },
      path,
    )
  assert.equal((await sound.PUT(req("PUT", "me", "text/plain"))).status, 415)
  assert.equal((await sound.PUT(req("PUT"))).status, 200)
  assert.equal((await sound.GET(req("GET", "other"))).status, 403)
  const audio = await sound.GET(req("GET"))
  assert.equal(audio.headers.get("content-type"), "audio/mpeg")
  assert.equal(await audio.text(), "abcdef")
  const first = initial()[2]
  await put([{ ...first, sound: id, at: 3 }])
  await sound.DELETE(req("DELETE"))
  assert.equal(objects.size, 1)
  await put([{ ...first, at: 4 }])
  await sound.DELETE(req("DELETE"))
  assert.equal(objects.size, 0)
  assert.equal((await sound.GET(req("GET"))).status, 404)
})

test("each textbook clip streams privately in the expected order, with no missing or repeated audio", async () => {
  const lessons = initial().filter((r) => r.kind === "word")
  assert.equal(lessons.length, 20)
  const seen = new Set()
  for (const [i, w] of lessons.entries()) {
    const query = "?owner=me&id=" + w.sound
    assert.equal((await sound.GET(request("GET", "someone", null, {}, query))).status, 403)
    const resp = await sound.GET(request("GET", "me", null, {}, query))
    assert.equal(resp.status, 200)
    assert.equal(resp.headers.get("content-type"), "audio/mpeg")
    const blob = Buffer.from(await resp.arrayBuffer())
    assert.equal(blob.subarray(0, 3).toString(), "ID3")
    assert.ok(blob.length > 6000)
    assert.ok(w.filename.endsWith(w.zh + ".mp3"))
    assert.ok(w.sound.endsWith(String(i + 1).padStart(2, "0")))
    seen.add(blob.toString("base64"))
  }
  assert.equal(seen.size, 20)
})
