import { test } from "node:test"
import assert from "node:assert/strict"
import {
  initial,
  learning,
  lessonGrade,
  gradeReview,
  pool,
  dueNow,
  pickBatch,
  plan,
  typedOK,
  spokenOK,
  autoPy,
  localDay,
} from "../lib/study.ts"
import { parseTable, asAudio } from "../lib/importer.ts"
import { readFileSync as read } from "node:fs"
const words = initial().slice(2)
const when = new Date(2026, 1, 2, 18, 12)
function pass(w) {
  for (let i = 0; i < 6; i++) w = lessonGrade(w, true, when)
  return w
}
test("wrong lesson answers do not advance, later additions start at 1, and graduation requires all six passes", () => {
  let list = words.slice(0, 3),
    now = +when
  for (let step = 0; step < 6; step++) {
    const w = learning(list).first
    assert.equal(w.step, step)
    list = list.map((x) => (x === w ? lessonGrade(w, false, new Date(now++)) : x))
    assert.notEqual(learning(list).first.id, w.id)
    assert.equal(learning(list).first.step, step)
    assert.equal(pool(list).length, 0)
    for (let i = 0; i < 3; i++) {
      const curr = learning(list).first
      assert.equal(curr.step, step)
      list = list.map((x) => (x === curr ? lessonGrade(x, true, new Date(now++)) : x))
    }
  }
  assert.equal(learning(list).first, undefined)
  assert.equal(pool(list).length, 6)
  assert.equal(learning([...list, words[5]]).first.id, words[5].id)
})
test("batches combine chapters and prefer different words, with at most 10 due cards", () => {
  const all = pool(words.map((w, i) => pass({ ...w, chapter: i < 4 ? "one" : "two" })))
  const picked = pickBatch(dueNow(all, when))
  assert.equal(picked.length, 10)
  assert.equal(new Set(picked.map((x) => x.word.id)).size, 10)
  assert.equal(new Set(picked.map((x) => x.word.chapter)).size, 2)
  assert.equal(pickBatch(all.slice(0, 8)).length, 8)
})
test("read and write have independent due dates. A lapse remains due, then returns the next day", () => {
  const w = pass(words[0])
  const [read, write] = pool([w])
  const won = gradeReview(read, 3, 90, when)
  assert.deepEqual(won.review.write, write.review)
  assert.equal(won.review.read.card.scheduled_days, 3)
  assert.equal(dueNow(pool([won]), when).length, 1)
  const missed = gradeReview(pool([won])[1], 1, 90, when)
  assert.equal(missed.review.write.retry, true)
  assert.equal(dueNow(pool([missed]), when).length, 1)
  const gotIt = gradeReview(pool([missed])[1], 4, 90, when)
  assert.equal(gotIt.review.write.retry, false)
  assert.equal(dueNow(pool([gotIt]), when).length, 0)
  const tomorrow = new Date(when)
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(1)
  assert.equal(dueNow(pool([gotIt]), tomorrow).length, 1)
  assert.equal(localDay(new Date(gotIt.review.write.due)), localDay(tomorrow))
})
test("FSRS computes expanding intervals on persisted cards, with separate grades and adjustable retention", () => {
  let card = pool([pass(words[1])])[0].review
  const gaps = []
  for (let i = 0; i < 4; i++) {
    const t = new Date(card.due)
    const hard = plan(card, 2, 90, t),
      good = plan(card, 3, 90, t),
      easy = plan(card, 4, 90, t)
    assert.ok(hard.due < good.due && good.due < easy.due)
    assert.ok(plan(card, 3, 95, t).due <= good.due)
    gaps.push(good.card.scheduled_days)
    card = JSON.parse(JSON.stringify(good))
  }
  assert.deepEqual(gaps, [3, 14, 57, 196])
  const longTermFail = plan(card, 1, 90, new Date(card.due))
  assert.equal(longTermFail.retry, true)
  assert.equal(plan(longTermFail, 3, 90, new Date(longTermFail.due)).card.scheduled_days, 1)
})
test("typing distinguishes characters while speech permits tone-matched homophones", () => {
  assert.ok(typedOK("你好！", "你 好。"))
  assert.ok(!typedOK("你好", "你"))
  assert.ok(!typedOK("在", "再"))
  assert.ok(spokenOK("你好", "你 好。"))
  assert.ok(spokenOK("在", "再"))
  assert.ok(!spokenOK("买", "卖"))
  assert.ok(!spokenOK("妈", "马"))
  assert.equal(autoPy("你好"), "nǐ hǎo")
})
test("CSV includes Chinese, quotes, optional pinyin, exact file matches and duplicates", () => {
  const test = new File([Uint8Array.from([1, 2, 3])], "Coffee.mp3")
  const rows = parseTable(
    '\ufeffEnglish,Characters,Audio,Pinyin\r\n"Coffee, please",咖啡,Coffee.mp3,\r\nTea,茶,,chá\r\nTea,茶,,\r\nto begin a new semester,开学,,\r\nFood,饭,missing.wav,\r\n',
    [test],
    words,
  )
  assert.equal(rows.length, 5)
  assert.equal(rows[0].file, test)
  assert.equal(rows[0].en, "Coffee, please")
  assert.equal(rows[1].py, "chá")
  assert.ok(rows[2].duplicate && rows[3].duplicate)
  assert.match(rows[4].problem, /missing.wav/)
  assert.equal(asAudio(test).type, "audio/mpeg")
  assert.throws(() => asAudio(new File(["x"], "fish.exe")))
})
test("spreadsheet paste, automatic filename matching and template", () => {
  const f = new File(["test"], "茶.m4a")
  const rows = parseTable("茶\tTea\n你好\tHello", [f], [])
  assert.equal(rows[0].file, f)
  assert.equal(rows[1].py, "nǐ hǎo")
  const list = parseTable(read("public/hanzi-template.csv", "utf8"), [], [])
  assert.equal(list.length, 2)
  assert.equal(list[1].problem, "")
})
test("manifest and service worker reference existing files, including install icons", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest"))
  assert.equal(manifest.display, "standalone")
  for (const i of manifest.icons) {
    const png = read("public" + i.src)
    assert.equal(png.readUInt32BE(16) + "x" + png.readUInt32BE(20), i.sizes)
  }
  const files = read("public/sw.js", "utf8").split("const files =")[1].split("...Array")[0]
  for (const [, url] of files.matchAll(/"(\/[^"]+)"/g)) assert.ok(read("public" + url).length > 0)
  for (let i = 0; i < 10; i++) assert.ok(read("public/audio/" + i + ".mp3").length > 1000)
})
