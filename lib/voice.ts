import { grove } from "./store"
import type { Word } from "./study"

let generation = 0
let track: HTMLAudioElement | undefined
let blobURL: string | undefined
let finish: (() => void) | undefined
export function stopSound() {
  generation++
  if (track) {
    track.pause()
    track.removeAttribute("src")
    track = undefined
  }
  if (blobURL) {
    URL.revokeObjectURL(blobURL)
    blobURL = undefined
  }
  if (typeof window !== "undefined" && window.speechSynthesis?.speaking) window.speechSynthesis.cancel()
  finish?.()
  finish = undefined
}
export function playWord(w: Word, done: () => void, error: (msg: string) => void, automatic = false) {
  stopSound()
  const token = generation
  finish = done
  const same = () => token === generation
  const end = () => {
    if (same()) stopSound()
  }
  const fail = (msg: string) => {
    if (same()) {
      end()
      if (!automatic) error(msg)
    }
  }
  const audio = async (src: string) => {
    if (!same()) return
    track = new Audio(src)
    track.onended = end
    try {
      await track.play()
    } catch (e: any) {
      fail(
        e.name === "NotAllowedError"
          ? "Tap the speaker to play the recording."
          : "Can’t play this clip. Check the format or try again online.",
      )
    }
  }
  const backup = () => {
    if (w.sample !== undefined) return void audio("/audio/" + w.sample + ".mp3")
    fail("No Mandarin voice available. Install a Chinese voice or add your own recording.")
  }
  if (w.sound) {
    grove
      .audio(w.sound)
      .then((blob) => {
        if (same()) {
          blobURL = URL.createObjectURL(blob)
          void audio(blobURL)
        }
      })
      .catch(() => fail("This recording isn’t on this device. Connect to the internet to download it."))
    return
  }
  const synth = window.speechSynthesis
  if (!synth) {
    backup()
    return
  }
  const voices = synth.getVoices()
  const voice =
    voices.find((v) => /^(cmn|zh[-_](CN|Hans))/i.test(v.lang)) ||
    voices.find((v) => /^zh[-_]TW/i.test(v.lang))
  if (!voice && (voices.length || w.sample !== undefined)) {
    backup()
    return
  }
  const u = new SpeechSynthesisUtterance(w.zh)
  u.lang = voice?.lang || "zh-CN"
  if (voice) u.voice = voice
  u.rate = 0.86
  u.onend = end
  u.onerror = () => {
    if (same()) backup()
  }
  try {
    synth.speak(u)
  } catch {
    backup()
  }
  setTimeout(end, Math.min(60000, 6000 + w.zh.length * 1000))
}
export function recognize(onResult: (s: string) => void, onError: (s: string) => void) {
  stopSound()
  const Constructor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  const fallback = "Use a browser with Mandarin speech recognition or check your pronunciation yourself."
  if (!Constructor) {
    onError(fallback)
    return () => {}
  }
  let active = true
  const mic = new Constructor()
  mic.lang = "zh-CN"
  mic.continuous = false
  mic.interimResults = false
  mic.maxAlternatives = 1
  const stop = () => {
    active = false
    clearTimeout(timer)
    try {
      mic.abort()
    } catch {}
  }
  const bad = (msg: string) => {
    if (active) {
      stop()
      onError(msg)
    }
  }
  const noSpeech = "Nothing heard. Try speaking again, closer to your microphone."
  const timer = setTimeout(() => bad(noSpeech), 20000)
  mic.onerror = (e: any) => {
    const messages: Record<string, string> = {
      network: "Speech recognition needs a connection. Try again online or self-check.",
      "not-allowed": "Microphone access is off. Allow it in your browser or self-check.",
      "service-not-allowed": fallback,
      "audio-capture": "No microphone detected. Connect one or self-check.",
      "no-speech": noSpeech,
      "language-not-supported": "Mandarin recognition isn’t available. Try a self-check.",
    }
    bad(messages[e.error] || fallback)
  }
  mic.onend = () => bad(noSpeech)
  mic.onresult = (e: any) => {
    if (!active) return
    const text = Array.from(e.results, (r: any) => r[0]?.transcript || "")
      .join("")
      .trim()
    if (!text) return bad(noSpeech)
    stop()
    onResult(text)
  }
  try {
    mic.start()
  } catch {
    bad(fallback)
  }
  return stop
}
