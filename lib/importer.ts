import Papa from "papaparse"
import { charKey, autoPy, type Word } from "./study"

export const audioTypes: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/opus",
  aac: "audio/aac",
  flac: "audio/flac",
  webm: "audio/webm",
  mp4: "audio/mp4",
}
export const accept = Object.keys(audioTypes)
  .map((k) => "." + k)
  .join(",")
export function asAudio(f: File) {
  const ext = f.name.split(".").pop()!.toLowerCase()
  if (!Object.hasOwn(audioTypes, ext)) throw Error(f.name + " has an unsupported audio format.")
  if (f.size > 12 * 1024 * 1024 || !f.size) throw Error(f.name + " must be nonempty and at most 12 MB.")
  return f.slice(0, f.size, audioTypes[ext])
}
export function validate(zh: string, en: string, py: string) {
  if (!charKey(zh) || !en.trim()) return "Enter both Chinese and English."
  if (!/\p{Script=Han}/u.test(zh)) return "Use Chinese characters in the Chinese field."
  if (zh.length > 300 || en.length > 500 || py.length > 1400)
    return "Please split this phrase into shorter cards."
  return ""
}
const headings = [
  [
    "chinese",
    "character",
    "characters",
    "hanzi",
    "word",
    "phrase",
    "中文",
    "汉字",
    "漢字",
    "simplified",
    "simplifiedchinese",
    "简体",
    "简体中文",
    "简体字",
    "汉语",
    "chinesecharacters",
    "zh",
  ],
  ["english", "translation", "meaning", "definition", "英文", "英语", "en"],
  ["pinyin", "pin yin", "拼音", "py"],
  ["audio", "sound", "filename", "audiofile", "audiofilename", "mp3", "录音", "音频"],
]
export type Row = {
  zh: string
  en: string
  py: string
  file?: File
  problem: string
  index: number
  duplicate: boolean
}
const canon = (s: string) => s.normalize("NFC").toLowerCase().trim()
export function parseTable(text: string, files: File[], words: Word[], oneTrack = false) {
  const src = text.replace(/^\ufeff/, "").trim()
  if (!src) return []
  const parsed = Papa.parse<string[]>(src, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", "\t", ";", "|"],
  })
  const err = parsed.errors.find((e) => e.type === "Quotes")
  if (err) throw Error("Check quotation marks near row " + ((err.row || 0) + 1) + ".")
  if (parsed.data.length > 3001) throw Error("Import up to 3,000 rows at a time.")
  const first = parsed.data[0]?.map((col) => canon(col).replace(/[-_ ]/g, "")) || []
  const columns = headings.map((group) => first.findIndex((c) => group.includes(c)))
  const simplified = first.findIndex((c) =>
    [
      "simplified",
      "simplifiedchinese",
      "chinesesimplified",
      "simplifiedcharacters",
      "简体",
      "简体中文",
      "简体字",
    ].includes(c),
  )
  if (simplified >= 0) columns[0] = simplified
  if (
    columns[0] === -1 &&
    columns[1] !== -1 &&
    first.some((c) => ["traditional", "traditionalchinese", "繁体", "繁體"].includes(c))
  )
    throw Error("Include a Simplified column for the Chinese characters.")
  const head = columns[0] !== -1 && columns[1] !== -1
  const [z, e, p, a] = head ? columns : [0, 1, 2, 3]
  const byName = new Map<string, File>()
  for (const f of files) {
    if (byName.has(canon(f.name))) throw Error("Two files have the same name. Rename one of them.")
    byName.set(canon(f.name), f)
    byName.set(canon(f.name.replace(/\.[^.]+$/, "")), f)
  }
  const exists = new Set(words.map((w) => charKey(w.zh) + "|" + canon(w.en)))
  return parsed.data.slice(head ? 1 : 0).map((r, i): Row => {
    const zh = r[z]?.trim() || "",
      en = r[e]?.trim() || "",
      py = r[p]?.trim() || autoPy(zh)
    const name = canon(r[a] || "")
      .replace(/^\[sound:(.+)\]$/, "$1")
      .split(/[\\/]/)
      .pop()!
    const file = byName.get(name || canon(zh))
    let problem = validate(zh, en, py)
    if (!problem && !head && r.length > 4) problem = "Extra columns. Quote commas in the English text."
    if (!oneTrack && !problem && name && !file) problem = "Select " + name + " or clear its filename."
    if (!problem && file)
      try {
        asAudio(file)
      } catch (e: any) {
        problem = e.message
      }
    const k = charKey(zh) + "|" + canon(en)
    const duplicate = exists.has(k)
    if (!problem) exists.add(k)
    return { zh, en, py, file, problem, index: i + (head ? 2 : 1), duplicate }
  })
}
