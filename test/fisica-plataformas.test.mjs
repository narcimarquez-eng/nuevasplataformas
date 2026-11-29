// Pruebas automáticas de física y jugabilidad real sobre las 20 fases oficiales de catalogo-mundos.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  prepararColisionesNivel,
  crearEstadoJugador,
  actualizarJugador
} from '../js/fisica-jugador.js';
import { MUNDOS, todasLasFases } from '../js/catalogo-mundos.js';
import { TIPOS_FASE_ALEATORIA, generarFaseAleatoria } from '../js/generador-fases.js';
import { evaluarVictoria } from '../js/progreso.js';

function cargarEscenarioCore() {
  const codigo = fs.readFileSync(new URL('../vendor/mundos/js/escenario-core.js', import.meta.url), 'utf8');
  const mod = { exports: {} };
  const fn = new Function('module', 'exports', codigo);
  fn(mod, mod.exports);
  return mod.exports;
}

const Escenario = cargarEscenarioCore();
const CACHE_ESCENARIOS = new Map();

function obtenerEscenarioFase(mundo, fase) {
  if (!CACHE_ESCENARIOS.has(fase.id)) {
    CACHE_ESCENARIOS.set(fase.id, Escenario.crear({
      plantilla: 'plataformas',
      semilla: fase.semilla,
      bioma: mundo.bioma,
      dificultad: fase.dificultad,
      numBloques: fase.numBloques,
      ancho: fase.ancho,
      factorSalto: fase.factorSalto,
      intro: fase.intro,
      bloques: fase.bloques,
      final: fase.final,
      hora: mundo.hora,
      niebla: mundo.niebla
    }));
  }
  return CACHE_ESCENARIOS.get(fase.id);
}

function puntoEnEje(eje, s) {
  const sMax = eje[eje.length - 1].s;
  const sc = Math.max(0, Math.min(sMax, s));
  for (let i = 0; i < eje.length - 1; i++) {
    const a = eje[i];
    const b = eje[i + 1];
    if (sc <= b.s || i === eje.length - 2) {
      const f = b.s > a.s ? (sc - a.s) / (b.s - a.s) : 0;
      const x = a.x + (b.x - a.x) * f;
      const z = a.z + (b.z - a.z) * f;
      const tx = a.tx + (b.tx - a.tx) * f;
      const tz = a.tz + (b.tz - a.tz) * f;
      const n = Math.hypot(tx, tz) || 1;
      return { x, z, tx: tx / n, tz: tz / n };
    }
  }
  return eje[0];
}

function aMundo(eje, s, lat) {
  const q = puntoEnEje(eje, s);
  return { x: q.x - q.tz * lat, z: q.z + q.tx * lat };
}

function haySoporteEn(esc, colisiones, x, z, yRef) {
  if (Escenario.alturaEn(esc, x, z) >= yRef - 0.6) return true;
  for (const pl of colisiones.plataformas) {
    if (pl.estadoFragil === 'caida') continue;
    if (pl.yTop < yRef - 0.6) continue;
    const dx = x - pl.x;
    const dz = z - pl.z;
    const lx = dx * pl.cos - dz * pl.sin;
    const lz = dx * pl.sin + dz * pl.cos;
    if (Math.abs(lx) <= pl.semiancho + 0.1 && Math.abs(lz) <= pl.semifondo + 0.1) return true;
  }
  return false;
}

function buscarPlataformaColision(col, eje, sAbs, lat) {
  const q = aMundo(eje, sAbs, lat);
  let mejor = null;
  let dMin = Infinity;
  for (const pl of col.plataformas) {
    const d = Math.hypot((pl.baseX ?? pl.x) - q.x, (pl.baseZ ?? pl.z) - q.z);
    if (d < dMin) {
      dMin = d;
      mejor = pl;
    }
  }
  return mejor;
}

function simularTramoHacia(estado, esc, colisiones, destino, opts = {}) {
  const dt = 1 / 60;
  const maxPasos = opts.maxPasos || 260;
  const reapsInicial = estado.reapariciones;
  let enAireSaltando = false;

  for (let i = 0; i < maxPasos; i++) {
    const objX = destino.pl ? destino.pl.x : destino.x;
    const objZ = destino.pl ? destino.pl.z : destino.z;
    const yMin = destino.pl ? (destino.pl.yTop - 0.35) : (destino.yMin ?? -999);
    const yMax = opts.yMax ?? Infinity;
    const dx = objX - estado.x;
    const dz = objZ - estado.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= (opts.tolerancia || 1.15) && estado.y >= yMin && estado.y <= yMax && (!opts.exigirSuelo || estado.enSuelo || (opts.aceptarImpulso && estado.enImpulso))) {
      return { ok: true, pasos: i };
    }

    const dirX = dist > 0.01 ? dx / dist : 0;
    const dirZ = dist > 0.01 ? dz / dist : 0;

    let debeSaltar = false;
    if (opts.saltarInmediato && i < 34) {
      debeSaltar = true;
    } else if (opts.saltarEnBorde && estado.enSuelo) {
      const px = estado.x + dirX * 0.55;
      const pz = estado.z + dirZ * 0.55;
      const hDelante = Escenario.alturaEn(esc, px, pz);
      const sinSoporte = !haySoporteEn(esc, colisiones, px, pz, estado.y);
      if (sinSoporte || hDelante > estado.y + 0.65 || (opts.saltarSiCerca && dist <= opts.saltarSiCerca)) {
        debeSaltar = true;
      }
    } else if (opts.saltarSiCerca && estado.enSuelo && dist < opts.saltarSiCerca) {
      debeSaltar = true;
    }

    if (debeSaltar) enAireSaltando = true;
    if (estado.enSuelo && !debeSaltar && i > 3 && !(opts.saltarSiCerca && enAireSaltando && !estado.enSuelo)) {
      enAireSaltando = false;
    }

    const entrada = {
      moverX: dist > 0.25 ? dirX : 0,
      moverZ: dist > 0.25 ? dirZ : 0,
      saltar: debeSaltar || (enAireSaltando && !estado.enSuelo && estado.vy > 0)
    };

    actualizarJugador(estado, entrada, dt, esc, colisiones, Escenario);

    if (estado.reapariciones > reapsInicial) {
      return { ok: false, motivo: 'cayó al agua o vacío' };
    }
  }
  const objX = destino.pl ? destino.pl.x : destino.x;
  const objZ = destino.pl ? destino.pl.z : destino.z;
  const yMin = destino.pl ? (destino.pl.yTop - 0.35) : destino.yMin;
  return {
    ok: false,
    motivo: `no llegó (dist=${Math.hypot(objX - estado.x, objZ - estado.z).toFixed(2)}, y=${estado.y.toFixed(2)}, yMin=${yMin})`
  };
}

