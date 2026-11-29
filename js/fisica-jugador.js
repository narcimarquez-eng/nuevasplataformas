// Motor de física y colisiones para plataformas 3D (ESM puro, sin DOM ni Three.js).
// Calibrado a Escenario.SALTO ({ largo: 5, alto: 2.4 }) para garantizar que todo nivel
// validado por Mundos- sea cómodo, divertido y 100 % superable.

export const PARAMETROS_FISICA = {
  radio: 0.38,
  altura: 1.75,
  velMax: 8.4,
  acelSuelo: 44,
  frenoSuelo: 50,
  acelAire: 34,
  frenoAire: 8,
  vSalto: 11.7,       // Altura máx ≈ 2,85 m (> 2,4 m); alcance > 6,8 m (> 5 m)
  gSubida: 24,
  gCaida: 34,
  gCorteSalto: 56,    // Soltar salto pronto recorta la altura
  velCaidaMax: 32,
  coyoteTime: 0.14,
  jumpBuffer: 0.14,
  subidaPaso: 0.55,   // Escalón caminable sin saltar
  pendienteMax: 1.22  // ~50°: paredes/cortados bloquean subir andando
};

const DEG = Math.PI / 180;

function aLocalObb(wx, wz, obb) {
  const dx = wx - obb.x;
  const dz = wz - obb.z;
  return {
    lx: dx * obb.cos - dz * obb.sin,
    lz: dx * obb.sin + dz * obb.cos
  };
}

function aMundoObb(lx, lz, obb) {
  return {
    x: obb.x + lx * obb.cos + lz * obb.sin,
    z: obb.z - lx * obb.sin + lz * obb.cos
  };
}

/**
 * Precalcula colisionadores de plataformas, agua, monedas, checkpoints, inicio y meta.
 */
export function prepararColisionesNivel(esc, Escenario) {
  const plataformas = [];
  const aguas = [];
  const lagos = [];
  const monedas = [];
  const potenciadores = [];
  const obstaculos = [];
  const arosTiempo = [];
  const estrellasAldea = [];
  const checkpoints = [];
  let inicio = { x: 0, z: 0, y: Escenario.alturaEn(esc, 0, 0), rotY: 0 };
  let meta = null;

  for (const el of esc.elementos || []) {
    const sueloEl = Escenario.alturaEn(esc, el.x, el.z);
    const yBase = sueloEl + (el.y || 0);
    const rad = (el.rotY || 0) * DEG;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const p = el.props || {};

    if (el.tipo === 'plataforma') {
      const grosor = p.grosor || 1;
      const semiancho = (p.ancho || 4) * 0.5;
      const semifondo = (p.fondo || 4) * 0.5;
      const yTop = yBase + grosor;
      const esTableroFino = p.estilo === 'madera' || p.estilo === 'balcon'
        || p.estilo === 'pasarela_tejado' || p.estilo === 'toldo_rebote' || p.estilo === 'puente_urbano';
      const yBot = yBase + (esTableroFino ? Math.max(0, grosor - 0.42) : 0);
      const rebote = p.rebote || (p.estilo === 'trampolin' ? 16.5 : (p.estilo === 'toldo_rebote' ? 15.2 : 0));
      const fragil = !!(p.fragil || p.estilo === 'fragil');
      const movil = p.movil ? {
        ejeLocal: p.movil.ejeLocal || 'x',
        amp: Number(p.movil.amp) || 0,
        vel: Number(p.movil.vel) || 1.2,
        fase: Number(p.movil.fase) || 0
      } : null;
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho,
        semifondo,
        grosor,
        yTop,
        yBot,
        baseYTop: yTop,
        baseYBot: yBot,
        prevYTop: yTop,
        estilo: p.estilo || 'color',
        esTurboSuelo: p.estilo === 'turbo_suelo',
        rebote,
        movil,
        fragil,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'casita') {
      const alto = p.alto || 4.8;
      const semiancho = (p.ancho || 7.6) * 0.44;
      const semifondo = (p.fondo || 6.6) * 0.44;
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho,
        semifondo,
        grosor: alto,
        yTop: yBase + alto,
        yBot: yBase,
        baseYTop: yBase + alto,
        baseYBot: yBase,
        prevYTop: yBase + alto,
        estilo: 'piedra',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'torre_campanario') {
      const alto = p.alto || 6.4;
      const semilado = (p.ancho || 3.8) * 0.5;
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho: semilado,
        semifondo: semilado,
        grosor: alto,
        yTop: yBase + alto,
        yBot: yBase,
        baseYTop: yBase + alto,
        baseYBot: yBase,
        prevYTop: yBase + alto,
        estilo: 'piedra',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'puerta_ciudad') {
      const vano = p.vano || 13.6;
      const altoArco = p.alto || 5.6;
      // Adarve superior caminable sin bloquear el paso bajo el arco (0 .. altoArco - 0.95 m libres)
      plataformas.push({
        id: el.id + '_adarve',
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho: (vano + 3.6) * 0.5,
        semifondo: 1.2,
        grosor: 0.9,
        yTop: yBase + altoArco,
        yBot: yBase + altoArco - 0.9,
        baseYTop: yBase + altoArco,
        baseYBot: yBase + altoArco - 0.9,
        prevYTop: yBase + altoArco,
        estilo: 'piedra',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
      for (const sx of [-1, 1]) {
        const tx = el.x + (sx * (vano * 0.5 + 1.85)) * cos;
        const tz = el.z - (sx * (vano * 0.5 + 1.85)) * sin;
        plataformas.push({
          id: el.id + (sx > 0 ? '_tDer' : '_tIzq'),
          x: tx,
          z: tz,
          baseX: tx,
          baseZ: tz,
          prevX: tx,
          prevZ: tz,
          rotY: el.rotY || 0,
          cos,
          sin,
          semiancho: 1.9,
          semifondo: 1.9,
          grosor: 7.5,
          yTop: yBase + 7.5,
          yBot: yBase,
          baseYTop: yBase + 7.5,
          baseYBot: yBase,
          prevYTop: yBase + 7.5,
          estilo: 'piedra',
          esTurboSuelo: false,
          rebote: 0,
          movil: null,
          fragil: false,
          estadoFragil: 'firme',
          tFragil: 0,
          duracionTemblor: 0.85,
          duracionRespawn: 2.8
        });
      }
    } else if (el.tipo === 'pieza_pueblo' && p.pieza === 'fuente') {
      const alto = 1.05 * (p.escala || 1);
      const radioF = 1.65 * (p.escala || 1);
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho: radioF,
        semifondo: radioF,
        grosor: alto,
        yTop: yBase + alto,
        yBot: yBase,
        baseYTop: yBase + alto,
        baseYBot: yBase,
        prevYTop: yBase + alto,
        estilo: 'piedra',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'puesto_mercado') {
      const escP = p.escala || 1;
      const alto = 1.25 * escP;
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho: 2.0 * escP,
        semifondo: 1.35 * escP,
        grosor: alto,
        yTop: yBase + alto,
        yBot: yBase,
        baseYTop: yBase + alto,
        baseYBot: yBase,
        prevYTop: yBase + alto,
        estilo: 'madera',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'estrella_aldea') {
      estrellasAldea.push({
        id: el.id,
        aldeaId: p.aldeaId || 1,
        orden: p.orden || 1,
        x: el.x,
        y: yBase + 0.9,
        z: el.z,
        recogida: false
      });
    } else if (el.tipo === 'agua') {
      aguas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        cos,
        sin,
        semiancho: (p.ancho || 10) * 0.5,
        semifondo: (p.largo || 10) * 0.5,
        yNivel: yBase
      });
    } else if (el.tipo === 'lago') {
      lagos.push({
        id: el.id,
        x: el.x,
        z: el.z,
        radio: p.radio || 20,
        yNivel: sueloEl + (p.nivel || 0)
      });
    } else if (el.tipo === 'moneda') {
      monedas.push({
        id: el.id,
        x: el.x,
        y: yBase + 1.0,
        z: el.z,
        radio: 1.05 * (p.tam || 1),
        recogida: false
      });
    } else if (el.tipo === 'potenciador') {
      potenciadores.push({
        id: el.id,
        x: el.x,
        y: yBase + 1.1,
        z: el.z,
        poder: p.poder || 'turbo',
        duracion: p.duracion || 9,
        recogida: false
      });
    } else if (el.tipo === 'obstaculo') {
      obstaculos.push({
        id: el.id,
        subtipo: p.subtipo || 'barra',
        x: el.x,
        y: yBase,
        z: el.z,
        rotYRad: rad,
        radio: p.radio || 4.1,
        vel: p.vel || 1.65,
        fase: p.fase || 0,
        alto: p.alto || 0.72
      });
    } else if (el.tipo === 'aro_tiempo') {
      arosTiempo.push({
        id: el.id,
        x: el.x,
        y: yBase,
        z: el.z,
        radio: p.radio || 2.3,
        segundos: p.segundos || 5,
        usado: false
      });
    } else if (el.tipo === 'checkpoint') {
      checkpoints.push({
        id: el.id,
        orden: p.orden || checkpoints.length + 1,
        x: el.x,
        y: yBase,
        z: el.z,
        cos,
        sin,
        semiancho: (p.ancho || 10) * 0.5,
        alto: p.alto || 5,
        rotY: el.rotY || 0,
        activado: false
      });
    } else if (el.tipo === 'inicio') {
      inicio = {
        x: el.x,
        y: yBase + 0.05,
        z: el.z,
        rotY: el.rotY || 0
      };
    } else if (el.tipo === 'meta') {
      meta = {
        id: el.id,
        x: el.x,
        y: yBase,
        z: el.z,
        cos,
        sin,
        semiancho: (p.ancho || 12) * 0.5,
        alto: p.alto || 6,
        rotY: el.rotY || 0
      };
    }
  }

  checkpoints.sort((a, b) => a.orden - b.orden);

  const eje = (esc.juego && esc.juego.eje) || null;
  const tramos = (esc.juego && esc.juego.tramos) || null;
  const toboganesPuntos = [];
  if (eje && tramos) {
    for (const tr of tramos) {
      if (tr.tipo !== 'tobogan') continue;
      for (const q of eje) {
        if (q.s >= tr.s0 + 1 && q.s <= tr.s1 - 1) {
          toboganesPuntos.push({ x: q.x, z: q.z, tx: q.tx, tz: q.tz });
        }
      }
    }
  }

  return {
    plataformas,
    aguas,
    lagos,
    monedas,
    potenciadores,
    obstaculos,
    arosTiempo,
    estrellasAldea,
    toboganesPuntos,
    checkpoints,
    inicio,
    meta,
    tiempoPlataformas: 0,
    eje,
    tramos
  };
}

