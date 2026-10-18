/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
/**
 * FoxAPI sound engine. Everything is synthesised live with Web Audio, so the
 * soundtrack adds no audio files to the bundle and nothing for the server to
 * serve. Strictly opt-in: it stays silent until the visitor presses a play
 * control, and the music only changes when a track is clicked.
 *
 * Themes are tiny generative scores scheduled with a look-ahead clock:
 *   hero     — warm pad and shimmering bells while the light gathers
 *   claude   — warm electric-piano arpeggios
 *   gpt      — crisp pulse arpeggio over a soft four-on-the-floor
 *   gemini   — airy pad with falling glass bells
 *   deepseek — deep-sea drone, sonar pings and bubbles
 *   qwen     — pentatonic plucked strings with a wood block
 *   video    — cinematic strings, taiko hits and brass stabs
 */

export type SoundThemeId =
  | 'hero'
  | 'claude'
  | 'gpt'
  | 'gemini'
  | 'deepseek'
  | 'qwen'
  | 'video'

type Tick = (step: number, bar: number, time: number) => void

interface ThemeDefinition {
  bpm: number
  level: number
  build: (voices: Voices) => Tick
}

const midi = (note: number) => 440 * Math.pow(2, (note - 69) / 12)

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

/* ---------------------------------------------------------------- voices */
class Voices {
  private ctx: AudioContext
  private out: GainNode
  private noise: AudioBuffer

  constructor(ctx: AudioContext, out: GainNode, noise: AudioBuffer) {
    this.ctx = ctx
    this.out = out
    this.noise = noise
  }

