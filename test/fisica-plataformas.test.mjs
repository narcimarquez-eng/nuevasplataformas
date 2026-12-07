// Pruebas automáticas de física y jugabilidad real sobre las 20 fases oficiales de catalogo-mundos.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  prepararColisionesNivel,
  crearEstadoJugador,
  actualizarJugador,
  infoSombraBajoJugador,
  calcularRumboGuia,
  calcularDistanciaSeguraCamara,
  calcularHitosBarraAvance,
  calcularRutaFantasma,
  generarRutaRivalContrarreloj
} from '../js/fisica-jugador.js';
import { MUNDOS, todasLasFases, obtenerFase, siguienteFase } from '../js/catalogo-mundos.js';
import {
  TIPOS_FASE_ALEATORIA,
  BLOQUES_CONSTRUCTOR,
  HORAS_CONSTRUCTOR,
  generarFaseAleatoria,
  generarFaseCustom,
  claveDiaActual,
  generarDesafioDelDia,
  construirUrlFaseCompartida,
  construirUrlFaseCustom,
  parsearFaseCustomUrl
} from '../js/generador-fases.js';
import { evaluarVictoria, GestorProgreso, CATALOGO_TRAJES, METADATOS_PERSONAJES, CATALOGO_ESTELAS, CATALOGO_LOGROS } from '../js/progreso.js';
import { SistemaSonido } from '../js/sonido.js';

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
      plantilla: fase.plantilla || 'plataformas',
      planoId: fase.planoId,
      semilla: fase.semilla,
      bioma: mundo.bioma,
      dificultad: fase.dificultad,
      numBloques: fase.numBloques,
      ancho: fase.ancho,
      factorSalto: fase.factorSalto,
      intro: fase.intro,
      bloques: fase.bloques,
      final: fase.final,
      trazado: fase.trazado,
      entorno: fase.entorno,
      esDesafio: !!fase.esDesafio,
      santuarioMundos: !!fase.santuarioMundos,
      cieloDinamico: !!fase.cieloDinamico,
      nubes: fase.nubes,
      hora: fase.hora != null ? fase.hora : mundo.hora,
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
  // El bot de prueba mide solo el plataformeo: los enemigos y trampas del camino se esquivan a mano en el juego real
  estado.esSimulacionBot = true;
  let enAireSaltando = false;

  for (let i = 0; i < maxPasos; i++) {
    const objX = destino.pl ? destino.pl.x : destino.x;
    const objZ = destino.pl ? destino.pl.z : destino.z;
    const yMin = destino.pl ? (destino.pl.yTop - 0.35) : (destino.yMin ?? -999);
    const yMax = opts.yMax ?? Infinity;
    const dx = objX - estado.x;
    const dz = objZ - estado.z;
    const dist = Math.hypot(dx, dz);

    if (opts.aceptarCanon && estado.enCanon) {
      return { ok: true, pasos: i };
    }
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

test('Las 47 fases oficiales (9 mundos × 5 fases + especiales 1-6 y 1-7) son jugables y variadas', () => {
  const todas = todasLasFases();
  assert.equal(todas.length, 47);
  assert.equal(todas.filter(x => x.fase.esDesafio).length, 9, 'Cada mundo debe tener exactamente 1 desafío final');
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
        .filter(e => e.tipo === 'arbol' || e.tipo === 'bosque' || e.tipo === 'arbol_ez')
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

  for (const requerido of ['aldea', 'tobogan', 'tobogan_agua', 'lago_salto', 'molinos', 'cueva', 'cascada', 'cornisa', 'muralla', 'castillo']) {
    assert.ok(tiposUsados.has(requerido), `Falta el tipo de tramo '${requerido}' en el catálogo`);
  }
  assert.ok(tiposUsados.size >= 18, `Se esperaban al menos 18 tipos de tramo distintos, obtenidos: ${[...tiposUsados].join(', ')}`);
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

  // Anillo vertical bajo los pies (distingue plataforma firme vs agua/peligro) y guía de rumbo
  const estSombra = crearEstadoJugador(col);
  estSombra.x = pl.x;
  estSombra.z = pl.z;
  estSombra.y = pl.yTop + 2.4;
  estSombra.enSuelo = false;
  const infPlat = infoSombraBajoJugador(estSombra, esc, col, Escenario);
  assert.ok(infPlat.sobrePlataforma && !infPlat.sobrePeligro && Math.abs(infPlat.ySombra - pl.yTop) < 0.05,
    'Sobre una plataforma debe proyectar el anillo vertical justo en su cara superior');

  estSombra.x = wxAgua;
  estSombra.z = wzAgua;
  estSombra.y = ag.yNivel + 2.5;
  const infAgua = infoSombraBajoJugador(estSombra, esc, col, Escenario);
  assert.ok(infAgua.sobrePeligro && Math.abs(infAgua.ySombra - ag.yNivel) < 0.05,
    'Sobre agua o lava debe proyectar el anillo en la lámina de agua marcando peligro');

  const guia0 = calcularRumboGuia(estLargo, col, 0.5);
  assert.ok(Number.isFinite(guia0.yawObjetivo) && guia0.desorientado === false, 'Al iniciar debe calcular rumbo válido sin alerta');
  estLargo.yaw = guia0.yawObjetivo + Math.PI;
  const guiaReves = calcularRumboGuia(estLargo, col, 0);
  assert.equal(guiaReves.desorientado, true, 'Mirar en sentido contrario a la ruta debe activar aviso de rumbo');

  // Registro de velocidad de impacto al aterrizar desde gran altura
  const estImp = crearEstadoJugador(col);
  estImp.y = yBase + 4.8;
  estImp.vy = -12;
  estImp.enSuelo = false;
  let vioImpactoFuerte = false;
  for (let i = 0; i < 40; i++) {
    const ev = actualizarJugador(estImp, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc, col, Escenario);
    if (ev.includes('aterrizaje') && estImp.ultimoImpactoVel >= 13.5) vioImpactoFuerte = true;
  }
  assert.ok(vioImpactoFuerte, 'Caer desde gran altura debe registrar ultimoImpactoVel >= 13.5 m/s para cámara/polvo');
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

      if (tr.tipo === 'cueva') {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 1.5, 0);
        const p1 = aMundo(eje, tr.s1 + 1.5, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        const r = simularTramoHacia(est, esc, col, { x: p1.x, z: p1.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: false, exigirSuelo: true, maxPasos: 300
        });
        assert.ok(r.ok, `Fase ${fase.id}: falló cueva: ${r.motivo}`);
      }

      if (tr.tipo === 'cascada' && tr.pl) {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 1.5, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        for (const pl of tr.pl) {
          const dest = pl.movil
            ? { pl: buscarPlataformaColision(col, eje, tr.s0 + pl.s, pl.lat) }
            : Object.assign(aMundo(eje, tr.s0 + pl.s, pl.lat), { yMin: tr.h0 + pl.y - 0.35 });
          const tol = Math.min(pl.ancho || pl.tam, pl.largoS || pl.tam) * 0.45;
          const r = simularTramoHacia(est, esc, col, dest, {
            saltarEnBorde: true, tolerancia: tol, exigirSuelo: true, maxPasos: 260
          });
          assert.ok(r.ok, `Fase ${fase.id}: falló cascada: ${r.motivo}`);
        }
        const pFin = aMundo(eje, tr.s1 + 2.2, 0);
        const rFin = simularTramoHacia(est, esc, col, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 240
        });
        assert.ok(rFin.ok, `Fase ${fase.id}: falló salida de cascada: ${rFin.motivo}`);
      }

      if ((tr.tipo === 'abismo' || tr.tipo === 'pasarela' || tr.tipo === 'fragiles' || tr.tipo === 'bifurcacion' || tr.tipo === 'cornisa' || tr.tipo === 'muralla') && tr.pl) {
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

      if (tr.tipo === 'castillo' && tr.pl) {
        const est = crearEstadoJugador(col);
        const p0 = aMundo(eje, tr.s0 - 1.5, 0);
        est.x = p0.x; est.z = p0.z; est.y = Escenario.alturaEn(esc, p0.x, p0.z); est.ultimoSueloY = est.y;
        for (const pl of tr.pl) {
          const obj = aMundo(eje, tr.s0 + pl.s, pl.lat);
          const tol = Math.min(pl.ancho || pl.tam, pl.largoS || pl.tam) * 0.44;
          const r = simularTramoHacia(est, esc, col, { x: obj.x, z: obj.z, yMin: tr.h0 + pl.y - 0.35 }, {
            saltarEnBorde: true, tolerancia: tol, exigirSuelo: true, maxPasos: 220
          });
          assert.ok(r.ok, `Fase ${fase.id}: falló puente de castillo: ${r.motivo}`);
        }
        const pPatio = aMundo(eje, tr.s0 + 26.5, -4.2);
        const rPat = simularTramoHacia(est, esc, col, { x: pPatio.x, z: pPatio.z, yMin: tr.h0 - 0.4 }, {
          saltarEnBorde: false, tolerancia: 1.6, exigirSuelo: true, maxPasos: 260
        });
        assert.ok(rPat.ok, `Fase ${fase.id}: falló patio de castillo: ${rPat.motivo}`);
        const pEsc1 = aMundo(eje, tr.s0 + 39.0, 0);
        const rEsc = simularTramoHacia(est, esc, col, { x: pEsc1.x, z: pEsc1.z, yMin: tr.h0 + 0.9 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 240
        });
        assert.ok(rEsc.ok, `Fase ${fase.id}: falló escalinata de castillo: ${rEsc.motivo}`);
        const pFin = aMundo(eje, tr.s1 + 2.0, 0);
        const rFin = simularTramoHacia(est, esc, col, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 220
        });
        assert.ok(rFin.ok, `Fase ${fase.id}: falló salida de castillo: ${rFin.motivo}`);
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

      if (tr.tipo === 'salto_canon') {
        const est = crearEstadoJugador(col);
        const pIniC = aMundo(eje, tr.s0 - 1.5, 0);
        est.x = pIniC.x; est.z = pIniC.z;
        est.y = Escenario.alturaEn(esc, pIniC.x, pIniC.z); est.ultimoSueloY = est.y;
        const pCan = aMundo(eje, tr.s0 + 2.5, 0);
        const rCan = simularTramoHacia(est, esc, col, { x: pCan.x, z: pCan.z, yMin: tr.h0 - 0.5 }, {
          saltarEnBorde: false, aceptarCanon: true, tolerancia: 1.5, exigirSuelo: false, maxPasos: 120
        });
        assert.ok(rCan.ok, `Fase ${fase.id}: el bot no alcanzó la boca de salto_canon: ${rCan.motivo}`);
        const pFinC = aMundo(eje, tr.s1 + 2.0, 0);
        const rFinC = simularTramoHacia(est, esc, col, { x: pFinC.x, z: pFinC.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: false, tolerancia: 1.8, exigirSuelo: true, maxPasos: 280
        });
        assert.ok(rFinC.ok, `Fase ${fase.id}: falló aterrizaje tras salto_canon: ${rFinC.motivo}`);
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

  assert.equal(TIPOS_FASE_ALEATORIA.length, 7, 'Debe haber 7 tipos de fase aleatoria');
  const casos = [
    { tipoId: 'variada', recorridoId: 'herradura', mundoId: 'prado', dificultadId: 'facil', longitudId: 'corta', semilla: 12001 },
    { tipoId: 'velocidad', recorridoId: 'descenso', mundoId: 'volcan', dificultadId: 'media', longitudId: 'estandar', semilla: 23002 },
    { tipoId: 'aldea', recorridoId: 'zigzag', mundoId: 'otono', dificultadId: 'media', longitudId: 'larga', semilla: 34003 },
    { tipoId: 'acuatica', recorridoId: 'islas', mundoId: 'nieve', dificultadId: 'dificil', longitudId: 'estandar', semilla: 45004 },
    { tipoId: 'acrobatica', recorridoId: 'espiral', mundoId: 'desierto', dificultadId: 'dificil', longitudId: 'estandar', semilla: 56005 },
    { tipoId: 'extrema', recorridoId: 'canon', mundoId: 'volcan', dificultadId: 'extrema', longitudId: 'corta', semilla: 67006 },
    { tipoId: 'expedicion', recorridoId: 'canon', mundoId: 'otono', dificultadId: 'media', longitudId: 'estandar', semilla: 78007 }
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
      plantilla: fase.plantilla || 'plataformas',
      planoId: fase.planoId,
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

test('6. Bloque B: criaturas patrulleras por bioma (pisotón, embestida y golpe lateral) y peligros dinámicos (rocas, péndulos y géiseres)', () => {
  const especiesVistas = new Set();
  const peligrosVistos = new Set();

  for (const { mundo, fase } of todasLasFases()) {
    const esc = obtenerEscenarioFase(mundo, fase);
    const criaturas = esc.juego.criaturas || [];
    const peligros = esc.juego.peligros || [];
    assert.ok(criaturas.length >= 2, `Fase ${fase.id}: debe tener >= 2 criaturas patrulleras`);
    assert.ok(peligros.length >= 2, `Fase ${fase.id}: debe tener >= 2 peligros dinámicos`);
    for (const c of criaturas) especiesVistas.add(c.especie);
    for (const p of peligros) peligrosVistos.add(p.tipo);
  }

  for (const esp of ['setita', 'erizo', 'escarabajo', 'yeti', 'magma']) {
    assert.ok(especiesVistas.has(esp), `Falta la especie de criatura '${esp}' en los 5 mundos`);
  }
  for (const tipoP of ['roca_rodante', 'pendulo', 'geiser']) {
    assert.ok(peligrosVistos.has(tipoP), `Falta el peligro '${tipoP}' en el catálogo`);
  }

  // 1) Pisotón desde arriba con súper rebote manteniendo salto + rearme de doble salto
  const esc1 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[0]);
  const col1 = prepararColisionesNivel(esc1, Escenario);
  assert.ok(col1.criaturas.length >= 2, 'Fase 1-1 debe preparar criaturas en colisiones');
  const cr = col1.criaturas[0];
  actualizarJugador(crearEstadoJugador(col1), { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc1, col1, Escenario);

  const estPis = crearEstadoJugador(col1);
  estPis.x = cr.x;
  estPis.z = cr.z;
  estPis.y = cr.y + cr.alto + 0.12;
  estPis.vy = -5.0;
  estPis.enSuelo = false;
  estPis.tCoyote = 0;
  estPis.saltosAereosRestantes = 0;
  let aplasto = false;
  let vyRebote = 0;
  for (let i = 0; i < 8 && !aplasto; i++) {
    estPis.x = cr.x;
    estPis.z = cr.z;
    const ev = actualizarJugador(estPis, { moverX: 0, moverZ: 0, saltar: true }, 1 / 60, esc1, col1, Escenario);
    if (ev.some(e => e && e.tipo === 'pisoton_criatura')) {
      aplasto = true;
      vyRebote = estPis.vy;
    }
  }
  assert.ok(aplasto && cr.estado === 'aplastada' && vyRebote >= 14.5 && estPis.saltosAereosRestantes >= 1,
    `El pisotón debe aplastar a la criatura y rebotar >= 14.5 m/s (vy=${vyRebote.toFixed(2)})`);

  // 2) Derribo con impulso/dash sin daño y golpe lateral cuando no se salta ni se embiste
  const cr2 = col1.criaturas[1];
  const estDashCr = crearEstadoJugador(col1);
  estDashCr.x = cr2.x - 0.35;
  estDashCr.z = cr2.z;
  estDashCr.y = cr2.y;
  estDashCr.tImpulsoDash = 0.18;
  const evDashCr = actualizarJugador(estDashCr, { moverX: 1, moverZ: 0, saltar: false }, 1 / 60, esc1, col1, Escenario);
  assert.ok(evDashCr.some(e => e && e.tipo === 'pisoton_criatura' && e.porImpulso) && estDashCr.tInvulnGolpe === 0,
    'Embestir con impulso debe derribar a la criatura sin sufrir daño');

  // Reactivar para probar choque lateral
  cr2.estado = 'activa';
  cr2.tEstado = 0;
  const estGolpeCr = crearEstadoJugador(col1);
  let recibioGolpeCr = false;
  for (let i = 0; i < 6 && !recibioGolpeCr; i++) {
    estGolpeCr.x = cr2.x + 0.3;
    estGolpeCr.z = cr2.z;
    estGolpeCr.y = cr2.y;
    estGolpeCr.vy = 0;
    estGolpeCr.enSuelo = true;
    const ev = actualizarJugador(estGolpeCr, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc1, col1, Escenario);
    if (ev.includes('golpe_criatura')) recibioGolpeCr = true;
  }
  assert.ok(recibioGolpeCr && estGolpeCr.tInvulnGolpe > 0.5, 'Chocar de lado contra una criatura activa debe empujar al jugador');

  // 3) Géiser: seguro en calma y empuja hacia arriba en erupción activa
  const escVol = obtenerEscenarioFase(MUNDOS[4], MUNDOS[4].fases[0]);
  const colVol = prepararColisionesNivel(escVol, Escenario);
  const gs = colVol.geiseres[0];
  assert.ok(gs, 'Fase 5-1 debe contar con al menos un géiser');
  colVol.tiempoPlataformas = gs.periodo * 0.2 - gs.fase + gs.periodo * 4;
  const estGeiser = crearEstadoJugador(colVol);
  estGeiser.x = gs.x;
  estGeiser.z = gs.z;
  estGeiser.y = gs.yBase + 0.1;
  estGeiser.enSuelo = true;
  const evCalma = actualizarJugador(estGeiser, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escVol, colVol, Escenario);
  assert.ok(!evCalma.includes('golpe_geiser'), 'En fase de calma el géiser no debe golpear');

  colVol.tiempoPlataformas = gs.periodo * 0.85 - gs.fase + gs.periodo * 4;
  estGeiser.x = gs.x;
  estGeiser.z = gs.z;
  estGeiser.y = gs.yBase + 0.2;
  estGeiser.tInvulnGolpe = 0;
  const evActivo = actualizarJugador(estGeiser, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escVol, colVol, Escenario);
  assert.ok(evActivo.includes('golpe_geiser') && estGeiser.vy > 7.5, 'En erupción activa el géiser debe lanzar al jugador');
});

test('7. Bloque C: desafíos finales de mundo, recompensas por estrellas/monedas, Modo ayuda y fantasma guía', () => {
  // 1) Desbloqueo por estrellas/monedas sin bloquear el avance normal entre mundos
  const prog = new GestorProgreso();
  assert.equal(METADATOS_PERSONAJES.length, 6, 'Debe haber 6 personajes (5 iniciales + Astro desbloqueable)');
  assert.equal(CATALOGO_TRAJES.length, 5, 'Debe haber 5 trajes/atuendos');
  assert.equal(prog.personajeDesbloqueado('automa_solar'), false, 'Astro empieza bloqueado');
  assert.equal(prog.trajeDesbloqueado('esmeralda'), false, 'Traje esmeralda empieza bloqueado');
  assert.equal(prog.estaDesbloqueada('1-5'), false, 'Desafío 1-5 empieza bloqueado hasta lograr 8 ★ en Mundo 1');

  // Completar 1-4 con 1 estrella desbloquea 2-1 aunque no se tenga 1-5 abierto
  const f14 = obtenerFase('1-4').fase;
  const res14 = prog.registrarVictoria(f14, 999, 0, 20);
  assert.ok(res14.desbloqueoNueva && res14.desbloqueoNueva.fase.id === '2-1', 'Superar 1-4 debe desbloquear siempre 2-1');
  assert.equal(prog.estaDesbloqueada('2-1'), true);
  assert.equal(prog.estaDesbloqueada('1-5'), false);

  // Sumar 3★ en 1-1, 3★ en 1-2 y 2★ en 1-3 -> 9 ★ en Mundo 1 -> desbloquea traje esmeralda (6 ★) y desafío 1-5 (8 ★)
  prog.registrarVictoria(obtenerFase('1-1').fase, 40, 20, 20);
  const res12 = prog.registrarVictoria(obtenerFase('1-2').fase, 40, 20, 20);
  assert.equal(prog.trajeDesbloqueado('esmeralda'), true, 'Con 7 ★ debe desbloquear el traje Guardabosques');
  assert.ok(res12.nuevosDesbloqueos.some(s => s.includes('Guardabosques')), 'Debe notificar el nuevo traje desbloqueado');

  const res13 = prog.registrarVictoria(obtenerFase('1-3').fase, 200, 20, 20); // 2 estrellas (meta + monedas) -> total 9 ★ en Mundo 1
  assert.equal(prog.estaDesbloqueada('1-5'), true, 'Con >= 8 ★ en Mundo 1 debe desbloquear el desafío 1-5');
  assert.ok(res13.nuevosDesbloqueos.some(s => s.includes('1-5')), 'Debe anunciar el desbloqueo del desafío 1-5');
  assert.equal(prog.siguienteFaseJugable('1-4').fase.id, '1-5', 'Al estar 1-5 abierto y pendiente, Siguiente desde 1-4 sugiere 1-5');

  // Acumular monedas en partidas aleatorias desbloquea a Astro (200 🪙) sin necesitar 12 ★
  const desbloqMonedas = prog.sumarTesorosPartida(160, 1);
  assert.equal(prog.personajeDesbloqueado('automa_solar'), true, '200+ monedas acumuladas deben desbloquear a Astro · Autómata');
  assert.ok(desbloqMonedas.some(s => s.includes('Astro')), 'sumarTesorosPartida debe notificar desbloqueo de Astro');

  // 2) Modo ayuda: coyote time ampliado (0.28 s), planeo suave (vy >= -4.6 m/s) y escudo inicial
  const esc1 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[0]);
  const col1 = prepararColisionesNivel(esc1, Escenario);
  const pl = col1.plataformas[0];

  const estAyuda = crearEstadoJugador(col1, { modoAyuda: true });
  assert.equal(estAyuda.poderes.escudo, true, 'Modo ayuda debe iniciar con escudo protector');
  estAyuda.x = pl.x + (pl.semiancho + 1.6) * pl.cos;
  estAyuda.z = pl.z - (pl.semiancho + 1.6) * pl.sin;
  estAyuda.y = pl.yTop;
  estAyuda.enSuelo = true;
  estAyuda.enPlataforma = pl;
  estAyuda.tCoyote = 0.28;
  // Esperar 12 frames (0.20 s > 0.14 s normal) cayendo del borde antes de pulsar salto
  for (let i = 0; i < 12; i++) {
    actualizarJugador(estAyuda, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc1, col1, Escenario);
  }
  const evSaltoTardio = actualizarJugador(estAyuda, { moverX: 0, moverZ: 0, saltar: true }, 1 / 60, esc1, col1, Escenario);
  assert.ok(evSaltoTardio.includes('salto') && estAyuda.vy > 8, 'Modo ayuda debe permitir saltar tras 0.20 s fuera del borde');

  // Planeo suave manteniendo salto al caer
  const estPlaneo = crearEstadoJugador(col1, { modoAyuda: true });
  estPlaneo.y += 18;
  estPlaneo.enSuelo = false;
  estPlaneo.tCoyote = 0;
  estPlaneo.saltoPrevio = true; // mantener pulsado sin disparar doble salto
  let vioPlaneo = false;
  for (let i = 0; i < 60; i++) {
    actualizarJugador(estPlaneo, { moverX: 0, moverZ: 0, saltar: true }, 1 / 60, esc1, col1, Escenario);
    if (estPlaneo.enPlaneo) vioPlaneo = true;
  }
  assert.ok(vioPlaneo && estPlaneo.vy >= -4.6, `El planeo en Modo ayuda debe limitar la caída a ~-4.5 m/s (vy=${estPlaneo.vy.toFixed(2)})`);

  // 3) Oferta contextual tras 2 caídas en el mismo tramo + simulación limpia del fantasma guía
  const ag = col1.aguas[col1.aguas.length - 1];
  let wxAgua = ag.x, wzAgua = ag.z;
  for (let off = -4; off <= 4; off += 0.5) {
    const px = ag.x + off * ag.cos, pz = ag.z - off * ag.sin;
    if (Escenario.alturaEn(esc1, px, pz) < ag.yNivel - 0.5) { wxAgua = px; wzAgua = pz; break; }
  }
  const estCaidas = crearEstadoJugador(col1);
  let ofrecioFantasma = false;
  for (let k = 0; k < 2; k++) {
    estCaidas.x = wxAgua;
    estCaidas.z = wzAgua;
    estCaidas.y = ag.yNivel - 0.1;
    estCaidas.enSuelo = false;
    estCaidas.enPlataforma = null;
    const evC = actualizarJugador(estCaidas, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc1, col1, Escenario);
    if (evC.some(e => e && e.tipo === 'ofrecer_fantasma')) ofrecioFantasma = true;
  }
  assert.ok(ofrecioFantasma && estCaidas.caidasEnTramo === 2, 'Tras 2 caídas en el mismo sitio debe ofrecer el fantasma guía');

  // Comprobar calcularRutaFantasma en distintos tipos de obstáculo (escalones inicial, aldea, agua/lago y muro)
  const rutaInicio = calcularRutaFantasma(esc1, crearEstadoJugador(col1), col1, Escenario);
  assert.ok(rutaInicio.ok && rutaInicio.frames.length >= 20, 'El fantasma guía desde el inicio debe resolver el primer tramo');

  const trAldea = esc1.juego.tramos.find(t => t.tipo === 'aldea');
  const rutaAldea = calcularRutaFantasma(esc1, crearEstadoJugador(col1), col1, Escenario, { tramoForzado: trAldea });
  assert.ok(rutaAldea.ok && rutaAldea.tramoTipo === 'aldea' && rutaAldea.frames.length >= 40 && rutaAldea.frames.some(f => f.salto),
    'El fantasma guía debe cruzar limpiamente el pueblo de 1-1 grabando saltos');

  const rutaLago = calcularRutaFantasma(esc1, estCaidas, col1, Escenario);
  assert.ok(rutaLago.ok && rutaLago.frames.length >= 15, 'El fantasma guía debe resolver el tramo donde cayó el jugador');

  const esc15 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[4]);
  const col15 = prepararColisionesNivel(esc15, Escenario);
  const trMuro = esc15.juego.tramos.find(t => t.tipo === 'muro');
  const rutaMuro = calcularRutaFantasma(esc15, crearEstadoJugador(col15), col15, Escenario, { tramoForzado: trMuro });
  assert.ok(rutaMuro.ok && rutaMuro.tramoTipo === 'muro' && rutaMuro.frames.some(f => f.salto),
    'El fantasma guía debe escalar limpiamente un tramo de muro vertical');
});

test('8. Enemigos variados con skills (embestidor, pinchudo, artillero, saltador), cuevas de roca, pinchos y K.O. con reinicio', () => {
  const especies = new Set();
  const habilidades = new Set();
  const tiposPeligro = new Set();
  let totalCuevas = 0;
  let totalZanjas = 0;
  let totalRocas = 0;

  for (const { mundo, fase } of todasLasFases()) {
    const esc = obtenerEscenarioFase(mundo, fase);
    for (const c of esc.juego.criaturas || []) {
      especies.add(c.especie);
      if (c.habilidad) habilidades.add(c.habilidad);
    }
    for (const p of esc.juego.peligros || []) tiposPeligro.add(p.tipo);
    for (const el of esc.elementos) {
      if (el.tipo === 'cueva_roca') totalCuevas++;
      if (el.tipo === 'zanja_roca') totalZanjas++;
      if (el.tipo === 'roca_rodante') totalRocas++;
    }
  }

  for (const esp of ['setita', 'jabali', 'erizo', 'escarabajo', 'yeti', 'magma']) {
    assert.ok(especies.has(esp), `Falta la especie '${esp}' en el reparto de los 5 mundos`);
  }
  for (const hab of ['embestidor', 'pinchudo', 'artillero', 'saltador']) {
    assert.ok(habilidades.has(hab), `Falta la habilidad enemiga '${hab}'`);
  }
  assert.ok(tiposPeligro.has('trampa_pinchos'), 'Deben generarse trampas de pinchos retráctiles');
  assert.ok(totalRocas > 0 && totalCuevas >= totalRocas && totalZanjas >= totalRocas,
    `Cada roca rodante (${totalRocas}) debe tener su boca de cueva (${totalCuevas}) y sumidero (${totalZanjas})`);

  const buscarHab = (hab) => {
    for (const { mundo, fase } of todasLasFases()) {
      const e = obtenerEscenarioFase(mundo, fase);
      const c = prepararColisionesNivel(e, Escenario);
      const cr = c.criaturas.find(x => x.habilidad === hab);
      if (cr) return { esc: e, col: c, cr };
    }
    return { esc: null, col: null, cr: null };
  };

  // 1) Embestidor: detecta al jugador -> aviso -> embiste rápido -> queda aturdido con mareo
  const { esc: escDes, col: colDes, cr: crEmb } = buscarHab('embestidor');
  assert.ok(crEmb, 'Debe existir criatura embestidora');
  crEmb.tEnfriaHab = 0;
  const estEmb = crearEstadoJugador(colDes);
  estEmb.x = crEmb.baseX + 4.2;
  estEmb.z = crEmb.baseZ;
  estEmb.y = crEmb.baseY;
  estEmb.tInvulnGolpe = 99; // observar el ciclo completo de la criatura sin recibir K.O.
  let vioAviso = false, vioCarga = false, vioAturdida = false;
  for (let i = 0; i < 110; i++) {
    actualizarJugador(estEmb, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escDes, colDes, Escenario);
    if (crEmb.estadoHabilidad === 'aviso') vioAviso = true;
    if (crEmb.estadoHabilidad === 'embistiendo') vioCarga = true;
    if (crEmb.estadoHabilidad === 'aturdida') vioAturdida = true;
  }
  assert.ok(vioAviso && vioCarga && vioAturdida,
    `El embestidor debe pasar por aviso -> embestida -> mareo (${vioAviso}, ${vioCarga}, ${vioAturdida})`);

  // 2) Pinchudo con púas activas: saltar encima pincha al jugador y tras ~0,68 s lo reinicia al punto de control
  const { esc: escOto, col: colOto, cr: crPin } = buscarHab('pinchudo');
  assert.ok(crPin, 'Debe existir criatura pinchuda');
  colOto.tiempoPlataformas = 3.8 * 0.80 - crPin.fase + 3.8 * 3; // fase de púas desplegadas
  actualizarJugador(crearEstadoJugador(colOto), { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escOto, colOto, Escenario);
  assert.equal(crPin.puasActivas, true, 'El erizo debe tener las púas desplegadas en fase activa');

  const estPin = crearEstadoJugador(colOto);
  estPin.x = crPin.x;
  estPin.z = crPin.z;
  estPin.y = crPin.y + crPin.alto + 0.1;
  estPin.vy = -4.5;
  estPin.enSuelo = false;
  estPin.tCoyote = 0;
  let pinchoArriba = false;
  for (let i = 0; i < 8 && !pinchoArriba; i++) {
    estPin.x = crPin.x;
    estPin.z = crPin.z;
    const ev = actualizarJugador(estPin, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escOto, colOto, Escenario);
    if (ev.includes('golpe_puas_criatura')) pinchoArriba = true;
  }
  assert.ok(pinchoArriba && estPin.derrota && estPin.derrota.tipo === 'pinchazo' && crPin.estado === 'activa',
    'Saltar sobre un enemigo con púas desplegadas debe pinchar al jugador en vez de aplastarlo');

  let reaparecioTrasKO = false;
  for (let i = 0; i < 50 && !reaparecioTrasKO; i++) {
    const ev = actualizarJugador(estPin, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escOto, colOto, Escenario);
    if (ev.includes('reaparicion_derrota')) reaparecioTrasKO = true;
  }
  assert.ok(reaparecioTrasKO && estPin.reapariciones === 1 && estPin.derrota === null,
    'Tras la secuencia cómica de K.O. (~0.68 s) debe reiniciar al jugador en el punto de control');

  // 3) Artillero (proyectil rebotador) y Saltador (onda expansiva) + Trampa de pinchos
  const { esc: escVol, col: colVol, cr: crArt } = buscarHab('artillero');
  assert.ok(crArt, 'Fase volcánica debe contar con enemigo artillero');
  crArt.tEnfriaHab = 0;
  const estArt = crearEstadoJugador(colVol);
  estArt.x = crArt.baseX + 5.5;
  estArt.z = crArt.baseZ;
  estArt.y = crArt.baseY;
  estArt.tInvulnGolpe = 99;
  for (let i = 0; i < 35; i++) {
    actualizarJugador(estArt, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escVol, colVol, Escenario);
  }
  assert.ok(colVol.proyectilesEnemigos.length >= 1, 'El artillero debe disparar un proyectil rebotador');

  const { esc: escNieve, col: colNieve, cr: crSalt } = buscarHab('saltador');
  assert.ok(crSalt, 'Fase nevada debe contar con yeti saltador sísmico');
  crSalt.tEnfriaHab = 0;
  const estSalt = crearEstadoJugador(colNieve);
  estSalt.x = crSalt.baseX + 5.0;
  estSalt.z = crSalt.baseZ;
  estSalt.y = crSalt.baseY;
  estSalt.tInvulnGolpe = 99;
  let vioOnda = false;
  for (let i = 0; i < 75; i++) {
    actualizarJugador(estSalt, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escNieve, colNieve, Escenario);
    if (colNieve.ondasEnemigas.length >= 1) vioOnda = true;
  }
  assert.ok(vioOnda, 'El saltador sísmico debe generar un anillo de onda expansiva al aterrizar');
});

test('Cuevas transitables, cascadas, cornisas con balancines y dificultad reforzada', () => {
  // 1) Cueva transitable: túneles 3D, detección estado.enCueva y travesía física completa (5-1)
  const escCueva = obtenerEscenarioFase(MUNDOS[4], MUNDOS[4].fases[0]);
  const colCueva = prepararColisionesNivel(escCueva, Escenario);
  const trCueva = escCueva.juego.tramos.find(t => t.tipo === 'cueva');
  assert.ok(trCueva, 'Fase 5-1 debe contener un tramo cueva');
  assert.ok(escCueva.elementos.filter(e => e.tipo === 'tunel_cueva').length >= 3, 'La cueva debe generar segmentos de bóveda 3D');

  const estC = crearEstadoJugador(colCueva);
  actualizarJugador(estC, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escCueva, colCueva, Escenario);
  assert.equal(estC.enCueva, false, 'En la salida inicial no debe marcar enCueva');

  const pMidC = aMundo(escCueva.juego.eje, (trCueva.s0 + trCueva.s1) * 0.5, 0);
  estC.x = pMidC.x; estC.z = pMidC.z;
  estC.y = Escenario.alturaEn(escCueva, pMidC.x, pMidC.z);
  estC.enSuelo = true;
  actualizarJugador(estC, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escCueva, colCueva, Escenario);
  assert.equal(estC.enCueva, true, 'Dentro del tramo cueva debe activar estado.enCueva para adaptar la cámara');

  const trCasc5 = escCueva.juego.tramos.find(t => t.tipo === 'cascada');
  assert.ok(trCasc5, 'Fase 5-1 debe incluir también un tramo cascada');
  assert.ok(escCueva.elementos.some(e => e.tipo === 'cortina_cascada'), 'La cascada debe generar el elemento 3D cortina_cascada');

  // 2) Física real de balancín sobre cornisa estrecha (2-1): inclinación descentrada y recuperación
  const escCorn = obtenerEscenarioFase(MUNDOS[1], MUNDOS[1].fases[0]); // 2-1: cascada + cornisa
  const colCorn = prepararColisionesNivel(escCorn, Escenario);
  const plBal = colCorn.plataformas.find(q => q.balancin);
  assert.ok(plBal, 'Fase 2-1 debe incluir plataforma balancín');
  const estBal = crearEstadoJugador(colCorn);
  const offEje = plBal.balancin.eje === 'z' ? { lx: 0, lz: plBal.semifondo * 0.85 } : { lx: plBal.semiancho * 0.85, lz: 0 };
  estBal.x = plBal.x + offEje.lx * plBal.cos + offEje.lz * plBal.sin;
  estBal.z = plBal.z - offEje.lx * plBal.sin + offEje.lz * plBal.cos;
  estBal.y = plBal.yTop;
  estBal.enSuelo = true;
  estBal.enPlataforma = plBal;
  estBal.ultimoSueloY = plBal.yTop;
  for (let i = 0; i < 45; i++) {
    actualizarJugador(estBal, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escCorn, colCorn, Escenario);
    estBal.enPlataforma = plBal;
    estBal.enSuelo = true;
    estBal.x = plBal.x + offEje.lx * plBal.cos + offEje.lz * plBal.sin;
    estBal.z = plBal.z - offEje.lx * plBal.sin + offEje.lz * plBal.cos;
  }
  const angInclinado = Math.abs(plBal.balancin.angActual);
  assert.ok(angInclinado > 0.10, `El balancín debe inclinarse al pisar un extremo (ang=${angInclinado.toFixed(3)})`);

  estBal.x = plBal.x + 18;
  estBal.z = plBal.z;
  estBal.enSuelo = false;
  estBal.enPlataforma = null;
  estBal.y = plBal.yTop + 4.0;
  for (let i = 0; i < 60; i++) {
    actualizarJugador(estBal, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escCorn, colCorn, Escenario);
  }
  assert.ok(Math.abs(plBal.balancin.angActual) < angInclinado * 0.35, 'Al bajar del balancín debe recuperar su equilibrio horizontal');

  // 3) Travesía completa de cornisa (2-1) y alta densidad de peligros en fases finales (5-4 / 5-5)
  const trCorn21 = escCorn.juego.tramos.find(t => t.tipo === 'cornisa');
  assert.ok(trCorn21, 'Fase 2-1 debe incluir tramo cornisa');
  const estRec = crearEstadoJugador(colCorn);
  const pIniCorn = aMundo(escCorn.juego.eje, trCorn21.s0 - 2.0, 0);
  estRec.x = pIniCorn.x; estRec.z = pIniCorn.z; estRec.y = Escenario.alturaEn(escCorn, pIniCorn.x, pIniCorn.z); estRec.ultimoSueloY = estRec.y;
  for (const pl of trCorn21.pl) {
    const obj = aMundo(escCorn.juego.eje, trCorn21.s0 + pl.s, pl.lat);
    const tol = Math.min(pl.ancho || pl.tam, pl.largoS || pl.tam) * 0.44;
    const r = simularTramoHacia(estRec, escCorn, colCorn, { x: obj.x, z: obj.z, yMin: trCorn21.h0 + pl.y - 0.35 }, {
      saltarEnBorde: true, tolerancia: tol, exigirSuelo: true, maxPasos: 240
    });
    assert.ok(r.ok, `Travesía de cornisa 2-1 falló: ${r.motivo}`);
  }

  const escFin = obtenerEscenarioFase(MUNDOS[4], MUNDOS[4].fases[3]); // 5-4
  const totalAmenazas54 = (escFin.juego.peligros?.length || 0) + (escFin.juego.criaturas?.length || 0);
  assert.ok(totalAmenazas54 >= 7, `Fase 5-4 debe tener alta densidad de pruebas y enemigos (obtenidos ${totalAmenazas54})`);

  // 4) Generador aleatorio arquetipo 'expedicion' incluye cuevas/cascadas/cornisas y es jugable
  const faseExp = generarFaseAleatoria({ tipoId: 'expedicion', dificultadId: 'dificil', longitudId: 'larga', mundoId: 'otono', semilla: 7711 });
  const escExp = obtenerEscenarioFase(faseExp.mundo, faseExp.fase);
  assert.equal(escExp.juego.jugable, true, 'La fase aleatoria Expedición debe ser 100 % jugable');
});

test('10. Murallas almenadas, castillos con foso y rastrillo levadizo', () => {
  // 1) Paso por muralla en 1-4: torreones, adarves, puente levadizo, rastrillo y travesía real
  const escMur = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[3]); // 1-4
  const colMur = prepararColisionesNivel(escMur, Escenario);
  const trMur = escMur.juego.tramos.find(t => t.tipo === 'muralla');
  assert.ok(trMur, 'Fase 1-4 debe incluir tramo muralla');
  assert.ok(escMur.elementos.some(e => e.tipo === 'torre_castillo'), 'Muralla debe incluir torreones 3D');
  assert.ok(colMur.plataformas.some(p => p.estilo === 'muralla_adarve'), 'Muralla debe incluir adarves almenados');
  assert.ok(colMur.plataformas.some(p => p.estilo === 'puente_levadizo'), 'Muralla debe incluir puente levadizo');
  assert.ok(colMur.rastrillos.length >= 1, 'Muralla debe incluir rastrillo móvil');

  const estM = crearEstadoJugador(colMur);
  const pIniM = aMundo(escMur.juego.eje, trMur.s0 - 2.0, 0);
  estM.x = pIniM.x; estM.z = pIniM.z; estM.y = Escenario.alturaEn(escMur, pIniM.x, pIniM.z); estM.ultimoSueloY = estM.y;
  for (const pl of trMur.pl) {
    const obj = aMundo(escMur.juego.eje, trMur.s0 + pl.s, pl.lat);
    const r = simularTramoHacia(estM, escMur, colMur, { x: obj.x, z: obj.z, yMin: trMur.h0 + pl.y - 0.35 }, {
      saltarEnBorde: true, tolerancia: Math.min(pl.ancho, pl.largoS) * 0.44, exigirSuelo: true, maxPasos: 240
    });
    assert.ok(r.ok, `Travesía de muralla 1-4 falló: ${r.motivo}`);
  }
  const pFinM = aMundo(escMur.juego.eje, trMur.s1 + 2.2, 0);
  const rFinM = simularTramoHacia(estM, escMur, colMur, { x: pFinM.x, z: pFinM.z, yMin: trMur.h1 - 0.5 }, {
    saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 240
  });
  assert.ok(rFinM.ok, `Salida de muralla 1-4 falló: ${rFinM.motivo}`);

  // 2) Castillo completo en 2-2: foso con puentes levadizos, rastrillo del portón, ciclo y colisión K.O., travesía y fantasma
  const escCast = obtenerEscenarioFase(MUNDOS[1], MUNDOS[1].fases[1]); // 2-2
  const colCast = prepararColisionesNivel(escCast, Escenario);
  const trCast = escCast.juego.tramos.find(t => t.tipo === 'castillo');
  assert.ok(trCast, 'Fase 2-2 debe incluir tramo castillo');
  assert.ok(escCast.elementos.filter(e => e.tipo === 'torre_castillo').length >= 6, 'El castillo debe tener al menos 6 torreones');
  assert.ok(colCast.rastrillos.length >= 1, 'El castillo debe tener rastrillo levadizo en el portón');

  // Verificar ciclo de rastrillo (abierto -> aviso -> cerrado) y colisión sobre jugador
  const rast = colCast.rastrillos[0];
  colCast.tiempoPlataformas = rast.periodo * 0.25 - rast.fase + rast.periodo * 3;
  actualizarJugador(crearEstadoJugador(colCast), { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escCast, colCast, Escenario);
  assert.equal(rast.estadoRastrillo, 'abierto');

  colCast.tiempoPlataformas = rast.periodo * 0.78 - rast.fase + rast.periodo * 3;
  const estRast = crearEstadoJugador(colCast);
  estRast.x = rast.x; estRast.z = rast.z; estRast.y = rast.yBase + 0.05; estRast.enSuelo = true;
  let golpeoRastrillo = false;
  for (let i = 0; i < 6 && !golpeoRastrillo; i++) {
    estRast.x = rast.x; estRast.z = rast.z;
    const ev = actualizarJugador(estRast, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escCast, colCast, Escenario);
    if (ev.includes('golpe_rastrillo')) golpeoRastrillo = true;
  }
  assert.ok(golpeoRastrillo && rast.estadoRastrillo === 'cerrado' && estRast.derrota?.tipo === 'pinchazo',
    'Al cerrarse el rastrillo sobre el jugador debe disparar golpe_rastrillo y derrota');

  // Travesía real por el castillo + fantasma guía en muralla y castillo
  const colCastTrav = prepararColisionesNivel(escCast, Escenario);
  const estC = crearEstadoJugador(colCastTrav);
  const pIniC = aMundo(escCast.juego.eje, trCast.s0 - 1.5, 0);
  estC.x = pIniC.x; estC.z = pIniC.z; estC.y = Escenario.alturaEn(escCast, pIniC.x, pIniC.z); estC.ultimoSueloY = estC.y;
  for (const pl of trCast.pl) {
    const obj = aMundo(escCast.juego.eje, trCast.s0 + pl.s, pl.lat);
    const r = simularTramoHacia(estC, escCast, colCastTrav, { x: obj.x, z: obj.z, yMin: trCast.h0 + pl.y - 0.35 }, {
      saltarEnBorde: true, tolerancia: Math.min(pl.ancho, pl.largoS) * 0.44, exigirSuelo: true, maxPasos: 220
    });
    assert.ok(r.ok, `Puente de castillo 2-2 falló: ${r.motivo}`);
  }
  const pPatio = aMundo(escCast.juego.eje, trCast.s0 + 26.5, -4.2);
  assert.equal(simularTramoHacia(estC, escCast, colCastTrav, { x: pPatio.x, z: pPatio.z, yMin: trCast.h0 - 0.4 }, {
    saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 260
  }).ok, true);
  const pEsc1 = aMundo(escCast.juego.eje, trCast.s0 + 39.0, 0);
  assert.equal(simularTramoHacia(estC, escCast, colCastTrav, { x: pEsc1.x, z: pEsc1.z, yMin: trCast.h0 + 0.9 }, {
    saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 240
  }).ok, true);
  const pFinC = aMundo(escCast.juego.eje, trCast.s1 + 2.0, 0);
  assert.equal(simularTramoHacia(estC, escCast, colCastTrav, { x: pFinC.x, z: pFinC.z, yMin: trCast.h1 - 0.5 }, {
    saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 220
  }).ok, true);

  const estFantM = crearEstadoJugador(colMur);
  estFantM.x = pIniM.x; estFantM.z = pIniM.z; estFantM.y = Escenario.alturaEn(escMur, pIniM.x, pIniM.z);
  const rutaFantM = calcularRutaFantasma(escMur, estFantM, colMur, Escenario);
  assert.ok(rutaFantM.ok && rutaFantM.tramoTipo === 'muralla', 'Fantasma guía debe resolver tramo muralla');

  const estFantC = crearEstadoJugador(colCast);
  estFantC.x = pIniC.x; estFantC.z = pIniC.z; estFantC.y = Escenario.alturaEn(escCast, pIniC.x, pIniC.z);
  const rutaFantC = calcularRutaFantasma(escCast, estFantC, colCast, Escenario);
  assert.ok(rutaFantC.ok && rutaFantC.tramoTipo === 'castillo', 'Fantasma guía debe resolver tramo castillo');

  // 3) Cerezos y almendros en flor con corteza PBR y proporciones diferenciadas en campañas templadas y de otoño
  assert.ok(Escenario.ARBOLES_GLB?.cerezo_flor?.cortezaPh === 'corteza_cerezo' && Escenario.ARBOLES_GLB?.cerezo_flor?.copaPh === 'cerezo_copa');
  assert.ok(Escenario.ARBOLES_GLB?.almendro_flor?.cortezaPh === 'corteza_cerezo' && Escenario.ARBOLES_GLB?.almendro_flor?.copaPh === 'almendro_copa');
  assert.ok(Escenario.ARBOLES_GLB.almendro_flor.escalaXZ > Escenario.ARBOLES_GLB.cerezo_flor.escalaXZ
    && Escenario.ARBOLES_GLB.almendro_flor.escalaY < Escenario.ARBOLES_GLB.cerezo_flor.escalaY,
    'El almendro debe tener copa más ancha y baja que el cerezo');
  const esc11 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[0]);
  const esp11 = new Set(esc11.elementos.filter(e => e.tipo === 'arbol').map(e => e.props.especie));
  assert.ok(esp11.has('cerezo_flor') && esp11.has('almendro_flor'), 'Fase 1-1 debe incluir cerezo_flor y almendro_flor');
  const esp22 = new Set(escCast.elementos.filter(e => e.tipo === 'arbol').map(e => e.props.especie));
  assert.ok(esp22.has('cerezo_flor'), 'Fase 2-2 (otoño) debe incluir algún cerezo_flor de contraste');
});

test('11. Bloque 1: salto en pared, agarre a cornisas, picado, mecanismos y jefes de bioma X-5', () => {
  // 1) Mecanismo en castillo 2-2: palanca abre el rastrillo incluso en fase cerrada y placa desactiva pinchos
  const escCast = obtenerEscenarioFase(MUNDOS[1], MUNDOS[1].fases[1]); // 2-2
  const colCast = prepararColisionesNivel(escCast, Escenario);
  assert.ok(colCast.mecanismos.length >= 2, 'El castillo 2-2 debe incluir al menos palanca y placa interactivas');
  const mecRast = colCast.mecanismos.find(m => m.efecto === 'abrir_rastrillo');
  const ras = colCast.rastrillos[0];
  assert.ok(mecRast && ras, 'Debe existir mecanismo de rastrillo y rastrillo en 2-2');

  colCast.tiempoPlataformas = ras.periodo * 0.78 - ras.fase + ras.periodo * 3;
  const estMec = crearEstadoJugador(colCast);
  estMec.x = mecRast.x; estMec.z = mecRast.z; estMec.y = mecRast.y + 0.04; estMec.enSuelo = true;
  const evMec = actualizarJugador(estMec, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escCast, colCast, Escenario);
  assert.ok(evMec.some(e => e && e.tipo === 'mecanismo_activado' && e.efecto === 'abrir_rastrillo'),
    'Pisar/tocar la palanca debe emitir mecanismo_activado');
  assert.equal(ras.estadoRastrillo, 'abierto', 'La palanca activa debe mantener abierto el rastrillo');

  // 2) Golpe en picado aéreo aplasta criatura incluso con púas activas
  const escPic = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[0]);
  const colPic = prepararColisionesNivel(escPic, Escenario);
  const cri = colPic.criaturas[0];
  assert.ok(cri, 'Debe haber criaturas en 1-1');
  cri.estado = 'activa';
  cri.puasActivas = true;
  const estPic = crearEstadoJugador(colPic);
  estPic.x = cri.x; estPic.z = cri.z; estPic.y = cri.y + 4.8;
  estPic.enSuelo = false; estPic.vy = -1;
  const evIniPic = actualizarJugador(estPic, { moverX: 0, moverZ: 0, saltar: false, picado: true }, 1 / 60, escPic, colPic, Escenario);
  assert.ok(evIniPic.includes('inicio_picado') && estPic.enPicado, 'Pulsar picado en el aire debe iniciar el picado');
  let evImpPic = [];
  for (let i = 0; i < 60 && estPic.enPicado; i++) {
    evImpPic.push(...actualizarJugador(estPic, { moverX: 0, moverZ: 0, saltar: false, picado: false }, 1 / 60, escPic, colPic, Escenario));
  }
  assert.ok(evImpPic.some(e => e && e.tipo === 'impacto_picado'), 'Al aterrizar debe emitir impacto_picado');
  assert.equal(cri.estado, 'aplastada', 'El impacto en picado debe aplastar enemigos aunque tengan púas activas');

  // 3) Agarre a cornisa de plataforma + subida limpia y salto en pared (wall-jump)
  const platAlta = {
    id: 'plat_test_cornisa', x: 0, z: 0, cos: 1, sin: 0,
    semiancho: 2.0, semifondo: 2.0, grosor: 4.0,
    yBase: 20, yTop: 24, yBot: 20, baseYTop: 24, baseYBot: 20,
    rebote: 0, fragil: false, movil: null, balancin: null
  };
  const colManual = {
    plataformas: [platAlta], aguas: [], lagos: [], monedas: [], potenciadores: [], obstaculos: [],
    criaturas: [], rocasRodantes: [], trampasPinchos: [], proyectilesEnemigos: [], ondasEnemigas: [],
    pendulos: [], geiseres: [], rastrillos: [], mecanismos: [], jefe: null,
    arosTiempo: [], estrellasAldea: [], toboganesPuntos: [], cuevas: [], checkpoints: [],
    inicio: { x: 0, y: 20, z: -6, rotY: 0 }, meta: null, tiempoPlataformas: 0, eje: null, tramos: null
  };
  const escPlano = { terreno: { tam: 640, res: 32, bioma: 'templado', alturas: new Float32Array(1024), materiales: new Uint8Array(1024), agua: { activa: false } } };
  const EscPlano = Object.assign({}, Escenario, { alturaEn: () => 0, materialEn: () => 1 });
  const estCorn = crearEstadoJugador(colManual);
  estCorn.x = 0; estCorn.z = -2.26; estCorn.y = 22.95; estCorn.enSuelo = false; estCorn.vy = -1.2; estCorn.tCoyote = 0;
  const evCorn = actualizarJugador(estCorn, { moverX: 0, moverZ: 1, saltar: false }, 1 / 60, escPlano, colManual, EscPlano);
  assert.ok(evCorn.includes('agarre_cornisa') && estCorn.enAgarre, 'Rozar el borde superior de una plataforma debe enganchar cornisa');
  const evSubir = actualizarJugador(estCorn, { moverX: 0, moverZ: 0, saltar: true }, 1 / 60, escPlano, colManual, EscPlano);
  assert.ok(evSubir.includes('subir_cornisa') && estCorn.y >= 24.0 && estCorn.enSuelo, 'Pulsar salto desde la cornisa debe subir encima');

  // Salto en pared más abajo en la misma cara lateral
  const estPared = crearEstadoJugador(colManual);
  estPared.x = 0; estPared.z = -2.26; estPared.y = 21.4; estPared.enSuelo = false; estPared.vy = -2.0; estPared.tCoyote = 0;
  actualizarJugador(estPared, { moverX: 0, moverZ: 1, saltar: false }, 1 / 60, escPlano, colManual, EscPlano);
  assert.ok(estPared.tPared > 0, 'Contacto lateral en aire debe habilitar contacto de pared');
  const evWallJump = actualizarJugador(estPared, { moverX: 0, moverZ: 0, saltar: true }, 1 / 60, escPlano, colManual, EscPlano);
  assert.ok(evWallJump.includes('salto_pared') && estPared.vy > 10 && estPared.vz < -5, 'Saltar desde pared debe impulsar arriba y alejar de la pared');

  // 4) Jefes finales de bioma en las 5 fases X-5: spawn, bloqueo de meta y derrota en 3 golpes
  const especiesJefe = new Set();
  for (const m of MUNDOS) {
    const fDes = m.fases.find(f => f.esDesafio);
    const escD = obtenerEscenarioFase(m, fDes);
    assert.equal(escD.juego.jugable, true, `Desafío ${fDes.id} debe ser jugable`);
    const colD = prepararColisionesNivel(escD, Escenario);
    assert.ok(colD.jefe, `Desafío ${fDes.id} debe incluir jefe de bioma`);
    especiesJefe.add(colD.jefe.especie);
  }
  assert.equal(especiesJefe.size, MUNDOS.length, 'Cada mundo debe tener su propio guardián en X-5');

  const esc15 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[4]);
  const col15 = prepararColisionesNivel(esc15, Escenario);
  const estJefe = crearEstadoJugador(col15);
  // Meta bloqueada mientras el jefe vive
  estJefe.x = col15.meta.x; estJefe.z = col15.meta.z; estJefe.y = col15.meta.y + 0.05;
  const evBloq = actualizarJugador(estJefe, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc15, col15, Escenario);
  assert.ok(evBloq.includes('meta_bloqueada_jefe') && !estJefe.metaAlcanzada, 'La meta debe bloquearse hasta derrotar al guardián');

  // Despertar y derrotar al jefe en 3 golpes (pisotones mientras aturdido)
  col15.jefe.estado = 'aturdido';
  col15.jefe.despierto = true;
  col15.jefe.tEstado = 5.0;
  for (let g = 0; g < 3; g++) {
    col15.jefe.invuln = 0;
    col15.jefe.estado = 'aturdido';
    estJefe.x = col15.jefe.x; estJefe.z = col15.jefe.z;
    estJefe.y = col15.jefe.y + col15.jefe.alto * 0.72;
    estJefe.vy = -4;
    actualizarJugador(estJefe, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc15, col15, Escenario);
  }
  assert.equal(col15.jefe.estado, 'derrotado', 'El jefe debe caer derrotado tras 3 golpes');
  estJefe.x = col15.meta.x; estJefe.z = col15.meta.z; estJefe.y = col15.meta.y + 0.05;
  const evMetaLibre = actualizarJugador(estJefe, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc15, col15, Escenario);
  assert.ok(evMetaLibre.includes('meta') && estJefe.metaAlcanzada, 'Tras derrotar al jefe se debe poder cruzar la meta');
});

test('12. Bloque 3: gemas secretas de ruta alta, fantasma de récord y jugabilidad completa', () => {
  // 1) Todas las fases oficiales siguen siendo jugables y las rutas altas (2-2 castillo, 1-4 aldea+muralla, 1-1 aldea) tienen gema_secreta
  const escCast = obtenerEscenarioFase(MUNDOS[1], MUNDOS[1].fases[1]); // 2-2 castillo
  const escMur = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[3]); // 1-4 aldea + muralla
  const escAld = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[0]); // 1-1 aldea
  assert.ok((escCast.juego.gemasSecretas || []).length >= 1, 'El castillo 2-2 debe tener gema secreta sobre el adarve alto');
  assert.ok((escMur.juego.gemasSecretas || []).length >= 2, 'La fase 1-4 (aldea + muralla) debe tener al menos 2 gemas secretas');
  assert.ok((escAld.juego.gemasSecretas || []).length >= 1, 'La aldea 1-1 debe tener gema secreta sobre el campanario');

  for (const m of MUNDOS) {
    for (const f of m.fases) {
      const escF = obtenerEscenarioFase(m, f);
      assert.equal(escF.juego.jugable, true, `Fase ${f.id} debe mantenerse 100 % jugable tras Bloque 3`);
    }
  }

  // 2) Recoger una gema secreta otorga +5 monedas, turbo >= 6s, +4s en Contrarreloj y emite 'gema_secreta'
  const colCast = prepararColisionesNivel(escCast, Escenario);
  assert.ok(colCast.gemasSecretas.length >= 1, 'colisiones.gemasSecretas debe poblarse en 2-2');
  const gema = colCast.gemasSecretas[0];
  const est = crearEstadoJugador(colCast, { contrarreloj: true, tiempoLimite: 60 });
  est.x = gema.x; est.z = gema.z; est.y = gema.y - 0.9; est.enSuelo = true;
  const ev = actualizarJugador(est, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escCast, colCast, Escenario);
  assert.ok(ev.some(e => e && e.tipo === 'gema_secreta' && e.id === gema.id), 'Debe emitir evento gema_secreta');
  assert.equal(est.gemasSecretas, 1);
  assert.equal(est.monedasRecogidas, 5);
  assert.ok(est.poderes.turbo >= 6);
  assert.ok(est.tiempoRestante > 63.5, 'En Contrarreloj debe sumar +4 s');

  // 3) GestorProgreso: fantasma de récord (guarda mejor tiempo e ignora peores) y gemas secretas únicas
  const prog = new GestorProgreso();
  const muestras1 = [[0, 1.123, 2.456, 3.789, 0.5], [10.5, 12.25, 4.5, 30.2, 1.1]];
  assert.equal(prog.guardarFantasmaRecord('test-fase', 45.2, muestras1), true);
  assert.equal(prog.guardarFantasmaRecord('test-fase', 48.0, muestras1), false, 'No debe sobrescribir un mejor tiempo con otro peor');
  assert.equal(prog.guardarFantasmaRecord('test-fase', 41.35, [[0, 0, 0, 0, 0], [41.35, 10, 5, 40, 0.8]]), true, 'Debe actualizar con un tiempo más rápido');
  const rec = prog.obtenerFantasmaRecord('test-fase');
  assert.equal(rec.tiempo, 41.35);
  assert.equal(rec.muestras.length, 2);

  assert.equal(prog.registrarGemaSecreta('test-fase', 'g1'), true);
  assert.equal(prog.registrarGemaSecreta('test-fase', 'g1'), false, 'No debe duplicar la misma gema');
  assert.equal(prog.registrarGemaSecreta('test-fase', 'g2'), true);
  assert.ok(prog.totalGemasSecretas() >= 2);
});