/**
 * Crea el estado inicial del jugador sobre el punto de inicio.
 */
export function crearEstadoJugador(colisiones, opts = {}) {
  const ini = colisiones.inicio;
  const tiempoLimite = Number(opts.tiempoLimite) || 0;
  return {
    x: ini.x,
    y: ini.y,
    z: ini.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: (ini.rotY || 0) * DEG,
    enSuelo: true,
    enPlataforma: null,
    enImpulso: false,
    dobleSaltoDisp: false,
    saltosAereosRestantes: 0,
    tGiroDobleSalto: 0,
    inerciaPlatX: 0,
    inerciaPlatZ: 0,
    enTobogan: false,
    tInvulnGolpe: 0,
    tTurboPad: 0,
    tImpulsoDash: 0,
    tRecargaImpulso: 0,
    impulsoPrevio: false,
    impulsoAereoUsado: false,
    dirImpulsoX: 0,
    dirImpulsoZ: 1,
    poderes: {
      turbo: 0,
      supersalto: 0,
      iman: 0,
      escudo: false
    },
    superficie: 'tierra',
    tCoyote: PARAMETROS_FISICA.coyoteTime,
    tBufferSalto: 0,
    saltando: false,
    saltoPrevio: false,
    puntoControl: { x: ini.x, y: ini.y, z: ini.z, rotY: ini.rotY || 0, orden: 0 },
    ultimoSueloSeguro: { x: ini.x, y: ini.y, z: ini.z, yaw: (ini.rotY || 0) * DEG },
    ultimoSueloY: ini.y,
    tiempoNivel: 0,
    modoContrarreloj: !!opts.contrarreloj,
    tiempoLimite,
    tiempoRestante: tiempoLimite,
    tiempoAgotado: false,
    comboMonedas: 0,
    tCombo: 0,
    monedasRecogidas: 0,
    estrellasAldeaPorId: {},
    aldeasCompletadas: 0,
    metaAlcanzada: false,
    reapariciones: 0
  };
}

