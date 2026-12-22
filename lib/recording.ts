// Audio stays in memory on the device until the user saves the individual clips.
export type Cut = { start: number; end: number }
export type Recording = {
  file: File
  rate: number
  samples: Float32Array
  parts: Cut[]
  gap: number
  first?: number
  edits: Record<number, { start: string; end: string }>
}

export function detectSpeech(samples: Float32Array, rate: number, pause = 0.35): Cut[] {
  const frame = Math.round(rate / 100)
  const frames = Math.ceil(samples.length / frame)
  if (!frames) return []
  const level = new Float32Array(frames)
  for (let i = 0; i < frames; i++) {
    let sum = 0
    const limit = Math.min(samples.length, (i + 1) * frame)
    for (let j = i * frame; j < limit; j++) sum += samples[j] * samples[j]
    level[i] = 10 * Math.log10(1e-12 + sum / (limit - i * frame))
  }
  const sorted = level.slice().sort()
  const loud = sorted[Math.floor(frames * 0.96)],
    quiet = sorted[Math.floor(frames * 0.2)]
  const threshold = Math.min(loud - 12, Math.max(-54, loud - 30, quiet + 10))
  // Reject isolated clicks before measuring the pauses separating spoken words.
  const runs: { start: number; end: number; count: number }[] = []
  for (let i = 0; i < frames; i++) {
    if (level[i] < threshold || level[i] < -65) continue
    const prev = runs.at(-1)
    if (prev && i - prev.end <= 7) {
      prev.end = i + 1
      prev.count++
    } else runs.push({ start: i, end: i + 1, count: 1 })
  }
  const spans: Cut[] = []
  for (const run of runs) {
    if (run.count < 8) continue
    const prev = spans.at(-1)
    if (prev && run.start - prev.end < Math.round(pause * 100)) prev.end = run.end
    else spans.push({ start: run.start, end: run.end })
  }
  // Keep consonants and the ends of tones. Never share samples between cuts.
  return spans.map((span, i) => {
    const before = i ? Math.floor((span.start + spans[i - 1].end) / 2) : 0
    const after =
      i + 1 < spans.length
        ? Math.floor((span.end + spans[i + 1].start) / 2)
        : Math.floor((samples.length * 100) / rate)
    return { start: Math.max(before, span.start - 10) / 100, end: Math.min(after, span.end + 13) / 100 }
  })
}

export async function decodeRecording(file: File): Promise<Recording> {
  if (!file.size || file.size > 32 * 1024 * 1024) throw Error("Choose a recording of up to 32 MB.")
  let audio: AudioBuffer
  try {
    const context = new OfflineAudioContext(1, 1, 24000)
    audio = await context.decodeAudioData(await file.arrayBuffer())
  } catch {
    throw Error("This browser couldn’t open the recording. Try an MP3 or WAV file.")
  }
  if (audio.duration > 1200) throw Error("Choose a chapter track up to 20 minutes long.")
  const samples = audio.getChannelData(0)
  if (audio.numberOfChannels > 1) {
    const right = audio.getChannelData(1)
    for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] + right[i]) * 0.5
  }
  return {
    file,
    samples,
    rate: audio.sampleRate,
    parts: detectSpeech(samples, audio.sampleRate),
    gap: 0.35,
    edits: {},
  }
}

export function firstClip(parts: Cut[], count: number) {
  if (!count || parts.length <= count || count < 2) return 0
  // Spoken headings are often longer than the subsequent vocabulary. This
  // is only a suggested offset, visible and adjustable before import.
  const lengths = parts
    .slice(1)
    .map((c) => c.end - c.start)
    .sort((a, b) => a - b)
  const typical = lengths[Math.floor(lengths.length / 2)]
  return parts[0].end - parts[0].start > typical * 1.55 ? 1 : 0
}

export function planClips(track: Recording, count: number) {
  const first = track.first ?? firstClip(track.parts, count)
  const cuts = Array.from({ length: count }, (_, i) => {
    const part = track.parts[first + i]
    const edit = track.edits[i]
    return (
      edit ||
      (part ? { start: part.start.toFixed(2), end: part.end.toFixed(2) } : { start: "", end: "" })
    )
  })
  const duration = track.samples.length / track.rate
  const ranges = cuts.map((c) => ({
    start: c.start === "" ? NaN : Number(c.start),
    end: c.end === "" ? NaN : Number(c.end),
  }))
  const errors = ranges.map(({ start, end }, i) => {
    if (!Number.isFinite(start + end) || start < 0 || end > duration + 0.00001 || end - start < 0.08)
      return "Check start and end times."
    if (i > 0 && start < ranges[i - 1].end) return "Clips overlap. Adjust the times."
    if ((end - start) * track.rate * 2 + 46 > 12 * 1024 * 1024)
      return "Shorten this clip to under 12 MB."
    return ""
  })
  return { first, cuts, ranges, errors }
}

export function makeClip(track: Pick<Recording, "samples" | "rate">, { start, end }: Cut, name: string) {
  const { rate, samples } = track
  const from = Math.round(start * rate),
    to = Math.min(samples.length, Math.round(end * rate))
  if (!Number.isFinite(from + to) || from < 0 || to <= from) throw Error("Check the clip times.")
  const n = to - from
  const buffer = new ArrayBuffer(44 + 2 * n)
  const view = new DataView(buffer)
  const text = (index: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(index + i, s.charCodeAt(i))
  }
  text(0, "RIFF")
  view.setUint32(4, 36 + 2 * n, true)
  text(8, "WAVEfmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, "data")
  view.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, Math.min(i, n - i - 1) / (0.005 * rate))
    const sample = Math.max(-1, Math.min(1, samples[from + i])) * fade
    view.setInt16(44 + 2 * i, Math.round(sample * 32767), true)
  }
  return new File([buffer], name + ".wav", { type: "audio/wav" })
}
