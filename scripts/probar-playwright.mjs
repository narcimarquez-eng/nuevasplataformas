// Pruebas completas en navegador con Playwright (escritorio + móvil horizontal):
// mascota Brincón con tejidos PBR reales, nuevas pruebas variadas en distintos mundos y cero errores/404.
import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import { iniciarServidor } from './servidor.mjs';

const DIR_CAPTURAS = process.env.DIR_CAPTURAS || 'C:\\Users\\narci\\.gemini\\antigravity\\brain\\a5bfb928-9b20-4c77-ab05-e5d3bcdb1740';

async function buscarNavegador() {
  const candidatos = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  for (const ruta of candidatos) {
    const ok = await fs.stat(ruta).then(s => s.isFile()).catch(() => false);
    if (ok) return ruta;
  }
  throw new Error('No se encontró Chrome ni Edge en el equipo.');
}

async function esperarEscenaLista(page) {
  await page.waitForFunction(() => {
    const j = window.__JUEGO__;
    return j && j.escena3d && j.escena3d.suelos && j.personaje && j.personaje.activo;
  }, null, { timeout: 120000 });
  await page.waitForTimeout(1400);
}

async function situarEnTramo(page, tipoBuscado, adelanto = -1.5, dYawCam = 0.25) {
  await page.evaluate(({ tipoBuscado, adelanto, dYawCam }) => {
    const j = window.__JUEGO__;
    const E = window.Escenario;
    const eje = j.esc.juego.eje;
    const tr = j.esc.juego.tramos.find(t => t.tipo === tipoBuscado) || j.esc.juego.tramos[1];
    const sObj = Math.max(2, tr.s0 + adelanto);
    let q = eje[0];
    for (const p of eje) { if (p.s >= sObj) { q = p; break; } }
    j.estado.x = q.x;
    j.estado.z = q.z;
    j.estado.y = E.alturaEn(j.esc, q.x, q.z) + 0.05;
    j.estado.vx = 0; j.estado.vy = 0; j.estado.vz = 0;
    j.estado.enSuelo = true;
    j.estado.enPlataforma = null;
    j.estado.ultimoSueloY = j.estado.y;
    j.estado.yaw = Math.atan2(q.tx, q.tz);
    j.camara.distBase = 6.8;
    j.camara.distActual = 6.8;
    j.camara.reiniciarA(j.estado);
    j.camara.ajustarAngulo(dYawCam, 0.04);
  }, { tipoBuscado, adelanto, dYawCam });
  await page.waitForTimeout(900);
}