test('13. Bloque 4: anticolisión de cámara contra torres/muros y cálculo de hitos en barra HUD', () => {
  // 1) En castillo 2-2, solidosCamara incluye los torreones y acorta la cámara si hay una torre detrás del jugador
  const escCast = obtenerEscenarioFase(MUNDOS[1], MUNDOS[1].fases[1]); // 2-2
  const colCast = prepararColisionesNivel(escCast, Escenario);
  assert.ok((colCast.solidosCamara || []).length >= 6, 'El castillo 2-2 debe registrar sus torreones en solidosCamara');
  const torre = colCast.solidosCamara[0];
  const EscPlano = Object.assign({}, Escenario, { alturaEn: () => -50 });
  // Cámara orientada en +X (+1, 0, 0) partiendo 4.2 m a la izquierda de la torre (-X): debe chocar antes de distDeseada=9.5
  const distBloq = calcularDistanciaSeguraCamara(
    torre.x - 4.2,
    torre.yBot + 2.5,
    torre.z,
    1,
    0,
    0,
    9.5,
    escCast,
    colCast,
    EscPlano
  );
  assert.ok(distBloq < 4.5, `La cámara debe acortarse al chocar con la torre (obtenido=${distBloq.toFixed(2)})`);

  // En sentido opuesto (espacio abierto) conserva la distancia deseada
  const distLibre = calcularDistanciaSeguraCamara(
    torre.x - 4.2,
    torre.yBot + 2.5,
    torre.z,
    -1,
    0,
    0,
    9.5,
    { terreno: { tam: 640, res: 32, alturas: new Float32Array(1024) } },
    { plataformas: [], solidosCamara: [torre] },
    EscPlano
  );
  assert.equal(distLibre, 9.5, 'Sin obstáculo detrás debe mantener distDeseada');

  // También detecta muros/plataformas gruesas (grosor >= 1.35) e ignora losas finas (< 1.35)
  const colMuro = {
    plataformas: [
      { id: 'fino', x: 0, z: 2.5, cos: 1, sin: 0, semiancho: 4, semifondo: 0.4, grosor: 0.5, yBot: 10, yTop: 10.5 },
      { id: 'grueso', x: 0, z: 4.5, cos: 1, sin: 0, semiancho: 4, semifondo: 0.8, grosor: 4.0, yBot: 8, yTop: 12 }
    ],
    solidosCamara: []
  };
  const dMuro = calcularDistanciaSeguraCamara(0, 10.2, 0, 0, 0, 1, 8.5, escCast, colMuro, EscPlano);
  assert.ok(dMuro < 4.5 && dMuro >= 2.0, `Debe ignorar la losa fina y detenerse en el muro grueso (d=${dMuro.toFixed(2)})`);

  // 2) Hitos de barra de avance en 2-2 (castillo+gema+checkpoints), 1-4 (aldea+muralla+gema) y 1-5 (jefe)
  const h22 = calcularHitosBarraAvance(colCast);
  assert.ok(h22.some(h => h.tipo === 'checkpoint'), '2-2 debe emitir hitos de checkpoint');
  assert.ok(h22.some(h => h.tipo === 'tramo' && h.subtipo === 'castillo'), '2-2 debe emitir hito de castillo');
  assert.ok(h22.some(h => h.tipo === 'gema'), '2-2 debe emitir hito de gema secreta');
  assert.ok(h22.every(h => h.pct > 0 && h.pct < 1), 'Todos los porcentajes de hitos deben estar en (0, 1)');

  const esc14 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[3]);
  const col14 = prepararColisionesNivel(esc14, Escenario);
  const h14 = calcularHitosBarraAvance(col14);
  assert.ok(h14.some(h => h.subtipo === 'aldea') && h14.some(h => h.subtipo === 'muralla'), '1-4 debe marcar aldea y muralla');

  const esc15 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[4]);
  const col15 = prepararColisionesNivel(esc15, Escenario);
  const h15 = calcularHitosBarraAvance(col15);
  assert.ok(h15.some(h => h.tipo === 'jefe'), '1-5 debe incluir el marcador del jefe final');
});

