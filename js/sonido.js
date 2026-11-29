// Sintetizador ligero de efectos sonoros con Web Audio API (sin archivos de audio externos).

export class SistemaSonido {
  constructor(activo = true) {
    this.activo = activo;
    this.ctx = null;
    this.rachaMonedas = 0;
    this.ultimaMonedaT = 0;
  }

  _asegurarContexto() {
    if (!this.activo || typeof window === 'undefined') return null;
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

  desbloquear() {
    this._asegurarContexto();
  }

  setActivo(v) {
    this.activo = !!v;
    if (this.activo) this._asegurarContexto();
  }

  _tono(freqIni, freqFin, dur, tipo = 'sine', vol = 0.14, retardo = 0) {
    const ctx = this._asegurarContexto();
    if (!ctx) return;
    const t0 = ctx.currentTime + retardo;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tipo;
    osc.frequency.setValueAtTime(freqIni, t0);
    if (freqFin !== freqIni) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqFin), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _ruido(dur, filtroHz, vol = 0.08, q = 1.2) {
    const ctx = this._asegurarContexto();
    if (!ctx) return;
    const n = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'bandpass';
    filtro.frequency.value = filtroHz;
    filtro.Q.value = q;

    const gain = ctx.createGain();
    const t0 = ctx.currentTime;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filtro);
    filtro.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.01);
  }

  clic() {
    this._tono(560, 740, 0.05, 'triangle', 0.08);
  }

  salto() {
    this._tono(240, 560, 0.14, 'triangle', 0.14);
  }

  trampolin() {
    this._tono(210, 820, 0.24, 'triangle', 0.16, 0);
    this._tono(420, 1040, 0.16, 'sine', 0.11, 0.05);
  }

  crujido() {
    this._ruido(0.09, 1400, 0.08, 1.8);
    this._tono(280, 140, 0.07, 'square', 0.05);
  }

  derrumbe() {
    this._ruido(0.22, 480, 0.11, 0.9);
    this._tono(150, 58, 0.18, 'triangle', 0.09);
  }

  aterrizaje(superficie) {
    const hz = superficie === 'madera' ? 210 : superficie === 'piedra' || superficie === 'roca' ? 170 : 120;
    this._tono(hz, 65, 0.09, 'sine', 0.11);
    this._ruido(0.06, superficie === 'nieve' ? 900 : 420, 0.05);
  }

  paso(superficie) {
    if (superficie === 'madera') {
      this._tono(190 + Math.random() * 35, 95, 0.05, 'triangle', 0.06);
    } else if (superficie === 'piedra' || superficie === 'roca') {
      this._ruido(0.04, 1300 + Math.random() * 250, 0.045, 2.0);
    } else if (superficie === 'nieve' || superficie === 'arena') {
      this._ruido(0.07, 1700, 0.04, 0.8);
    } else {
      this._ruido(0.045, 680 + Math.random() * 140, 0.04, 1.1);
    }
  }

  moneda() {
    const ahora = performance.now();
    this.rachaMonedas = (ahora - this.ultimaMonedaT < 1600) ? Math.min(7, this.rachaMonedas + 1) : 0;
    this.ultimaMonedaT = ahora;
    const escala = [659.25, 783.99, 880, 987.77, 1174.66, 1318.5, 1567.98, 1760];
    const base = escala[this.rachaMonedas];
    this._tono(base, base, 0.08, 'sine', 0.14, 0);
    this._tono(base * 1.5, base * 1.5, 0.16, 'sine', 0.11, 0.055);
  }

  checkpoint() {
    this._tono(523.25, 523.25, 0.1, 'triangle', 0.12, 0);
    this._tono(659.25, 659.25, 0.1, 'triangle', 0.12, 0.08);
    this._tono(783.99, 783.99, 0.22, 'triangle', 0.14, 0.16);
  }

  agua(esLava = false) {
    if (esLava) {
      this._ruido(0.32, 650, 0.14, 0.9);
      this._tono(210, 68, 0.28, 'sawtooth', 0.11);
    } else {
      this._ruido(0.28, 950, 0.15, 0.7);
      this._tono(340, 140, 0.18, 'sine', 0.1);
    }
  }

  vacio() {
    this._tono(360, 110, 0.26, 'sawtooth', 0.09);
  }

  meta() {
    const notas = [523.25, 659.25, 783.99, 1046.5];
    notas.forEach((f, i) => {
      this._tono(f, f, i === 3 ? 0.42 : 0.14, 'triangle', 0.16, i * 0.1);
    });
  }

  potenciador() {
    this._tono(440, 880, 0.12, 'triangle', 0.14, 0);
    this._tono(660, 1320, 0.18, 'sine', 0.13, 0.08);
  }

  dobleSalto() {
    this._tono(360, 760, 0.14, 'sine', 0.14);
  }

  turbo() {
    this._tono(260, 920, 0.2, 'sawtooth', 0.09);
  }

  escudoSalva() {
    this._tono(392, 784, 0.16, 'triangle', 0.15, 0);
    this._tono(587.33, 1174.66, 0.22, 'sine', 0.12, 0.09);
  }

  golpe() {
    this._tono(180, 62, 0.18, 'sawtooth', 0.12);
    this._ruido(0.12, 520, 0.1, 1.0);
  }

  aroTiempo() {
    this._tono(740, 1108.73, 0.14, 'sine', 0.13, 0);
    this._tono(987.77, 1480, 0.16, 'triangle', 0.11, 0.06);
  }

  tiempoAgotado() {
    this._tono(320, 140, 0.24, 'sawtooth', 0.12, 0);
    this._tono(240, 98, 0.36, 'sawtooth', 0.12, 0.22);
  }

  impulso() {
    this._tono(320, 740, 0.14, 'triangle', 0.11);
    this._ruido(0.08, 1250, 0.06, 0.9);
  }

  estrellaAldea(completada = false) {
    this._tono(587.33, 880, 0.12, 'triangle', 0.14, 0);
    if (completada) {
      this._tono(783.99, 1174.66, 0.16, 'sine', 0.14, 0.08);
      this._tono(1046.5, 1567.98, 0.26, 'triangle', 0.15, 0.16);
    }
  }
}
