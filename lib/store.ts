import { audioIndex, addLessonOnce } from "./kaixue"
import { initial, mapDeck, uid, type Deck, type Entry } from "./study"
export type Upload = { id: string; blob: Blob }
type Store = "entries" | "audio" | "obsolete"
function database(owner: string) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("grove-v1-" + owner, 1)
    req.onupgradeneeded = () => {
      for (const k of ["entries", "audio", "obsolete"]) req.result.createObjectStore(k)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
function read<T>(db: IDBDatabase, name: Store, id?: string) {
  return new Promise<T>((resolve, reject) => {
    const obj = db.transaction(name, "readonly").objectStore(name)
    const req = id ? obj.get(id) : obj.getAll()
    req.onsuccess = () => resolve(req.result as T)
    req.onerror = () => reject(req.error)
  })
}
function update(db: IDBDatabase, action: (store: (s: Store) => IDBObjectStore) => void) {
  return new Promise<void>((resolve, reject) => {
    const tr = db.transaction(["entries", "audio", "obsolete"], "readwrite")
    tr.oncomplete = () => resolve()
    tr.onabort = () => reject(tr.error)
    action((s) => tr.objectStore(s))
  })
}
class LoginError extends Error {}
async function request(url: string, init?: RequestInit) {
  const resp = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(init?.method === "PUT" ? 90000 : 20000),
    ...init,
  })
  if (
    resp.status === 401 ||
    resp.status === 403 ||
    resp.status === 409 ||
    resp.redirected ||
    resp.headers.get("content-type")?.includes("text/html")
  )
    throw new LoginError()
  if (!resp.ok) throw Error("Sync failed. " + resp.status)
  return resp
}
async function pull() {
  let after = "",
    user = ""
  const data: Entry[] = []
  do {
    const page = (await (await request("/api/deck?after=" + encodeURIComponent(after))).json()) as {
      user: string
      data: Entry[]
      more: string
    }
    if (!page.user || (user && user !== page.user)) throw new LoginError()
    user = page.user
    data.push(...page.data)
    after = page.more
  } while (after)
  return { user, data }
}
type Status = "Starting" | "Syncing" | "Synced" | "Offline" | "Sign in" | "Retry sync" | "Storage error"
const emptyState = { data: {} as Deck, ready: false, status: "Starting" as Status }
class StudyStore {
  private memory = emptyState
  private listeners = new Set<() => void>()
  private db!: IDBDatabase
  owner = ""
  device = ""
  private synced: Deck | undefined
  private inFlight = false
  private again = false
  private started = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private downloading = new Map<string, Promise<Blob>>()
  subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => {
      this.listeners.delete(f)
    }
  }
  snapshot = () => this.memory
  server = () => emptyState
  emit(next: Partial<typeof emptyState>) {
    this.memory = { ...this.memory, ...next }
    this.listeners.forEach((f) => f())
  }
  soundURL(id: string) {
    return "/api/sound?id=" + encodeURIComponent(id) + "&owner=" + encodeURIComponent(this.owner)
  }
  async audio(id: string): Promise<Blob> {
    const entry = await read<Upload | undefined>(this.db, "audio", id)
    if (entry) return entry.blob
    if (!this.downloading.has(id)) {
      const loading = request(this.soundURL(id))
        .then((r) => r.blob())
        .then(async (blob) => {
          await update(this.db, (s) => s("audio").put({ id, blob }, id))
          return blob
        })
        .finally(() => this.downloading.delete(id))
      this.downloading.set(id, loading)
    }
    return this.downloading.get(id)!
  }
  private async cacheSounds() {
    for (const r of Object.values(this.memory.data)) {
      if (!navigator.onLine || document.hidden) return
      if (r.kind === "word" && r.sound) await this.audio(r.sound).catch(() => null)
    }
  }
  boot = async () => {
    if (this.started) return
    this.started = true
    this.emit({ status: "Starting" })
    try {
      const owner = localStorage.getItem("grove-account")
      this.device = localStorage.getItem("grove-device") || uid()
      localStorage.setItem("grove-device", this.device)
      let first: Awaited<ReturnType<typeof pull>> | undefined
      if (!owner) first = await pull()
      this.owner = owner || first!.user
      this.db = await database(this.owner)
      const local = await read<Entry[]>(this.db, "entries")
      if (!local.length) {
        if (!first) first = await pull()
        if (this.owner !== first.user) throw new LoginError()
        local.push(
          ...(first.data.length ? [...first.data, ...addLessonOnce(mapDeck(first.data))] : initial()),
        )
        await update(this.db, (s) => local.forEach((r) => s("entries").put(r, r.id)))
      }
      localStorage.setItem("grove-account", this.owner)
      this.emit({ data: mapDeck(local), ready: true, status: "Syncing" })
      window.addEventListener("online", this.refresh)
      window.addEventListener("offline", () => this.emit({ status: "Offline" }))
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) this.refresh()
        else if (this.memory.status === "Syncing") {
          clearTimeout(this.timer)
          void this.sync(undefined, true)
        }
      })
      window.addEventListener("focus", this.refresh)
      setInterval(() => {
        if (!document.hidden) this.refresh()
      }, 45000)
      await this.sync(first)
      void this.cacheSounds()
    } catch (e) {
      this.started = false
      this.synced = undefined
      this.emit({
        status:
          e instanceof LoginError
            ? "Sign in"
            : !navigator.onLine
              ? "Offline"
              : e instanceof DOMException
                ? "Storage error"
                : "Retry sync",
      })
    }
  }
  change = async (entries: Entry[], uploads: Upload[] = []) => {
    const next = { ...this.memory.data }
    const old: string[] = []
    const records = entries.map((r) => {
      const existing = next[r.id]
      if (
        existing?.kind === "word" &&
        existing.sound &&
        (r.kind !== "word" || existing.sound !== r.sound)
      )
        old.push(existing.sound)
      const row = { ...r, at: Math.max(Date.now(), (existing?.at || 0) + 1) }
      next[r.id] = row
      return row
    })
    const before = this.memory.data
    this.emit({ data: next, status: navigator.onLine ? "Syncing" : "Offline" })
    try {
      await update(this.db, (s) => {
        records.forEach((r) => s("entries").put(r, r.id))
        uploads.forEach((a) => s("audio").put(a, a.id))
        old.forEach((id) => s("obsolete").put(id, id))
      })
      clearTimeout(this.timer)
      this.timer = setTimeout(() => void this.sync(undefined, true), 120)
    } catch (e) {
      this.emit({ status: "Storage error", data: before })
      throw Error("Couldn’t save on this device. Free some space and try again.")
    }
  }
  refresh = () => {
    if (!this.memory.ready) {
      void this.boot()
      return
    }
    void this.sync()
  }
  private async sync(first?: Awaited<ReturnType<typeof pull>>, pushOnly = false) {
    if (this.inFlight) {
      this.again = true
      return
    }
    if (!navigator.onLine) {
      this.emit({ status: "Offline" })
      return
    }
    this.inFlight = true
    try {
      // Post only changed rows after an answer. Refresh from the other
      // devices on focus, on reconnect, and periodically during study.
      const known = pushOnly && this.synced
      const remote = known ? { user: this.owner, data: [] } : first || (await pull())
      if (this.owner !== remote.user) throw new LoginError()
      const server = known || mapDeck(remote.data)
      const updates = remote.data.filter((r) => r.at > (this.memory.data[r.id]?.at ?? -1))
      if (!known) updates.push(...addLessonOnce({ ...this.memory.data, ...mapDeck(updates) }))
      if (updates.length) {
        this.emit({ data: { ...this.memory.data, ...mapDeck(updates) } })
        await update(this.db, (s) =>
          updates.forEach((r) => {
            const previous = this.synced?.[r.id]
            if (
              previous?.kind === "word" &&
              previous.sound &&
              (r.kind !== "word" || r.sound !== previous.sound)
            )
              s("audio").delete(previous.sound)
            s("entries").put(r, r.id)
          }),
        )
      }
      const changed = Object.values(this.memory.data).filter((r) => r.at > (server[r.id]?.at ?? -1))
      for (let i = 0; i < changed.length; i += 80) {
        const data = changed.slice(i, i + 80)
        for (const record of data) {
          const was = server[record.id]
          if (
            record.kind === "word" &&
            record.sound &&
            audioIndex(record.sound) < 0 &&
            (was?.kind !== "word" || record.sound !== was.sound)
          ) {
            const blob = await this.audio(record.sound)
            await request(this.soundURL(record.sound), {
              method: "PUT",
              body: blob,
              headers: { "x-grove": "1" },
            })
          }
        }
        await request("/api/deck", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-grove": "1" },
          body: JSON.stringify({ owner: this.owner, data }),
        })
        Object.assign(server, mapDeck(data))
      }
      this.synced = server
      const obsolete = await read<string[]>(this.db, "obsolete")
      if (!this.again)
        for (const id of obsolete) {
          if (Object.values(this.memory.data).some((r) => r.kind === "word" && r.sound === id)) continue
          if (audioIndex(id) < 0)
            await request(this.soundURL(id), { method: "DELETE", headers: { "x-grove": "1" } })
          await update(this.db, (s) => {
            s("audio").delete(id)
            s("obsolete").delete(id)
          })
        }
      this.emit({ status: this.again ? "Syncing" : "Synced" })
      if (updates.some((r) => r.kind === "word" && r.sound)) void this.cacheSounds()
    } catch (e) {
      this.synced = undefined
      this.emit({
        status: e instanceof LoginError ? "Sign in" : navigator.onLine ? "Retry sync" : "Offline",
      })
    } finally {
      this.inFlight = false
      if (this.again) {
        this.again = false
        this.refresh()
      }
    }
  }
}
export const grove = new StudyStore()
