// Guardado local de progreso, estrellas, recompensas desbloqueables, mejores marcas y preferencias.
import { MUNDOS, todasLasFases, obtenerFase, siguienteFase } from './catalogo-mundos.js';

const CLAVE_STORAGE = 'nuevasPlataformas.progreso.v1';

export const METADATOS_PERSONAJES = [
  { id: 'mascota', nombre: 'Brincón · Mascota', etiqueta: 'Mascota Arcade', tipo: 'mascota', color: '#2563eb', descripcion: 'Ligero, expresivo y muy ágil', estrellasReq: 0, monedasReq: 0 },
  { id: 'aldeano_sport', nombre: 'Sofía · Deporte', etiqueta: 'Aldeana · Fitness', tipo: 'glb', archivo: 'assets/personajes/aldeano_sport.glb', color: '#0ea5e9', descripcion: 'Conjunto deportivo azul y malla ágil', estrellasReq: 0, monedasReq: 0 },
  { id: 'aldeano_streetwear', nombre: 'Álex · Urbano', etiqueta: 'Aldeano · Streetwear', tipo: 'glb', archivo: 'assets/personajes/aldeano_streetwear.glb', color: '#f97316', descripcion: 'Estilo urbano moderno y sudadera', estrellasReq: 0, monedasReq: 0 },
  { id: 'aldeano_winter', nombre: 'Hugo · Invierno', etiqueta: 'Aldeano · Plumífero', tipo: 'glb', archivo: 'assets/personajes/aldeano_winter.glb', color: '#38bdf8', descripcion: 'Abrigo acolchado para alta montaña', estrellasReq: 0, monedasReq: 0 },
  { id: 'aldeano_summer', nombre: 'Lucía · Verano', etiqueta: 'Aldeana · Verano', tipo: 'glb', archivo: 'assets/personajes/aldeano_summer.glb', color: '#eab308', descripcion: 'Ropa fresca de verano y sol', estrellasReq: 0, monedasReq: 0 },
  { id: 'automa_solar', nombre: 'Astro · Autómata', etiqueta: 'Recompensa · 12 ★ o 200 💰', tipo: 'automata', color: '#14b8a6', descripcion: 'Robot explorador solar con visor luminoso y propulsores', estrellasReq: 12, monedasReq: 200 }
];

export const CATALOGO_TRAJES = [
  {
    id: 'clasico',
    nombre: 'Clásico Explorador',
    icono: '🧢',
    colorMuestra: '#dc2626',
    camisa: '#dc2626',
    gorra: '#e11d2a',
    denim: '#3e6ec4',
    bufanda: '#f59e0b',
    cuero: '#be7d4e',
    accesorio: null,
    estrellasReq: 0,
    monedasReq: 0,
    desafiosReq: 0,
    requisitoTxt: 'Inicial'
  },
  {
    id: 'esmeralda',
    nombre: 'Guardabosques',
    icono: '🌿',
    colorMuestra: '#16a34a',
    camisa: '#15803d',
    gorra: '#166534',
    denim: '#78553a',
    bufanda: '#eab308',
    cuero: '#925d36',
    accesorio: 'pluma',
    estrellasReq: 6,
    monedasReq: 90,
    desafiosReq: 0,
    requisitoTxt: '6 ★ o 90 💰'
  },
  {
    id: 'arena_real',
    nombre: 'Viajero del Oasis',
    icono: '🏜',
    colorMuestra: '#0d9488',
    camisa: '#0f766e',
    gorra: '#0d9488',
    denim: '#d6c3a5',
    bufanda: '#f97316',
    cuero: '#b45309',
    accesorio: 'diadema',
    estrellasReq: 15,
    monedasReq: 180,
    desafiosReq: 0,
    requisitoTxt: '15 ★ o 180 💰'
  },
  {
    id: 'aurora',
    nombre: 'Alpinista Boreal',
    icono: '❄',
    colorMuestra: '#0284c7',
    camisa: '#0284c7',
    gorra: '#0369a1',
    denim: '#312e81',
    bufanda: '#ec4899',
    cuero: '#475569',
    accesorio: 'gafas',
    estrellasReq: 26,
    monedasReq: 340,
    desafiosReq: 0,
    requisitoTxt: '26 ★ o 340 💰'
  },
  {
    id: 'campeon_oro',
    nombre: 'Campeón Dorado',
    icono: '👑',
    colorMuestra: '#f59e0b',
    camisa: '#f8fafc',
    gorra: '#f59e0b',
    denim: '#1e293b',
    bufanda: '#ef4444',
    cuero: '#d97706',
    accesorio: 'corona',
    estrellasReq: 40,
    monedasReq: 600,
    desafiosReq: 3,
    requisitoTxt: '40 ★ o 3 🏆'
  }
];

