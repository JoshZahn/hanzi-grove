"use client"
import { useState } from "react"
import {
  BookOpen,
  Check,
  Bookmark,
  Search,
  Plus,
  PenLine,
  CalendarClock,
  Mic,
  Volume2,
  Keyboard,
  RotateCcw,
  Download,
  Cloud,
  CloudOff,
  Library,
  Trash2,
  Smartphone,
} from "lucide-react"
import { Modal, Select, DateLabel, Speak, Switch } from "./ui"
import {
  localDay,
  dayEnd,
  remove,
  uid,
  type Chapter,
  type Word,
  type Activity,
  type Due,
  type Settings,
  type Entry,
} from "@/lib/study"
import { grove } from "@/lib/store"
export type LocalSettings = { manual: boolean; autoplay: boolean; textbook: boolean }
export const defaults: LocalSettings = { manual: false, autoplay: true, textbook: true }
type Notify = (s: string) => void
export function Help({ close, keys }: { close: () => void; keys: boolean }) {
  return (
    <Modal title={keys ? "Keyboard shortcuts" : "How to study"} close={close}>
      {keys ? (
        <div className="info">
          {[
            ["Show answer or continue", "Space"],
            ["Play pronunciation", "R"],
            ["Show or hide pinyin", "P"],
            ["Mark wrong or Again", "1"],
            ["Correct in a lesson", "2"],
            ["Again, Hard, Good, Easy", "1 2 3 4"],
            ["Check typed characters", "Enter"],
            ["Close a dialog", "Esc"],
          ].map(([label, key]) => (
            <div key={label} className="row between line">
              <span>{label}</span>
              <kbd>{key}</kbd>
            </div>
          ))}
        </div>
      ) : (
        <div className="info">
          <h3>Six successful steps per word</h3>
          <div className="feature">
            <Volume2 />
            <div>
              <b>1 · Listen and recall</b>
              <p>
                Look at the Chinese and hear it. Guess the English, show the answer, then mark it wrong
                or correct. Pinyin is optional.
              </p>
            </div>
          </div>
          <div className="feature">
            <Mic />
            <div>
              <b>2 and 3 · Speak and recall</b>
              <p>
                Read the Chinese aloud before the recording plays. Then recall the English. If the
                microphone mishears you, retry or self-check.
              </p>
            </div>
          </div>
          <div className="feature">
            <Keyboard />
            <div>
              <b>4, 5 and 6 · Type and speak</b>
              <p>
                From the English, enter the Chinese using a Chinese keyboard. Spaces and punctuation
                don’t count. Then say it aloud and compare.
              </p>
            </div>
          </div>
          <p>
            A missed word stays on its current step and comes back after the other words in that round.
            Each new word starts at step 1.
          </p>
          <h3>Review across chapters</h3>
          <p>
            Each finished word creates two cards with separate schedules. Review up to 10 due cards at a
            time. Again keeps a miss in this batch. Pass the retry to see it tomorrow. Use Hard for a
            difficult success, Good for normal recall and Easy for effortless recall.
          </p>
          <details>
            <summary>Why the intervals change</summary>
            <p>
              Hanzi Grove uses FSRS with a default recall target of 90%. The interval adapts to each
              card’s history. Your six steps and the next-day retry are custom rules. Research supports
              repeated recall and spacing, with the best gap depending on how long you want to remember.
            </p>
            <div className="reading">
              <a
                href="https://docs.ankiweb.net/manual/deck-options#fsrs"
                target="_blank"
                rel="noreferrer"
              >
                Anki manual · FSRS and retention
              </a>
              <a href="https://doi.org/10.1111/lang.12479" target="_blank" rel="noreferrer">
                Kim &amp; Webb (2022) · Spaced language practice
              </a>
              <a href="https://pubmed.ncbi.nlm.nih.gov/19076480/" target="_blank" rel="noreferrer">
                Cepeda et al. (2008) · Choosing a gap
              </a>
              <a href="https://pubmed.ncbi.nlm.nih.gov/18276894/" target="_blank" rel="noreferrer">
                Karpicke &amp; Roediger (2008) · Retrieval practice
              </a>
            </div>
          </details>
        </div>
      )}
    </Modal>
  )
}
export function ChapterModal({
  chapter,
  chapters,
  words,
  close,
  saved,
}: {
  chapter?: Chapter
  chapters: Chapter[]
  words: Word[]
  close: () => void
  saved: (entries: Entry[], id: string) => Promise<void>
}) {
  const [title, setTitle] = useState(chapter?.title || "")
  const [deleting, del] = useState(false)
  const [error, msg] = useState("")
  const list = words.filter((w) => w.chapter === chapter?.id)
  return (
    <Modal title={deleting ? "Delete chapter?" : chapter ? "Edit chapter" : "New chapter"} close={close}>
      {deleting && chapter ? (
        <>
          <p>
            Delete <b>{chapter.title}</b>, its {list.length} words, recordings and review histories? This
            can’t be undone.
          </p>
          <div className="row end gap">
            <button className="secondary" onClick={() => del(false)}>
              Cancel
            </button>
            <button
              className="danger"
              onClick={() =>
                saved(
                  [remove(chapter.id), ...list.map((w) => remove(w.id))],
                  chapters.find((c) => c.id !== chapter.id)?.id || "",
                ).catch((e) => msg(e.message))
              }
            >
              Delete chapter
            </button>
          </div>
        </>
      ) : (
        <form
          className="editor"
          onSubmit={(e) => {
            e.preventDefault()
            if (!title.trim()) return msg("Give your chapter a name.")
            if (
              chapters.some(
                (c) => c.id !== chapter?.id && c.title.toLowerCase() === title.trim().toLowerCase(),
              )
            )
              return msg("That name is already in use.")
            const row: Chapter = {
              kind: "chapter",
              at: 0,
              title: title.trim(),
              id: chapter?.id || uid(),
              order: chapter?.order || Date.now(),
            }
            saved([row], row.id).catch((e) => msg(e.message))
          }}
        >
          <label>
            Chapter name
            <input
              required
              maxLength={80}
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Food & drink"
            />
          </label>
          <div className="row gap">
            {chapter && (
              <button
                type="button"
                className="icon red"
                aria-label="Delete chapter"
                title="Delete chapter"
                onClick={() => del(true)}
              >
                <Trash2 />
              </button>
            )}
            <button className="primary full">{chapter ? "Save changes" : "Create chapter"}</button>
          </div>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </Modal>
  )
}
type LibraryProps = {
  words: Word[]
  chapters: Chapter[]
  chapter?: Chapter
  select: (id: string) => void
  add: () => void
  edit: (w: Word) => void
  start: (c: Chapter) => void
  manage: (c?: Chapter) => void
  notify: Notify
}
export function Chapters({
  words,
  chapters,
  chapter,
  select,
  add,
  edit,
  start,
  manage,
  notify,
}: LibraryProps) {
  const [query, setQuery] = useState("")
  const [bookmarks, filter] = useState(false)
  const [all, show] = useState(false)
  const extended = all || !!query.trim() || bookmarks
  const fold = (x: string) =>
    x
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
  const rows = words.filter(
    (w) =>
      (extended || chapter?.id === w.chapter) &&
      (!bookmarks || w.starred) &&
      fold(w.zh + " " + w.py + " " + w.en).includes(fold(query.trim())),
  )
  const chapWords = words.filter((w) => w.chapter === chapter?.id)
  const finished = chapWords.filter((w) => w.step === 6).length
  return (
    <main className="panel">
      <div className="row between panel-head">
        <h1>Chapters</h1>
        <button className="secondary compact" onClick={() => manage()}>
          <Plus />
          New chapter
        </button>
      </div>
      {chapters.length > 0 ? (
        <>
          <div className="row gap chapter-controls">
            <Select
              aria-label="Select chapter"
              value={all ? "*" : chapter?.id}
              onChange={(e) => {
                show(e.target.value === "*")
                if (e.target.value !== "*") select(e.target.value)
                filter(false)
                setQuery("")
              }}
            >
              {chapters.map((c, i) => (
                <option key={c.id} value={c.id}>
                  Chapter {i + 1} · {c.title}
                </option>
              ))}
              <option value="*">All chapters</option>
            </Select>
            {!all && (
              <button
                className="icon"
                aria-label="Edit chapter"
                title="Edit chapter"
                onClick={() => manage(chapter)}
              >
                <PenLine />
              </button>
            )}
          </div>
          {!all && chapter && (
            <div className="row between stat-bar">
              <div>
                <b>
                  {chapWords.length} {chapWords.length === 1 ? "word" : "words"}
                </b>
                <span> · {finished} in review</span>
              </div>
              <button
                className="primary compact"
                onClick={() => (chapWords.length ? start(chapter) : add())}
              >
                {chapWords.length ? (
                  <>
                    <BookOpen />
                    {finished === chapWords.length ? "Review" : "Study"}
                  </>
                ) : (
                  <>
                    <Plus />
                    Add words
                  </>
                )}
              </button>
            </div>
          )}
          <div className="row gap search-line">
            <div className="search">
              <Search />
              <input
                type="search"
                aria-label="Search all chapters"
                placeholder="Search all chapters"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <button
              className={"secondary compact" + (bookmarks ? " marked" : "")}
              onClick={() => filter(!bookmarks)}
              title="Show bookmarks across chapters"
              aria-label="Show bookmarks"
              aria-pressed={bookmarks}
            >
              <Bookmark fill={bookmarks ? "currentColor" : "none"} />
              <span>Bookmarks</span>
            </button>
          </div>
          <div className="word-list">
            {rows.map((w) => (
              <div key={w.id} className="word-line">
                <Speak word={w} notify={notify} mini />
                <button className="word-info" onClick={() => edit(w)}>
                  <span className="show-word">
                    <b lang="zh-CN">{w.zh}</b> {w.starred && <Bookmark size={14} fill="currentColor" />}
                    <small>{w.py}</small>
                  </span>
                  <span>
                    {w.en}
                    {extended && <small>{chapters.find((c) => c.id === w.chapter)?.title}</small>}
                  </span>
                  <span className="word-step">
                    {w.step === 6 && w.review ? (
                      <>
                        <span>
                          Read · <DateLabel when={w.review.read.due} />
                        </span>
                        <span>
                          Write · <DateLabel when={w.review.write.due} />
                        </span>
                      </>
                    ) : (
                      "Step " + (w.step + 1) + " of 6"
                    )}
                  </span>
                </button>
                <button className="icon" aria-label={"Edit " + w.zh} onClick={() => edit(w)}>
                  <PenLine />
                </button>
              </div>
            ))}
            {!rows.length && (
              <p className="none">
                {bookmarks
                  ? "No matching bookmarks. Bookmark a word on its flashcard."
                  : query
                    ? "No matching words."
                    : "Add words to start this chapter."}
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="empty">
          <Library />
          <h2>Your first chapter</h2>
          <p>Start by naming a chapter and adding words.</p>
          <button className="primary" onClick={add}>
            <Plus />
            Add words
          </button>
        </div>
      )}
    </main>
  )
}
export function Progress({
  words,
  chapters,
  all,
  due,
  activity,
  go,
}: {
  words: Word[]
  chapters: Chapter[]
  all: Due[]
  due: Due[]
  activity: Activity[]
  go: (id?: string) => void
}) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() + i - 6)
    const items = activity.filter((a) => a.date === localDay(d))
    return {
      date: d,
      attempts: items.reduce((sum, a) => sum + a.attempts, 0),
      hits: items.reduce((sum, a) => sum + a.hits, 0),
    }
  })
  const high = Math.max(1, ...days.map((d) => d.attempts))
  const total = days.reduce((sum, d) => sum + d.attempts, 0),
    correct = days.reduce((sum, d) => sum + d.hits, 0)
  const next = all.filter((d) => d.review.due > dayEnd()).sort((a, b) => a.review.due - b.review.due)[0]
  return (
    <main className="panel progress">
      <div className="row between panel-head">
        <h1>Progress</h1>
        <button className="primary compact" onClick={() => go()}>
          <RotateCcw /> Review ({due.length})
        </button>
      </div>
      <div className="stats">
        {[
          [words.length, "Words"],
          [words.length - all.length / 2, "In lessons"],
          [all.length, "Review cards"],
        ].map(([n, s]) => (
          <div key={s}>
            <b>{n}</b>
            {s}
          </div>
        ))}
      </div>
      <div className="row between title-line">
        <h3>Last 7 days</h3>
        <span className="hint">
          {total} attempts{total ? " · " + Math.round((100 * correct) / total) + "% correct" : ""}
        </span>
      </div>
      <div className="bars">
        {days.map((d) => (
          <div key={+d.date} className="day">
            <span>{d.attempts}</span>
            <div style={{ height: Math.max(4, (d.attempts / high) * 86) }} />
            <small>{d.date.toLocaleDateString(undefined, { weekday: "short" })}</small>
          </div>
        ))}
      </div>
      <h3>Chapter progress</h3>
      {chapters.map((c) => {
        const list = words.filter((w) => w.chapter === c.id)
        const sum = list.reduce((sum, w) => sum + w.step, 0)
        return (
          <button key={c.id} className="chapter-progress" onClick={() => go(c.id)}>
            <span className="row between">
              <b>{c.title}</b>
              <small>
                {sum} of {list.length * 6} steps
              </small>
            </span>
            <span className="rail">
              <span style={{ width: (sum / Math.max(list.length * 6, 1)) * 100 + "%" }} />
            </span>
          </button>
        )
      })}
      {!chapters.length && <p className="hint">Your chapters will appear here.</p>}
      <div className="row tip">
        <CalendarClock />
        <span>
          {due.length} review cards due now.
          {next && (
            <>
              {" "}
              Next scheduled review · <DateLabel when={next.review.due} />.
            </>
          )}
        </span>
      </div>
    </main>
  )
}
async function exportDeck(chapters: Chapter[], words: Word[]) {
  const { zipSync, strToU8 } = await import("fflate")
  const Papa = (await import("papaparse")).default
  const files: Record<string, Uint8Array> = {}
  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i]
    const base = i + 1 + "-" + c.title.replace(/[^\p{L}\p{N} -]/gu, "") + "/"
    const rows = []
    for (const w of words.filter((w) => w.chapter === c.id)) {
      let filename = ""
      if (w.sound) {
        filename =
          w.id +
          "." +
          (w.filename
            ?.split(".")
            .pop()
            ?.replace(/[^a-zA-Z0-9]/g, "") || "mp3")
        files[base + filename] = new Uint8Array(await (await grove.audio(w.sound)).arrayBuffer())
      }
      rows.push([w.zh, w.en, w.py, filename])
    }
    files[base + "words.csv"] = strToU8(
      "\ufeff" +
        Papa.unparse([["Chinese", "English", "Pinyin", "Audio"], ...rows], { escapeFormulae: true }),
    )
  }
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: "application/zip" }),
  )
  const a = document.createElement("a")
  a.href = url
  a.download = "Hanzi-Grove-" + localDay() + ".zip"
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function Preferences({
  close,
  local,
  set,
  settings,
  save,
  status,
  promptInstall,
  chapters,
  words,
  notify,
}: {
  close: () => void
  local: LocalSettings
  set: (next: LocalSettings) => void
  settings: Settings
  save: (s: Settings) => void
  status: string
  promptInstall?: () => void
  chapters: Chapter[]
  words: Word[]
  notify: Notify
}) {
  const [exporting, loading] = useState(false)
  return (
    <Modal title="Settings" close={close}>
      <div className="info">
        <h3>Practice on this device</h3>
        {(
          [
            ["autoplay", "Play audio automatically"],
            ["textbook", "Textbook-style characters"],
            ["manual", "Self-check speech by default"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="row between line">
            {label}
            <Switch on={local[key]} set={(v) => set({ ...local, [key]: v })} label={label} />
          </div>
        ))}
        <p>
          Mandarin speech recognition checks the words it hears. Tone errors can slip through. Your
          browser may send speech to its recognition service. Hanzi Grove saves only recordings you
          upload.
        </p>
        <div className="row between line">
          <label htmlFor="retention">FSRS recall target</label>
          <Select
            id="retention"
            value={settings.retention}
            onChange={(e) => save({ ...settings, retention: +e.target.value })}
          >
            {[80, 85, 90, 92, 95].map((n) => (
              <option value={n} key={n}>
                {n}%{n === 90 ? " · Default" : ""}
              </option>
            ))}
          </Select>
        </div>
        <p>A higher target means shorter intervals. Changes apply on your next review of each card.</p>
        <h3>Devices &amp; data</h3>
        <div className="row between line">
          <span className="row gap">
            {status === "Synced" ? <Cloud /> : <CloudOff />}
            {status}
          </span>
          {status === "Sign in" ? (
            <a className="link" target="_top" href="/signin-with-chatgpt?return_to=/">
              Sign in
            </a>
          ) : (
            <button className="link" onClick={() => grove.refresh()}>
              Sync now
            </button>
          )}
        </div>
        <p>
          Open the same private link on both devices with your ChatGPT account. Wait for “Synced” before
          switching. Offline changes upload on reconnect. If you edit the same word on both devices, the
          latest edit wins.
        </p>
        <div className="row between line">
          <span className="row gap">
            <Smartphone />
            Android app
          </span>
          {promptInstall && (
            <button className="link" onClick={promptInstall}>
              Install
            </button>
          )}
        </div>
        <p>
          Open the link in Chrome. Tap ⋮, then “Install and create shortcut” or “Add to Home screen” and
          choose Install. Open the app online once before studying offline.
        </p>
        <button
          className="secondary full"
          disabled={exporting || !words.length}
          onClick={async () => {
            loading(true)
            try {
              await exportDeck(chapters, words)
            } catch {
              notify("Couldn’t export all audio. Reconnect and try again.")
            } finally {
              loading(false)
            }
          }}
        >
          <Download />
          {exporting ? "Exporting…" : "Export words & audio"}
        </button>
        <p>ZIP with a CSV and uploaded recordings for each chapter. Review history stays in the app.</p>
        <details>
          <summary>Credits</summary>
          <p>
            Scheduling by ts-fsrs. Chinese readings by pinyin-pro. Starter syllables by davinfifield, via
            @hanzikite/pinyin-mp3. Fonts are DM Sans and{" "}
            <a href="/kai/ARPHICPL.TXT" target="_blank" rel="noreferrer">
              Kaiyuan Kai SC
            </a>
            .
          </p>
        </details>
      </div>
    </Modal>
  )
}
