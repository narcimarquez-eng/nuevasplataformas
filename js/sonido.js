// Sintetizador ligero de efectos sonoros y música procedural por bioma con Web Audio API (0 KB externos).

function midiAHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 6 temas procedurales de 16 semicorcheas/corcheas (null = silencio): melodía, bajo y arpegio armónico
const TEMAS_MUSICA = {
  menu: {
    bpm: 88,
    ondaMel: 'sine',
    ondaArm: 'triangle',
    ondaBajo: 'sine',
    volMel: 0.055,
    volArm: 0.038,
    volBajo: 0.055,
    percusion: false,
    melodia: [72, null, 76, 79, 81, null, 79, 76, 74, null, 77, 81, 79, null, 76, 74],
    armonia: [60, 64, 67, 71, 57, 60, 64, 69, 53, 57, 60, 65, 55, 59, 62, 67],
    bajo:    [48, null, null, null, 45, null, null, null, 41, null, null, null, 43, null, 47, null]
  },
  templado: {
    bpm: 118,
    ondaMel: 'triangle',
    ondaArm: 'sine',
    ondaBajo: 'triangle',
    volMel: 0.075,
    volArm: 0.042,
    volBajo: 0.068,
    percusion: 'ligera',
    melodia: [72, 74, 76, 79, 81, null, 79, 76, 79, 76, 74, 72, 74, null, 79, null],
    armonia: [60, 64, 67, 64, 60, 64, 69, 64, 62, 65, 69, 65, 59, 62, 67, 62],
    bajo:    [48, null, 55, null, 45, null, 52, null, 41, null, 48, null, 43, null, 50, 47]
  },
  otono: {
    bpm: 106,
    ondaMel: 'sine',
    ondaArm: 'triangle',
    ondaBajo: 'triangle',
    volMel: 0.072,
    volArm: 0.046,
    volBajo: 0.065,
    percusion: 'ligera',
    melodia: [74, null, 77, 79, 81, 79, 77, 74, 72, null, 74, 77, 76, null, 72, 69],
    armonia: [62, 65, 69, 72, 58, 62, 65, 69, 60, 64, 67, 72, 57, 61, 64, 69],
    bajo:    [50, null, 57, null, 46, null, 53, null, 48, null, 55, null, 45, null, 52, null]
  },
  desierto: {
    bpm: 114,
    ondaMel: 'sawtooth',
    ondaArm: 'triangle',
    ondaBajo: 'triangle',
    volMel: 0.048,
    volArm: 0.044,
    volBajo: 0.072,
    percusion: 'darbuka',
    // Escala Hijaz / Frigia dominante (E - F - G# - A - B - C - D)
    melodia: [64, 65, 68, 69, 71, 69, 68, 65, 68, 71, 72, 71, 69, 68, 65, 64],
    armonia: [52, 59, 64, 59, 53, 60, 65, 60, 52, 59, 64, 59, 50, 57, 62, 57],
    bajo:    [40, null, 47, 40, 41, null, 48, null, 40, null, 47, 40, 38, null, 45, 38]
  },
  nevado: {
    bpm: 108,
    ondaMel: 'sine',
    ondaArm: 'sine',
    ondaBajo: 'triangle',
    volMel: 0.074,
    volArm: 0.048,
    volBajo: 0.058,
    percusion: false,
    // Escala Lidia cristalina (F - G - A - B - C - E)
    melodia: [77, null, 81, 84, 83, null, 81, 79, 77, 79, 81, 86, 84, null, 81, null],
    armonia: [65, 69, 72, 76, 67, 71, 74, 79, 64, 67, 71, 76, 65, 69, 72, 77],
    bajo:    [41, null, null, 48, 43, null, null, 50, 40, null, null, 47, 41, null, 48, null]
  },
  volcanico: {
    bpm: 128,
    ondaMel: 'sawtooth',
    ondaArm: 'triangle',
    ondaBajo: 'sawtooth',
    volMel: 0.050,
    volArm: 0.042,
    volBajo: 0.068,
    percusion: 'epica',
    melodia: [69, null, 72, 74, 76, 77, 76, 72, 74, null, 76, 79, 76, null, 75, 76],
    armonia: [57, 60, 64, 60, 53, 57, 60, 57, 50, 53, 57, 53, 52, 56, 59, 56],
    bajo:    [45, 45, 52, 45, 41, 41, 48, 41, 38, 38, 45, 38, 40, 40, 47, 44]
  },
  aurora: {
    bpm: 104,
    ondaMel: 'sine',
    ondaArm: 'triangle',
    ondaBajo: 'sine',
    volMel: 0.072,
    volArm: 0.045,
    volBajo: 0.058,
    percusion: 'suave',
    // Escala cristalina nocturna con saltos amplios de campana
    melodia: [81, null, 84, 88, 86, null, 83, 81, 79, 83, 86, 91, 88, null, 84, null],
    armonia: [69, 72, 76, 79, 67, 71, 74, 79, 65, 69, 72, 76, 67, 71, 74, 79],
    bajo:    [45, null, null, 52, 43, null, null, 50, 41, null, null, 48, 43, null, 50, null]
  },
  tropical: {
    bpm: 118,
    ondaMel: 'triangle',
    ondaArm: 'sine',
    ondaBajo: 'triangle',
    volMel: 0.072,
    volArm: 0.044,
    volBajo: 0.060,
    percusion: 'suave',
    melodia: [76, 79, 83, null, 84, 83, 79, null, 74, 79, 81, 83, 79, null, 76, null],
    armonia: [64, 67, 71, 74, 65, 69, 72, 76, 67, 71, 74, 79, 64, 67, 71, 74],
    bajo:    [48, null, 55, 48, 41, null, 48, 41, 43, null, 50, 43, 48, null, 55, 43]
  },
  medieval: {
    bpm: 114,
    ondaMel: 'triangle',
    ondaArm: 'sawtooth',
    ondaBajo: 'triangle',
    volMel: 0.070,
    volArm: 0.036,
    volBajo: 0.068,
    percusion: 'epica',
    melodia: [74, null, 77, 81, 79, null, 77, 76, 74, 76, 79, 81, 86, null, 81, null],
    armonia: [62, 65, 69, 65, 60, 64, 67, 64, 58, 62, 65, 62, 57, 61, 64, 61],
    bajo:    [38, 38, 45, 38, 36, 36, 43, 36, 34, 34, 41, 34, 33, 33, 40, 38]
  },
  marisma: {
    bpm: 102,
    ondaMel: 'sine',
    ondaArm: 'triangle',
    ondaBajo: 'sine',
    volMel: 0.072,
    volArm: 0.044,
    volBajo: 0.056,
    percusion: 'suave',
    melodia: [74, null, 79, 81, 78, null, 76, 74, 72, 74, 79, 83, 81, null, 76, null],
    armonia: [62, 66, 69, 74, 60, 64, 67, 72, 59, 62, 66, 71, 60, 64, 69, 72],
    bajo:    [43, null, null, 50, 41, null, null, 48, 40, null, null, 47, 43, null, 50, null]
  },
  jefe: {
    bpm: 136,
    ondaMel: 'square',
    ondaArm: 'sawtooth',
    ondaBajo: 'sawtooth',
    volMel: 0.048,
    volArm: 0.036,
    volBajo: 0.072,
    percusion: 'epica',
    melodia: [72, 75, 72, 79, 78, 75, 74, 72, 70, 72, 75, 79, 80, 79, 75, 74],
    armonia: [60, 63, 67, 63, 58, 62, 65, 62, 56, 60, 63, 60, 55, 59, 62, 59],
    bajo:    [36, 36, 48, 36, 34, 34, 46, 34, 32, 32, 44, 32, 31, 31, 43, 39]
  }
};