  private env(time: number, peak: number, attack: number, decay: number) {
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(
      Math.max(peak, 0.0002),
      time + attack
    )
    gain.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay)
    gain.connect(this.out)
    return gain
  }

  private osc(
    type: OscillatorType,
    frequency: number,
    time: number,
    duration: number,
    destination: AudioNode,
    detune = 0
  ) {
    const oscillator = this.ctx.createOscillator()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, time)
    oscillator.detune.value = detune
    oscillator.connect(destination)
    oscillator.start(time)
    oscillator.stop(time + duration + 0.1)
    return oscillator
  }

  epiano(note: number, time: number, velocity = 0.5) {
    const frequency = midi(note)
    const gain = this.env(time, 0.16 * velocity, 0.005, 1.7)
    this.osc('sine', frequency, time, 1.8, gain)
    const bell = this.ctx.createGain()
    bell.gain.value = 0.22
    bell.connect(gain)
    this.osc('sine', frequency * 2, time, 0.6, bell)
    const tine = this.ctx.createGain()
    tine.gain.value = 0.06
    tine.connect(gain)
    this.osc('sine', frequency * 4.01, time, 0.25, tine)
  }

  pad(
    notes: number[],
    time: number,
    duration: number,
    level = 0.06,
    bright = 1100
  ) {
    const lowpass = this.ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.setValueAtTime(bright * 0.6, time)
    lowpass.frequency.linearRampToValueAtTime(bright, time + duration * 0.45)
    lowpass.frequency.linearRampToValueAtTime(bright * 0.7, time + duration)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(
      level,
      time + Math.min(2.2, duration * 0.35)
    )
    gain.gain.setValueAtTime(level, time + duration * 0.7)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 1.6)
    lowpass.connect(gain).connect(this.out)
    notes.forEach((note, index) => {
      for (const detune of [-8, 7]) {
        this.osc(
          index === 0 ? 'sine' : 'triangle',
          midi(note),
          time,
          duration + 1.7,
          lowpass,
          detune
        )
      }
    })
  }

  bell(note: number, time: number, velocity = 0.4) {
    const frequency = midi(note)
    const partials: readonly (readonly [number, number, number])[] = [
      [1, 1, 1.6],
      [2, 0.3, 1],
      [3.01, 0.14, 0.6],
      [4.2, 0.06, 0.35],
    ]
    for (const [ratio, amplitude, decay] of partials) {
      const gain = this.env(time, 0.09 * velocity * amplitude, 0.004, decay)
      this.osc('sine', frequency * ratio, time, decay + 0.1, gain)
    }
  }

  pluck(note: number, time: number, velocity = 0.5) {
    const frequency = midi(note)
    const lowpass = this.ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.Q.value = 2
    lowpass.frequency.setValueAtTime(5200, time)
    lowpass.frequency.exponentialRampToValueAtTime(520, time + 0.45)
    const gain = this.env(time, 0.13 * velocity, 0.003, 1.3)
    lowpass.connect(gain)
    this.osc('sawtooth', frequency, time, 1.4, lowpass)
    const sparkle = this.ctx.createGain()
    sparkle.gain.value = 0.35
    sparkle.connect(gain)
    this.osc('sine', frequency * 2, time, 0.5, sparkle)
  }

  pulse(note: number, time: number, velocity = 0.5, decay = 0.18) {
    const lowpass = this.ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.setValueAtTime(2600, time)
    lowpass.frequency.exponentialRampToValueAtTime(700, time + decay)
    const gain = this.env(time, 0.07 * velocity, 0.003, decay)
    lowpass.connect(gain)
    this.osc('square', midi(note), time, decay + 0.05, lowpass)
  }

  bass(note: number, time: number, duration = 0.5, velocity = 0.5) {
    const gain = this.env(time, 0.16 * velocity, 0.01, duration)
    this.osc('triangle', midi(note), time, duration + 0.05, gain)
  }

  kick(time: number, velocity = 0.6) {
    const gain = this.env(time, 0.5 * velocity, 0.002, 0.32)
    const oscillator = this.ctx.createOscillator()
    oscillator.frequency.setValueAtTime(140, time)
    oscillator.frequency.exponentialRampToValueAtTime(42, time + 0.12)
    oscillator.connect(gain)
    oscillator.start(time)
    oscillator.stop(time + 0.4)
  }

  noiseHit(
    time: number,
    type: BiquadFilterType,
    frequency: number,
    peak: number,
    decay: number,
    q = 0.8
  ) {
    const source = this.ctx.createBufferSource()
    source.buffer = this.noise
    const filter = this.ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = this.env(time, peak, 0.002, decay)
    source.connect(filter).connect(gain)
    source.start(time, Math.random() * 0.5)
    source.stop(time + decay + 0.05)
  }

  hat(time: number, velocity = 0.4) {
    this.noiseHit(time, 'highpass', 7200, 0.05 * velocity, 0.045)
  }

  wood(time: number, velocity = 0.5) {
    const gain = this.env(time, 0.08 * velocity, 0.001, 0.07)
    this.osc('sine', 880, time, 0.08, gain)
    const overtone = this.env(time, 0.04 * velocity, 0.001, 0.04)
    this.osc('triangle', 1760, time, 0.05, overtone)
  }

  taiko(time: number, velocity = 0.7) {
    const gain = this.env(time, 0.55 * velocity, 0.003, 0.7)
    const oscillator = this.ctx.createOscillator()
    oscillator.frequency.setValueAtTime(78, time)
    oscillator.frequency.exponentialRampToValueAtTime(44, time + 0.3)
    oscillator.connect(gain)
    oscillator.start(time)
    oscillator.stop(time + 0.8)
    this.noiseHit(time, 'lowpass', 420, 0.22 * velocity, 0.14)
  }

  brass(notes: number[], time: number, velocity = 0.5) {
    const lowpass = this.ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.setValueAtTime(400, time)
    lowpass.frequency.exponentialRampToValueAtTime(1500, time + 0.08)
    lowpass.frequency.exponentialRampToValueAtTime(600, time + 0.9)
    const gain = this.env(time, 0.06 * velocity, 0.03, 1)
    lowpass.connect(gain)
    for (const note of notes) {
      this.osc(
        'sawtooth',
        midi(note),
        time,
        1.1,
        lowpass,
        (Math.random() - 0.5) * 10
      )
    }
  }

  sonar(note: number, time: number) {
    const gain = this.env(time, 0.08, 0.004, 2.6)
    const oscillator = this.ctx.createOscillator()
    oscillator.frequency.setValueAtTime(midi(note), time)
    oscillator.frequency.exponentialRampToValueAtTime(
      midi(note) * 0.985,
      time + 2.5
    )
    oscillator.connect(gain)
    oscillator.start(time)
    oscillator.stop(time + 2.7)
  }

  bubble(time: number) {
    const gain = this.env(time, 0.03, 0.002, 0.09)
    const oscillator = this.ctx.createOscillator()
    const frequency = 500 + Math.random() * 700
    oscillator.frequency.setValueAtTime(frequency, time)
    oscillator.frequency.exponentialRampToValueAtTime(
      frequency * 2.4,
      time + 0.08
    )
    oscillator.connect(gain)
    oscillator.start(time)
    oscillator.stop(time + 0.12)
  }

  drone(notes: number[], time: number, duration: number, level = 0.05) {
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(level, time + 1.5)
    gain.gain.setValueAtTime(level, time + duration - 0.5)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 1.2)
    gain.connect(this.out)
    for (const note of notes) {
      this.osc('sine', midi(note), time, duration + 1.3, gain, -4)
      this.osc('sine', midi(note), time, duration + 1.3, gain, 5)
    }
  }
}

