// Generador determinista de fases aleatorias con geometrías de recorrido variadas
// (islas oceánicas/de lava, gran herradura, espiral, zigzag, desfiladero, descenso) y memoria anti-repetición.
import { MUNDOS, obtenerMundo } from './catalogo-mundos.js';

function mulberry32(a) {
  let t0 = a >>> 0;
  return function () {
    t0 = (t0 + 0x6D2B79F5) >>> 0;
    let t = t0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function azarDe(semilla) {
  const rnd = mulberry32(semilla);
  return {
    next: rnd,
    int: (min, max) => Math.floor(min + (max - min + 1) * rnd()),
    pick: arr => arr[Math.floor(rnd() * arr.length)]
  };
}

export const ESTILOS_RECORRIDO_ALEATORIO = [
  { id: 'azar', nombre: '🎲 Al azar (muy variado)', corto: 'Variado' },
  {
    id: 'islas',
    nombre: '🏝 Islas sobre Mar / Lava',
    corto: 'Islas',
    entornos: ['islas'],
    trazados: ['herradura', 'zigzag', 'ese', 'espiral']
  },
  {
    id: 'herradura',
    nombre: '🧲 Gran Herradura',
    corto: 'Herradura',
    entornos: ['valle', 'canon', 'islas'],
    trazados: ['herradura']
  },
  {
    id: 'zigzag',
    nombre: '🐍 Zigzag de Montaña',
    corto: 'Zigzag',
    entornos: ['valle', 'canon'],
    trazados: ['zigzag']
  },
  {
    id: 'espiral',
    nombre: '🌀 Espiral a la Cumbre',
    corto: 'Espiral',
    entornos: ['valle', 'islas'],
    trazados: ['espiral']
  },
  {
    id: 'canon',
    nombre: '🏜 Desfiladero Profundo',
    corto: 'Cañón',
    entornos: ['canon'],
    trazados: ['ese', 'zigzag', 'herradura']
  },
  {
    id: 'descenso',
    nombre: '⛷ Descenso desde la Cima',
    corto: 'Descenso',
    entornos: ['descenso'],
    trazados: ['ese', 'zigzag', 'espiral', 'cresta_azar']
  }
];

export const TIPOS_FASE_ALEATORIA = [
  {
    id: 'variada',
    icono: '🎲',
    nombre: 'Mixta · Aventura',
    nombreCorto: 'Aventura',
    etiqueta: 'De todo un poco',
    descripcion: 'Cambia de trazado, islas, cañones, aldeas, toboganes y puentes en cada partida.',
    recorridosPref: ['islas', 'herradura', 'zigzag', 'espiral', 'canon', 'descenso'],
    intros: ['directo', 'islas_inicio', 'tobogan_inicio', 'muelles_inicio', 'pasarela', 'trampolin', 'pilares'],
    bloques: [
      'zigzag_islas', 'muralla', 'castillo', 'tobogan_agua', 'salto_canon', 'cueva', 'cascada', 'cornisa', 'tobogan_salto', 'aldea', 'lago_salto',
      'slalom_molinos', 'canon_mixto', 'doble_puente', 'trampolines_canon', 'muro', 'rio', 'tobogan', 'moviles'
    ],
    finales: ['trampolines', 'moviles', 'fragiles', 'pasarela', 'muro', 'molinos', 'abismo']
  },
  {
    id: 'velocidad',
    icono: '⚡',
    nombre: 'Velocidad y Toboganes',
    nombreCorto: 'Velocidad',
    etiqueta: 'Ideal contrarreloj',
    descripcion: 'Descensos vertiginosos, supertuboganes con salto de muelle, placas turbo y slalom.',
    recorridosPref: ['descenso', 'ese_veloz', 'zigzag', 'canon', 'herradura'],
    intros: ['directo', 'tobogan_inicio', 'muelles_inicio', 'descenso'],
    bloques: [
      'tobogan_agua', 'tobogan_salto', 'salto_canon', 'tobogan', 'rampa_descenso', 'slalom_molinos',
      'doble_puente', 'lago_salto', 'trampolines_canon'
    ],
    finales: ['trampolines', 'pasarela', 'molinos']
  },
  {
    id: 'aldea',
    icono: '🏘',
    nombre: 'Ruta de Aldeas',
    nombreCorto: 'Aldeas',
    etiqueta: 'Canales, tejados y campanarios',
    descripcion: 'Ciudades amuralladas con canales, terrazas escalonadas, toldos elásticos, pasarelas de tejados y campanarios.',
    recorridosPref: ['herradura', 'islas', 'zigzag', 'espiral'],
    intros: ['directo', 'pasarela', 'islas_inicio', 'trampolin'],
    bloques: ['aldea', 'muralla', 'castillo', 'doble_puente', 'aldea', 'lago_salto', 'tobogan', 'zigzag_islas', 'slalom_molinos'],
    finales: ['pasarela', 'trampolines', 'moviles']
  },
  {
    id: 'acuatica',
    icono: '🌊',
    nombre: 'Islas, Lagos y Mar',
    nombreCorto: 'Islas',
    etiqueta: 'Mar abierto / Lava',
    descripcion: 'Archipiélagos sobre el mar o magma, balsas, muelles, cañones de agua y puentes dobles.',
    recorridosPref: ['islas', 'islas', 'herradura', 'canon'],
    intros: ['directo', 'islas_inicio', 'pasarela', 'pilares'],
    bloques: ['tobogan_agua', 'salto_canon', 'lago_salto', 'zigzag_islas', 'rio', 'lago', 'doble_puente', 'canon_mixto'],
    finales: ['abismo', 'moviles', 'pasarela']
  },
  {
    id: 'acrobatica',
    icono: '🦘',
    nombre: 'Acrobática y Muelles',
    nombreCorto: 'Acrobática',
    etiqueta: 'Grandes saltos',
    descripcion: 'Espirales y cañones con muelles encadenados, islas en zigzag, muros y supertuboganes.',
    recorridosPref: ['espiral', 'canon', 'islas', 'herradura'],
    intros: ['directo', 'muelles_inicio', 'trampolin', 'islas_inicio'],
    bloques: [
      'trampolines_canon', 'salto_canon', 'zigzag_islas', 'tobogan_salto',
      'trampolines_escalada', 'canon_mixto', 'muro', 'doble_puente'
    ],
    finales: ['trampolines', 'muro', 'moviles']
  },
  {
    id: 'extrema',
    icono: '🔥',
    nombre: 'Desafío Extremo',
    nombreCorto: 'Extrema',
    etiqueta: 'Precisión pura',
    descripcion: 'Desfiladeros, murallas con rastrillo, cuevas, cascadas, cornisas basculantes y aspas.',
    recorridosPref: ['canon', 'islas', 'espiral', 'zigzag'],
    intros: ['directo', 'fragiles', 'muelles_inicio', 'pilares'],
    bloques: [
      'muralla', 'castillo', 'cornisa', 'cueva', 'cascada', 'slalom_molinos', 'canon_mixto', 'fragiles',
      'zigzag_islas', 'muro', 'tobogan_salto', 'moviles', 'rio'
    ],
    finales: ['molinos', 'fragiles', 'muro', 'trampolines']
  },
  {
    id: 'expedicion',
    icono: '🏰',
    nombre: 'Fortalezas y Grutas',
    nombreCorto: 'Fortalezas',
    etiqueta: 'Murallas, castillos y cuevas',
    descripcion: 'Asalta castillos con foso y rastrillo, pasos por murallas almenadas, cuevas y cascadas.',
    recorridosPref: ['canon', 'zigzag', 'herradura', 'espiral'],
    intros: ['directo', 'pasarela', 'descenso', 'pilares'],
    bloques: [
      'castillo', 'muralla', 'cueva', 'cascada', 'cornisa', 'canon_mixto', 'aldea', 'lago_salto', 'muro'
    ],
    finales: ['pasarela', 'moviles', 'trampolines', 'muro']
  }
];

export const DIFICULTADES_ALEATORIAS = [
  { id: 'facil', nombre: 'Fácil', valor: 0.34, ancho: 10.2, factorSalto: 0.80 },
  { id: 'media', nombre: 'Media', valor: 0.58, ancho: 9.0, factorSalto: 0.87 },
  { id: 'dificil', nombre: 'Difícil', valor: 0.78, ancho: 8.2, factorSalto: 0.93 },
  { id: 'extrema', nombre: 'Extrema', valor: 0.92, ancho: 7.5, factorSalto: 0.97 }
];

export const LONGITUDES_ALEATORIAS = [
  { id: 'corta', nombre: 'Corta (2 tramos)', numBloques: 2 },
  { id: 'estandar', nombre: 'Estándar (3 tramos)', numBloques: 3 },
  { id: 'larga', nombre: 'Larga (4 tramos)', numBloques: 4 }
];

const NOMBRES_BLOQUE = {
  aldea: 'Aldea',
  tobogan: 'Tobogán',
  tobogan_agua: 'Tobogán de agua',
  tobogan_salto: 'Supertubogán',
  lago_salto: 'Lago',
  molinos: 'Molinos',
  slalom_molinos: 'Slalom aspas',
  moviles: 'Móviles',
  canon_mixto: 'Cañón mixto',
  salto_canon: 'Cañón lejano',
  zigzag_islas: 'Zigzag islas',
  doble_puente: 'Doble puente',
  rampa_descenso: 'Bajada',
  trampolines_canon: 'Muelles',
  trampolines_escalada: 'Escalada',
  bifurcacion: 'Ruta doble',
  muro: 'Muro',
  pasarela: 'Pasarela',
  rio: 'Río',
  lago: 'Poza',
  fragiles: 'Frágiles',
  abismo: 'Abismo',
  descenso: 'Descenso',
  cueva: 'Cueva',
  cascada: 'Cascada',
  cornisa: 'Cornisa estrecha',
  muralla: 'Muralla',
  castillo: 'Castillo'
};

const NOMBRES_TRAZADO = {
  herradura: 'Herradura',
  espiral: 'Espiral',
  zigzag: 'Zigzag',
  ese: 'Curva en S',
  cresta_azar: 'Cresta libre'
};

const NOMBRES_ENTORNO = {
  islas: 'Islas',
  canon: 'Desfiladero',
  descenso: 'Descenso',
  valle: 'Valle'
};

// Historial ligero de sesión para que partidas aleatorias consecutivas no repitan trazado ni arranque
const historialReciente = [];

export function crearSemillaAleatoria() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return 1000 + (arr[0] % 998999);
  }
  return Math.floor(1000 + Math.random() * 998999);
}

