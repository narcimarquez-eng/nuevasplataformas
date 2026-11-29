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

    // Entrar al Mundo 1 -> Fase 1-1 con Brincón (mascota por defecto)
    await page.click('#btn-abrir-mundos');
    await page.waitForSelector('#pantalla-mundos:not([hidden])');
    await page.click('#chk-modo-libre');
    await page.click('.tarjeta-mundo[data-mundo-id="prado"]');
    await page.waitForSelector('#pantalla-fases:not([hidden])');
    await page.click('.tarjeta-fase[data-fase-id="1-1"]');
    await page.waitForSelector('#hud:not([hidden])');
    await page.waitForTimeout(1000);

    // Captura 1: Primer plano frontal-diagonal del nuevo Brincón (tejidos Poly Haven + escultura)
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.camara.distBase = 2.85;
      j.camara.distActual = 2.85;
      j.camara.yaw = j.estado.yaw + Math.PI - 0.36;
      j.camara.pitch = 0.17;
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'mascota_ropa_real.png') });
    console.log('Captura: mascota_ropa_real.png');

    // Avanzar un poco con teclado para verificar controles PC
    await page.evaluate(() => {
      const j = window.__JUEGO__;
      j.camara.distBase = 8.2;
      j.camara.reiniciarA(j.estado);
    });
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(900);
    await page.keyboard.up('KeyW');

    // Captura 2: En Fase 1-1 frente al puente roto / trampolín
    await situarEnTramo(page, 'trampolines', -1.8, 0.35);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'pruebas_variadas_1.png') });
    console.log('Captura: pruebas_variadas_1.png');

    // Captura 3: En Fase 2-2 (Otoño) frente a plataformas móviles / puente roto
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('2-2'); });
    await page.waitForTimeout(1100);
    await situarEnTramo(page, 'moviles', -1.5, 0.38);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'pruebas_variadas_2.png') });
    console.log('Captura: pruebas_variadas_2.png');

    // Captura 4: En Fase 3-1 (Desierto) frente a plataformas quebradizas de arenisca
    await page.evaluate(() => { window.__JUEGO__.cargarFasePorId('3-1'); });
    await page.waitForTimeout(1100);
    await situarEnTramo(page, 'fragiles', -1.5, 0.36);
    await page.screenshot({ path: path.join(DIR_CAPTURAS, 'pruebas_variadas_3.png') });
    console.log('Captura: pruebas_variadas_3.png');

    await ctxPc.close();

    // 2. Móvil horizontal (844x390, táctil) con el nuevo Brincón en Fase 1-2 (ruta bifurcada)
    const ctxMovil = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true
    });
    const pageMovil = await ctxMovil.newPage();
    vigilar(pageMovil, 'Movil');

    await pageMovil.goto(`${url}?fase=1-2&personaje=mascota`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await esperarEscenaLista(pageMovil);
    await situarEnTramo(pageMovil, 'bifurcacion', -1.5, 0.25);

    const uiMovil = await pageMovil.evaluate(() => {
      const cm = document.getElementById('controles-movil');
      const joy = document.getElementById('joystick').getBoundingClientRect();
      const btn = document.getElementById('btn-salto-movil').getBoundingClientRect();
      return {
        controlesVisibles: !cm.hidden,
        joyRight: joy.right,
        btnLeft: btn.x,
        btnRight: btn.right,
        btnBottom: btn.bottom,
        vw: window.innerWidth,
        vh: window.innerHeight
      };
    });
    console.log('UI Móvil:', uiMovil);
    if (!uiMovil.controlesVisibles || uiMovil.joyRight >= uiMovil.btnLeft) {
      throw new Error('Controles móviles mal dispuestos');
    }

    await pageMovil.screenshot({ path: path.join(DIR_CAPTURAS, 'movil_actualizado.png') });
    console.log('Captura: movil_actualizado.png');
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