test('Las 20 fases oficiales (5 mundos) son jugables, variadas y tienen entorno cercano al nivel', () => {
  const todas = todasLasFases();
  assert.equal(todas.length, 20);
  const tiposUsados = new Set();
  const modosAldeaUsados = new Set();
  const firmas = new Set();

  for (const { mundo, fase } of todas) {
    const esc = obtenerEscenarioFase(mundo, fase);
    assert.equal(esc.terreno.bioma, mundo.bioma);
    assert.ok(esc.juego && esc.juego.jugable, `Fase ${fase.id} (${fase.semilla}) no jugable: ${esc.juego?.problemas}`);
    assert.ok(Array.isArray(esc.juego.eje) && esc.juego.eje.length > 50, `Fase ${fase.id}: falta eje`);
    assert.ok((esc.juego.potenciadores?.length || 0) >= 2, `Fase ${fase.id}: debe incluir >= 2 potenciadores`);
    assert.ok((esc.juego.arosTiempo?.length || 0) >= 3, `Fase ${fase.id}: debe incluir >= 3 aros de tiempo`);
    assert.ok((fase.tiempoContra || 0) > 0, `Fase ${fase.id}: debe definir tiempoContra`);

    if (esc.juego.tramos.some(t => t.tipo === 'aldea')) {
      for (const reqTipo of ['casita', 'pieza_pueblo', 'puesto_mercado', 'estrella_aldea', 'puerta_ciudad', 'torre_campanario', 'guirnalda_calle']) {
        assert.ok(esc.elementos.some(e => e.tipo === reqTipo), `Fase ${fase.id} con aldea: falta elemento '${reqTipo}'`);
      }
      assert.ok(esc.elementos.filter(e => e.tipo === 'casita').length >= 10, `Fase ${fase.id}: el pueblo debe tener tejido urbano de >= 10 casas`);
      assert.ok(esc.elementos.some(e => e.tipo === 'plataforma' && e.props.estilo === 'toldo_rebote'), `Fase ${fase.id}: falta toldo elástico de mercado`);
      assert.ok(esc.elementos.some(e => e.tipo === 'plataforma' && e.props.estilo === 'pasarela_tejado'), `Fase ${fase.id}: falta pasarela entre tejados`);
      assert.ok((esc.juego.estrellasAldea?.length || 0) >= 3, `Fase ${fase.id}: deben existir >= 3 estrellas de aldea`);
      for (const trA of esc.juego.tramos.filter(t => t.tipo === 'aldea')) {
        if (trA.modoAldea) modosAldeaUsados.add(trA.modoAldea);
      }
    }

    for (const tr of esc.juego.tramos) tiposUsados.add(tr.tipo);
    const firma = esc.juego.tramos
      .filter(t => t.tipo !== 'llano')
      .map(t => t.tipo + (t.modo ? ':' + t.modo : ''))
      .join('>');
    firmas.add(firma);

    // Comprobar que en los mundos con vegetación hay árboles/bosques cercanos (< 115 m de la ruta)
    if (mundo.bioma !== 'volcanico') {
      const distMinArbol = esc.elementos
        .filter(e => e.tipo === 'arbol' || e.tipo === 'bosque')
        .reduce((min, el) => {
          const d = esc.juego.eje.reduce((m, q) => Math.min(m, Math.hypot(el.x - q.x, el.z - q.z)), Infinity);
          return Math.min(min, d);
        }, Infinity);
      assert.ok(distMinArbol < 115, `Fase ${fase.id}: el árbol/bosque más cercano está demasiado lejos (${distMinArbol.toFixed(1)} m)`);
    }

    // Comprobar que los espacios están poblados con aldeanos, mobiliario de ruta y carriles móviles
    assert.ok(esc.elementos.filter(e => e.tipo === 'aldeano_npc').length >= 3, `Fase ${fase.id}: debe incluir >= 3 aldeanos animados en salida/cumbre/aldea`);
    assert.ok(esc.elementos.filter(e => e.tipo === 'pieza_pueblo').length >= 12, `Fase ${fase.id}: debe poblar márgenes con vallas, faroles y mobiliario`);
    if (esc.juego.plataformas.some(p => p.movil)) {
      assert.ok(esc.elementos.some(e => e.tipo === 'carril_movil'), `Fase ${fase.id}: las plataformas móviles deben tener carril_movil 3D`);
    }
  }

  for (const requerido of ['aldea', 'tobogan', 'lago_salto', 'molinos']) {
    assert.ok(tiposUsados.has(requerido), `Falta el tipo de tramo '${requerido}' en el catálogo`);
  }
  assert.ok(tiposUsados.size >= 12, `Se esperaban al menos 12 tipos de tramo distintos, obtenidos: ${[...tiposUsados].join(', ')}`);
  assert.equal(modosAldeaUsados.size, 3, `Deben usarse los 3 diseños urbanos de pueblo ('canal', 'alcazaba', 'muralla_tejados'), obtenidos: ${[...modosAldeaUsados].join(', ')}`);
  assert.ok(firmas.size >= 15, `Se esperaban secuencias distintas por fase, únicas=${firmas.size}`);
});