function elegirConEvitacion(rng, candidatos, evitados = []) {
  const evSet = new Set(evitados.filter(Boolean));
  const filtrados = candidatos.filter(x => !evSet.has(x));
  return rng.pick(filtrados.length ? filtrados : candidatos);
}

function construirBloques(tipo, numBloques, entorno, rng, evitarPrimero = null) {
  const elegidos = [];
  if (tipo.id === 'aldea') {
    const enlaces = tipo.bloques.filter(b => b !== 'aldea');
    const posAldea1 = numBloques >= 3 && rng.next() < 0.45 ? 1 : 0;
    for (let i = 0; i < numBloques; i++) {
      if (i === posAldea1 || (numBloques >= 3 && i === posAldea1 + 2 && i < numBloques)) {
        elegidos.push('aldea');
      } else {
        const prev = i > 0 ? elegidos[i - 1] : evitarPrimero;
        elegidos.push(elegirConEvitacion(rng, enlaces, [prev]));
      }
    }
    return elegidos;
  }

  let pool = tipo.bloques.slice();
  if (entorno === 'descenso' && !pool.includes('rampa_descenso')) {
    pool = ['tobogan_salto', 'rampa_descenso', 'tobogan', ...pool];
  } else if (entorno === 'islas' && !pool.includes('zigzag_islas')) {
    pool = ['zigzag_islas', 'lago_salto', ...pool];
  }

  for (let i = 0; i < numBloques; i++) {
    const evitar = i === 0
      ? [evitarPrimero]
      : [elegidos[i - 1], i >= 2 ? elegidos[i - 2] : null];
    elegidos.push(elegirConEvitacion(rng, pool, evitar));
  }
  return elegidos;
}