function soporteTerreno(esc, Escenario, x, z, yActual, R) {
  const hc = Escenario.alturaEn(esc, x, z);
  const d = R * 0.65;
  const muestras = [
    hc,
    Escenario.alturaEn(esc, x + d, z),
    Escenario.alturaEn(esc, x - d, z),
    Escenario.alturaEn(esc, x, z + d),
    Escenario.alturaEn(esc, x, z - d)
  ];
  let maxCaminable = hc;
  for (const h of muestras) {
    if (h <= yActual + PARAMETROS_FISICA.subidaPaso && h > maxCaminable) {
      maxCaminable = h;
    }
  }
  return maxCaminable;
}

function pendienteEn(esc, Escenario, x, z) {
  const eps = 0.6;
  const hx = (Escenario.alturaEn(esc, x + eps, z) - Escenario.alturaEn(esc, x - eps, z)) / (2 * eps);
  const hz = (Escenario.alturaEn(esc, x, z + eps) - Escenario.alturaEn(esc, x, z - eps)) / (2 * eps);
  return { gx: hx, gz: hz, mag: Math.hypot(hx, hz) };
}

function detectarSuperficie(esc, Escenario, estado) {
  if (estado.enPlataforma) {
    const est = estado.enPlataforma.estilo;
    if (est === 'madera' || est === 'trampolin') return 'madera';
    if (est === 'piedra' || est === 'turbo_suelo') return 'piedra';
    if (est === 'balsa') {
      const b = esc.terreno.bioma;
      if (b === 'nevado') return 'nieve';
      if (b === 'volcanico') return 'roca';
      return 'madera';
    }
    if (est === 'fragil') {
      const b = esc.terreno.bioma;
      if (b === 'nevado') return 'nieve';
      if (b === 'desierto') return 'arena';
      if (b === 'volcanico') return 'roca';
      return 'madera';
    }
    if (est === 'islote') {
      const b = esc.terreno.bioma;
      if (b === 'desierto') return 'arena';
      if (b === 'nevado') return 'nieve';
      if (b === 'volcanico') return 'roca';
      return 'hierba';
    }
  }
  const g = Escenario.aRejilla(esc, estado.x, estado.z);
  const i = Math.max(0, Math.min(esc.terreno.res - 1, Math.round(g.gi)));
  const j = Math.max(0, Math.min(esc.terreno.res - 1, Math.round(g.gj)));
  const mat = Escenario.materialEn(esc, i, j);
  if (mat === 1 || mat === 2 || mat === 10) return 'hierba';
  if (mat === 5) return 'arena';
  if (mat === 6 || mat === 12) return 'nieve';
  if (mat === 4 || mat >= 14) return 'roca';
  return 'tierra';
}

function puntoEnAgua(esc, Escenario, colisiones, x, y, z) {
  for (const ag of colisiones.aguas) {
    if (y <= ag.yNivel + 0.15) {
      const { lx, lz } = aLocalObb(x, z, ag);
      if (Math.abs(lx) <= ag.semiancho && Math.abs(lz) <= ag.semifondo) {
        if (Escenario.alturaEn(esc, x, z) < ag.yNivel - 0.1) return ag.yNivel;
      }
    }
  }
  for (const lg of colisiones.lagos) {
    if (y <= lg.yNivel + 0.15 && Math.hypot(x - lg.x, z - lg.z) <= lg.radio * 1.05) {
      if (Escenario.alturaEn(esc, x, z) < lg.yNivel - 0.1) return lg.yNivel;
    }
  }
  if (esc.terreno.agua && esc.terreno.agua.activa && y <= esc.terreno.agua.nivel + 0.15) {
    return esc.terreno.agua.nivel;
  }
  return null;
}

function cotaMinimaSegura(estado, colisiones) {
  let ref = estado.ultimoSueloY;
  if (colisiones.eje && colisiones.tramos) {
    let mejorD2 = Infinity;
    let mejorS = 0;
    for (const q of colisiones.eje) {
      const d2 = (q.x - estado.x) ** 2 + (q.z - estado.z) ** 2;
      if (d2 < mejorD2) { mejorD2 = d2; mejorS = q.s; }
    }
    if (mejorD2 < 28 * 28) {
      for (const tr of colisiones.tramos) {
        if (mejorS >= tr.s0 - 2 && mejorS <= tr.s1 + 2) {
          ref = Math.min(ref, Math.min(tr.h0, tr.h1));
          break;
        }
      }
    }
  }
  return ref - 13.5;
}

function buscarToboganEn(colisiones, x, z) {
  const pts = colisiones.toboganesPuntos;
  if (!pts || !pts.length) return null;
  let mejor = null;
  let mejorD2 = 30.25; // radio 5.5 m
  for (const p of pts) {
    const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
    if (d2 < mejorD2) {
      mejorD2 = d2;
      mejor = p;
    }
  }
  return mejor;
}

/**
 * Reaparece al jugador en su último punto de control (o inicio).
 */
export function reaparecerJugador(estado, colisiones = null) {
  const cp = estado.puntoControl;
  estado.x = cp.x;
  estado.y = cp.y + 0.05;
  estado.z = cp.z;
  estado.vx = 0;
  estado.vy = 0;
  estado.vz = 0;
  estado.yaw = (cp.rotY || 0) * DEG;
  estado.enSuelo = true;
  estado.enPlataforma = null;
  estado.enImpulso = false;
  estado.dobleSaltoDisp = false;
  estado.saltosAereosRestantes = 0;
  estado.tGiroDobleSalto = 0;
  estado.inerciaPlatX = 0;
  estado.inerciaPlatZ = 0;
  estado.enTobogan = false;
  estado.tTurboPad = 0;
  estado.tImpulsoDash = 0;
  estado.impulsoAereoUsado = false;
  estado.tInvulnGolpe = 0.5;
  estado.tCoyote = PARAMETROS_FISICA.coyoteTime;
  estado.tBufferSalto = 0;
  estado.saltando = false;
  estado.ultimoSueloY = cp.y;
  estado.ultimoSueloSeguro = { x: cp.x, y: cp.y, z: cp.z, yaw: (cp.rotY || 0) * DEG };
  estado.reapariciones++;

  if (colisiones && colisiones.plataformas) {
    for (const pl of colisiones.plataformas) {
      if (pl.fragil) {
        pl.estadoFragil = 'firme';
        pl.tFragil = 0;
      }
    }
  }
}

