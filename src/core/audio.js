import { clamp, abs } from './kit.js'
export class Sound {
  constructor() {
    this.volume = 0.46
    this.muted = false
    this.beat = 0
    this.foot = 0
    this.horn = 0
  }
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume()
      return
    }
    if (!window.AudioContext) return
    this.ctx = new AudioContext()
    const c = this.ctx
    this.mix = c.createGain()
    this.mix.gain.value = this.muted ? 0 : this.volume
    this.underwaterFilter = c.createBiquadFilter()
    this.underwaterFilter.type = 'lowpass'
    this.underwaterFilter.frequency.value = 18000
    this.mix.connect(this.underwaterFilter).connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const a = this.noise.getChannelData(0)
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1
    this.wind = this.loop('noise')
    this.engine = this.loop('sawtooth')
  }
  loop(type) {
    const c = this.ctx,
      filter = c.createBiquadFilter(),
      gain = c.createGain()
    const osc = type === 'noise' ? c.createBufferSource() : c.createOscillator()
    if (osc.frequency) osc.type = type
    else {
      osc.buffer = this.noise
      osc.loop = true
    }
    gain.gain.value = 0
    osc.connect(filter).connect(gain).connect(this.mix)
    osc.start()
    return { gain: gain.gain, osc, filter: filter.frequency }
  }
  tone(freq, end, len, amp = 0.15, type = 'sine', delay = 0) {
    if (!this.ctx || this.muted) return
    const c = this.ctx,
      t = c.currentTime + delay,
      env = c.createGain(),
      n = type === 'noise'
    const src = n ? c.createBufferSource() : c.createOscillator(),
      filter = c.createBiquadFilter()
    if (n) {
      src.buffer = this.noise
      filter.type = 'bandpass'
    } else src.type = type
    const f = n ? filter.frequency : src.frequency
    f.setValueAtTime(freq, t)
    f.exponentialRampToValueAtTime(end, t + len)
    filter.frequency.value = n ? freq : 3400
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(amp, t + 0.008)
    env.gain.exponentialRampToValueAtTime(0.0001, t + len)
    src.connect(filter).connect(env).connect(this.mix)
    src.start(t)
    src.stop(t + len + 0.02)
  }
  play(name) {
    if (name === 'pip')
      for (let i = 0; i < 4; i++) this.tone(536 + (i % 3) * 94, 870, 0.095, 0.085, 'triangle', i * 0.094)
    if (name === 'rail') for (let f of [220, 277, 326]) this.tone(f, f * 0.94, 1.86, 0.119, 'sawtooth')
    if (name === 'slash') this.tone(740, 5420, 0.254, 0.84, 'noise')
    if (name === 'clang' || name === 'parry')
      for (let f of [874, 1224, 2567]) this.tone(f, f * 0.87, name === 'parry' ? 0.73 : 0.34, 0.19)
    if (name === 'burst' || name === 'hit') {
      this.tone(170, 29, 0.61, 0.57, 'triangle')
      this.tone(1800, 65, 0.54, 0.72, 'noise')
    }
    if (name === 'clear')
      for (let [i, f] of [430, 645, 860].entries()) this.tone(f, f, 0.56, 0.16, 'sine', i * 0.136)
    if (name === 'thunder') {
      this.tone(110, 32, 2.4, 0.48, 'noise')
      this.tone(68, 28, 1.9, 0.36, 'triangle', 0.18)
    }
    if (name === 'repair')
      for (let [i, f] of [340, 510, 680].entries()) this.tone(f, f * 1.05, 0.22, 0.12, 'triangle', i * 0.08)
    if (name === 'creak') {
      this.tone(180, 125, 0.42, 0.14, 'sawtooth')
      this.tone(240, 165, 0.35, 0.08, 'noise', 0.05)
    }
    if (name === 'latch') {
      this.tone(520, 740, 0.12, 0.14, 'triangle')
      this.tone(880, 1240, 0.22, 0.12, 'sine', 0.08)
    }
    if (name === 'eat') {
      this.tone(320, 190, 0.1, 0.14, 'noise')
      this.tone(480, 720, 0.24, 0.12, 'sine', 0.1)
    }
    if (name === 'bell') {
      this.tone(988, 980, 1.35, 0.18, 'sine')
      this.tone(1976, 1960, 0.9, 0.08, 'triangle', 0.02)
      this.tone(988, 980, 1.1, 0.14, 'sine', 0.45)
    }
    if (name === 'cricket') {
      for (let i = 0; i < 3; i++) this.tone(4200, 4400, 0.06, 0.025, 'sine', i * 0.09)
    }
    if (name === 'howl') {
      this.tone(290, 420, 0.9, 0.06, 'sine')
      this.tone(420, 260, 1.2, 0.05, 'sine', 0.85)
    }
    if (name === 'bird') {
      this.tone(1680, 2380, 0.12, 0.035, 'sine')
      this.tone(2120, 1520, 0.14, 0.03, 'sine', 0.16)
    }
  }
  update(dt, a, boss, water, wet, paused, underwater = false) {
    if (!this.ctx) return
    const t = this.ctx.currentTime,
      v = abs(a.speed),
      motor = ['bike', 'car'].includes(a.mount)
    this.mix.gain.setTargetAtTime(this.muted || paused ? 0 : this.volume, t, 0.06)
    if (this.underwaterFilter) {
      this.underwaterFilter.frequency.setTargetAtTime(underwater ? 450 : 18000, t, 0.08)
    }
    this.wind.filter.setTargetAtTime(528 + water * 1300 + wet * 2300, t, 0.2)
    this.wind.gain.setTargetAtTime(0.069 + water * 0.18 + wet * 0.12 + v * 0.002, t, 0.15)
    this.engine.gain.setTargetAtTime(motor ? 0.081 : 0, t, 0.07)
    this.engine.osc.frequency.setTargetAtTime(
      44 + (v % 10) * 7 + v * (a.mount === 'bike' ? 4 : 1.67),
      t,
      0.05,
    )
    this.engine.filter.setTargetAtTime(240 + v * 17, t, 0.1)
    if (paused) return
    if ((this.foot -= dt) <= 0 && v > 0.6 && !a.air && !motor) {
      this.foot = a.mount === 'train' ? 0.18 : Math.max(0.115, 1.61 / (v + 1))
      this.tone(a.mount ? 191 : 124, 49, 0.138, 0.236, 'triangle')
      this.tone(1200, 150, 0.136, 0.14, 'noise')
      if (a.mount === 'horse') this.tone(162, 63, 0.106, 0.17, 'triangle', 0.079)
      if (a.mount === 'train') this.tone(629, 519, 0.11, 0.085)
    }
    if (boss && (this.beat -= dt) <= 0) {
      this.beat = 0.316
      this.horn++
      this.tone(141, 38, 0.32, 0.38, 'triangle')
      if (!(this.horn % 2)) this.tone(54 * (this.horn % 8 === 0 ? 1.5 : 1), 41, 0.51, 0.097, 'sawtooth')
      this.tone(1640, 710, 0.184, 0.2, 'noise', 0.157)
    }
  }
}