function resolverEntornoYTrazado(recorridoId, tipo, rng, evitarRecientes) {
  const ultEntornos = evitarRecientes ? historialReciente.slice(-2).map(h => h.entorno) : [];
  const ultTrazados = evitarRecientes ? historialReciente.slice(-2).map(h => h.trazado) : [];

  let recId = recorridoId;
  if (!recId || recId === 'azar') {
    const pref = (tipo.recorridosPref || []).map(r => (r === 'ese_veloz' ? 'descenso' : r));
    const todosIds = ESTILOS_RECORRIDO_ALEATORIO.filter(e => e.id !== 'azar').map(e => e.id);
    const poolRec = pref.length ? [...pref, ...todosIds] : todosIds;
    const ultRecIds = evitarRecientes ? historialReciente.slice(-3).map(h => h.recorridoId) : [];
    recId = elegirConEvitacion(rng, poolRec, ultRecIds);
  }

  const def = ESTILOS_RECORRIDO_ALEATORIO.find(e => e.id === recId) || ESTILOS_RECORRIDO_ALEATORIO[1];
  const entorno = elegirConEvitacion(rng, def.entornos || ['valle', 'islas', 'canon', 'descenso'], ultEntornos);
  const trazado = elegirConEvitacion(rng, def.trazados || ['herradura', 'zigzag', 'espiral', 'ese', 'cresta_azar'], ultTrazados);
  return { recorridoId: def.id, entorno, trazado };
}