test('Mecánicas de plataformas: salto variable, coyote, buffer, agua, trampolín, móviles y frágiles', () => {
  const esc = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[0]);
  const col = prepararColisionesNivel(esc, Escenario);

  const estLargo = crearEstadoJugador(col);
  const yBase = estLargo.y;
  let yMaxLargo = yBase;
  for (let i = 0; i < 60; i++) {
    actualizarJugador(estLargo, { moverX: 0, moverZ: 0, saltar: i < 45 }, 1 / 60, esc, col, Escenario);
    yMaxLargo = Math.max(yMaxLargo, estLargo.y);
  }
  const estCorto = crearEstadoJugador(col);
  let yMaxCorto = estCorto.y;
  for (let i = 0; i < 60; i++) {
    actualizarJugador(estCorto, { moverX: 0, moverZ: 0, saltar: i < 4 }, 1 / 60, esc, col, Escenario);
    yMaxCorto = Math.max(yMaxCorto, estCorto.y);
  }
  assert.ok(yMaxLargo - yBase > 2.6, 'El salto completo debe superar 2.6 m');
  assert.ok(yMaxCorto - yBase < 2.0, 'Soltar pronto debe recortar el salto');

  const pl = col.plataformas[0];
  const estCoyote = crearEstadoJugador(col);
  estCoyote.x = pl.x + (pl.semiancho + 1.5) * pl.cos;
  estCoyote.z = pl.z - (pl.semiancho + 1.5) * pl.sin;
  estCoyote.y = pl.yTop;
  estCoyote.enSuelo = true;
  estCoyote.enPlataforma = pl;
  estCoyote.tCoyote = 0.14;
  for (let i = 0; i < 5; i++) actualizarJugador(estCoyote, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc, col, Escenario);
  const evCoyote = actualizarJugador(estCoyote, { moverX: 0, moverZ: 0, saltar: true }, 1 / 60, esc, col, Escenario);
  assert.ok(evCoyote.includes('salto') && estCoyote.vy > 8, 'Coyote time debe permitir saltar');

  const estBuf = crearEstadoJugador(col);
  estBuf.y = yBase + 0.35;
  estBuf.vy = -6;
  estBuf.enSuelo = false;
  estBuf.tCoyote = 0;
  let saltoBuffer = false;
  for (let i = 0; i < 15; i++) {
    if (actualizarJugador(estBuf, { moverX: 0, moverZ: 0, saltar: i === 0 }, 1 / 60, esc, col, Escenario).includes('salto')) {
      saltoBuffer = true;
    }
  }
  assert.ok(saltoBuffer, 'Jump buffer debe ejecutar salto al aterrizar');

  const ag = col.aguas[col.aguas.length - 1];
  const estAgua = crearEstadoJugador(col);
  let wxAgua = ag.x, wzAgua = ag.z;
  for (let off = -4; off <= 4; off += 0.5) {
    const px = ag.x + off * ag.cos, pz = ag.z - off * ag.sin;
    if (Escenario.alturaEn(esc, px, pz) < ag.yNivel - 0.5) { wxAgua = px; wzAgua = pz; break; }
  }
  estAgua.x = wxAgua; estAgua.z = wzAgua; estAgua.y = ag.yNivel - 0.1; estAgua.enSuelo = false; estAgua.enPlataforma = null;
  const evAgua = actualizarJugador(estAgua, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc, col, Escenario);
  assert.ok(evAgua.includes('agua') && estAgua.reapariciones === 1, 'Caer al agua debe devolver al punto de control');

  // Trampolín principal (de fase 1-1)
  const plTramp = col.plataformas.find(q => q.rebote >= 15.8);
  assert.ok(plTramp, 'Fase 1-1 debe tener al menos un trampolín');
  const estTramp = crearEstadoJugador(col);
  estTramp.x = plTramp.x;
  estTramp.z = plTramp.z;
  estTramp.y = plTramp.yTop + 0.25;
  estTramp.vy = -2;
  estTramp.enSuelo = false;
  estTramp.tCoyote = 0;
  let saltoTramp = false;
  let yMaxTramp = plTramp.yTop;
  for (let i = 0; i < 90; i++) {
    const ev = actualizarJugador(estTramp, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc, col, Escenario);
    if (ev.some(e => e && e.tipo === 'trampolin')) saltoTramp = true;
    yMaxTramp = Math.max(yMaxTramp, estTramp.y);
  }
  assert.ok(saltoTramp && yMaxTramp - plTramp.yTop > 4.8, `El trampolín debe impulsar > 4,8 m (subió ${(yMaxTramp - plTramp.yTop).toFixed(2)} m)`);

  // Plataforma móvil y frágil (de fases 1-2 y 1-3)
  const escMov = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[1]);
  const colMov = prepararColisionesNivel(escMov, Escenario);
  const plMov = colMov.plataformas.find(q => q.movil && q.movil.ejeLocal === 'x');
  assert.ok(plMov, 'Fase 1-2 debe incluir plataforma móvil lateral');
  const estMov = crearEstadoJugador(colMov);
  estMov.x = plMov.x;
  estMov.z = plMov.z;
  estMov.y = plMov.yTop;
  estMov.enSuelo = true;
  estMov.enPlataforma = plMov;
  estMov.ultimoSueloY = plMov.yTop;
  const xIniMov = estMov.x;
  const zIniMov = estMov.z;
  for (let i = 0; i < 60; i++) {
    actualizarJugador(estMov, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escMov, colMov, Escenario);
  }
  assert.ok(Math.hypot(estMov.x - plMov.x, estMov.z - plMov.z) < 0.08, 'El jugador debe desplazarse solidario con la plataforma móvil');
  assert.ok(Math.hypot(estMov.x - xIniMov, estMov.z - zIniMov) > 1.0, 'La plataforma móvil debe haberse movido > 1 m');

  const escFrag = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[2]);
  const colFrag = prepararColisionesNivel(escFrag, Escenario);
  const plFrag = colFrag.plataformas.find(q => q.fragil);
  assert.ok(plFrag, 'Fase 1-3 debe incluir plataforma frágil');
  const estFrag = crearEstadoJugador(colFrag);
  estFrag.x = plFrag.x;
  estFrag.z = plFrag.z;
  estFrag.y = plFrag.yTop + 0.08;
  estFrag.vy = -1.5;
  estFrag.enSuelo = false;
  estFrag.tCoyote = 0;
  let crujio = false;
  let cayo = false;
  for (let i = 0; i < 65; i++) {
    const ev = actualizarJugador(estFrag, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escFrag, colFrag, Escenario);
    if (ev.some(e => e && e.tipo === 'fragil_cruje')) crujio = true;
    if (ev.some(e => e && e.tipo === 'fragil_cae')) cayo = true;
  }
  assert.ok(crujio && cayo && plFrag.estadoFragil === 'caida', 'La plataforma frágil debe crujir y caer tras ~0,85 s');
  for (let i = 0; i < 190; i++) {
    actualizarJugador(estFrag, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escFrag, colFrag, Escenario);
  }
  assert.equal(plFrag.estadoFragil, 'firme', 'La plataforma frágil debe reaparecer tras ~2,8 s');

  // Doble salto nativo (sin potenciador) + pirueta aérea + límite de 1 salto extra en aire
  const estDoble = crearEstadoJugador(col);
  const yIniDoble = estDoble.y;
  let yMaxDoble = yIniDoble;
  let eventosDoble = 0;
  let vioGiroDoble = false;
  for (let i = 0; i < 95; i++) {
    const pulsar = (i >= 1 && i < 19) || (i >= 22 && i < 55) || (i >= 59 && i < 75);
    const ev = actualizarJugador(estDoble, { moverX: 0, moverZ: 0, saltar: pulsar }, 1 / 60, esc, col, Escenario);
    if (ev.includes('doble_salto')) eventosDoble++;
    if (estDoble.tGiroDobleSalto > 0.2) vioGiroDoble = true;
    yMaxDoble = Math.max(yMaxDoble, estDoble.y);
  }
  assert.equal(eventosDoble, 1, 'Sin supersalto debe permitir exactamente 1 doble salto aéreo nativo');
  assert.ok(vioGiroDoble && (yMaxDoble - yIniDoble) > 4.2, `El doble salto nativo debe activar giro y superar 4,2 m (subió ${(yMaxDoble - yIniDoble).toFixed(2)} m)`);

  // Triple salto cuando está activo el potenciador supersalto (2 saltos aéreos)
  const estTriple = crearEstadoJugador(col);
  estTriple.poderes.supersalto = 10;
  let saltosAereosTriple = 0;
  for (let i = 0; i < 110; i++) {
    const pulsar = (i >= 1 && i < 16) || (i >= 19 && i < 36) || (i >= 40 && i < 75);
    const ev = actualizarJugador(estTriple, { moverX: 0, moverZ: 0, saltar: pulsar }, 1 / 60, esc, col, Escenario);
    if (ev.includes('doble_salto')) saltosAereosTriple++;
  }
  assert.equal(saltosAereosTriple, 2, 'Con supersalto debe permitir 2 saltos en el aire (triple salto)');

  // Herencia de inercia al saltar desde plataforma móvil lateral + captura anti-túnel en ascensor vertical
  const estInercia = crearEstadoJugador(colMov);
  colMov.tiempoPlataformas = (2 * Math.PI - plMov.movil.fase) / plMov.movil.vel; // velocidad máxima en paso por cero
  estInercia.x = plMov.baseX;
  estInercia.z = plMov.baseZ;
  estInercia.y = plMov.baseYTop;
  estInercia.enSuelo = true;
  estInercia.enPlataforma = plMov;
  estInercia.ultimoSueloY = plMov.baseYTop;
  actualizarJugador(estInercia, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escMov, colMov, Escenario);
  const velPlatAlSaltar = Math.hypot(plMov.vx || 0, plMov.vz || 0);
  actualizarJugador(estInercia, { moverX: 0, moverZ: 0, saltar: true }, 1 / 60, escMov, colMov, Escenario);
  assert.ok(velPlatAlSaltar > 0.5 && Math.hypot(estInercia.inerciaPlatX, estInercia.inerciaPlatZ) > 0.4,
    'Al saltar desde una plataforma en movimiento el jugador debe heredar su inercia horizontal');

  const plAsc = colMov.plataformas.find(q => q.movil && q.movil.ejeLocal === 'y');
  assert.ok(plAsc, 'Fase 1-2 debe incluir ascensor móvil vertical');
  colMov.tiempoPlataformas = (2 * Math.PI - plAsc.movil.fase) / plAsc.movil.vel;
  actualizarJugador(crearEstadoJugador(colMov), { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escMov, colMov, Escenario);
  const estAsc = crearEstadoJugador(colMov);
  estAsc.x = plAsc.x;
  estAsc.z = plAsc.z;
  estAsc.y = plAsc.yTop + 0.08;
  estAsc.vy = -6.5;
  estAsc.enSuelo = false;
  estAsc.tCoyote = 0;
  for (let i = 0; i < 8; i++) {
    actualizarJugador(estAsc, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escMov, colMov, Escenario);
  }
  assert.ok(estAsc.enSuelo && estAsc.enPlataforma === plAsc, 'El ascensor en subida debe recoger limpiamente al jugador sin atravesarlo');
});

