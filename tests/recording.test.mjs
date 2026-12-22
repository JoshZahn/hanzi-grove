import { test } from "node:test"
import assert from "node:assert/strict"
import { createElement as h, act } from "react"
import renderer from "react-test-renderer"
import { initial, mapDeck, spokenOK, remove } from "../lib/study.ts"
import { chapterKey, addLessonOnce } from "../lib/kaixue.ts"
import { parseTable } from "../lib/importer.ts"
import { planClips, makeClip, detectSpeech } from "../lib/recording.ts"
import { Editor } from "../app/editor.tsx"
import { readFileSync } from "node:fs"
const deck = initial(),
  chapter = deck[1],
  words = deck.slice(2)
const zh = [
  "开学",
  "新生",
  "辆",
  "研究生",
  "出生",
  "弓",
  "长",
  "校外",
  "校内",
  "安全",
  "比较",
  "省钱",
  "自由",
  "不见得",
  "好处",
  "适应",
  "生活",
  "搬家",
  "帮忙",
  "拉",
]
test("the only new words are 1–20 in order, in simplified characters, with the marked reading for item 20", () => {
  assert.equal(chapter.title, "开学")
  assert.deepEqual(
    words.map((w) => w.zh),
    zh,
  )
  assert.equal(words[19].py, "là")
  assert.ok(spokenOK("拉", "辣", "là"))
  assert.ok(!spokenOK("拉", "啦", "là"))
  assert.equal(words.filter((w) => w.step === 0 && !w.review).length, 20)
  const old = mapDeck([
    { ...deck[0], active: "greetings", at: 500, retention: 92 },
    { kind: "chapter", title: "Greetings", order: 1, id: "greetings", at: 1 },
    { ...words[0], chapter: "greetings", id: "legacy", step: 4 },
  ])
  const updated = { ...old, ...mapDeck(addLessonOnce(old)) }
  assert.equal(updated.options.retention, 92)
  assert.equal(updated.options.active, chapterKey)
  assert.equal(updated.legacy.step, 4)
  assert.equal(addLessonOnce(updated).length, 0)
  assert.deepEqual(addLessonOnce({ ...updated, [chapterKey]: remove(chapterKey) }), [])
})
test("preloaded font subsets cover every chapter character offline", () => {
  const css = readFileSync("public/kai/kaiyuan-kai-sc.css", "utf8")
  const cache = readFileSync("public/sw.js", "utf8")
  const missing = new Set(zh.join(""))
  for (const [, file, range] of css.matchAll(/url\('([^']+)'\)[^;]+;\s*unicode-range:([^;]+)/g)) {
    if (!cache.includes(file)) continue
    assert.equal(
      readFileSync("public/kai/" + file)
        .subarray(0, 4)
        .toString(),
      "wOF2",
    )
    for (const [, start, end] of range.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi))
      for (const char of missing)
        if (
          char.charCodeAt(0) >= parseInt(start, 16) &&
          char.charCodeAt(0) <= parseInt(end || start, 16)
        )
          missing.delete(char)
  }
  assert.equal(missing.size, 0)
})
test("simplified columns take priority over other columns and one track supersedes filenames", () => {
  const rows = parseTable(
    "Traditional,Chinese,Simplified,Pinyin,English,Audio\nvariant,variant,开学,kāi xué,begin the semester,old.mp3",
    [],
    [],
    true,
  )
  assert.equal(rows[0].zh, "开学")
  assert.equal(rows[0].problem, "")
})
const rate = 24000
const samples = new Float32Array((700 * rate) / 100)
for (const [a, b] of [
  [0.2, 1.8],
  [2.45, 2.95],
  [3.7, 4.26],
  [4.62, 4.64],
  [5.1, 5.9],
]) {
  for (let i = Math.floor(a * rate); i < b * rate; i++) samples[i] = 0.25 * Math.sin(i * 0.1)
}
const track = { rate, samples, parts: detectSpeech(samples, rate), gap: 0.35, edits: {} }
test("detects a spoken intro, ignores isolated clicks, supports manual correction, rejects overlaps", async () => {
  assert.equal(track.parts.length, 4)
  const match = planClips(track, 3)
  assert.equal(match.first, 1)
  assert.deepEqual(match.errors, ["", "", ""])
  const first = makeClip(track, match.ranges[0], "first")
  assert.equal(first.type, "audio/wav")
  const buffer = Buffer.from(await first.arrayBuffer())
  assert.equal(buffer.subarray(0, 4).toString(), "RIFF")
  assert.equal(buffer.readUInt32LE(24), rate)
  assert.equal(buffer.readUInt32LE(40), buffer.length - 44)
  const adjusted = planClips({ ...track, edits: { 0: { start: "2.25", end: "4.66" } } }, 3)
  assert.match(adjusted.errors[1], /overlap/)
  assert.ok(planClips(track, 5).errors[4])
})
test("bulk upload matches by source row, skips duplicates and protects current study progress", async (t) => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.document = { body: { style: {} } }
  globalThis.OfflineAudioContext = class {
    async decodeAudioData() {
      return { getChannelData: () => samples, numberOfChannels: 1, sampleRate: rate, duration: 7 }
    }
  }
  let submitted, tree
  const old = { ...words[0], step: 4, starred: true }
  const open = async () =>
    act(async () => {
      tree = renderer.create(
        h(Editor, {
          words: [old],
          chapters: [chapter],
          chapter,
          close() {},
          notify() {},
          saved: async (...args) => {
            submitted = args
          },
        }),
        {
          createNodeMock: (e) =>
            e.type === "dialog"
              ? { showModal() {}, close() {} }
              : e.type === "audio"
                ? { src: "", pause() {} }
                : null,
        },
      )
    })
  await open()
  t.after(async () => {
    await act(() => tree.unmount())
  })
  const text = (n) => (typeof n === "string" ? n : n.children.map(text).join(""))
  const click = async (name) =>
    act(async () =>
      tree.root
        .findAllByType("button")
        .find((b) => text(b) === name)
        .props.onClick(),
    )
  const set = async (n, target) => act(async () => n.props.onChange({ target }))
  const submit = async () =>
    act(async () => tree.root.findByType("form").props.onSubmit({ preventDefault() {} }))
  const input = (kind) => tree.root.findAllByType("input").filter((n) => n.props.type === kind)
  await click("Bulk import")
  await click("Chapter recording")
  await set(tree.root.findByType("textarea"), {
    value: "Chinese,English\n开学,to begin a new semester\n新生,new student\n辆,vehicle classifier",
  })
  await set(input("file").at(-1), { files: [new File(["data"], "chapter.mp3")] })
  await submit()
  assert.equal(submitted[1].length, 2)
  assert.deepEqual(
    submitted[1].map((w) => w.zh),
    ["新生", "辆"],
  )
  assert.equal(submitted[2].length, 2)
  assert.equal(submitted[2][0].blob.size, makeClip(track, track.parts[2], "correct").size)
  assert.equal(submitted[2][0].blob.type, "audio/wav")
  await act(() => tree.unmount())
  submitted = null
  await open()
  await click("Bulk import")
  await click("Chapter recording")
  await set(input("checkbox")[0], { checked: true })
  await set(input("file").at(-1), { files: [new File(["data"], "chapter.mp3")] })
  assert.equal(
    tree.root.findAllByType("button").find((b) => b.props.type === "submit").props.disabled,
    true,
  )
  await set(input("checkbox").at(-1), { checked: true })
  assert.equal(
    tree.root.findAllByType("button").find((b) => b.props.type === "submit").props.disabled,
    false,
  )
  await submit()
  assert.equal(submitted[1][0].id, old.id)
  assert.equal(submitted[1][0].step, 4)
  assert.ok(submitted[1][0].starred)
})