/**
 * Genera de forma determinista una configuración de fase aleatoria con geometría y pruebas variadas.
 */
export function generarFaseAleatoria(opciones = {}) {
  const tieneSemillaFija = Number.isFinite(Number(opciones.semilla)) && Number(opciones.semilla) > 0;
  const semillaNum = tieneSemillaFija ? Math.floor(Number(opciones.semilla)) : crearSemillaAleatoria();
  const rng = azarDe(semillaNum);
  const usarMemoria = !tieneSemillaFija && opciones.usarHistorial !== false;

  const ultTipos = usarMemoria ? historialReciente.slice(-1).map(h => h.tipoId) : [];
  const tipoId = opciones.tipoId && opciones.tipoId !== 'azar'
    ? opciones.tipoId
    : elegirConEvitacion(rng, TIPOS_FASE_ALEATORIA.map(t => t.id), ultTipos);
  const tipo = TIPOS_FASE_ALEATORIA.find(t => t.id === tipoId) || TIPOS_FASE_ALEATORIA[0];

  const ultMundos = usarMemoria ? historialReciente.slice(-1).map(h => h.mundoId) : [];
  const mundoId = opciones.mundoId && opciones.mundoId !== 'azar'
    ? opciones.mundoId
    : elegirConEvitacion(rng, MUNDOS.map(m => m.id), ultMundos);
  const mundo = obtenerMundo(mundoId);

  const difId = opciones.dificultadId && opciones.dificultadId !== 'azar'
    ? opciones.dificultadId
    : rng.pick(DIFICULTADES_ALEATORIAS).id;
  const difCfg = DIFICULTADES_ALEATORIAS.find(d => d.id === difId) || DIFICULTADES_ALEATORIAS[1];

  const lonId = opciones.longitudId && LONGITUDES_ALEATORIAS.some(l => l.id === opciones.longitudId)
    ? opciones.longitudId
    : 'estandar';
  const lonCfg = LONGITUDES_ALEATORIAS.find(l => l.id === lonId) || LONGITUDES_ALEATORIAS[1];

  const { recorridoId, entorno, trazado } = resolverEntornoYTrazado(
    opciones.recorridoId || 'azar',
    tipo,
    rng,
    usarMemoria
  );

  const ultIntro = usarMemoria && historialReciente.length ? historialReciente[historialReciente.length - 1].intro : null;
  const ultBloque0 = usarMemoria && historialReciente.length ? historialReciente[historialReciente.length - 1].bloque0 : null;

  const intro = elegirConEvitacion(rng, tipo.intros, [ultIntro]);
  const bloques = construirBloques(tipo, lonCfg.numBloques, entorno, rng, ultBloque0);
  const final = rng.pick(tipo.finales);

  const dificultad = Math.min(0.96, Math.max(0.28, difCfg.valor + (rng.next() - 0.5) * 0.06));
  const ancho = Math.round((difCfg.ancho + (rng.next() - 0.5) * 0.4) * 10) / 10;
  const factorSalto = Math.round(difCfg.factorSalto * 100) / 100;
  const horaBase = mundo.hora || 13.0;
  const hora = Math.round(Math.max(9.8, Math.min(16.0, horaBase + (rng.next() - 0.5) * 2.2)) * 10) / 10;

  const metaTiempo = 60 + lonCfg.numBloques * 18 + Math.round(dificultad * 18);
  const tiempoContra = Math.max(46, Math.round(metaTiempo * 0.68));
  const etqEntorno = NOMBRES_ENTORNO[entorno] || entorno;
  const etqTrazado = NOMBRES_TRAZADO[trazado] || trazado;
  const resumenBloques = bloques.slice(0, 2).map(b => NOMBRES_BLOQUE[b] || b);

  if (usarMemoria) {
    historialReciente.push({
      tipoId: tipo.id,
      mundoId: mundo.id,
      recorridoId,
      entorno,
      trazado,
      intro,
      bloque0: bloques[0]
    });
    if (historialReciente.length > 6) historialReciente.shift();
  }

  const fase = {
    id: `rand-${tipo.id}-${semillaNum}`,
    numero: 1,
    aleatoria: true,
    tipoId: tipo.id,
    tipoNombre: tipo.nombre,
    tipoCorto: tipo.nombreCorto,
    recorridoId,
    dificultadId: difCfg.id,
    longitudId: lonCfg.id,
    entorno,
    trazado,
    inicioCorto: true,
    variarBloques: true,
    hora,
    semilla: semillaNum,
    nombre: `${tipo.nombreCorto} · ${etqEntorno} #${semillaNum}`,
    dificultad,
    ancho,
    factorSalto,
    intro,
    bloques,
    final,
    metaTiempo,
    tiempoContra,
    resumen: `${mundo.nombre} · ${etqEntorno} (${etqTrazado}) · ${resumenBloques.join(' + ')}`
  };

  return {
    mundo,
    fase,
    config: {
      tipoId: tipo.id,
      mundoId: mundo.id,
      recorridoId,
      dificultadId: difCfg.id,
      longitudId: lonCfg.id,
      semilla: semillaNum
    }
  };
}

