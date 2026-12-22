"use client"
import { useState, useEffect, useRef, useMemo, useSyncExternalStore } from "react"
import {
  BookOpen,
  BookOpenText,
  Layers,
  ChartNoAxesColumn,
  Settings,
  Plus,
  ChevronDown,
  Check,
  CloudOff,
  Keyboard,
  CircleHelp,
  RotateCcw,
  Sprout,
  CheckCheck,
  CalendarCheck2,
} from "lucide-react"
import type { Grade } from "ts-fsrs"
import {
  byOrder,
  options,
  learning,
  dueNow,
  pickBatch,
  pool,
  localDay,
  lessonGrade,
  gradeReview,
  type Entry,
  type Word,
  type Chapter,
  type Activity,
  type Settings as Prefs,
} from "@/lib/study"
import { grove, type Upload } from "@/lib/store"
import { Flashcard } from "./card"
import { Editor } from "./editor"
import {
  Help,
  Chapters,
  ChapterModal,
  Progress,
  Preferences,
  defaults,
  type LocalSettings,
} from "./panels"
import { DateLabel } from "./ui"
import { stopSound } from "@/lib/voice"

type View = "Study" | "Chapters" | "Progress"
type Overlay = "settings" | "help" | "shortcuts" | "word" | "chapter" | undefined
const pages = [
  ["Study", Layers],
  ["Chapters", BookOpen],
  ["Progress", ChartNoAxesColumn],
] as const