async function main() {
  await fs.mkdir(DIR_CAPTURAS, { recursive: true });
  const exe = await buscarNavegador();
  const { server, url } = await iniciarServidor(0);
  console.log('Servidor pruebas:', url);

  const browser = await chromium.launch({
    executablePath: exe,
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox']
  });

  const erroresPagina = [];
  const erroresConsola = [];
  const fallosRed = [];

  function vigilar(page, tag) {
    page.on('pageerror', e => erroresPagina.push(`[${tag}] ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') erroresConsola.push(`[${tag}] ${m.text()}`); });
    page.on('response', r => { if (r.status() >= 400) fallosRed.push(`[${tag}] ${r.status()} ${r.url()}`); });
  }

  try {
    // 1. Escritorio (1280x720): Menús + Brincón PBR realista + Nuevas pruebas variadas
    const ctxPc = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctxPc.newPage();
    vigilar(page, 'PC');

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await esperarEscenaLista(page);

    // Entrar al Mundo 1 -> comprobar selector Normal / Contrarreloj -> entrar a Fase 1-1
    await page.click('#btn-abrir-mundos');
    await page.waitForSelector('#pantalla-mundos:not([hidden])');
    await page.click('#chk-modo-libre');
    await page.click('.tarjeta-mundo[data-mundo-id="prado"]');
    await page.waitForSelector('#pantalla-fases:not([hidden])');

    // Verificar selector Contrarreloj y volver a Normal para aldea/tobogán/lago
    await page.click('#btn-modo-contra');
    const txtContra = await page.textContent('.tarjeta-fase[data-fase-id="1-1"] .fase-marcas');
    if (!txtContra || (!txtContra.includes('Límite') && !txtContra.includes('Mejor'))) {
      throw new Error(`El selector Contrarreloj no actualizó la tarjeta: ${txtContra}`);
    }
    await page.click('#btn-modo-normal');
    await page.click('.tarjeta-fase[data-fase-id="1-1"]');
    await page.waitForSelector('#hud:not([hidden])');
    await page.waitForTimeout(1000);

    // Verificar librerías de casas/puestos de Mundos- y barra de progreso en HUD
    const libs = await page.evaluate(() => ({
      CasasGLBLib: !!window.CasasGLBLib,
      CasaMaderaLib: !!window.CasaMaderaLib,
      PuestosDatos: !!window.PuestosDatos
    }));
    if (!libs.CasasGLBLib || !libs.CasaMaderaLib || !libs.PuestosDatos) {
      throw new Error(`Faltan librerías de pueblo de Mundos-: ${JSON.stringify(libs)}`);
    }

    // Activar escudo + turbo para verificar pastillas en #hud-poderes y barra de avance
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.estado.poderes.escudo = true;
      j.estado.poderes.turbo = 8;
    });

    // Verificar iluminación Hora Dorada + sombras suaves + shaders de terreno/agua + HUD semitransparente + salida poblada
    await page.waitForTimeout(1600);
    const infoDorada = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const e3 = j.escena3d;
      const pill = document.getElementById('pill-tiempo');
      const cs = pill ? getComputedStyle(pill) : null;
      const mAlpha = cs ? cs.backgroundColor.match(/rgba?\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)/) : null;
      const alphaHud = mAlpha ? parseFloat(mAlpha[1]) : 1;
      const matAgua = e3.matsAgua && e3.matsAgua[0];
      const uAgua = matAgua && matAgua.userData && matAgua.userData.u;
      let aldeanosConMalla = 0;
      for (const el of j.esc.elementos) {
        if (el.tipo !== 'aldeano_npc') continue;
        const obj = e3.objetos.get(el.id);
        if (!obj) continue;
        let tiene = false;
        obj.traverse(o => { if (o.isMesh) tiene = true; });
        if (tiene) aldeanosConMalla++;
      }
      return {
        hora: j.esc.ambiente.hora,
        solSombras: !!e3.sol?.castShadow,
        mapaSombras: e3.sol?.shadow?.mapSize?.width || 0,
        radioSombras: e3.sol?.shadow?.radius || 0,
        tieneContraLuz: !!e3.contraLuz,
        terrenoProyectaSombras: !!e3.terreno?.castShadow,
        aguaReflejos: !!(uAgua && uAgua.uDirSol && uAgua.uColorSol && uAgua.uColorCieloRef),
        aguaEnvIntensity: matAgua ? matAgua.envMapIntensity : 0,
        alphaHud,
        blurHud: cs ? (cs.backdropFilter || cs.webkitBackdropFilter || '') : '',
        aldeanosConMalla
      };
    });
    console.log('Info Hora Dorada y Shaders:', infoDorada);
    if (!infoDorada.solSombras || infoDorada.mapaSombras < 2048 || !infoDorada.tieneContraLuz
      || !infoDorada.terrenoProyectaSombras || !infoDorada.aguaReflejos || !(infoDorada.alphaHud < 0.5)
      || infoDorada.aldeanosConMalla < 3) {
      throw new Error(`Fallo en validación Hora Dorada / Shaders / UI / Aldeanos: ${JSON.stringify(infoDorada)}`);
    }

    // Captura A: Salida viva en Hora Dorada con sombras suaves, vallas, faroles, aldeano saludando y HUD cristal
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.camara.distBase = 7.4;
      j.camara.distActual = 7.4;
      j.camara.reiniciarA(j.estado);
      j.camara.ajustarAngulo(-0.34, 0.08);
    });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'dorada_salida_viva.png') });
    console.log('Captura: dorada_salida_viva.png');

    // Captura Bloque B (1): Criatura patrullera 'setita' en Fase 1-1 con moneda alta de pisotón + péndulos/géiseres verificados
    const infoBloqueB = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const E = window.Escenario;
      const cr = j.colisiones.criaturas && j.colisiones.criaturas[0];
      if (cr) {
        const eje = j.esc.juego.eje;
        let q = eje[0];
        for (const p of eje) { if (p.s >= 14.2) { q = p; break; } }
        j.estado.x = q.x;
        j.estado.z = q.z;
        j.estado.y = E.alturaEn(j.esc, q.x, q.z) + 0.05;
        j.estado.yaw = Math.atan2(cr.x - q.x, cr.z - q.z);
        j.camara.distBase = 6.2;
        j.camara.distActual = 6.2;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.16, 0.04);
      }
      return {
        criaturas: (j.colisiones.criaturas || []).length,
        peligros: (j.esc.juego.peligros || []).length,
        mallaCriatura: !!(cr && j.escena3d.objetos.get(cr.id))
      };
    });
    console.log('Info Bloque B (1-1):', infoBloqueB);
    if (infoBloqueB.criaturas < 2 || infoBloqueB.peligros < 2 || !infoBloqueB.mallaCriatura) {
      throw new Error(`Fallo en validación del Bloque B en 1-1: ${JSON.stringify(infoBloqueB)}`);
    }
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque_b_criatura_pisoton.png') });
    console.log('Captura: bloque_b_criatura_pisoton.png');

    // Captura 1: Villa del Canal en Fase 1-1 con puertas amuralladas, canal urbano, puentes, gabarra, toldos, pasarela de tejados y campanario
    await situarEnTramo(page, 'aldea', 14.5, 0.18);
    await page.waitForTimeout(1600);
    const infoAldea = await page.evaluate(() => {
      const j = window.__JUEGO__;
      let casitas = 0, piezas = 0, puestos = 0, puertas = 0, campanarios = 0, toldos = 0, pasarelas = 0, mallasEnCasas = 0, mallasEnPuestos = 0;
      for (const el of j.esc.elementos) {
        const obj = j.escena3d.objetos.get(el.id);
        if (!obj) continue;
        let mallas = 0;
        obj.traverse(o => { if (o.isMesh && (o.count == null || o.count > 0)) mallas++; });
        if (el.tipo === 'casita') { casitas++; mallasEnCasas += mallas; }
        if (el.tipo === 'pieza_pueblo') piezas++;
        if (el.tipo === 'puesto_mercado') { puestos++; mallasEnPuestos += mallas; }
        if (el.tipo === 'puerta_ciudad') puertas++;
        if (el.tipo === 'torre_campanario') campanarios++;
        if (el.tipo === 'plataforma' && el.props.estilo === 'toldo_rebote') toldos++;
        if (el.tipo === 'plataforma' && el.props.estilo === 'pasarela_tejado') pasarelas++;
      }
      j.camara.distBase = 8.4;
      j.camara.distActual = 8.4;
      j.camara.reiniciarA(j.estado);
      j.camara.ajustarAngulo(0.22, 0.11);
      return {
        casitas, piezas, puestos, puertas, campanarios, toldos, pasarelas,
        mallasEnCasas, mallasEnPuestos,
        avanceTxt: document.getElementById('hud-avance-txt')?.textContent,
        numPoderes: document.querySelectorAll('#hud-poderes .pill-poder').length
      };
    });
    console.log('Info Villa Canal 1-1:', infoAldea);
    if (infoAldea.casitas < 10 || infoAldea.puestos < 2 || infoAldea.puertas < 2 || infoAldea.campanarios < 1
      || infoAldea.toldos < 2 || infoAldea.pasarelas < 1 || infoAldea.mallasEnCasas < 10
      || infoAldea.mallasEnPuestos < 2 || !/^\d+%$/.test(infoAldea.avanceTxt || '')) {
      throw new Error(`Faltan elementos urbanos integrados en 1-1: ${JSON.stringify(infoAldea)}`);
    }
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'pueblo_canal_puentes.png') });
    console.log('Captura: pueblo_canal_puentes.png');

    // Captura 2: Lago del salto con embarcadero de madera, reflejos Fresnel y destello solar en el agua
    await situarEnTramo(page, 'lago_salto', -0.4, 0.3);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_lago_muelle_potenciadores.png') });
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'dorada_agua_reflejos.png') });
    console.log('Captura: dorada_agua_reflejos.png');

    // Captura Cumbre viva con aldeanos celebrando junto al arco de meta en Hora Dorada
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      const E = window.Escenario;
      const eje = j.esc.juego.eje;
      const trC = j.esc.juego.tramos[j.esc.juego.tramos.length - 1];
      const sObj = trC.s0 + (trC.s1 - trC.s0) * 0.32;
      let q = eje[eje.length - 1];
      for (const p of eje) { if (p.s >= sObj) { q = p; break; } }
      j.estado.x = q.x; j.estado.z = q.z;
      j.estado.y = E.alturaEn(j.esc, q.x, q.z) + 0.05;
      j.estado.yaw = Math.atan2(q.tx, q.tz);
      j.camara.distBase = 7.6;
      j.camara.distActual = 7.6;
      j.camara.reiniciarA(j.estado);
      j.camara.ajustarAngulo(0.22, 0.07);
    });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'dorada_cumbre_aldeanos.png') });
    console.log('Captura: dorada_cumbre_aldeanos.png');

    // Captura 3: Fase 2-3 (Otoño · Burgo de Tejados y Foso) subido en las galerías y pasarelas aéreas hacia el campanario
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-3', { contrarreloj: false }); });
    await page.waitForTimeout(1800);
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      const trA = j.esc.juego.tramos.find(t => t.tipo === 'aldea');
      const wp = trA && trA.rutaPrincipal && trA.rutaPrincipal[1];
      if (wp) {
        const plB = j.colisiones.plataformas.find(p => p.id === wp.id);
        if (plB) {
          j.estado.x = plB.x; j.estado.z = plB.z; j.estado.y = plB.yTop + 0.04;
          j.estado.enSuelo = true; j.estado.enPlataforma = plB;
          j.camara.distBase = 8.2; j.camara.distActual = 8.2;
          j.camara.reiniciarA(j.estado);
          j.camara.ajustarAngulo(-0.24, 0.10);
        }
      }
    });
    await page.waitForTimeout(1100);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'pueblo_tejados_campanario.png') });
    console.log('Captura: pueblo_tejados_campanario.png');

    // Captura 3B: Fase 3-1 (Desierto · Kasbah Escalonada de 3 Terrazas y Patios)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('3-1', { contrarreloj: false }); });
    await page.waitForTimeout(1600);
    await situarEnTramo(page, 'aldea', 11.5, -0.22);
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.camara.distBase = 8.6; j.camara.distActual = 8.6;
      j.camara.ajustarAngulo(-0.18, 0.09);
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'pueblo_alcazaba_terrazas.png') });
    console.log('Captura: pueblo_alcazaba_terrazas.png');

    // Captura 4: Fase 1-2 en modo Contrarreloj frente a molinos empedrados + arcos detallados
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-2', { contrarreloj: true }); });
    await page.waitForTimeout(1200);
    const infoContra = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const arosVisibles = (j.colisiones.arosTiempo || []).filter(a => {
        const o = j.escena3d.objetos.get(a.id);
        return o && o.visible;
      }).length;
      return {
        modoContra: j.estado.modoContrarreloj,
        tiempoRestante: j.estado.tiempoRestante,
        arosVisibles
      };
    });
    console.log('Info Contrarreloj 1-2:', infoContra);
    if (!infoContra.modoContra || infoContra.arosVisibles < 3) {
      throw new Error(`Contrarreloj mal inicializado en 1-2: ${JSON.stringify(infoContra)}`);
    }
    await situarEnTramo(page, 'molinos', -0.5, 0.34);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_molinos_arcos.png') });
    console.log('Captura: mejora_molinos_arcos.png');

    // Captura Plataformas Móviles + Carriles Guía 3D + Doble Salto en Fase 1-2
    await situarEnTramo(page, 'moviles', -1.2, 0.24);
    const infoMoviles = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const carriles = j.esc.elementos.filter(e => e.tipo === 'carril_movil').length;
      const plM = j.colisiones.plataformas.find(p => p.movil);
      if (plM) {
        j.estado.x = plM.x;
        j.estado.z = plM.z;
        j.estado.y = plM.yTop + 1.35;
        j.estado.enSuelo = false;
        j.estado.vy = 5.5;
        j.estado.tGiroDobleSalto = 0.22;
        j.camara.distBase = 6.2;
        j.camara.distActual = 6.2;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.28, 0.14);
      }
      return { carriles };
    });
    console.log('Info Móviles y Carriles 1-2:', infoMoviles);
    if (infoMoviles.carriles < 2) {
      throw new Error(`Faltan carriles guía 3D en plataformas móviles: ${JSON.stringify(infoMoviles)}`);
    }
    await page.waitForTimeout(120);
    const infoBloqueA = await page.evaluate(() => {
      const j = window.__JUEGO__;
      return {
        temaMusical: j.sonido?.temaActual,
        musicaActiva: j.sonido?.musicaActiva,
        anilloVisible: !!j.personaje?.anilloAterrizaje?.visible,
        flechaVisible: !!j.personaje?.flechaGuia?.visible,
        escudoEnEscena: !!j.personaje?.burbujaEscudo?.parent,
        brujulaTransform: document.getElementById('hud-brujula')?.style?.transform || ''
      };
    });
    console.log('Info Bloque A (1-2 en aire):', infoBloqueA);
    if (infoBloqueA.temaMusical !== 'templado' || !infoBloqueA.musicaActiva
      || !infoBloqueA.anilloVisible || !infoBloqueA.flechaVisible
      || !infoBloqueA.escudoEnEscena || !infoBloqueA.brujulaTransform.includes('rotate(')) {
      throw new Error(`Fallo en validación del Bloque A: ${JSON.stringify(infoBloqueA)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'dorada_moviles_doblesalto.png') });
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque_a_anillo_brujula.png') });
    console.log('Captura: bloque_a_anillo_brujula.png');

    // Captura 5 y 6: Mundo 5 Volcán aclarado + verificar cambio automático de tema musical a 'volcanico'
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('5-2', { contrarreloj: false }); });
    await page.waitForTimeout(1500);
    const temaVolcan = await page.evaluate(() => window.__JUEGO__.sonido?.temaActual);
    if (temaVolcan !== 'volcanico') {
      throw new Error(`El tema musical no cambió a 'volcanico' en 5-2: ${temaVolcan}`);
    }
    const infoVolcan = await page.evaluate(() => ({
      bioma: window.__JUEGO__.esc?.terreno?.bioma,
      hora: window.__JUEGO__.esc?.ambiente?.hora,
      exp: window.__JUEGO__.escena3d?.renderer?.toneMappingExposure,
      solInt: window.__JUEGO__.escena3d?.sol?.intensity,
      hemiInt: window.__JUEGO__.escena3d?.hemi?.intensity
    }));
    console.log('Info Volcán 5-2:', infoVolcan);
    if (infoVolcan.bioma !== 'volcanico' || !(infoVolcan.exp > 0.6)) {
      throw new Error(`Iluminación insuficiente en Volcán: ${JSON.stringify(infoVolcan)}`);
    }
    await situarEnTramo(page, 'lago_salto', -0.4, 0.32);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_volcan_lava.png') });
    console.log('Captura: mejora_volcan_lava.png');

    // Captura Bloque B (2): Criatura de magma + géiser volcánico en erupción en Fase 5-1
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('5-1', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      const gs = j.colisiones.geiseres && j.colisiones.geiseres[0];
      if (gs) {
        j.colisiones.tiempoPlataformas = gs.periodo * 0.85 - gs.fase + gs.periodo * 4;
        j.estado.x = gs.x - 3.6;
        j.estado.z = gs.z - 3.6;
        j.estado.y = gs.yBase + 0.1;
        j.estado.yaw = Math.atan2(gs.x - j.estado.x, gs.z - j.estado.z);
        j.camara.distBase = 7.2;
        j.camara.distActual = 7.2;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.18, 0.06);
      }
    });
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque_b_volcan_peligros.png') });
    console.log('Captura: bloque_b_volcan_peligros.png');

    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('5-3', { contrarreloj: false }); });
    await page.waitForTimeout(1600);
    await situarEnTramo(page, 'aldea', 6.5, 0.34);
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_volcan_aldea.png') });
    console.log('Captura: mejora_volcan_aldea.png');

    // Captura 7: Pantalla generador de fases aleatorias (desde Inicio) + 3 recorridos radicalmente distintos
    await page.evaluate(() => { window.__JUEGO__.mostrarPantalla('inicio'); });
    await page.waitForSelector('#pantalla-inicio:not([hidden])');
    await page.click('#btn-abrir-aleatoria');
    await page.waitForSelector('#pantalla-aleatoria:not([hidden])');
    const numTipos = await page.locator('#rejilla-tipos-aleatoria .tarjeta-tipo-aleatoria').count();
    const numRecorridos = await page.locator('#sel-rand-recorrido option').count();
    console.log('Tipos y recorridos en UI:', { numTipos, numRecorridos });
    if (numTipos !== 7 || numRecorridos !== 7) {
      throw new Error(`Opciones de UI aleatoria inesperadas: ${JSON.stringify({ numTipos, numRecorridos })}`);
    }
    await page.click('.tarjeta-tipo-aleatoria[data-tipo-id="acuatica"]');
    await page.selectOption('#sel-rand-recorrido', 'islas');
    await page.selectOption('#sel-rand-mundo', 'nieve');
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_generador_aleatorio.png') });
    console.log('Captura: mejora_generador_aleatorio.png');

    // Recorrido A (Nieve · Archipiélago sobre el mar helado)
    await page.click('#btn-rand-jugar');
    await page.waitForSelector('#hud:not([hidden])');
    await page.waitForTimeout(1500);
    const infoIslasNieve = await page.evaluate(() => ({
      aleatoria: !!window.__JUEGO__.faseActual?.aleatoria,
      entorno: window.__JUEGO__.esc?.juego?.entorno,
      trazado: window.__JUEGO__.esc?.juego?.trazado,
      aguaActiva: !!window.__JUEGO__.esc?.terreno?.agua?.activa,
      jugable: !!window.__JUEGO__.esc?.juego?.jugable,
      hudFase: document.getElementById('hud-fase')?.textContent
    }));
    console.log('Info Aleatoria A (Nieve Islas):', infoIslasNieve);
    if (!infoIslasNieve.aleatoria || !infoIslasNieve.jugable || infoIslasNieve.entorno !== 'islas' || !infoIslasNieve.aguaActiva) {
      throw new Error(`Fase aleatoria de islas inválida: ${JSON.stringify(infoIslasNieve)}`);
    }
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.camara.distBase = 9.5;
      j.camara.distActual = 9.5;
      j.camara.ajustarAngulo(0.28, 0.14);
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'aleatoria_nieve_islas_mar.png') });
    console.log('Captura: aleatoria_nieve_islas_mar.png');

    // Recorrido B (MISMO bioma Nieve · Desfiladero Profundo en Herradura con slalom/tobogán)
    await page.evaluate(() => {
      window.__JUEGO__.generarYJugarAleatoria({
        tipoId: 'velocidad',
        recorridoId: 'canon',
        mundoId: 'nieve',
        dificultadId: 'media',
        longitudId: 'estandar',
        semilla: 51420
      });
    });
    await page.waitForTimeout(1500);
    const infoCanonNieve = await page.evaluate(() => ({
      entorno: window.__JUEGO__.esc?.juego?.entorno,
      trazado: window.__JUEGO__.esc?.juego?.trazado,
      jugable: !!window.__JUEGO__.esc?.juego?.jugable,
      hudFase: document.getElementById('hud-fase')?.textContent
    }));
    console.log('Info Aleatoria B (Nieve Cañón):', infoCanonNieve);
    if (!infoCanonNieve.jugable || infoCanonNieve.entorno !== 'canon') {
      throw new Error(`Fase aleatoria de cañón inválida: ${JSON.stringify(infoCanonNieve)}`);
    }
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.camara.distBase = 9.2;
      j.camara.distActual = 9.2;
      j.camara.ajustarAngulo(-0.22, 0.10);
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'aleatoria_nieve_canon_curva.png') });
    console.log('Captura: aleatoria_nieve_canon_curva.png');

    // Recorrido C (Volcán · Archipiélago sobre Mar de Lava en Gran Herradura)
    await page.evaluate(() => {
      window.__JUEGO__.generarYJugarAleatoria({
        tipoId: 'acrobatica',
        recorridoId: 'islas',
        mundoId: 'volcan',
        dificultadId: 'dificil',
        longitudId: 'estandar',
        semilla: 88412
      });
    });
    await page.waitForTimeout(1500);
    const infoIslasVolcan = await page.evaluate(() => ({
      entorno: window.__JUEGO__.esc?.juego?.entorno,
      trazado: window.__JUEGO__.esc?.juego?.trazado,
      aguaActiva: !!window.__JUEGO__.esc?.terreno?.agua?.activa,
      jugable: !!window.__JUEGO__.esc?.juego?.jugable
    }));
    console.log('Info Aleatoria C (Volcán Islas Lava):', infoIslasVolcan);
    if (!infoIslasVolcan.jugable || !infoIslasVolcan.aguaActiva) {
      throw new Error(`Fase aleatoria islas volcán inválida: ${JSON.stringify(infoIslasVolcan)}`);
    }
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.camara.distBase = 9.6;
      j.camara.distActual = 9.6;
      j.camara.ajustarAngulo(0.32, 0.15);
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'aleatoria_volcan_islas_lava.png') });
    console.log('Captura: aleatoria_volcan_islas_lava.png');

    // Bloque C (1): Desafío final de Mundo 1-5 con personaje desbloqueable 'Astro · Autómata' y corona dorada ('campeon_oro')
    await page.evaluate(async () => {
      const j = window.__JUEGO__;
      await j.cambiarPersonaje('automa_solar');
      await j.cambiarTraje('campeon_oro');
      j.cargarFasePorId('1-5', { contrarreloj: false });
    });
    await page.waitForTimeout(1600);
    const infoDesafio = await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.estado.y += 1.1;
      j.estado.enSuelo = false;
      j.estado.vy = 4.5;
      j.camara.distBase = 6.2;
      j.camara.distActual = 6.2;
      j.camara.reiniciarA(j.estado);
      j.camara.ajustarAngulo(2.55, 0.08);
      return {
        faseId: j.faseActual?.id,
        esDesafio: !!j.faseActual?.esDesafio,
        entorno: j.esc?.juego?.entorno,
        trazado: j.esc?.juego?.trazado,
        personajeId: j.personaje?.personajeId,
        trajeId: j.personaje?.trajeId
      };
    });
    console.log('Info Bloque C (Desafío 1-5 + Astro):', infoDesafio);
    if (infoDesafio.faseId !== '1-5' || !infoDesafio.esDesafio || infoDesafio.personajeId !== 'automa_solar' || infoDesafio.trajeId !== 'campeon_oro') {
      throw new Error(`Fallo en validación Desafío 1-5 / Astro: ${JSON.stringify(infoDesafio)}`);
    }
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque_c_desafio_mundo.png') });
    console.log('Captura: bloque_c_desafio_mundo.png');

    // Bloque C (2): Modo ayuda + Fantasma guía «Ver cómo cruzar» con silueta holográfica y balizas de salto en 1-3
    await page.evaluate(async () => {
      const j = window.__JUEGO__;
      await j.cambiarPersonaje('mascota');
      await j.cambiarTraje('esmeralda');
      j.cargarFasePorId('1-3', { contrarreloj: false });
    });
    await page.waitForTimeout(1400);
    await situarEnTramo(page, 'rio', -2.6, 0.16);
    const infoFantasma = await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.setModoAyuda(true);
      const ok = j.activarFantasmaGuia();
      return {
        ok,
        fantasmaActivo: !!j.fantasma?.activo,
        migas: j.fantasma?.grupoMigas?.children?.length || 0,
        modoAyuda: !!j.estado?.modoAyuda,
        tieneEscudo: !!j.estado?.poderes?.escudo
      };
    });
    await page.waitForTimeout(650);
    console.log('Info Bloque C (Fantasma + Modo Ayuda):', infoFantasma);
    if (!infoFantasma.ok || !infoFantasma.fantasmaActivo || infoFantasma.migas < 4 || !infoFantasma.modoAyuda || !infoFantasma.tieneEscudo) {
      throw new Error(`Fallo en Fantasma Guía / Modo Ayuda: ${JSON.stringify(infoFantasma)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque_c_fantasma_ayuda.png') });
    console.log('Captura: bloque_c_fantasma_ayuda.png');

    // Bloque C (3): Selector visual de Personajes (6) y Ropa desbloqueable (5)
    await page.click('#btn-hud-personaje');
    await page.waitForSelector('#modal-personajes:not([hidden])');
    await page.waitForTimeout(250);
    const infoModalRopa = await page.evaluate(() => ({
      numPersonajes: document.querySelectorAll('#lista-personajes .tarjeta-personaje').length,
      numTrajes: document.querySelectorAll('#lista-trajes .tarjeta-traje').length
    }));
    console.log('Info Modal Personajes y Ropa:', infoModalRopa);
    if (infoModalRopa.numPersonajes !== 6 || infoModalRopa.numTrajes !== 5) {
      throw new Error(`Modal Personajes/Ropa incompleto: ${JSON.stringify(infoModalRopa)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque_c_personajes_ropa.png') });
    console.log('Captura: bloque_c_personajes_ropa.png');
    await page.click('#btn-cerrar-personajes');
    await page.evaluate(() => { window.__JUEGO__.setModoAyuda(false); });

    // Mejora Enemigos, Cuevas, Géiser Burbujeante y Cámara de Impacto (Zoom K.O.)
    // 1) Cueva rocosa emisora con bola saliendo de la garganta oscura en rampa + jabalí/criaturas con skills
    await page.evaluate(async () => {
      const j = window.__JUEGO__;
      await j.cambiarTraje('clasico');
      // Buscar una fase con roca_rodante y cueva_roca (p. ej. 1-1 tiene rampa final o 2-1)
      let idConCueva = '1-1';
      for (const m of j.MUNDOS) {
        for (const f of m.fases) {
          const escTmp = window.Escenario.crear({
            plantilla: 'plataformas', semilla: f.semilla, bioma: m.bioma, dificultad: f.dificultad,
            ancho: f.ancho, factorSalto: f.factorSalto, intro: f.intro, bloques: f.bloques, final: f.final,
            trazado: f.trazado, entorno: f.entorno
          });
          if (escTmp.elementos.some(e => e.tipo === 'cueva_roca') && escTmp.elementos.some(e => e.tipo === 'trampa_pinchos')) {
            idConCueva = f.id;
            break;
          }
        }
        if (idConCueva !== '1-1') break;
      }
      j.cargarFasePorId(idConCueva, { contrarreloj: false });
    });
    await page.waitForTimeout(1400);
    const infoCueva = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const E = window.Escenario;
      const rr = j.colisiones.rocasRodantes && j.colisiones.rocasRodantes[0];
      const cueva = j.esc.elementos.find(e => e.tipo === 'cueva_roca');
      if (rr && cueva) {
        const sgDir = rr.sFin < rr.sIni ? -1 : 1;
        const distT = Math.max(4, Math.abs((rr.sIni - sgDir * 0.9) - rr.sFin));
        const durRodar = distT / rr.vel;
        const ciclo = durRodar + 0.95;
        j.colisiones.tiempoPlataformas = durRodar * 0.16 - rr.fase * ciclo + ciclo * 3;
        const rad = (cueva.rotY || 0) * Math.PI / 180;
        const fx = Math.sin(rad), fz = Math.cos(rad);
        j.estado.x = cueva.x + fx * 6.2 - fz * 1.4;
        j.estado.z = cueva.z + fz * 6.2 + fx * 1.4;
        j.estado.y = E.alturaEn(j.esc, j.estado.x, j.estado.z) + 0.05;
        j.estado.tInvulnGolpe = 5;
        j.estado.yaw = Math.atan2(cueva.x - j.estado.x, cueva.z - j.estado.z);
        j.camara.distBase = 6.8;
        j.camara.distActual = 6.8;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.12, 0.04);
      }
      return {
        tieneCueva: !!cueva,
        tieneZanja: j.esc.elementos.some(e => e.tipo === 'zanja_roca'),
        mallaCueva: !!(cueva && j.escena3d.objetos.get(cueva.id))
      };
    });
    await page.waitForTimeout(140);
    console.log('Info Cueva de Roca:', infoCueva);
    if (!infoCueva.tieneCueva || !infoCueva.tieneZanja || !infoCueva.mallaCueva) {
      throw new Error(`Fallo en validación de cueva/zanja de roca: ${JSON.stringify(infoCueva)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'enemigos_cueva_roca.png') });
    console.log('Captura: enemigos_cueva_roca.png');

    // 2) Cámara de impacto (Zoom + FOV 46° + estrellas de mareo) al pincharse en trampa_pinchos
    const infoImpactoPinchos = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const trp = j.colisiones.trampasPinchos && j.colisiones.trampasPinchos[0];
      if (!trp) return { tieneTrampa: false };
      j.colisiones.tiempoPlataformas = trp.periodo * 0.80 - trp.fase + trp.periodo * 3;
      j.estado.poderes.escudo = false;
      j.estado.tInvulnGolpe = 0;
      j.estado.derrota = null;
      j.estado.x = trp.x;
      j.estado.z = trp.z;
      j.estado.y = trp.yBase + 0.05;
      j.estado.enSuelo = true;
      j.camara.distBase = 7.4;
      j.camara.distActual = 7.4;
      j.camara.reiniciarA(j.estado);
      return { tieneTrampa: true };
    });
    await page.waitForTimeout(260);
    const estadoZoom = await page.evaluate(() => {
      const j = window.__JUEGO__;
      return {
        enDerrota: !!j.estado?.derrota,
        modoDerrota: j.estado?.derrota?.tipo || null,
        haloMareoVisible: !!j.personaje?.haloMareo?.visible,
        distCam: j.camara?.distActual || 99,
        fovCam: j.camara?.camera?.fov || 60
      };
    });
    console.log('Info Cámara Impacto Pinchazo:', Object.assign(infoImpactoPinchos, estadoZoom));
    if (!infoImpactoPinchos.tieneTrampa || !estadoZoom.enDerrota || estadoZoom.modoDerrota !== 'pinchazo'
      || !estadoZoom.haloMareoVisible || !(estadoZoom.distCam < 5.6) || !(estadoZoom.fovCam < 55)) {
      throw new Error(`Fallo en cámara de impacto / pinchazo: ${JSON.stringify(estadoZoom)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'impacto_zoom_pinchazo.png') });
    console.log('Captura: impacto_zoom_pinchazo.png');

    // 3) Cráter esculpido de géiser en ebullición furiosa (burbujas 3D + aros de espuma) en Fase 5-1
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('5-1', { contrarreloj: false }); });
    await page.waitForTimeout(1200);
    const infoGeiserBurbujas = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const gs = j.colisiones.geiseres && j.colisiones.geiseres[0];
      let numBurbujas = 0;
      if (gs) {
        // Fase de aviso (ebullición intensa con burbujas grandes estallando antes del chorro)
        j.colisiones.tiempoPlataformas = gs.periodo * 0.64 - gs.fase + gs.periodo * 4;
        j.estado.x = gs.x - 2.5;
        j.estado.z = gs.z - 2.5;
        j.estado.y = gs.yBase + 0.06;
        j.estado.tInvulnGolpe = 5;
        j.estado.yaw = Math.atan2(gs.x - j.estado.x, gs.z - j.estado.z);
        j.camara.distBase = 5.2;
        j.camara.distActual = 5.2;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.22, 0.14);
        const objG = j.escena3d.objetos.get(gs.id);
        const ud = objG?.children[0]?.userData || objG?.userData;
        numBurbujas = (ud?.burbujasPozaGeiser || []).length;
      }
      return { numBurbujas };
    });
    await page.waitForTimeout(140);
    console.log('Info Géiser Burbujeante:', infoGeiserBurbujas);
    if (infoGeiserBurbujas.numBurbujas < 6) {
      throw new Error(`Faltan burbujas 3D en poza del géiser: ${JSON.stringify(infoGeiserBurbujas)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'geiser_burbujeante_crater.png') });
    console.log('Captura: geiser_burbujeante_crater.png');

    // 4) Texturas reales PBR en salida, checkpoint y meta + cueva transitable, cascada animada y cornisa estrecha con balancines
    // 4a) Inspeccionar mallas PBR en Inicio / Checkpoint / Meta de 1-4 (que incluye cueva)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-4', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    const infoTexturasPBR = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const comprobarConMapas = (tipo) => {
        const el = j.esc.elementos.find(e => e.tipo === tipo);
        const obj = el && j.escena3d.objetos.get(el.id);
        let conDif = 0, conNorm = 0;
        if (obj) {
          obj.traverse(o => {
            if (!o.isMesh) return;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              if (m && m.map) conDif++;
              if (m && m.normalMap) conNorm++;
            }
          });
        }
        return { encontrado: !!obj, conDif, conNorm };
      };
      const ini = j.colisiones.inicio;
      j.estado.x = ini.x; j.estado.z = ini.z + 3.8;
      j.estado.y = window.Escenario.alturaEn(j.esc, j.estado.x, j.estado.z) + 0.05;
      j.estado.yaw = Math.PI; // mirar de frente al pórtico real de salida
      j.camara.distBase = 6.5;
      j.camara.distActual = 6.5;
      j.camara.reiniciarA(j.estado);
      j.camara.ajustarAngulo(0.24, -0.04);
      return {
        inicio: comprobarConMapas('inicio'),
        checkpoint: comprobarConMapas('checkpoint'),
        meta: comprobarConMapas('meta')
      };
    });
    await page.waitForTimeout(450);
    console.log('Info Texturas PBR Hitos:', infoTexturasPBR);
    for (const clave of ['inicio', 'checkpoint', 'meta']) {
      if (!infoTexturasPBR[clave].encontrado || infoTexturasPBR[clave].conDif < 1 || infoTexturasPBR[clave].conNorm < 1) {
        throw new Error(`Faltan texturas PBR en elemento '${clave}': ${JSON.stringify(infoTexturasPBR)}`);
      }
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'texturas_reales_elementos.png') });
    console.log('Captura: texturas_reales_elementos.png');

    // 4b) Dentro de la cueva transitable en 4-1 (cámara adaptada sin obstrucción de techo + cristales + pinchos)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('4-1', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    await situarEnTramo(page, 'cueva', 0, 0.20);
    await page.waitForTimeout(350);
    const infoDentroCueva = await page.evaluate(() => ({
      enCueva: !!window.__JUEGO__.estado?.enCueva,
      distCam: window.__JUEGO__.camara?.distActual || 99,
      numTuneles: window.__JUEGO__.esc.elementos.filter(e => e.tipo === 'tunel_cueva').length
    }));
    console.log('Info Cueva Transitable 4-1:', infoDentroCueva);
    if (!infoDentroCueva.enCueva || infoDentroCueva.numTuneles < 3 || infoDentroCueva.distCam > 6.5) {
      throw new Error(`Fallo en cueva transitable 4-1: ${JSON.stringify(infoDentroCueva)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'cueva_transitable.png') });
    console.log('Captura: cueva_transitable.png');

    // 4c) Paso por cascada animada en 1-3 (piedras húmedas, viga balancín y cortina 3D con espuma)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-3', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      const trC = j.esc.juego.tramos.find(t => t.tipo === 'cascada');
      const pl0 = trC && j.colisiones.plataformas.find(p => Math.abs(p.x - j.esc.juego.eje[0].x) >= 0 && trC.pl.some(q => Math.abs((trC.s0 + q.s) - (j.esc.juego.plataformas.find(pr => pr.id === p.id)?.s ?? -999)) < 0.1));
      if (pl0) {
        j.estado.x = pl0.x; j.estado.z = pl0.z; j.estado.y = pl0.yTop + 0.05;
        j.estado.enSuelo = true; j.estado.enPlataforma = pl0;
        const casc = j.esc.elementos.find(e => e.tipo === 'cortina_cascada');
        j.estado.yaw = casc ? Math.atan2(casc.x - j.estado.x, casc.z - j.estado.z) : 0;
        j.camara.distBase = 8.4; j.camara.distActual = 8.4;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.28, 0.06);
      }
    });
    await page.waitForTimeout(350);
    const infoCascada = await page.evaluate(() => ({
      tieneCortina: window.__JUEGO__.esc.elementos.some(e => e.tipo === 'cortina_cascada')
    }));
    if (!infoCascada.tieneCortina) throw new Error('Falta cortina_cascada en 1-3');
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'cascada_cruce.png') });
    console.log('Captura: cascada_cruce.png');

    // 4d) Zona estrecha de cornisas con balancín inclinado y péndulo en 2-1
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-1', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      const trC = j.esc.juego.tramos.find(t => t.tipo === 'cornisa');
      const plB = j.colisiones.plataformas.find(p => p.balancin && trC && j.esc.juego.plataformas.some(pr => pr.id === p.id && pr.tipoTramo === 'cornisa'));
      if (plB) {
        plB.balancin.angActual = 0.24;
        j.estado.x = plB.x + plB.semiancho * 0.45 * plB.cos;
        j.estado.z = plB.z - plB.semiancho * 0.45 * plB.sin;
        j.estado.y = plB.yTop + 0.05;
        j.estado.enSuelo = true; j.estado.enPlataforma = plB;
        j.camara.distBase = 8.2; j.camara.distActual = 8.2;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(-0.34, 0.14);
      }
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'cornisa_estrecha_peligros.png') });
    console.log('Captura: cornisa_estrecha_peligros.png');

    // 4e) Paso por muralla almenada con torreones en 1-4 (comprobar PBR en torre_castillo y rastrillo_castillo)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-4', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    const infoMuralla = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const trM = j.esc.juego.tramos.find(t => t.tipo === 'muralla');
      const platM = j.colisiones.plataformas.find(p => p.estilo === 'muralla_adarve');
      if (platM) {
        j.estado.x = platM.x; j.estado.z = platM.z; j.estado.y = platM.yTop + 0.05;
        j.estado.enSuelo = true; j.estado.enPlataforma = platM;
        j.camara.distBase = 8.4; j.camara.distActual = 8.4;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.28, 0.10);
      }
      const elTor = j.esc.elementos.find(e => e.tipo === 'torre_castillo');
      const objTor = elTor && j.escena3d.objetos.get(elTor.id);
      let torConPBR = false;
      if (objTor) objTor.traverse(o => { if (o.isMesh && o.material?.map && o.material?.normalMap) torConPBR = true; });
      return { tieneMuralla: !!trM, torConPBR };
    });
    await page.waitForTimeout(300);
    console.log('Info Muralla 1-4:', infoMuralla);
    if (!infoMuralla.tieneMuralla || !infoMuralla.torConPBR) {
      throw new Error(`Fallo en muralla/torre PBR en 1-4: ${JSON.stringify(infoMuralla)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'paso_muralla_almenas.png') });
    console.log('Captura: paso_muralla_almenas.png');

    // 4f) Castillo otoñal con puente levadizo, foso y rastrillo del portón en 2-2
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-2', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    const infoCastillo = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const trC = j.esc.juego.tramos.find(t => t.tipo === 'castillo');
      const puente = j.colisiones.plataformas.find(p => p.estilo === 'puente_levadizo');
      const rast = j.colisiones.rastrillos && j.colisiones.rastrillos[0];
      if (puente) {
        j.estado.x = puente.x; j.estado.z = puente.z; j.estado.y = puente.yTop + 0.05;
        j.estado.enSuelo = true; j.estado.enPlataforma = puente;
        if (rast) {
          j.colisiones.tiempoPlataformas = rast.periodo * 0.2 - rast.fase + rast.periodo * 3;
          j.estado.yaw = Math.atan2(rast.x - j.estado.x, rast.z - j.estado.z);
        }
        j.camara.distBase = 8.4; j.camara.distActual = 8.4;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(-0.22, 0.08);
      }
      const elRas = j.esc.elementos.find(e => e.tipo === 'rastrillo_castillo');
      const objRas = elRas && j.escena3d.objetos.get(elRas.id);
      let rasConPBR = false;
      if (objRas) objRas.traverse(o => { if (o.isMesh && o.material?.map && o.material?.normalMap) rasConPBR = true; });
      return { tieneCastillo: !!trC, tieneRastrillo: !!rast, rasConPBR };
    });
    await page.waitForTimeout(300);
    console.log('Info Castillo 2-2:', infoCastillo);
    if (!infoCastillo.tieneCastillo || !infoCastillo.tieneRastrillo || !infoCastillo.rasConPBR) {
      throw new Error(`Fallo en castillo/rastrillo PBR en 2-2: ${JSON.stringify(infoCastillo)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'castillo_foso_rastrillo.png') });
    console.log('Captura: castillo_foso_rastrillo.png');

    // 4g) Cerezos y almendros en flor con corteza PBR sakura_bark en Valle Verde (1-1)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-1', { contrarreloj: false }); });
    await page.waitForTimeout(1600);
    const infoFlor = await page.evaluate(async () => {
      const j = window.__JUEGO__;
      const veg = j.escena3d.vegetacion;
      const [spCer, spAlm] = await Promise.all([veg.especie('cerezo_flor'), veg.especie('almendro_flor')]);
      const qIni = j.esc.juego.eje[Math.min(4, j.esc.juego.eje.length - 1)] || { x: 0, z: 0, tx: 0, tz: 1 };
      const arbolesCer = j.esc.elementos.filter(e => e.tipo === 'arbol' && e.props?.especie === 'cerezo_flor');
      const cer = arbolesCer.sort((a, b) => Math.hypot(a.x - qIni.x, a.z - qIni.z) - Math.hypot(b.x - qIni.x, b.z - qIni.z))[0];
      const arbolesAlm = j.esc.elementos.filter(e => e.tipo === 'arbol' && e.props?.especie === 'almendro_flor');
      const alm = arbolesAlm.sort((a, b) => Math.hypot(a.x - qIni.x, a.z - qIni.z) - Math.hypot(b.x - qIni.x, b.z - qIni.z))[0];
      const q3 = j.esc.juego.eje[Math.min(1, j.esc.juego.eje.length - 1)];
      if (q3 && cer) {
        j.estado.x = q3.x; j.estado.z = q3.z;
        j.estado.y = Escenario.alturaEn(j.esc, q3.x, q3.z) + 0.04;
        j.estado.enSuelo = true;
        j.estado.yaw = Math.atan2(cer.x - q3.x, cer.z - q3.z);
        j.camara.distBase = 8.8; j.camara.distActual = 8.8;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0, -0.06);
      }
      const trC = spCer.cerca[0][1], coC = spCer.cerca[1][1], coA = spAlm.cerca[1][1];
      return {
        tieneCerezo: !!cer,
        tieneAlmendro: !!alm,
        troncoPBR: !!(trC?.map && trC?.normalMap && trC?.roughnessMap && trC.map.flipY === false),
        copaCerezoFlipOk: !!(coC?.map && coC.map.flipY === false),
        copaAlmendroFlipOk: !!(coA?.map && coA.map.flipY === false)
      };
    });
    await page.waitForTimeout(500);
    console.log('Info Cerezos y Almendros 1-1:', infoFlor);
    if (!infoFlor.tieneCerezo || !infoFlor.tieneAlmendro || !infoFlor.troncoPBR || !infoFlor.copaCerezoFlipOk || !infoFlor.copaAlmendroFlipOk) {
      throw new Error(`Fallo en cerezos/almendros en flor: ${JSON.stringify(infoFlor)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'cerezos_almendros_flor.png') });
    console.log('Captura: cerezos_almendros_flor.png');

    // 4h) Mecanismo activado en 2-2 manteniendo abierto el rastrillo con brillo esmeralda
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-2', { contrarreloj: false }); });
    await page.waitForTimeout(1300);
    const infoMec = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const mec = j.colisiones.mecanismos.find(m => m.efecto === 'abrir_rastrillo') || j.colisiones.mecanismos[0];
      const pla = j.colisiones.mecanismos.find(m => m.efecto === 'desactivar_pinchos' && Math.hypot(m.x - mec.x, m.z - mec.z) < 20);
      const ras = j.colisiones.rastrillos && j.colisiones.rastrillos[0];
      if (mec && ras) {
        mec.tActivo = mec.duracion;
        if (pla) pla.tActivo = pla.duracion;
        j.colisiones.tiempoPlataformas = ras.periodo * 0.78 - ras.fase + ras.periodo * 3;
        const dx = mec.x - ras.x, dz = mec.z - ras.z, n = Math.hypot(dx, dz) || 1;
        j.estado.x = mec.x + (dx / n) * 2.2;
        j.estado.z = mec.z + (dz / n) * 2.2;
        j.estado.y = mec.y + 0.05;
        j.estado.enSuelo = true;
        j.estado.yaw = Math.atan2(ras.x - j.estado.x, ras.z - j.estado.z);
        j.camara.distBase = 6.2; j.camara.distActual = 6.2;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(-0.18, 0.14);
      }
      return {
        numMecanismos: j.colisiones.mecanismos.length,
        activo: !!(mec && mec.tActivo > 0),
        rasAbierto: !!(ras && ras.estadoRastrillo === 'abierto')
      };
    });
    await page.waitForTimeout(280);
    console.log('Info Mecanismo 2-2:', infoMec);
    if (infoMec.numMecanismos < 2 || !infoMec.activo || !infoMec.rasAbierto) {
      throw new Error(`Fallo en mecanismos de 2-2: ${JSON.stringify(infoMec)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mecanismo_castillo_activo.png') });
    console.log('Captura: mecanismo_castillo_activo.png');

    // 4i) Guardián de bioma en Desafío 1-5 con barra #hud-jefe visible
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-5', { contrarreloj: false }); });
    await page.waitForTimeout(1300);
    const infoJefe = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const jf = j.colisiones.jefe;
      if (jf) {
        jf.despierto = true;
        jf.estado = 'aturdido';
        jf.tEstado = 3.0;
        j.estado.x = jf.x;
        j.estado.z = jf.z - 5.2;
        j.estado.y = Escenario.alturaEn(j.esc, j.estado.x, j.estado.z) + 0.05;
        j.estado.enSuelo = true;
        j.estado.yaw = Math.atan2(jf.x - j.estado.x, jf.z - j.estado.z);
        j.camara.distBase = 8.4; j.camara.distActual = 8.4;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.18, 0.06);
      }
      const objJ = jf && j.escena3d.objetos.get(jf.id);
      return {
        tieneJefe: !!jf,
        especie: jf?.especie,
        nombre: jf?.nombre,
        tieneMalla: !!objJ
      };
    });
    await page.waitForTimeout(320);
    const hudJefeVisible = await page.evaluate(() => !document.getElementById('hud-jefe').hidden);
    console.log('Info Guardián 1-5:', { ...infoJefe, hudJefeVisible });
    if (!infoJefe.tieneJefe || !infoJefe.tieneMalla || !hudJefeVisible) {
      throw new Error(`Fallo en guardián/HUD 1-5: ${JSON.stringify({ ...infoJefe, hudJefeVisible })}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'jefe_cumbre_desafio.png') });
    console.log('Captura: jefe_cumbre_desafio.png');

    // 4j) Bloque 2: Moneda grabada PBR, alfombra de pétalos y caché GLB en 1-1 + Fortaleza nevada 4-4
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-1', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    const infoBloque2 = await page.evaluate(async () => {
      const j = window.__JUEGO__;
      const veg = j.escena3d.vegetacion;
      await Promise.all([veg.especie('liquidambar'), veg.especie('cerezo_flor'), veg.especie('almendro_flor')]);
      const mon = j.colisiones.monedas[0];
      const objMon = mon && j.escena3d.objetos.get(mon.id);
      let monedaPBR = false;
      if (objMon) {
        objMon.traverse(o => { if (o.isMesh && o.material?.map && o.material?.bumpMap) monedaPBR = true; });
        j.estado.x = mon.x;
        j.estado.z = mon.z - 2.3;
        j.estado.y = Escenario.alturaEn(j.esc, j.estado.x, j.estado.z) + 0.05;
        j.estado.enSuelo = true;
        j.estado.yaw = 0;
        j.camara.distBase = 3.8; j.camara.distActual = 3.8;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.18, 0.08);
      }
      return {
        monedaPBR,
        cacheGltfSize: veg._cacheGltf?.size || 0,
        climaTipo: j.climaTipo
      };
    });
    await page.waitForTimeout(260);
    console.log('Info Bloque 2 (Moneda PBR + Clima + Caché GLB):', infoBloque2);
    if (!infoBloque2.monedaPBR || infoBloque2.cacheGltfSize < 1 || infoBloque2.climaTipo !== 'templado') {
      throw new Error(`Fallo en validación Bloque 2 (1-1): ${JSON.stringify(infoBloque2)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque2_moneda_y_petalos.png') });
    console.log('Captura: bloque2_moneda_y_petalos.png');

    // 4k) Castillo otoñal con poleas/cadenas en puente y antorchas vivas en 2-2 + Fortaleza nevada en 4-4
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-2', { contrarreloj: false }); });
    await page.waitForTimeout(1300);
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      const puente = j.colisiones.plataformas.find(p => p.estilo === 'puente_levadizo');
      const ras = j.colisiones.rastrillos && j.colisiones.rastrillos[0];
      if (puente && ras) {
        j.colisiones.tiempoPlataformas = ras.periodo * 0.2 - ras.fase + ras.periodo * 3;
        j.estado.x = puente.x; j.estado.z = puente.z;
        j.estado.y = puente.yTop + 0.05;
        j.estado.enSuelo = true; j.estado.enPlataforma = puente;
        j.estado.yaw = Math.atan2(ras.x - puente.x, ras.z - puente.z);
        j.camara.distBase = 9.0; j.camara.distActual = 9.0;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(-0.22, 0.06);
      }
    });
    await page.waitForTimeout(260);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque2_castillo_antorchas.png') });
    console.log('Captura: bloque2_castillo_antorchas.png');

    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('4-4', { contrarreloj: false }); });
    await page.waitForTimeout(1300);
    const infoNieveCast = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const puente = j.colisiones.plataformas.find(p => p.estilo === 'puente_levadizo' || p.estilo === 'muralla_adarve');
      if (puente) {
        j.estado.x = puente.x; j.estado.z = puente.z;
        j.estado.y = puente.yTop + 0.05;
        j.estado.enSuelo = true; j.estado.enPlataforma = puente;
        j.camara.distBase = 9.2; j.camara.distActual = 9.2;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.24, 0.08);
      }
      return { climaTipo: j.climaTipo, bioma: j.esc.terreno.bioma };
    });
    await page.waitForTimeout(280);
    console.log('Info Fortaleza Nevada 4-4:', infoNieveCast);
    if (infoNieveCast.climaTipo !== 'nevado') {
      throw new Error(`Clima nevado no activo en 4-4: ${JSON.stringify(infoNieveCast)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque2_fortaleza_nieve.png') });
    console.log('Captura: bloque2_fortaleza_nieve.png');

    // Bloque 3a: Gema secreta sobre el adarve alto en 2-2 (castillo)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-2', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    const infoGema = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const gemas = j.colisiones.gemasSecretas || [];
      const g = gemas[0];
      const muro = j.colisiones.plataformas.find(p => p.estilo === 'muralla_adarve' && Math.hypot(p.x - (g?.x || 0), p.z - (g?.z || 0)) < 10);
      if (g && muro) {
        // Colocar al jugador sobre el propio adarve mirando hacia la gema, con cámara despejada desde el patio
        j.estado.x = g.x + muro.sin * 2.8;
        j.estado.z = g.z + muro.cos * 2.8;
        j.estado.y = muro.yTop + 0.05;
        j.estado.vx = 0; j.estado.vy = 0; j.estado.vz = 0;
        j.estado.enSuelo = true;
        j.estado.enPlataforma = muro;
        j.estado.yaw = Math.atan2(g.x - j.estado.x, g.z - j.estado.z);
        j.camara.distBase = 6.2; j.camara.distActual = 6.2;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.42, 0.08);
      } else if (g) {
        j.estado.x = g.x + 2.4;
        j.estado.z = g.z - 2.0;
        j.estado.y = g.y - 1.1;
        j.estado.enSuelo = true;
        j.estado.yaw = Math.atan2(g.x - j.estado.x, g.z - j.estado.z);
        j.camara.distBase = 6.2; j.camara.distActual = 6.2;
        j.camara.reiniciarA(j.estado);
      }
      const objG = g && j.escena3d.objetos.get(g.id);
      return {
        numGemas: gemas.length,
        numJuegoGemas: (j.esc.juego.gemasSecretas || []).length,
        mallaVisible: !!(objG && objG.visible)
      };
    });
    await page.waitForTimeout(300);
    console.log('Info Gema Secreta 2-2:', infoGema);
    if (infoGema.numGemas < 1 || infoGema.numJuegoGemas < 1 || !infoGema.mallaVisible) {
      throw new Error(`Fallo gema secreta en 2-2: ${JSON.stringify(infoGema)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque3_gema_secreta.png') });
    console.log('Captura: bloque3_gema_secreta.png');

    // Bloque 3b: Fantasma dorado de récord propio en Contrarreloj (1-2) y audio ambiental seguro
    const infoFantRec = await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.cargarFasePorId('1-2', { contrarreloj: false });
      const ini = j.colisiones.inicio;
      const eje = j.esc.juego.eje || [];
      const p0 = eje[0] || ini;
      const tx = p0.tx || 0.7;
      const tz = p0.tz || 0.7;
      const muestras = [];
      for (let i = 0; i <= 30; i++) {
        const t = i * 0.1;
        const d = i * 0.42;
        muestras.push([t, ini.x + tx * d + 1.25, ini.y, ini.z + tz * d, Math.atan2(tx, tz)]);
      }
      j.progreso.guardarFantasmaRecord('1-2', 39.8, muestras);
      j.cargarFasePorId('1-2', { contrarreloj: true });
      j.estado.tiempoNivel = 0.6;
      j.fantasmaRecord.actualizar(0.6);
      j.sonido.actualizarAmbiente({ intensidadAgua: 0.7, enCueva: true, pausado: false, enMenu: false });
      j.sonido.chirridoRastrillo();
      j.sonido.gemaSecreta();
      j.camara.distBase = 7.6; j.camara.distActual = 7.6;
      j.camara.reiniciarA(j.estado);
      j.camara.ajustarAngulo(-0.32, 0.08);
      return {
        activo: !!j.fantasmaRecord?.activo,
        visible: !!j.fantasmaRecord?.personaje?.grupo?.visible,
        muestras: j.fantasmaRecord?.muestras?.length || 0
      };
    });
    await page.waitForTimeout(350);
    console.log('Info Fantasma Récord 1-2:', infoFantRec);
    if (!infoFantRec.activo || !infoFantRec.visible || infoFantRec.muestras < 2) {
      throw new Error(`Fantasma de récord no visible en Contrarreloj: ${JSON.stringify(infoFantRec)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque3_fantasma_record.png') });
    console.log('Captura: bloque3_fantasma_record.png');

    // Bloque 4a: Colisión de cámara contra muralla lateral del patio en 2-2 + marcadores de hitos en barra HUD
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-2', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      // Buscar el muro lateral grueso del patio (muralla_adarve, grosor >= 4) y colocar a Brincón delante sobre suelo seco
      const muroPatio = j.colisiones.plataformas.find(p => p.estilo === 'muralla_adarve' && (p.grosor || 0) >= 4.0);
      if (muroPatio) {
        // Desplazar en dirección normal lateral hacia el patio interior (distinto de cero en E/O del muro)
        const dirHaciaPatioX = muroPatio.cos;
        const dirHaciaPatioZ = -muroPatio.sin;
        const ejeCamX = j.colisiones.eje && j.colisiones.eje.length
          ? (j.colisiones.eje[0].x - muroPatio.x) * dirHaciaPatioX + (j.colisiones.eje[0].z - muroPatio.z) * dirHaciaPatioZ
          : 1;
        const sg = ejeCamX >= 0 ? 1 : -1;
        // Tomar un punto en el lateral interior del muro a 4.2 m desde el eje del muro
        const px = muroPatio.x + sg * dirHaciaPatioX * 4.2;
        const pz = muroPatio.z + sg * dirHaciaPatioZ * 4.2;
        j.estado.x = px;
        j.estado.z = pz;
        j.estado.y = window.Escenario.alturaEn(j.esc, px, pz) + 0.05;
        j.estado.vx = 0; j.estado.vy = 0; j.estado.vz = 0;
        j.estado.enSuelo = true;
        // Mirar hacia el patio interior para que el rayo trasero de la cámara golpee el muro grueso
        j.estado.yaw = Math.atan2(sg * dirHaciaPatioX, sg * dirHaciaPatioZ);
        j.camara.distBase = 9.5;
        j.camara.distActual = 9.5;
        j.camara.reiniciarA(j.estado);
        j.camara.pitch = 0.24;
      }
    });
    await page.waitForTimeout(450);
    const infoBloque4 = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const hitos = [...document.querySelectorAll('#hud-avance-hitos .hito-barra')];
      return {
        distBase: j.camara.distBase,
        distActual: j.camara.distActual,
        bloqueadaPorSolido: !!j.camara.bloqueadaPorSolido,
        totalHitos: hitos.length,
        tieneCheckpoint: hitos.some(el => el.classList.contains('hito-checkpoint')),
        tieneGema: hitos.some(el => el.classList.contains('hito-gema')),
        tieneTramo: hitos.some(el => el.classList.contains('hito-tramo'))
      };
    });
    console.log('Info Bloque 4 (2-2):', infoBloque4);
    if (!infoBloque4.bloqueadaPorSolido || infoBloque4.distActual >= infoBloque4.distBase - 0.8
      || infoBloque4.totalHitos < 3 || !infoBloque4.tieneCheckpoint || !infoBloque4.tieneGema || !infoBloque4.tieneTramo) {
      throw new Error(`Fallo en anticolisión de cámara o hitos HUD en 2-2: ${JSON.stringify(infoBloque4)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque4_camara_y_hitos.png') });
    console.log('Captura: bloque4_camara_y_hitos.png');

    // Bloque 4b: Confirmar marcador de jefe en barra de avance al cargar desafío 1-5
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-5', { contrarreloj: false }); });
    await page.waitForTimeout(1100);
    const tieneHitoJefe = await page.evaluate(() => !!document.querySelector('#hud-avance-hitos .hito-jefe'));
    if (!tieneHitoJefe) {
      throw new Error('Falta marcador .hito-jefe en la barra de avance de 1-5');
    }

    // Bloque 5: Insignias en tarjetas de fase, selector de estelas y modal de logros
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.progreso.registrarGemaSecreta('1-1', 'g_test');
      j.progreso.registrarVictoria(j.MUNDOS[0].fases[0], 42.0, 20, 20, 1, 0);
      j.progreso.guardarFantasmaRecord('1-1', 42.0, [[0, 0, 0, 0, 0], [42, 50, 10, 50, 0.5]]);
      j.progreso.setPreferencias({ estelaId: 'esmeralda' });
      j.mostrarPantalla('fases');
    });
    await page.waitForTimeout(300);
    const infoFasesB5 = await page.evaluate(() => ({
      badges: document.querySelectorAll('#rejilla-fases .badge-fase').length
    }));
    await page.evaluate(() => { window.__JUEGO__.abrirModalLogros(); });
    await page.waitForTimeout(300);
    const infoLogrosB5 = await page.evaluate(() => ({
      visible: !document.getElementById('modal-logros').hidden,
      total: document.querySelectorAll('#lista-logros .tarjeta-logro').length,
      conseguidos: document.querySelectorAll('#lista-logros .tarjeta-logro.conseguido').length
    }));
    console.log('Info Bloque 5 (Logros y Fases):', { infoFasesB5, infoLogrosB5 });
    if (infoFasesB5.badges < 2 || !infoLogrosB5.visible || infoLogrosB5.total < 8 || infoLogrosB5.conseguidos < 3) {
      throw new Error(`Fallo en UI de Bloque 5: ${JSON.stringify({ infoFasesB5, infoLogrosB5 })}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque5_logros_y_fases.png') });
    console.log('Captura: bloque5_logros_y_fases.png');
    await page.evaluate(() => { document.getElementById('modal-logros').hidden = true; });

    // Bloque 6a: Tobogán de agua con trampolín de agua, lago y balsas en 1-3
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-3', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    const infoTobAgua = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const tr = j.esc.juego.tramos.find(t => t.tipo === 'tobogan_agua');
      const eCanal = j.esc.elementos.find(e => e.tipo === 'canal_tobogan_agua');
      if (tr) {
        const sObj = tr.s0 + (tr.uRampa || 29) * 0.48;
        const eje = j.esc.juego.eje;
        const qT = eje.reduce((best, q) => (Math.abs(q.s - sObj) < Math.abs(best.s - sObj) ? q : best), eje[0]);
        j.estado.x = qT.x; j.estado.z = qT.z;
        j.estado.y = window.Escenario.alturaEn(j.esc, qT.x, qT.z) + 0.15;
        j.estado.vx = qT.tx * 12; j.estado.vz = qT.tz * 12; j.estado.vy = 0;
        j.estado.enSuelo = true;
        j.estado.ultimoSueloY = j.estado.y;
        j.estado.yaw = Math.atan2(qT.tx, qT.tz);
        j.camara.distBase = 9.0; j.camara.distActual = 9.0;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.16, 0.12);
      }
      return { tieneTramo: !!tr, tieneCanal3D: !!(eCanal && j.escena3d.objetos.get(eCanal.id)) };
    });
    await page.waitForTimeout(320);
    console.log('Info Tobogán de Agua 1-3:', infoTobAgua);
    if (!infoTobAgua.tieneTramo || !infoTobAgua.tieneCanal3D) {
      throw new Error(`Fallo en tobogan_agua 1-3: ${JSON.stringify(infoTobAgua)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque6_tobogan_agua.png') });
    console.log('Captura: bloque6_tobogan_agua.png');

    // Bloque 6b: Tirolina aérea + llave/cofre del tesoro en 2-2 (castillo)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-2', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    const infoTirCofre = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const cof = j.colisiones.cofresTesoro && j.colisiones.cofresTesoro[0];
      const ll = j.colisiones.llavesCofre && j.colisiones.llavesCofre[0];
      const tir = j.colisiones.tirolinas && j.colisiones.tirolinas[0];
      if (cof) {
        j.estado.x = cof.x - 1.5; j.estado.z = cof.z - 2.6;
        j.estado.y = window.Escenario.alturaEn(j.esc, j.estado.x, j.estado.z) + 0.05;
        j.estado.vx = 0; j.estado.vy = 0; j.estado.vz = 0; j.estado.enSuelo = true;
        j.estado.yaw = Math.atan2(cof.x - j.estado.x, cof.z - j.estado.z);
        j.camara.distBase = 8.0; j.camara.distActual = 8.0;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.28, 0.12);
      }
      return { tieneCofre: !!cof, tieneLlave: !!ll, tieneTirolina: !!tir };
    });
    await page.waitForTimeout(300);
    console.log('Info Tirolina y Cofre 2-2:', infoTirCofre);
    if (!infoTirCofre.tieneCofre || !infoTirCofre.tieneLlave || !infoTirCofre.tieneTirolina) {
      throw new Error(`Faltan elementos Bloque 6 en 2-2: ${JSON.stringify(infoTirCofre)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque6_tirolina_y_cofre.png') });
    console.log('Captura: bloque6_tirolina_y_cofre.png');

    // Bloque 6c: Corriente térmica en Desierto (3-1) y verificación de hielo en Nieve (4-1)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('4-1', { contrarreloj: false }); });
    await page.waitForTimeout(1000);
    const tieneHielo41 = await page.evaluate(() => window.__JUEGO__.colisiones.plataformas.some(p => p.estilo === 'hielo'));
    if (!tieneHielo41) {
      throw new Error('Faltan plataformas de hielo en 4-1');
    }
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('3-1', { contrarreloj: false }); });
    await page.waitForTimeout(1400);
    const infoTerm = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const term = j.colisiones.corrientesTermicas && j.colisiones.corrientesTermicas[0];
      if (term) {
        j.estado.x = term.x; j.estado.z = term.z - 2.4;
        j.estado.y = term.yBase + 0.1;
        j.estado.vx = 0; j.estado.vy = 0; j.estado.vz = 0; j.estado.enSuelo = true;
        j.estado.yaw = 0;
        j.camara.distBase = 7.6; j.camara.distActual = 7.6;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(-0.24, 0.10);
      }
      return { numTermicas: (j.colisiones.corrientesTermicas || []).length };
    });
    await page.waitForTimeout(300);
    console.log('Info Térmicas 3-1:', infoTerm);
    if (infoTerm.numTermicas < 1) {
      throw new Error('Falta corriente térmica en 3-1');
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque6_termica_desierto.png') });
    console.log('Captura: bloque6_termica_desierto.png');

    // Monedas instanciadas + Bloque 7 (Reto del Día, URL compartible, Modo Foto, Top 3, Estadísticas, FPS)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-1', { contrarreloj: false }); });
    await esperarEscenaLista(page);
    const monCheck = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const monId = j.colisiones.monedas[0]?.id;
      const obj = monId ? j.escena3d.objetos.get(monId) : null;
      let tienePBR = false;
      obj?.traverse(o => { if (o.isMesh && o.material?.map && o.material?.bumpMap) tienePBR = true; });
      return {
        esInstanced: !!j.escena3d.monedasInst?.isInstancedMesh,
        tienePBR
      };
    });
    console.log('Monedas InstancedMesh:', monCheck);
    if (!monCheck.esInstanced || !monCheck.tienePBR) {
      throw new Error(`Fallo en monedasInst: ${JSON.stringify(monCheck)}`);
    }

    const b7Info = await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.iniciarDesafioDiario();
      const urlDia = j.construirUrlActual();
      j.cambiarLimiteFps(30);
      const fps30 = j.limiteFps;
      j.cambiarLimiteFps(60);
      j.activarModoFoto();
      j.camara.ajustarAngulo(0.85, -0.08);
      const png = j.capturarFoto();
      return {
        esDiario: !!j.faseActual?.esDiario,
        modoContra: !!j.modoContrarreloj,
        urlDia,
        fps30,
        fps60: j.limiteFps,
        modoFotoActivo: !!j.modoFoto,
        hudFotoVisible: !document.getElementById('hud-foto').hidden,
        hudOculto: document.getElementById('hud').hidden,
        pngOk: typeof png === 'string' && png.startsWith('data:image/png;base64,') && png.length > 1000
      };
    });
    console.log('Bloque 7:', b7Info);
    if (!b7Info.esDiario || !b7Info.modoContra || !b7Info.urlDia.includes('diario=1')
      || b7Info.fps30 !== 30 || b7Info.fps60 !== 60 || !b7Info.modoFotoActivo
      || !b7Info.hudFotoVisible || !b7Info.hudOculto || !b7Info.pngOk) {
      throw new Error(`Fallo en Bloque 7: ${JSON.stringify(b7Info)}`);
    }
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque7_modo_foto.png') });
    console.log('Captura: bloque7_modo_foto.png');

    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.salirModoFoto(false);
      j.estado.tiempoNivel = 38.4;
      j.simularMeta();
    });
    await page.waitForSelector('#modal-meta:not([hidden])');
    const b7Meta = await page.evaluate(() => {
      const top = document.getElementById('meta-top-tiempos');
      const j = window.__JUEGO__;
      j.abrirModalLogros();
      const nStats = document.querySelectorAll('#lista-estadisticas .tarjeta-stat').length;
      document.getElementById('modal-logros').hidden = true;
      return { topVisible: !top.hidden, topTxt: top.textContent.trim(), nStats };
    });
    console.log('Bloque 7 Meta/Stats:', b7Meta);
    if (!b7Meta.topVisible || b7Meta.nStats < 8) {
      throw new Error(`Faltan Top 3 o Estadísticas: ${JSON.stringify(b7Meta)}`);
    }

    // Bloque 8: cañón lanzador de largo alcance (abismo/isla secreta), portal de atajo, viento lateral, puente colgante y volteo
    const b8Buscar = await page.evaluate(() => {
      const j = window.__JUEGO__;
      let faseCanonLargo = null;
      let faseIslaCanon = null;
      let fasePortal = null;
      let faseVientoColgante = null;
      for (const m of j.MUNDOS) {
        for (const f of m.fases) {
          j.cargarFasePorId(f.id, { contrarreloj: false });
          const els = j.esc.elementos || [];
          const cans = els.filter(e => e.tipo === 'canon_lanzador');
          if (!faseCanonLargo && cans.some(e => e.props?.enRutaPrincipal && Math.hypot(e.props.dx || 0, e.props.dz || 0) >= 44)) {
            faseCanonLargo = f.id;
          }
          if (!faseIslaCanon && cans.some(e => e.props?.esIslaSecreta && Math.hypot(e.props.dx || 0, e.props.dz || 0) >= 44)
            && cans.some(e => e.props?.esRetornoIsla)) {
            faseIslaCanon = f.id;
          }
          if (!fasePortal && els.some(e => e.tipo === 'portal_atajo')) {
            fasePortal = f.id;
          }
          if (!faseVientoColgante && els.some(e => e.tipo === 'zona_viento') && els.some(e => e.props?.estilo === 'puente_colgante')) {
            faseVientoColgante = f.id;
          }
          if (faseCanonLargo && faseIslaCanon && fasePortal && faseVientoColgante) break;
        }
        if (faseCanonLargo && faseIslaCanon && fasePortal && faseVientoColgante) break;
      }
      return { faseCanonLargo, faseIslaCanon, fasePortal, faseVientoColgante };
    });
    console.log('Fases Bloque 8 detectadas:', b8Buscar);
    if (!b8Buscar.faseCanonLargo || !b8Buscar.faseIslaCanon || !b8Buscar.fasePortal || !b8Buscar.faseVientoColgante) {
      throw new Error(`No se encontraron fases con mecánicas Bloque 8: ${JSON.stringify(b8Buscar)}`);
    }

    await page.evaluate(fId => {
      const j = window.__JUEGO__;
      j.cargarFasePorId(fId, { contrarreloj: false });
    }, b8Buscar.faseCanonLargo);
    await esperarEscenaLista(page);
    const infoCP = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const can = j.colisiones.canones.find(c => c.enRutaPrincipal) || j.colisiones.canones[0];
      const distCan = can ? Math.hypot(can.dx, can.dz) : 0;
      const dirX = distCan > 0 ? can.dx / distCan : 0;
      const dirZ = distCan > 0 ? can.dz / distCan : 1;
      j.estado.x = can.x0 - dirX * 2.6;
      j.estado.z = can.z0 - dirZ * 2.6;
      j.estado.y = can.y0 + 0.3;
      j.estado.yaw = Math.atan2(dirX, dirZ);
      j.camara.reiniciarA(j.estado);
      j.camara.ajustarAngulo(0.28, -0.06);
      return { tieneCan: !!(can && j.escena3d.objetos.get(can.id)), distCan: Math.round(distCan * 10) / 10 };
    });
    console.log('Bloque 8 Cañón Largo:', infoCP);
    if (!infoCP.tieneCan || infoCP.distCan < 44) throw new Error(`Cañón largo inválido: ${JSON.stringify(infoCP)}`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque8_canon_y_portal.png') });
    console.log('Captura: bloque8_canon_y_portal.png');

    await page.evaluate(fId => {
      const j = window.__JUEGO__;
      j.cargarFasePorId(fId, { contrarreloj: false });
    }, b8Buscar.faseVientoColgante);
    await esperarEscenaLista(page);
    const infoVC = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const viento = j.colisiones.zonasViento[0];
      const colg = j.colisiones.plataformas.find(p => p.colgante);
      const ref = colg || viento;
      j.estado.x = viento.x;
      j.estado.z = viento.z;
      j.estado.y = (colg ? colg.yTop : (viento.yBase ?? 2)) + 0.2;
      j.estado.yaw = Math.atan2(colg ? colg.sin : (viento.sin || 0), colg ? colg.cos : (viento.cos || 1));
      j.camara.reiniciarA(j.estado);
      j.camara.ajustarAngulo(0.55, 0.08);
      return { tieneViento: !!j.escena3d.objetos.get(viento.id), tieneColg: !!(colg && j.escena3d.objetos.get(colg.id)) };
    });
    if (!infoVC.tieneViento || !infoVC.tieneColg) throw new Error(`Objetos viento/colgante no creados: ${JSON.stringify(infoVC)}`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque8_puente_viento.png') });
    console.log('Captura: bloque8_puente_viento.png');

    // Bloque 9: 6º Mundo Aurora (cielo estrellado + auroras + Centinela de la Aurora),
    // 3 Medallones Estrella + Rival IA Contrarreloj y Constructor rápido compartible (?custom=1)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('6-5', { contrarreloj: false }); });
    await esperarEscenaLista(page);
    const infoAurora = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const jf = j.colisiones.jefe;
      if (jf) {
        j.estado.x = jf.x;
        j.estado.z = jf.z - 6.8;
        j.estado.y = jf.y + 0.5;
        j.estado.yaw = 0;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.18, -0.05);
      }
      return {
        bioma: j.esc?.terreno?.bioma,
        cieloNocturno: !!j.escena3d.grupoCieloNocturno?.visible,
        auroras: !!j.escena3d.grupoAuroras?.visible,
        jefeEspecie: jf?.especie || null,
        jefeNombre: jf?.nombre || null,
        nMedallones: j.colisiones.medallonesEstrella?.length || 0
      };
    });
    console.log('Bloque 9 Aurora:', infoAurora);
    if (infoAurora.bioma !== 'aurora' || !infoAurora.cieloNocturno || !infoAurora.auroras
      || infoAurora.jefeEspecie !== 'espectro_aurora' || infoAurora.nMedallones !== 3) {
      throw new Error(`Fallo en Mundo 6 Aurora: ${JSON.stringify(infoAurora)}`);
    }
    await page.waitForTimeout(320);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque9_mundo_aurora.png') });
    console.log('Captura: bloque9_mundo_aurora.png');

    // Rival IA activo en Contrarreloj sin récord previo + recogida de Medallón Estrella
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      localStorage.removeItem('nuevas_plataformas_progreso_v1');
      j.cargarFasePorId('1-1', { contrarreloj: true });
      const med1 = j.colisiones.medallonesEstrella[0];
      if (med1) {
        j.estado.x = med1.x;
        j.estado.y = med1.y - 0.85;
        j.estado.z = med1.z;
      }
    });
    await page.waitForTimeout(350);
    const infoRM = await page.evaluate(() => {
      const j = window.__JUEGO__;
      return {
        nMed: j.colisiones.medallonesEstrella.length,
        recogidos: j.estado.medallonesRecogidos,
        slot1Ok: document.getElementById('hud-med-1').classList.contains('ok'),
        rivalActivo: !!j.fantasmaRecord?.activo,
        rivalEtiqueta: j.fantasmaRecord?.etiqueta || null,
        hudRivalVisible: !document.getElementById('hud-rival').hidden
      };
    });
    console.log('Bloque 9 Rival y Medallones:', infoRM);
    if (infoRM.nMed !== 3 || infoRM.recogidos < 1 || !infoRM.slot1Ok || !infoRM.rivalActivo || !infoRM.hudRivalVisible) {
      throw new Error(`Fallo en Rival IA / Medallones: ${JSON.stringify(infoRM)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque9_rival_y_medallones.png') });
    console.log('Captura: bloque9_rival_y_medallones.png');

    // Constructor rápido de fases + recarga por URL ?custom=1
    await page.evaluate(() => { window.__JUEGO__.abrirConstructor('aurora'); });
    await page.waitForSelector('#pantalla-constructor:not([hidden])');
    await page.waitForTimeout(260);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'bloque9_constructor.png') });
    console.log('Captura: bloque9_constructor.png');

    await page.click('#btn-const-jugar');
    await esperarEscenaLista(page);
    const infoCustom = await page.evaluate(() => {
      const j = window.__JUEGO__;
      return {
        esCustom: !!j.faseActual?.esCustom,
        bioma: j.esc?.terreno?.bioma,
        urlCustom: j.construirUrlActual()
      };
    });
    console.log('Bloque 9 Custom URL:', infoCustom);
    if (!infoCustom.esCustom || infoCustom.bioma !== 'aurora' || !infoCustom.urlCustom.includes('custom=1')) {
      throw new Error(`Fallo en Constructor rápido: ${JSON.stringify(infoCustom)}`);
    }
    await page.goto(infoCustom.urlCustom, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await esperarEscenaLista(page);
    const reloadCustom = await page.evaluate(() => ({
      esCustom: !!window.__JUEGO__.faseActual?.esCustom,
      nMed: window.__JUEGO__.colisiones?.medallonesEstrella?.length || 0
    }));
    if (!reloadCustom.esCustom || reloadCustom.nMed !== 3) {
      throw new Error(`Fallo al recargar URL custom=1: ${JSON.stringify(reloadCustom)}`);
    }

    // 7º Mundo: Archipiélago Cascada (islas rodeadas de agua turquesa, cascadas y Coloso del Arrecife)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('7-1', { contrarreloj: false }); });
    await esperarEscenaLista(page);
    await situarEnTramo(page, 'cascada', -0.15, 0.35);
    const infoMundo7 = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const tieneCortina = (j.esc?.elementos || []).some(e => e.tipo === 'cortina_cascada');
      return {
        bioma: j.esc?.terreno?.bioma,
        entorno: j.esc?.juego?.entorno,
        aguaActiva: !!j.esc?.terreno?.agua?.activa,
        tieneCortina,
        temaMusical: j.sonido?.temaActual
      };
    });
    console.log('Mundo 7 Archipiélago (7-1):', infoMundo7);
    if (infoMundo7.bioma !== 'tropical' || infoMundo7.entorno !== 'islas' || !infoMundo7.aguaActiva || !infoMundo7.tieneCortina) {
      throw new Error(`Fallo en Mundo 7 (7-1): ${JSON.stringify(infoMundo7)}`);
    }
    await page.waitForTimeout(320);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mundo7_islas_cascadas.png') });
    console.log('Captura: mundo7_islas_cascadas.png');

    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('7-5', { contrarreloj: false }); });
    await esperarEscenaLista(page);
    const jefe75 = await page.evaluate(() => {
      const jf = window.__JUEGO__.colisiones?.jefe;
      return { especie: jf?.especie || null, nombre: jf?.nombre || null, nMed: window.__JUEGO__.colisiones?.medallonesEstrella?.length || 0 };
    });
    console.log('Mundo 7 Desafío (7-5):', jefe75);
    if (jefe75.especie !== 'coloso_coral' || jefe75.nMed !== 3) {
      throw new Error(`Fallo en jefe Mundo 7 (7-5): ${JSON.stringify(jefe75)}`);
    }

    // 8º Mundo: Gran Muralla Imperial (medieval con plataformas de muralla, torreones y montañas)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('8-1', { contrarreloj: false }); });
    await esperarEscenaLista(page);
    const infoMundo8 = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const platM = j.colisiones.plataformas.find(p => p.estilo === 'muralla_adarve');
      if (platM) {
        j.estado.x = platM.x;
        j.estado.z = platM.z;
        j.estado.y = platM.yTop + 0.05;
        j.estado.vx = 0; j.estado.vy = 0; j.estado.vz = 0;
        j.estado.enSuelo = true;
        j.estado.enPlataforma = platM;
        j.estado.ultimoSueloY = platM.yTop;
        j.camara.distBase = 8.4;
        j.camara.distActual = 8.4;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.24, 0.08);
      }
      const els = j.esc?.elementos || [];
      return {
        bioma: j.esc?.terreno?.bioma,
        numTorres: els.filter(e => e.tipo === 'torre_castillo').length,
        numAlmenas: els.filter(e => e.tipo === 'tramo_almena').length,
        tienePlatMuralla: els.some(e => e.tipo === 'plataforma' && e.props?.estilo === 'muralla_adarve'),
        temaMusical: j.sonido?.temaActual
      };
    });
    console.log('Mundo 8 Gran Muralla (8-1):', infoMundo8);
    if (infoMundo8.bioma !== 'medieval' || infoMundo8.numTorres < 6 || infoMundo8.numAlmenas < 8 || !infoMundo8.tienePlatMuralla) {
      throw new Error(`Fallo en Mundo 8 (8-1): ${JSON.stringify(infoMundo8)}`);
    }
    await page.waitForTimeout(320);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mundo8_gran_muralla.png') });
    console.log('Captura: mundo8_gran_muralla.png');

    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('8-5', { contrarreloj: false }); });
    await esperarEscenaLista(page);
    const jefe85 = await page.evaluate(() => {
      const jf = window.__JUEGO__.colisiones?.jefe;
      return { especie: jf?.especie || null, nombre: jf?.nombre || null, nMed: window.__JUEGO__.colisiones?.medallonesEstrella?.length || 0 };
    });
    console.log('Mundo 8 Desafío (8-5):', jefe85);
    if (jefe85.especie !== 'dragon_hierro' || jefe85.nMed !== 3) {
      throw new Error(`Fallo en jefe Mundo 8 (8-5): ${JSON.stringify(jefe85)}`);
    }

    // 9º Mundo: Marismas del Junco (juncales, nenúfares, balsas, laguna esmeralda y Guardián de las Marismas)
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('9-1', { contrarreloj: false }); });
    await esperarEscenaLista(page);
    const infoMundo9 = await page.evaluate(() => {
      const j = window.__JUEGO__;
      const platB = j.colisiones.plataformas.find(p => p.estilo === 'balsa');
      if (platB) {
        j.estado.x = platB.x;
        j.estado.z = platB.z;
        j.estado.y = platB.yTop + 0.05;
        j.estado.vx = 0; j.estado.vy = 0; j.estado.vz = 0;
        j.estado.enSuelo = true;
        j.estado.enPlataforma = platB;
        j.estado.ultimoSueloY = platB.yTop;
        j.camara.distBase = 8.4;
        j.camara.distActual = 8.4;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.28, 0.08);
      }
      const els = j.esc?.elementos || [];
      return {
        bioma: j.esc?.terreno?.bioma,
        entorno: j.esc?.juego?.entorno,
        aguaActiva: !!j.esc?.terreno?.agua?.activa,
        numJuncos: els.filter(e => e.tipo === 'junco_marisma').length,
        tieneBalsa: !!platB,
        temaMusical: j.sonido?.temaActual
      };
    });
    console.log('Mundo 9 Marismas (9-1):', infoMundo9);
    if (infoMundo9.bioma !== 'marisma' || infoMundo9.entorno !== 'islas' || !infoMundo9.aguaActiva
      || infoMundo9.numJuncos < 8 || !infoMundo9.tieneBalsa) {
      throw new Error(`Fallo en Mundo 9 (9-1): ${JSON.stringify(infoMundo9)}`);
    }
    await page.waitForTimeout(320);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mundo9_marismas.png') });
    console.log('Captura: mundo9_marismas.png');

    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('9-5', { contrarreloj: false }); });
    await esperarEscenaLista(page);
    const jefe95 = await page.evaluate(() => {
      const jf = window.__JUEGO__.colisiones?.jefe;
      return { especie: jf?.especie || null, nombre: jf?.nombre || null, nMed: window.__JUEGO__.colisiones?.medallonesEstrella?.length || 0 };
    });
    console.log('Mundo 9 Desafío (9-5):', jefe95);
    if (jefe95.especie !== 'guardian_cieno' || jefe95.nMed !== 3) {
      throw new Error(`Fallo en jefe Mundo 9 (9-5): ${JSON.stringify(jefe95)}`);
    }

    // Fase especial 1-6: Santuario de los Mundos (mejoras Mundos-nuevos + nuevasplataformas)
    await page.evaluate(() => { window.__JUEGO__.mostrarPantalla('inicio'); });
    await page.waitForSelector('#btn-fase-mundos-nuevos', { state: 'visible' });
    await page.click('#btn-fase-mundos-nuevos', { timeout: 120000 });
    await esperarEscenaLista(page);
    await page.waitForTimeout(950);
    const info16 = await page.evaluate(() => {
      const j = window.__JUEGO__;
      if (j.camara) {
        j.camara.distBase = 9.2;
        j.camara.distActual = 9.2;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.18, 0.12);
      }
      const els = j.esc?.elementos || [];
      const contar = tipo => els.filter(e => e.tipo === tipo).length;
      return {
        faseId: j.faseActual?.id || null,
        cieloDinamico: !!j.escena3d?.cieloDinamico?.malla?.visible,
        luzRebote: j.escena3d?.luzRebote?.intensity || 0,
        atmosferaVol: !!j.escena3d?.atmosferaVol?.visible,
        puertas: contar('puerta_monumental'),
        arcos: contar('arco_roca'),
        cascadas: contar('cascada'),
        arbolesEz: contar('arbol_ez'),
        monolitos: contar('monolito'),
        cristales: contar('cristal_magico'),
        ruinas: contar('ruina'),
        hogueras: contar('hoguera'),
        molinos: contar('molino'),
        fauna: contar('fauna'),
        canones: contar('canon_lanzador'),
        nMed: j.colisiones?.medallonesEstrella?.length || 0
      };
    });
    console.log('Fase 1-6 Santuario de los Mundos:', info16);
    if (info16.faseId !== '1-6' || !info16.cieloDinamico || !(info16.luzRebote > 0) || !info16.atmosferaVol
      || !info16.puertas || !info16.arcos || !info16.cascadas || !info16.arbolesEz
      || !info16.monolitos || !info16.cristales || !info16.ruinas || !info16.hogueras
      || !info16.molinos || !info16.fauna || !info16.canones || info16.nMed !== 3) {
      throw new Error(`Fallo en fase 1-6 Santuario de los Mundos: ${JSON.stringify(info16)}`);
    }
    await page.waitForTimeout(320);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'fase16_santuario_mundos.png') });
    console.log('Captura: fase16_santuario_mundos.png');

    // Fase artesanal 1-7: Senda del Abismo Antiguo (sin aleatoriedad + cuevas/puente/puerta/arco/portal reales)
    await page.evaluate(() => { window.__JUEGO__.mostrarPantalla('inicio'); });
    await page.waitForSelector('#btn-fase-artesanal', { state: 'visible' });
    await page.click('#btn-fase-artesanal', { timeout: 120000 });
    await esperarEscenaLista(page);
    await page.waitForTimeout(950);
    const info17 = await page.evaluate(() => {
      const j = window.__JUEGO__;
      if (j.camara) {
        j.camara.distBase = 9.0;
        j.camara.distActual = 9.0;
        j.camara.reiniciarA(j.estado);
        j.camara.ajustarAngulo(0.14, 0.10);
      }
      const els = j.esc?.elementos || [];
      const contar = tipo => els.filter(e => e.tipo === tipo).length;
      let ptLights = 0;
      j.escena3d?.scene?.traverse(o => { if (o.isPointLight) ptLights++; });
      const matT = j.escena3d?.terreno?.material;
      return {
        faseId: j.faseActual?.id || null,
        cieloDinamico: !!j.escena3d?.cieloDinamico?.malla?.visible,
        csmActivo: !!j.escena3d?.csm?._activo,
        fogExp2: !!j.escena3d?.scene?.fog?.isFogExp2,
        postCreado: !!j.escena3d?.post,
        praderaJuncos: !!(j.escena3d?.pradera?.capas?.juncos),
        praderaHeroXZ: !!(j.escena3d?.pradera?.u?.uHeroXZ),
        terrenoPbrKey: matT?.customProgramCacheKey ? matT.customProgramCacheKey() : '',
        ptLights,
        puertas: contar('puerta_monumental'),
        cuevas: contar('cueva_real'),
        puentes: contar('puente_colgante_real'),
        arcos: contar('arco_roca'),
        portales: contar('portal_magico'),
        cofres: contar('cofre_real'),
        cascadas: contar('cascada'),
        arbolesEz: contar('arbol_ez'),
        nMed: j.colisiones?.medallonesEstrella?.length || 0
      };
    });
    console.log('Fase 1-7 Senda del Abismo Antiguo:', info17);
    if (info17.faseId !== '1-7' || !info17.cieloDinamico || !info17.csmActivo || !info17.fogExp2
      || !info17.postCreado || !info17.praderaJuncos || !info17.praderaHeroXZ
      || !info17.terrenoPbrKey.includes('terreno-triplanar-pbr') || info17.ptLights < 5
      || info17.puertas < 1 || info17.cuevas < 1
      || info17.puentes < 1 || info17.arcos < 2 || info17.portales < 2 || info17.cofres < 1
      || info17.cascadas < 1 || info17.arbolesEz < 5 || info17.nMed !== 3) {
      throw new Error(`Fallo en fase 1-7 Senda del Abismo Antiguo: ${JSON.stringify(info17)}`);
    }
    await page.waitForTimeout(320);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'fase17_senda_abismo.png') });
    console.log('Captura: fase17_senda_abismo.png');

    await ctxPc.close();

    // 2. Móvil horizontal (844x390, táctil) en Fase 1-1 Contrarreloj comprobando HUD + botón impulso + salto
    const ctxMovil = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true
    });
    const pageMovil = await ctxMovil.newPage();
    vigilar(pageMovil, 'Movil');

    await pageMovil.goto(`${url}?fase=1-1&modo=contrarreloj&personaje=mascota`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await esperarEscenaLista(pageMovil);
    await pageMovil.evaluate(() => {
      const j = window.__JUEGO__;
      j.estado.poderes.escudo = true;
      j.estado.poderes.supersalto = 8;
    });
    await situarEnTramo(pageMovil, 'lago_salto', -0.4, 0.25);

    const uiMovil = await pageMovil.evaluate(() => {
      const cm = document.getElementById('controles-movil');
      const joy = document.getElementById('joystick').getBoundingClientRect();
      const pic = document.getElementById('btn-picado-movil').getBoundingClientRect();
      const imp = document.getElementById('btn-impulso-movil').getBoundingClientRect();
      const btn = document.getElementById('btn-salto-movil').getBoundingClientRect();
      const pillT = document.getElementById('pill-tiempo').getBoundingClientRect();
      const poderes = document.getElementById('hud-poderes').getBoundingClientRect();
      return {
        controlesVisibles: !cm.hidden,
        joyRight: joy.right,
        picTop: pic.top,
        picBottom: pic.bottom,
        impTop: imp.top,
        impLeft: imp.left,
        impRight: imp.right,
        btnLeft: btn.x,
        pillTiempoBottom: pillT.bottom,
        poderesBottom: poderes.bottom,
        joyTop: joy.top,
        vw: window.innerWidth,
        vh: window.innerHeight
      };
    });
    console.log('UI Móvil:', uiMovil);
    if (!uiMovil.controlesVisibles || uiMovil.joyRight >= uiMovil.impLeft || uiMovil.impRight >= uiMovil.btnLeft
      || uiMovil.poderesBottom >= uiMovil.joyTop || uiMovil.poderesBottom >= uiMovil.picTop || uiMovil.picBottom >= uiMovil.impTop) {
      throw new Error(`Controles móviles o HUD mal dispuestos: ${JSON.stringify(uiMovil)}`);
    }

    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_movil_impulso.png') });
    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'dorada_hud_movil.png') });
    console.log('Captura: dorada_hud_movil.png');

    // Comprobar pantalla generador aleatoria en móvil horizontal (844x390)
    await pageMovil.evaluate(() => { window.__JUEGO__.abrirGeneradorAleatoria(); });
    await pageMovil.waitForSelector('#pantalla-aleatoria:not([hidden])');
    await pageMovil.waitForTimeout(300);
    const uiGenMovil = await pageMovil.evaluate(() => {
      const panel = document.querySelector('#pantalla-aleatoria .panel-aleatoria').getBoundingClientRect();
      const btnJugar = document.getElementById('btn-rand-jugar').getBoundingClientRect();
      const btnVolver = document.getElementById('btn-aleatoria-volver').getBoundingClientRect();
      return {
        panelTop: panel.top,
        panelBottom: panel.bottom,
        jugarBottom: btnJugar.bottom,
        volverTop: btnVolver.top,
        vw: window.innerWidth,
        vh: window.innerHeight
      };
    });
    console.log('UI Generador Móvil:', uiGenMovil);
    if (uiGenMovil.panelTop < 0 || uiGenMovil.panelBottom > uiGenMovil.vh + 1 || uiGenMovil.jugarBottom > uiGenMovil.vh + 1) {
      throw new Error(`Pantalla aleatoria desbordada en móvil: ${JSON.stringify(uiGenMovil)}`);
    }
    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_generador_movil.png') });
    console.log('Captura: mejora_generador_movil.png');

    await pageMovil.evaluate(() => { window.__JUEGO__.abrirConstructor(); });
    await pageMovil.waitForSelector('#pantalla-constructor:not([hidden])');
    await pageMovil.waitForTimeout(260);
    const uiConstMovil = await pageMovil.evaluate(() => {
      const panel = document.querySelector('#pantalla-constructor .panel-constructor').getBoundingClientRect();
      const btnJugar = document.getElementById('btn-const-jugar').getBoundingClientRect();
      return {
        panelTop: Math.round(panel.top),
        panelBottom: Math.round(panel.bottom),
        jugarBottom: Math.round(btnJugar.bottom),
        vh: window.innerHeight
      };
    });
    console.log('UI Constructor Móvil:', uiConstMovil);
    if (uiConstMovil.panelTop < -1 || uiConstMovil.panelBottom > uiConstMovil.vh + 1 || uiConstMovil.jugarBottom > uiConstMovil.vh + 1) {
      throw new Error(`Constructor desbordado en móvil: ${JSON.stringify(uiConstMovil)}`);
    }

    // Comprobar todos los demás menús y modales en móvil horizontal (844x390)
    const verificarEncajeMovil = async (nombre, selCaja, selClave) => {
      await pageMovil.waitForTimeout(260);
      const med = await pageMovil.evaluate(({ selCaja, selClave }) => {
        const caja = document.querySelector(selCaja);
        const clave = selClave ? document.querySelector(selClave) : null;
        if (!caja) return { ok: false, motivo: `No existe ${selCaja}` };
        const r = caja.getBoundingClientRect();
        const rc = clave ? clave.getBoundingClientRect() : r;
        return {
          ok: r.top >= -1 && r.bottom <= window.innerHeight + 1 && r.left >= -1 && r.right <= window.innerWidth + 1
            && rc.top >= -1 && rc.bottom <= window.innerHeight + 1,
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          claveBottom: Math.round(rc.bottom),
          vw: window.innerWidth,
          vh: window.innerHeight
        };
      }, { selCaja, selClave });
      console.log(`Menú móvil [${nombre}]:`, med);
      if (!med.ok) {
        throw new Error(`Desborde móvil en ${nombre}: ${JSON.stringify(med)}`);
      }
    };

    await pageMovil.evaluate(() => { window.__JUEGO__.mostrarPantalla('inicio'); });
    await verificarEncajeMovil('inicio', '#pantalla-inicio .inicio-caja', '#btn-fullscreen-inicio');
    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'movil_inicio_horizontal.png') });

    await pageMovil.click('#btn-abrir-mundos');
    await pageMovil.waitForSelector('#pantalla-mundos:not([hidden])');
    await verificarEncajeMovil('mundos', '#pantalla-mundos .panel-amplio', '#btn-mundos-volver');
    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'movil_mundos_horizontal.png') });

    await pageMovil.click('.tarjeta-mundo[data-mundo-id="prado"]');
    await pageMovil.waitForSelector('#pantalla-fases:not([hidden])');
    await verificarEncajeMovil('fases', '#pantalla-fases .panel-amplio', '#btn-fases-volver');
    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'movil_fases_horizontal.png') });

    await pageMovil.evaluate(() => { window.__JUEGO__.abrirSelectorPersonajes(); });
    await verificarEncajeMovil('personajes', '#modal-personajes .modal-personajes-caja', '#btn-cerrar-personajes');
    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'movil_personajes_horizontal.png') });
    await pageMovil.evaluate(() => { document.getElementById('modal-personajes').hidden = true; });

    await pageMovil.evaluate(() => { window.__JUEGO__.abrirModalLogros(); });
    await verificarEncajeMovil('logros', '#modal-logros .modal-personajes-caja', '#btn-cerrar-logros');
    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'movil_logros_horizontal.png') });
    await pageMovil.evaluate(() => { document.getElementById('modal-logros').hidden = true; });

    await pageMovil.evaluate(() => {
      window.__JUEGO__.cargarFasePorId('1-1', { contrarreloj: false });
      window.__JUEGO__.pausar(true);
    });
    await verificarEncajeMovil('pausa', '#modal-pausa .modal-caja', '#btn-continuar');
    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'movil_pausa_horizontal.png') });

    await pageMovil.evaluate(() => {
      window.__JUEGO__.pausar(false);
      window.__JUEGO__.simularMeta();
    });
    await verificarEncajeMovil('meta', '#modal-meta .modal-meta-caja', '#btn-siguiente-fase');
    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'movil_meta_horizontal.png') });

    // Personalización móvil: mano izquierda (zurdo) y botones grandes
    await pageMovil.evaluate(() => {
      const j = window.__JUEGO__;
      j.cargarFasePorId('1-1', { contrarreloj: false });
      j.aplicarAjustesMovil({ manoMovil: 'zurdo', escalaMovil: 'grande' });
    });
    await pageMovil.waitForTimeout(180);
    const uiZurdo = await pageMovil.evaluate(() => {
      const joy = document.getElementById('joystick').getBoundingClientRect();
      const btn = document.getElementById('btn-salto-movil').getBoundingClientRect();
      return {
        claseZurdo: document.body.classList.contains('movil-zurdo'),
        joyLeft: Math.round(joy.left),
        btnRight: Math.round(btn.right),
        btnWidth: Math.round(btn.width)
      };
    });
    console.log('UI Móvil Zurdo/Grande:', uiZurdo);
    if (!uiZurdo.claseZurdo || uiZurdo.joyLeft <= uiZurdo.btnRight || uiZurdo.btnWidth < 120) {
      throw new Error(`Fallo en modo zurdo / escala grande móvil: ${JSON.stringify(uiZurdo)}`);
    }

    await ctxMovil.close();

    // 3. Móvil vertical (390x844) -> giro automático a horizontal (844x390) y reajuste real de lienzo
    const ctxPort = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true
    });
    const pagePort = await ctxPort.newPage();
    vigilar(pagePort, 'MovilVertical');
    await pagePort.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await esperarEscenaLista(pagePort);
    const avisoVert = await pagePort.evaluate(() => ({
      visible: !document.getElementById('aviso-orientacion').hidden,
      btnGirarVisible: !document.getElementById('btn-girar-pantalla-completa').hidden,
      btnSeguirVisible: !document.getElementById('btn-ignorar-giro').hidden,
      cajaBottom: Math.round(document.querySelector('#pantalla-inicio .inicio-caja').getBoundingClientRect().bottom),
      vh: window.innerHeight
    }));
    console.log('Móvil Vertical (aviso giro):', avisoVert);
    if (!avisoVert.visible || !avisoVert.btnGirarVisible || !avisoVert.btnSeguirVisible || avisoVert.cajaBottom > avisoVert.vh + 1) {
      throw new Error(`Fallo en móvil vertical: ${JSON.stringify(avisoVert)}`);
    }
    await pagePort.screenshot({ path: path.join(DIR_CAPTURAS, 'movil_vertical_aviso.png') });

    await pagePort.setViewportSize({ width: 844, height: 390 });
    await pagePort.evaluate(() => { window.dispatchEvent(new Event('orientationchange')); });
    await pagePort.waitForTimeout(500);
    const trasGiro = await pagePort.evaluate(() => {
      const cv = document.querySelector('#lienzo canvas').getBoundingClientRect();
      return {
        avisoOculto: document.getElementById('aviso-orientacion').hidden,
        canvasW: Math.round(cv.width),
        canvasH: Math.round(cv.height),
        vw: window.innerWidth,
        vh: window.innerHeight
      };
    });
    console.log('Tras giro a horizontal:', trasGiro);
    if (!trasGiro.avisoOculto || trasGiro.canvasW !== 844 || trasGiro.canvasH !== 390) {
      throw new Error(`No se ocultó el aviso o no reajustó el lienzo tras girar: ${JSON.stringify(trasGiro)}`);
    }
    await ctxPort.close();

    if (erroresPagina.length || erroresConsola.length || fallosRed.length) {
      console.error({ erroresPagina, erroresConsola, fallosRed });
      throw new Error('Se detectaron errores en navegador o red.');
    }

    console.log('✔ Todas las pruebas de Playwright pasaron con 0 errores y 0 fallos 404.');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(err => {
  console.error('Error en Playwright:', err);
  process.exit(1);
});