/**
 * Avanza la física del jugador un intervalo dt (segundos).
 * entrada = { moverX, moverZ, saltar } donde moverX/moverZ están en espacio mundo.
 */
export function actualizarJugador(estado, entrada, dt, esc, colisiones, Escenario) {
  const eventos = [];
  if (dt <= 0) return eventos;
  const clampedDt = Math.min(dt, 0.05);
  if (!estado.metaAlcanzada && !estado.tiempoAgotado) {
    estado.tiempoNivel += clampedDt;
    if (estado.modoContrarreloj) {
      estado.tiempoRestante = Math.max(0, estado.tiempoRestante - clampedDt);
      if (estado.tiempoRestante <= 0) {
        estado.tiempoAgotado = true;
        eventos.push('tiempo_agotado');
      }
    }
  }

  // Temporizadores de potenciadores, invulnerabilidad y combo
  if (estado.poderes) {
    estado.poderes.turbo = Math.max(0, estado.poderes.turbo - clampedDt);
    estado.poderes.supersalto = Math.max(0, estado.poderes.supersalto - clampedDt);
    estado.poderes.iman = Math.max(0, estado.poderes.iman - clampedDt);
  }
  estado.tInvulnGolpe = Math.max(0, (estado.tInvulnGolpe || 0) - clampedDt);
  estado.tTurboPad = Math.max(0, (estado.tTurboPad || 0) - clampedDt);
  estado.tImpulsoDash = Math.max(0, (estado.tImpulsoDash || 0) - clampedDt);
  estado.tRecargaImpulso = Math.max(0, (estado.tRecargaImpulso || 0) - clampedDt);
  estado.tGiroDobleSalto = Math.max(0, (estado.tGiroDobleSalto || 0) - clampedDt);
  if (estado.tCombo > 0) {
    estado.tCombo = Math.max(0, estado.tCombo - clampedDt);
    if (estado.tCombo === 0) estado.comboMonedas = 0;
  }

  const pulsoSalto = !!entrada.saltar && !estado.saltoPrevio;
  estado.saltoPrevio = !!entrada.saltar;
  if (pulsoSalto) estado.tBufferSalto = PARAMETROS_FISICA.jumpBuffer;
  else estado.tBufferSalto = Math.max(0, estado.tBufferSalto - clampedDt);

  const magEntrada = Math.hypot(entrada.moverX || 0, entrada.moverZ || 0);
  const dirX = magEntrada > 0.01 ? (entrada.moverX || 0) / Math.max(1, magEntrada) : 0;
  const dirZ = magEntrada > 0.01 ? (entrada.moverZ || 0) / Math.max(1, magEntrada) : 0;
  const intensidad = Math.min(1, magEntrada);

  // Impulso / Dash (1 aéreo máximo hasta volver a pisar suelo)
  const pulsoImpulso = !!entrada.impulso && !estado.impulsoPrevio;
  estado.impulsoPrevio = !!entrada.impulso;
  if (pulsoImpulso && estado.tRecargaImpulso <= 0 && !estado.metaAlcanzada && !estado.tiempoAgotado
    && (estado.enSuelo || !estado.impulsoAereoUsado)) {
    const dxDash = magEntrada > 0.1 ? dirX : Math.sin(estado.yaw);
    const dzDash = magEntrada > 0.1 ? dirZ : Math.cos(estado.yaw);
    const nDash = Math.hypot(dxDash, dzDash) || 1;
    estado.dirImpulsoX = dxDash / nDash;
    estado.dirImpulsoZ = dzDash / nDash;
    estado.tImpulsoDash = 0.22;
    estado.tRecargaImpulso = 1.2;
    if (!estado.enSuelo) {
      estado.impulsoAereoUsado = true;
      estado.vy = Math.max(estado.vy, 2.5);
    }
    eventos.push('impulso_dash');
  }

  const P = PARAMETROS_FISICA;
  const pasos = Math.max(1, Math.ceil(clampedDt / (1 / 120)));
  const hDt = clampedDt / pasos;
  const halfMap = esc.terreno.tam * 0.5 - 2;

  for (let p = 0; p < pasos; p++) {
    const estabaEnSuelo = estado.enSuelo;

    // 0. Plataformas dinámicas (móviles y quebradizas)
    colisiones.tiempoPlataformas = (colisiones.tiempoPlataformas || 0) + hDt;
    const tPlat = colisiones.tiempoPlataformas;
    for (const pl of colisiones.plataformas) {
      if (pl.movil) {
        pl.prevX = pl.x;
        pl.prevZ = pl.z;
        pl.prevYTop = pl.yTop;
        const m = pl.movil;
        const sRaw = Math.sin(tPlat * m.vel + m.fase);
        // Parada suave en los extremos (±1) conservando la amplitud exacta
        const sSuave = Math.max(-1, Math.min(1, sRaw * (1.12 - 0.12 * sRaw * sRaw)));
        const off = sSuave * m.amp;
        if (m.ejeLocal === 'x') {
          pl.x = pl.baseX + off * pl.cos;
          pl.z = pl.baseZ - off * pl.sin;
        } else if (m.ejeLocal === 'z') {
          pl.x = pl.baseX + off * pl.sin;
          pl.z = pl.baseZ + off * pl.cos;
        } else if (m.ejeLocal === 'y') {
          pl.yTop = pl.baseYTop + off;
          pl.yBot = pl.baseYBot + off;
        } else if (m.ejeLocal === 'circular') {
          const off2 = Math.cos(tPlat * m.vel + m.fase) * (m.amp2 || m.amp * 0.65);
          pl.x = pl.baseX + off * pl.cos + off2 * pl.sin;
          pl.z = pl.baseZ - off * pl.sin + off2 * pl.cos;
        }
        pl.vx = (pl.x - pl.prevX) / hDt;
        pl.vy = (pl.yTop - pl.prevYTop) / hDt;
        pl.vz = (pl.z - pl.prevZ) / hDt;
      }
      if (pl.fragil) {
        if (pl.estadoFragil === 'temblando') {
          pl.tFragil += hDt;
          if (pl.tFragil >= pl.duracionTemblor) {
            pl.estadoFragil = 'caida';
            pl.tFragil = 0;
            eventos.push({ tipo: 'fragil_cae', id: pl.id });
            if (estado.enPlataforma === pl) {
              estado.enSuelo = false;
              estado.enPlataforma = null;
            }
          }
        } else if (pl.estadoFragil === 'caida') {
          pl.tFragil += hDt;
          if (pl.tFragil >= pl.duracionRespawn) {
            pl.estadoFragil = 'firme';
            pl.tFragil = 0;
          }
        }
      }
    }

    // Arrastre sólido y exacto cuando el jugador está subido a una plataforma móvil
    if (estado.enSuelo && estado.enPlataforma && estado.enPlataforma.movil && estado.enPlataforma.estadoFragil !== 'caida') {
      const pm = estado.enPlataforma;
      estado.x += pm.x - pm.prevX;
      estado.y += pm.yTop - pm.prevYTop;
      estado.z += pm.z - pm.prevZ;
      estado.ultimoSueloY = estado.y;
    }

    if (!estado.enSuelo && (estado.inerciaPlatX || estado.inerciaPlatZ)) {
      const amort = Math.max(0, 1 - 1.7 * hDt);
      estado.inerciaPlatX *= amort;
      estado.inerciaPlatZ *= amort;
    }

    // Detección de tobogán
    const tob = estado.enSuelo && !estado.enPlataforma ? buscarToboganEn(colisiones, estado.x, estado.z) : null;
    estado.enTobogan = !!tob;

    // 1. Aceleración horizontal (con turbo / pad / tobogán / inercia de plataforma móvil)
    const multTurbo = estado.poderes?.turbo > 0 ? 1.48 : 1;
    const multPad = estado.tTurboPad > 0 ? 1.65 : 1;
    const velMaxEf = P.velMax * Math.max(multTurbo, multPad);
    let objetivoVx = dirX * velMaxEf * intensidad + (!estado.enSuelo ? (estado.inerciaPlatX || 0) : 0);
    let objetivoVz = dirZ * velMaxEf * intensidad + (!estado.enSuelo ? (estado.inerciaPlatZ || 0) : 0);

    if (tob) {
      const velTob = 14.2 * (estado.poderes?.turbo > 0 ? 1.15 : 1);
      objetivoVx = tob.tx * velTob + dirX * 4.5 * intensidad;
      objetivoVz = tob.tz * velTob + dirZ * 4.5 * intensidad;
    } else if (estado.tImpulsoDash > 0) {
      const velDash = 13.8;
      objetivoVx = estado.dirImpulsoX * velDash;
      objetivoVz = estado.dirImpulsoZ * velDash;
    }

    const acel = estado.tImpulsoDash > 0
      ? 85
      : tob
        ? 26
        : (estado.enSuelo
          ? (intensidad > 0.05 ? P.acelSuelo * Math.max(1, multTurbo * 0.9) : (estado.tTurboPad > 0 ? 14 : P.frenoSuelo))
          : (intensidad > 0.05 ? P.acelAire : P.frenoAire));

    const dvx = objetivoVx - estado.vx;
    const dvz = objetivoVz - estado.vz;
    const dv = Math.hypot(dvx, dvz);
    const maxDv = acel * hDt;
    if (dv <= maxDv) {
      estado.vx = objetivoVx;
      estado.vz = objetivoVz;
    } else if (dv > 0) {
      estado.vx += (dvx / dv) * maxDv;
      estado.vz += (dvz / dv) * maxDv;
    }

    // Orientación suave hacia la dirección de movimiento (o tobogán)
    if (tob && Math.hypot(estado.vx, estado.vz) > 1.2) {
      const yawObj = Math.atan2(estado.vx, estado.vz);
      let diff = yawObj - estado.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      estado.yaw += diff * Math.min(1, hDt * 12);
    } else if (intensidad > 0.12) {
      const yawObj = Math.atan2(dirX, dirZ);
      let diff = yawObj - estado.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      estado.yaw += diff * Math.min(1, hDt * 14);
    }

    // 2. Coyote time, buffer de salto y doble salto nativo (triple salto con supersalto)
    const maxSaltosAire = (estado.poderes?.supersalto || 0) > 0 ? 2 : 1;
    if (estado.enSuelo) {
      estado.tCoyote = P.coyoteTime;
      estado.saltosAereosRestantes = maxSaltosAire;
      estado.dobleSaltoDisp = true;
      estado.impulsoAereoUsado = false;
      estado.inerciaPlatX = 0;
      estado.inerciaPlatZ = 0;
    } else {
      estado.tCoyote = Math.max(0, estado.tCoyote - hDt);
    }

    const vSaltoEf = (estado.poderes?.supersalto || 0) > 0 ? 14.2 : P.vSalto;
    if (estado.tBufferSalto > 0 && estado.tCoyote > 0) {
      const pm = estado.enPlataforma;
      let impAscensor = 0;
      if (pm && pm.movil) {
        estado.inerciaPlatX = (pm.vx || 0) * 0.6;
        estado.inerciaPlatZ = (pm.vz || 0) * 0.6;
        impAscensor = Math.max(0, Math.min(3.2, (pm.vy || 0) * 0.35));
        estado.vx += estado.inerciaPlatX * 0.5;
        estado.vz += estado.inerciaPlatZ * 0.5;
      }
      estado.vy = vSaltoEf + impAscensor;
      estado.enSuelo = false;
      estado.enPlataforma = null;
      estado.enImpulso = false;
      estado.enTobogan = false;
      estado.tCoyote = 0;
      estado.tBufferSalto = 0;
      estado.saltando = true;
      estado.saltosAereosRestantes = maxSaltosAire;
      estado.dobleSaltoDisp = true;
      eventos.push('salto');
    } else if (pulsoSalto && p === 0 && estado.tCoyote <= 0 && (estado.saltosAereosRestantes || 0) > 0) {
      estado.vy = (estado.poderes?.supersalto || 0) > 0 ? 12.6 : 10.9;
      estado.saltosAereosRestantes--;
      estado.dobleSaltoDisp = estado.saltosAereosRestantes > 0;
      estado.enImpulso = false;
      estado.tBufferSalto = 0;
      estado.saltando = true;
      estado.tGiroDobleSalto = 0.38;
      if (intensidad > 0.1) {
        estado.vx = estado.vx * 0.45 + dirX * velMaxEf * 0.65;
        estado.vz = estado.vz * 0.45 + dirZ * velMaxEf * 0.65;
      }
      eventos.push('doble_salto');
    }

    // 3. Gravedad (con salto variable al soltar; el impulso de trampolín siempre alcanza su altura)
    let grav = P.gCaida;
    if (estado.vy > 0) {
      grav = (entrada.saltar || estado.enImpulso) ? P.gSubida : P.gCorteSalto;
    } else {
      estado.enImpulso = false;
    }
    estado.vy = Math.max(-P.velCaidaMax, estado.vy - grav * hDt);

    // 4. Desplazamiento horizontal + bloqueo en paredes escarpadas del terreno
    const prevX = estado.x;
    const prevZ = estado.z;
    let nx = Math.max(-halfMap, Math.min(halfMap, estado.x + estado.vx * hDt));
    let nz = Math.max(-halfMap, Math.min(halfMap, estado.z + estado.vz * hDt));

    const distPaso = Math.hypot(nx - prevX, nz - prevZ);
    const hDestino = Escenario.alturaEn(esc, nx, nz);
    const pend = pendienteEn(esc, Escenario, nx, nz);
    const subidaPaso = hDestino - estado.y;
    const pendientePaso = distPaso > 0.005 ? subidaPaso / distPaso : 0;

    if (subidaPaso > 0.04 && (pendientePaso > P.pendienteMax || (subidaPaso > 0.25 && pend.mag > P.pendienteMax))) {
      // Bloquear avance contra pared/cortado y permitir deslizar por la tangente
      const nLen = pend.mag || 1;
      const nrmX = pend.gx / nLen;
      const nrmZ = pend.gz / nLen;
      const dot = estado.vx * nrmX + estado.vz * nrmZ;
      if (dot > 0) {
        estado.vx -= nrmX * dot;
        estado.vz -= nrmZ * dot;
      }
      nx = Math.max(-halfMap, Math.min(halfMap, prevX + estado.vx * hDt));
      nz = Math.max(-halfMap, Math.min(halfMap, prevZ + estado.vz * hDt));
      const h2 = Escenario.alturaEn(esc, nx, nz);
      const d2 = Math.hypot(nx - prevX, nz - prevZ);
      const s2 = h2 - estado.y;
      if (s2 > 0.04 && ((d2 > 0.005 && s2 / d2 > P.pendienteMax) || pendienteEn(esc, Escenario, nx, nz).mag > P.pendienteMax)) {
        nx = prevX;
        nz = prevZ;
      }
    }
    estado.x = nx;
    estado.z = nz;

    // 5. Desplazamiento vertical y colisión con plataformas (OBB)
    const prevY = estado.y;
    let ny = estado.y + estado.vy * hDt;
    let platApoyo = null;
    let maxPlatY = -Infinity;

    for (const pl of colisiones.plataformas) {
      if (pl.estadoFragil === 'caida') continue;
      const { lx, lz } = aLocalObb(estado.x, estado.z, pl);
      const ax = Math.abs(lx);
      const az = Math.abs(lz);
      const tolTope = pl.rebote > 0 ? P.subidaPaso + 0.02 : (pl.esTurboSuelo ? P.subidaPaso : 0.38);

      // ¿Colisión lateral contra el cuerpo de la plataforma?
      if (ny + 0.15 < pl.yTop && ny + P.altura - 0.1 > pl.yBot) {
        const limX = pl.semiancho + P.radio;
        const limZ = pl.semifondo + P.radio;
        if (ax < limX && az < limZ) {
          // Si estaba justo por encima y va bajando, apoyarse encima en lugar de empujar lateral
          if (prevY >= pl.yTop - tolTope && estado.vy <= 0) {
            if (pl.yTop > maxPlatY) {
              maxPlatY = pl.yTop;
              platApoyo = pl;
            }
          } else {
            const penX = limX - ax;
            const penZ = limZ - az;
            if (penX < penZ) {
              const nlx = lx >= 0 ? limX : -limX;
              const w = aMundoObb(nlx, lz, pl);
              estado.x = w.x;
              estado.z = w.z;
            } else {
              const nlz = lz >= 0 ? limZ : -limZ;
              const w = aMundoObb(lx, nlz, pl);
              estado.x = w.x;
              estado.z = w.z;
            }
          }
        }
      }

      // Apoyo en cara superior con barrido anti-túnel para ascensores rápidos
      const margenPie = 0.18;
      const minTopPrev = Math.min(pl.prevYTop ?? pl.yTop, pl.yTop);
      if (ax <= pl.semiancho + margenPie && az <= pl.semifondo + margenPie) {
        if (estado.vy <= (pl.vy || 0) + 0.5 && prevY >= minTopPrev - tolTope && ny <= pl.yTop + 0.06) {
          if (pl.yTop > maxPlatY) {
            maxPlatY = pl.yTop;
            platApoyo = pl;
          }
        } else if (estado.vy > 0 && prevY + P.altura <= pl.yBot + 0.2 && ny + P.altura > pl.yBot) {
          // Golpe con la cara inferior de una repisa/plataforma
          ny = pl.yBot - P.altura;
          estado.vy = 0;
        }
      }
    }

    // 6. Colisión vertical con el terreno
    const hcTerreno = Escenario.alturaEn(esc, estado.x, estado.z);
    const hTerreno = estado.vy > 0.5 ? hcTerreno : soporteTerreno(esc, Escenario, estado.x, estado.z, prevY, P.radio);
    const pendSuelo = pendienteEn(esc, Escenario, estado.x, estado.z);
    const terrenoEscalable = hTerreno <= prevY + 0.24 || pendSuelo.mag <= P.pendienteMax;
    let apoyaTerreno = false;
    let sueloY = -Infinity;

    if (maxPlatY > -Infinity && maxPlatY >= hTerreno - 0.05) {
      sueloY = maxPlatY;
    } else if (estado.vy <= 0 && ny <= hTerreno + 0.06 && prevY >= hTerreno - 0.65 && terrenoEscalable) {
      sueloY = hTerreno;
      apoyaTerreno = true;
      platApoyo = null;
    } else if (ny < hcTerreno && terrenoEscalable) {
      sueloY = hcTerreno;
      apoyaTerreno = true;
      platApoyo = null;
    }

    if (sueloY > -Infinity) {
      if (platApoyo && platApoyo.rebote > 0) {
        ny = platApoyo.yTop + 0.05;
        estado.vy = platApoyo.rebote;
        estado.enImpulso = true;
        estado.enSuelo = false;
        estado.enPlataforma = null;
        estado.saltando = true;
        estado.tCoyote = 0;
        estado.tBufferSalto = 0;
        estado.saltosAereosRestantes = maxSaltosAire;
        estado.dobleSaltoDisp = true;
        estado.ultimoSueloY = platApoyo.yTop;
        eventos.push({ tipo: 'trampolin', id: platApoyo.id });
      } else {
        const saltandoHaciaArriba = apoyaTerreno && estado.vy > 1.5;
        ny = sueloY;
        if (!saltandoHaciaArriba) {
          estado.vy = 0;
          estado.enSuelo = true;
          estado.enPlataforma = platApoyo;
          estado.enImpulso = false;
          estado.saltando = false;
        }

        if (platApoyo && platApoyo.esTurboSuelo && estado.tTurboPad <= 0.1) {
          estado.tTurboPad = 1.4;
          estado.vx = platApoyo.sin * 14.5;
          estado.vz = platApoyo.cos * 14.5;
          eventos.push('turbo_suelo');
        }

        if (platApoyo && platApoyo.fragil && platApoyo.estadoFragil === 'firme') {
          platApoyo.estadoFragil = 'temblando';
          platApoyo.tFragil = 0;
          eventos.push({ tipo: 'fragil_cruje', id: platApoyo.id });
        }

        // Si el terreno bajo los pies es un cortado muy empinado, resbalar ligeramente hacia abajo
        if (apoyaTerreno) {
          const pend = pendienteEn(esc, Escenario, estado.x, estado.z);
          if (pend.mag <= P.pendienteMax) {
            estado.ultimoSueloY = ny;
            if (!saltandoHaciaArriba) {
              estado.ultimoSueloSeguro = { x: estado.x, y: ny, z: estado.z, yaw: estado.yaw };
            }
          } else {
            const nLen = pend.mag || 1;
            estado.vx -= (pend.gx / nLen) * 5.5 * hDt;
            estado.vz -= (pend.gz / nLen) * 5.5 * hDt;
          }
        } else {
          estado.ultimoSueloY = ny;
          if (platApoyo && !platApoyo.fragil && !platApoyo.movil) {
            estado.ultimoSueloSeguro = { x: estado.x, y: ny, z: estado.z, yaw: estado.yaw };
          }
        }

        if (!estabaEnSuelo && !saltandoHaciaArriba) eventos.push('aterrizaje');
      }
    } else {
      estado.enSuelo = false;
      estado.enPlataforma = null;
    }

    estado.y = ny;

    // 7. Monedas (con atracción de imán y racha de combo)
    const conIman = (estado.poderes?.iman || 0) > 0;
    for (const m of colisiones.monedas) {
      if (m.recogida) continue;
      if (conIman) {
        const dxI = estado.x - m.x;
        const dyI = (estado.y + 0.9) - m.y;
        const dzI = estado.z - m.z;
        const distI = Math.hypot(dxI, dyI, dzI);
        if (distI > 0.05 && distI <= 10.5) {
          const pasoI = Math.min(distI, 16 * hDt);
          m.x += (dxI / distI) * pasoI;
          m.y += (dyI / distI) * pasoI;
          m.z += (dzI / distI) * pasoI;
        }
      }
      const dx = estado.x - m.x;
      const dz = estado.z - m.z;
      const dy = (estado.y + P.altura * 0.5) - m.y;
      if (dx * dx + dz * dz <= (m.radio + P.radio) ** 2 && Math.abs(dy) <= 1.35) {
        m.recogida = true;
        estado.monedasRecogidas++;
        estado.comboMonedas = (estado.comboMonedas || 0) + 1;
        estado.tCombo = 2.8;
        eventos.push({ tipo: 'moneda', id: m.id, combo: estado.comboMonedas });
      }
    }

    // 7b. Potenciadores
    for (const pot of colisiones.potenciadores || []) {
      if (pot.recogida) continue;
      const d = Math.hypot(estado.x - pot.x, (estado.y + 0.85) - pot.y, estado.z - pot.z);
      if (d <= 1.5) {
        pot.recogida = true;
        if (pot.poder === 'turbo') estado.poderes.turbo = Math.max(estado.poderes.turbo, pot.duracion);
        else if (pot.poder === 'supersalto') {
          estado.poderes.supersalto = Math.max(estado.poderes.supersalto, pot.duracion);
          estado.saltosAereosRestantes = Math.max(estado.saltosAereosRestantes || 0, 2);
          estado.dobleSaltoDisp = true;
        } else if (pot.poder === 'iman') estado.poderes.iman = Math.max(estado.poderes.iman, pot.duracion);
        else if (pot.poder === 'escudo') estado.poderes.escudo = true;
        eventos.push({ tipo: 'potenciador', id: pot.id, poder: pot.poder, duracion: pot.duracion });
      }
    }

    // 7c. Estrellas de la Aldea (3 por plaza -> escudo + turbo + +6 s en Contrarreloj)
    for (const est of colisiones.estrellasAldea || []) {
      if (est.recogida) continue;
      const d = Math.hypot(estado.x - est.x, (estado.y + 0.85) - est.y, estado.z - est.z);
      if (d <= 1.55) {
        est.recogida = true;
        const idA = est.aldeaId || 1;
        const cuenta = (estado.estrellasAldeaPorId[idA] || 0) + 1;
        estado.estrellasAldeaPorId[idA] = cuenta;
        const completada = cuenta === 3;
        if (completada) {
          estado.aldeasCompletadas = (estado.aldeasCompletadas || 0) + 1;
          estado.poderes.escudo = true;
          estado.poderes.turbo = Math.max(estado.poderes.turbo, 8);
          if (estado.modoContrarreloj) estado.tiempoRestante += 6;
        }
        eventos.push({ tipo: 'estrella_aldea', id: est.id, aldeaId: idA, cuenta, total: 3, completada });
      }
    }

    // 7d. Aros de tiempo extra (solo en Contrarreloj)
    if (estado.modoContrarreloj) {
      for (const aro of colisiones.arosTiempo || []) {
        if (aro.usado) continue;
        const d = Math.hypot(estado.x - aro.x, (estado.y + 0.85) - aro.y, estado.z - aro.z);
        if (d <= aro.radio + 0.65) {
          aro.usado = true;
          estado.tiempoRestante += aro.segundos;
          eventos.push({ tipo: 'aro_tiempo', id: aro.id, segundos: aro.segundos });
        }
      }
    }

    // 7d. Obstáculos giratorios (barras saltables)
    if (estado.tInvulnGolpe <= 0) {
      for (const ob of colisiones.obstaculos || []) {
        const yBarra = ob.y + ob.alto;
        if (estado.y > yBarra + 0.28 || estado.y + P.altura < yBarra - 0.24) continue;
        const ang = (ob.rotYRad || 0) + tPlat * ob.vel + ob.fase;
        const dxB = Math.cos(ang);
        const dzB = -Math.sin(ang);
        const ux = estado.x - ob.x;
        const uz = estado.z - ob.z;
        const proj = Math.max(-ob.radio, Math.min(ob.radio, ux * dxB + uz * dzB));
        const cx = ob.x + dxB * proj;
        const cz = ob.z + dzB * proj;
        const distH = Math.hypot(estado.x - cx, estado.z - cz);
        if (distH <= P.radio + 0.28) {
          if (estado.poderes.escudo) {
            estado.poderes.escudo = false;
            estado.tInvulnGolpe = 1.1;
            eventos.push('escudo_salva');
          } else {
            const sgVel = (ob.vel >= 0 ? 1 : -1) * (proj >= 0 ? 1 : -1);
            // Tangente de barrido horizontal + pequeño bote hacia arriba
            const tanX = -dzB * sgVel;
            const tanZ = dxB * sgVel;
            estado.vx = tanX * 6.8;
            estado.vz = tanZ * 6.8;
            estado.vy = 5.6;
            estado.enSuelo = false;
            estado.enPlataforma = null;
            estado.tInvulnGolpe = 0.85;
            eventos.push('golpe_obstaculo');
          }
          break;
        }
      }
    }

    // 8. Checkpoints
    for (const cp of colisiones.checkpoints) {
      if (cp.activado) continue;
      const { lx, lz } = aLocalObb(estado.x, estado.z, cp);
      if (Math.abs(lx) <= cp.semiancho + 1.0 && Math.abs(lz) <= 2.4 && Math.abs(estado.y - cp.y) <= cp.alto + 1.5) {
        cp.activado = true;
        if (cp.orden >= estado.puntoControl.orden) {
          estado.puntoControl = { x: cp.x, y: cp.y + 0.05, z: cp.z, rotY: cp.rotY, orden: cp.orden };
        }
        eventos.push({ tipo: 'checkpoint', id: cp.id, orden: cp.orden });
      }
    }

    // 9. Meta
    if (!estado.metaAlcanzada && !estado.tiempoAgotado && colisiones.meta) {
      const mt = colisiones.meta;
      const { lx, lz } = aLocalObb(estado.x, estado.z, mt);
      if (Math.abs(lx) <= mt.semiancho + 0.8 && Math.abs(lz) <= 2.2 && Math.abs(estado.y - mt.y) <= mt.alto + 1.5) {
        estado.metaAlcanzada = true;
        eventos.push('meta');
      }
    }

    // 10. Agua o caída al vacío -> escudo salvavidas o volver al último punto de control
    const rescueConEscudo = () => {
      estado.poderes.escudo = false;
      estado.tInvulnGolpe = 1.2;
      const seg = estado.ultimoSueloSeguro || estado.puntoControl;
      estado.x = seg.x;
      estado.y = seg.y + 0.15;
      estado.z = seg.z;
      estado.vx = 0;
      estado.vz = 0;
      estado.vy = 8.5;
      estado.enImpulso = true;
      estado.enSuelo = false;
      estado.enPlataforma = null;
      estado.tCoyote = 0;
      eventos.push('escudo_salva');
    };

    if (!estado.enPlataforma) {
      const yAgua = puntoEnAgua(esc, Escenario, colisiones, estado.x, estado.y, estado.z);
      if (yAgua !== null) {
        if (estado.poderes?.escudo) {
          rescueConEscudo();
        } else {
          eventos.push('agua');
          reaparecerJugador(estado, colisiones);
        }
        break;
      }
    }
    if (estado.y < cotaMinimaSegura(estado, colisiones)) {
      if (estado.poderes?.escudo) {
        rescueConEscudo();
      } else {
        eventos.push('vacio');
        reaparecerJugador(estado, colisiones);
      }
      break;
    }
  }

  estado.superficie = detectarSuperficie(esc, Escenario, estado);
  return eventos;
}

