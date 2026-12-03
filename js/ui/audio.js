/**
 * CyberBattleBoard — Procedural Futuristic Web Audio Synthesizer
 * Zero external audio assets required; works offline & on GitHub Pages.
 */

class CyberAudioSynth {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone({
    freq = 440,
    endFreq = null,
    duration = 0.16,
    gain = 0.06,
    type = 'sine',
    delay = 0,
  } = {}) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0008, now);
    amp.gain.linearRampToValueAtTime(gain, now + Math.min(0.018, duration * 0.25));
    amp.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noise({ duration = 0.08, freq = 2200, q = 1.4, gain = 0.09, delay = 0 } = {}) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);
    src.start(now);
  }

  playCardDraw() {
    this._noise({ duration: 0.055, freq: 3400, q: 1.6, gain: 0.07 });
    this._tone({ freq: 520, endFreq: 860, duration: 0.09, gain: 0.032, type: 'triangle', delay: 0.01 });
  }

  playCardSelect() {
    this._tone({ freq: 720, endFreq: 960, duration: 0.06, gain: 0.035, type: 'sine' });
  }

  playRotate() {
    this._tone({ freq: 480, endFreq: 640, duration: 0.055, gain: 0.035, type: 'triangle' });
  }

  playError() {
    this._tone({ freq: 210, endFreq: 150, duration: 0.12, gain: 0.055, type: 'sawtooth' });
  }

  playFlipImpact(tileCount = 1) {
    const bassFreq = tileCount >= 15 ? 115 : tileCount >= 6 ? 155 : 210;
    this._tone({ freq: bassFreq, endFreq: 52, duration: 0.16, gain: 0.08, type: 'sine' });
    this._noise({ duration: 0.075, freq: 2100, q: 1.1, gain: 0.09 });
    // Crystalline tile scatter pings
    const pings = Math.min(4, Math.max(1, Math.ceil(tileCount / 4)));
    for (let i = 0; i < pings; i++) {
      this._tone({
        freq: 620 + i * 165,
        duration: 0.09,
        gain: 0.025,
        type: 'triangle',
        delay: 0.03 + i * 0.032,
      });
    }
  }

  playRailgun() {
    // Sub-bass plasma discharge + laser sweep
    this._tone({ freq: 180, endFreq: 42, duration: 0.42, gain: 0.12, type: 'sawtooth' });
    this._tone({ freq: 1400, endFreq: 240, duration: 0.36, gain: 0.06, type: 'triangle', delay: 0.02 });
    this._noise({ duration: 0.24, freq: 1600, q: 0.7, gain: 0.13, delay: 0.02 });
  }

  playRelayCascade() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.22, gain: 0.045, type: 'triangle', delay: idx * 0.045 });
    });
  }

  playTech() {
    this._tone({ freq: 920, endFreq: 380, duration: 0.11, gain: 0.048, type: 'square' });
    this._tone({ freq: 440, endFreq: 1080, duration: 0.14, gain: 0.04, type: 'triangle', delay: 0.07 });
  }

  playShield(effect = 'cancel') {
    if (effect === 'cancel') {
      this._tone({ freq: 330, endFreq: 196, duration: 0.3, gain: 0.08, type: 'triangle' });
      this._tone({ freq: 660, endFreq: 440, duration: 0.25, gain: 0.05, type: 'sine', delay: 0.02 });
    } else if (effect === 'reflect') {
      this._tone({ freq: 440, endFreq: 1180, duration: 0.26, gain: 0.06, type: 'triangle' });
      this._tone({ freq: 880, endFreq: 1560, duration: 0.22, gain: 0.04, type: 'sine', delay: 0.06 });
    } else if (effect === 'deflect') {
      this._tone({ freq: 860, endFreq: 520, duration: 0.14, gain: 0.055, type: 'triangle' });
      this._tone({ freq: 520, endFreq: 980, duration: 0.16, gain: 0.045, type: 'sine', delay: 0.08 });
    } else {
      this._tone({ freq: 620, endFreq: 420, duration: 0.18, gain: 0.05, type: 'sine' });
    }
  }

  playUpgrade() {
    const chord = [392.0, 493.88, 587.33, 739.99, 987.77];
    chord.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.45, gain: 0.048, type: 'triangle', delay: idx * 0.065 });
    });
  }

  playMarket() {
    this._tone({ freq: 587.33, duration: 0.12, gain: 0.045, type: 'triangle', delay: 0 });
    this._tone({ freq: 880, duration: 0.18, gain: 0.05, type: 'triangle', delay: 0.07 });
  }

  playVictory(won = true) {
    const notes = won
      ? [523.25, 659.25, 783.99, 987.77, 1046.5]
      : [440, 392, 349.23, 293.66];
    notes.forEach((f, idx) => {
      this._tone({
        freq: f,
        duration: 0.48,
        gain: 0.058,
        type: won ? 'triangle' : 'sine',
        delay: idx * 0.1,
      });
    });
  }
}

export const sound = new CyberAudioSynth();
