"use client"
import { useState, useRef, useEffect } from "react"
import { AudioLines, Volume2, Square, RotateCcw, X } from "lucide-react"
import { type Recording, decodeRecording, detectSpeech, planClips, makeClip } from "@/lib/recording"
import { accept } from "@/lib/importer"
import { stopSound } from "@/lib/voice"
import { Select } from "./ui"

export function TrackPicker({
  track,
  set,
  rows,
  alignment,
}: {
  track?: Recording
  set: (next?: Recording) => void
  rows: { zh: string; en: string; duplicate?: boolean }[]
  alignment?: ReturnType<typeof planClips>
}) {
  const [problem, issue] = useState("")
  const [loading, wait] = useState(false)
  const [playing, play] = useState(-1)
  const audio = useRef<HTMLAudioElement | null>(null)
  const generation = useRef(0)
  const player = useRef<HTMLAudioElement>(null)
  function stop() {
    const a = audio.current
    if (a) {
      a.pause()
      URL.revokeObjectURL(a.src)
      audio.current = null
    }
    play(-1)
  }
  useEffect(() => {
    const media = player.current
    if (media && track) media.src = URL.createObjectURL(track.file)
    return () => {
      if (media) {
        media.pause()
        URL.revokeObjectURL(media.src)
      }
      stop()
    }
  }, [track?.file])
  useEffect(
    () => () => {
      generation.current++
    },
    [],
  )
  async function choose(file: File) {
    issue("")
    wait(true)
    const job = ++generation.current
    try {
      const result = await decodeRecording(file)
      if (job === generation.current) set(result)
    } catch (e: any) {
      if (job === generation.current) issue(e.message)
    } finally {
      if (job === generation.current) wait(false)
    }
  }
  function preview(index: number) {
    if (!track || !alignment) return
    const same = playing === index
    stop()
    stopSound()
    player.current?.pause()
    if (same) return
    const file = makeClip(track, alignment.ranges[index], "preview")
    const a = new Audio(URL.createObjectURL(file))
    audio.current = a
    play(index)
    a.onended = () => {
      if (audio.current === a) stop()
    }
    a.play().catch(() => {
      if (audio.current === a) {
        stop()
        issue("Couldn’t play this clip. Check the start and end times.")
      }
    })
  }
  function edit(i: number, key: "start" | "end", value: string) {
    if (!track || !alignment) return
    stop()
    set({ ...track, edits: { ...track.edits, [i]: { ...alignment.cuts[i], [key]: value } } })
  }
  const mismatch = alignment?.errors.some(Boolean)
  return (
    <div className="track">
      {!track || !alignment ? (
        <>
          <label className="file">
            <AudioLines />
            {loading ? "Finding pauses…" : "Choose chapter recording"}
            <input
              type="file"
              disabled={loading}
              accept={accept}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void choose(file)
                e.target.value = ""
              }}
            />
          </label>
          <p className="hint">
            Use one file with pauses between words, up to 32 MB and 20 minutes. Keep the list in
            recording order.
          </p>
        </>
      ) : (
        <>
          <div className="row between">
            <div className="truncate">{track.file.name}</div>
            <button
              type="button"
              className="icon"
              aria-label="Remove chapter recording"
              onClick={() => {
                set(undefined)
                issue("")
              }}
            >
              <X />
            </button>
          </div>
          <audio
            ref={player}
            controls
            preload="metadata"
            aria-label="Full chapter audio"
            onPlay={() => {
              stop()
              stopSound()
            }}
          />
          <div className="track-stats">
            <b>
              {track.parts.length} {track.parts.length === 1 ? "clip" : "clips"} detected · {rows.length}{" "}
              {rows.length === 1 ? "word" : "words"}
            </b>
            {alignment.first > 0 && (
              <span>
                Skipping {alignment.first} opening clip{alignment.first === 1 ? "" : "s"}
              </span>
            )}
          </div>
          <div className="pair">
            <label>
              First word starts at
              <Select
                disabled={!track.parts.length}
                value={alignment.first}
                onChange={(e) => {
                  stop()
                  set({ ...track, first: +e.target.value, edits: {} })
                }}
              >
                {track.parts.map((p, i) => (
                  <option key={i} value={i}>
                    Clip {i + 1} · {p.start.toFixed(2)}s
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Minimum pause
              <Select
                value={track.gap}
                onChange={(e) => {
                  const gap = +e.target.value
                  stop()
                  set({
                    ...track,
                    first: undefined,
                    edits: {},
                    gap,
                    parts: detectSpeech(track.samples, track.rate, gap),
                  })
                }}
              >
                {[0.15, 0.23, 0.35, 0.5, 0.7, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} sec{n === 0.35 ? " · Default" : ""}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          {rows.length > 0 ? (
            <>
              <p className="hint">
                {mismatch
                  ? "Try a shorter pause or set the missing times below."
                  : "Listen to the first and last clips to check the alignment. Adjust times in seconds if needed."}{" "}
                {Object.keys(track.edits).length > 0 && "Changing either menu resets the edits."}
              </p>
              {track.parts.length - alignment.first > rows.length && (
                <p className="hint">The extra clips at the end will be skipped.</p>
              )}
              <div className="align-list" role="group" aria-label="Preview word clips">
                <div className="track-row track-head">
                  <span />
                  <span>Word</span>
                  <span>Start (s)</span>
                  <span>End (s)</span>
                </div>
                {rows.map((row, i) => (
                  <div key={i}>
                    <div className="track-row">
                      <button
                        type="button"
                        className="speak mini"
                        aria-label={playing === i ? "Stop preview" : "Preview " + row.zh}
                        disabled={!!alignment.errors[i]}
                        onClick={() => preview(i)}
                      >
                        {playing === i ? <Square /> : <Volume2 />}
                      </button>
                      <div className="track-meaning">
                        <span lang="zh-CN">{row.zh}</span>
                        <small>{row.duplicate ? "Duplicate · skip" : row.en}</small>
                      </div>
                      {(["start", "end"] as const).map((key) => (
                        <input
                          key={key}
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          aria-label={row.zh + " " + key + " seconds"}
                          value={alignment.cuts[i][key]}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.preventDefault()
                          }}
                          onChange={(e) => edit(i, key, e.target.value)}
                        />
                      ))}
                    </div>
                    {alignment.errors[i] && <div className="error">{alignment.errors[i]}</div>}
                  </div>
                ))}
              </div>
              {!!Object.keys(track.edits).length && (
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    stop()
                    set({ ...track, edits: {} })
                  }}
                >
                  <RotateCcw />
                  Reset clip times
                </button>
              )}
            </>
          ) : (
            <p className="hint">Add a word list to match each row to a clip.</p>
          )}
        </>
      )}
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}