async function setupWorker() {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" })
    const ready = await navigator.serviceWorker.ready
    const assets = performance
      .getEntriesByType("resource")
      .map((r) => r.name)
      .filter((s) => /\.(css|js|woff2|svg|png)(\?|$)/.test(s))
    const shell = { assets: [...new Set(assets)] }
    // When an older installed PWA controls the tab, also give its successor
    // the current chunks after it takes control and clears previous caches.
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        navigator.serviceWorker.controller?.postMessage(shell)
      },
      { once: true },
    )
    ready.active?.postMessage(shell)
  } catch {}
}
function Brand() {
  return (
    <>
      <img src="/favicon.svg" width={41} height={41} alt="" />
      Hanzi Grove
    </>
  )
}
export default function Home() {
  const { data, ready, status } = useSyncExternalStore(grove.subscribe, grove.snapshot, grove.server)
  const [view, setPage] = useState<View>("Study")
  const [modal, setModal] = useState<Overlay>()
  const [word, wordForm] = useState<Word>()
  const [manage, chapterForm] = useState<Chapter>()
  const [review, setReview] = useState(false)
  const [complete, finish] = useState(false)
  const [chooser, showList] = useState(false)
  const [local, prefs] = useState<LocalSettings>(defaults)
  const [install, setInstall] = useState<any>()
  const [note, msg] = useState("")
  const [day, setDay] = useState("")
  const [rev, advance] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  function notify(text: string) {
    msg(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => msg(""), 3500)
  }
  function persist(rows: Entry[]) {
    return grove.change(rows).catch((e) => notify(e.message))
  }
  useEffect(() => {
    try {
      prefs({ ...defaults, ...JSON.parse(localStorage.getItem("study-audio") || "{}") })
    } catch {}
    setReview(localStorage.getItem("grove-mode") === "review")
    void grove.boot()
    void setupWorker()
    window.speechSynthesis?.getVoices()
    const a = (e: Event) => {
      e.preventDefault()
      setInstall(e)
    }
    const out = (e: Event) => {
      if (!(e.target as Element)?.closest(".change-chapter")) showList(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") showList(false)
    }
    const tick = () => setDay(localDay())
    tick()
    const ticker = setInterval(tick, 30000)
    window.addEventListener("beforeinstallprompt", a)
    window.addEventListener("pointerdown", out)
    window.addEventListener("keydown", escape)
    window.addEventListener("focus", tick)
    return () => {
      clearInterval(ticker)
      window.removeEventListener("focus", tick)
      window.removeEventListener("beforeinstallprompt", a)
      window.removeEventListener("pointerdown", out)
      window.removeEventListener("keydown", escape)
    }
  }, [])
  const settings: Prefs = data.options?.kind === "settings" ? data.options : options
  const { chapters, words, activities, all } = useMemo(() => {
    const rows = Object.values(data)
    const chapters = rows.filter((r): r is Chapter => r.kind === "chapter").sort(byOrder)
    const ids = new Set(chapters.map((c) => c.id))
    const words = rows.filter((r): r is Word => r.kind === "word" && ids.has(r.chapter)).sort(byOrder)
    return {
      chapters,
      words,
      activities: rows.filter((r): r is Activity => r.kind === "day"),
      all: pool(words),
    }
  }, [data])
  const index = Math.max(
    0,
    chapters.findIndex((c) => c.id === settings.active),
  )
  const chapter = chapters[index]
  const list = words.filter((w) => w.chapter === chapter?.id)
  const { first, passed } = learning(list)
  const due = useMemo(() => dueNow(all), [all, day])
  const lookup = new Map(due.map((d) => [d.key, d]))
  const older = (settings.batch?.keys || []).filter((k) => lookup.has(k))
  const batch = older.length
    ? { keys: older, size: settings.batch!.size }
    : { keys: pickBatch(due).map((d) => d.key), size: Math.min(10, due.length) }
  const current = review ? lookup.get(batch.keys[0]) : undefined
  const item = review ? current?.word : first
  const total = review ? batch.size : list.length
  const position = review ? batch.size - batch.keys.length + 1 : passed + 1
  const nextDue = all.filter((d) => !lookup.has(d.key)).sort((a, b) => a.review.due - b.review.due)[0]
  const readyForBatch = review && complete
  function close() {
    setModal(undefined)
  }
  function page(v: View) {
    stopSound()
    setPage(v)
    showList(false)
    window.scrollTo(0, 0)
  }
  function mode(r: boolean) {
    setReview(r)
    finish(false)
    showList(false)
    localStorage.setItem("grove-mode", r ? "review" : "lesson")
  }
  function choose(id: string) {
    if (id !== settings.active) void persist([{ ...settings, active: id }])
    showList(false)
  }
  function openWord(w?: Word) {
    wordForm(w)
    setModal("word")
    showList(false)
  }
  function editChapter(c?: Chapter) {
    chapterForm(c)
    setModal("chapter")
    showList(false)
  }
  function go(id?: string) {
    if (id) choose(id)
    mode(!id)
    page("Study")
  }
  async function saved(id: string, changes: Entry[], files: Upload[], text: string) {
    await grove.change([...changes, { ...settings, active: id }], files)
    if (!word) mode(false)
    close()
    notify(text)
  }
  function grade(g: Grade) {
    if (!item || modal) return
    const now = new Date(),
      date = localDay(now)
    const id = "log-" + date + "-" + grove.device
    const daily = data[id] as Activity | undefined
    const log: Activity = {
      id,
      date,
      at: 0,
      kind: "day",
      attempts: (daily?.attempts || 0) + 1,
      hits: (daily?.hits || 0) + Number(g !== 1),
      reviews: (daily?.reviews || 0) + Number(review),
    }
    const changes: Entry[] = [log]
    if (current) {
      const keys = batch.keys.slice(1)
      if (g === 1) keys.push(current.key)
      changes.push(gradeReview(current, g, settings.retention, now), {
        ...settings,
        batch: keys.length ? { ...batch, keys } : undefined,
      })
      if (!keys.length) finish(true)
    } else changes.push(lessonGrade(item, g !== 1, now))
    void persist(changes)
    advance((n) => n + 1)
    if (window.scrollY > 45) window.scrollTo(0, 0)
  }
  const dueText = due.length + " " + (due.length === 1 ? "card" : "cards") + " due"
  const empty = () => {
    if (!review && (!chapter || !list.length))
      return (
        <div className="empty">
          <Sprout />
          <h2>{chapter ? chapter.title : "Create a lesson"}</h2>
          <p>Add Chinese words or phrases to begin your six steps.</p>
          <button className="primary" onClick={() => openWord()}>
            <Plus />
            Add words
          </button>
        </div>
      )
    if (!review)
      return (
        <div className="empty">
          <CheckCheck />
          <h2>Lesson complete</h2>
          <p>
            You’ve finished all six steps for{" "}
            {list.length === 1 ? "this word" : "all " + list.length + " words"}. Both directions are now
            in your review pool.
          </p>
          <button className="primary" onClick={() => mode(true)}>
            <RotateCcw />
            Review · {dueText}
          </button>
          <button className="link" onClick={() => openWord()}>
            Add more words
          </button>
        </div>
      )
    if (complete)
      return (
        <div className="empty">
          <CheckCheck />
          <h2>Batch complete</h2>
          <p>
            {due.length ? dueText + " across all chapters." : "You’ve reviewed every card due today."}
          </p>
          {due.length ? (
            <button className="primary" onClick={() => finish(false)}>
              Review next {Math.min(due.length, 10)}
            </button>
          ) : (
            <button className="primary" onClick={() => page("Progress")}>
              View progress
            </button>
          )}
          <button className="link" onClick={() => mode(false)}>
            Back to lesson
          </button>
        </div>
      )
    return (
      <div className="empty">
        <CalendarCheck2 />
        <h2>{all.length ? "All caught up" : "No review cards yet"}</h2>
        <p>
          {all.length ? (
            <>Next review · {nextDue && <DateLabel when={nextDue.review.due} />}</>
          ) : (
            "Finish six steps for a word to unlock both directions. Review up to 10 cards at a time from all chapters."
          )}
        </p>
        <button className="primary" onClick={() => mode(false)}>
          <BookOpen />
          Back to lesson
        </button>
      </div>
    )
  }
  if (!ready)
    return (
      <div className="loading">
        <div className="brand">
          <Brand />
        </div>
        {status === "Starting" ? (
          <div className="loader" />
        ) : (
          <div className="panel center">
            <p>
              {status === "Offline"
                ? "Connect once to load your chapters on this device."
                : status === "Sign in"
                  ? "Sign in to open your private deck."
                  : status === "Storage error"
                    ? "Allow browser storage and reload to study."
                    : "Couldn’t load your chapters. Your progress is safe."}
            </p>
            {status === "Sign in" ? (
              <a target="_top" className="primary" href="/signin-with-chatgpt?return_to=/">
                Sign in
              </a>
            ) : (
              <button className="primary" onClick={() => grove.refresh()}>
                Try again
              </button>
            )}
          </div>
        )}
      </div>
    )
  return (
    <>
      <div className={local.textbook ? "scene kai-enabled" : "scene"} />
      <header>
        <div className="topbar">
          <button className="brand" onClick={() => page("Study")}>
            <Brand />
          </button>
          <nav aria-label="Main">
            {pages.map(([key, Icon]) => (
              <button
                key={key}
                aria-current={key === view ? "page" : undefined}
                className={key === view ? "active" : ""}
                onClick={() => page(key)}
              >
                <Icon />
                {key}
              </button>
            ))}
          </nav>
          <div className="row tools">
            <button
              className="icon settings"
              aria-label="Settings"
              title={"Settings · " + status}
              onClick={() => setModal("settings")}
            >
              <Settings />
            </button>
            <button className="primary add" onClick={() => openWord()}>
              <Plus />
              Add words
            </button>
          </div>
        </div>
      </header>
      {!["Synced", "Syncing", "Starting"].includes(status) && (
        <button className="network" onClick={() => setModal("settings")}>
          <CloudOff size={16} />
          {status === "Offline" ? "Offline · Saved here" : status}
        </button>
      )}
      {view === "Study" ? (
        <main className="study">
          <div className="modes" aria-label="Study mode">
            <button
              className={!review ? "selected" : ""}
              aria-pressed={!review}
              onClick={() => mode(false)}
            >
              <BookOpenText />
              Lesson
            </button>
            <button
              className={review ? "selected" : ""}
              aria-pressed={review}
              onClick={() => mode(true)}
            >
              <RotateCcw />
              Review<span>{due.length}</span>
            </button>
          </div>
          <div className="lesson-head">
            <div className="row between">
              {review ? (
                <h1>All chapters</h1>
              ) : (
                <div className="change-chapter">
                  <button
                    className="chapter-picker"
                    aria-expanded={chooser}
                    onClick={() => showList(!chooser)}
                  >
                    <span>{chapter ? "Chapter " + (index + 1) : "Chapters"}</span>
                    {chapter && (
                      <>
                        <i>·</i>
                        <span className="truncate">{chapter.title}</span>
                      </>
                    )}
                    <ChevronDown />
                  </button>
                  {chooser && (
                    <div className="pop menu chapter-menu">
                      {chapters.map((c, i) => (
                        <button key={c.id} onClick={() => choose(c.id)}>
                          <span>
                            {i + 1}. {c.title}
                          </span>
                          {c.id === chapter?.id && <Check />}
                        </button>
                      ))}
                      <button onClick={() => editChapter()}>
                        <Plus /> New chapter
                      </button>
                      <button onClick={() => page("Chapters")}>
                        <BookOpen />
                        Manage chapters
                      </button>
                    </div>
                  )}
                </div>
              )}
              <span className="counter">
                {review ? (
                  complete || !item ? (
                    dueText
                  ) : (
                    <>
                      Card <b>{position}</b> of {total}
                    </>
                  )
                ) : total ? (
                  <>
                    {first ? "Word" : "Words"} <b>{Math.min(position, total)}</b> of {total}
                  </>
                ) : (
                  ""
                )}
              </span>
            </div>
            {total > 0 && !readyForBatch && (
              <div className="rail">
                <span style={{ width: Math.min(100, (position / total) * 100) + "%" }} />
              </div>
            )}
          </div>
          {item && !readyForBatch ? (
            <Flashcard
              key={item.id + "-" + item.step + "-" + rev + "-" + current?.key}
              word={item}
              due={current}
              retention={settings.retention}
              grade={grade}
              notify={notify}
              star={() => {
                void persist([{ ...item, starred: !item.starred }])
              }}
              edit={() => openWord(item)}
              {...local}
              blocked={!!modal || chooser}
            />
          ) : (
            <div className="stack">
              <div className="flashcard">{empty()}</div>
            </div>
          )}
          <div className="study-links">
            <button onClick={() => setModal("help")}>
              <CircleHelp />
              How it works
            </button>
            <i />
            <button onClick={() => setModal("shortcuts")}>
              <Keyboard />
              Shortcuts
            </button>
          </div>
        </main>
      ) : view === "Chapters" ? (
        <Chapters
          words={words}
          chapters={chapters}
          chapter={chapter}
          select={choose}
          add={() => openWord()}
          edit={openWord}
          manage={editChapter}
          notify={notify}
          start={(c) => go(words.some((w) => w.chapter === c.id && w.step < 6) ? c.id : undefined)}
        />
      ) : (
        <Progress words={words} chapters={chapters} all={all} due={due} activity={activities} go={go} />
      )}
      {(modal === "help" || modal === "shortcuts") && (
        <Help close={close} keys={modal === "shortcuts"} />
      )}
      {modal === "word" && (
        <Editor
          chapter={chapter}
          word={word}
          chapters={chapters}
          words={words}
          close={close}
          saved={saved}
          notify={notify}
        />
      )}
      {modal === "chapter" && (
        <ChapterModal
          close={close}
          chapter={manage}
          chapters={chapters}
          words={words}
          saved={async (entries, id) => {
            const removing = entries[0]?.kind === "removed"
            await grove.change([
              ...entries,
              { ...settings, active: removing && manage?.id !== chapter?.id ? settings.active : id },
            ])
            close()
            notify(removing ? "Chapter deleted" : manage ? "Chapter updated" : "Chapter created")
          }}
        />
      )}
      {modal === "settings" && (
        <Preferences
          close={close}
          local={local}
          set={(s) => {
            prefs(s)
            localStorage.setItem("study-audio", JSON.stringify(s))
          }}
          settings={settings}
          save={(p) => void persist([p])}
          status={status}
          chapters={chapters}
          words={words}
          notify={notify}
          promptInstall={
            install
              ? () => {
                  install.prompt()
                  setInstall(null)
                }
              : undefined
          }
        />
      )}
      {note && (
        <div className="toast" role="status">
          {note}
        </div>
      )}
    </>
  )
}
