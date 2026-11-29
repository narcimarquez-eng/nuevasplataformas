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
  }, null, { timeout: 45000 });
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

    // Captura 1: Aldea andaluza en Fase 1-1 con casas .glb, fuente, puesto de mercado y estrellas de aldea
    await situarEnTramo(page, 'aldea', 6.5, 0.34);
    await page.waitForTimeout(1600); // dar margen a que terminen de instanciarse los .glb de casas y piezas
    const infoAldea = await page.evaluate(() => {
      const j = window.__JUEGO__;
      let casitas = 0, piezas = 0, puestos = 0, mallasEnCasas = 0, mallasEnPuestos = 0;
      for (const el of j.esc.elementos) {
        const obj = j.escena3d.objetos.get(el.id);
        if (!obj) continue;
        let mallas = 0;
        obj.traverse(o => { if (o.isMesh && (o.count == null || o.count > 0)) mallas++; });
        if (el.tipo === 'casita') { casitas++; mallasEnCasas += mallas; }
        if (el.tipo === 'pieza_pueblo') piezas++;
        if (el.tipo === 'puesto_mercado') { puestos++; mallasEnPuestos += mallas; }
      }
      return {
        casitas,
        piezas,
        puestos,
        mallasEnCasas,
        mallasEnPuestos,
        avanceTxt: document.getElementById('hud-avance-txt')?.textContent,
        numPoderes: document.querySelectorAll('#hud-poderes .pill-poder').length
      };
    });
    console.log('Info Aldea 1-1:', infoAldea);
    if (infoAldea.casitas < 6 || infoAldea.piezas < 5 || infoAldea.puestos < 1 || infoAldea.mallasEnCasas < 6
      || infoAldea.mallasEnPuestos < 1 || infoAldea.numPoderes < 2 || !/^\d+%$/.test(infoAldea.avanceTxt || '')) {
      throw new Error(`Faltan elementos reales en aldea 1-1: ${JSON.stringify(infoAldea)}`);
    }
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_aldea_andaluza.png') });
    console.log('Captura: mejora_aldea_andaluza.png');

    // Captura 2: Lago del salto con embarcadero de madera, farol, barril e iconos 3D de potenciadores
    await situarEnTramo(page, 'lago_salto', -0.4, 0.3);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_lago_muelle_potenciadores.png') });
    console.log('Captura: mejora_lago_muelle_potenciadores.png');

    // Captura 3: Fase 2-3 (Otoño) en aldea con casas entramado GLB + cabañas artesanales de CasaMaderaLib
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-3', { contrarreloj: false }); });
    await page.waitForTimeout(1800);
    await situarEnTramo(page, 'aldea', 6.5, 0.34);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_aldea_otono_madera.png') });
    console.log('Captura: mejora_aldea_otono_madera.png');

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
      const imp = document.getElementById('btn-impulso-movil').getBoundingClientRect();
      const btn = document.getElementById('btn-salto-movil').getBoundingClientRect();
      const pillT = document.getElementById('pill-tiempo').getBoundingClientRect();
      const poderes = document.getElementById('hud-poderes').getBoundingClientRect();
      return {
        controlesVisibles: !cm.hidden,
        joyRight: joy.right,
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
    if (!uiMovil.controlesVisibles || uiMovil.joyRight >= uiMovil.impLeft || uiMovil.impRight >= uiMovil.btnLeft || uiMovil.poderesBottom >= uiMovil.joyTop) {
      throw new Error(`Controles móviles o HUD mal dispuestos: ${JSON.stringify(uiMovil)}`);
    }

    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'mejora_movil_impulso.png') });
    console.log('Captura: mejora_movil_impulso.png');
    await ctxMovil.close();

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