test('Potenciadores, tobogán, obstáculos giratorios y modo Contrarreloj', () => {
  const esc = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[0]); // Fase 1-1: aldea, tobogan, lago_salto
  const col = prepararColisionesNivel(esc, Escenario);
  const eje = esc.juego.eje;

  // 1. Turbo (potenciador)
  const estTurbo = crearEstadoJugador(col);
  const potTurbo = col.potenciadores.find(p => !p.recogida);
  assert.ok(potTurbo, 'Fase 1-1 debe tener potenciadores en colisiones');
  potTurbo.poder = 'turbo';
  estTurbo.x = potTurbo.x;
  estTurbo.z = potTurbo.z;
  estTurbo.y = potTurbo.y;
  estTurbo.ultimoSueloY = potTurbo.y;
  let cogioPot = false;
  let velMaxTurbo = 0;
  for (let i = 0; i < 40; i++) {
    const ev = actualizarJugador(estTurbo, { moverX: 1, moverZ: 0, saltar: false }, 1 / 60, esc, col, Escenario);
    if (ev.some(e => e && e.tipo === 'potenciador')) cogioPot = true;
    velMaxTurbo = Math.max(velMaxTurbo, Math.hypot(estTurbo.vx, estTurbo.vz));
  }
  assert.ok(cogioPot && velMaxTurbo > 11.0, `El turbo debe acelerar > 11 m/s (max=${velMaxTurbo.toFixed(2)})`);

  // 2. Supersalto + doble salto en aire
  const esc2 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[0]);
  const col2 = prepararColisionesNivel(esc2, Escenario);
  const estSalto = crearEstadoJugador(col2);
  estSalto.poderes.supersalto = 8;
  const yIniSalto = estSalto.y;
  let yMaxSuper = yIniSalto;
  let hizoDoble = false;
  for (let i = 0; i < 90; i++) {
    // Salto inicial (frames 0..19), soltar (20..22), segundo pulso (23..65)
    const pulsar = i < 20 || (i >= 23 && i < 65);
    const ev = actualizarJugador(estSalto, { moverX: 0, moverZ: 0, saltar: pulsar }, 1 / 60, esc2, col2, Escenario);
    if (ev.includes('doble_salto')) hizoDoble = true;
    yMaxSuper = Math.max(yMaxSuper, estSalto.y);
  }
  assert.ok(hizoDoble && (yMaxSuper - yIniSalto) > 4.0, `Supersalto+doble debe subir > 4.0 m (subió ${(yMaxSuper - yIniSalto).toFixed(2)} m, doble=${hizoDoble})`);

  // 3. Imán de monedas
  const estIman = crearEstadoJugador(col2);
  estIman.poderes.iman = 8;
  const monCerca = col2.monedas.find(m => !m.recogida);
  assert.ok(monCerca, 'Debe haber monedas disponibles para el test de imán');
  estIman.x = monCerca.x + 6.8;
  estIman.z = monCerca.z;
  estIman.y = Math.max(monCerca.y - 1.0, Escenario.alturaEn(esc2, estIman.x, estIman.z));
  estIman.enSuelo = false;
  estIman.ultimoSueloY = estIman.y;
  for (let i = 0; i < 90 && !monCerca.recogida; i++) {
    actualizarJugador(estIman, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc2, col2, Escenario);
  }
  assert.ok(monCerca.recogida && estIman.monedasRecogidas >= 1, 'El imán debe atraer y recoger monedas cercanas (~7 m)');

  // 4. Escudo protector ante caída al agua
  const estEscudo = crearEstadoJugador(col2);
  estEscudo.poderes.escudo = true;
  const ag = col2.aguas[col2.aguas.length - 1];
  let wxAgua = ag.x, wzAgua = ag.z;
  for (let off = -4; off <= 4; off += 0.5) {
    const px = ag.x + off * ag.cos, pz = ag.z - off * ag.sin;
    if (Escenario.alturaEn(esc2, px, pz) < ag.yNivel - 0.5) { wxAgua = px; wzAgua = pz; break; }
  }
  estEscudo.x = wxAgua; estEscudo.z = wzAgua; estEscudo.y = ag.yNivel - 0.1; estEscudo.enSuelo = false; estEscudo.enPlataforma = null;
  const evEsc = actualizarJugador(estEscudo, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc2, col2, Escenario);
  assert.ok(evEsc.includes('escudo_salva') && !estEscudo.poderes.escudo && estEscudo.reapariciones === 0,
    'El escudo debe salvar de caer al agua sin sumar caída');

  // 5. Tobogán + pad turbo en Fase 1-1
  const trTob = esc.juego.tramos.find(t => t.tipo === 'tobogan');
  assert.ok(trTob, 'Fase 1-1 debe incluir un tramo tobogan');
  const estTob = crearEstadoJugador(col2);
  const pIniTob = aMundo(eje, trTob.s0 + 1.5, 0);
  const pFinTob = aMundo(eje, trTob.s1 - 2.0, 0);
  estTob.x = pIniTob.x; estTob.z = pIniTob.z;
  estTob.y = Escenario.alturaEn(esc2, pIniTob.x, pIniTob.z);
  estTob.enSuelo = true; estTob.ultimoSueloY = estTob.y;
  let pisoTobogan = false;
  let velMaxTob = 0;
  for (let i = 0; i < 120; i++) {
    const dx = pFinTob.x - estTob.x, dz = pFinTob.z - estTob.z, dist = Math.hypot(dx, dz) || 1;
    actualizarJugador(estTob, { moverX: dx / dist, moverZ: dz / dist, saltar: false }, 1 / 60, esc2, col2, Escenario);
    if (estTob.enTobogan) pisoTobogan = true;
    velMaxTob = Math.max(velMaxTob, Math.hypot(estTob.vx, estTob.vz));
  }
  assert.ok(pisoTobogan && velMaxTob > 11.0, `El tobogán debe activar enTobogan y superar 11 m/s (vel=${velMaxTob.toFixed(2)})`);

  // 6. Obstáculo giratorio en Fase 1-2 (colisión + empuje)
  const escMol = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[1]);
  const colMol = prepararColisionesNivel(escMol, Escenario);
  assert.ok(colMol.obstaculos.length > 0, 'Fase 1-2 debe tener obstáculos giratorios');
  const ob = colMol.obstaculos[0];
  const estMol = crearEstadoJugador(colMol);
  let golpeado = false;
  let velEmpuje = 0;
  for (let i = 0; i < 240 && !golpeado; i++) {
    const ang = (ob.rotYRad || 0) + (colMol.tiempoPlataformas || 0) * ob.vel + ob.fase;
    estMol.x = ob.x + Math.cos(ang) * 2.2;
    estMol.z = ob.z - Math.sin(ang) * 2.2;
    estMol.y = ob.y + 0.35;
    estMol.enSuelo = true;
    estMol.vx = 0; estMol.vz = 0;
    const ev = actualizarJugador(estMol, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escMol, colMol, Escenario);
    if (ev.includes('golpe_obstaculo')) {
      golpeado = true;
      velEmpuje = Math.hypot(estMol.vx, estMol.vz);
    }
  }
  assert.ok(golpeado && velEmpuje > 4.0, `El obstáculo giratorio debe golpear y empujar > 4 m/s (vel=${velEmpuje.toFixed(2)})`);

  // 7. Modo Contrarreloj, aros de +5 s y tiempo agotado
  const estContra = crearEstadoJugador(col2, { contrarreloj: true, tiempoLimite: 20 });
  for (let i = 0; i < 60; i++) {
    actualizarJugador(estContra, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc2, col2, Escenario);
  }
  assert.ok(estContra.tiempoRestante < 19.1 && estContra.tiempoRestante > 18.8, 'Contrarreloj debe descontar tiempo');
  const aro = col2.arosTiempo[0];
  assert.ok(aro, 'Debe haber aros de tiempo disponibles');
  const antesAro = estContra.tiempoRestante;
  estContra.x = aro.x; estContra.z = aro.z; estContra.y = aro.y - 0.5;
  const evAro = actualizarJugador(estContra, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc2, col2, Escenario);
  assert.ok(evAro.some(e => e && e.tipo === 'aro_tiempo' && e.segundos === 5) && estContra.tiempoRestante > antesAro + 4.5,
    'Cruzar un aro de tiempo debe sumar +5 s');
  estContra.tiempoRestante = 0.04;
  let agoto = false;
  for (let i = 0; i < 10; i++) {
    if (actualizarJugador(estContra, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc2, col2, Escenario).includes('tiempo_agotado')) {
      agoto = true;
    }
  }
  assert.ok(agoto && estContra.tiempoAgotado === true, 'Al llegar a 0 s debe emitir tiempo_agotado');

  // 8. Impulso / Dash en suelo y límite único en aire
  const estDash = crearEstadoJugador(col2);
  let vioDash = false;
  let velMaxDash = 0;
  for (let i = 0; i < 12; i++) {
    const ev = actualizarJugador(estDash, { moverX: 1, moverZ: 0, saltar: false, impulso: i === 0 }, 1 / 60, esc2, col2, Escenario);
    if (ev.includes('impulso_dash')) vioDash = true;
    velMaxDash = Math.max(velMaxDash, Math.hypot(estDash.vx, estDash.vz));
  }
  assert.ok(vioDash && velMaxDash > 12.5, `El impulso debe superar 12.5 m/s (vel=${velMaxDash.toFixed(2)})`);
  estDash.enSuelo = false;
  estDash.vy = 4;
  estDash.tRecargaImpulso = 0;
  const evAire1 = actualizarJugador(estDash, { moverX: 1, moverZ: 0, saltar: false, impulso: true }, 1 / 60, esc2, col2, Escenario);
  assert.ok(evAire1.includes('impulso_dash') && estDash.impulsoAereoUsado === true, 'Primer impulso aéreo debe ejecutarse');
  estDash.tRecargaImpulso = 0;
  actualizarJugador(estDash, { moverX: 1, moverZ: 0, saltar: false, impulso: false }, 1 / 60, esc2, col2, Escenario);
  const evAire2 = actualizarJugador(estDash, { moverX: 1, moverZ: 0, saltar: false, impulso: true }, 1 / 60, esc2, col2, Escenario);
  assert.ok(!evAire2.includes('impulso_dash'), 'No debe permitir un segundo impulso aéreo sin tocar suelo');

  // 9. Estrellas de la Aldea (3 -> Escudo + Turbo + +6 s en Contrarreloj)
  const colEst = prepararColisionesNivel(esc, Escenario);
  assert.ok(colEst.estrellasAldea.length >= 3, 'Fase 1-1 debe tener 3 estrellas de aldea');
  const estAld = crearEstadoJugador(colEst, { contrarreloj: true, tiempoLimite: 30 });
  let evUltima = null;
  for (let k = 0; k < 3; k++) {
    const s = colEst.estrellasAldea[k];
    estAld.x = s.x; estAld.z = s.z; estAld.y = s.y - 0.8;
    const tAntes = estAld.tiempoRestante;
    const ev = actualizarJugador(estAld, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc, colEst, Escenario);
    const evStar = ev.find(e => e && e.tipo === 'estrella_aldea');
    assert.ok(evStar && evStar.cuenta === k + 1, `Debe recoger estrella ${k + 1}/3`);
    if (k === 2) {
      evUltima = evStar;
      assert.ok(estAld.tiempoRestante > tAntes + 5.5, 'La 3.ª estrella debe añadir +6 s en Contrarreloj');
    }
  }
  assert.ok(evUltima.completada && estAld.poderes.escudo && estAld.poderes.turbo >= 7.5,
    'Completar las 3 estrellas de aldea debe otorgar Escudo y Turbo');
});