export class SistemaSonido {
  constructor(activo = true, musicaActiva = true) {
    this.activo = activo;
    this.musicaActiva = musicaActiva;
    this.ctx = null;
    this.busMusica = null;
    this.filtroMusica = null;
    this.busAmbiente = null;
    this.filtroAmbiente = null;
    this.fuenteAmbiente = null;
    this.temaActual = 'menu';
    this.temaBase = 'menu';
    this.factorTempo = 1.0;
    this.atenuado = false;
    this.enCueva = false;
    this.intensidadAgua = 0;
    this.pasoSeq = 0;
    this.proxTiempoNota = 0;
    this.timerMusica = null;
    this.rachaMonedas = 0;
    this.ultimaMonedaT = 0;
  }

  _asegurarContexto() {
    if (!this.activo || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.filtroMusica = this.ctx.createBiquadFilter();
      this.filtroMusica.type = 'lowpass';
      this.filtroMusica.frequency.value = 2300;
      this.filtroMusica.Q.value = 0.7;

      this.busMusica = this.ctx.createGain();
      this.busMusica.gain.value = this.musicaActiva ? 0.85 : 0.0001;
      this.filtroMusica.connect(this.busMusica);
      this.busMusica.connect(this.ctx.destination);

      // Bus ambiental continuo (rumor de cascadas/fosos y eco apagado en cuevas)
      const nAmb = Math.max(1, Math.floor(this.ctx.sampleRate * 2.0));
      const bufAmb = this.ctx.createBuffer(1, nAmb, this.ctx.sampleRate);
      const dataAmb = bufAmb.getChannelData(0);
      let ult = 0;
      for (let i = 0; i < nAmb; i++) {
        ult = (ult * 0.86) + ((Math.random() * 2 - 1) * 0.14);
        dataAmb[i] = ult * 2.6;
      }
      this.fuenteAmbiente = this.ctx.createBufferSource();
      this.fuenteAmbiente.buffer = bufAmb;
      this.fuenteAmbiente.loop = true;

      this.filtroAmbiente = this.ctx.createBiquadFilter();
      this.filtroAmbiente.type = 'bandpass';
      this.filtroAmbiente.frequency.value = 560;
      this.filtroAmbiente.Q.value = 0.7;

      this.busAmbiente = this.ctx.createGain();
      this.busAmbiente.gain.value = 0.0001;

      this.fuenteAmbiente.connect(this.filtroAmbiente);
      this.filtroAmbiente.connect(this.busAmbiente);
      this.busAmbiente.connect(this.ctx.destination);
      this.fuenteAmbiente.start();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this._iniciarRelojMusica();
    return this.ctx;
  }

  desbloquear() {
    this._asegurarContexto();
  }

  setActivo(v) {
    this.activo = !!v;
    if (this.activo) {
      this._asegurarContexto();
      this._actualizarVolumenMusica();
    } else if (this.ctx) {
      if (this.busMusica) this.busMusica.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
      if (this.busAmbiente) this.busAmbiente.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }

  setMusicaActiva(v) {
    this.musicaActiva = !!v;
    if (this.activo && this.musicaActiva) this._asegurarContexto();
    this._actualizarVolumenMusica();
  }

  setTemaMusical(temaId, esTemporal = false) {
    const clave = TEMAS_MUSICA[temaId] ? temaId : 'templado';
    if (!esTemporal && clave !== 'menu' && clave !== 'jefe') {
      this.temaBase = clave;
    }
    if (this.temaActual !== clave) {
      this.temaActual = clave;
      this.pasoSeq = 0;
    }
  }

  actualizarEstadoJuego({
    enMenu = false,
    pausado = false,
    contrarreloj = false,
    tiempoRestante = 30,
    turbo = false,
    enJefe = false,
    enAldea = false,
    enRectaFinal = false
  } = {}) {
    if (enMenu) {
      this.setTemaMusical('menu', true);
      this.factorTempo = 1.0;
    } else {
      if (enJefe) {
        this.setTemaMusical('jefe', true);
      } else if (this.temaActual === 'jefe' || this.temaActual === 'menu') {
        this.setTemaMusical(this.temaBase || 'templado', true);
      }
      let ft = contrarreloj ? (tiempoRestante <= 12 ? 1.24 : 1.13) : 1.0;
      if (enAldea) ft *= 0.94;
      else if (enRectaFinal && !contrarreloj) ft *= 1.08;
      if (turbo) ft *= 1.07;
      this.factorTempo = ft;
    }
    const debeAtenuar = !!pausado;
    if (debeAtenuar !== this.atenuado) {
      this.atenuado = debeAtenuar;
      this._actualizarVolumenMusica();
    }
  }

  _actualizarVolumenMusica() {
    if (!this.ctx || !this.busMusica || !this.filtroMusica) return;
    const t = this.ctx.currentTime;
    const activoReal = this.activo && this.musicaActiva;
    const gainObj = !activoReal ? 0.0001 : (this.atenuado ? 0.28 : 0.85);
    const freqObj = this.atenuado ? 820 : (this.enCueva ? 1350 : 2300);
    this.busMusica.gain.setTargetAtTime(gainObj, t, 0.08);
    this.filtroMusica.frequency.setTargetAtTime(freqObj, t, 0.1);
  }

  actualizarAmbiente({ intensidadAgua = 0, enCueva = false, pausado = false, enMenu = false } = {}) {
    const cueva = !!enCueva;
    const agua = Math.max(0, Math.min(1, Number(intensidadAgua) || 0));
    const cambioCueva = cueva !== this.enCueva;
    this.enCueva = cueva;
    this.intensidadAgua = agua;
    if (cambioCueva) this._actualizarVolumenMusica();
    if (!this.ctx || !this.busAmbiente || !this.filtroAmbiente) return;
    const t = this.ctx.currentTime;
    if (!this.activo || pausado || enMenu) {
      this.busAmbiente.gain.setTargetAtTime(0.0001, t, 0.12);
      return;
    }
    const gainObj = Math.max(0.0001, agua * 0.055 + (cueva ? 0.012 : 0));
    const freqObj = cueva && agua < 0.25 ? 340 : (540 + agua * 340);
    this.busAmbiente.gain.setTargetAtTime(gainObj, t, 0.14);
    this.filtroAmbiente.frequency.setTargetAtTime(freqObj, t, 0.16);
  }

  _iniciarRelojMusica() {
    if (this.timerMusica || typeof window === 'undefined') return;
    if (this.ctx) this.proxTiempoNota = this.ctx.currentTime + 0.06;
    this.timerMusica = window.setInterval(() => this._programarCompasMusica(), 85);
  }

  _notaMusica(freq, t0, dur, tipo, vol) {
    if (!this.ctx || !this.filtroMusica || !(vol > 0)) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = tipo;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.filtroMusica);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _percMusica(t0, grave = false, vol = 0.035) {
    if (!this.ctx || !this.filtroMusica) return;
    if (grave) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, t0);
      osc.frequency.exponentialRampToValueAtTime(46, t0 + 0.11);
      g.gain.setValueAtTime(vol * 1.35, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      osc.connect(g);
      g.connect(this.filtroMusica);
      osc.start(t0);
      osc.stop(t0 + 0.14);
      return;
    }
    const dur = 0.045;
    const n = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.65, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.filtroMusica);
    src.start(t0);
    src.stop(t0 + dur + 0.01);
  }

