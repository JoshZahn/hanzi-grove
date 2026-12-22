import type { Deck, Entry, Settings, Word } from "./study"

// Page 8 and the first item on page 9, in audio order. Keep the readings
// supplied for these meanings, especially the colloquial là in item 20.
export const lessonWords = [
  ["开学", "to begin a new semester", "kāi xué"],
  ["新生", "new student", "xīnshēng"],
  ["辆", "measure word for vehicles", "liàng"],
  ["研究生", "graduate student", "yánjiūshēng"],
  ["出生", "to be born", "chūshēng"],
  ["弓", "bow", "gōng"],
  ["长", "long", "cháng"],
  ["校外", "off campus", "xiào wài"],
  ["校内", "on campus", "xiào nèi"],
  ["安全", "safe", "ānquán"],
  ["比较", "relatively, comparatively, rather, to compare", "bǐjiào"],
  ["省钱", "to save money, to economize", "shěng qián"],
  ["自由", "free, unconstrained", "zìyóu"],
  ["不见得", "not necessarily", "bú jiàn de"],
  ["好处", "advantage, benefit", "hǎochu"],
  ["适应", "to adapt, to become accustomed to", "shìyìng"],
  ["生活", "life, livelihood, to live", "shēnghuó"],
  ["搬家", "to move (one’s residence)", "bān jiā"],
  ["帮忙", "to help", "bāng máng"],
  ["拉", "to leave something behind (colloquial)", "là"],
] as const

export const chapterKey = "lesson-01-kaixue"
export const audioIndex = (id: string) => {
  const index = /^grove-lesson-one-audio-(\d{2})$/.exec(id)
  return index && +index[1] > 0 && +index[1] <= lessonWords.length ? +index[1] - 1 : -1
}
export const lessonDefaults: Settings = {
  id: "options",
  kind: "settings",
  retention: 90,
  active: chapterKey,
  at: 1,
}

// Stable keys prevent two devices adding two copies. A removed chapter is
// still present as a tombstone, so it stays removed on every future launch.
export function addLessonOnce(deck: Deck): Entry[] {
  if (deck[chapterKey]) return []
  const settings = deck.options
  const entries: Entry[] = []
  if (settings?.kind !== "settings") entries.push(lessonDefaults)
  else if (settings.active === "greetings" || !settings.active)
    entries.push({ ...settings, active: chapterKey, at: settings.at + 1 })
  entries.push({ kind: "chapter", id: chapterKey, order: 0, at: 1, title: "开学" })
  lessonWords.forEach(([zh, en, py], order) => {
    const n = String(order + 1).padStart(2, "0")
    const id = chapterKey + "-" + n
    if (deck[id]) return
    const word: Word = {
      kind: "word",
      id,
      chapter: chapterKey,
      order,
      at: 1,
      zh,
      en,
      py,
      step: 0,
      lastTry: 0,
      sound: "grove-lesson-one-audio-" + n,
      filename: n + "-" + zh + ".mp3",
    }
    entries.push(word)
  })
  return entries
}