test('Simulación física real supera todos los obstáculos en 10 fases (2 por mundo)', () => {
  const seleccion = [];
  for (const m of MUNDOS) seleccion.push({ mundo: m, fase: m.fases[0] }, { mundo: m, fase: m.fases[2] });

  for (const { mundo, fase } of seleccion) {
    const esc = obtenerEscenarioFase(mundo, fase);
    const col = prepararColisionesNivel(esc, Escenario);
    const eje = esc.juego.eje;

    for (const tr of esc.juego.tramos) {
      if (tr.tipo === 'descenso') {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 1.5, 0);
        const p1 = aMundo(eje, tr.s1 + 1.5, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        const r = simularTramoHacia(est, esc, col, { x: p1.x, z: p1.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: false, exigirSuelo: true, maxPasos: 240
        });
        assert.ok(r.ok, `Fase ${fase.id}: falló descenso: ${r.motivo}`);
      }

      if (tr.tipo === 'grieta') {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 2.5, 0);
        const p1 = aMundo(eje, tr.s1 + 2.5, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        const r = simularTramoHacia(est, esc, col, { x: p1.x, z: p1.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, exigirSuelo: true, maxPasos: 180
        });
        assert.ok(r.ok, `Fase ${fase.id}: falló grieta: ${r.motivo}`);
      }

      if ((tr.tipo === 'abismo' || tr.tipo === 'pasarela' || tr.tipo === 'fragiles' || tr.tipo === 'bifurcacion') && tr.pl) {
        const est = crearEstadoJugador(col);
        const latEntrada = tr.tipo === 'bifurcacion' ? -2.4 : 0;
        const p0 = aMundo(eje, tr.s0 - 2.0, latEntrada);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        const lista = tr.tipo === 'bifurcacion' ? tr.pl.filter(q => q.ruta !== 'bonus') : tr.pl;
        for (const pl of lista) {
          const obj = aMundo(eje, tr.s0 + pl.s, pl.lat);
          const tol = Math.min(pl.ancho || pl.tam, pl.largoS || pl.tam) * 0.42;
          const r = simularTramoHacia(est, esc, col, { x: obj.x, z: obj.z, yMin: tr.h0 + pl.y - 0.35 }, {
            saltarEnBorde: true, tolerancia: tol, exigirSuelo: true, maxPasos: 220
          });
          assert.ok(r.ok, `Fase ${fase.id}: falló ${tr.tipo}: ${r.motivo}`);
        }
        const pFin = aMundo(eje, tr.s1 + 2.2, latEntrada);
        const rFin = simularTramoHacia(est, esc, col, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.5, exigirSuelo: true, maxPasos: 220
        });
        assert.ok(rFin.ok, `Fase ${fase.id}: falló salida de ${tr.tipo}: ${rFin.motivo}`);
      }

      if (tr.tipo === 'moviles' && tr.pl) {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 2.0, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        for (const pl of tr.pl) {
          const colPl = buscarPlataformaColision(col, eje, tr.s0 + pl.s, pl.lat);
          const r = simularTramoHacia(est, esc, col, { pl: colPl }, {
            saltarEnBorde: true, tolerancia: pl.tam * 0.44, exigirSuelo: true, maxPasos: 280
          });
          assert.ok(r.ok, `Fase ${fase.id}: falló móviles: ${r.motivo}`);
        }
        const pFin = aMundo(eje, tr.s1 + 2.2, 0);
        const rFin = simularTramoHacia(est, esc, col, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 260
        });
        assert.ok(rFin.ok, `Fase ${fase.id}: falló salida de móviles: ${rFin.motivo}`);
      }

      if (tr.tipo === 'trampolines' && tr.pl) {
        const est = crearEstadoJugador(col);
        if (tr.modo === 'canon') {
          const p0 = aMundo(eje, tr.s0 - 2.0, 0);
          est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
          for (const pl of tr.pl) {
            const obj = aMundo(eje, tr.s0 + pl.s, pl.lat);
            const r = simularTramoHacia(est, esc, col, { x: obj.x, z: obj.z, yMin: tr.h0 + pl.y - 0.35 }, {
              saltarEnBorde: true,
              tolerancia: pl.tam * 0.45,
              yMax: tr.h0 + pl.y + 1.5,
              exigirSuelo: true,
              aceptarImpulso: true,
              maxPasos: 220
            });
            assert.ok(r.ok, `Fase ${fase.id}: falló trampolín cañón: ${r.motivo}`);
          }
          const pFin = aMundo(eje, tr.s1 + 2.4, 0);
          const rFin = simularTramoHacia(est, esc, col, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
            saltarEnBorde: false, tolerancia: 1.7, exigirSuelo: true, maxPasos: 240
          });
          assert.ok(rFin.ok, `Fase ${fase.id}: falló salida de trampolín cañón: ${rFin.motivo}`);
        } else if (tr.modo === 'escalada' && tr.cortes) {
          let yBase = tr.h0;
          const p0 = aMundo(eje, tr.s0 + 1.5, tr.pl[0].lat);
          est.x = p0.x; est.z = p0.z; est.y = tr.h0; est.ultimoSueloY = tr.h0;
          for (let k = 0; k < tr.cortes.length; k++) {
            const pl = tr.pl[k];
            const c = tr.cortes[k];
            const pPad = aMundo(eje, tr.s0 + pl.s, pl.lat);
            const rPad = simularTramoHacia(est, esc, col, { x: pPad.x, z: pPad.z, yMin: tr.h0 + pl.y - 0.5 }, {
              saltarEnBorde: false, tolerancia: 1.4, exigirSuelo: true, aceptarImpulso: true, maxPasos: 180
            });
            assert.ok(rPad.ok, `Fase ${fase.id}: no alcanzó pad trampolín escalada: ${rPad.motivo}`);
            yBase += c.alto;
            const pArriba = aMundo(eje, tr.s0 + c.sWall + 3.0, pl.lat);
            const rSub = simularTramoHacia(est, esc, col, { x: pArriba.x, z: pArriba.z, yMin: yBase - 0.5 }, {
              saltarEnBorde: false, tolerancia: 1.8, exigirSuelo: true, maxPasos: 220
            });
            assert.ok(rSub.ok, `Fase ${fase.id}: no subió escalón de trampolín: ${rSub.motivo}`);
          }
        }
      }

      if ((tr.tipo === 'pilares' || tr.tipo === 'rio') && tr.pi) {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 1.8, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        for (const pi of tr.pi) {
          const obj = aMundo(eje, tr.s0 + pi.s, pi.lat);
          const r = simularTramoHacia(est, esc, col, { x: obj.x, z: obj.z, yMin: tr.h0 + pi.y - 0.4 }, {
            saltarEnBorde: true, tolerancia: pi.r * 0.75, exigirSuelo: true, maxPasos: 220
          });
          assert.ok(r.ok, `Fase ${fase.id}: falló pilar (${tr.tipo}): ${r.motivo}`);
        }
        const pFin = aMundo(eje, tr.s1 + 2.0, 0);
        const rFin = simularTramoHacia(est, esc, col, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.5, exigirSuelo: true, maxPasos: 220
        });
        assert.ok(rFin.ok, `Fase ${fase.id}: falló salida de ${tr.tipo}: ${rFin.motivo}`);
      }

      if (tr.tipo === 'lago' && tr.pd) {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 1.5, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        for (const pd of tr.pd) {
          const obj = aMundo(eje, tr.s0 + pd.s, pd.lat);
          const r = simularTramoHacia(est, esc, col, { x: obj.x, z: obj.z, yMin: tr.h0 + pd.y - 0.3 }, {
            saltarEnBorde: true, tolerancia: pd.tam * 0.42, exigirSuelo: true, maxPasos: 200
          });
          assert.ok(r.ok, `Fase ${fase.id}: falló piedra de poza: ${r.motivo}`);
        }
        const pFin = aMundo(eje, tr.s1 + 1.8, 0);
        const rFin = simularTramoHacia(est, esc, col, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.4, exigirSuelo: true, maxPasos: 200
        });
        assert.ok(rFin.ok, `Fase ${fase.id}: falló salida de poza: ${rFin.motivo}`);
      }

      if (tr.tipo === 'muro' && tr.repisas) {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s1 - 5.5, tr.repisas[0].lat);
        est.x = p0.x; est.z = p0.z; est.y = tr.h0; est.ultimoSueloY = tr.h0;
        for (let idx = 0; idx < tr.repisas.length; idx++) {
          const rep = tr.repisas[idx];
          const obj = aMundo(eje, rep.s, rep.lat);
          const r = simularTramoHacia(est, esc, col, { x: obj.x, z: obj.z, yMin: rep.h - 0.25 }, {
            saltarInmediato: idx > 0,
            saltarSiCerca: idx === 0 ? 3.4 : undefined,
            tolerancia: rep.tam * 0.44,
            exigirSuelo: true,
            maxPasos: 220
          });
          assert.ok(r.ok, `Fase ${fase.id}: falló repisa muro h=${rep.h.toFixed(1)}: ${r.motivo}`);
        }
        const ultRep = tr.repisas[tr.repisas.length - 1];
        const pFin = aMundo(eje, tr.s1 + 2.2, ultRep.lat);
        const rFin = simularTramoHacia(est, esc, col, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarInmediato: true, tolerancia: 1.5, exigirSuelo: true, maxPasos: 200
        });
        assert.ok(rFin.ok, `Fase ${fase.id}: falló subida final muro: ${rFin.motivo}`);
      }

      if (tr.tipo === 'aldea') {
        const p0 = aMundo(eje, tr.s0 - 1.5, 0);
        const pSalida = aMundo(eje, tr.s1 + 1.5, 0);

        // 1) Comprobar que NO basta con caminar recto por el suelo sin saltar (el pueblo exige interacción real)
        const estRecto = crearEstadoJugador(col);
        estRecto.x = p0.x; estRecto.z = p0.z; estRecto.y = Escenario.alturaEn(esc, p0.x, p0.z); estRecto.ultimoSueloY = estRecto.y;
        const rRecto = simularTramoHacia(estRecto, esc, col, { x: pSalida.x, z: pSalida.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: false, tolerancia: 1.8, exigirSuelo: true, maxPasos: 460
        });
        assert.equal(rRecto.ok, false, `Fase ${fase.id} (${tr.modoAldea}): el pueblo no debe cruzarse andando recto sin interactuar`);

        // 2) Simular el recorrido urbano real (puerta amurallada -> puentes/escalinatas/balcones/pasarelas -> plaza alta -> salida)
        const est = crearEstadoJugador(col);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        const pEntrada = aMundo(eje, tr.s0 + 12.5, 0);
        const rEnt = simularTramoHacia(est, esc, col, { x: pEntrada.x, z: pEntrada.z, yMin: tr.h0 - 0.4 }, {
          saltarEnBorde: false, tolerancia: 1.5, exigirSuelo: true, maxPasos: 180
        });
        assert.ok(rEnt.ok, `Fase ${fase.id}: falló entrada bajo puerta_ciudad: ${rEnt.motivo}`);

        const wps = tr.rutaPrincipal || [];
        for (let idxW = 0; idxW < wps.length; idxW++) {
          const wp = wps[idxW];
          if (tr.modoAldea === 'alcazaba' && idxW === 2) {
            const ladoA = tr.ladoAldea || 1;
            const pRodeo = aMundo(eje, tr.s0 + 30.8, -4.2 * ladoA);
            const rRod = simularTramoHacia(est, esc, col, { x: pRodeo.x, z: pRodeo.z, yMin: tr.h0 + 1.8 }, {
              saltarEnBorde: false, tolerancia: 1.5, exigirSuelo: true, maxPasos: 220
            });
            assert.ok(rRod.ok, `Fase ${fase.id}: falló patio central en alcazaba: ${rRod.motivo}`);
          }
          const dest = wp.movil
            ? { pl: col.plataformas.find(p => p.id === wp.id) }
            : Object.assign(aMundo(eje, wp.s, wp.lat), { yMin: wp.h - 0.35 });
          const rWp = simularTramoHacia(est, esc, col, dest, {
            saltarEnBorde: true,
            saltarSiCerca: 3.6,
            tolerancia: Math.min(wp.ancho || 3.8, wp.largoS || 3.8) * 0.42,
            exigirSuelo: true,
            maxPasos: 260
          });
          assert.ok(rWp.ok, `Fase ${fase.id} (${tr.modoAldea}): falló tramo urbano wp#${idxW}: ${rWp.motivo}`);
        }

        const rFin = simularTramoHacia(est, esc, col, { x: pSalida.x, z: pSalida.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.8, exigirSuelo: true, maxPasos: 300
        });
        assert.ok(rFin.ok && est.reapariciones === 0, `Fase ${fase.id} (${tr.modoAldea}): falló salida del pueblo: ${rFin.motivo}`);
      }

      if (tr.tipo === 'tobogan') {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0, 0);
        const p1 = aMundo(eje, tr.s1 + 2.0, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        const r = simularTramoHacia(est, esc, col, { x: p1.x, z: p1.z, yMin: tr.h1 - 0.6 }, {
          saltarEnBorde: false, tolerancia: 1.8, exigirSuelo: true, maxPasos: 300
        });
        assert.ok(r.ok, `Fase ${fase.id}: falló tobogán: ${r.motivo}`);
      }

      if (tr.tipo === 'lago_salto' && tr.pl) {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 1.5, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        for (const pl of tr.pl) {
          const esTramp = (pl.rebote || 0) > 0;
          const dest = pl.movil
            ? { pl: buscarPlataformaColision(col, eje, tr.s0 + pl.s, pl.lat) }
            : Object.assign(aMundo(eje, tr.s0 + pl.s, pl.lat), { yMin: tr.h0 + pl.y - 0.35 });
          const r = simularTramoHacia(est, esc, col, dest, {
            saltarEnBorde: true,
            tolerancia: pl.tam * 0.45,
            yMax: esTramp ? (tr.h0 + pl.y + 1.5) : Infinity,
            exigirSuelo: true,
            aceptarImpulso: esTramp,
            maxPasos: 260
          });
          assert.ok(r.ok, `Fase ${fase.id}: falló lago_salto: ${r.motivo}`);
        }
        const pFin = aMundo(eje, tr.s1 + 2.2, 0);
        const rFin = simularTramoHacia(est, esc, col, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 240
        });
        assert.ok(rFin.ok, `Fase ${fase.id}: falló salida de lago_salto: ${rFin.motivo}`);
      }

      if (tr.tipo === 'molinos') {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 1.5, 4.4);
        const p1 = aMundo(eje, tr.s1 + 1.5, 4.4);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        const r = simularTramoHacia(est, esc, col, { x: p1.x, z: p1.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: false, tolerancia: 1.8, exigirSuelo: true, maxPasos: 340
        });
        assert.ok(r.ok && est.reapariciones === 0, `Fase ${fase.id}: falló molinos: ${r.motivo}`);
      }
    }
  }
});