/* ---------------------------------------------------------------- scores */
const THEMES: Record<SoundThemeId, ThemeDefinition> = {
  hero: {
    bpm: 64,
    level: 1,
    build: (voices) => {
      const chords = [
        [48, 55, 62, 64],
        [45, 52, 60, 67],
        [41, 48, 57, 64],
        [43, 50, 59, 64],
      ]
      const shimmer = [84, 86, 88, 91, 93, 96]
      return (step, bar, time) => {
        if (step === 0 && bar % 2 === 0) {
          voices.pad(chords[(bar / 2) % 4], time, 7.2, 0.05, 1000)
        }
        if (step % 2 === 0 && Math.random() < 0.09) {
          voices.bell(pick(shimmer), time, 0.35)
        }
      }
    },
  },
  claude: {
    bpm: 84,
    level: 1,
    build: (voices) => {
      const progression = [
        [60, 64, 67, 71],
        [57, 60, 64, 67],
        [53, 57, 60, 64],
        [55, 59, 62, 65],
      ]
      const pattern = [0, 1, 2, 3, 2, 1, 2, 3]
      return (step, bar, time) => {
        const chord = progression[bar % 4]
        if (step === 0) {
          voices.pad(
            chord.map((note) => note - 12),
            time,
            2.8,
            0.035,
            900
          )
          voices.bass(chord[0] - 24, time, 1.2, 0.6)
        }
        if (step === 8) voices.bass(chord[0] - 24, time, 0.9, 0.45)
        if (step % 2 === 0) {
          const lift = step >= 8 && bar % 2 === 1 ? 12 : 0
          voices.epiano(
            chord[pattern[step / 2]] + lift,
            time,
            0.55 + Math.random() * 0.2
          )
        }
        if (step % 4 === 2) voices.hat(time, 0.25)
      }
    },
  },
  gpt: {
    bpm: 112,
    level: 0.9,
    build: (voices) => {
      const progression = [
        [57, 60, 64],
        [53, 57, 60],
        [48, 52, 55],
        [55, 59, 62],
      ]
      const arpeggio = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 2, 1, 0, 2]
      return (step, bar, time) => {
        const chord = progression[bar % 4]
        const octave = step % 8 >= 4 ? 12 : 0
        voices.pulse(
          chord[arpeggio[step]] + octave,
          time,
          step % 4 === 0 ? 0.7 : 0.45
        )
        if (step % 4 === 0) voices.kick(time, 0.5)
        if (step % 4 === 2) voices.hat(time, 0.5)
        if (step % 2 === 0) voices.bass(chord[0] - 12, time, 0.18, 0.4)
      }
    },
  },
  gemini: {
    bpm: 70,
    level: 1,
    build: (voices) => {
      const progression = [
        [53, 57, 60, 64, 67],
        [52, 55, 59, 62],
        [50, 53, 57, 60, 64],
        [48, 52, 55, 59, 62],
      ]
      const lydian = [77, 79, 81, 83, 84, 86, 88, 89, 91, 93]
      return (step, bar, time) => {
        if (step === 0) voices.pad(progression[bar % 4], time, 3.6, 0.05, 1500)
        if (step % 2 === 0 && Math.random() < 0.2) {
          voices.bell(pick(lydian), time, 0.45)
        }
        if (step === 12 && bar % 2 === 1) {
          for (const k of [0, 1, 2, 3]) {
            voices.bell(lydian[9 - k * 2], time + k * 0.09, 0.3)
          }
        }
      }
    },
  },
  deepseek: {
    bpm: 60,
    level: 1,
    build: (voices) => {
      return (step, bar, time) => {
        if (step === 0 && bar % 4 === 0) {
          voices.drone([38, 45], time, 15.5, 0.06)
        }
        if (step === 0 && bar % 2 === 0) {
          voices.pad([50, 53, 57, 60, 64], time, 7.5, 0.03, 700)
        }
        if (step === 0) voices.sonar(bar % 2 ? 81 : 74, time)
        if (step === 0 || step === 3) voices.bass(26, time, 0.35, 0.7)
        if (Math.random() < 0.05) voices.bubble(time)
      }
    },
  },
  qwen: {
    bpm: 88,
    level: 1,
    build: (voices) => {
      const pentatonic = [67, 69, 71, 74, 76, 79, 81, 83, 86]
      let index = 3
      return (step, bar, time) => {
        if (step === 0 && bar % 4 === 0) {
          voices.drone([43, 50], time, 10.5, 0.04)
        }
        if (step % 2 === 0 && Math.random() > 0.28) {
          index = Math.max(
            0,
            Math.min(pentatonic.length - 1, index + pick([-2, -1, -1, 1, 1, 2]))
          )
          voices.pluck(pentatonic[index], time, 0.5 + Math.random() * 0.3)
          if (Math.random() < 0.15) {
            voices.pluck(
              pentatonic[Math.min(pentatonic.length - 1, index + 2)],
              time + 0.11,
              0.35
            )
          }
        }
        if (step === 0 || step === 10) voices.wood(time, 0.6)
      }
    },
  },
  video: {
    bpm: 76,
    level: 1,
    build: (voices) => {
      const progression = [
        [48, 51, 55],
        [44, 48, 51],
        [51, 55, 58],
        [46, 50, 53],
      ]
      return (step, bar, time) => {
        const chord = progression[bar % 4]
        if (step === 0) {
          voices.pad([...chord, chord[0] + 12], time, 3.2, 0.05, 1300)
        }
        if (step === 0 && bar % 2 === 0) {
          voices.brass(
            chord.map((note) => note + 12),
            time,
            0.6
          )
        }
        if (step === 0 || step === 6 || step === 8) {
          voices.taiko(time, step === 0 ? 0.8 : 0.55)
        }
        if (bar % 4 === 3 && (step === 12 || step === 14)) {
          voices.taiko(time, 0.5)
        }
        if (step % 4 === 2) voices.hat(time, 0.2)
      }
    },
  },
}