test('14. Bloque 5: catálogo de estelas desbloqueables por gemas y sistema de logros', () => {
  assert.equal(CATALOGO_ESTELAS.length, 5);
  assert.equal(CATALOGO_LOGROS.length, 8);
  const prog = new GestorProgreso();
  assert.equal(prog.estelaDesbloqueada('ninguna'), true);
  assert.equal(prog.estelaDesbloqueada('esmeralda'), false, 'Esmeralda requiere 1 gema secreta');

  prog.registrarGemaSecreta('1-1', 'g1');
  assert.equal(prog.estelaDesbloqueada('esmeralda'), true);

  // Victoria sin caídas y fantasma de récord activan logros
  prog.registrarVictoria(MUNDOS[0].fases[0], 45.0, 20, 20, 1, 0);
  prog.registrarVictoriaContrarreloj(MUNDOS[0].fases[0], 45.0, 20.0); // oro (>= 25% de tiempoContra)
  prog.guardarFantasmaRecord('1-1', 45.0, [[0, 0, 0, 0, 0], [45, 50, 10, 50, 0.5]]);
  prog.registrarCofreAbierto();

  const logros = prog.evaluarLogros();
  const mapa = Object.fromEntries(logros.map(l => [l.id, l.conseguido]));
  assert.equal(mapa.primera_cumbre, true);
  assert.equal(mapa.sin_caidas, true);
  assert.equal(mapa.cazador_gemas, true);
  assert.equal(mapa.fantasma_propio, true);
  assert.equal(mapa.corredor_oro, true);
});

