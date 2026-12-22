"use client"
import { useState, useMemo, useRef } from "react"
import { Upload, Check, FileAudio, Plus, Trash2, X, Download, FileText, AudioLines } from "lucide-react"
import type { Word, Chapter, Entry } from "@/lib/study"
import { autoPy, uid, charKey, remove } from "@/lib/study"
import { asAudio, accept, parseTable, validate, type Row } from "@/lib/importer"
import { grove, type Upload as FileData } from "@/lib/store"
import { Modal, Select, Speak } from "./ui"
import { TrackPicker } from "./recording"
import { type Recording, planClips, makeClip } from "@/lib/recording"
export function Editor({
  chapters,
  words,
  chapter,
  word,
  close,
  saved,
  notify,
}: {
  chapters: Chapter[]
  words: Word[]
  chapter?: Chapter
  word?: Word
  close: () => void
  saved: (id: string, items: Entry[], files: FileData[], note: string) => Promise<void>
  notify: (s: string) => void
}) {
  const [tab, selectTab] = useState<"one" | "bulk">("one")
  const [dest, setDest] = useState(word?.chapter || chapter?.id || "new")
  const [name, setName] = useState("")
  const [zh, setZh] = useState(word?.zh || "")
  const [en, setEn] = useState(word?.en || "")
  const [py, setPy] = useState(word?.py || "")
  const [clip, setClip] = useState<File>()
  const [removeOld, clear] = useState(false)
  const [raw, setRaw] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [oneTrack, singleTrack] = useState(false)
  const [track, setTrack] = useState<Recording>()
  const [existingList, useExisting] = useState(false)
  const [replaceOK, confirmReplace] = useState(false)
  const chapterWords = useMemo(() => words.filter((w) => w.chapter === dest), [words, dest])
  const attach = tab === "bulk" && oneTrack && existingList && chapterWords.length > 0
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [deleting, deletion] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const parsed = useMemo(() => {
    try {
      return {
        rows: parseTable(raw, oneTrack ? [] : files, chapterWords, oneTrack),
        problem: "",
      }
    } catch (e: any) {
      return { rows: [] as Row[], problem: String(e.message) }
    }
  }, [raw, files, chapterWords, oneTrack])
  const valid = parsed.rows.filter((r) => !r.problem && !r.duplicate)
  const used = new Set(valid.filter((r) => r.file).map((r) => r.file!.name))
  const problems = parsed.rows.filter((r) => r.problem && !r.duplicate)
  const targets = attach ? chapterWords : parsed.rows
  const alignment = useMemo(
    () => (track ? planClips(track, targets.length) : undefined),
    [track, targets.length],
  )
  const replacing = attach ? chapterWords.filter((w) => w.sound).length : 0
  const unavailable =
    (!attach && (!valid.length || !!problems.length || !!parsed.problem)) ||
    (oneTrack && (!track || !alignment || alignment.errors.some(Boolean))) ||
    (replacing > 0 && !replaceOK)
  function matched(i: number, hanzi: string) {
    if (!track || !alignment || alignment.errors[i]) throw Error("Check the recording and clip times.")
    return makeClip(
      track,
      alignment.ranges[i],
      String(i + 1).padStart(2, "0") + "-" + hanzi.slice(0, 20).replace(/[^\p{Script=Han}]/gu, ""),
    )
  }
  const reset = word && charKey(word.zh) !== charKey(zh)
  const existing = word?.sound && !removeOld && !clip && !reset
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setError("")
    setBusy(true)
    try {
      const id = dest === "new" ? uid() : dest
      const changes: Entry[] = []
      const uploads: FileData[] = []
      if (dest === "new") {
        if (!name.trim()) throw Error("Name your chapter first.")
        if (chapters.some((c) => c.title.toLowerCase() === name.trim().toLowerCase()))
          throw Error("Choose a different chapter name.")
        changes.push({ kind: "chapter", title: name.trim(), id, order: Date.now(), at: 0 })
      }
      const create = (z: string, english: string, p: string, f?: File) => {
        const keep = word && !reset
        const next: Word = {
          kind: "word",
          id: word?.id || uid(),
          at: 0,
          chapter: id,
          zh: z.trim(),
          en: english.trim(),
          py: p.trim() || autoPy(z),
          order: word?.order ?? Date.now() + changes.length,
          step: keep ? word.step : 0,
          lastTry: keep ? word.lastTry : 0,
          review: keep ? word.review : undefined,
          starred: word?.starred,
          sample: keep ? word.sample : undefined,
        }
        if (f) {
          const key = uid()
          uploads.push({ id: key, blob: asAudio(f) })
          next.sound = key
          next.filename = f.name
        } else if (existing) {
          next.sound = word!.sound
          next.filename = word!.filename
        }
        changes.push(next)
      }
      if (tab === "one") {
        const problem = validate(zh, en, py)
        if (problem) throw Error(problem)
        if (
          words.some(
            (w) =>
              w.id !== word?.id &&
              w.chapter === id &&
              charKey(w.zh) === charKey(zh) &&
              w.en.trim().toLowerCase() === en.trim().toLowerCase(),
          )
        )
          throw Error("This word and meaning are already in the chapter.")
        create(zh, en, py, clip)
      } else {
        if (unavailable) throw Error("Check your vocabulary list and recording first.")
        if (attach) {
          chapterWords.forEach((w, i) => {
            const key = uid(),
              f = matched(i, w.zh)
            uploads.push({ id: key, blob: asAudio(f) })
            changes.push({ ...w, sound: key, filename: f.name })
          })
        } else {
          // Preserve row positions even when a duplicate is excluded.
          parsed.rows.forEach((r, i) => {
            if (!r.duplicate) create(r.zh, r.en, r.py, oneTrack ? matched(i, r.zh) : r.file)
          })
        }
      }
      const msg = attach
        ? "Chapter audio saved"
        : word
          ? "Changes saved"
          : tab === "one"
            ? "Word added"
            : valid.length + " " + (valid.length === 1 ? "word" : "words") + " added"
      await saved(id, changes, uploads, msg)
    } catch (e: any) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <Modal
      title={word ? "Edit word" : "Add words"}
      close={() => {
        if (!busy) close()
      }}
      large={tab === "bulk"}
    >
      {deleting && word ? (
        <>
          <p>
            Remove <b lang="zh-CN">{word.zh}</b> and both of its review histories? This cannot be undone.
          </p>
          <div className="row end gap">
            <button className="secondary" onClick={() => deletion(false)}>
              Cancel
            </button>
            <button
              className="danger"
              onClick={async () => {
                try {
                  await grove.change([remove(word.id)])
                  notify("Word deleted")
                  close()
                } catch (e: any) {
                  notify(e.message)
                }
              }}
            >
              Delete word
            </button>
          </div>
        </>
      ) : (
        <form ref={form} className="editor" onSubmit={save}>
          {!word && (
            <div className="editor-tabs">
              <button
                type="button"
                className={tab === "one" ? "selected" : ""}
                onClick={() => {
                  selectTab("one")
                  setError("")
                }}
              >
                <Plus />
                Single word
              </button>
              <button
                type="button"
                className={tab === "bulk" ? "selected" : ""}
                onClick={() => {
                  selectTab("bulk")
                  setError("")
                }}
              >
                <Upload />
                Bulk import
              </button>
            </div>
          )}
          <label>
            Chapter
            <Select
              value={dest}
              onChange={(e) => {
                setDest(e.target.value)
                useExisting(false)
                confirmReplace(false)
              }}
            >
              {chapters.map((c, i) => (
                <option key={c.id} value={c.id}>
                  {i + 1}. {c.title}
                </option>
              ))}
              <option value="new">+ New chapter</option>
            </Select>
          </label>
          {dest === "new" && (
            <label>
              New chapter name
              <input
                value={name}
                placeholder="Food & drink"
                maxLength={80}
                required
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          {tab === "one" ? (
            <>
              <div className="pair">
                <label>
                  Chinese
                  <input
                    required
                    value={zh}
                    placeholder="你好"
                    lang="zh-CN"
                    maxLength={300}
                    autoComplete="off"
                    onChange={(e) => {
                      setZh(e.target.value)
                      if (word?.zh !== e.target.value) setPy("")
                    }}
                  />
                </label>
                <label>
                  Pinyin <small>Optional</small>
                  <input
                    value={py}
                    placeholder={zh ? autoPy(zh) : "Auto-fill"}
                    maxLength={1400}
                    onChange={(e) => setPy(e.target.value)}
                  />
                </label>
              </div>
              <label>
                English meaning
                <input
                  required
                  value={en}
                  placeholder="Hello"
                  maxLength={500}
                  onChange={(e) => setEn(e.target.value)}
                />
              </label>
              <div>
                <div className="field-label">
                  Pronunciation <small>Optional</small>
                </div>
                {clip || existing ? (
                  <div className="row gap clip">
                    {existing ? <Speak word={word!} mini notify={notify} /> : <FileAudio />}
                    <span>{clip?.name || word?.filename || "Recording"}</span>
                    <button
                      type="button"
                      className="icon"
                      onClick={() => {
                        setClip(undefined)
                        clear(true)
                      }}
                      title="Remove recording"
                    >
                      <X />
                    </button>
                  </div>
                ) : (
                  <label className="file">
                    <AudioLines />
                    Choose audio file
                    <input type="file" accept={accept} onChange={(e) => setClip(e.target.files?.[0])} />
                  </label>
                )}
                <div className="hint">
                  MP3, WAV, M4A and more, up to 12 MB. Leave blank to use a Mandarin voice.
                </div>
              </div>
              {reset && (
                <div className="warning">
                  Changing the characters restarts all six steps and removes the old recording.
                </div>
              )}
            </>
          ) : (
            <>
              <div className="audio-mode" role="group" aria-label="Audio format">
                <button type="button" aria-pressed={!oneTrack} onClick={() => singleTrack(false)}>
                  Individual files
                </button>
                <button type="button" aria-pressed={oneTrack} onClick={() => singleTrack(true)}>
                  Chapter recording
                </button>
              </div>
              {oneTrack && chapterWords.length > 0 && (
                <label className="checkrow">
                  <input
                    type="checkbox"
                    checked={attach}
                    onChange={(e) => {
                      useExisting(e.target.checked)
                      confirmReplace(false)
                    }}
                  />
                  Use the {chapterWords.length} {chapterWords.length === 1 ? "word" : "words"} already in
                  this chapter
                </label>
              )}
              {!attach && (
                <>
                  <p className="hint intro">
                    Import a CSV or tab-separated file, or paste spreadsheet rows. Use simplified Chinese
                    and English in recording order. Pinyin is optional.
                  </p>
                  <div className="row gap file-row">
                    <label className="file">
                      <FileText />
                      Choose list
                      <input
                        type="file"
                        accept=".csv,.tsv,.txt,text/csv,text/plain"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (file) {
                            if (file.size > 4 * 1024 * 1024) {
                              setError("Please use a file smaller than 4 MB.")
                              return
                            }
                            setRaw(await file.text())
                            setError("")
                          }
                        }}
                      />
                    </label>
                    <a className="link" download="hanzi-template.csv" href="/hanzi-template.csv">
                      <Download />
                      Template
                    </a>
                  </div>
                  <label>
                    Vocabulary
                    <textarea
                      rows={4}
                      value={raw}
                      placeholder={
                        "Chinese,English,Pinyin,Audio\n你好,Hello,nǐ hǎo,hello.mp3\n再见,Goodbye,,"
                      }
                      onChange={(e) => {
                        setRaw(e.target.value)
                        setError("")
                      }}
                    />
                  </label>
                </>
              )}
              {oneTrack ? (
                <>
                  <TrackPicker
                    track={track}
                    set={(t) => {
                      setTrack(t)
                      if (t?.file !== track?.file) confirmReplace(false)
                    }}
                    rows={targets}
                    alignment={alignment}
                  />
                  {replacing > 0 && (
                    <label className="checkrow">
                      <input
                        type="checkbox"
                        checked={replaceOK}
                        onChange={(e) => confirmReplace(e.target.checked)}
                      />
                      Replace {replacing} existing recording{replacing === 1 ? "" : "s"} and keep study
                      progress
                    </label>
                  )}
                </>
              ) : (
                <>
                  <label className="file">
                    <AudioLines />
                    {files.length ? files.length + " audio files · Change" : "Choose audio files"}
                    <input
                      type="file"
                      multiple
                      accept={accept}
                      onChange={(e) => setFiles(Array.from(e.target.files || []))}
                    />
                  </label>
                  <div className="hint">
                    Match each recording by filename in the Audio column or name it after the characters,
                    like 你好.mp3. Up to 12 MB each.
                  </div>
                </>
              )}
              {!attach &&
                raw.trim() &&
                (!oneTrack || !track || problems.length > 0 || !!parsed.problem || !valid.length) && (
                  <div className="preview">
                    <b>
                      {valid.length} ready
                      {!oneTrack && " · " + valid.filter((r) => r.file).length + " with audio"}
                    </b>
                    {parsed.rows.some((r) => r.duplicate) && (
                      <p className="hint">
                        Skipping {parsed.rows.filter((r) => r.duplicate).length} duplicate rows.
                      </p>
                    )}
                    {!oneTrack && files.length > used.size && (
                      <p className="warning">
                        {files.length - used.size} unmatched audio file(s) will be skipped.
                      </p>
                    )}
                    {parsed.problem && <p className="error">{parsed.problem}</p>}
                    {problems.slice(0, 4).map((r) => (
                      <div className="error" key={r.index}>
                        Row {r.index} · {r.problem}
                      </div>
                    ))}
                    {valid.slice(0, 30).map((r) => (
                      <div key={r.index} className="preview-line">
                        <span lang="zh-CN">{r.zh}</span>
                        <span>{r.en}</span>
                        <span>{r.py}</span>
                        {r.file ? <FileAudio size={18} /> : <span />}
                      </div>
                    ))}
                    {valid.length > 30 && <div className="hint">And {valid.length - 30} more…</div>}
                  </div>
                )}
            </>
          )}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <div className="row gap editor-actions">
            {word && (
              <button
                type="button"
                className="icon red"
                title="Delete word"
                aria-label="Delete word"
                onClick={() => deletion(true)}
              >
                <Trash2 />
              </button>
            )}
            <button
              type="submit"
              disabled={busy || (tab === "bulk" && unavailable)}
              className="primary full"
            >
              {busy ? (
                "Saving…"
              ) : word ? (
                <>
                  <Check />
                  Save changes
                </>
              ) : attach ? (
                <>
                  <AudioLines />
                  Save chapter audio
                </>
              ) : tab === "bulk" ? (
                <>
                  <Upload />
                  Import {valid.length || ""} {valid.length === 1 ? "word" : "words"}
                </>
              ) : (
                <>
                  <Plus />
                  Add word
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