/* ---------------------------------------------------------------- engine */
interface AudioGraph {
  ctx: AudioContext
  master: GainNode
  bus: GainNode
  noise: AudioBuffer
}

interface RunningTheme {
  id: SoundThemeId
  out: GainNode
  tick: Tick
  bpm: number
  step: number
  bar: number
  next: number
}

type Listener = () => void

function createImpulse(ctx: AudioContext, seconds: number, decay: number) {
  const rate = ctx.sampleRate
  const length = Math.floor(rate * seconds)
  const buffer = ctx.createBuffer(2, length, rate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay)
    }
  }
  return buffer
}

class SoundEngine {
  private graph: AudioGraph | null = null
  private running: RunningTheme | null = null
  private timer: number | null = null
  private listeners = new Set<Listener>()
  private crackleWanted = false
  private crackle: { source: AudioBufferSourceNode; gain: GainNode } | null =
    null
  enabled = false
  theme: SoundThemeId = 'hero'

  subscribe = (listener: Listener) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit() {
    this.listeners.forEach((listener) => listener())
  }

  private setup(): AudioGraph {
    if (this.graph) return this.graph
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext
    const ctx = new AudioContextClass()

    const master = ctx.createGain()
    master.gain.value = 0
    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -16
    compressor.ratio.value = 3.5
    master.connect(compressor)
    compressor.connect(ctx.destination)

    const reverb = ctx.createConvolver()
    reverb.buffer = createImpulse(ctx, 3, 2.3)
    const wet = ctx.createGain()
    wet.gain.value = 0.38
    const dry = ctx.createGain()
    dry.gain.value = 0.85
    reverb.connect(wet).connect(master)
    dry.connect(master)
    const bus = ctx.createGain()
    bus.connect(dry)
    bus.connect(reverb)

    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

    this.graph = { ctx, master, bus, noise }
    return this.graph
  }

  async enable() {
    const graph = this.setup()
    await graph.ctx.resume()
    this.enabled = true
    const now = graph.ctx.currentTime
    graph.master.gain.cancelScheduledValues(now)
    graph.master.gain.setTargetAtTime(0.85, now, 0.3)
    this.startTheme(graph, this.theme)
    if (this.crackleWanted) this.startCrackle(graph)
    if (this.timer === null) {
      this.timer = window.setInterval(() => this.schedule(), 25)
    }
    this.emit()
  }

  disable() {
    this.enabled = false
    const graph = this.graph
    if (graph) {
      const now = graph.ctx.currentTime
      graph.master.gain.cancelScheduledValues(now)
      graph.master.gain.setTargetAtTime(0, now, 0.18)
    }
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    this.stopCrackle()
    if (this.running) {
      const running = this.running
      window.setTimeout(() => running.out.disconnect(), 1500)
      this.running = null
    }
    this.emit()
  }

  toggle(): Promise<void> {
    if (this.enabled) {
      this.disable()
      return Promise.resolve()
    }
    return this.enable()
  }

  /** Switch the soundtrack; crossfades when sound is on, otherwise remembers it. */
  setTheme(id: SoundThemeId) {
    if (this.theme === id && (this.running?.id === id || !this.enabled)) return
    this.theme = id
    if (this.enabled && this.graph) this.startTheme(this.graph, id)
    this.emit()
  }