test('15. Bloque 6: tobogán de agua con salto al lago, hielo, térmicas, tirolinas y llaves/cofres', () => {
  // 1) Tobogán de agua en 1-3: canal 3D, trampolín de agua, lago, gema aérea, travesía física y fantasma
  const esc13 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[2]); // 1-3
  assert.ok(esc13.elementos.some(e => e.tipo === 'canal_tobogan_agua'), '1-3 debe incluir canal_tobogan_agua');
  assert.ok(esc13.elementos.some(e => e.props?.estilo === 'trampolin_agua'), '1-3 debe incluir trampolin_agua');
  const trAgua = esc13.juego.tramos.find(t => t.tipo === 'tobogan_agua');
  assert.ok(trAgua && trAgua.pl?.length === 3, 'El tramo tobogan_agua debe tener trampolín + 2 balsas');

  const col13 = prepararColisionesNivel(esc13, Escenario);
  assert.ok(col13.toboganesPuntos.some(p => p.esAgua), 'Los puntos del tobogán de agua deben llevar esAgua: true');
  const estBot = crearEstadoJugador(col13);
  const pIni = aMundo(esc13.juego.eje, trAgua.s0 - 1.5, 0);
  estBot.x = pIni.x; estBot.z = pIni.z; estBot.y = Escenario.alturaEn(esc13, pIni.x, pIni.z); estBot.ultimoSueloY = estBot.y;
  for (let k = 0; k < trAgua.pl.length; k++) {
    const pl = trAgua.pl[k];
    const obj = aMundo(esc13.juego.eje, trAgua.s0 + pl.s, pl.lat);
    const r = simularTramoHacia(estBot, esc13, col13, { x: obj.x, z: obj.z, yMin: trAgua.h0 + pl.y - 0.45 }, {
      saltarEnBorde: k > 0, tolerancia: Math.min(pl.ancho || pl.tam, pl.largoS || pl.tam) * 0.48,
      yMax: k === 0 ? (trAgua.h0 + pl.y + 1.6) : Infinity, exigirSuelo: true, aceptarImpulso: k === 0, maxPasos: 280
    });
    assert.ok(r.ok, `Travesía tobogan_agua falló en plataforma #${k}: ${r.motivo}`);
  }
  const pFinA = aMundo(esc13.juego.eje, trAgua.s1 + 2.2, 0);
  const rFinA = simularTramoHacia(estBot, esc13, col13, { x: pFinA.x, z: pFinA.z, yMin: trAgua.h1 - 0.5 }, {
    saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 240
  });
  assert.ok(rFinA.ok, `Travesía tobogan_agua falló en orilla final: ${rFinA.motivo}`);

  const estFantA = crearEstadoJugador(col13);
  estFantA.x = pIni.x; estFantA.z = pIni.z; estFantA.y = Escenario.alturaEn(esc13, pIni.x, pIni.z);
  const rutaFantA = calcularRutaFantasma(esc13, estFantA, col13, Escenario);
  assert.ok(rutaFantA.ok && rutaFantA.tramoTipo === 'tobogan_agua', 'Fantasma guía debe resolver tobogan_agua');

  // 2) Hielo deslizante en bioma nevado (4-1 / 4-2)
  const esc42 = obtenerEscenarioFase(MUNDOS[3], MUNDOS[3].fases[1]); // 4-2 (pasarela/muralla/moviles en nevado)
  assert.ok(esc42.elementos.some(e => e.props?.estilo === 'hielo') || obtenerEscenarioFase(MUNDOS[3], MUNDOS[3].fases[0]).elementos.some(e => e.props?.estilo === 'hielo'),
    'El mundo nevado debe incluir plataformas de hielo');
  const EscPlano = Object.assign({}, Escenario, { alturaEn: () => 0, materialEn: () => 1 });
  const escPlano = { terreno: { tam: 640, res: 32, bioma: 'nevado', alturas: new Float32Array(1024), materiales: new Uint8Array(1024), agua: { activa: false } } };
  const colHielo = {
    plataformas: [{ id: 'p_hielo', x: 0, z: 0, cos: 1, sin: 0, semiancho: 12, semifondo: 12, grosor: 1, yBase: 0, yBot: 0, yTop: 1, baseYTop: 1, baseYBot: 0, estilo: 'hielo', rebote: 0, fragil: false, movil: null, balancin: null }],
    aguas: [], lagos: [], monedas: [], potenciadores: [], obstaculos: [], criaturas: [], rocasRodantes: [],
    trampasPinchos: [], proyectilesEnemigos: [], ondasEnemigas: [], pendulos: [], geiseres: [], rastrillos: [],
    mecanismos: [], jefe: null, arosTiempo: [], estrellasAldea: [], gemasSecretas: [], corrientesTermicas: [],
    tirolinas: [], llavesCofre: [], cofresTesoro: [], toboganesPuntos: [], cuevas: [], checkpoints: [], solidosCamara: [],
    inicio: { x: 0, y: 1, z: 0, rotY: 0 }, meta: null, tiempoPlataformas: 0, eje: null, tramos: null
  };
  const estHielo = crearEstadoJugador(colHielo);
  estHielo.vz = 7.5; estHielo.enSuelo = true; estHielo.superficie = 'hielo'; estHielo.enPlataforma = colHielo.plataformas[0];
  actualizarJugador(estHielo, { moverX: 0, moverZ: 0, saltar: false }, 0.2, escPlano, colHielo, EscPlano);
  assert.ok(estHielo.vz > 5.0, `Sobre hielo sin pulsar teclas debe conservar gran inercia (vz=${estHielo.vz.toFixed(2)})`);

  // 3) Corrientes térmicas en desierto/volcán (3-1), tirolinas y llaves/cofres en castillo (2-2)
  const esc31 = obtenerEscenarioFase(MUNDOS[2], MUNDOS[2].fases[0]); // 3-1 desierto con aldea -> térmica
  const col31 = prepararColisionesNivel(esc31, Escenario);
  assert.ok(col31.corrientesTermicas.length >= 1, '3-1 desierto debe tener al menos una corriente térmica');
  const term = col31.corrientesTermicas[0];
  const estTerm = crearEstadoJugador(col31);
  estTerm.x = term.x; estTerm.z = term.z; estTerm.y = term.yBase + 0.5; estTerm.vy = -1.0; estTerm.enSuelo = false;
  const evTerm = actualizarJugador(estTerm, { moverX: 0, moverZ: 0, saltar: false }, 1 / 30, esc31, col31, Escenario);
  assert.ok(evTerm.some(e => e && e.tipo === 'corriente_termica') && estTerm.vy > 4.5, 'La corriente térmica debe impulsar hacia arriba');

  const esc22 = obtenerEscenarioFase(MUNDOS[1], MUNDOS[1].fases[1]); // 2-2 castillo -> tirolina + llave + cofre
  const col22 = prepararColisionesNivel(esc22, Escenario);
  assert.ok(col22.tirolinas.length >= 1, 'El castillo 2-2 debe incluir tirolina aérea');
  assert.ok(col22.llavesCofre.length >= 1 && col22.cofresTesoro.length >= 1, '2-2 debe incluir llave y cofre del tesoro');

  const tir = col22.tirolinas[0];
  const estTir = crearEstadoJugador(col22);
  estTir.x = tir.x0; estTir.z = tir.z0; estTir.y = tir.y0 + 0.5; estTir.enSuelo = true;
  const evTirIni = actualizarJugador(estTir, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc22, col22, Escenario);
  assert.ok(evTirIni.some(e => e && e.tipo === 'tirolina_inicio') && estTir.enTirolina === tir, 'Tocar inicio de tirolina debe enganchar');
  const evTirFin = [];
  for (let i = 0; i < 140 && estTir.enTirolina; i++) {
    evTirFin.push(...actualizarJugador(estTir, { moverX: 0, moverZ: 0, saltar: false }, 1 / 30, esc22, col22, Escenario));
  }
  assert.equal(estTir.enTirolina, null, 'Al completar el recorrido debe soltar la tirolina');
  assert.ok(evTirFin.some(e => e && e.tipo === 'tirolina_fin'));

  const llave = col22.llavesCofre[0];
  const cofre = col22.cofresTesoro.find(c => c.grupoId === llave.grupoId);
  const estCof = crearEstadoJugador(col22, { contrarreloj: true, tiempoLimite: 60 });
  estCof.x = llave.x; estCof.z = llave.z; estCof.y = llave.y - 0.9;
  const evLl = actualizarJugador(estCof, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc22, col22, Escenario);
  assert.ok(evLl.some(e => e && e.tipo === 'llave_cofre'), 'Debe recoger llave_cofre');
  estCof.x = cofre.x; estCof.z = cofre.z; estCof.y = cofre.yBase;
  const evCof = actualizarJugador(estCof, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc22, col22, Escenario);
  assert.ok(evCof.some(e => e && e.tipo === 'cofre_abierto'), 'Con la llave debe abrir el cofre del tesoro');
  assert.ok(estCof.monedasRecogidas >= 8 && estCof.poderes.escudo && estCof.tiempoRestante > 64.5);
});

