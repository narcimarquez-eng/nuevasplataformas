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
    const dx = objX - estado.x;
    const dz = objZ - estado.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= (opts.tolerancia || 1.15) && estado.y >= yMin && (!opts.exigirSuelo || estado.enSuelo || (opts.aceptarImpulso && estado.enImpulso))) {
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
  const firmas = new Set();

  for (const { mundo, fase } of todas) {
    const esc = obtenerEscenarioFase(mundo, fase);
    assert.equal(esc.terreno.bioma, mundo.bioma);
    assert.ok(esc.juego && esc.juego.jugable, `Fase ${fase.id} (${fase.semilla}) no jugable: ${esc.juego?.problemas}`);
    assert.ok(Array.isArray(esc.juego.eje) && esc.juego.eje.length > 50, `Fase ${fase.id}: falta eje`);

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
  }

  assert.ok(tiposUsados.size >= 9, `Se esperaban al menos 9 tipos de tramo distintos, obtenidos: ${[...tiposUsados].join(', ')}`);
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

  // Trampolín (de fase 1-1)
  const plTramp = col.plataformas.find(q => q.rebote > 0);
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
              saltarEnBorde: true, tolerancia: pl.tam * 0.45, exigirSuelo: true, aceptarImpulso: true, maxPasos: 220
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
    }
  }
});