export function generarFaseSorpresa(contrarreloj = false) {
  return {
    ...generarFaseAleatoria({
      tipoId: 'azar',
      mundoId: 'azar',
      recorridoId: 'azar',
      dificultadId: 'azar',
      longitudId: 'estandar'
    }),
    contrarreloj: !!contrarreloj
  };
}

export function claveDiaActual(fecha = new Date()) {
  const f = fecha instanceof Date ? fecha : new Date(fecha);
  const y = f.getFullYear();
  const m = String(f.getMonth() + 1).padStart(2, '0');
  const d = String(f.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function generarDesafioDelDia(fecha = new Date()) {
  const claveDia = claveDiaActual(fecha);
  const semillaDiaria = Number(claveDia) * 37 + 131;
  const gen = generarFaseAleatoria({
    tipoId: 'azar',
    mundoId: 'azar',
    recorridoId: 'azar',
    dificultadId: 'media',
    longitudId: 'estandar',
    semilla: semillaDiaria,
    usarHistorial: false
  });
  const diaFmt = `${claveDia.slice(6, 8)}/${claveDia.slice(4, 6)}`;
  const fase = Object.assign({}, gen.fase, {
    id: `diario-${claveDia}`,
    esDiario: true,
    claveDia,
    forzarContrarreloj: true,
    nombre: `Reto del Día · ${diaFmt}`
  });
  return {
    mundo: gen.mundo,
    fase,
    config: gen.config,
    claveDia,
    contrarreloj: true
  };
}

export function construirUrlFaseCompartida(baseUrl, mundo, fase, modoContrarreloj = false) {
  if (fase?.esCustom && fase?.configCustom) {
    return construirUrlFaseCustom(baseUrl, fase.configCustom, modoContrarreloj);
  }
  const u = new URL(baseUrl || 'http://localhost/');
  for (const k of ['diario', 'fase', 'aleatoria', 'recorrido', 'mundo', 'dificultad', 'longitud', 'semilla', 'modo', 'directo', 'custom', 'hora', 'entorno', 'trazado', 'bloques']) {
    u.searchParams.delete(k);
  }
  if (fase?.esDiario) {
    u.searchParams.set('diario', '1');
    u.searchParams.set('modo', 'contrarreloj');
  } else if (fase?.aleatoria) {
    u.searchParams.set('aleatoria', fase.tipoId || 'variada');
    u.searchParams.set('recorrido', fase.recorridoId || 'azar');
    u.searchParams.set('mundo', mundo?.id || 'azar');
    u.searchParams.set('dificultad', fase.dificultadId || 'media');
    u.searchParams.set('longitud', fase.longitudId || 'estandar');
    u.searchParams.set('semilla', String(fase.semilla || 4242));
    if (modoContrarreloj) u.searchParams.set('modo', 'contrarreloj');
  } else if (fase?.id) {
    u.searchParams.set('fase', fase.id);
    if (modoContrarreloj) u.searchParams.set('modo', 'contrarreloj');
  }
  return u.toString();
}

export const HORAS_CONSTRUCTOR = [
  { id: 'amanecer', nombre: 'Amanecer', hora: 7.4 },
  { id: 'dia', nombre: 'Mediodía', hora: 12.2 },
  { id: 'atardecer', nombre: 'Atardecer', hora: 18.1 },
  { id: 'noche', nombre: 'Noche estrellada', hora: 22.8 }
];

export const BLOQUES_CONSTRUCTOR = [
  { id: 'aldea', icono: '🏘', nombre: 'Aldea' },
  { id: 'tobogan_agua', icono: '🌊', nombre: 'Tobogán agua' },
  { id: 'salto_canon', icono: '💥', nombre: 'Cañón lejano' },
  { id: 'zigzag_islas', icono: '🏝', nombre: 'Zigzag islas' },
  { id: 'doble_puente', icono: '🌉', nombre: 'Doble puente' },
  { id: 'molinos', icono: '🌀', nombre: 'Molinos' },
  { id: 'cueva', icono: '🦇', nombre: 'Cueva' },
  { id: 'castillo', icono: '🏰', nombre: 'Castillo' },
  { id: 'muralla', icono: '🧱', nombre: 'Muralla' },
  { id: 'trampolines_escalada', icono: '🍄', nombre: 'Escalada' }
];

const ENTORNOS_VALIDOS_CUSTOM = ['valle', 'islas', 'canon', 'descenso'];
const TRAZADOS_VALIDOS_CUSTOM = ['herradura', 'zigzag', 'ese', 'espiral', 'cresta_azar'];

export function generarFaseCustom({
  mundoId = 'aurora',
  horaId = null,
  entorno = 'islas',
  trazado = 'herradura',
  bloques = ['aldea', 'salto_canon', 'castillo'],
  dificultadId = 'media',
  semilla = null,
  nombre = null
} = {}) {
  const mundo = obtenerMundo(mundoId);
  const difCfg = DIFICULTADES_ALEATORIAS.find(d => d.id === dificultadId) || DIFICULTADES_ALEATORIAS[1];
  const semillaNum = Number.isFinite(Number(semilla)) && Number(semilla) > 0
    ? Math.floor(Number(semilla))
    : crearSemillaAleatoria();
  const entornoOk = ENTORNOS_VALIDOS_CUSTOM.includes(entorno) ? entorno : 'valle';
  const trazadoOk = TRAZADOS_VALIDOS_CUSTOM.includes(trazado) ? trazado : 'herradura';
  const horaCfg = HORAS_CONSTRUCTOR.find(h => h.id === horaId) || null;
  const hora = horaCfg ? horaCfg.hora : (mundo.bioma === 'aurora' ? 22.8 : mundo.hora);

  const bloquesLimpios = (Array.isArray(bloques) ? bloques : String(bloques || '').split(','))
    .map(b => String(b || '').trim())
    .filter(b => b && Object.prototype.hasOwnProperty.call(NOMBRES_BLOQUE, b))
    .slice(0, 5);
  const bloquesFinal = bloquesLimpios.length >= 2 ? bloquesLimpios : ['aldea', 'salto_canon', 'castillo'];

  const metaTiempo = 56 + bloquesFinal.length * 19 + Math.round(difCfg.valor * 18);
  const tiempoContra = Math.max(44, Math.round(metaTiempo * 0.68));
  const resumenBloques = bloquesFinal.map(b => NOMBRES_BLOQUE[b] || b).join(' → ');
  const configCustom = {
    mundoId: mundo.id,
    horaId: horaCfg ? horaCfg.id : (mundo.bioma === 'aurora' ? 'noche' : 'dia'),
    entorno: entornoOk,
    trazado: trazadoOk,
    bloques: bloquesFinal.slice(),
    dificultadId: difCfg.id,
    semilla: semillaNum
  };

  const fase = {
    id: `custom-${semillaNum}`,
    numero: 1,
    esCustom: true,
    aleatoria: true,
    tipoId: 'constructor',
    tipoNombre: 'Constructor',
    tipoCorto: 'Custom',
    entorno: entornoOk,
    trazado: trazadoOk,
    inicioCorto: true,
    variarBloques: false,
    hora,
    semilla: semillaNum,
    nombre: nombre || `Mi Fase · ${mundo.nombre}`,
    dificultad: difCfg.valor,
    ancho: difCfg.ancho,
    factorSalto: difCfg.factorSalto,
    intro: bloquesFinal[0] === 'tobogan_agua' ? 'tobogan_entrada' : 'directo',
    bloques: bloquesFinal,
    final: difCfg.valor > 0.72 ? 'moviles' : 'pasarela',
    metaTiempo,
    tiempoContra,
    resumen: `${mundo.nombre} · ${NOMBRES_ENTORNO[entornoOk] || entornoOk} (${NOMBRES_TRAZADO[trazadoOk] || trazadoOk}) · ${resumenBloques}`,
    configCustom
  };

  return { mundo, fase, config: configCustom };
}

export function construirUrlFaseCustom(baseUrl, configCustom = {}, modoContrarreloj = false) {
  const u = new URL(baseUrl || 'http://localhost/');
  for (const k of ['diario', 'fase', 'aleatoria', 'recorrido', 'mundo', 'dificultad', 'longitud', 'semilla', 'modo', 'directo', 'custom', 'hora', 'entorno', 'trazado', 'bloques']) {
    u.searchParams.delete(k);
  }
  u.searchParams.set('custom', '1');
  u.searchParams.set('mundo', configCustom.mundoId || 'aurora');
  u.searchParams.set('hora', configCustom.horaId || 'dia');
  u.searchParams.set('entorno', configCustom.entorno || 'islas');
  u.searchParams.set('trazado', configCustom.trazado || 'herradura');
  u.searchParams.set('dificultad', configCustom.dificultadId || 'media');
  u.searchParams.set('semilla', String(configCustom.semilla || 4242));
  const bl = Array.isArray(configCustom.bloques) ? configCustom.bloques : ['aldea', 'salto_canon', 'castillo'];
  u.searchParams.set('bloques', bl.join(','));
  if (modoContrarreloj) u.searchParams.set('modo', 'contrarreloj');
  return u.toString();
}

export function parsearFaseCustomUrl(searchParams) {
  if (!searchParams || searchParams.get('custom') !== '1') return null;
  const bloquesRaw = (searchParams.get('bloques') || '').split(',').map(s => s.trim()).filter(Boolean);
  return generarFaseCustom({
    mundoId: searchParams.get('mundo') || 'aurora',
    horaId: searchParams.get('hora') || null,
    entorno: searchParams.get('entorno') || 'islas',
    trazado: searchParams.get('trazado') || 'herradura',
    dificultadId: searchParams.get('dificultad') || 'media',
    semilla: searchParams.get('semilla') || 4242,
    bloques: bloquesRaw
  });
}