export const CATALOGO_ESTELAS = [
  { id: 'ninguna', nombre: 'Sin estela', icono: '○', color: '#94a3b8', gemasReq: 0, estrellasReq: 0, desafiosReq: 0, requisitoTxt: 'Inicial' },
  { id: 'esmeralda', nombre: 'Destello Esmeralda', icono: '💎', color: '#10b981', gemasReq: 1, estrellasReq: 0, desafiosReq: 0, requisitoTxt: '1 💎 gema' },
  { id: 'petalos', nombre: 'Pétalos de Cerezo', icono: '🌸', color: '#f9a8d4', gemasReq: 2, estrellasReq: 10, desafiosReq: 0, requisitoTxt: '2 💎 o 10 ★' },
  { id: 'dorada', nombre: 'Estela Dorada', icono: '✨', color: '#facc15', gemasReq: 3, estrellasReq: 20, desafiosReq: 0, requisitoTxt: '3 💎 o 20 ★' },
  { id: 'magma', nombre: 'Chispas de Magma', icono: '🔥', color: '#f97316', gemasReq: 5, estrellasReq: 0, desafiosReq: 3, requisitoTxt: '5 💎 o 3 🏆' }
];

export const CATALOGO_LOGROS = [
  { id: 'primera_cumbre', icono: '🚩', titulo: 'Primera cumbre', desc: 'Completa cualquier fase oficial.' },
  { id: 'sin_caidas', icono: '🛡', titulo: 'Equilibrio perfecto', desc: 'Completa una fase oficial sin caer ni una sola vez.' },
  { id: 'cazador_gemas', icono: '💎', titulo: 'Explorador de adarves', desc: 'Encuentra tu primera gema secreta en una ruta alta.' },
  { id: 'coleccionista_gemas', icono: '👑', titulo: 'Cazador de tesoros', desc: 'Reúne al menos 5 gemas secretas o abre 3 cofres.' },
  { id: 'fantasma_propio', icono: '👻', titulo: 'Contra tu sombra', desc: 'Guarda un fantasma de récord en Contrarreloj.' },
  { id: 'corredor_oro', icono: '🥇', titulo: 'Velocista de élite', desc: 'Consigue una medalla de oro en Contrarreloj.' },
  { id: 'alcalde_aldeas', icono: '🏘', titulo: 'Héroe de la villa', desc: 'Completa las 3 estrellas en 2 plazas de aldea.' },
  { id: 'vencedor_guardianes', icono: '🏆', titulo: 'Dominador de mundos', desc: 'Supera los 5 desafíos finales X-5.' }
];

function crearEstadoInicial() {
  return {
    desbloqueadas: { '1-1': true },
    resultados: {}, // faseId -> { estrellas, mejorTiempo, mejorMonedas, totalMonedas }
    fantasmasRecord: {}, // faseId -> { tiempo, muestras: [[t, x, y, z, yaw], ...] }
    gemasSecretas: {}, // faseId -> [gemaId, ...]
    retosDiarios: {}, // claveDia -> { mejorTiempo, medalla, estrellas, intentos }
    topTiempos: {}, // faseId -> [t1, t2, t3]
    estadisticas: {
      saltos: 0,
      distanciaM: 0,
      enemigosDerrotados: 0,
      cofresAbiertos: 0,
      portalesUsados: 0,
      canonesUsados: 0,
      fasesCompletadas: 0,
      tiempoJugadoSeg: 0
    },
    logrosExtras: {},
    medallonesPorFase: {},
    rivalContra: 'oro',
    guiasVistas: {},
    cofresAbiertos: 0,
    monedasAcumuladas: 0,
    estrellasAldeaTotales: 0,
    modoLibre: false,
    modoAyuda: false,
    personajeId: 'mascota',
    trajeId: 'clasico',
    estelaId: 'ninguna',
    calidadId: null,
    manoMovil: 'diestro',
    escalaMovil: 1,
    limiteFps: 60,
    sonidoActivo: true,
    musicaActiva: true
  };
}

