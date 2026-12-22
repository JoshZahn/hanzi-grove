"use client"
import { useState, useEffect, useRef, type ReactNode } from "react"
import { Volume2, Volume1, X, Check, ChevronDown } from "lucide-react"
import type { Word } from "@/lib/study"
import { playWord, stopSound } from "@/lib/voice"
export function Speak({
  word,
  auto = false,
  mini = false,
  notify,
  disabled = false,
}: {
  word: Word
  auto?: boolean
  mini?: boolean
  notify: (s: string) => void
  disabled?: boolean
}) {
  const [playing, set] = useState(false)
  const playingRef = useRef(false)
  function go(automatic = false) {
    stopSound()
    playingRef.current = true
    set(true)
    playWord(
      word,
      () => {
        playingRef.current = false
        set(false)
      },
      notify,
      automatic,
    )
  }
  useEffect(() => {
    const t = auto ? setTimeout(() => go(true), 240) : undefined
    return () => {
      clearTimeout(t)
      if (playingRef.current) stopSound()
    }
  }, [word.id, word.sound, auto])
  return (
    <button
      type="button"
      className={"speak " + (mini ? "mini " : "") + (playing ? "playing" : "")}
      title={playing ? "Stop audio" : "Play pronunciation"}
      aria-label={playing ? "Stop audio" : "Play pronunciation"}
      disabled={disabled}
      onClick={() => (playing ? stopSound() : go())}
    >
      {playing ? <Volume1 /> : <Volume2 />}
    </button>
  )
}
export function Modal({
  title,
  children,
  close,
  large = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  large?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    const last = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      el.close()
      document.body.style.overflow = last
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={large ? "large" : ""}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-inner">
        <div className="row between modal-header">
          <h2 id="dialog-title">{title}</h2>
          <button type="button" aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Switch({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => set(!on)}
      className={"switch" + (on ? " on" : "")}
    >
      <span>{on && <Check size={13} />}</span>
    </button>
  )
}
export function Select({ children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="selector">
      <select {...props}>{children}</select>
      <ChevronDown size={18} />
    </div>
  )
}
export function DateLabel({ when }: { when: number }) {
  const diff = new Date(when)
  const today = new Date()
  today.setHours(23, 59, 59, 999)
  if (+diff <= +today) return <>Due now</>
  today.setDate(today.getDate() + 1)
  if (+diff <= +today) return <>Tomorrow</>
  return (
    <>
      {diff.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: diff.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
      })}
    </>
  )
}