/**
 * Calcula la altura exacta donde proyectar la sombra circular bajo el jugador.
 */
export function alturaSombraBajoJugador(estado, esc, colisiones, Escenario) {
  let hMax = Escenario.alturaEn(esc, estado.x, estado.z);
  for (const pl of colisiones.plataformas) {
    if (pl.estadoFragil === 'caida') continue;
    if (pl.yTop <= estado.y + 0.2 && pl.yTop > hMax) {
      const { lx, lz } = aLocalObb(estado.x, estado.z, pl);
      if (Math.abs(lx) <= pl.semiancho + 0.15 && Math.abs(lz) <= pl.semifondo + 0.15) {
        hMax = pl.yTop;
      }
    }
  }
  return hMax;
}

/**
 * Calcula el porcentaje aproximado [0..1] de avance del jugador sobre el eje hasta la meta.
 */
export function calcularProgresoRuta(estado, colisiones) {
  const eje = colisiones && colisiones.eje;
  if (!eje || eje.length < 2) return 0;
  const ultTramo = colisiones.tramos && colisiones.tramos[colisiones.tramos.length - 1];
  const sMeta = Math.max(1, ultTramo ? (ultTramo.s0 + (ultTramo.s1 - ultTramo.s0) * 0.6) : eje[eje.length - 1].s);
  let mejorD2 = Infinity;
  let mejorS = 0;
  for (const q of eje) {
    const d2 = (q.x - estado.x) ** 2 + (q.z - estado.z) ** 2;
    if (d2 < mejorD2) {
      mejorD2 = d2;
      mejorS = q.s;
    }
  }
  if (estado.metaAlcanzada) return 1;
  return Math.max(0, Math.min(1, mejorS / sMeta));
}
