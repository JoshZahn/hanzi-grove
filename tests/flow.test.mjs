import { test } from "node:test"
import assert from "node:assert/strict"
import { createElement as h, act } from "react"
import renderer from "react-test-renderer"
import "fake-indexeddb/auto"
import { grove } from "../lib/store.ts"
import { initial, options, mapDeck, pool, dueNow } from "../lib/study.ts"
import Home from "../app/page.tsx"

const browser = new EventTarget()
globalThis.window = browser
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.document = Object.assign(new EventTarget(), { querySelector: () => null, hidden: false })
const kv = new Map()
globalThis.localStorage = { getItem: (k) => kv.get(k) ?? null, setItem: (k, v) => kv.set(k, v) }
Object.defineProperty(globalThis.navigator, "onLine", {
  value: true,
  writable: true,
  configurable: true,
})
const server = mapDeck(initial().slice(0, 3)),
  audio = new Map()
const wait = (ms = 10) => new Promise((r) => setTimeout(r, ms))
globalThis.fetch = async (path, params = {}) => {
  const url = new URL(path, "https://unit.test")
  if (!navigator.onLine) throw Error("Simulated offline")
  if (url.pathname === "/api/sound") {
    const key = url.searchParams.get("id")
    if (params.method === "PUT") audio.set(key, params.body)
    if (params.method === "DELETE") audio.delete(key)
    return new Response(audio.get(key))
  }
  if (params.method === "POST") {
    const rows = JSON.parse(params.body).data
    for (const r of rows) server[r.id] = r
    return Response.json({ ok: true })
  }
  return Response.json({ data: Object.values(server), user: "private-test", more: "" })
}
browser.scrollTo = () => {}
let nextHeard
browser.SpeechRecognition = class {
  start() {
    assert.equal(this.lang, "zh-CN")
    nextHeard
      ? this.onresult({ results: [[{ transcript: nextHeard }]] })
      : this.onerror({ error: "not-allowed" })
  }
  abort() {}
}
const text = (node) => (typeof node === "string" ? node : (node.children || []).map(text).join(""))
let tree
const btn = (name) => {
  const buttons = tree.root.findAllByType("button")
  const result = buttons.find((b) => text(b).includes(name) || b.props["aria-label"] === name)
  assert.ok(result, "No button " + name + " among " + buttons.map(text).join(","))
  return result
}
async function tap(name) {
  await act(async () => {
    btn(name).props.onClick()
    await wait(3)
  })
}
async function enter(str) {
  await act(async () => {
    tree.root.findByType("input").props.onChange({ target: { value: str } })
  })
  await act(async () => {
    tree.root.findByType("form").props.onSubmit({ preventDefault() {} })
  })
}
async function refresh() {
  await act(async () => {
    grove.refresh()
    await wait(30)
  })
}
test("card UI enforces six correct rounds, speech, typing, retries and a two-direction review session", async (t) => {
  const interval = globalThis.setInterval
  globalThis.setInterval = (fn, ms) => interval(fn, ms).unref()
  await grove.boot()
  t.after(async () => {
    if (tree) await act(() => tree.unmount())
    globalThis.setInterval = interval
  })
  await act(async () => {
    tree = renderer.create(h(Home))
  })
  const state = () => grove.snapshot().data["lesson-01-kaixue-01"]
  await tap("Show pinyin")
  assert.match(text(tree.root), /kāi xué/)
  await tap("Show answer")
  await tap("Wrong")
  assert.equal(state().step, 0)
  await tap("Show answer")
  await tap("Correct")
  assert.equal(state().step, 1)
  assert.ok(!text(tree.root).includes("Show answer"))
  nextHeard = "再见"
  await tap("Speak now")
  await tap("Repeat step")
  assert.equal(state().step, 1)
  nextHeard = "开学"
  await tap("Speak now")
  await tap("Show answer")
  await tap("Correct")
  nextHeard = ""
  await tap("Speak now")
  assert.match(text(tree.root), /Microphone access/)
  await tap("Self-check")
  await tap("Show answer")
  await tap("Correct")
  assert.equal(state().step, 3)
  await enter("你号")
  await tap("Repeat step")
  assert.equal(state().step, 3)
  nextHeard = "开学"
  for (let i = 3; i < 6; i++) {
    assert.ok(!state().review)
    await enter("开学")
    await tap("Speak now")
    await tap("Continue")
    assert.equal(state().step, i + 1)
  }
  assert.match(text(tree.root), /Lesson complete/)
  assert.equal(pool([state()]).length, 2)
  await tap("Review ·")
  await tap("Speak now")
  await tap("Show answer")
  await tap("Again")
  assert.equal(state().review.read.retry, true)
  await enter("开学")
  await tap("Speak now")
  await tap("Good")
  assert.equal(state().review.write.card.scheduled_days, 3)
  await tap("Speak now")
  await tap("Show answer")
  await tap("Good")
  assert.equal(state().review.read.card.scheduled_days, 1)
  assert.equal(dueNow(pool([state()])).length, 0)
  assert.match(text(tree.root), /Batch complete/)
  await refresh()
  assert.equal(server["lesson-01-kaixue-01"].step, 6)
})
test("persistent local audio edits sync later, download and merge from another device, deletes clear uploads", async () => {
  navigator.onLine = false
  const recording = { id: crypto.randomUUID(), blob: new Blob(["audio clip"], { type: "audio/mpeg" }) }
  const change = { ...grove.snapshot().data["lesson-01-kaixue-01"], sound: recording.id }
  await grove.change([change], [recording])
  assert.equal(grove.snapshot().status, "Offline")
  assert.equal(await (await grove.audio(recording.id)).text(), "audio clip")
  assert.equal(server["lesson-01-kaixue-01"].sound, "grove-lesson-one-audio-01")
  navigator.onLine = true
  await refresh()
  assert.equal(grove.snapshot().status, "Synced")
  assert.equal(server["lesson-01-kaixue-01"].sound, recording.id)
  assert.equal(await audio.get(recording.id).text(), "audio clip")
  server["lesson-01-kaixue-01"] = {
    ...server["lesson-01-kaixue-01"],
    at: server["lesson-01-kaixue-01"].at + 15,
    starred: true,
  }
  await refresh()
  assert.equal(grove.snapshot().data["lesson-01-kaixue-01"].starred, true)
  await grove.change([{ kind: "removed", id: "lesson-01-kaixue-01", at: 0 }])
  await refresh()
  assert.equal(server["lesson-01-kaixue-01"].kind, "removed")
  assert.equal(audio.size, 0)
})