export function evaluarVictoria(fase, tiempo, monedas, totalMonedas) {
  const reqMonedas = totalMonedas > 0 ? Math.ceil(totalMonedas * 0.75) : 0;
  const estrellaMeta = true;
  const estrellaMonedas = monedas >= reqMonedas;
  const estrellaTiempo = tiempo <= fase.metaTiempo;
  const estrellas = (estrellaMeta ? 1 : 0) + (estrellaMonedas ? 1 : 0) + (estrellaTiempo ? 1 : 0);
  return {
    estrellas,
    estrellaMeta,
    estrellaMonedas,
    estrellaTiempo,
    reqMonedas
  };
}

export class GestorProgreso {
  constructor() {
    this.datos = this._cargar();
  }

  _cargar() {
    try {
      const bruto = typeof localStorage !== 'undefined' ? localStorage.getItem(CLAVE_STORAGE) : null;
      if (!bruto) return crearEstadoInicial();
      const parsed = JSON.parse(bruto);
      const base = crearEstadoInicial();
      return {
        desbloqueadas: Object.assign(base.desbloqueadas, parsed.desbloqueadas || {}),
        resultados: parsed.resultados || {},
        fantasmasRecord: (parsed.fantasmasRecord && typeof parsed.fantasmasRecord === 'object') ? parsed.fantasmasRecord : {},
        gemasSecretas: (parsed.gemasSecretas && typeof parsed.gemasSecretas === 'object') ? parsed.gemasSecretas : {},
        retosDiarios: (parsed.retosDiarios && typeof parsed.retosDiarios === 'object') ? parsed.retosDiarios : {},
        topTiempos: (parsed.topTiempos && typeof parsed.topTiempos === 'object') ? parsed.topTiempos : {},
        estadisticas: Object.assign(base.estadisticas, (parsed.estadisticas && typeof parsed.estadisticas === 'object') ? parsed.estadisticas : {}),
        logrosExtras: (parsed.logrosExtras && typeof parsed.logrosExtras === 'object') ? parsed.logrosExtras : {},
        medallonesPorFase: (parsed.medallonesPorFase && typeof parsed.medallonesPorFase === 'object') ? parsed.medallonesPorFase : {},
        rivalContra: ['plata', 'oro', 'record'].includes(parsed.rivalContra) ? parsed.rivalContra : 'oro',
        guiasVistas: (parsed.guiasVistas && typeof parsed.guiasVistas === 'object') ? parsed.guiasVistas : {},
        cofresAbiertos: Math.max(0, Number(parsed.cofresAbiertos) || 0),
        monedasAcumuladas: Math.max(0, Number(parsed.monedasAcumuladas) || 0),
        estrellasAldeaTotales: Math.max(0, Number(parsed.estrellasAldeaTotales) || 0),
        modoLibre: !!parsed.modoLibre,
        modoAyuda: !!parsed.modoAyuda,
        personajeId: parsed.personajeId || 'mascota',
        trajeId: parsed.trajeId || 'clasico',
        estelaId: parsed.estelaId || 'ninguna',
        calidadId: parsed.calidadId || null,
        manoMovil: parsed.manoMovil === 'zurdo' ? 'zurdo' : 'diestro',
        escalaMovil: [0.85, 1, 1.15].includes(Number(parsed.escalaMovil)) ? Number(parsed.escalaMovil) : 1,
        limiteFps: Number(parsed.limiteFps) === 30 ? 30 : 60,
        sonidoActivo: parsed.sonidoActivo !== false,
        musicaActiva: parsed.musicaActiva !== false
      };
    } catch {
      return crearEstadoInicial();
    }
  }

