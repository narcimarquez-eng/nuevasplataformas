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

    // Activar escudo + imán para verificar pastillas en #hud-poderes y aura en personaje
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.estado.poderes.escudo = true;
      j.estado.poderes.turbo = 8;
    });

    // Captura 1: Aldea integrada en Fase 1-1 con casitas, árboles cercanos y pastillas de poder
    await situarEnTramo(page, 'aldea', 6.5, 0.34);
    const numPoderes = await page.locator('#hud-poderes .pill-poder').count();
    if (numPoderes < 2) throw new Error(`Faltan pastillas en #hud-poderes (${numPoderes})`);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'nuevo_aldea_potenciador.png') });
    console.log('Captura: nuevo_aldea_potenciador.png');

    // Captura 2: Tobogán rápido en Fase 1-1 con flechas turbo y paisaje cercano
    await situarEnTramo(page, 'tobogan', -0.5, 0.25);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'nuevo_tobogan_turbo.png') });
    console.log('Captura: nuevo_tobogan_turbo.png');

    // Captura 3: Lago del salto abierto en Fase 1-1 con balsas, trampolín central y árboles en orillas
    await situarEnTramo(page, 'lago_salto', -1.0, 0.32);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'nuevo_lago_salto.png') });
    console.log('Captura: nuevo_lago_salto.png');

    // Captura 4: Fase 1-2 en modo Contrarreloj frente a molinos con barras giratorias y aros +5 s
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('1-2', { contrarreloj: true }); });
    await page.waitForTimeout(1100);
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
    await situarEnTramo(page, 'molinos', -1.5, 0.36);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'nuevo_molinos_contrarreloj.png') });
    console.log('Captura: nuevo_molinos_contrarreloj.png');

    await ctxPc.close();

    // 2. Móvil horizontal (844x390, táctil) en Fase 1-1 Contrarreloj comprobando HUD + controles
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
    await situarEnTramo(pageMovil, 'lago_salto', -1.5, 0.25);

    const uiMovil = await pageMovil.evaluate(() => {
      const cm = document.getElementById('controles-movil');
      const joy = document.getElementById('joystick').getBoundingClientRect();
      const btn = document.getElementById('btn-salto-movil').getBoundingClientRect();
      const pillT = document.getElementById('pill-tiempo').getBoundingClientRect();
      const poderes = document.getElementById('hud-poderes').getBoundingClientRect();
      const solapaJoyHud = Math.max(joy.top, Math.max(pillT.bottom, poderes.bottom)) < Math.min(joy.bottom, Math.max(pillT.bottom, poderes.bottom));
      return {
        controlesVisibles: !cm.hidden,
        joyRight: joy.right,
        btnLeft: btn.x,
        pillTiempoBottom: pillT.bottom,
        poderesBottom: poderes.bottom,
        joyTop: joy.top,
        solapaJoyHud,
        vw: window.innerWidth,
        vh: window.innerHeight
      };
    });
    console.log('UI Móvil:', uiMovil);
    if (!uiMovil.controlesVisibles || uiMovil.joyRight >= uiMovil.btnLeft || uiMovil.poderesBottom >= uiMovil.joyTop) {
      throw new Error(`Controles móviles o HUD mal dispuestos: ${JSON.stringify(uiMovil)}`);
    }

    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'nuevo_movil_horizontal.png') });
    console.log('Captura: nuevo_movil_horizontal.png');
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