test('16. Bloque 7: reto del día determinista, URLs compartibles, top 3 tiempos y estadísticas', () => {
  const fechaA = new Date(2026, 5, 15, 10, 0, 0);
  const fechaB = new Date(2026, 5, 16, 10, 0, 0);
  const d1 = generarDesafioDelDia(fechaA);
  const d2 = generarDesafioDelDia(fechaA);
  const d3 = generarDesafioDelDia(fechaB);

  assert.equal(claveDiaActual(fechaA), '20260615');
  assert.equal(d1.fase.id, d2.fase.id);
  assert.equal(d1.fase.semilla, d2.fase.semilla);
  assert.equal(d1.mundo.id, d2.mundo.id);
  assert.notEqual(d1.fase.id, d3.fase.id);
  assert.notEqual(d1.fase.semilla, d3.fase.semilla);
  assert.equal(d1.fase.esDiario, true);
  assert.equal(d1.fase.forzarContrarreloj, true);
  assert.equal(obtenerEscenarioFase(d1.mundo, d1.fase).juego.jugable, true);

  const uOficial = construirUrlFaseCompartida('https://ejemplo.test/juego/', MUNDOS[0], MUNDOS[0].fases[1], true);
  assert.equal(uOficial, 'https://ejemplo.test/juego/?fase=1-2&modo=contrarreloj');
  const uDiario = construirUrlFaseCompartida('https://ejemplo.test/juego/', d1.mundo, d1.fase, true);
  assert.equal(uDiario, 'https://ejemplo.test/juego/?diario=1&modo=contrarreloj');
  const rand = generarFaseAleatoria({ tipoId: 'variada', mundoId: 'desierto', dificultadId: 'alta', longitudId: 'larga', semilla: 7711, usarHistorial: false });
  const uRand = construirUrlFaseCompartida('https://ejemplo.test/juego/', rand.mundo, rand.fase, false);
  assert.ok(uRand.includes('aleatoria=variada') && uRand.includes('semilla=7711') && uRand.includes('mundo=desierto'));

  const prog = new GestorProgreso();
  prog.registrarTopTiempo('1-1', 42.5);
  prog.registrarTopTiempo('1-1', 35.1);
  prog.registrarTopTiempo('1-1', 50.0);
  prog.registrarTopTiempo('1-1', 28.4);
  assert.deepEqual(prog.topTiemposFase('1-1'), [28.4, 35.1, 42.5]);

  prog.registrarDesafioDiario('20260615', 61.2, 'plata', 2);
  prog.registrarDesafioDiario('20260615', 55.8, 'oro', 3);
  const regDia = prog.obtenerDesafioDiario('20260615');
  assert.equal(regDia.mejorTiempo, 55.8);
  assert.equal(regDia.medalla, 'oro');
  assert.equal(regDia.intentos, 2);

  prog.sumarEstadisticas({ saltos: 12, distanciaM: 84.3, canonesUsados: 2, portalesUsados: 1 });
  assert.equal(prog.datos.estadisticas.saltos, 12);
  assert.equal(prog.datos.estadisticas.canonesUsados, 2);
  assert.equal(prog.datos.estadisticas.portalesUsados, 1);

  prog.setPreferencias({ manoMovil: 'zurdo', escalaMovil: 'grande', limiteFps: 30 });
  assert.equal(prog.datos.manoMovil, 'zurdo');
  assert.equal(prog.datos.escalaMovil, 'grande');
  assert.equal(prog.datos.limiteFps, 30);
});