  _programarCompasMusica() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.activo || !this.musicaActiva) return;
    const tema = TEMAS_MUSICA[this.temaActual] || TEMAS_MUSICA.templado;
    const durPaso = (60 / (tema.bpm * this.factorTempo)) * 0.5; // corchea ágil
    const ahora = this.ctx.currentTime;
    if (this.proxTiempoNota < ahora - 0.1) this.proxTiempoNota = ahora + 0.02;

    while (this.proxTiempoNota < ahora + 0.22) {
      const idx = this.pasoSeq % 16;
      const compasPar = Math.floor(this.pasoSeq / 16) % 2 === 1;
      const t = this.proxTiempoNota;

      const mNota = tema.melodia[idx];
      if (mNota != null) {
        const varOct = (compasPar && idx >= 12 && mNota < 80) ? 12 : 0;
        this._notaMusica(midiAHz(mNota + varOct), t, durPaso * 1.45, tema.ondaMel, tema.volMel);
      }
      const aNota = tema.armonia[idx];
      if (aNota != null) {
        this._notaMusica(midiAHz(aNota), t, durPaso * 1.75, tema.ondaArm, tema.volArm);
      }
      const bNota = tema.bajo[idx];
      if (bNota != null) {
        this._notaMusica(midiAHz(bNota), t, durPaso * 1.9, tema.ondaBajo, tema.volBajo);
      }

      if (tema.percusion === 'ligera') {
        if (idx % 4 === 0) this._percMusica(t, true, 0.026);
        else if (idx % 4 === 2) this._percMusica(t, false, 0.02);
      } else if (tema.percusion === 'darbuka') {
        if (idx === 0 || idx === 3 || idx === 8 || idx === 11) this._percMusica(t, true, 0.036);
        else if (idx % 2 === 1) this._percMusica(t, false, 0.024);
      } else if (tema.percusion === 'epica') {
        if (idx % 4 === 0 || idx === 14) this._percMusica(t, true, 0.044);
        else if (idx % 2 === 0) this._percMusica(t, false, 0.026);
      }

      this.pasoSeq++;
      this.proxTiempoNota += durPaso;
    }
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

  aterrizaje(superficie, fuerte = false) {
    const hz = superficie === 'madera' ? 210 : superficie === 'piedra' || superficie === 'roca' ? 170 : 120;
    this._tono(hz, fuerte ? 44 : 65, fuerte ? 0.15 : 0.09, 'sine', fuerte ? 0.18 : 0.11);
    this._ruido(fuerte ? 0.11 : 0.06, superficie === 'nieve' ? 900 : 380, fuerte ? 0.09 : 0.05);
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

  pisoton() {
    this._tono(180, 520, 0.11, 'sine', 0.16, 0);
    this._tono(440, 980, 0.16, 'triangle', 0.13, 0.05);
  }

  fantasma() {
    this._tono(523.25, 783.99, 0.18, 'sine', 0.12, 0);
    this._tono(659.25, 1046.5, 0.24, 'triangle', 0.10, 0.09);
  }

  recompensa() {
    const notas = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notas.forEach((f, i) => this._tono(f, f * 1.02, 0.2, 'triangle', 0.13, i * 0.075));
  }

  pinchazo() {
    // Chasquido metálico + "boing-ay" cómico ascendente de dibujo animado
    this._ruido(0.06, 2800, 0.11, 2.2);
    this._tono(290, 980, 0.16, 'triangle', 0.16, 0.02);
    this._tono(740, 1320, 0.22, 'sine', 0.14, 0.12);
  }

  lanzado() {
    // Golpe cómico + silbido descendente de vuelo parabólico
    this._tono(210, 75, 0.14, 'sawtooth', 0.15, 0);
    this._tono(880, 260, 0.42, 'sine', 0.13, 0.06);
    this._tono(660, 210, 0.36, 'triangle', 0.09, 0.12);
  }

  embestida() {
    this._tono(130, 260, 0.16, 'sawtooth', 0.10, 0);
    this._ruido(0.10, 900, 0.07, 1.1);
  }

  saltoPared() {
    this._tono(310, 620, 0.11, 'triangle', 0.13, 0);
    this._tono(460, 840, 0.09, 'sine', 0.08, 0.03);
  }

  agarreCornisa() {
    this._ruido(0.05, 760, 0.07, 1.4);
    this._tono(210, 320, 0.08, 'triangle', 0.11, 0);
  }

  picadoInicio() {
    this._tono(560, 220, 0.16, 'triangle', 0.12, 0);
  }

  picadoImpacto() {
    this._tono(135, 42, 0.24, 'sawtooth', 0.18, 0);
    this._ruido(0.16, 480, 0.14, 0.9);
  }

  mecanismo() {
    this._tono(260, 390, 0.10, 'triangle', 0.14, 0);
    this._tono(523.25, 783.99, 0.16, 'sine', 0.13, 0.07);
  }

  jefeRuge() {
    this._tono(140, 65, 0.34, 'sawtooth', 0.16, 0);
    this._ruido(0.24, 340, 0.11, 0.8);
  }

  jefeGolpe() {
    this._tono(210, 90, 0.18, 'square', 0.15, 0);
    this._tono(440, 880, 0.14, 'triangle', 0.13, 0.05);
  }

  jefeDerrotado() {
    const notas = [392, 523.25, 659.25, 783.99, 1046.5];
    notas.forEach((f, i) => this._tono(f, f * 1.03, 0.24, 'triangle', 0.15, i * 0.08));
  }

  gemaSecreta() {
    const notas = [659.25, 880, 1174.66, 1567.98];
    notas.forEach((f, i) => this._tono(f, f * 1.02, 0.18, 'sine', 0.13, i * 0.055));
  }

  chirridoRastrillo() {
    this._ruido(0.22, 2400, 0.08, 2.8);
    this._tono(195, 115, 0.22, 'sawtooth', 0.06, 0.02);
  }

  llaveCofre() {
    this._tono(880, 1318.5, 0.10, 'triangle', 0.14, 0);
    this._tono(1318.5, 1760, 0.16, 'sine', 0.13, 0.06);
  }

  cofreAbierto() {
    const notas = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notas.forEach((f, i) => this._tono(f, f * 1.02, 0.22, 'triangle', 0.15, i * 0.065));
  }

  tirolina() {
    this._ruido(0.18, 2100, 0.08, 2.2);
    this._tono(420, 680, 0.14, 'triangle', 0.10, 0);
  }

  corrienteTermica() {
    this._ruido(0.24, 720, 0.09, 0.9);
    this._tono(240, 520, 0.22, 'sine', 0.08, 0);
  }

  canonDisparo() {
    this._ruido(0.22, 320, 0.22, 0.7);
    this._tono(180, 55, 0.26, 'sawtooth', 0.18, 0);
    this._tono(320, 740, 0.28, 'sine', 0.12, 0.04);
  }

  portalAtajo() {
    this._tono(440, 880, 0.16, 'sine', 0.12, 0);
    this._tono(660, 1320, 0.22, 'triangle', 0.11, 0.05);
  }

  medallonEstrella() {
    const notas = [659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notas.forEach((f, i) => this._tono(f, f * 1.015, 0.22, 'triangle', 0.15, i * 0.055));
  }
}