  private startTheme(graph: AudioGraph, id: SoundThemeId) {
    const now = graph.ctx.currentTime
    if (this.running) {
      const previous = this.running
      previous.out.gain.cancelScheduledValues(now)
      previous.out.gain.setTargetAtTime(0, now, 0.35)
      window.setTimeout(() => previous.out.disconnect(), 2600)
    }
    const definition = THEMES[id]
    const out = graph.ctx.createGain()
    out.gain.setValueAtTime(0.0001, now)
    out.gain.exponentialRampToValueAtTime(definition.level, now + 0.9)
    out.connect(graph.bus)
    const voices = new Voices(graph.ctx, out, graph.noise)
    this.running = {
      id,
      out,
      tick: definition.build(voices),
      bpm: definition.bpm,
      step: 0,
      bar: 0,
      next: now + 0.08,
    }
  }

  private schedule() {
    const running = this.running
    const graph = this.graph
    if (!running || !graph) return
    const horizon = graph.ctx.currentTime + 0.14
    const sixteenth = 60 / running.bpm / 4
    while (running.next < horizon) {
      if (this.crackle && Math.random() < 0.05) {
        this.pop(graph, running.next + Math.random() * 0.1)
      }
      running.tick(running.step, running.bar, running.next)
      running.next += sixteenth
      running.step++
      if (running.step === 16) {
        running.step = 0
        running.bar++
      }
    }
  }

  /** Surface noise of a spinning record, only while the turntable plays. */
  setCrackle(on: boolean) {
    if (this.crackleWanted === on) return
    this.crackleWanted = on
    if (!this.enabled || !this.graph) return
    if (on) {
      this.startCrackle(this.graph)
    } else {
      this.stopCrackle()
    }
  }

  private startCrackle(graph: AudioGraph) {
    if (this.crackle) return
    const { ctx } = graph
    const source = ctx.createBufferSource()
    source.buffer = graph.noise
    source.loop = true
    const highpass = ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 1400
    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 7000
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.011, ctx.currentTime + 0.6)
    source
      .connect(highpass)
      .connect(lowpass)
      .connect(gain)
      .connect(graph.master)
    source.start()
    this.crackle = { source, gain }
  }

  private stopCrackle() {
    const crackle = this.crackle
    const graph = this.graph
    if (!crackle || !graph) return
    this.crackle = null
    crackle.gain.gain.setTargetAtTime(0.0001, graph.ctx.currentTime, 0.15)
    window.setTimeout(() => {
      try {
        crackle.source.stop()
      } catch {
        // Already stopped.
      }
      crackle.source.disconnect()
    }, 900)
  }

  private pop(graph: AudioGraph, time: number) {
    const source = graph.ctx.createBufferSource()
    source.buffer = graph.noise
    const highpass = graph.ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 2400
    const gain = graph.ctx.createGain()
    const peak = 0.02 + Math.random() * 0.05
    gain.gain.setValueAtTime(peak, time)
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      time + 0.004 + Math.random() * 0.01
    )
    source.connect(highpass).connect(gain).connect(graph.master)
    source.start(time, Math.random() * 0.8)
    source.stop(time + 0.03)
  }

  /* ------------------------------------------------------------- effects */
  private effect(play: (voices: Voices, time: number) => void) {
    const graph = this.graph
    if (!this.enabled || !graph) return
    const out = graph.ctx.createGain()
    out.gain.value = 1
    out.connect(graph.bus)
    play(new Voices(graph.ctx, out, graph.noise), graph.ctx.currentTime + 0.01)
    window.setTimeout(() => out.disconnect(), 4000)
  }

  needleDrop() {
    this.effect((voices, time) => {
      voices.noiseHit(time, 'lowpass', 160, 0.3, 0.14)
      voices.noiseHit(time + 0.02, 'highpass', 2600, 0.05, 0.3)
    })
  }

  sparkle() {
    this.effect((voices, time) => {
      ;[88, 91, 95, 100].forEach((note, index) => {
        voices.bell(note, time + index * 0.07, 0.3)
      })
    })
  }

  burst() {
    this.effect((voices, time) => {
      voices.noiseHit(time, 'bandpass', 1800, 0.06, 0.5, 0.6)
      ;[72, 79, 84].forEach((note, index) => {
        voices.bell(note, time + index * 0.03, 0.35)
      })
    })
  }
}

/** One engine per page; it owns a single AudioContext created on first use. */
export const soundEngine = new SoundEngine()

export type { SoundEngine }