test('17. Bloque 8: cañón de largo alcance e isla secreta lejana, portal atajo, viento lateral, puente colgante y volteo', () => {
  const fasesTodas = todasLasFases();
  let tieneCanonLargo = false;
  let tieneIslaCanon = false;
  let tienePortal = false;
  let tieneViento = false;
  let tieneColgante = false;
  let tieneVolteo = false;
  for (const { mundo, fase } of fasesTodas) {
    const esc = obtenerEscenarioFase(mundo, fase);
    const canonesEsc = esc.elementos.filter(e => e.tipo === 'canon_lanzador');
    for (const c of canonesEsc) {
      const distC = Math.hypot(c.props?.dx || 0, c.props?.dz || 0);
      if (c.props?.enRutaPrincipal && distC >= 44) tieneCanonLargo = true;
      if (c.props?.esIslaSecreta && distC >= 44) {
        const destX = c.x + c.props.dx;
        const destZ = c.z + c.props.dz;
        const minDistEje = esc.juego.eje.reduce((m, q) => Math.min(m, Math.hypot(destX - q.x, destZ - q.z)), Infinity);
        if (minDistEje >= 30 && canonesEsc.some(r => r.props?.esRetornoIsla)) tieneIslaCanon = true;
      }
    }
    if (esc.elementos.some(e => e.tipo === 'portal_atajo')) tienePortal = true;
    if (esc.elementos.some(e => e.tipo === 'zona_viento')) tieneViento = true;
    if (esc.elementos.some(e => e.props?.estilo === 'puente_colgante')) tieneColgante = true;
    if (esc.elementos.some(e => e.props?.volteo)) tieneVolteo = true;
  }
  assert.equal(tieneCanonLargo, true, 'Debe haber cañón principal de largo alcance (>= 44 m) sobre abismo infranqueable');
  assert.equal(tieneIslaCanon, true, 'Debe haber isla secreta lejana (>= 30 m de la ruta) con cañón de ida y retorno');
  assert.equal(tienePortal, true, 'Debe haber al menos una fase oficial con portal_atajo');
  assert.equal(tieneViento, true, 'Debe haber al menos una fase oficial con zona_viento');
  assert.equal(tieneColgante, true, 'Debe haber al menos una fase oficial con puente_colgante');
  assert.equal(tieneVolteo, true, 'Debe haber al menos una fase oficial con plataforma volteo');

  // Fantasma guía resuelve el tramo salto_canon en 4-3
  const esc43 = obtenerEscenarioFase(MUNDOS[3], MUNDOS[3].fases[2]); // 4-3
  const trCanon43 = esc43.juego.tramos.find(t => t.tipo === 'salto_canon');
  assert.ok(trCanon43 && (trCanon43.s1 - trCanon43.s0) >= 48, '4-3 debe incluir salto_canon largo');
  const col43 = prepararColisionesNivel(esc43, Escenario);
  const pIni43 = aMundo(esc43.juego.eje, trCanon43.s0 - 1.5, 0);
  const estFantC = crearEstadoJugador(col43);
  estFantC.x = pIni43.x; estFantC.z = pIni43.z; estFantC.y = Escenario.alturaEn(esc43, pIni43.x, pIni43.z);
  const rutaFantC = calcularRutaFantasma(esc43, estFantC, col43, Escenario);
  assert.ok(rutaFantC.ok && rutaFantC.tramoTipo === 'salto_canon', 'Fantasma guía debe cruzar salto_canon');

  const EscPlano = Object.assign({}, Escenario, { alturaEn: () => 0, materialEn: () => 1 });
  const escPlano = { terreno: { tam: 640, res: 32, bioma: 'templado', alturas: new Float32Array(1024), materiales: new Uint8Array(1024), agua: { activa: false } } };
  const baseCol = () => ({
    plataformas: [], aguas: [], lagos: [], monedas: [], potenciadores: [], obstaculos: [], criaturas: [],
    rocasRodantes: [], trampasPinchos: [], proyectilesEnemigos: [], ondasEnemigas: [], pendulos: [], geiseres: [],
    rastrillos: [], mecanismos: [], jefe: null, arosTiempo: [], estrellasAldea: [], gemasSecretas: [],
    corrientesTermicas: [], tirolinas: [], llavesCofre: [], cofresTesoro: [], zonasViento: [], canones: [],
    portalesAtajo: [], toboganesPuntos: [], cuevas: [], checkpoints: [], solidosCamara: [],
    inicio: { x: 0, y: 0, z: 0, rotY: 0 }, meta: null, tiempoPlataformas: 0, eje: null, tramos: null
  });

  // 1) Viento lateral
  const colV = baseCol();
  colV.zonasViento.push({
    id: 'v1', x: 0, yBase: 0, z: 0, cos: 1, sin: 0,
    semiancho: 8, semifondo: 4, alto: 8, dirX: 1, dirZ: 0, fuerza: 8.5
  });
  const estV = crearEstadoJugador(colV);
  estV.x = 0; estV.y = 4.0; estV.z = 0; estV.vy = 2.0; estV.enSuelo = false;
  for (let i = 0; i < 10; i++) {
    actualizarJugador(estV, { moverX: 0, moverZ: 0, saltar: false }, 1 / 30, escPlano, colV, EscPlano);
  }
  assert.ok(estV.enViento && estV.vx > 1.2, `El viento debe empujar en +X (vx=${estV.vx.toFixed(2)})`);

  // 2) Cañón lanzador parabólico de largo alcance + recogida de moneda aérea
  const colC = baseCol();
  colC.canones.push({
    id: 'c1', x0: 0, y0: 0, z0: 0, dx: 48, dy: 6, dz: 0,
    x1: 48, y1: 6, z1: 0, duracion: 1.5, alturaArco: 14, enRutaPrincipal: true
  });
  colC.monedas.push({ id: 'm_aire', x: 24, y: 17.8, z: 0, radio: 0.75, recogida: false });
  const estC = crearEstadoJugador(colC);
  estC.x = 0; estC.y = 0; estC.z = 0;
  const evC = [];
  for (let i = 0; i < 65 && (i === 0 || estC.enCanon); i++) {
    evC.push(...actualizarJugador(estC, { moverX: 0, moverZ: 0, saltar: false }, 1 / 30, escPlano, colC, EscPlano));
  }
  assert.ok(evC.some(e => e && e.tipo === 'canon_disparo'), 'Debe emitir canon_disparo');
  assert.ok(evC.some(e => e && e.tipo === 'canon_fin'), 'Debe emitir canon_fin');
  assert.equal(estC.enCanon, null, 'Al terminar el arco debe liberar al jugador');
  assert.equal(estC.monedasRecogidas, 1, 'Debe recoger monedas aéreas durante el vuelo del cañón');
  assert.ok(Math.hypot(estC.x - 48, estC.z) < 1.5 && estC.y >= 5.5, `Debe llegar cerca del destino (x=${estC.x.toFixed(2)}, y=${estC.y.toFixed(2)})`);

  // 3) Portal de atajo (+3 monedas y teletransporte)
  const colP = baseCol();
  colP.portalesAtajo.push({ id: 'pt1', x: 0, y: 0.5, z: 0, destX: 25, destY: 5, destZ: 4 });
  const estP = crearEstadoJugador(colP);
  estP.x = 0; estP.y = 0.2; estP.z = 0;
  const evP = actualizarJugador(estP, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escPlano, colP, EscPlano);
  assert.ok(evP.some(e => e && e.tipo === 'portal_atajo'), 'Debe emitir portal_atajo');
  assert.equal(estP.monedasRecogidas, 3, 'El portal otorga +3 monedas');
  assert.ok(Math.hypot(estP.x - 25, estP.z - 4) < 0.2 && Math.abs(estP.y - 5.1) < 0.2);

  // 4) Plataforma volteo (ciclo firme -> aviso -> volteada, desactivado en modoAyuda) y puente colgante
  const plVol = {
    id: 'pv1', x: 0, z: 0, cos: 1, sin: 0, semiancho: 2, semifondo: 2, grosor: 1,
    yBase: 2, yBot: 2, yTop: 3, baseYTop: 3, baseYBot: 2, estilo: 'volteo',
    rebote: 0, fragil: false, movil: null, balancin: null, colgante: null,
    volteo: { periodo: 4.0, duracionVuelta: 1.0, fase: 0, estadoVolteo: 'firme', anguloVolteo: 0 }
  };
  const plColg = {
    id: 'pc1', x: 10, z: 0, cos: 1, sin: 0, semiancho: 4, semifondo: 2, grosor: 0.7,
    yBase: 2, yBot: 2, yTop: 2.7, baseYTop: 2.7, baseYBot: 2, estilo: 'puente_colgante',
    rebote: 0, fragil: false, movil: null, balancin: null, volteo: null,
    colgante: { eje: 'x', maxAng: 0.16, angActual: 0 }
  };
  const colVP = baseCol();
  colVP.plataformas.push(plVol, plColg);
  const estVP = crearEstadoJugador(colVP);
  // Al avanzar a t = 3.5s (frac > 0.75 en ciclo 4.0s con duracion 1.0s) debe estar 'volteada'
  for (let i = 0; i < 105; i++) {
    actualizarJugador(estVP, { moverX: 0, moverZ: 0, saltar: false }, 1 / 30, escPlano, colVP, EscPlano);
  }
  assert.equal(plVol.volteo.estadoVolteo, 'volteada');
  const sombraVol = infoSombraBajoJugador({ x: 0, y: 6, z: 0 }, escPlano, colVP, EscPlano);
  assert.equal(sombraVol.ySombra, 0, 'Estando volteada no sostiene sombra encima');

  // En modoAyuda debe mantenerse firme y el puente colgante oscilar al pisar un borde
  const estAy = crearEstadoJugador(colVP, { modoAyuda: true });
  estAy.x = 12.5; estAy.y = 2.7; estAy.z = 0; estAy.enSuelo = true; estAy.enPlataforma = plColg;
  for (let i = 0; i < 10; i++) {
    actualizarJugador(estAy, { moverX: 0, moverZ: 0, saltar: false }, 1 / 30, escPlano, colVP, EscPlano);
  }
  assert.equal(plVol.volteo.estadoVolteo, 'firme');
  assert.ok(plColg.colgante.angActual > 0.04, `El puente colgante debe balancearse al pisar fuera del centro (ang=${plColg.colgante.angActual.toFixed(3)})`);
});

