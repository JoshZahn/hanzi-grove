"use client"
import { useState, useRef, useEffect } from "react"
import {
  Bookmark,
  Ellipsis,
  Eye,
  EyeOff,
  ArrowRight,
  Check,
  Mic,
  Square,
  X,
  PenLine,
  RotateCcw,
  AudioLines,
  Volume2,
} from "lucide-react"
import { type Word, type Due, typedOK, spokenOK, plan, interval } from "@/lib/study"
import type { Grade } from "ts-fsrs"
import { recognize, stopSound } from "@/lib/voice"
import { Speak } from "./ui"
type Props = {
  word: Word
  due?: Due
  retention: number
  grade: (g: Grade) => void
  star: () => void
  edit: () => void
  notify: (s: string) => void
  autoplay: boolean
  manual: boolean
  blocked: boolean
  textbook: boolean
}
export function Flashcard({
  word: w,
  due,
  retention,
  grade,
  star,
  edit,
  notify,
  autoplay,
  manual,
  blocked,
  textbook,
}: Props) {
  const writing = due ? due.side === "write" : w.step >= 3
  const needsVoice = !!due || w.step > 0
  const [py, toggle] = useState(false)
  const [revealed, reveal] = useState(false)
  const [typed, type] = useState("")
  const [checked, check] = useState(false)
  const [heard, hear] = useState("")
  const [listening, listen] = useState(false)
  const [voiceError, voiceIssue] = useState("")
  const [self, confirmSelf] = useState(false)
  const [giveUp, give] = useState(false)
  const [menu, more] = useState(false)
  const micStop = useRef<() => void>(() => {})
  const wrap = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const written = !writing || (checked && typedOK(w.zh, typed))
  const typedMiss = writing && checked && !written
  const speechMiss = !!heard && !spokenOK(w.zh, heard, w.py)
  const said = !!heard || self
  const failed = giveUp || typedMiss || speechMiss
  const result = failed || revealed || (writing && said)
  const playNow = !needsVoice || said || failed
  const prompt = writing ? "Type the Chinese characters." : "What does this mean in English?"
  const showZH = !writing || result
  const displayPy = py || result
  const pronunciation = written && needsVoice && !said && !result
  const mark = (g: Grade) => {
    if (result && (!failed || g === 1)) {
      stopSound()
      grade(g)
    }
  }
  const record = () => {
    if (listening) {
      micStop.current()
      listen(false)
      return
    }
    voiceIssue("")
    listen(true)
    micStop.current = recognize(
      (text) => {
        listen(false)
        hear(text)
      },
      (e) => {
        listen(false)
        voiceIssue(e)
      },
    )
  }
  function next() {
    if (listening || blocked) return
    if (result) {
      mark(failed ? 1 : 3)
      return
    }
    if (writing && !checked) {
      if (typed.trim()) check(true)
      else input.current?.focus()
      return
    }
    if (pronunciation) {
      if (manual) confirmSelf(true)
      else record()
      return
    }
    reveal(true)
  }
  useEffect(() => () => micStop.current(), [])
  useEffect(() => {
    if (blocked) {
      micStop.current()
      listen(false)
      stopSound()
    }
  }, [blocked])
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest(".card-more")) more(false)
    }
    const key = (e: KeyboardEvent) => {
      if (
        e.isComposing ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        blocked ||
        document.querySelector("dialog[open]")
      )
        return
      if (e.key === "Escape") {
        more(false)
        if (listening) {
          micStop.current()
          listen(false)
        }
        return
      }
      if ((e.target as HTMLElement)?.matches("input, textarea, select, [contenteditable]")) return
      if (menu) return
      if (e.code === "Space") {
        e.preventDefault()
        next()
      } else if (e.key.toLowerCase() === "p" && !result && playNow && !writing) toggle(!py)
      else if (e.key.toLowerCase() === "r" && playNow)
        wrap.current?.querySelector<HTMLButtonElement>(".speak")?.click()
      else if (e.key === "1") mark(1)
      else if (e.key === "2") mark(due ? 2 : 3)
      else if (e.key === "3" || e.key === "4") mark(+e.key as Grade)
    }
    window.addEventListener("pointerdown", outside)
    window.addEventListener("keydown", key)
    return () => {
      window.removeEventListener("keydown", key)
      window.removeEventListener("pointerdown", outside)
    }
  })
  const count = Array.from(w.zh).length
  const length =
    count <= 2 ? "" : count === 3 ? "three" : count <= 6 ? "mid" : count <= 15 ? "long" : "phrase"
  const foot = () => {
    if (failed)
      return (
        <>
          <div className="feedback bad" aria-live="polite">
            {giveUp ? (
              "Let’s try this one again."
            ) : typedMiss ? (
              <>
                You typed <b lang="zh-CN">{typed}</b>. Check the characters above.
              </>
            ) : (
              <>
                Heard <b lang="zh-CN">{heard}</b>. That didn’t match.
              </>
            )}
          </div>
          <div className="row actions">
            {speechMiss && !giveUp && (
              <button
                className="secondary"
                onClick={() => {
                  hear("")
                  voiceIssue("")
                  reveal(false)
                  toggle(false)
                }}
              >
                <RotateCcw size={17} /> Retry mic
              </button>
            )}
            <button className="primary missed" onClick={() => mark(1)}>
              <X /> Wrong · {due ? "Keep in batch" : "Repeat step"}
            </button>
          </div>
        </>
      )
    if (result)
      return (
        <>
          {writing && (
            <div className="feedback good">
              <Check size={18} />
              {self ? "Characters matched · Speech self-checked" : "Characters and speech matched"}
            </div>
          )}
          {due ? (
            <div className="ratings">
              {(["Again", "Hard", "Good", "Easy"] as const).map((label, index) => {
                const g = (index + 1) as Grade
                return (
                  <button key={label} className={"rate r" + g} onClick={() => mark(g)}>
                    <strong>{label}</strong>
                    <small>{interval(plan(due.review, g, retention).card.scheduled_days)}</small>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="row actions">
              <button className="secondary wrong" onClick={() => mark(1)}>
                <X />
                Wrong<kbd>1</kbd>
              </button>
              <button className="primary" onClick={() => mark(3)}>
                <Check />
                {writing ? "Continue" : "Correct"}
                <kbd>2</kbd>
              </button>
            </div>
          )}
        </>
      )
    if (writing && !checked)
      return (
        <form
          className="type-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (typed.trim()) check(true)
          }}
        >
          <label htmlFor="typed">{prompt}</label>
          <input
            id="typed"
            lang="zh-CN"
            ref={input}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="输入中文"
            value={typed}
            maxLength={500}
            onChange={(e) => type(e.target.value)}
          />
          <button type="submit" className="primary full" disabled={!typed.trim()}>
            Check characters
          </button>
          <button type="button" className="smalltext" onClick={() => give(true)}>
            I don’t know
          </button>
        </form>
      )
    if (pronunciation)
      return (
        <>
          {writing ? (
            <div className="feedback good">
              <Check size={17} /> Characters matched. Now say it aloud.
            </div>
          ) : (
            <div className="question">Say the Chinese aloud.</div>
          )}
          {voiceError && (
            <p className="error" role="status">
              {voiceError}
            </p>
          )}
          {manual ? (
            <button className="primary full" onClick={() => confirmSelf(true)}>
              <Volume2 />
              I’ve spoken · Play reference
            </button>
          ) : (
            <button className={"primary full" + (listening ? " listening" : "")} onClick={record}>
              {listening ? (
                <>
                  <Square size={16} fill="currentColor" /> Listening… Tap to cancel
                </>
              ) : (
                <>
                  <Mic /> {voiceError ? "Try microphone again" : "Speak now"}
                </>
              )}
            </button>
          )}
          {!listening && (
            <div className="row center subactions">
              {!manual && (
                <button className="smalltext" onClick={() => confirmSelf(true)}>
                  I’ve spoken · Self-check
                </button>
              )}
              <button className="smalltext" onClick={() => give(true)}>
                I don’t know
              </button>
            </div>
          )}
          {!manual && (
            <div className="voice-hint">Your browser may process speech online. Check tones by ear.</div>
          )}
        </>
      )
    return (
      <>
        <div className="question">{prompt}</div>
        <button className="primary full answer" onClick={() => reveal(true)}>
          Show answer <kbd>Space</kbd>
        </button>
      </>
    )
  }
  return (
    <div className="stack">
      <article ref={wrap} className={"flashcard" + (result ? " result" : "")}>
        <div className="card-top row between">
          <div className="row direction">
            <span className="badge">
              {due ? (due.review.retry ? "Retry" : "Review") : "Step " + (w.step + 1) + " of 6"}
            </span>
            <span className="row side">
              {writing ? "English" : "Chinese"}
              <ArrowRight size={15} />
              {writing ? "Chinese" : "English"}
            </span>
          </div>
          <div className="row marks">
            <button
              className={"icon" + (w.starred ? " active" : "")}
              aria-pressed={!!w.starred}
              onClick={star}
              title={w.starred ? "Remove bookmark" : "Bookmark word"}
              aria-label={w.starred ? "Remove bookmark" : "Bookmark word"}
            >
              <Bookmark fill={w.starred ? "currentColor" : "none"} />
            </button>
            <div className="card-more">
              <button
                className="icon"
                title="Word options"
                aria-label="Word options"
                aria-expanded={menu}
                onClick={() => more(!menu)}
              >
                <Ellipsis />
              </button>
              {menu && (
                <div className="pop menu">
                  <button
                    onClick={() => {
                      more(false)
                      edit()
                    }}
                  >
                    <PenLine /> Edit word
                  </button>
                  <button
                    onClick={() => {
                      more(false)
                      edit()
                    }}
                  >
                    <AudioLines />
                    Manage audio
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="card-body" aria-live="polite">
          {writing && <div className={"english" + (result ? " reduced" : "")}>{w.en}</div>}
          {showZH ? (
            <div className={"hanzi-block " + length + (textbook ? " textbook" : "")}>
              <span lang="zh-CN" className="hanzi">
                {w.zh}
              </span>
              {playNow && <Speak word={w} auto={autoplay} notify={notify} />}
            </div>
          ) : (
            checked && (
              <div className="attempt" lang="zh-CN">
                {typed}
              </div>
            )
          )}
          {playNow &&
            (displayPy ? (
              <div className="pinyin" lang="zh-Latn">
                {w.py}
                {!result && (
                  <button aria-label="Hide pinyin" className="icon" onClick={() => toggle(false)}>
                    <EyeOff size={18} />
                  </button>
                )}
              </div>
            ) : (
              <button className="show-py" onClick={() => toggle(true)}>
                <Eye size={17} /> Show pinyin
              </button>
            ))}
          {!writing && result && <div className="english">{w.en}</div>}
          {said && !failed && !writing && (
            <div className="feedback good little">
              <Check size={16} />
              {self ? "Speech self-checked" : "Heard " + heard}
            </div>
          )}
        </div>
        <div className="card-base">{foot()}</div>
      </article>
    </div>
  )
}
