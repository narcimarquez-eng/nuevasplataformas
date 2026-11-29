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
      const yBot = yBase + (p.estilo === 'madera' ? grosor - 0.45 : 0);
      const rebote = p.rebote || (p.estilo === 'trampolin' ? 16.5 : 0);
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
        rebote,
        movil,
        fragil,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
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

  return {
    plataformas,
    aguas,
    lagos,
    monedas,
    checkpoints,
    inicio,
    meta,
    tiempoPlataformas: 0,
    eje: (esc.juego && esc.juego.eje) || null,
    tramos: (esc.juego && esc.juego.tramos) || null
  };
}

/**
 * Crea el estado inicial del jugador sobre el punto de inicio.
 */
export function crearEstadoJugador(colisiones) {
  const ini = colisiones.inicio;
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
    superficie: 'tierra',
    tCoyote: PARAMETROS_FISICA.coyoteTime,
    tBufferSalto: 0,
    saltando: false,
    saltoPrevio: false,
    puntoControl: { x: ini.x, y: ini.y, z: ini.z, rotY: ini.rotY || 0, orden: 0 },
    ultimoSueloY: ini.y,
    tiempoNivel: 0,
    monedasRecogidas: 0,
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
    if (est === 'piedra') return 'piedra';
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
  estado.tCoyote = PARAMETROS_FISICA.coyoteTime;
  estado.tBufferSalto = 0;
  estado.saltando = false;
  estado.ultimoSueloY = cp.y;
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
  if (!estado.metaAlcanzada) estado.tiempoNivel += clampedDt;

  const pulsoSalto = !!entrada.saltar && !estado.saltoPrevio;
  estado.saltoPrevio = !!entrada.saltar;
  if (pulsoSalto) estado.tBufferSalto = PARAMETROS_FISICA.jumpBuffer;
  else estado.tBufferSalto = Math.max(0, estado.tBufferSalto - clampedDt);

  const magEntrada = Math.hypot(entrada.moverX || 0, entrada.moverZ || 0);
  const dirX = magEntrada > 0.01 ? (entrada.moverX || 0) / Math.max(1, magEntrada) : 0;
  const dirZ = magEntrada > 0.01 ? (entrada.moverZ || 0) / Math.max(1, magEntrada) : 0;
  const intensidad = Math.min(1, magEntrada);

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
        const off = Math.sin(tPlat * m.vel + m.fase) * m.amp;
        if (m.ejeLocal === 'x') {
          pl.x = pl.baseX + off * pl.cos;
          pl.z = pl.baseZ - off * pl.sin;
        } else if (m.ejeLocal === 'z') {
          pl.x = pl.baseX + off * pl.sin;
          pl.z = pl.baseZ + off * pl.cos;
        } else if (m.ejeLocal === 'y') {
          pl.yTop = pl.baseYTop + off;
          pl.yBot = pl.baseYBot + off;
        }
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

    // Arrastre automático cuando el jugador está subido a una plataforma móvil
    if (estado.enSuelo && estado.enPlataforma && estado.enPlataforma.movil && estado.enPlataforma.estadoFragil !== 'caida') {
      const pm = estado.enPlataforma;
      estado.x += pm.x - pm.prevX;
      estado.y += pm.yTop - pm.prevYTop;
      estado.z += pm.z - pm.prevZ;
    }

    // 1. Aceleración horizontal
    const objetivoVx = dirX * P.velMax * intensidad;
    const objetivoVz = dirZ * P.velMax * intensidad;
    const acel = estado.enSuelo
      ? (intensidad > 0.05 ? P.acelSuelo : P.frenoSuelo)
      : (intensidad > 0.05 ? P.acelAire : P.frenoAire);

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

    // Orientación suave hacia la dirección de movimiento
    if (intensidad > 0.12) {
      const yawObj = Math.atan2(dirX, dirZ);
      let diff = yawObj - estado.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      estado.yaw += diff * Math.min(1, hDt * 14);
    }

    // 2. Coyote time y buffer de salto
    if (estado.enSuelo) estado.tCoyote = P.coyoteTime;
    else estado.tCoyote = Math.max(0, estado.tCoyote - hDt);

    if (estado.tBufferSalto > 0 && estado.tCoyote > 0) {
      estado.vy = P.vSalto;
      estado.enSuelo = false;
      estado.enPlataforma = null;
      estado.enImpulso = false;
      estado.tCoyote = 0;
      estado.tBufferSalto = 0;
      estado.saltando = true;
      eventos.push('salto');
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
      const tolTope = pl.rebote > 0 ? P.subidaPaso + 0.02 : 0.38;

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

      // Apoyo en cara superior (con pequeño margen de perdón en los bordes)
      const margenPie = 0.18;
      if (ax <= pl.semiancho + margenPie && az <= pl.semifondo + margenPie) {
        if (estado.vy <= 0 && prevY >= pl.yTop - tolTope && ny <= pl.yTop + 0.04) {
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
          } else {
            const nLen = pend.mag || 1;
            estado.vx -= (pend.gx / nLen) * 5.5 * hDt;
            estado.vz -= (pend.gz / nLen) * 5.5 * hDt;
          }
        } else {
          estado.ultimoSueloY = ny;
        }

        if (!estabaEnSuelo && !saltandoHaciaArriba) eventos.push('aterrizaje');
      }
    } else {
      estado.enSuelo = false;
      estado.enPlataforma = null;
    }

    estado.y = ny;

    // 7. Monedas
    for (const m of colisiones.monedas) {
      if (m.recogida) continue;
      const dx = estado.x - m.x;
      const dz = estado.z - m.z;
      const dy = (estado.y + P.altura * 0.5) - m.y;
      if (dx * dx + dz * dz <= (m.radio + P.radio) ** 2 && Math.abs(dy) <= 1.35) {
        m.recogida = true;
        estado.monedasRecogidas++;
        eventos.push({ tipo: 'moneda', id: m.id });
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
    if (!estado.metaAlcanzada && colisiones.meta) {
      const mt = colisiones.meta;
      const { lx, lz } = aLocalObb(estado.x, estado.z, mt);
      if (Math.abs(lx) <= mt.semiancho + 0.8 && Math.abs(lz) <= 2.2 && Math.abs(estado.y - mt.y) <= mt.alto + 1.5) {
        estado.metaAlcanzada = true;
        eventos.push('meta');
      }
    }

    // 10. Agua o caída al vacío -> volver al último punto de control
    if (!estado.enPlataforma) {
      const yAgua = puntoEnAgua(esc, Escenario, colisiones, estado.x, estado.y, estado.z);
      if (yAgua !== null) {
        eventos.push('agua');
        reaparecerJugador(estado, colisiones);
        break;
      }
    }
    if (estado.y < cotaMinimaSegura(estado, colisiones)) {
      eventos.push('vacio');
      reaparecerJugador(estado, colisiones);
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
