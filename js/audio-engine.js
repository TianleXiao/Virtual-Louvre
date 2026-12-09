/**
 * Museum Spatial Audio Engine + Procedural Hall Reverb + Bilingual Web Speech Guide
 */
export class MuseumAudioEngine {
  constructor(options = {}) {
    this.ambientUrl = options.ambientUrl || 'audio/ambient_music.mp3';
    this.footstepsUrl = options.footstepsUrl || 'audio/footsteps.mp3';
    this.reverbSeconds = options.reverbSeconds || 2.1;
    this.reverbDecay = options.reverbDecay || 2.8;
    this.ambientBaseGain = options.ambientVolume ?? 0.28;
    this.footstepBaseGain = options.footstepVolume ?? 0.42;

    this.ctx = null;
    this.masterGain = null;
    this.ambientGain = null;
    this.footstepGain = null;
    this.convolver = null;
    this.ambientBuffer = null;
    this.footstepBuffer = null;
    this.ambientSource = null;
    this.footstepSource = null;

    this.muted = false;
    this.started = false;
    this.isWalking = false;
    this.isSpeaking = false;
    this.onSpeechStateChange = null;
  }

  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;
    this.masterGain.connect(this.ctx.destination);

    // Procedural museum hall impulse response for realistic acoustic ambience
    this.convolver = this.ctx.createConvolver();
    this.convolver.buffer = this._createHallImpulse(this.reverbSeconds, this.reverbDecay);

    const reverbWet = this.ctx.createGain();
    reverbWet.gain.value = 0.26;
    this.convolver.connect(reverbWet);
    reverbWet.connect(this.masterGain);

    // Ambient bus
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = this.ambientBaseGain;
    this.ambientGain.connect(this.masterGain);
    this.ambientGain.connect(this.convolver);

    // Footstep bus (routed partially into hall reverb for stone/parquet echo)
    this.footstepGain = this.ctx.createGain();
    this.footstepGain.gain.value = 0;
    const stepFilter = this.ctx.createBiquadFilter();
    stepFilter.type = 'lowpass';
    stepFilter.frequency.value = 2400;
    this.footstepGain.connect(stepFilter);
    stepFilter.connect(this.masterGain);
    stepFilter.connect(this.convolver);

    await Promise.all([
      this._loadBuffer(this.ambientUrl).then((b) => { this.ambientBuffer = b; }),
      this._loadBuffer(this.footstepsUrl).then((b) => { this.footstepBuffer = b; }),
    ]);

    this._startLoops();
    this.started = true;
  }

  _createHallImpulse(duration, decay) {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = this.ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.5;
      }
    }
    return impulse;
  }

  async _loadBuffer(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await this.ctx.decodeAudioData(arr);
    } catch (_) {
      return null;
    }
  }

  _startLoops() {
    if (!this.ctx) return;
    if (this.ambientBuffer && !this.ambientSource) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.ambientBuffer;
      src.loop = true;
      src.connect(this.ambientGain);
      src.start(0);
      this.ambientSource = src;
    }
    if (this.footstepBuffer && !this.footstepSource) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.footstepBuffer;
      src.loop = true;
      src.connect(this.footstepGain);
      src.start(0);
      this.footstepSource = src;
    }
  }

  setWalking(walking) {
    if (this.isWalking === walking) return;
    this.isWalking = walking;
    if (!this.ctx || !this.footstepGain) return;
    const now = this.ctx.currentTime;
    const target = walking && !this.muted ? this.footstepBaseGain : 0;
    this.footstepGain.gain.cancelScheduledValues(now);
    this.footstepGain.gain.setTargetAtTime(target, now, walking ? 0.06 : 0.09);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.08);
    }
    if (this.muted) this.stopGuide();
    return this.muted;
  }

  _duckAmbient(duck) {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const target = duck ? this.ambientBaseGain * 0.28 : this.ambientBaseGain;
    this.ambientGain.gain.cancelScheduledValues(now);
    this.ambientGain.gain.setTargetAtTime(target, now, 0.25);
  }

  speakGuide(text, lang = 'zh') {
    if (!('speechSynthesis' in window)) return false;
    window.speechSynthesis.cancel();
    if (!text) return false;

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'zh' ? 'zh-CN' : 'en-US';
    utter.rate = lang === 'zh' ? 0.96 : 0.94;
    utter.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find((v) =>
      lang === 'zh' ? /zh[-_]CN/i.test(v.lang) : /en[-_](GB|US)/i.test(v.lang)
    );
    if (preferred) utter.voice = preferred;

    utter.onstart = () => {
      this.isSpeaking = true;
      this._duckAmbient(true);
      if (this.onSpeechStateChange) this.onSpeechStateChange(true);
    };
    const done = () => {
      this.isSpeaking = false;
      this._duckAmbient(false);
      if (this.onSpeechStateChange) this.onSpeechStateChange(false);
    };
    utter.onend = done;
    utter.onerror = done;

    window.speechSynthesis.speak(utter);
    return true;
  }

  stopGuide() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this._duckAmbient(false);
      if (this.onSpeechStateChange) this.onSpeechStateChange(false);
    }
  }
}
