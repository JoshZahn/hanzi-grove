import { addLessonOnce, lessonDefaults } from "./kaixue"
import { createEmptyCard, fsrs, type Grade, type Card } from "ts-fsrs"
import { pinyin } from "pinyin-pro"
export type Side = "read" | "write"
export type Review = { card: Card; due: number; retry: boolean }
export type Chapter = { kind: "chapter"; id: string; at: number; title: string; order: number }
export type Word = {
  kind: "word"
  id: string
  at: number
  chapter: string
  zh: string
  en: string
  py: string
  order: number
  sample?: number
  sound?: string
  filename?: string
  starred?: boolean
  step: number
  lastTry: number
  review?: Record<Side, Review>
}
export type Activity = {
  kind: "day"
  id: string
  at: number
  date: string
  attempts: number
  hits: number
  reviews: number
}
export type Settings = {
  kind: "settings"
  id: "options"
  at: number
  retention: number
  active: string
  batch?: { keys: string[]; size: number }
}
export type Entry = Chapter | Word | Settings | Activity | { kind: "removed"; id: string; at: number }
export type Deck = Record<string, Entry>
export type Due = { key: string; word: Word; side: Side; review: Review }
export const options = lessonDefaults
export function initial(): Entry[] {
  return addLessonOnce({})
}
export function mapDeck(list: Entry[]) {
  return Object.fromEntries(list.map((r) => [r.id, r])) as Deck
}
export function byOrder(a: { order: number }, b: { order: number }) {
  return a.order - b.order
}
export function localDay(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-")
}
export function dayEnd(now = new Date()) {
  const d = new Date(now)
  d.setHours(23, 59, 59, 999)
  return +d
}
export function charKey(str: string) {
  return str
    .normalize("NFKC")
    .replace(/[\p{P}\s\u200b]/gu, "")
    .toLowerCase()
}
export function typedOK(zh: string, typed: string) {
  const key = charKey(typed)
  return !!key && key === charKey(zh)
}
export function spokenOK(zh: string, heard: string, reading?: string) {
  const a = charKey(zh),
    b = charKey(heard)
  if (!a || !b) return false
  if (a === b) return true
  if (reading && /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/iu.test(reading))
    return charKey(reading.normalize("NFC")) === charKey(pinyin(b))
  return a.length === b.length && pinyin(a, { toneType: "num" }) === pinyin(b, { toneType: "num" })
}
export function autoPy(zh: string) {
  return pinyin(zh.trim(), { toneType: "symbol" })
}
export function learning(words: Word[]) {
  const queue = words
    .filter((w) => w.step < 6)
    .sort((a, b) => a.step - b.step || a.lastTry - b.lastTry || byOrder(a, b))
  const first = queue[0] as Word | undefined
  const passed = first ? words.filter((w) => w.step > first.step).length : words.length
  return { first, passed, queue }
}
export function lessonGrade(word: Word, pass: boolean, now = new Date()): Word {
  if (word.step >= 6) return word
  const result = { ...word, step: word.step + Number(pass), lastTry: +now }
  if (result.step === 6) {
    const fresh = (): Review => ({ card: createEmptyCard(now), due: +now, retry: false })
    result.review = { read: fresh(), write: fresh() }
  }
  return result
}
export function pool(words: Word[]): Due[] {
  return words
    .filter((w) => w.step === 6 && w.review)
    .flatMap((word) =>
      (["read", "write"] as Side[]).map((side) => ({
        key: word.id + "_" + side,
        word,
        side,
        review: word.review![side],
      })),
    )
}
export function dueNow(all: Due[], now = new Date()) {
  return all
    .filter((d) => d.review.due <= dayEnd(now))
    .sort((a, b) => Number(b.review.retry) - Number(a.review.retry) || a.review.due - b.review.due)
}
// Avoid showing a word and its reverse back-to-back when alternatives are due.
export function pickBatch(due: Due[]) {
  const seen = new Set<string>(),
    batch: Due[] = [],
    later: Due[] = []
  for (const d of due) {
    if (seen.has(d.word.id)) later.push(d)
    else {
      batch.push(d)
      seen.add(d.word.id)
    }
    if (batch.length === 10) break
  }
  return [...batch, ...later].slice(0, 10)
}
export function plan(review: Review, grade: Grade, retention = 90, now = new Date()): Review {
  const scheduler = fsrs({
    request_retention: retention / 100,
    enable_fuzz: false,
    enable_short_term: false,
  })
  const card = scheduler.next(review.card, now, grade).card
  const days = grade === 1 ? 0 : review.retry ? 1 : Math.max(1, card.scheduled_days)
  const due = new Date(now)
  due.setDate(due.getDate() + days)
  return { card: { ...card, scheduled_days: days, due }, due: +due, retry: grade === 1 }
}
export function gradeReview(d: Due, grade: Grade, retention: number, now = new Date()): Word {
  return { ...d.word, review: { ...d.word.review!, [d.side]: plan(d.review, grade, retention, now) } }
}
export function interval(days: number) {
  if (!days) return "This batch"
  return days === 1
    ? "Tomorrow"
    : days < 60
      ? days + " days"
      : days < 365
        ? (days / 30.44).toFixed(1).replace(/\.0$/, "") + " mo"
        : (days / 365.25).toFixed(1).replace(/\.0$/, "") + " yr"
}
export function remove(id: string): Entry {
  return { kind: "removed", id, at: 0 }
}
export const uid = () => crypto.randomUUID()