test('Medallones Estrella (×3 por fase), 6º Mundo Aurora, Constructor URL, Rival IA Contrarreloj y Música adaptativa', () => {
  const todas = todasLasFases();
  for (const { mundo, fase } of todas) {
    const esc = obtenerEscenarioFase(mundo, fase);
    const meds = (esc.elementos || []).filter(e => e.tipo === 'medallon_estrella');
    assert.equal(meds.length, 3, `La fase ${fase.id} debe incluir exactamente 3 Medallones Estrella`);
    const indices = meds.map(m => m.props.indice).sort((a, b) => a - b);
    assert.deepEqual(indices, [1, 2, 3], `Los índices de medallón en ${fase.id} deben ser 1, 2, 3`);
  }

  // Recogida física de medallón (+5 monedas y +4 s en Contrarreloj)
  const escPlano = Escenario.crearVacio({ tam: 120, base: 0 });
  const colMed = {
    plataformas: [], aguas: [], lagos: [], monedas: [], potenciadores: [], obstaculos: [], criaturas: [],
    rocasRodantes: [], trampasPinchos: [], proyectilesEnemigos: [], ondasEnemigas: [], pendulos: [],
    geiseres: [], rastrillos: [], mecanismos: [], jefe: null, arosTiempo: [], estrellasAldea: [],
    gemasSecretas: [], medallonesEstrella: [{ id: 'med_1', indice: 2, x: 0, y: 0.9, z: 0, radio: 1.6, recogida: false }],
    corrientesTermicas: [], tirolinas: [], llavesCofre: [], cofresTesoro: [], zonasViento: [],
    canones: [], portalesAtajo: [], checkpoints: [], toboganesPuntos: [], cuevas: [],
    eje: [], tramos: [], ancho: 12, inicio: { x: 0, z: 0, y: 0, rotY: 0 }, meta: { x: 0, z: 60, y: 0, ancho: 8 }
  };
  const estMed = crearEstadoJugador(colMed, { contrarreloj: true, tiempoLimite: 30 });
  const evMed = actualizarJugador(estMed, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, escPlano, colMed, Escenario);
  assert.ok(evMed.some(e => e && e.tipo === 'medallon_estrella' && e.indice === 2), 'Debe emitir evento medallon_estrella');
  assert.equal(estMed.medallonesRecogidos, 1);
  assert.equal(estMed.monedasRecogidas, 5);
  assert.ok(estMed.tiempoRestante > 33.8, `Debe sumar +4 s al recoger medallón en contrarreloj (${estMed.tiempoRestante})`);

  // 6º Mundo Aurora + jefe Centinela de la Aurora
  const mundo6 = MUNDOS.find(m => m.id === 'aurora');
  assert.ok(mundo6, 'Debe existir el 6º mundo aurora');
  assert.equal(mundo6.numero, 6);
  assert.equal(mundo6.hora, 22.8);
  assert.equal(mundo6.fases.length, 5);
  const { mundo: m65, fase: f65 } = obtenerFase('6-5');
  const esc65 = obtenerEscenarioFase(m65, f65);
  assert.equal(esc65.juego.jefe?.especie, 'espectro_aurora', 'El desafío 6-5 debe invocar al Centinela de la Aurora');
  assert.equal(esc65.juego.jefe?.nombre, 'Centinela de la Aurora');

  // Constructor rápido + round-trip URL ?custom=1
  assert.ok(BLOQUES_CONSTRUCTOR.length >= 8 && HORAS_CONSTRUCTOR.length === 4);
  const custom = generarFaseCustom({
    mundoId: 'aurora',
    horaId: 'noche',
    entorno: 'islas',
    trazado: 'herradura',
    bloques: ['aldea', 'salto_canon', 'castillo'],
    dificultadId: 'media',
    semilla: 6101
  });
  assert.equal(custom.fase.esCustom, true);
  assert.equal(custom.mundo.bioma, 'aurora');
  assert.equal(custom.fase.hora, 22.8);
  assert.deepEqual(custom.fase.bloques, ['aldea', 'salto_canon', 'castillo']);
  const urlC = construirUrlFaseCustom('http://localhost:4173/', custom.config, true);
  assert.ok(urlC.includes('custom=1') && urlC.includes('modo=contrarreloj') && urlC.includes('bloques=aldea%2Csalto_canon%2Ccastillo'));
  assert.equal(construirUrlFaseCompartida('http://localhost:4173/', custom.mundo, custom.fase, true), urlC);
  const parsedC = parsearFaseCustomUrl(new URL(urlC).searchParams);
  assert.ok(parsedC && parsedC.fase.esCustom);
  assert.equal(parsedC.fase.semilla, 6101);
  assert.deepEqual(parsedC.fase.bloques, ['aldea', 'salto_canon', 'castillo']);

  // Rival IA precalculado en Contrarreloj
  const esc11 = obtenerEscenarioFase(MUNDOS[0], MUNDOS[0].fases[0]);
  const col11 = prepararColisionesNivel(esc11, Escenario);
  const rivalIA = generarRutaRivalContrarreloj(esc11, col11, Escenario, 42);
  assert.ok(rivalIA && rivalIA.tiempo > 0 && rivalIA.muestras.length >= 60);
  assert.ok(rivalIA.muestras.every(m => m.length === 5 && m.every(Number.isFinite)));

  // Música adaptativa (aurora, jefe, aldea, recta final)
  const snd = new SistemaSonido(true, true);
  snd.setTemaMusical('aurora');
  assert.equal(snd.temaActual, 'aurora');
  assert.equal(snd.temaBase, 'aurora');
  snd.actualizarEstadoJuego({ enMenu: false, enJefe: true });
  assert.equal(snd.temaActual, 'jefe');
  snd.actualizarEstadoJuego({ enMenu: false, enJefe: false, enAldea: true });
  assert.equal(snd.temaActual, 'aurora');
  assert.ok(snd.factorTempo < 0.98, 'En aldea debe suavizar ligeramente el tempo');
  snd.actualizarEstadoJuego({ enMenu: false, enJefe: false, enRectaFinal: true });
  assert.ok(snd.factorTempo > 1.05, 'En la recta final debe impulsar el tempo');

  // Persistencia de medallones y micro-guías en progreso
  const prog = new GestorProgreso();
  assert.equal(prog.registrarMedallonEstrella('1-1', 1), true);
  assert.equal(prog.registrarMedallonEstrella('1-1', 1), false);
  assert.equal(prog.registrarMedallonEstrella('1-1', 3), true);
  assert.deepEqual(prog.medallonesFase('1-1'), [1, 3]);
  assert.equal(prog.totalMedallonesEstrella(), 2);
  assert.equal(prog.guiaVista('canon'), false);
  assert.equal(prog.marcarGuiaVista('canon'), true);
  assert.equal(prog.guiaVista('canon'), true);

  // 7º Mundo: Archipiélago Cascada (islas, cascadas, agua turquesa y Coloso del Arrecife)
  const mundo7 = MUNDOS.find(m => m.id === 'archipielago');
  assert.ok(mundo7, 'Debe existir el 7º mundo archipielago');
  assert.equal(mundo7.numero, 7);
  assert.equal(mundo7.bioma, 'tropical');
  assert.equal(mundo7.fases.length, 5);
  for (const f7 of mundo7.fases) {
    const esc7 = obtenerEscenarioFase(mundo7, f7);
    assert.equal(esc7.terreno.bioma, 'tropical');
    assert.equal(esc7.juego.entorno, 'islas', `La fase ${f7.id} debe tener entorno de islas`);
    assert.equal(esc7.terreno.agua?.activa, true, `La fase ${f7.id} debe estar rodeada de agua activa`);
  }
  const { mundo: m71, fase: f71 } = obtenerFase('7-1');
  const esc71 = obtenerEscenarioFase(m71, f71);
  assert.ok(esc71.juego.tramos.some(t => t.tipo === 'cascada'), '7-1 debe incluir tramo de cascada');
  assert.ok(esc71.elementos.some(e => e.tipo === 'cortina_cascada'), '7-1 debe generar cortina de cascada 3D');
  const { mundo: m75, fase: f75 } = obtenerFase('7-5');
  const esc75 = obtenerEscenarioFase(m75, f75);
  assert.equal(esc75.juego.jefe?.especie, 'coloso_coral', '7-5 debe invocar al Coloso del Arrecife');
  assert.equal(esc75.juego.jefe?.nombre, 'Coloso del Arrecife');
  snd.setTemaMusical('tropical');
  assert.equal(snd.temaActual, 'tropical');

  // 8º Mundo: Gran Muralla Imperial (medieval con torres de muralla, almenas y montañas)
  const mundo8 = MUNDOS.find(m => m.id === 'murallas');
  assert.ok(mundo8, 'Debe existir el 8º mundo murallas');
  assert.equal(mundo8.numero, 8);
  assert.equal(mundo8.bioma, 'medieval');
  assert.equal(mundo8.fases.length, 5);
  const { mundo: m81, fase: f81 } = obtenerFase('8-1');
  const esc81 = obtenerEscenarioFase(m81, f81);
  assert.ok(esc81.elementos.filter(e => e.tipo === 'torre_castillo').length >= 6, '8-1 debe tener al menos 6 torreones vigía en la muralla');
  assert.ok(esc81.elementos.filter(e => e.tipo === 'tramo_almena').length >= 8, '8-1 debe estar flanqueada por tramos almenados');
  assert.ok(esc81.elementos.some(e => e.tipo === 'plataforma' && e.props.estilo === 'muralla_adarve'), '8-1 debe usar plataformas de adarve de muralla');
  const { mundo: m85, fase: f85 } = obtenerFase('8-5');
  const esc85 = obtenerEscenarioFase(m85, f85);
  assert.equal(esc85.juego.jefe?.especie, 'dragon_hierro', '8-5 debe invocar al Guardián de la Gran Muralla');
  assert.equal(esc85.juego.jefe?.nombre, 'Guardián de la Gran Muralla');
  snd.setTemaMusical('medieval');
  assert.equal(snd.temaActual, 'medieval');

  // 9º Mundo: Marismas del Junco (humedales entre bruma, juncales, balsas y Guardián de las Marismas)
  const mundo9 = MUNDOS.find(m => m.id === 'marismas');
  assert.ok(mundo9, 'Debe existir el 9º mundo marismas');
  assert.equal(mundo9.numero, 9);
  assert.equal(mundo9.bioma, 'marisma');
  assert.equal(mundo9.fases.length, 5);
  for (const f9 of mundo9.fases) {
    const esc9 = obtenerEscenarioFase(mundo9, f9);
    assert.equal(esc9.terreno.bioma, 'marisma');
    assert.equal(esc9.juego.entorno, 'islas', `La fase ${f9.id} debe tener entorno de marismas inundadas`);
    assert.equal(esc9.terreno.agua?.activa, true, `La fase ${f9.id} debe tener lámina de agua activa`);
  }
  const { mundo: m91, fase: f91 } = obtenerFase('9-1');
  const esc91 = obtenerEscenarioFase(m91, f91);
  assert.ok(esc91.elementos.filter(e => e.tipo === 'junco_marisma').length >= 8, '9-1 debe poblar juncales de marisma');
  assert.ok(esc91.elementos.some(e => e.tipo === 'plataforma' && e.props.estilo === 'balsa'), '9-1 debe usar balsas de madera sobre la marisma');
  const { mundo: m95, fase: f95 } = obtenerFase('9-5');
  const esc95 = obtenerEscenarioFase(m95, f95);
  assert.equal(esc95.juego.jefe?.especie, 'guardian_cieno', '9-5 debe invocar al Guardián de las Marismas');
  assert.equal(esc95.juego.jefe?.nombre, 'Guardián de las Marismas');
  snd.setTemaMusical('marisma');
  assert.equal(snd.temaActual, 'marisma');

  // Fase especial 1-6: Santuario de los Mundos (mejoras de Mundos-nuevos + nuevasplataformas)
  const { mundo: m16, fase: f16 } = obtenerFase('1-6');
  assert.equal(f16.id, '1-6');
  assert.equal(f16.esEspecial, true);
  assert.equal(f16.desbloqueadaPorDefecto, true);
  assert.equal(f16.santuarioMundos, true);
  assert.equal(f16.cieloDinamico, true);
  const progFresh = new GestorProgreso('clave_inexistente_16');
  assert.equal(progFresh.estaDesbloqueada('1-6'), true, '1-6 debe estar desbloqueada por defecto');
  assert.equal(siguienteFase('1-4')?.fase.id, '2-1', 'siguienteFase(1-4) debe seguir avanzando a 2-1 saltando 1-5 y 1-6');
  const esc16 = obtenerEscenarioFase(m16, f16);
  assert.equal(esc16.juego?.jugable, true, '1-6 debe ser jugable');
  assert.equal(esc16.ambiente?.cieloDinamico, true, '1-6 debe activar cieloDinamico');
  for (const tipoReq of ['arco_roca', 'puerta_monumental', 'cascada', 'arbol_ez', 'monolito', 'cristal_magico', 'ruina', 'hoguera', 'molino', 'fauna', 'canon_lanzador']) {
    assert.ok(esc16.elementos.some(e => e.tipo === tipoReq), `1-6 debe incluir elemento ${tipoReq}`);
  }
  assert.equal(esc16.elementos.filter(e => e.tipo === 'medallon_estrella').length, 3, '1-6 debe tener 3 medallones estrella');
  for (const tramoReq of ['aldea', 'cascada', 'salto_canon', 'castillo']) {
    assert.ok(esc16.juego.tramos.some(t => t.tipo === tramoReq), `1-6 debe incluir tramo ${tramoReq}`);
  }

  // Fase artesanal 1-7: Senda del Abismo Antiguo (diseñada a mano sin aleatoriedad + física real)
  const { mundo: m17, fase: f17 } = obtenerFase('1-7');
  assert.equal(f17.id, '1-7');
  assert.equal(f17.esEspecial, true);
  assert.equal(f17.desbloqueadaPorDefecto, true);
  assert.equal(f17.plantilla, 'fase_artesanal');
  assert.equal(progFresh.estaDesbloqueada('1-7'), true, '1-7 debe estar desbloqueada por defecto');
  const esc17 = obtenerEscenarioFase(m17, f17);
  assert.equal(esc17.juego?.jugable, true, '1-7 debe ser jugable');
  assert.equal(esc17.ambiente?.cieloDinamico, true, '1-7 debe activar cieloDinamico');
  for (const tipoReq of ['puerta_monumental', 'cueva_real', 'puente_colgante_real', 'arco_roca', 'portal_magico', 'cofre_real', 'cascada', 'arbol_ez', 'canon_lanzador']) {
    assert.ok(esc17.elementos.some(e => e.tipo === tipoReq), `1-7 debe incluir ${tipoReq}`);
  }
  assert.equal(esc17.elementos.filter(e => e.tipo === 'medallon_estrella').length, 3, '1-7 debe tener 3 medallones estrella');

  const col17 = prepararColisionesNivel(esc17, Escenario);
  assert.ok(col17.puertasMonumentales.length >= 1, '1-7 debe registrar puertasMonumentales');
  assert.ok(col17.cofresTesoro.some(c => c.sinLlave), '1-7 debe registrar cofre_real abrible sin llave');
  assert.ok(col17.portalesAtajo.length >= 1, '1-7 debe registrar portal_magico como portalAtajo');

  // Recorrido físico real sobre el puente colgante (z = -44..-20)
  const estPuente = crearEstadoJugador(col17);
  estPuente.x = 0; estPuente.z = -45.5; estPuente.y = 14.05; estPuente.enSuelo = true;
  let minYPuente = Infinity;
  for (let i = 0; i < 192; i++) {
    actualizarJugador(estPuente, { moverX: 0, moverZ: 1, saltar: false }, 1 / 60, esc17, col17, Escenario);
    minYPuente = Math.min(minYPuente, estPuente.y);
  }
  assert.ok(estPuente.z > -19.5, `Bot debe cruzar puente_colgante_real completo (z=${estPuente.z.toFixed(2)})`);
  assert.ok(minYPuente >= 12.2 && minYPuente <= 13.2, `Puente debe seguir flecha parabólica real (minY=${minYPuente.toFixed(2)})`);
  assert.equal(estPuente.reapariciones, 0, 'No debe caer al cruzar puente colgante');

  // Recorrido físico real subiendo y pasando por encima del arco_roca (z = -9.5..+9.5)
  const estArco = crearEstadoJugador(col17);
  estArco.x = 0; estArco.z = -9.5; estArco.y = 14.05; estArco.enSuelo = true;
  let maxYArco = -Infinity;
  for (let i = 0; i < 240; i++) {
    actualizarJugador(estArco, { moverX: 0, moverZ: 1, saltar: false }, 1 / 60, esc17, col17, Escenario);
    maxYArco = Math.max(maxYArco, estArco.y);
  }
  assert.ok(estArco.z > 9.5, `Bot debe cruzar por encima del arco_roca (z=${estArco.z.toFixed(2)})`);
  assert.ok(maxYArco >= 17.3, `Bot debe alcanzar la cresta del arco_roca (maxY=${maxYArco.toFixed(2)})`);
  assert.equal(estArco.reapariciones, 0, 'No debe caer al cruzar arco_roca');

  // Apertura directa del cofre_real sin llave
  const cof17 = col17.cofresTesoro[0];
  const estCof = crearEstadoJugador(col17);
  estCof.x = cof17.x; estCof.z = cof17.z; estCof.y = cof17.yBase; estCof.enSuelo = true;
  const evCof = actualizarJugador(estCof, { moverX: 0, moverZ: 0, saltar: false }, 1 / 60, esc17, col17, Escenario);
  assert.ok(evCof.some(e => e.tipo === 'cofre_abierto'), 'cofre_real debe abrirse al acercarse');
});