test('5. Mundo Volcán aclarado y generador de fases aleatorias de 6 tipos jugables', () => {
  const volcan = MUNDOS.find(m => m.id === 'volcan');
  assert.ok(volcan && volcan.hora >= 14 && volcan.hora <= 16.2, `Hora del volcán debe ser luminosa (obtenido ${volcan?.hora})`);
  assert.ok(volcan.niebla <= 0.25, `Niebla del volcán reducida (obtenido ${volcan.niebla})`);
  assert.equal(Escenario.BIOMAS.volcanico.agua, '#e85a1c');
  assert.ok(Escenario.BIOMAS.volcanico.tintePared[0] >= 1.0);

  // Determinismo por semilla
  const d1 = generarFaseAleatoria({ tipoId: 'velocidad', mundoId: 'volcan', dificultadId: 'media', longitudId: 'estandar', semilla: 77123 });
  const d2 = generarFaseAleatoria({ tipoId: 'velocidad', mundoId: 'volcan', dificultadId: 'media', longitudId: 'estandar', semilla: 77123 });
  assert.deepEqual(d1.fase, d2.fase, 'Misma semilla debe producir fase idéntica');

  assert.equal(TIPOS_FASE_ALEATORIA.length, 6, 'Debe haber 6 tipos de fase aleatoria');
  const casos = [
    { tipoId: 'variada', recorridoId: 'herradura', mundoId: 'prado', dificultadId: 'facil', longitudId: 'corta', semilla: 12001 },
    { tipoId: 'velocidad', recorridoId: 'descenso', mundoId: 'volcan', dificultadId: 'media', longitudId: 'estandar', semilla: 23002 },
    { tipoId: 'aldea', recorridoId: 'zigzag', mundoId: 'otono', dificultadId: 'media', longitudId: 'larga', semilla: 34003 },
    { tipoId: 'acuatica', recorridoId: 'islas', mundoId: 'nieve', dificultadId: 'dificil', longitudId: 'estandar', semilla: 45004 },
    { tipoId: 'acrobatica', recorridoId: 'espiral', mundoId: 'desierto', dificultadId: 'dificil', longitudId: 'estandar', semilla: 56005 },
    { tipoId: 'extrema', recorridoId: 'canon', mundoId: 'volcan', dificultadId: 'extrema', longitudId: 'corta', semilla: 67006 }
  ];

  for (const cfg of casos) {
    const { mundo, fase } = generarFaseAleatoria(cfg);
    assert.equal(fase.aleatoria, true);
    let escGen = null;
    for (let intento = 0; intento < 6; intento++) {
      escGen = Escenario.crear({
        plantilla: 'plataformas',
        semilla: fase.semilla + intento,
        bioma: mundo.bioma,
        dificultad: fase.dificultad,
        ancho: fase.ancho,
        factorSalto: fase.factorSalto,
        intro: fase.intro,
        bloques: fase.bloques,
        final: fase.final,
        trazado: fase.trazado,
        entorno: fase.entorno,
        inicioCorto: fase.inicioCorto,
        variarBloques: fase.variarBloques,
        hora: fase.hora,
        niebla: mundo.niebla
      });
      if (escGen.juego?.jugable) break;
    }
    assert.equal(escGen.juego.jugable, true, `Tipo aleatorio ${cfg.tipoId} (${cfg.recorridoId}) en ${cfg.mundoId} debe ser jugable`);
    if (cfg.recorridoId === 'islas') {
      assert.equal(escGen.terreno.agua.activa, true, 'El entorno de islas debe activar el mar abierto / mar de lava');
    }
    const col = prepararColisionesNivel(escGen, Escenario);
    const est = crearEstadoJugador(col);
    for (let k = 0; k < 20; k++) {
      actualizarJugador(est, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escGen, col, Escenario);
    }
    assert.equal(est.reapariciones, 0, `Jugador estable al inicio en fase aleatoria ${cfg.tipoId}`);

    const ev = evaluarVictoria(fase, fase.metaTiempo - 5, col.monedas.length, col.monedas.length);
    assert.equal(ev.estrellas, 3, `evaluarVictoria debe conceder 3 estrellas en ${cfg.tipoId}`);
  }

  // Verificar que 6 partidas seguidas en el MISMO bioma (nieve) sin semilla fija varían de recorrido, entorno y arranque
  const firmasRecorrido = new Set();
  const primerosBloques = new Set();
  const rumbosSalida = [];
  for (let i = 0; i < 6; i++) {
    const { mundo, fase } = generarFaseAleatoria({ tipoId: 'azar', recorridoId: 'azar', mundoId: 'nieve' });
    firmasRecorrido.add(`${fase.entorno}:${fase.trazado}`);
    primerosBloques.add(fase.bloques[0]);
    const escTmp = Escenario.crear({
      plantilla: 'plataformas',
      semilla: fase.semilla,
      bioma: mundo.bioma,
      dificultad: fase.dificultad,
      ancho: fase.ancho,
      factorSalto: fase.factorSalto,
      intro: fase.intro,
      bloques: fase.bloques,
      final: fase.final,
      trazado: fase.trazado,
      entorno: fase.entorno,
      inicioCorto: fase.inicioCorto,
      variarBloques: fase.variarBloques
    });
    const q0 = escTmp.juego.eje[0];
    rumbosSalida.push(Math.round(Math.atan2(q0.tx, q0.tz) * 10));
  }
  assert.ok(firmasRecorrido.size >= 4, `Se esperaban >= 4 combinaciones distintas de entorno:trazado, obtenidas: ${firmasRecorrido.size}`);
  assert.ok(primerosBloques.size >= 4, `Se esperaban >= 4 bloques iniciales distintos, obtenidos: ${primerosBloques.size}`);
  assert.ok(new Set(rumbosSalida).size >= 3, `El rumbo de salida del eje debe variar entre partidas`);
});