  _guardar() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CLAVE_STORAGE, JSON.stringify(this.datos));
      }
    } catch {
      // Ignorar si el almacenamiento está restringido
    }
  }

  estrellasBaseMundo(mundoId) {
    const mundo = MUNDOS.find(m => m.id === mundoId);
    if (!mundo) return 0;
    let suma = 0;
    for (const f of mundo.fases) {
      if (f.esDesafio || f.esEspecial) continue;
      suma += (this.datos.resultados[f.id]?.estrellas || 0);
    }
    return suma;
  }

  estaDesbloqueada(faseId) {
    if (this.datos.modoLibre || this.datos.desbloqueadas[faseId]) return true;
    const { mundo, fase } = obtenerFase(faseId);
    if (fase && fase.id === faseId && fase.desbloqueadaPorDefecto) return true;
    if (fase && fase.id === faseId && fase.esDesafio) {
      return this.estrellasBaseMundo(mundo.id) >= (fase.estrellasRequeridas || 8);
    }
    return false;
  }

  mundoDesbloqueado(mundoId) {
    if (this.datos.modoLibre) return true;
    const mundo = MUNDOS.find(m => m.id === mundoId);
    return mundo ? mundo.fases.some(f => this.estaDesbloqueada(f.id)) : false;
  }

  setModoLibre(v) {
    this.datos.modoLibre = !!v;
    this._guardar();
  }

  setModoAyuda(v) {
    this.datos.modoAyuda = !!v;
    this._guardar();
  }

  setPreferencias(parcial) {
    Object.assign(this.datos, parcial);
    this._guardar();
  }

  resultadoFase(faseId) {
    return this.datos.resultados[faseId] || null;
  }

  estrellasMundo(mundoId) {
    const mundo = MUNDOS.find(m => m.id === mundoId);
    if (!mundo) return { conseguidas: 0, posibles: 15 };
    let conseguidas = 0;
    for (const f of mundo.fases) {
      conseguidas += (this.datos.resultados[f.id]?.estrellas || 0);
    }
    return { conseguidas, posibles: mundo.fases.length * 3 };
  }

  estrellasTotales() {
    const todas = todasLasFases();
    let conseguidas = 0;
    for (const { fase } of todas) {
      conseguidas += (this.datos.resultados[fase.id]?.estrellas || 0);
    }
    return { conseguidas, posibles: todas.length * 3 };
  }

  desafiosSuperados() {
    let n = 0;
    for (const m of MUNDOS) {
      for (const f of m.fases) {
        if (f.esDesafio && (this.datos.resultados[f.id]?.estrellas || 0) >= 1) n++;
      }
    }
    return n;
  }

  personajeDesbloqueado(personajeId) {
    if (this.datos.modoLibre) return true;
    const def = METADATOS_PERSONAJES.find(p => p.id === personajeId);
    if (!def || (!def.estrellasReq && !def.monedasReq)) return true;
    const est = this.estrellasTotales().conseguidas;
    const mon = this.datos.monedasAcumuladas || 0;
    return (def.estrellasReq > 0 && est >= def.estrellasReq)
      || (def.monedasReq > 0 && mon >= def.monedasReq);
  }

  trajeDesbloqueado(trajeId) {
    if (this.datos.modoLibre) return true;
    const def = CATALOGO_TRAJES.find(t => t.id === trajeId);
    if (!def || (!def.estrellasReq && !def.monedasReq && !def.desafiosReq)) return true;
    const est = this.estrellasTotales().conseguidas;
    const mon = this.datos.monedasAcumuladas || 0;
    const des = this.desafiosSuperados();
    return (def.estrellasReq > 0 && est >= def.estrellasReq)
      || (def.monedasReq > 0 && mon >= def.monedasReq)
      || (def.desafiosReq > 0 && des >= def.desafiosReq);
  }

  _capturarEstadoRecompensas() {
    const pjs = new Set(METADATOS_PERSONAJES.filter(p => this.personajeDesbloqueado(p.id)).map(p => p.id));
    const trajes = new Set(CATALOGO_TRAJES.filter(t => this.trajeDesbloqueado(t.id)).map(t => t.id));
    const desafios = new Set();
    for (const m of MUNDOS) {
      for (const f of m.fases) {
        if (f.esDesafio && this.estaDesbloqueada(f.id)) desafios.add(f.id);
      }
    }
    return { pjs, trajes, desafios };
  }

  _diferenciaRecompensas(antes) {
    const nuevos = [];
    for (const m of MUNDOS) {
      for (const f of m.fases) {
        if (f.esDesafio && !antes.desafios.has(f.id) && this.estaDesbloqueada(f.id)) {
          nuevos.push(`🏆 Desafío desbloqueado: ${f.id} · ${f.nombre}`);
          this.datos.desbloqueadas[f.id] = true;
        }
      }
    }
    for (const p of METADATOS_PERSONAJES) {
      if (!antes.pjs.has(p.id) && this.personajeDesbloqueado(p.id)) {
        nuevos.push(`🤖 Nuevo personaje: ${p.nombre}`);
      }
    }
    for (const t of CATALOGO_TRAJES) {
      if (!antes.trajes.has(t.id) && this.trajeDesbloqueado(t.id)) {
        nuevos.push(`${t.icono} Ropa desbloqueada: ${t.nombre}`);
      }
    }
    return nuevos;
  }

  sumarTesorosPartida(monedas = 0, aldeasCompletadas = 0) {
    const antes = this._capturarEstadoRecompensas();
    this.datos.monedasAcumuladas = (this.datos.monedasAcumuladas || 0) + Math.max(0, Math.floor(monedas));
    this.datos.estrellasAldeaTotales = (this.datos.estrellasAldeaTotales || 0) + Math.max(0, Math.floor(aldeasCompletadas));
    const nuevosDesbloqueos = this._diferenciaRecompensas(antes);
    this._guardar();
    return nuevosDesbloqueos;
  }

  siguienteFaseJugable(faseId) {
    const { mundo, fase } = obtenerFase(faseId);
    if (fase && !fase.esDesafio && fase.numero === 4) {
      const desafio = mundo.fases.find(f => f.esDesafio);
      if (desafio && this.estaDesbloqueada(desafio.id) && !this.datos.resultados[desafio.id]) {
        return { mundo, fase: desafio };
      }
    }
    return siguienteFase(faseId);
  }

  primeraFasePendiente() {
    const todas = todasLasFases();
    for (const item of todas) {
      if (!item.fase.esDesafio && this.estaDesbloqueada(item.fase.id) && !this.datos.resultados[item.fase.id]) {
        return item;
      }
    }
    for (const item of todas) {
      if (this.estaDesbloqueada(item.fase.id) && !this.datos.resultados[item.fase.id]) {
        return item;
      }
    }
    return todas[0];
  }

  /**
   * Calcula las estrellas de la partida, acumula monedas/tesoros y devuelve las recompensas desbloqueadas.
   */
  registrarVictoria(fase, tiempo, monedas, totalMonedas, aldeasCompletadas = 0, caidas = null) {
    const antes = this._capturarEstadoRecompensas();
    const evalRes = evaluarVictoria(fase, tiempo, monedas, totalMonedas);
    const { estrellas, estrellaMeta, estrellaMonedas, estrellaTiempo, reqMonedas } = evalRes;

    if (caidas === 0) {
      if (!this.datos.logrosExtras) this.datos.logrosExtras = {};
      this.datos.logrosExtras.sin_caidas = true;
    }

    const previo = this.datos.resultados[fase.id];
    const nuevoRecordTiempo = !previo || tiempo < previo.mejorTiempo;
    this.datos.resultados[fase.id] = Object.assign({}, previo || {}, {
      estrellas: Math.max(estrellas, previo?.estrellas || 0),
      mejorTiempo: previo ? Math.min(tiempo, previo.mejorTiempo) : tiempo,
      mejorMonedas: previo ? Math.max(monedas, previo.mejorMonedas) : monedas,
      totalMonedas
    });

    this.datos.monedasAcumuladas = (this.datos.monedasAcumuladas || 0) + Math.max(0, Math.floor(monedas));
    this.datos.estrellasAldeaTotales = (this.datos.estrellasAldeaTotales || 0) + Math.max(0, Math.floor(aldeasCompletadas));
    this.registrarTopTiempo(fase.id, tiempo);
    if (!this.datos.estadisticas) this.datos.estadisticas = crearEstadoInicial().estadisticas;
    this.datos.estadisticas.fasesCompletadas = (this.datos.estadisticas.fasesCompletadas || 0) + 1;

    const sig = siguienteFase(fase.id);
    let desbloqueoNueva = null;
    if (sig && !this.datos.desbloqueadas[sig.fase.id]) {
      this.datos.desbloqueadas[sig.fase.id] = true;
      desbloqueoNueva = sig;
    }

    const nuevosDesbloqueos = this._diferenciaRecompensas(antes);
    this._guardar();
    return {
      estrellas,
      estrellaMeta,
      estrellaMonedas,
      estrellaTiempo,
      reqMonedas,
      nuevoRecordTiempo,
      desbloqueoNueva,
      nuevosDesbloqueos
    };
  }

  registrarVictoriaContrarreloj(fase, tiempoUsado, tiempoSobrante) {
    const previo = this.datos.resultados[fase.id] || {
      estrellas: 1,
      mejorTiempo: tiempoUsado,
      mejorMonedas: 0,
      totalMonedas: 0
    };
    const limite = fase.tiempoContra || Math.round(fase.metaTiempo * 0.72);
    let medalla = 'bronce';
    if (tiempoSobrante >= limite * 0.25) medalla = 'oro';
    else if (tiempoSobrante >= limite * 0.1) medalla = 'plata';

    const mejorContra = previo.mejorContrarreloj != null
      ? Math.min(previo.mejorContrarreloj, tiempoUsado)
      : tiempoUsado;
    const rango = { bronce: 1, plata: 2, oro: 3 };
    const mejorMedalla = (!previo.medallaContra || rango[medalla] > rango[previo.medallaContra])
      ? medalla
      : previo.medallaContra;

    this.datos.resultados[fase.id] = Object.assign({}, previo, {
      contraSuperado: true,
      contraMejorTiempo: mejorContra,
      contraMedalla: mejorMedalla,
      mejorContrarreloj: mejorContra,
      medallaContra: mejorMedalla
    });
    this._guardar();
    return {
      medalla,
      mejorMedalla,
      nuevoRecordContra: previo.mejorContrarreloj == null || tiempoUsado < previo.mejorContrarreloj
    };
  }

  obtenerFantasmaRecord(faseId) {
    if (!faseId || !this.datos.fantasmasRecord) return null;
    return this.datos.fantasmasRecord[faseId] || null;
  }

  guardarFantasmaRecord(faseId, tiempo, muestras) {
    if (!faseId || !Number.isFinite(tiempo) || tiempo <= 0) return false;
    if (!Array.isArray(muestras) || muestras.length < 2) return false;
    if (!this.datos.fantasmasRecord) this.datos.fantasmasRecord = {};
    const previo = this.datos.fantasmasRecord[faseId];
    if (previo && Number.isFinite(previo.tiempo) && previo.tiempo <= tiempo) {
      return false;
    }
    const maxMuestras = 1400;
    const paso = muestras.length > maxMuestras ? (muestras.length - 1) / (maxMuestras - 1) : 1;
    const compactas = [];
    const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
    if (paso === 1) {
      for (const m of muestras) {
        compactas.push([r2(m[0]), r2(m[1]), r2(m[2]), r2(m[3]), r2(m[4])]);
      }
    } else {
      for (let i = 0; i < maxMuestras; i++) {
        const idx = i === maxMuestras - 1 ? muestras.length - 1 : Math.round(i * paso);
        const m = muestras[idx];
        compactas.push([r2(m[0]), r2(m[1]), r2(m[2]), r2(m[3]), r2(m[4])]);
      }
    }
    this.datos.fantasmasRecord[faseId] = {
      tiempo: r2(tiempo),
      muestras: compactas
    };
    this._guardar();
    return true;
  }

  registrarGemaSecreta(faseId, gemaId = 'gema') {
    if (!faseId) return false;
    if (!this.datos.gemasSecretas) this.datos.gemasSecretas = {};
    const lista = Array.isArray(this.datos.gemasSecretas[faseId])
      ? this.datos.gemasSecretas[faseId]
      : [];
    if (lista.includes(gemaId)) return false;
    lista.push(gemaId);
    this.datos.gemasSecretas[faseId] = lista;
    this._guardar();
    return true;
  }

  totalGemasSecretas() {
    if (!this.datos.gemasSecretas) return 0;
    let total = 0;
    for (const lista of Object.values(this.datos.gemasSecretas)) {
      if (Array.isArray(lista)) total += lista.length;
    }
    return total;
  }

  gemasFase(faseId) {
    const lista = this.datos.gemasSecretas && this.datos.gemasSecretas[faseId];
    return Array.isArray(lista) ? lista.length : 0;
  }

  registrarMedallonEstrella(faseId, indice = 1) {
    if (!faseId) return false;
    if (!this.datos.medallonesPorFase) this.datos.medallonesPorFase = {};
    const lista = Array.isArray(this.datos.medallonesPorFase[faseId])
      ? this.datos.medallonesPorFase[faseId]
      : [];
    const idx = Math.max(1, Math.min(3, Math.round(Number(indice) || 1)));
    if (lista.includes(idx)) return false;
    lista.push(idx);
    lista.sort((a, b) => a - b);
    this.datos.medallonesPorFase[faseId] = lista;
    this._guardar();
    return true;
  }

  medallonesFase(faseId) {
    const lista = this.datos.medallonesPorFase && this.datos.medallonesPorFase[faseId];
    return Array.isArray(lista) ? lista.slice() : [];
  }

  totalMedallonesEstrella() {
    if (!this.datos.medallonesPorFase) return 0;
    let total = 0;
    for (const lista of Object.values(this.datos.medallonesPorFase)) {
      if (Array.isArray(lista)) total += lista.length;
    }
    return total;
  }

  guiaVista(clave) {
    return !!(this.datos.guiasVistas && this.datos.guiasVistas[clave]);
  }

  marcarGuiaVista(clave) {
    if (!clave) return false;
    if (!this.datos.guiasVistas) this.datos.guiasVistas = {};
    if (this.datos.guiasVistas[clave]) return false;
    this.datos.guiasVistas[clave] = true;
    this._guardar();
    return true;
  }

  totalFantasmasRecord() {
    if (!this.datos.fantasmasRecord) return 0;
    return Object.keys(this.datos.fantasmasRecord).length;
  }

  medallasOroContra() {
    if (!this.datos.resultados) return 0;
    let n = 0;
    for (const res of Object.values(this.datos.resultados)) {
      if (res && (res.contraMedalla === 'oro' || res.medallaContra === 'oro')) n++;
    }
    return n;
  }

  registrarCofreAbierto() {
    this.datos.cofresAbiertos = (this.datos.cofresAbiertos || 0) + 1;
    if (!this.datos.estadisticas) this.datos.estadisticas = crearEstadoInicial().estadisticas;
    this.datos.estadisticas.cofresAbiertos = (this.datos.estadisticas.cofresAbiertos || 0) + 1;
    this._guardar();
    return this.datos.cofresAbiertos;
  }

  registrarTopTiempo(faseId, tiempo) {
    if (!faseId || !Number.isFinite(tiempo) || tiempo <= 0) return [];
    if (!this.datos.topTiempos) this.datos.topTiempos = {};
    const lista = Array.isArray(this.datos.topTiempos[faseId]) ? this.datos.topTiempos[faseId].slice() : [];
    lista.push(Math.round(tiempo * 100) / 100);
    lista.sort((a, b) => a - b);
    const top = lista.slice(0, 3);
    this.datos.topTiempos[faseId] = top;
    return top;
  }

  topTiemposFase(faseId) {
    const lista = this.datos.topTiempos && this.datos.topTiempos[faseId];
    return Array.isArray(lista) ? lista : [];
  }

  registrarDesafioDiario(claveDia, tiempo, medalla = 'bronce', estrellas = 1) {
    if (!claveDia) return null;
    if (!this.datos.retosDiarios) this.datos.retosDiarios = {};
    const prev = this.datos.retosDiarios[claveDia] || { intentos: 0 };
    const rango = { bronce: 1, plata: 2, oro: 3 };
    const mejorMedalla = (!prev.medalla || (rango[medalla] || 0) > (rango[prev.medalla] || 0))
      ? medalla
      : prev.medalla;
    const reg = {
      mejorTiempo: prev.mejorTiempo != null ? Math.min(prev.mejorTiempo, tiempo) : tiempo,
      medalla: mejorMedalla,
      estrellas: Math.max(estrellas || 1, prev.estrellas || 0),
      intentos: (prev.intentos || 0) + 1
    };
    this.datos.retosDiarios[claveDia] = reg;
    this.registrarTopTiempo(`diario-${claveDia}`, tiempo);
    if (!this.datos.estadisticas) this.datos.estadisticas = crearEstadoInicial().estadisticas;
    this.datos.estadisticas.fasesCompletadas = (this.datos.estadisticas.fasesCompletadas || 0) + 1;
    this._guardar();
    return reg;
  }

  obtenerDesafioDiario(claveDia) {
    if (!claveDia || !this.datos.retosDiarios) return null;
    return this.datos.retosDiarios[claveDia] || null;
  }

  sumarEstadisticas(delta = {}, guardar = true) {
    if (!this.datos.estadisticas) this.datos.estadisticas = crearEstadoInicial().estadisticas;
    const est = this.datos.estadisticas;
    for (const [k, v] of Object.entries(delta)) {
      if (k in est && Number.isFinite(Number(v)) && Number(v) > 0) {
        est[k] = Math.round(((Number(est[k]) || 0) + Number(v)) * 10) / 10;
      }
    }
    if (guardar) this._guardar();
    return est;
  }

  estelaDesbloqueada(estelaId) {
    if (this.datos.modoLibre) return true;
    const def = CATALOGO_ESTELAS.find(e => e.id === estelaId);
    if (!def || (!def.gemasReq && !def.estrellasReq && !def.desafiosReq)) return true;
    const gemas = this.totalGemasSecretas();
    const est = this.estrellasTotales().conseguidas;
    const des = this.desafiosSuperados();
    return (def.gemasReq > 0 && gemas >= def.gemasReq)
      || (def.estrellasReq > 0 && est >= def.estrellasReq)
      || (def.desafiosReq > 0 && des >= def.desafiosReq);
  }

  evaluarLogros() {
    const numFases = Object.keys(this.datos.resultados || {}).length;
    const gemas = this.totalGemasSecretas();
    const cofres = this.datos.cofresAbiertos || 0;
    const fantasmas = this.totalFantasmasRecord();
    const oros = this.medallasOroContra();
    const aldeas = this.datos.estrellasAldeaTotales || 0;
    const desafios = this.desafiosSuperados();
    const sinCaidas = !!(this.datos.logrosExtras && this.datos.logrosExtras.sin_caidas);

    const estado = {
      primera_cumbre: numFases >= 1,
      sin_caidas: sinCaidas,
      cazador_gemas: gemas >= 1,
      coleccionista_gemas: gemas >= 5 || cofres >= 3,
      fantasma_propio: fantasmas >= 1,
      corredor_oro: oros >= 1,
      alcalde_aldeas: aldeas >= 2,
      vencedor_guardianes: desafios >= 5
    };
    return CATALOGO_LOGROS.map(def => Object.assign({}, def, { conseguido: !!estado[def.id] }));
  }
}
