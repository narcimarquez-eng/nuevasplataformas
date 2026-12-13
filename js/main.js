// Núcleo completo del juego: menús, 5 mundos × 4 fases, progreso, selector visual de personajes,
// física, cámara en tercera persona, partículas y sonido Web Audio.
import * as THREE from 'three';
import { Escena3D } from '../vendor/mundos/js/escena-3d.js';
import {
  prepararColisionesNivel,
  crearEstadoJugador,
  actualizarJugador,
  reaparecerJugador,
  alturaSombraBajoJugador,
  infoSombraBajoJugador,
  calcularRumboGuia,
  calcularProgresoRuta,
  calcularHitosBarraAvance,
  calcularRutaFantasma,
  generarRutaRivalContrarreloj
} from './fisica-jugador.js';
import { GestorPersonaje, CATALOGO_PERSONAJES, CATALOGO_TRAJES } from './personaje-visual.js';
import { VisualizadorFantasma, VisualizadorFantasmaRecord } from './fantasma-guia.js';
import { CamaraTercera } from './camara-tercera.js';
import { GestorControles } from './controles.js';
import { calidadPorDefecto, aplicarCalidad } from './calidad.js';
import { MUNDOS, obtenerMundo, obtenerFase, siguienteFase } from './catalogo-mundos.js';
import { GestorProgreso, evaluarVictoria, CATALOGO_ESTELAS, CATALOGO_LOGROS } from './progreso.js';
import {
  TIPOS_FASE_ALEATORIA,
  ESTILOS_RECORRIDO_ALEATORIO,
  BLOQUES_CONSTRUCTOR,
  HORAS_CONSTRUCTOR,
  crearSemillaAleatoria,
  generarFaseAleatoria,
  generarFaseCustom,
  generarFaseSorpresa,
  claveDiaActual,
  generarDesafioDelDia,
  construirUrlFaseCompartida,
  construirUrlFaseCustom,
  parsearFaseCustomUrl
} from './generador-fases.js';
import { SistemaSonido } from './sonido.js';
import { SistemaParticulas } from './particulas.js';

const E = window.Escenario;

function formatearTiempo(seg) {
  const min = Math.floor(seg / 60);
  const resto = seg - min * 60;
  return String(min).padStart(2, '0') + ':' + resto.toFixed(1).padStart(4, '0');
}

function esDispositivoMovil() {
  return (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
    || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
}

function esHorizontalMovil() {
  const vv = window.visualViewport;
  const w = vv ? vv.width : window.innerWidth;
  const h = vv ? vv.height : window.innerHeight;
  return esDispositivoMovil() && w >= h;
}

function tamViewportReal() {
  const vv = window.visualViewport;
  const w = Math.max(1, Math.round(vv ? vv.width : window.innerWidth));
  const h = Math.max(1, Math.round(vv ? vv.height : window.innerHeight));
  return { w, h };
}

function textoEstrellas(n) {
  let html = '';
  for (let i = 0; i < 3; i++) {
    html += `<span class="${i < n ? 'llena' : 'vacia'}">★</span>`;
  }
  return html;
}

function etiquetaDificultad(d) {
  if (d < 0.42) return 'Fácil';
  if (d < 0.65) return 'Media';
  if (d < 0.85) return 'Difícil';
  return 'Extrema';
}

function colorPolvo(superficie, bioma) {
  if (superficie === 'nieve') return '#e2e8f0';
  if (superficie === 'arena' || bioma === 'desierto' || bioma === 'tropical') return '#e7c488';
  if (bioma === 'marisma') return '#5c4a36';
  if (bioma === 'volcanico') return '#57534e';
  if (superficie === 'hierba') return '#74a14d';
  return '#cbb597';
}

function vibrar(patron) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(patron);
    }
  } catch {
    // Dispositivo sin API de vibración
  }
}

async function iniciar() {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    && (location.protocol === 'http:' || location.protocol === 'https:')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  const params = new URLSearchParams(location.search);
  const progreso = new GestorProgreso();
  const sonido = new SistemaSonido(progreso.datos.sonidoActivo, progreso.datos.musicaActiva);

  const calidadInicial = params.get('calidad') || progreso.datos.calidadId || calidadPorDefecto();
  const personajeInicial = params.get('personaje') || progreso.datos.personajeId || 'mascota';
  const trajeInicial = params.get('traje') || progreso.datos.trajeId || 'clasico';
  if (params.get('ayuda') === '1') progreso.setModoAyuda(true);

  const cont = document.getElementById('lienzo');
  const { w: iniW, h: iniH } = tamViewportReal();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(iniW, iniH);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  cont.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, iniW / iniH, 0.25, 4000);

  let avisoTimer = null;
  const elAviso = document.getElementById('aviso');
  function mostrarAviso(texto, ms = 2200) {
    elAviso.textContent = texto;
    elAviso.hidden = false;
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(() => { elAviso.hidden = true; }, ms);
  }

  const escena3d = new Escena3D({
    scene,
    renderer,
    editor: false,
    calidad: calidadInicial,
    etiquetas: false,
    mostrarAreas: false,
    pueblosReales: calidadInicial !== 'baja',
    alAviso: txt => mostrarAviso(txt, 3000),
    alCambiar: () => {}
  });
  aplicarCalidad(calidadInicial, renderer, escena3d);

  const particulas = new SistemaParticulas(scene);
  const visualizadorFantasma = new VisualizadorFantasma(scene);
  const visualizadorFantasmaRecord = new VisualizadorFantasmaRecord(scene);
  let grabacionCarrera = [];
  let relojMuestraGrabacion = 0;
  let relojEstela = 0;
  let cascadasNivel = [];
  const estadosRastrilloPrev = new Map();
  const grupoAtaquesEnemigos = new THREE.Group();
  grupoAtaquesEnemigos.name = 'ataques_enemigos';
  scene.add(grupoAtaquesEnemigos);
  // Clima ambiental ligero por bioma (pétalos, hojas de otoño, nieve, motas de arena o brasas volcánicas)
  const MAX_CLIMA = 52;
  function crearTexturaParticulaClima() {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(16, 17, 2, 16, 16, 14);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.75, 'rgba(255,245,250,0.96)');
    grad.addColorStop(1, 'rgba(255,235,244,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(16, 29);
    g.bezierCurveTo(5, 25, 3, 12, 11, 5);
    g.quadraticCurveTo(16, 8, 21, 5);
    g.bezierCurveTo(29, 12, 27, 25, 16, 29);
    g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const PERFILES_CLIMA = {
    templado:  { colores: ['#fff1f2', '#fbcfe8', '#f9a8d4'], vx: 0.55, vz: 0.28, vy: -0.58, escala: 1.0, opacidad: 0.90 },
    otono:     { colores: ['#f59e0b', '#ea580c', '#f9a8d4'], vx: 0.72, vz: 0.34, vy: -0.70, escala: 1.08, opacidad: 0.88 },
    nevado:    { colores: ['#ffffff', '#e0f2fe', '#f8fafc'], vx: 0.30, vz: 0.16, vy: -0.95, escala: 0.84, opacidad: 0.92 },
    desierto:  { colores: ['#fde68a', '#fcd34d', '#fed7aa'], vx: 2.35, vz: 0.85, vy: -0.18, escala: 0.62, opacidad: 0.68 },
    volcanico: { colores: ['#ff6a00', '#fbbf24', '#ef4444'], vx: 0.35, vz: 0.22, vy: 1.15,  escala: 0.72, opacidad: 0.94 },
    aurora:    { colores: ['#67e8f9', '#34d399', '#c4b5fd'], vx: 0.42, vz: 0.24, vy: -0.22, escala: 0.72, opacidad: 0.85 },
    tropical:  { colores: ['#e0f2fe', '#67e8f9', '#fef08a'], vx: 0.78, vz: 0.42, vy: -0.34, escala: 0.76, opacidad: 0.80 },
    medieval:  { colores: ['#fde68a', '#fb923c', '#f8fafc'], vx: 0.64, vz: 0.32, vy: -0.46, escala: 0.82, opacidad: 0.82 },
    marisma:   { colores: ['#bef264', '#fde047', '#a7f3d0'], vx: 0.36, vz: 0.22, vy: 0.18,  escala: 0.68, opacidad: 0.88 }
  };
  const geoClima = new THREE.PlaneGeometry(0.18, 0.16);
  const matClima = new THREE.MeshBasicMaterial({
    map: crearTexturaParticulaClima(),
    color: '#ffffff',
    side: THREE.DoubleSide,
    transparent: true,
    alphaTest: 0.15,
    depthWrite: false
  });
  const instClima = new THREE.InstancedMesh(geoClima, matClima, MAX_CLIMA);
  instClima.name = 'clima_ambiental';
  instClima.frustumCulled = false;
  instClima.visible = false;
  scene.add(instClima);
  const datosClima = Array.from({ length: MAX_CLIMA }, (_, idx) => ({
    x: 0, y: 0, z: 0,
    factorV: 0.82 + (idx % 5) * 0.12,
    fase: idx * 0.73,
    esc: 0.78 + (idx % 4) * 0.18
  }));
  const _mPet = new THREE.Matrix4(), _qPet = new THREE.Quaternion(), _ePet = new THREE.Euler(), _pPet = new THREE.Vector3(), _sPet = new THREE.Vector3();
  let tiempoClima = 0;
  let climaTipoActual = 'templado';

  function reiniciarClimaAmbiental(bioma, activar, cx, cy, cz) {
    climaTipoActual = bioma || 'templado';
    instClima.visible = !!activar;
    if (!activar) return;
    const perf = PERFILES_CLIMA[climaTipoActual] || PERFILES_CLIMA.templado;
    matClima.opacity = perf.opacidad;
    const colTmp = new THREE.Color();
    for (let i = 0; i < MAX_CLIMA; i++) {
      colTmp.set(perf.colores[i % perf.colores.length]);
      instClima.setColorAt(i, colTmp);
      const p = datosClima[i];
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = 2.0 + ((i * 7) % 19);
      p.x = cx + Math.cos(ang) * rad;
      p.z = cz + Math.sin(ang) * rad;
      p.y = cy + (perf.vy > 0 ? -1.2 + ((i * 1.1) % 7.5) : 1.2 + ((i * 1.37) % 9.5));
    }
    if (instClima.instanceColor) instClima.instanceColor.needsUpdate = true;
  }

  function actualizarClimaAmbiental(dt, cx, cy, cz) {
    if (!instClima.visible) return;
    tiempoClima += dt;
    const perf = PERFILES_CLIMA[climaTipoActual] || PERFILES_CLIMA.templado;
    const sube = perf.vy > 0;
    for (let i = 0; i < MAX_CLIMA; i++) {
      const p = datosClima[i];
      const f = tiempoClima * 1.8 + p.fase;
      p.x += (perf.vx + Math.sin(f) * 0.65) * dt;
      p.z += (perf.vz + Math.cos(f * 0.85) * 0.55) * dt;
      p.y += perf.vy * p.factorV * dt;
      const fueraY = sube ? (p.y > cy + 9.5) : (p.y < cy - 2.2);
      if (fueraY || Math.hypot(p.x - cx, p.z - cz) > 22) {
        const ang = (tiempoClima * 1.3 + i * 2.39996) % (Math.PI * 2);
        const rad = 2.0 + ((i * 5 + Math.floor(tiempoClima * 3)) % 18);
        p.x = cx + Math.cos(ang) * rad - perf.vx * 1.8;
        p.z = cz + Math.sin(ang) * rad;
        p.y = sube ? (cy - 1.5 - (i % 4) * 0.7) : (cy + 6.5 + (i % 5) * 1.1);
      }
      _pPet.set(p.x, p.y, p.z);
      _ePet.set(Math.sin(f * 1.7) * 0.9, f * 0.9, Math.cos(f * 1.4) * 0.8);
      _qPet.setFromEuler(_ePet);
      _sPet.setScalar(p.esc * perf.escala);
      _mPet.compose(_pPet, _qPet, _sPet);
      instClima.setMatrixAt(i, _mPet);
    }
    instClima.instanceMatrix.needsUpdate = true;
  }
  const geoProyectilEnemigo = new THREE.SphereGeometry(0.32, 12, 10);
  const geoOndaEnemiga = new THREE.RingGeometry(0.84, 1.0, 28).rotateX(-Math.PI / 2);
  const matProyFuego = new THREE.MeshBasicMaterial({ color: '#ff6a00' });
  const matProyEspora = new THREE.MeshBasicMaterial({ color: '#c084fc' });
  const matOndaEnemiga = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const camara = new CamaraTercera(camera, { yaw: 0, pitch: 0.36, distancia: 8.2 });

  const gestorPersonaje = new GestorPersonaje(scene, {
    trajeInicial,
    alCambiarEstado: info => {
      if (info.cargando) mostrarAviso(`Cargando a ${info.nombre}...`, 4000);
      else if (info.error) mostrarAviso(`No se pudo cargar el modelo (${info.error})`, 3200);
      else if (info.nombre && modoActual === 'jugando') mostrarAviso(`Personaje: ${info.nombre}`, 1500);
      actualizarEtiquetasPersonaje();
    }
  });

  // Estado global de sesión
  let esc = null;
  let colisiones = null;
  let estado = null;
  let mundoActual = MUNDOS[0];
  let faseActual = MUNDOS[0].fases[0];
  let modoActual = 'menu'; // 'menu' | 'jugando'
  let modoContrarreloj = params.get('modo') === 'contrarreloj';
  let pausado = false;
  let modoFoto = false;
  let limiteFps = Number(progreso.datos.limiteFps) === 30 ? 30 : 60;
  let orientacionIgnorada = false;
  let usuarioSalioFullscreen = false;
  let bannerFsDescartado = false;
  let pendienteFullscreenAlTocar = false;
  let eraVerticalMovil = esDispositivoMovil() && tamViewportReal().h > tamViewportReal().w * 1.05;
  let timerReajuste1 = null;
  let timerReajuste2 = null;
  let pasosAcum = 0;
  let firmaPoderesHud = '';
  const configAleatoria = {
    tipoId: 'variada',
    recorridoId: 'azar',
    mundoId: 'azar',
    dificultadId: 'media',
    longitudId: 'estandar',
    semilla: null
  };
  const animTrampolines = new Map();

  // Referencias UI
  const pantallaInicio = document.getElementById('pantalla-inicio');
  const pantallaMundos = document.getElementById('pantalla-mundos');
  const pantallaFases = document.getElementById('pantalla-fases');
  const pantallaAleatoria = document.getElementById('pantalla-aleatoria');
  const pantallaConstructor = document.getElementById('pantalla-constructor');
  const hud = document.getElementById('hud');
  const ayudaPc = document.getElementById('ayuda-pc');
  const controlesMovil = document.getElementById('controles-movil');
  const avisoOrientacion = document.getElementById('aviso-orientacion');
  const btnFullscreenInicio = document.getElementById('btn-fullscreen-inicio');
  const btnHudFullscreen = document.getElementById('btn-hud-fullscreen');
  const btnPausaFullscreen = document.getElementById('btn-pausa-fullscreen');
  const btnGirarPantallaCompleta = document.getElementById('btn-girar-pantalla-completa');
  const bannerFullscreenMovil = document.getElementById('banner-fullscreen-movil');
  const btnActivarFullscreenRapido = document.getElementById('btn-activar-fullscreen-rapido');
  const btnCerrarBannerFs = document.getElementById('btn-cerrar-banner-fs');
  const modalPersonajes = document.getElementById('modal-personajes');
  const modalPausa = document.getElementById('modal-pausa');
  const modalMeta = document.getElementById('modal-meta');
  const modalTiempoAgotado = document.getElementById('modal-tiempo-agotado');

  const btnModoNormal = document.getElementById('btn-modo-normal');
  const btnModoContra = document.getElementById('btn-modo-contra');
  const btnRandNormal = document.getElementById('btn-rand-normal');
  const btnRandContra = document.getElementById('btn-rand-contra');
  const rejillaTiposAleatoria = document.getElementById('rejilla-tipos-aleatoria');
  const selRandRecorrido = document.getElementById('sel-rand-recorrido');
  const selRandMundo = document.getElementById('sel-rand-mundo');
  const selRandDificultad = document.getElementById('sel-rand-dificultad');
  const selRandLongitud = document.getElementById('sel-rand-longitud');
  const inpRandSemilla = document.getElementById('inp-rand-semilla');
  const btnPausaOtraAleatoria = document.getElementById('btn-pausa-otra-aleatoria');
  const btnMetaConfigAleatoria = document.getElementById('btn-meta-config-aleatoria');
  const btnContraOtraAleatoria = document.getElementById('btn-contra-otra-aleatoria');
  const btnFasesRival = document.getElementById('btn-fases-rival');
  const btnPausaRival = document.getElementById('btn-pausa-rival');
  const pillTiempo = document.getElementById('pill-tiempo');
  const elTiempo = document.getElementById('hud-tiempo');
  const elMonedas = document.getElementById('hud-monedas');
  const elMedSlots = [
    document.getElementById('hud-med-1'),
    document.getElementById('hud-med-2'),
    document.getElementById('hud-med-3')
  ];
  const elRivalHud = document.getElementById('hud-rival');
  const elCombo = document.getElementById('hud-combo');
  const elControl = document.getElementById('hud-control');
  const elBrujula = document.getElementById('hud-brujula');
  const elAvanceRelleno = document.getElementById('hud-avance-relleno');
  const elAvanceHitos = document.getElementById('hud-avance-hitos');
  const elAvanceTxt = document.getElementById('hud-avance-txt');
  let hitosHudDom = [];

  function construirHitosAvance() {
    hitosHudDom = [];
    if (!elAvanceHitos || !colisiones) return;
    elAvanceHitos.innerHTML = '';
    const hitos = calcularHitosBarraAvance(colisiones);
    for (const h of hitos) {
      const sp = document.createElement('span');
      sp.className = `hito-barra hito-${h.tipo} sub-${h.subtipo}${h.completado ? ' completado' : ''}`;
      sp.style.left = `${(h.pct * 100).toFixed(1)}%`;
      sp.title = h.etiqueta;
      elAvanceHitos.appendChild(sp);
      hitosHudDom.push({ el: sp, h });
    }
  }
  const elPoderes = document.getElementById('hud-poderes');
  const elFase = document.getElementById('hud-fase');
  const hudJefe = document.getElementById('hud-jefe');
  const hudJefeNombre = document.getElementById('hud-jefe-nombre');
  const hudJefeEstado = document.getElementById('hud-jefe-estado');
  const hudJefeBarra = document.getElementById('hud-jefe-barra');
  const selCalidadInicio = document.getElementById('sel-calidad-inicio');
  const selCalidadPausa = document.getElementById('sel-calidad-pausa');
  const selFpsInicio = document.getElementById('sel-fps-inicio');
  const selFpsPausa = document.getElementById('sel-fps-pausa');
  const btnPausaMano = document.getElementById('btn-pausa-mano');
  const btnPausaTamMovil = document.getElementById('btn-pausa-tam-movil');
  const btnPausaFoto = document.getElementById('btn-pausa-foto');
  const hudFoto = document.getElementById('hud-foto');
  const btnFotoCapturar = document.getElementById('btn-foto-capturar');
  const btnFotoCentrar = document.getElementById('btn-foto-centrar');
  const btnFotoSalir = document.getElementById('btn-foto-salir');
  const btnRetoDiario = document.getElementById('btn-reto-diario');
  const btnRandCopiarEnlace = document.getElementById('btn-rand-copiar-enlace');
  const btnMetaCopiarEnlace = document.getElementById('btn-meta-copiar-enlace');
  const elMetaTopTiempos = document.getElementById('meta-top-tiempos');
  const elListaEstadisticas = document.getElementById('lista-estadisticas');
  const chkModoLibre = document.getElementById('chk-modo-libre');
  const bannerAyudaTramo = document.getElementById('banner-ayuda-tramo');
  const btnAyudaInicio = document.getElementById('btn-ayuda-inicio');
  const btnPausaAyuda = document.getElementById('btn-pausa-ayuda');
  const btnActivarAyudaRapida = document.getElementById('btn-activar-ayuda-rapida');

  function actualizarBotonesAyuda() {
    const act = !!progreso.datos.modoAyuda;
    if (btnAyudaInicio) btnAyudaInicio.textContent = act ? '✨ Ayuda: Sí' : '✨ Ayuda: No';
    if (btnPausaAyuda) btnPausaAyuda.textContent = act ? '✨ Modo ayuda: Sí' : '✨ Modo ayuda: No';
    if (btnActivarAyudaRapida) btnActivarAyudaRapida.hidden = act;
  }

  function establecerModoAyuda(nuevo) {
    progreso.setModoAyuda(nuevo);
    if (estado) {
      estado.modoAyuda = !!nuevo;
      if (nuevo) {
        estado.poderes.escudo = true;
        if (estado.enSuelo) estado.tCoyote = 0.28;
      } else {
        estado.enPlaneo = false;
      }
    }
    actualizarBotonesAyuda();
  }

  function activarFantasmaGuia() {
    if (!esc || !estado || !colisiones) return false;
    const ruta = calcularRutaFantasma(esc, estado, colisiones, E);
    if (ruta.ok && visualizadorFantasma.iniciar(ruta, 2)) {
      if (bannerAyudaTramo) bannerAyudaTramo.hidden = true;
      if (pausado) alternarPausa(false);
      sonido.fantasma();
      mostrarAviso('👻 Sigue al fantasma guía y los aros dorados de salto', 2600);
      return true;
    }
    mostrarAviso('Sigue la flecha dorada hacia el siguiente tramo', 1800);
    return false;
  }

  btnAyudaInicio?.addEventListener('click', () => {
    sonido.clic();
    establecerModoAyuda(!progreso.datos.modoAyuda);
  });
  btnPausaAyuda?.addEventListener('click', () => {
    sonido.clic();
    establecerModoAyuda(!progreso.datos.modoAyuda);
    mostrarAviso(progreso.datos.modoAyuda ? '✨ Modo ayuda activado (planeo + salto amplio + escudo)' : 'Modo ayuda desactivado', 1900);
  });
  btnActivarAyudaRapida?.addEventListener('click', () => {
    sonido.clic();
    establecerModoAyuda(true);
    if (bannerAyudaTramo) bannerAyudaTramo.hidden = true;
    mostrarAviso('✨ Modo ayuda activado: mantén salto en el aire para planear', 2300);
  });
  document.getElementById('btn-ver-fantasma')?.addEventListener('click', () => {
    sonido.clic();
    activarFantasmaGuia();
  });
  document.getElementById('btn-pausa-fantasma')?.addEventListener('click', () => {
    sonido.clic();
    activarFantasmaGuia();
  });
  document.getElementById('btn-cerrar-banner-ayuda')?.addEventListener('click', () => {
    sonido.clic();
    if (bannerAyudaTramo) bannerAyudaTramo.hidden = true;
  });
  actualizarBotonesAyuda();

  function actualizarEtiquetasPersonaje() {
    const def = CATALOGO_PERSONAJES.find(p => p.id === gestorPersonaje.personajeId) || CATALOGO_PERSONAJES[0];
    const corto = def.nombre.split(' · ')[0];
    document.getElementById('inicio-nombre-pj').textContent = def.nombre;
    document.getElementById('hud-nombre-pj').textContent = corto;
    renderizarTarjetasPersonajes();
  }

  function actualizarBotonesSonido() {
    const on = sonido.activo;
    const mus = sonido.musicaActiva && on;
    document.getElementById('btn-sonido-inicio').textContent = on ? '🔊 Sonido: Sí' : '🔇 Sonido: No';
    document.getElementById('btn-hud-sonido').textContent = on ? '🔊' : '🔇';
    const btnMusIni = document.getElementById('btn-musica-inicio');
    const btnMusHud = document.getElementById('btn-hud-musica');
    if (btnMusIni) btnMusIni.textContent = sonido.musicaActiva ? '🎵 Música: Sí' : '🎵 Música: No';
    if (btnMusHud) {
      btnMusHud.textContent = '🎵';
      btnMusHud.style.opacity = mus ? '1' : '0.42';
    }
  }

  function cambiarCalidad(nueva) {
    aplicarCalidad(nueva, renderer, escena3d);
    selCalidadInicio.value = nueva;
    selCalidadPausa.value = nueva;
    progreso.setPreferencias({ calidadId: nueva });
  }

  selCalidadInicio.value = calidadInicial;
  selCalidadPausa.value = calidadInicial;
  selCalidadInicio.addEventListener('change', () => {
    sonido.clic();
    cambiarCalidad(selCalidadInicio.value);
  });
  selCalidadPausa.addEventListener('change', () => {
    sonido.clic();
    cambiarCalidad(selCalidadPausa.value);
  });

  function cambiarLimiteFps(nuevo) {
    limiteFps = Number(nuevo) === 30 ? 30 : 60;
    if (selFpsInicio) selFpsInicio.value = String(limiteFps);
    if (selFpsPausa) selFpsPausa.value = String(limiteFps);
    progreso.setPreferencias({ limiteFps });
  }
  if (selFpsInicio) {
    selFpsInicio.value = String(limiteFps);
    selFpsInicio.addEventListener('change', () => {
      sonido.clic();
      cambiarLimiteFps(selFpsInicio.value);
    });
  }
  if (selFpsPausa) {
    selFpsPausa.value = String(limiteFps);
    selFpsPausa.addEventListener('change', () => {
      sonido.clic();
      cambiarLimiteFps(selFpsPausa.value);
    });
  }

  let controles = null;
  function aplicarAjustesMovil(opts = {}) {
    if (opts.manoMovil != null || opts.escalaMovil != null) {
      progreso.setPreferencias(opts);
    }
    const mano = progreso.datos.manoMovil === 'zurdo' ? 'zurdo' : 'derecho';
    const tam = progreso.datos.escalaMovil || 'normal';
    const mapaEscala = { compacto: 0.86, normal: 1, grande: 1.22 };
    const escalaNum = mapaEscala[tam] || 1;
    document.body.classList.toggle('movil-zurdo', mano === 'zurdo');
    document.documentElement.style.setProperty('--escala-movil', String(escalaNum));
    if (btnPausaMano) {
      btnPausaMano.textContent = mano === 'zurdo' ? '🖐 Mano móvil: Izq.' : '🖐 Mano móvil: Der.';
    }
    if (btnPausaTamMovil) {
      const etqTam = tam === 'grande' ? 'Grandes' : (tam === 'compacto' ? 'Compactos' : 'Normal');
      btnPausaTamMovil.textContent = `🔍 Botones: ${etqTam}`;
    }
    if (controles && controles.joy) {
      controles.joy.radio = Math.round(54 * escalaNum);
    }
  }
  aplicarAjustesMovil();
  btnPausaMano?.addEventListener('click', () => {
    sonido.clic();
    const sig = progreso.datos.manoMovil === 'zurdo' ? 'derecho' : 'zurdo';
    aplicarAjustesMovil({ manoMovil: sig });
  });
  btnPausaTamMovil?.addEventListener('click', () => {
    sonido.clic();
    const orden = ['normal', 'grande', 'compacto'];
    const act = progreso.datos.escalaMovil || 'normal';
    const sig = orden[(orden.indexOf(act) + 1) % orden.length];
    aplicarAjustesMovil({ escalaMovil: sig });
  });

  function alternarSonido() {
    sonido.setActivo(!sonido.activo);
    progreso.setPreferencias({ sonidoActivo: sonido.activo });
    actualizarBotonesSonido();
    if (sonido.activo) sonido.clic();
  }
  function alternarMusica() {
    sonido.setMusicaActiva(!sonido.musicaActiva);
    progreso.setPreferencias({ musicaActiva: sonido.musicaActiva });
    actualizarBotonesSonido();
    if (sonido.activo) sonido.clic();
  }
  document.getElementById('btn-sonido-inicio').addEventListener('click', alternarSonido);
  document.getElementById('btn-hud-sonido').addEventListener('click', alternarSonido);
  document.getElementById('btn-musica-inicio')?.addEventListener('click', alternarMusica);
  document.getElementById('btn-hud-musica')?.addEventListener('click', alternarMusica);
  actualizarBotonesSonido();

  function soportaPantallaCompleta() {
    const el = document.documentElement;
    return !!(el && (el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen));
  }

  function estaEnPantallaCompleta() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
  }

  async function bloquearHorizontalSiPuede() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
      }
    } catch {
      // Algunos navegadores móviles no permiten orientation.lock fuera de PWA instalada
    }
  }

  function actualizarBotonesFullscreen() {
    const soporta = soportaPantallaCompleta();
    const activa = estaEnPantallaCompleta();
    if (btnFullscreenInicio) {
      btnFullscreenInicio.hidden = !soporta;
      btnFullscreenInicio.textContent = activa ? '⛶ Salir' : '⛶ Pantalla';
    }
    if (btnHudFullscreen) {
      btnHudFullscreen.hidden = !soporta;
      btnHudFullscreen.textContent = activa ? '🗗' : '⛶';
      btnHudFullscreen.title = activa ? 'Salir de pantalla completa' : 'Pantalla completa';
    }
    if (btnPausaFullscreen) {
      btnPausaFullscreen.hidden = !soporta;
      btnPausaFullscreen.textContent = activa ? '⛶ Salir pantalla' : '⛶ Pantalla completa';
    }
    if (bannerFullscreenMovil) {
      const mostrarBanner = soporta && !activa && !usuarioSalioFullscreen && !bannerFsDescartado
        && esHorizontalMovil() && pendienteFullscreenAlTocar;
      bannerFullscreenMovil.hidden = !mostrarBanner;
    }
  }

  function actualizarVisibilidadMovil() {
    const tactil = esDispositivoMovil();
    const { w, h } = tamViewportReal();
    controlesMovil.hidden = !(modoActual === 'jugando' && tactil && !modoFoto);
    ayudaPc.hidden = !(modoActual === 'jugando' && !tactil && !modoFoto);
    const vertical = tactil && h > w * 1.05;
    avisoOrientacion.hidden = !(vertical && !orientacionIgnorada);
    actualizarBotonesFullscreen();
  }

  function redimensionarLienzo() {
    const { w, h } = tamViewportReal();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (escena3d && escena3d.redimensionarPost) escena3d.redimensionarPost(w, h, renderer.getPixelRatio());
    actualizarVisibilidadMovil();
  }

  async function entrarPantallaCompleta({ bloquearHorizontal = true } = {}) {
    if (!soportaPantallaCompleta()) return false;
    const el = document.documentElement;
    let ok = estaEnPantallaCompleta();
    if (!ok) {
      try {
        if (el.requestFullscreen) {
          try {
            await el.requestFullscreen({ navigationUI: 'hide' });
          } catch {
            await el.requestFullscreen();
          }
        } else if (el.webkitRequestFullscreen) {
          el.webkitRequestFullscreen();
        } else if (el.msRequestFullscreen) {
          el.msRequestFullscreen();
        }
        ok = estaEnPantallaCompleta();
      } catch {
        ok = false;
      }
    }
    if (ok && bloquearHorizontal) {
      await bloquearHorizontalSiPuede();
    }
    if (ok) {
      pendienteFullscreenAlTocar = false;
      usuarioSalioFullscreen = false;
    }
    actualizarBotonesFullscreen();
    redimensionarLienzo();
    return ok;
  }

  async function salirPantallaCompleta() {
    usuarioSalioFullscreen = true;
    pendienteFullscreenAlTocar = false;
    try {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      else if (document.msExitFullscreen) document.msExitFullscreen();
    } catch {
      // Ignorar si ya salió de pantalla completa
    }
    actualizarBotonesFullscreen();
    redimensionarLienzo();
  }

  async function alternarPantallaCompleta() {
    sonido.clic();
    if (estaEnPantallaCompleta()) {
      await salirPantallaCompleta();
    } else {
      usuarioSalioFullscreen = false;
      bannerFsDescartado = false;
      const ok = await entrarPantallaCompleta({ bloquearHorizontal: true });
      if (!ok && esDispositivoMovil()) {
        mostrarAviso('Toca "Añadir a pantalla de inicio" para jugar sin barras', 2500);
      }
    }
  }

  btnFullscreenInicio?.addEventListener('click', alternarPantallaCompleta);
  btnHudFullscreen?.addEventListener('click', alternarPantallaCompleta);
  btnPausaFullscreen?.addEventListener('click', alternarPantallaCompleta);
  btnActivarFullscreenRapido?.addEventListener('click', async () => {
    sonido.clic();
    usuarioSalioFullscreen = false;
    pendienteFullscreenAlTocar = false;
    await entrarPantallaCompleta({ bloquearHorizontal: true });
  });
  btnCerrarBannerFs?.addEventListener('click', () => {
    sonido.clic();
    bannerFsDescartado = true;
    pendienteFullscreenAlTocar = false;
    actualizarBotonesFullscreen();
  });
  btnGirarPantallaCompleta?.addEventListener('click', async () => {
    sonido.clic();
    usuarioSalioFullscreen = false;
    bannerFsDescartado = false;
    const ok = await entrarPantallaCompleta({ bloquearHorizontal: true });
    const { w, h } = tamViewportReal();
    if (w >= h) {
      avisoOrientacion.hidden = true;
    } else if (!ok) {
      mostrarAviso('Gira el móvil en horizontal para pantalla completa', 2200);
    }
  });

  document.getElementById('btn-ignorar-giro').addEventListener('click', () => {
    orientacionIgnorada = true;
    avisoOrientacion.hidden = true;
  });

  const alCambiarFullscreen = () => {
    if (!estaEnPantallaCompleta()) {
      usuarioSalioFullscreen = true;
    } else {
      usuarioSalioFullscreen = false;
      pendienteFullscreenAlTocar = false;
      bloquearHorizontalSiPuede();
    }
    actualizarBotonesFullscreen();
    redimensionarLienzo();
  };
  document.addEventListener('fullscreenchange', alCambiarFullscreen);
  document.addEventListener('webkitfullscreenchange', alCambiarFullscreen);

  document.addEventListener('pointerdown', e => {
    if (!esHorizontalMovil() || !soportaPantallaCompleta() || estaEnPantallaCompleta() || usuarioSalioFullscreen) {
      return;
    }
    if (!pendienteFullscreenAlTocar) return;
    const tgt = e.target;
    if (tgt && tgt.closest && tgt.closest('#btn-cerrar-banner-fs, #btn-fullscreen-inicio, #btn-hud-fullscreen, #btn-pausa-fullscreen, #btn-ignorar-giro')) {
      return;
    }
    pendienteFullscreenAlTocar = false;
    entrarPantallaCompleta({ bloquearHorizontal: true });
  }, { capture: true, passive: true });

  let statsAcum = { saltos: 0, enemigosDerrotados: 0, portalesUsados: 0, canonesUsados: 0 };
  let distStatsPrev = 0;
  let tiempoStatsPrev = 0;
  let relojStats = 0;

  function volcarEstadisticas(extra = {}) {
    if (estado) {
      const distTotal = estado.distanciaRecorrida || 0;
      const dDist = Math.max(0, distTotal - distStatsPrev);
      distStatsPrev = distTotal;
      const dTiempo = Math.max(0, (estado.tiempoNivel || 0) - tiempoStatsPrev);
      tiempoStatsPrev = estado.tiempoNivel || 0;
      const delta = {
        saltos: statsAcum.saltos,
        distanciaM: dDist,
        enemigosDerrotados: statsAcum.enemigosDerrotados,
        portalesUsados: statsAcum.portalesUsados,
        canonesUsados: statsAcum.canonesUsados,
        tiempoJugadoSeg: dTiempo,
        fasesCompletadas: extra.fasesCompletadas || 0
      };
      statsAcum = { saltos: 0, enemigosDerrotados: 0, portalesUsados: 0, canonesUsados: 0 };
      const hayCambios = Object.values(delta).some(v => v > 0);
      if (hayCambios) progreso.sumarEstadisticas(delta);
    } else if (Object.values(extra).some(v => v > 0)) {
      progreso.sumarEstadisticas(extra);
    }
  }

  function activarModoFoto() {
    if (modoActual !== 'jugando' || !estado || estado.metaAlcanzada || estado.tiempoAgotado) return;
    modoFoto = true;
    pausado = true;
    modalPausa.hidden = true;
    hud.hidden = true;
    if (hudFoto) hudFoto.hidden = false;
    actualizarVisibilidadMovil();
  }

  function salirModoFoto(volverAPausa = false) {
    if (!modoFoto) return;
    modoFoto = false;
    if (hudFoto) hudFoto.hidden = true;
    hud.hidden = modoActual !== 'jugando';
    actualizarVisibilidadMovil();
    if (volverAPausa && modoActual === 'jugando') {
      alternarPausa(true);
    } else {
      pausado = false;
    }
  }

  function capturarFoto() {
    if (!estado) return null;
    escena3d.render(camera);
    let url = null;
    try {
      url = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `plataformas-3d-${(faseActual && faseActual.id) || 'foto'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      // Canvas sin permiso de descarga directa
    }
    mostrarAviso('📸 Foto guardada', 1700);
    return url;
  }

  function construirUrlActual(base = location.href.split('?')[0]) {
    if (!faseActual) return base;
    return construirUrlFaseCompartida(base, mundoActual, faseActual, modoContrarreloj);
  }

  async function copiarEnlaceUrl(url) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      // Sin permiso de portapapeles en este contexto
    }
    mostrarAviso('🔗 Enlace copiado al portapapeles', 1900);
    return url;
  }

  function mostrarPantalla(pantalla) {
    if (modoFoto) salirModoFoto(false);
    volcarEstadisticas();
    pantallaInicio.hidden = pantalla !== 'inicio';
    pantallaMundos.hidden = pantalla !== 'mundos';
    pantallaFases.hidden = pantalla !== 'fases';
    if (pantallaAleatoria) pantallaAleatoria.hidden = pantalla !== 'aleatoria';
    if (pantallaConstructor) pantallaConstructor.hidden = pantalla !== 'constructor';
    const enJuego = pantalla === 'juego';
    modoActual = enJuego ? 'jugando' : 'menu';
    hud.hidden = !enJuego;
    if (!enJuego) {
      modalPausa.hidden = true;
      modalMeta.hidden = true;
      if (modalTiempoAgotado) modalTiempoAgotado.hidden = true;
      if (bannerAyudaTramo) bannerAyudaTramo.hidden = true;
      visualizadorFantasma.detener();
      pausado = false;
      gestorPersonaje.anilloAterrizaje.visible = false;
      gestorPersonaje.flechaGuia.visible = false;
      sonido.actualizarEstadoJuego({ enMenu: true, pausado: false });
    } else {
      sonido.setTemaMusical(mundoActual.bioma || 'templado');
    }
    if (pantalla === 'inicio') {
      const tot = progreso.estrellasTotales();
      document.getElementById('inicio-estrellas').textContent = `${tot.conseguidas} / ${tot.posibles}`;
      if (btnRetoDiario) {
        const regDia = progreso.obtenerDesafioDiario(claveDiaActual());
        btnRetoDiario.textContent = regDia ? '📅 Reto del día ✔' : '📅 Reto del día';
      }
      actualizarBotonesAyuda();
    }
    if (pantalla === 'mundos') renderizarMundos();
    if (pantalla === 'fases') renderizarFases(mundoActual.id);
    if (pantalla === 'aleatoria') renderizarPantallaAleatoria();
    if (pantalla === 'constructor') renderizarConstructor();
    actualizarVisibilidadMovil();
  }

  function renderizarTarjetasPersonajes() {
    const elTesoros = document.getElementById('personajes-tesoros');
    if (elTesoros) {
      const tot = progreso.estrellasTotales();
      elTesoros.textContent = `★ ${tot.conseguidas} / ${tot.posibles} · 💰 ${progreso.datos.monedasAcumuladas || 0} monedas · 💎 ${progreso.totalGemasSecretas()} gemas · 🏆 ${progreso.desafiosSuperados()} desafíos`;
    }

    const contPj = document.getElementById('lista-personajes');
    contPj.innerHTML = '';
    CATALOGO_PERSONAJES.forEach((p, idx) => {
      const desbloq = progreso.personajeDesbloqueado(p.id);
      const activo = p.id === (gestorPersonaje.personajeId || personajeInicial);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tarjeta-personaje' + (activo ? ' activo' : '') + (!desbloq ? ' bloqueado' : '');
      btn.dataset.personajeId = p.id;
      btn.innerHTML = `
        <div class="pj-cab">
          <div class="pj-avatar" style="background:${p.color}">${desbloq ? (idx + 1) : '🔒'}</div>
          <div>
            <div class="pj-etiqueta">${desbloq ? p.etiqueta : `🔒 ${p.estrellasReq} ★ o ${p.monedasReq} 💰`}</div>
            <div class="pj-nombre">${p.nombre}</div>
          </div>
        </div>
        <div class="pj-desc">${p.descripcion}</div>
      `;
      btn.addEventListener('click', async () => {
        if (!progreso.personajeDesbloqueado(p.id)) {
          mostrarAviso(`🔒 Consigue ${p.estrellasReq} ★ o ${p.monedasReq} monedas para desbloquear a ${p.nombre}`, 2200);
          return;
        }
        sonido.clic();
        progreso.setPreferencias({ personajeId: p.id });
        await gestorPersonaje.seleccionar(p.id);
        renderizarTarjetasPersonajes();
      });
      contPj.appendChild(btn);
    });

    const contTrajes = document.getElementById('lista-trajes');
    if (contTrajes) {
      contTrajes.innerHTML = '';
      const trajeActual = gestorPersonaje.trajeId || progreso.datos.trajeId || 'clasico';
      for (const t of CATALOGO_TRAJES) {
        const desbloq = progreso.trajeDesbloqueado(t.id);
        const activo = t.id === trajeActual;
        const btnT = document.createElement('button');
        btnT.type = 'button';
        btnT.className = 'tarjeta-traje' + (activo ? ' activo' : '') + (!desbloq ? ' bloqueado' : '');
        btnT.dataset.trajeId = t.id;
        btnT.innerHTML = `
          <div class="traje-top">
            <span class="traje-muestra" style="background:${t.colorMuestra}"></span>
            <span>${t.icono} ${t.nombre}</span>
          </div>
          <div class="traje-req">${!desbloq ? `🔒 ${t.requisitoTxt}` : (activo ? '✔ Equipado' : 'Disponible')}</div>
        `;
        btnT.addEventListener('click', async () => {
          if (!progreso.trajeDesbloqueado(t.id)) {
            mostrarAviso(`🔒 Requiere ${t.requisitoTxt} para desbloquear ${t.nombre}`, 2200);
            return;
          }
          sonido.clic();
          progreso.setPreferencias({ trajeId: t.id });
          await gestorPersonaje.setTraje(t.id);
          renderizarTarjetasPersonajes();
          if (modoActual === 'jugando') mostrarAviso(`${t.icono} Ropa equipada: ${t.nombre}`, 1500);
        });
        contTrajes.appendChild(btnT);
      }
    }

    const contEstelas = document.getElementById('lista-estelas');
    if (contEstelas) {
      contEstelas.innerHTML = '';
      const estActual = progreso.datos.estelaId || 'ninguna';
      for (const est of CATALOGO_ESTELAS) {
        const desbloq = progreso.estelaDesbloqueada(est.id);
        const activo = est.id === estActual;
        const btnE = document.createElement('button');
        btnE.type = 'button';
        btnE.className = 'tarjeta-traje' + (activo ? ' activo' : '') + (!desbloq ? ' bloqueado' : '');
        btnE.dataset.estelaId = est.id;
        btnE.innerHTML = `
          <div class="traje-top">
            <span class="traje-muestra" style="background:${est.color}"></span>
            <span>${est.icono} ${est.nombre}</span>
          </div>
          <div class="traje-req">${!desbloq ? `🔒 ${est.requisitoTxt}` : (activo ? '✔ Equipada' : 'Disponible')}</div>
        `;
        btnE.addEventListener('click', () => {
          if (!progreso.estelaDesbloqueada(est.id)) {
            mostrarAviso(`🔒 Requiere ${est.requisitoTxt} para desbloquear ${est.nombre}`, 2200);
            return;
          }
          sonido.clic();
          progreso.setPreferencias({ estelaId: est.id });
          renderizarTarjetasPersonajes();
          if (modoActual === 'jugando') mostrarAviso(`${est.icono} Estela: ${est.nombre}`, 1500);
        });
        contEstelas.appendChild(btnE);
      }
    }
  }

  const modalLogros = document.getElementById('modal-logros');
  function renderizarLogros() {
    const lista = progreso.evaluarLogros();
    const conseguidos = lista.filter(l => l.conseguido).length;
    const elRes = document.getElementById('logros-resumen');
    if (elRes) {
      elRes.textContent = `🏅 ${conseguidos} / ${lista.length} logros · 💎 ${progreso.totalGemasSecretas()} gemas · 👻 ${progreso.totalFantasmasRecord()} récords`;
    }
    const rej = document.getElementById('lista-logros');
    if (!rej) return;
    rej.innerHTML = '';
    for (const l of lista) {
      const card = document.createElement('div');
      card.className = 'tarjeta-logro ' + (l.conseguido ? 'conseguido' : 'pendiente');
      card.innerHTML = `
        <div class="logro-ico">${l.conseguido ? l.icono : '🔒'}</div>
        <div>
          <div class="logro-tit">${l.titulo}</div>
          <div class="logro-desc">${l.desc}</div>
        </div>
      `;
      rej.appendChild(card);
    }
    if (elListaEstadisticas) {
      const st = progreso.datos.estadisticas || {};
      const items = [
        ['Fases completadas', String(Math.round(st.fasesCompletadas || 0))],
        ['Saltos dados', String(Math.round(st.saltos || 0))],
        ['Distancia recorrida', `${Math.round(st.distanciaM || 0)} m`],
        ['Enemigos derrotados', String(Math.round(st.enemigosDerrotados || 0))],
        ['Cofres abiertos', String(Math.round(st.cofresAbiertos || 0))],
        ['Cañones usados', String(Math.round(st.canonesUsados || 0))],
        ['Portales usados', String(Math.round(st.portalesUsados || 0))],
        ['Tiempo jugado', formatearTiempo(st.tiempoJugadoSeg || 0)]
      ];
      elListaEstadisticas.innerHTML = items.map(([k, v]) => `
        <div class="tarjeta-stat">
          <span>${k}</span>
          <strong>${v}</strong>
        </div>
      `).join('');
    }
  }

  function abrirModalLogros() {
    sonido.clic();
    renderizarLogros();
    if (modalLogros) modalLogros.hidden = false;
  }

  document.getElementById('btn-abrir-logros')?.addEventListener('click', abrirModalLogros);
  document.getElementById('btn-mundos-logros')?.addEventListener('click', abrirModalLogros);
  document.getElementById('btn-cerrar-logros')?.addEventListener('click', () => {
    sonido.clic();
    if (modalLogros) modalLogros.hidden = true;
  });

  function abrirSelectorPersonajes() {
    sonido.clic();
    renderizarTarjetasPersonajes();
    modalPersonajes.hidden = false;
  }

  document.getElementById('btn-abrir-personajes').addEventListener('click', abrirSelectorPersonajes);
  document.getElementById('btn-mundos-personajes').addEventListener('click', abrirSelectorPersonajes);
  document.getElementById('btn-fases-personajes').addEventListener('click', abrirSelectorPersonajes);
  document.getElementById('btn-hud-personaje').addEventListener('click', abrirSelectorPersonajes);
  document.getElementById('btn-pausa-personaje').addEventListener('click', () => {
    modalPausa.hidden = true;
    abrirSelectorPersonajes();
  });
  document.getElementById('btn-cerrar-personajes').addEventListener('click', () => {
    sonido.clic();
    modalPersonajes.hidden = true;
  });

  function renderizarMundos() {
    chkModoLibre.checked = progreso.datos.modoLibre;
    const rej = document.getElementById('rejilla-mundos');
    rej.innerHTML = '';
    for (const m of MUNDOS) {
      const est = progreso.estrellasMundo(m.id);
      const abierto = progreso.mundoDesbloqueado(m.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tarjeta-mundo';
      btn.style.background = m.colorFondo;
      btn.disabled = !abierto;
      btn.dataset.mundoId = m.id;
      btn.innerHTML = `
        <div class="mundo-top">
          <span>Mundo ${m.numero}</span>
          <span>${abierto ? `★ ${est.conseguidas} / ${est.posibles}` : '🔒 Bloqueado'}</span>
        </div>
        <h3>${m.nombre}</h3>
        <p>${m.descripcion}</p>
      `;
      btn.addEventListener('click', () => {
        sonido.clic();
        mundoActual = m;
        mostrarPantalla('fases');
      });
      rej.appendChild(btn);
    }
  }

  function actualizarBotonesModo() {
    if (btnModoNormal) btnModoNormal.classList.toggle('activo', !modoContrarreloj);
    if (btnModoContra) btnModoContra.classList.toggle('activo', modoContrarreloj);
    if (btnRandNormal) btnRandNormal.classList.toggle('activo', !modoContrarreloj);
    if (btnRandContra) btnRandContra.classList.toggle('activo', modoContrarreloj);
  }

  function renderizarPantallaAleatoria() {
    if (!rejillaTiposAleatoria) return;
    actualizarBotonesModo();
    if (selRandRecorrido) selRandRecorrido.value = configAleatoria.recorridoId;
    if (selRandMundo) selRandMundo.value = configAleatoria.mundoId;
    if (selRandDificultad) selRandDificultad.value = configAleatoria.dificultadId;
    if (selRandLongitud) selRandLongitud.value = configAleatoria.longitudId;
    if (inpRandSemilla) inpRandSemilla.value = configAleatoria.semilla ? String(configAleatoria.semilla) : '';

    rejillaTiposAleatoria.innerHTML = '';
    for (const tipo of TIPOS_FASE_ALEATORIA) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tarjeta-tipo-aleatoria' + (configAleatoria.tipoId === tipo.id ? ' activo' : '');
      btn.dataset.tipoId = tipo.id;
      btn.innerHTML = `
        <div class="tipo-rand-cab">
          <span class="tipo-rand-icono">${tipo.icono}</span>
          <span class="tipo-rand-badge">${tipo.etiqueta}</span>
        </div>
        <h3>${tipo.nombre}</h3>
        <p>${tipo.descripcion}</p>
      `;
      btn.addEventListener('click', () => {
        sonido.clic();
        configAleatoria.tipoId = tipo.id;
        renderizarPantallaAleatoria();
      });
      rejillaTiposAleatoria.appendChild(btn);
    }
  }

  function abrirGeneradorAleatoria(mundoId) {
    if (mundoId) configAleatoria.mundoId = mundoId;
    mostrarPantalla('aleatoria');
  }

  function generarYJugarAleatoria(opts = {}) {
    sonido.desbloquear();
    const usarSorpresa = !!opts.sorpresa;
    const req = usarSorpresa
      ? generarFaseSorpresa(opts.contrarreloj != null ? opts.contrarreloj : modoContrarreloj)
      : generarFaseAleatoria(Object.assign({}, configAleatoria, opts));
    if (!usarSorpresa) {
      if (opts.tipoId) configAleatoria.tipoId = opts.tipoId;
      if (opts.recorridoId) configAleatoria.recorridoId = opts.recorridoId;
      if (opts.mundoId) configAleatoria.mundoId = opts.mundoId;
      if (opts.dificultadId) configAleatoria.dificultadId = opts.dificultadId;
      if (opts.longitudId) configAleatoria.longitudId = opts.longitudId;
      configAleatoria.semilla = null;
    }
    cargarFase(req.mundo, req.fase, true, {
      contrarreloj: opts.contrarreloj != null ? opts.contrarreloj : modoContrarreloj
    });
    return req;
  }

  function renderizarFases(mundoId) {
    mundoActual = obtenerMundo(mundoId);
    document.getElementById('fases-titulo-mundo').textContent = `Mundo ${mundoActual.numero} · ${mundoActual.nombre}`;
    document.getElementById('fases-desc-mundo').textContent = mundoActual.descripcion;
    actualizarBotonesModo();
    const rej = document.getElementById('rejilla-fases');
    rej.innerHTML = '';
    for (const f of mundoActual.fases) {
      const abierta = progreso.estaDesbloqueada(f.id);
      const res = progreso.resultadoFase(f.id);
      const estrellas = res ? res.estrellas : 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tarjeta-fase' + (f.esDesafio ? ' desafio-mundo' : '') + (f.esEspecial ? ' especial-mundo' : '');
      btn.disabled = !abierta;
      btn.dataset.faseId = f.id;
      const limite = f.tiempoContra || Math.round(f.metaTiempo * 0.85) || 90;
      const usaContra = modoContrarreloj || !!f.forzarContrarreloj;
      let marcas;
      if (!abierta && f.esDesafio) {
        const estBase = progreso.estrellasBaseMundo(mundoActual.id);
        marcas = `🔒 Consigue ${f.estrellasRequeridas || 8} ★ en este mundo (${estBase}/${f.estrellasRequeridas || 8})`;
      } else if (usaContra) {
        marcas = res && res.contraSuperado
          ? `⏱ Mejor: ${formatearTiempo(res.contraMejorTiempo)} · ${res.contraMedalla || ''}`
          : `⏱ Límite: ${formatearTiempo(limite)} · +5 s por aro`;
      } else {
        marcas = res
          ? `Mejor: ${formatearTiempo(res.mejorTiempo)} · 💰 ${res.mejorMonedas}/${res.totalMonedas}`
          : `Objetivo: ${formatearTiempo(f.metaTiempo)}`;
      }
      const nGemasF = progreso.gemasFase(f.id);
      const nMedF = progreso.medallonesFase(f.id).length;
      const tieneFantRec = !!progreso.obtenerFantasmaRecord(f.id);
      const medallaC = res && (res.contraMedalla || res.medallaContra);
      const iconoMed = medallaC === 'oro' ? '🥇' : medallaC === 'plata' ? '🥈' : (medallaC === 'bronce' ? '🥉' : '');
      const badges = [];
      if (nMedF > 0) badges.push(`<span class="badge-fase medallon">🌟 ${nMedF}/3</span>`);
      if (nGemasF > 0) badges.push(`<span class="badge-fase gema">💎 ${nGemasF}</span>`);
      if (tieneFantRec) badges.push('<span class="badge-fase fantasma">👻 Récord</span>');
      if (iconoMed) badges.push(`<span class="badge-fase medalla">${iconoMed} ${medallaC}</span>`);
      const etqDer = !abierta
        ? (f.esDesafio ? `🔒 ★ ${f.estrellasRequeridas || 8}` : '🔒')
        : (f.esDesafio ? (f.tipoDesafio === 'reloj' ? '⏱ Carrera' : '⛰ Escalada') : (f.esEspecial ? '✨ Especial' : etiquetaDificultad(f.dificultad)));
      btn.innerHTML = `
        <div class="fase-cab">
          <span>${f.esDesafio ? `🏆 Desafío ${f.id}` : (f.esEspecial ? `✨ Especial ${f.id}` : `Fase ${f.id}`)}</span>
          <span>${etqDer}</span>
        </div>
        <h3>${f.nombre}</h3>
        ${f.resumen ? `<div class="fase-resumen">${f.resumen}</div>` : ''}
        <div class="fase-estrellas">${textoEstrellas(estrellas)}</div>
        <div class="fase-marcas">${marcas}</div>
        ${badges.length ? `<div class="fase-insignias">${badges.join('')}</div>` : ''}
      `;
      btn.addEventListener('click', () => {
        sonido.clic();
        cargarFase(mundoActual, f, true, f.forzarContrarreloj ? { contrarreloj: true } : {});
      });
      rej.appendChild(btn);
    }
  }

  if (btnModoNormal) {
    btnModoNormal.addEventListener('click', () => {
      sonido.clic();
      modoContrarreloj = false;
      renderizarFases(mundoActual.id);
    });
  }
  if (btnModoContra) {
    btnModoContra.addEventListener('click', () => {
      sonido.clic();
      modoContrarreloj = true;
      renderizarFases(mundoActual.id);
    });
  }

  chkModoLibre.addEventListener('change', () => {
    sonido.clic();
    progreso.setModoLibre(chkModoLibre.checked);
    renderizarMundos();
  });

  function iniciarDesafioDiario() {
    sonido.desbloquear();
    const req = generarDesafioDelDia();
    cargarFase(req.mundo, req.fase, true, { contrarreloj: true });
    return req;
  }

  btnRetoDiario?.addEventListener('click', () => {
    sonido.clic();
    iniciarDesafioDiario();
  });
  btnPausaFoto?.addEventListener('click', () => {
    sonido.clic();
    activarModoFoto();
  });
  btnFotoCapturar?.addEventListener('click', () => {
    sonido.clic();
    capturarFoto();
  });
  btnFotoCentrar?.addEventListener('click', () => {
    sonido.clic();
    if (estado) camara.reiniciarA(estado);
  });
  btnFotoSalir?.addEventListener('click', () => {
    sonido.clic();
    salirModoFoto(true);
  });
  btnRandCopiarEnlace?.addEventListener('click', () => {
    sonido.clic();
    const semInput = Number(inpRandSemilla?.value);
    const semFinal = Number.isFinite(semInput) && semInput > 0
      ? Math.floor(semInput)
      : (configAleatoria.semilla || crearSemillaAleatoria());
    configAleatoria.semilla = semFinal;
    if (inpRandSemilla) inpRandSemilla.value = String(semFinal);
    const prev = generarFaseAleatoria(Object.assign({}, configAleatoria, { semilla: semFinal }));
    const url = construirUrlFaseCompartida(location.href.split('?')[0], prev.mundo, prev.fase, modoContrarreloj);
    copiarEnlaceUrl(url);
  });
  btnMetaCopiarEnlace?.addEventListener('click', () => {
    sonido.clic();
    copiarEnlaceUrl(construirUrlActual());
  });

  document.getElementById('btn-abrir-mundos').addEventListener('click', () => {
    sonido.clic();
    mostrarPantalla('mundos');
  });
  document.getElementById('btn-abrir-aleatoria')?.addEventListener('click', () => {
    sonido.clic();
    abrirGeneradorAleatoria();
  });
  document.getElementById('btn-fase-mundos-nuevos')?.addEventListener('click', () => {
    sonido.desbloquear();
    sonido.clic();
    const { mundo, fase } = obtenerFase('1-6');
    cargarFase(mundo, fase, true);
  });
  document.getElementById('btn-fase-artesanal')?.addEventListener('click', () => {
    sonido.desbloquear();
    sonido.clic();
    const { mundo, fase } = obtenerFase('1-7');
    cargarFase(mundo, fase, true);
  });
  document.getElementById('btn-mundos-aleatoria')?.addEventListener('click', () => {
    sonido.clic();
    abrirGeneradorAleatoria();
  });
  const ETIQUETAS_RIVAL = { plata: 'Plata', oro: 'Oro', record: 'Tu récord' };
  const ORDEN_RIVAL = ['plata', 'oro', 'record'];
  function rivalTipoActual() {
    const r = progreso.datos.rivalContra;
    return ORDEN_RIVAL.includes(r) ? r : 'oro';
  }
  function actualizarBotonesRival() {
    const txt = `👻 Rival: ${ETIQUETAS_RIVAL[rivalTipoActual()]}`;
    if (btnFasesRival) btnFasesRival.textContent = txt;
    if (btnPausaRival) btnPausaRival.textContent = txt;
  }
  function ciclarRivalContra() {
    const idx = ORDEN_RIVAL.indexOf(rivalTipoActual());
    const sig = ORDEN_RIVAL[(idx + 1) % ORDEN_RIVAL.length];
    progreso.setPreferencias({ rivalContra: sig });
    actualizarBotonesRival();
    mostrarAviso(`👻 Rival de Contrarreloj: ${ETIQUETAS_RIVAL[sig]}`, 1500);
    return sig;
  }
  actualizarBotonesRival();
  btnFasesRival?.addEventListener('click', () => {
    sonido.clic();
    ciclarRivalContra();
  });
  btnPausaRival?.addEventListener('click', () => {
    sonido.clic();
    ciclarRivalContra();
  });

  const configConstructor = {
    mundoId: 'aurora',
    horaId: 'noche',
    entorno: 'islas',
    trazado: 'herradura',
    bloques: ['aldea', 'salto_canon', 'castillo'],
    dificultadId: 'media',
    semilla: 6101
  };
  const listaBloquesConst = document.getElementById('lista-bloques-constructor');
  const cadenaConst = document.getElementById('cadena-constructor');
  const elConstCuentaBloques = document.getElementById('const-cuenta-bloques');
  const selConstMundo = document.getElementById('sel-const-mundo');
  const selConstHora = document.getElementById('sel-const-hora');
  const selConstEntorno = document.getElementById('sel-const-entorno');
  const selConstTrazado = document.getElementById('sel-const-trazado');
  const selConstDif = document.getElementById('sel-const-dificultad');
  const inpConstSemilla = document.getElementById('inp-const-semilla');
  const btnConstNormal = document.getElementById('btn-const-normal');
  const btnConstContra = document.getElementById('btn-const-contra');

  function renderizarConstructor() {
    if (!listaBloquesConst || !cadenaConst) return;
    if (btnConstNormal) btnConstNormal.classList.toggle('activo', !modoContrarreloj);
    if (btnConstContra) btnConstContra.classList.toggle('activo', modoContrarreloj);
    if (selConstMundo) selConstMundo.value = configConstructor.mundoId;
    if (selConstHora) selConstHora.value = configConstructor.horaId;
    if (selConstEntorno) selConstEntorno.value = configConstructor.entorno;
    if (selConstTrazado) selConstTrazado.value = configConstructor.trazado;
    if (selConstDif) selConstDif.value = configConstructor.dificultadId;
    if (inpConstSemilla) inpConstSemilla.value = String(configConstructor.semilla || 6101);
    if (elConstCuentaBloques) elConstCuentaBloques.textContent = String(configConstructor.bloques.length);

    listaBloquesConst.innerHTML = '';
    const lleno = configConstructor.bloques.length >= 5;
    for (const b of BLOQUES_CONSTRUCTOR) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip-bloque-const';
      chip.disabled = lleno;
      chip.dataset.bloqueId = b.id;
      chip.innerHTML = `<span>${b.icono}</span><span>${b.nombre}</span>`;
      chip.addEventListener('click', () => {
        if (configConstructor.bloques.length >= 5) return;
        sonido.clic();
        configConstructor.bloques.push(b.id);
        renderizarConstructor();
      });
      listaBloquesConst.appendChild(chip);
    }

    cadenaConst.innerHTML = '';
    configConstructor.bloques.forEach((bId, idx) => {
      const meta = BLOQUES_CONSTRUCTOR.find(x => x.id === bId) || { icono: '🧩', nombre: bId };
      const tag = document.createElement('span');
      tag.className = 'paso-cadena';
      tag.innerHTML = `<span>${idx + 1}. ${meta.icono} ${meta.nombre}</span>`;
      if (configConstructor.bloques.length > 2) {
        const q = document.createElement('button');
        q.type = 'button';
        q.className = 'paso-cadena-quitar';
        q.title = 'Quitar tramo';
        q.textContent = '✕';
        q.addEventListener('click', () => {
          sonido.clic();
          configConstructor.bloques.splice(idx, 1);
          renderizarConstructor();
        });
        tag.appendChild(q);
      }
      cadenaConst.appendChild(tag);
    });
  }

  function abrirConstructor(mundoId) {
    if (mundoId) configConstructor.mundoId = mundoId;
    mostrarPantalla('constructor');
  }

  function construirYJugarCustom(opts = {}) {
    sonido.desbloquear();
    const cfg = Object.assign({}, configConstructor, opts);
    Object.assign(configConstructor, {
      mundoId: cfg.mundoId,
      horaId: cfg.horaId,
      entorno: cfg.entorno,
      trazado: cfg.trazado,
      bloques: Array.isArray(cfg.bloques) ? cfg.bloques.slice() : configConstructor.bloques,
      dificultadId: cfg.dificultadId,
      semilla: Number(cfg.semilla) || configConstructor.semilla
    });
    const req = generarFaseCustom(configConstructor);
    cargarFase(req.mundo, req.fase, true, {
      contrarreloj: opts.contrarreloj != null ? !!opts.contrarreloj : modoContrarreloj
    });
    return req;
  }

  document.getElementById('btn-abrir-constructor')?.addEventListener('click', () => { sonido.clic(); abrirConstructor(); });
  document.getElementById('btn-mundos-constructor')?.addEventListener('click', () => { sonido.clic(); abrirConstructor(); });
  document.getElementById('btn-rand-constructor')?.addEventListener('click', () => { sonido.clic(); abrirConstructor(); });
  document.getElementById('btn-constructor-volver')?.addEventListener('click', () => { sonido.clic(); mostrarPantalla('inicio'); });
  document.getElementById('btn-const-limpiar')?.addEventListener('click', () => {
    sonido.clic();
    configConstructor.bloques = ['aldea', 'castillo'];
    renderizarConstructor();
  });
  document.getElementById('btn-const-aleatorio')?.addEventListener('click', () => {
    sonido.clic();
    configConstructor.semilla = crearSemillaAleatoria();
    const pool = BLOQUES_CONSTRUCTOR.map(b => b.id);
    const n = 3 + Math.floor(Math.random() * 3);
    configConstructor.bloques = Array.from({ length: n }, () => pool[Math.floor(Math.random() * pool.length)]);
    renderizarConstructor();
  });
  document.getElementById('btn-const-tirar-semilla')?.addEventListener('click', () => {
    sonido.clic();
    configConstructor.semilla = crearSemillaAleatoria();
    renderizarConstructor();
  });
  selConstMundo?.addEventListener('change', () => { sonido.clic(); configConstructor.mundoId = selConstMundo.value; });
  selConstHora?.addEventListener('change', () => { sonido.clic(); configConstructor.horaId = selConstHora.value; });
  selConstEntorno?.addEventListener('change', () => { sonido.clic(); configConstructor.entorno = selConstEntorno.value; });
  selConstTrazado?.addEventListener('change', () => { sonido.clic(); configConstructor.trazado = selConstTrazado.value; });
  selConstDif?.addEventListener('change', () => { sonido.clic(); configConstructor.dificultadId = selConstDif.value; });
  inpConstSemilla?.addEventListener('input', () => {
    const v = Number(inpConstSemilla.value);
    if (Number.isFinite(v) && v > 0) configConstructor.semilla = Math.floor(v);
  });
  btnConstNormal?.addEventListener('click', () => { sonido.clic(); modoContrarreloj = false; actualizarBotonesModo(); renderizarConstructor(); });
  btnConstContra?.addEventListener('click', () => { sonido.clic(); modoContrarreloj = true; actualizarBotonesModo(); renderizarConstructor(); });
  document.getElementById('btn-const-copiar-enlace')?.addEventListener('click', () => {
    sonido.clic();
    const url = construirUrlFaseCustom(location.href.split('?')[0], configConstructor, modoContrarreloj);
    copiarEnlaceUrl(url);
  });
  document.getElementById('btn-const-jugar')?.addEventListener('click', () => {
    sonido.clic();
    construirYJugarCustom();
  });

  document.getElementById('btn-fases-aleatoria')?.addEventListener('click', () => {
    sonido.clic();
    abrirGeneradorAleatoria(mundoActual.id);
  });
  document.getElementById('btn-aleatoria-volver')?.addEventListener('click', () => {
    sonido.clic();
    mostrarPantalla('inicio');
  });
  document.getElementById('btn-aleatoria-sorpresa-top')?.addEventListener('click', () => {
    sonido.clic();
    generarYJugarAleatoria({ sorpresa: true });
  });
  document.getElementById('btn-rand-sorpresa')?.addEventListener('click', () => {
    sonido.clic();
    generarYJugarAleatoria({ sorpresa: true });
  });
  document.getElementById('btn-rand-jugar')?.addEventListener('click', () => {
    sonido.clic();
    const sem = Number(inpRandSemilla?.value);
    generarYJugarAleatoria({
      semilla: Number.isFinite(sem) && sem > 0 ? Math.floor(sem) : null
    });
  });
  document.getElementById('btn-rand-tirar-semilla')?.addEventListener('click', () => {
    sonido.clic();
    configAleatoria.semilla = crearSemillaAleatoria();
    if (inpRandSemilla) inpRandSemilla.value = String(configAleatoria.semilla);
  });
  selRandRecorrido?.addEventListener('change', () => {
    sonido.clic();
    configAleatoria.recorridoId = selRandRecorrido.value;
  });
  selRandMundo?.addEventListener('change', () => {
    sonido.clic();
    configAleatoria.mundoId = selRandMundo.value;
  });
  selRandDificultad?.addEventListener('change', () => {
    sonido.clic();
    configAleatoria.dificultadId = selRandDificultad.value;
  });
  selRandLongitud?.addEventListener('change', () => {
    sonido.clic();
    configAleatoria.longitudId = selRandLongitud.value;
  });
  inpRandSemilla?.addEventListener('input', () => {
    const v = Number(inpRandSemilla.value);
    configAleatoria.semilla = Number.isFinite(v) && v > 0 ? Math.floor(v) : null;
  });
  btnRandNormal?.addEventListener('click', () => {
    sonido.clic();
    modoContrarreloj = false;
    actualizarBotonesModo();
  });
  btnRandContra?.addEventListener('click', () => {
    sonido.clic();
    modoContrarreloj = true;
    actualizarBotonesModo();
  });
  document.getElementById('btn-mundos-volver').addEventListener('click', () => {
    sonido.clic();
    mostrarPantalla('inicio');
  });
  document.getElementById('btn-fases-volver').addEventListener('click', () => {
    sonido.clic();
    mostrarPantalla('mundos');
  });
  document.getElementById('btn-jugar-rapido').addEventListener('click', () => {
    sonido.desbloquear();
    sonido.clic();
    const { mundo, fase } = progreso.primeraFasePendiente();
    cargarFase(mundo, fase, true);
  });

  function cargarFase(mundo, fase, entrarAJugar, opciones = {}) {
    if (opciones.contrarreloj != null) {
      modoContrarreloj = !!opciones.contrarreloj;
      actualizarBotonesModo();
    } else if (fase.forzarContrarreloj) {
      modoContrarreloj = true;
      actualizarBotonesModo();
    }
    mundoActual = mundo;
    faseActual = fase;
    const maxIntentos = fase.aleatoria ? 6 : 1;
    let escCreado = null;
    for (let intento = 0; intento < maxIntentos; intento++) {
      escCreado = E.crear({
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
        inicioCorto: fase.inicioCorto,
        variarBloques: fase.variarBloques,
        santuarioMundos: !!fase.santuarioMundos,
        cieloDinamico: !!fase.cieloDinamico,
        nubes: fase.nubes,
        hora: fase.hora != null ? fase.hora : mundo.hora,
        niebla: mundo.niebla
      });
      if (escCreado.juego?.jugable) break;
      if (fase.aleatoria) {
        fase.semilla = (Number(fase.semilla) || 1000) + 1;
        fase.id = `rand-${fase.tipoId || 'variada'}-${fase.semilla}`;
        fase.nombre = /#\d+$/.test(fase.nombre || '')
          ? fase.nombre.replace(/#\d+$/, `#${fase.semilla}`)
          : `${fase.tipoCorto || 'Aleatoria'} #${fase.semilla}`;
      }
    }
    esc = escCreado;
    escena3d.construir(esc);
    colisiones = prepararColisionesNivel(esc, E);
    construirHitosAvance();
    const tiempoLimite = fase.tiempoContra || Math.round((fase.metaTiempo || 100) * 0.85);
    estado = crearEstadoJugador(colisiones, {
      contrarreloj: modoContrarreloj,
      tiempoLimite,
      modoAyuda: progreso.datos.modoAyuda
    });
    visualizadorFantasma.detener();
    visualizadorFantasmaRecord.detener();
    grabacionCarrera = [[0, estado.x, estado.y, estado.z, estado.yaw]];
    relojMuestraGrabacion = 0;
    estadosRastrilloPrev.clear();
    cascadasNivel = (esc.elementos || [])
      .filter(el => el.tipo === 'cortina_cascada' || el.tipo === 'cascada')
      .map(el => ({ x: el.x, z: el.z }));
    if (modoContrarreloj) {
      const modoRival = rivalTipoActual();
      const regFant = (!fase.aleatoria || fase.esCustom) ? progreso.obtenerFantasmaRecord(fase.id) : null;
      if (modoRival === 'record' && regFant) {
        visualizadorFantasmaRecord.iniciar(regFant, { estilo: 'record', etiqueta: 'Tu récord' });
      } else {
        const baseT = fase.tiempoContra || Math.round((fase.metaTiempo || 100) * 0.72);
        const factorRival = modoRival === 'plata' ? 0.92 : 0.76;
        const tRival = Math.max(18, Math.round(baseT * factorRival));
        const rutaIA = generarRutaRivalContrarreloj(esc, colisiones, E, tRival);
        if (rutaIA) {
          visualizadorFantasmaRecord.iniciar(rutaIA, {
            estilo: modoRival === 'plata' ? 'plata' : 'oro',
            etiqueta: modoRival === 'plata' ? 'Rival Plata' : 'Rival Oro'
          });
        }
      }
    }
    if (elRivalHud) {
      elRivalHud.hidden = !visualizadorFantasmaRecord.activo;
      elRivalHud.classList.remove('delante', 'detras');
      if (visualizadorFantasmaRecord.activo) {
        elRivalHud.textContent = `👻 ${visualizadorFantasmaRecord.etiqueta || 'Rival'}`;
      }
    }
    for (const med of colisiones.medallonesEstrella || []) {
      const objM = escena3d.objetos.get(med.id);
      if (objM) objM.visible = !med.recogida;
    }
    while (grupoAtaquesEnemigos.children.length) {
      grupoAtaquesEnemigos.remove(grupoAtaquesEnemigos.children[0]);
    }
    if (bannerAyudaTramo) bannerAyudaTramo.hidden = true;
    actualizarBotonesAyuda();
    for (const aro of colisiones.arosTiempo || []) {
      const obj = escena3d.objetos.get(aro.id);
      if (obj) obj.visible = modoContrarreloj;
    }
    reiniciarClimaAmbiental(mundo.bioma || 'templado', true, estado.x, estado.y, estado.z);
    animTrampolines.clear();
    firmaPoderesHud = '';
    if (elPoderes) elPoderes.innerHTML = '';
    if (elCombo) elCombo.hidden = true;
    if (pillTiempo) pillTiempo.classList.remove('alerta-tiempo');
    if (hudJefe) hudJefe.hidden = true;
    camara.reiniciarA(estado);
    const prefijoContra = modoContrarreloj ? '⏱ ' : '';
    elFase.textContent = fase.esCustom
      ? `${prefijoContra}🧱 ${fase.nombre}`
      : fase.aleatoria
        ? `${prefijoContra}🎲 ${fase.nombre}`
        : `${prefijoContra}${fase.id} · ${fase.nombre}`;
    if (btnPausaOtraAleatoria) btnPausaOtraAleatoria.hidden = !fase.aleatoria || !!fase.esCustom;
    if (btnContraOtraAleatoria) btnContraOtraAleatoria.hidden = !fase.aleatoria || !!fase.esCustom;
    modalPausa.hidden = true;
    modalMeta.hidden = true;
    if (modalTiempoAgotado) modalTiempoAgotado.hidden = true;
    if (hudFoto) hudFoto.hidden = true;
    modoFoto = false;
    pausado = false;
    statsAcum = { saltos: 0, enemigosDerrotados: 0, portalesUsados: 0, canonesUsados: 0 };
    distStatsPrev = 0;
    tiempoStatsPrev = 0;
    relojStats = 0;

    if (entrarAJugar) {
      sonido.setTemaMusical(mundo.bioma || 'templado');
      mostrarPantalla('juego');
      if (esDispositivoMovil() && !estaEnPantallaCompleta() && !usuarioSalioFullscreen) {
        const conGesto = !navigator.userActivation || navigator.userActivation.isActive;
        if (conGesto) entrarPantallaCompleta({ bloquearHorizontal: true });
      }
      mostrarAviso(
        modoContrarreloj
          ? `⏱ Contrarreloj · ${fase.nombre} (${formatearTiempo(tiempoLimite)})`
          : `${mundo.nombre} — ${fase.nombre}`,
        2200
      );
    }
  }

  function alternarPausa(forzar) {
    if (modoActual !== 'jugando' || (estado && (estado.metaAlcanzada || estado.tiempoAgotado))) return;
    if (modoFoto) {
      salirModoFoto(true);
      return;
    }
    pausado = forzar != null ? forzar : !pausado;
    modalPausa.hidden = !pausado;
    aplicarAjustesMovil();
    actualizarBotonesFullscreen();
    document.getElementById('pausa-info').textContent =
      `Fase ${faseActual.id} · ${faseActual.nombre} (${esc.juego.recorrido} m)`;
  }

  function reiniciarNivel() {
    sonido.clic();
    cargarFase(mundoActual, faseActual, true);
    mostrarAviso('Fase reiniciada', 1300);
  }

  document.getElementById('btn-pausa').addEventListener('click', () => { sonido.clic(); alternarPausa(); });
  document.getElementById('btn-continuar').addEventListener('click', () => { sonido.clic(); alternarPausa(false); });
  document.getElementById('btn-reiniciar-fase').addEventListener('click', reiniciarNivel);
  document.getElementById('btn-repetir').addEventListener('click', reiniciarNivel);
  document.getElementById('btn-contra-reintentar')?.addEventListener('click', reiniciarNivel);
  btnPausaOtraAleatoria?.addEventListener('click', () => {
    sonido.clic();
    generarYJugarAleatoria({ semilla: null });
  });
  btnContraOtraAleatoria?.addEventListener('click', () => {
    sonido.clic();
    generarYJugarAleatoria({ semilla: null });
  });
  btnMetaConfigAleatoria?.addEventListener('click', () => {
    sonido.clic();
    mostrarPantalla('aleatoria');
  });
  document.getElementById('btn-contra-mundos')?.addEventListener('click', () => {
    sonido.clic();
    if (modalTiempoAgotado) modalTiempoAgotado.hidden = true;
    mostrarPantalla('mundos');
  });
  document.getElementById('btn-pausa-mundos').addEventListener('click', () => {
    sonido.clic();
    mostrarPantalla('mundos');
  });
  document.getElementById('btn-meta-mundos').addEventListener('click', () => {
    sonido.clic();
    mostrarPantalla('mundos');
  });
  document.getElementById('btn-siguiente-fase').addEventListener('click', () => {
    sonido.clic();
    if (faseActual && faseActual.aleatoria) {
      generarYJugarAleatoria({ semilla: null });
      return;
    }
    const sig = progreso.siguienteFaseJugable(faseActual.id);
    if (sig) cargarFase(sig.mundo, sig.fase, true, sig.fase.forzarContrarreloj ? { contrarreloj: true } : {});
    else mostrarPantalla('mundos');
  });
  document.getElementById('btn-reaparecer').addEventListener('click', () => {
    if (modoActual !== 'jugando') return;
    sonido.clic();
    reaparecerJugador(estado, colisiones);
    camara.reiniciarA(estado);
    mostrarAviso('Vuelta al punto de control', 1400);
  });

  // Atajos rápidos 1-6 para cambiar de personaje con teclas
  window.addEventListener('keydown', e => {
    sonido.desbloquear();
    if (e.code === 'Escape' && modoFoto) {
      salirModoFoto(true);
      return;
    }
    const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].indexOf(e.code);
    if (idx >= 0 && CATALOGO_PERSONAJES[idx]) {
      const p = CATALOGO_PERSONAJES[idx];
      if (!progreso.personajeDesbloqueado(p.id)) {
        mostrarAviso(`🔒 ${p.nombre}: requiere ${p.estrellasReq} ★ o ${p.monedasReq} monedas`, 2000);
        return;
      }
      progreso.setPreferencias({ personajeId: p.id });
      gestorPersonaje.seleccionar(p.id);
    }
  });
  window.addEventListener('pointerdown', () => sonido.desbloquear(), { passive: true });

  controles = new GestorControles({
    lienzo: cont,
    elJoystick: document.getElementById('joystick'),
    elPalanca: document.getElementById('palanca'),
    elBotonSalto: document.getElementById('btn-salto-movil'),
    elBotonImpulso: document.getElementById('btn-impulso-movil'),
    elBotonPicado: document.getElementById('btn-picado-movil'),
    alPausar: () => alternarPausa(),
    alReiniciar: () => {
      if (modoActual !== 'jugando' || modoFoto) return;
      reaparecerJugador(estado, colisiones);
      camara.reiniciarA(estado);
      mostrarAviso('Vuelta al punto de control', 1400);
    },
    alMoverCamara: (dy, dp) => {
      if (modoActual === 'jugando' && (!pausado || modoFoto)) camara.ajustarAngulo(dy, dp);
    }
  });
  aplicarAjustesMovil();

  function manejarCambioOrientacion() {
    const { w, h } = tamViewportReal();
    const tactil = esDispositivoMovil();
    const esVerticalAhora = tactil && h > w * 1.05;
    const esHorizontalAhora = tactil && w >= h;
    if (esHorizontalAhora) {
      orientacionIgnorada = false;
      try { window.scrollTo(0, 0); } catch {}
      if (eraVerticalMovil && soportaPantallaCompleta() && !estaEnPantallaCompleta() && !usuarioSalioFullscreen) {
        entrarPantallaCompleta({ bloquearHorizontal: true }).then(ok => {
          if (!ok) {
            pendienteFullscreenAlTocar = true;
            actualizarBotonesFullscreen();
          }
        });
      }
    }
    eraVerticalMovil = esVerticalAhora;
    redimensionarLienzo();
    clearTimeout(timerReajuste1);
    clearTimeout(timerReajuste2);
    timerReajuste1 = setTimeout(redimensionarLienzo, 160);
    timerReajuste2 = setTimeout(redimensionarLienzo, 380);
  }

  window.addEventListener('resize', manejarCambioOrientacion);
  window.addEventListener('orientationchange', manejarCambioOrientacion);
  window.visualViewport?.addEventListener('resize', redimensionarLienzo);
  try {
    screen.orientation?.addEventListener?.('change', manejarCambioOrientacion);
  } catch {}

  function sincronizarPlataformasDinamicas(dt) {
    if (!colisiones || !colisiones.plataformas) return;
    for (const pl of colisiones.plataformas) {
      if (!pl.movil && !pl.fragil && !pl.rebote && !pl.balancin && !pl.volteo && !pl.colgante) continue;
      const obj = escena3d.objetos.get(pl.id);
      if (!obj) continue;

      if (pl.balancin) {
        const pivB = obj.children[0]?.userData?.pivoteBalancin || obj.userData?.pivoteBalancin;
        if (pivB) {
          if (pl.balancin.eje === 'z') pivB.rotation.x = pl.balancin.angActual;
          else pivB.rotation.z = -pl.balancin.angActual;
        }
      }

      if (pl.volteo) {
        const pivV = obj.children[0]?.userData?.pivoteVolteo || obj.userData?.pivoteVolteo;
        if (pivV) pivV.rotation.x = pl.volteo.anguloVolteo || 0;
        else obj.visible = pl.volteo.estadoVolteo !== 'volteada';
      }

      if (pl.colgante) {
        const pivC = obj.children[0]?.userData?.pivoteColgante || obj.userData?.pivoteColgante;
        if (pivC) {
          if (pl.colgante.eje === 'z') pivC.rotation.x = pl.colgante.angActual || 0;
          else pivC.rotation.z = -(pl.colgante.angActual || 0);
        }
      }

      if (pl.fragil) {
        if (pl.estadoFragil === 'caida') {
          obj.visible = false;
          continue;
        }
        obj.visible = true;
        if (pl.estadoFragil === 'temblando') {
          const prog = pl.tFragil / pl.duracionTemblor;
          const vib = Math.sin(pl.tFragil * 56) * 0.07;
          obj.position.set(pl.x + vib, pl.yTop - pl.grosor - 0.12 * prog, pl.z - vib * 0.6);
        } else {
          obj.position.set(pl.x, pl.yTop - pl.grosor, pl.z);
        }
      } else if (pl.movil) {
        obj.position.set(pl.x, pl.yTop - pl.grosor, pl.z);
      }

      if (pl.rebote > 0) {
        const ud = obj.children[0]?.userData || obj.userData;
        const tapa = ud?.tapaTrampolin;
        const muelle = ud?.muelleTrampolin;
        const topBase = ud?.topTrampolin || pl.grosor;
        const tAnim = animTrampolines.get(pl.id);
        if (tAnim > 0) {
          const nuevo = Math.max(0, tAnim - dt);
          animTrampolines.set(pl.id, nuevo);
          const f = 1 - nuevo / 0.42;
          const estira = Math.sin(f * Math.PI * 2.5) * (1 - f) * 0.35;
          if (tapa) tapa.position.y = topBase + estira;
          if (muelle) muelle.scale.y = Math.max(0.4, 1 + estira * 1.4);
          if (nuevo === 0) animTrampolines.delete(pl.id);
        } else if (tapa && Math.abs(tapa.position.y - topBase) > 0.005) {
          tapa.position.y = topBase;
          if (muelle) muelle.scale.y = 1;
        }
      }
    }

    // Sincronizar monedas atraídas por imán, potenciadores, obstáculos giratorios y aros contrarreloj
    if (estado && estado.poderes.iman > 0) {
      for (const m of colisiones.monedas || []) {
        if (m.recogida) continue;
        const obj = escena3d.objetos.get(m.id);
        if (obj) obj.position.set(m.x, m.y - 1.0, m.z);
      }
    }
    for (const p of colisiones.potenciadores || []) {
      const obj = escena3d.objetos.get(p.id);
      if (obj) obj.visible = !p.recogida;
    }
    for (const ob of colisiones.obstaculos || []) {
      const obj = escena3d.objetos.get(ob.id);
      const piv = obj?.children[0]?.userData?.pivoteBarra || obj?.userData?.pivoteBarra;
      if (piv) piv.rotation.y = (colisiones.tiempoPlataformas || 0) * ob.vel + ob.fase;
    }
    for (const aro of colisiones.arosTiempo || []) {
      const obj = escena3d.objetos.get(aro.id);
      if (obj) obj.visible = !!(estado && estado.modoContrarreloj && !aro.usado);
    }
    for (const est of colisiones.estrellasAldea || []) {
      const obj = escena3d.objetos.get(est.id);
      if (obj) obj.visible = !est.recogida;
    }
    for (const med of colisiones.medallonesEstrella || []) {
      const obj = escena3d.objetos.get(med.id);
      if (obj) obj.visible = !med.recogida;
    }
    for (const tir of colisiones.tirolinas || []) {
      const obj = escena3d.objetos.get(tir.id);
      const ud = obj?.children[0]?.userData || obj?.userData;
      if (ud?.poleaTirolina && ud?.iniTirolina && ud?.finTirolina) {
        const pT = estado?.enTirolina === tir ? (estado.progTirolina || 0) : 0;
        ud.poleaTirolina.position.lerpVectors(ud.iniTirolina, ud.finTirolina, pT);
      }
    }

    // Sincronizar criaturas con skills, trampas de pinchos, rocas de cueva, péndulos y géiseres burbujeantes
    const tP = colisiones.tiempoPlataformas || 0;
    for (const cr of colisiones.criaturas || []) {
      const obj = escena3d.objetos.get(cr.id);
      if (!obj) continue;
      if (cr.estado === 'oculta') {
        obj.visible = false;
        continue;
      }
      obj.visible = true;
      obj.position.set(cr.x, cr.y + (cr.saltoY || 0), cr.z);
      obj.rotation.y = cr.yawVista;
      const udCr = obj.children[0]?.userData || obj.userData;
      const cuerpo = udCr?.cuerpoCriatura;
      const pies = udCr?.piesCriatura;
      const puas = udCr?.puasCriatura;
      const haloMareo = udCr?.haloMareoCriatura;
      if (cuerpo) {
        if (cr.estado === 'aplastada') {
          cuerpo.scale.set(1.42, 0.22, 1.42);
          cuerpo.position.y = 0;
          cuerpo.rotation.z = 0;
        } else if (cr.estadoHabilidad === 'aviso') {
          cuerpo.scale.set(1.12, 0.86, 1.12);
          cuerpo.position.y = 0.04;
          cuerpo.rotation.z = Math.sin(tP * 38) * 0.16;
        } else if (cr.estadoHabilidad === 'embistiendo') {
          cuerpo.scale.set(0.94, 0.92, 1.22);
          cuerpo.position.y = 0.05;
          cuerpo.rotation.z = 0;
        } else {
          const bote = Math.abs(Math.sin(tP * 8.5 + cr.fase)) * 0.08;
          cuerpo.scale.set(1, 1 - bote * 0.35, 1);
          cuerpo.position.y = bote;
          cuerpo.rotation.z = cr.estadoHabilidad === 'aturdida' ? Math.sin(tP * 10) * 0.14 : 0;
        }
      }
      if (puas) {
        puas.scale.setScalar(cr.escalaPuas || 0.18);
      }
      if (haloMareo) {
        haloMareo.visible = cr.estado === 'activa' && cr.estadoHabilidad === 'aturdida';
        if (haloMareo.visible) haloMareo.rotation.y = tP * 9.0;
      }
      if (pies && cr.estado === 'activa') {
        const freqP = cr.estadoHabilidad === 'embistiendo' ? 24 : 11;
        const pS = Math.sin(tP * freqP + cr.fase) * 0.16;
        pies[0].position.z = 0.04 + pS;
        pies[1].position.z = 0.04 - pS;
      }
    }

    // Proyectiles rebotadores y ondas sísmicas activas
    while (grupoAtaquesEnemigos.children.length) {
      grupoAtaquesEnemigos.remove(grupoAtaquesEnemigos.children[0]);
    }
    for (const pr of colisiones.proyectilesEnemigos || []) {
      const mP = new THREE.Mesh(geoProyectilEnemigo, pr.esFuego ? matProyFuego : matProyEspora);
      mP.position.set(pr.x, pr.y, pr.z);
      mP.scale.setScalar(1 + Math.sin(tP * 24) * 0.15);
      grupoAtaquesEnemigos.add(mP);
    }
    for (const on of colisiones.ondasEnemigas || []) {
      const mO = new THREE.Mesh(geoOndaEnemiga, matOndaEnemiga);
      mO.position.set(on.x, on.y, on.z);
      mO.scale.setScalar(on.radio);
      grupoAtaquesEnemigos.add(mO);
    }

    for (const trp of colisiones.trampasPinchos || []) {
      const obj = escena3d.objetos.get(trp.id);
      const grpP = obj?.children[0]?.userData?.grupoPinchos || obj?.userData?.grupoPinchos;
      if (grpP) {
        grpP.scale.set(1, Math.max(0.04, trp.extension), 1);
      }
    }

    for (const rr of colisiones.rocasRodantes || []) {
      const obj = escena3d.objetos.get(rr.id);
      if (!obj) continue;
      obj.visible = rr.escala > 0.04;
      if (!obj.visible) continue;
      obj.position.set(rr.x, rr.y, rr.z);
      obj.rotation.y = rr.yaw;
      obj.scale.setScalar(rr.escala);
      const bola = obj.children[0]?.userData?.bolaRodante || obj.userData?.bolaRodante;
      if (bola) bola.rotation.x = rr.rotRodadura;
    }

    for (const pd of colisiones.pendulos || []) {
      const obj = escena3d.objetos.get(pd.id);
      const brazo = obj?.children[0]?.userData?.brazoPendulo || obj?.userData?.brazoPendulo;
      if (brazo) brazo.rotation.z = pd.anguloActual;
    }

    for (const gs of colisiones.geiseres || []) {
      const obj = escena3d.objetos.get(gs.id);
      if (!obj) continue;
      const ud = obj.children[0]?.userData || obj.userData;
      const crater = ud?.grupoCraterGeiser;
      const chorro = ud?.chorroGeiser;
      const burbujasPoza = ud?.burbujasPozaGeiser;
      const burbujasChorro = ud?.burbujasChorroGeiser;
      const matBoca = ud?.matBocaGeiser;

      if (crater) {
        const vib = gs.estadoGeiser === 'aviso' ? Math.sin(tP * 44) * 0.035 : 0;
        crater.position.set(vib, 0, -vib * 0.7);
      }
      if (burbujasPoza) {
        const velB = gs.estadoGeiser === 'aviso' ? 4.4 : (gs.estadoGeiser === 'activo' ? 5.2 : 1.35);
        const multTam = gs.estadoGeiser === 'aviso' ? 1.32 : 1.0;
        for (const b of burbujasPoza) {
          const cB = ((tP * velB + b.faseB) % 1 + 1) % 1;
          if (cB < 0.78) {
            b.esf.visible = true;
            b.aro.visible = false;
            const fSub = cB / 0.78;
            b.esf.position.set(b.ox, 0.23 + fSub * 0.14, b.oz);
            b.esf.scale.setScalar((0.28 + fSub * 0.95) * b.escB * multTam);
          } else {
            b.esf.visible = false;
            b.aro.visible = true;
            const fPop = (cB - 0.78) / 0.22;
            b.aro.scale.setScalar((0.65 + fPop * 1.45) * b.escB);
          }
        }
      }
      if (chorro) {
        const sy = Math.max(0.05, gs.intensidad);
        const sxz = gs.estadoGeiser === 'activo' ? (0.96 + Math.sin(tP * 22) * 0.12) : 0.55;
        chorro.scale.set(sxz, sy, sxz);
      }
      if (burbujasChorro) {
        const visibleC = gs.estadoGeiser === 'activo' && gs.intensidad > 0.25;
        for (const bc of burbujasChorro) {
          bc.visible = visibleC;
          if (visibleC) {
            const progC = ((tP * 2.8 + bc.userData.faseK) % 1 + 1) % 1;
            bc.position.set(
              bc.userData.rx * (0.6 + progC * 0.7),
              progC * bc.userData.altoMax,
              bc.userData.rz * (0.6 + progC * 0.7)
            );
            bc.scale.setScalar(0.7 + Math.sin(progC * Math.PI) * 0.55);
          }
        }
      }
      if (matBoca) {
        matBoca.emissiveIntensity = gs.estadoGeiser === 'activo' ? 1.55 : (gs.estadoGeiser === 'aviso' ? 1.22 : 0.65);
      }
    }

    for (const r of colisiones.rastrillos || []) {
      const obj = escena3d.objetos.get(r.id);
      const reja = obj?.children[0]?.userData?.rejaRastrillo || obj?.userData?.rejaRastrillo;
      if (reja) {
        reja.position.y = r.alturaLibre;
        reja.position.x = r.estadoRastrillo === 'aviso' ? Math.sin(tP * 48) * 0.045 : 0;
      }
    }

    for (const m of colisiones.mecanismos || []) {
      const obj = escena3d.objetos.get(m.id);
      if (!obj) continue;
      const ud = obj.children[0]?.userData || obj.userData;
      const activo = m.tActivo > 0;
      if (ud?.placaMovil) ud.placaMovil.position.y = activo ? 0.14 : 0.24;
      if (ud?.brazoPalanca) ud.brazoPalanca.rotation.z = activo ? 0.48 : -0.45;
      if (ud?.matLuzMecanismo) {
        ud.matLuzMecanismo.color.set(activo ? '#22c55e' : '#f59e0b');
        ud.matLuzMecanismo.emissive.set(activo ? '#22c55e' : '#f59e0b');
        ud.matLuzMecanismo.emissiveIntensity = activo ? 1.8 : 1.1;
      }
    }

    if (colisiones.jefe) {
      const jf = colisiones.jefe;
      const objJ = escena3d.objetos.get(jf.id);
      if (objJ) {
        objJ.visible = jf.estado !== 'derrotado';
        if (objJ.visible) {
          objJ.position.set(jf.x, jf.y + (jf.saltoY || 0), jf.z);
          objJ.rotation.y = jf.yawVista;
          const ud = objJ.children[0]?.userData || objJ.userData;
          if (ud?.haloMareoJefe) {
            ud.haloMareoJefe.visible = jf.estado === 'aturdido';
            if (ud.haloMareoJefe.visible) ud.haloMareoJefe.rotation.y = tP * 7.5;
          }
          if (ud?.matNucleoJefe) {
            const colN = jf.estado === 'aturdido'
              ? '#fde047'
              : (jf.estado === 'aviso' || jf.estado.startsWith('ataque_'))
                ? '#ef4444'
                : ud.colorNucleoBase;
            ud.matNucleoJefe.color.set(colN);
            ud.matNucleoJefe.emissive.set(colN);
          }
          if (ud?.cuerpoJefe) {
            const latido = jf.estado === 'aturdido' ? Math.sin(tP * 20) * 0.08 : 0;
            ud.cuerpoJefe.rotation.z = latido;
            ud.cuerpoJefe.scale.y = jf.invuln > 0 ? 0.72 : 1.0;
          }
        }
      }
      if (colisiones.meta) {
        const objMeta = escena3d.objetos.get(colisiones.meta.id);
        const barrera = objMeta?.children[0]?.userData?.barreraJefe || objMeta?.userData?.barreraJefe;
        if (barrera) {
          barrera.visible = jf.estado !== 'derrotado';
          if (barrera.visible) barrera.material.opacity = 0.24 + Math.sin(tP * 6) * 0.09;
        }
      }
    }
  }

  const ETIQUETAS_PODER = {
    turbo: ['⚡ ¡Turbo!', '#22d3ee'],
    supersalto: ['🦘 ¡Supersalto + Triple salto!', '#4ade80'],
    iman: ['🧲 ¡Imán de monedas!', '#d8b4fe'],
    escudo: ['🛡 ¡Escudo protector!', '#60a5fa']
  };

  let ultimoInfoGuia = null;

  function actualizarHudEstado() {
    if (!estado || !colisiones) return;
    if (ayudaPc && !ayudaPc.hidden) {
      ayudaPc.classList.toggle('atenuada', estado.tiempoNivel > 7.5);
    }
    elTiempo.textContent = estado.modoContrarreloj
      ? formatearTiempo(estado.tiempoRestante)
      : formatearTiempo(estado.tiempoNivel);
    if (pillTiempo) {
      const enAlerta = !!(estado.modoContrarreloj && estado.tiempoRestante <= 12 && !estado.metaAlcanzada);
      pillTiempo.classList.toggle('alerta-tiempo', enAlerta);
    }
    elMonedas.textContent = `${estado.monedasRecogidas} / ${colisiones.monedas.length}`;
    for (let i = 0; i < 3; i++) {
      const slot = elMedSlots[i];
      if (!slot) continue;
      const medObj = (colisiones.medallonesEstrella || []).find(m => m.indice === i + 1);
      const ok = medObj ? !!medObj.recogida : i < (estado.medallonesRecogidos || 0);
      slot.textContent = ok ? '★' : '☆';
      slot.classList.toggle('ok', ok);
    }
    if (elRivalHud) {
      if (visualizadorFantasmaRecord.activo) {
        elRivalHud.hidden = false;
        const posRiv = visualizadorFantasmaRecord.muestraEn(estado.tiempoNivel);
        const pctJug = calcularProgresoRuta(estado, colisiones);
        let pctRiv = Math.min(1, estado.tiempoNivel / Math.max(1, visualizadorFantasmaRecord.duracion));
        if (posRiv && colisiones.eje) {
          const fakeEst = { x: posRiv.x, z: posRiv.z };
          pctRiv = calcularProgresoRuta(fakeEst, colisiones);
        }
        const delante = pctJug >= pctRiv - 0.01;
        elRivalHud.classList.toggle('delante', delante);
        elRivalHud.classList.toggle('detras', !delante);
        const etq = visualizadorFantasmaRecord.etiqueta || 'Rival';
        elRivalHud.textContent = `👻 ${etq} · ${delante ? 'Delante' : 'Detrás'}`;
      } else {
        elRivalHud.hidden = true;
      }
    }
    elControl.textContent = estado.puntoControl.orden > 0 ? `Control ${estado.puntoControl.orden}` : 'Salida';
    if (elBrujula && ultimoInfoGuia) {
      const dAng = ultimoInfoGuia.yawObjetivo - camara.yaw;
      const up = Math.cos(dAng);
      const right = -Math.sin(dAng);
      const deg = Math.round((Math.atan2(-up, right) * 180) / Math.PI);
      elBrujula.style.transform = `rotate(${deg}deg)`;
      elBrujula.classList.toggle('alerta-rumbo', !!ultimoInfoGuia.desorientado);
    }
    if (elAvanceRelleno && elAvanceTxt) {
      const pct = Math.round(calcularProgresoRuta(estado, colisiones) * 100);
      elAvanceRelleno.style.width = `${pct}%`;
      elAvanceTxt.textContent = `${pct}%`;
    }
    for (const item of hitosHudDom) {
      const h = item.h;
      let comp = false;
      if (h.tipo === 'checkpoint') {
        const cp = (colisiones.checkpoints || []).find(c => c.id === h.id);
        comp = !!(cp && cp.activado);
      } else if (h.tipo === 'gema') {
        const gm = (colisiones.gemasSecretas || []).find(g => g.id === h.id);
        comp = !!(gm && gm.recogida);
      } else if (h.tipo === 'jefe') {
        comp = !!(colisiones.jefe && colisiones.jefe.estado === 'derrotado');
      }
      item.el.classList.toggle('completado', comp);
    }
    if (elCombo) {
      if (estado.comboMonedas >= 2) {
        elCombo.hidden = false;
        elCombo.textContent = `×${estado.comboMonedas}`;
      } else {
        elCombo.hidden = true;
      }
    }
    if (elPoderes) {
      const activos = [];
      if (estado.modoAyuda) activos.push(['ayuda', '✨ Ayuda']);
      if (estado.poderes.turbo > 0) activos.push(['turbo', `⚡ ${Math.ceil(estado.poderes.turbo)}s`]);
      if (estado.poderes.supersalto > 0) activos.push(['supersalto', `🦘 ${Math.ceil(estado.poderes.supersalto)}s`]);
      if (estado.poderes.iman > 0) activos.push(['iman', `🧲 ${Math.ceil(estado.poderes.iman)}s`]);
      if (estado.poderes.escudo) activos.push(['escudo', '🛡 Escudo']);
      const firma = activos.map(a => `${a[0]}:${a[1]}`).join('|');
      if (firma !== firmaPoderesHud) {
        firmaPoderesHud = firma;
        elPoderes.innerHTML = activos
          .map(([clase, txt]) => `<span class="pill-poder ${clase}">${txt}</span>`)
          .join('');
      }
    }
    if (hudJefe) {
      const jf = colisiones.jefe;
      const mostrarJefe = !!(jf && jf.despierto && jf.estado !== 'derrotado' && modoActual === 'jugando');
      hudJefe.hidden = !mostrarJefe;
      if (mostrarJefe) {
        if (hudJefeNombre) hudJefeNombre.textContent = jf.nombre;
        if (hudJefeEstado) {
          hudJefeEstado.textContent = jf.estado === 'aturdido'
            ? '💫 ¡Vulnerable! Salta encima o haz picado'
            : jf.estado === 'aviso' || jf.estado.startsWith('ataque_')
              ? '⚠ ¡Atacando!'
              : `Vida ${jf.vida}/${jf.vidaMax}`;
        }
        if (hudJefeBarra) {
          hudJefeBarra.style.width = `${Math.max(0, Math.round((jf.vida / Math.max(1, jf.vidaMax)) * 100))}%`;
        }
      }
    }
  }

  function procesarEventos(eventos) {
    const esVolcan = mundoActual.bioma === 'volcanico';
    for (const ev of eventos) {
      if (ev === 'salto') {
        statsAcum.saltos++;
        sonido.salto();
        particulas.polvo(estado.x, estado.y, estado.z, 5, colorPolvo(estado.superficie, mundoActual.bioma));
        vibrar(10);
      } else if (ev === 'doble_salto') {
        statsAcum.saltos++;
        sonido.dobleSalto();
        particulas.ondaAerea(estado.x, estado.y + 0.08, estado.z, '#7dd3fc');
        vibrar([10, 18, 12]);
      } else if (ev === 'salto_pared') {
        statsAcum.saltos++;
        sonido.saltoPared();
        particulas.ondaAerea(estado.x, estado.y + 0.5, estado.z, '#bae6fd');
        vibrar(14);
      } else if (ev === 'agarre_cornisa') {
        sonido.agarreCornisa();
        particulas.polvo(estado.x, estado.y + 0.9, estado.z, 4, colorPolvo('roca', mundoActual.bioma));
        vibrar(8);
      } else if (ev === 'subir_cornisa') {
        sonido.salto();
        vibrar(10);
      } else if (ev === 'inicio_picado') {
        sonido.picadoInicio();
        particulas.destello(estado.x, estado.y + 0.7, estado.z, '#e879f9', 10);
      } else if (ev && ev.tipo === 'impacto_picado') {
        sonido.picadoImpacto();
        particulas.anilloPolvo(ev.x, ev.y + 0.08, ev.z, '#f0abfc', 18);
        camara.sacudir(0.24, 0.22);
        vibrar([20, 14, 24]);
      } else if (ev && ev.tipo === 'mecanismo_activado') {
        sonido.mecanismo();
        particulas.destello(ev.x, ev.y + 0.5, ev.z, '#4ade80', 18);
        vibrar([16, 16, 20]);
        mostrarAviso(
          ev.efecto === 'abrir_rastrillo'
            ? `⚙ ¡Rastrillo abierto durante ${Math.round(ev.duracion)} s!`
            : `⚙ ¡Trampas de pinchos desactivadas (${Math.round(ev.duracion)} s)!`,
          1900
        );
      } else if (ev && ev.tipo === 'jefe_despierta') {
        sonido.jefeRuge();
        camara.sacudir(0.22, 0.28);
        mostrarAviso(`👑 ¡${ev.nombre} defiende la cumbre!`, 2300);
      } else if (ev && ev.tipo === 'jefe_ataque') {
        sonido.jefeRuge();
      } else if (ev && ev.tipo === 'jefe_golpeado') {
        sonido.jefeGolpe();
        particulas.destello(ev.x, ev.y, ev.z, '#fde047', 22);
        camara.sacudir(0.26, 0.24);
        vibrar([24, 20, 28]);
        mostrarAviso(`💥 ¡Golpe al guardián! (${ev.vida}/${ev.vidaMax})`, 1600);
      } else if (ev && ev.tipo === 'jefe_derrotado') {
        statsAcum.enemigosDerrotados++;
        sonido.jefeDerrotado();
        particulas.destello(ev.x, ev.y, ev.z, '#fde047', 34);
        particulas.anilloPolvo(ev.x, ev.y - 0.6, ev.z, '#4ade80', 22);
        camara.sacudir(0.32, 0.34);
        vibrar([30, 20, 40, 20, 50]);
        mostrarAviso(`🏆 ¡${ev.nombre} derrotado! ¡Camino a la meta libre!`, 2400);
      } else if (ev === 'meta_bloqueada_jefe') {
        sonido.golpe();
        mostrarAviso('🔒 ¡Derrota al guardián de la cumbre para cruzar la meta!', 2000);
      } else if (ev === 'impulso_dash') {
        sonido.impulso();
        particulas.destello(estado.x, estado.y + 0.55, estado.z, '#22d3ee', 12);
        camara.sacudir(0.11, 0.14);
        vibrar(14);
      } else if (ev && ev.tipo === 'trampolin') {
        animTrampolines.set(ev.id, 0.42);
        sonido.trampolin();
        particulas.destello(estado.x, estado.y + 0.15, estado.z, '#fb923c', 14);
        camara.sacudir(0.14, 0.17);
        vibrar(16);
      } else if (ev === 'turbo_suelo') {
        sonido.turbo();
        particulas.destello(estado.x, estado.y + 0.25, estado.z, '#22d3ee', 12);
        camara.sacudir(0.12, 0.15);
        vibrar(14);
      } else if (ev && ev.tipo === 'potenciador') {
        const obj = escena3d.objetos.get(ev.id);
        if (obj) obj.visible = false;
        sonido.potenciador();
        const [txt, col] = ETIQUETAS_PODER[ev.poder] || ['✨ ¡Potenciador!', '#fde047'];
        particulas.destello(estado.x, estado.y + 0.8, estado.z, col, 18);
        vibrar(20);
        mostrarAviso(txt, 1700);
      } else if (ev && ev.tipo === 'gema_secreta') {
        const obj = escena3d.objetos.get(ev.id);
        if (obj) obj.visible = false;
        sonido.gemaSecreta();
        particulas.destello(ev.x, ev.y, ev.z, '#10b981', 16);
        vibrar([16, 20, 24]);
        if (faseActual && !faseActual.aleatoria) {
          progreso.registrarGemaSecreta(faseActual.id, ev.id);
        }
        mostrarAviso(
          estado.modoContrarreloj
            ? '💎 ¡Gema secreta! +5 monedas, +4 s y Turbo'
            : '💎 ¡Gema secreta! +5 monedas y Turbo',
          2200
        );
      } else if (ev && ev.tipo === 'medallon_estrella') {
        const obj = escena3d.objetos.get(ev.id);
        if (obj) obj.visible = false;
        sonido.medallonEstrella();
        particulas.destello(ev.x, ev.y, ev.z, '#fde047', 20);
        particulas.ondaAerea(ev.x, ev.y - 0.2, ev.z, '#38bdf8');
        vibrar([16, 22, 26]);
        if (faseActual && !faseActual.aleatoria) {
          progreso.registrarMedallonEstrella(faseActual.id, ev.indice);
        }
        const totalMed = (colisiones.medallonesEstrella || []).filter(m => m.recogida).length || ev.totalRecogidos || 1;
        mostrarAviso(
          estado.modoContrarreloj
            ? `🌟 ¡Medallón Estrella (${totalMed}/3)! +5 monedas y +4 s`
            : `🌟 ¡Medallón Estrella (${totalMed}/3)! +5 monedas`,
          2200
        );
      } else if (ev && ev.tipo === 'llave_cofre') {
        const obj = escena3d.objetos.get(ev.id);
        if (obj) obj.visible = false;
        sonido.llaveCofre();
        particulas.destello(ev.x, ev.y, ev.z, '#fde047', 14);
        mostrarAviso('🔑 ¡Llave encontrada! Busca el cofre del tesoro', 2000);
      } else if (ev && ev.tipo === 'cofre_abierto') {
        const obj = escena3d.objetos.get(ev.id);
        const ud = obj?.children[0]?.userData || obj?.userData;
        if (ud?.esCofreTesoro && typeof ud.alternar === 'function') {
          if (!ud.cofreEstado?.abierto) ud.alternar();
        } else {
          if (ud?.tapaCofre) ud.tapaCofre.rotation.x = -1.35;
          if (ud?.brilloCofre) ud.brilloCofre.visible = true;
        }
        sonido.cofreAbierto();
        particulas.destello(ev.x, ev.y, ev.z, '#facc15', 22);
        vibrar([18, 22, 28]);
        progreso.registrarCofreAbierto();
        mostrarAviso(
          estado.modoContrarreloj
            ? `🧰 ¡Cofre abierto! +${ev.monedas} monedas, Escudo y +5 s`
            : `🧰 ¡Cofre abierto! +${ev.monedas} monedas y Escudo`,
          2400
        );
      } else if (ev && ev.tipo === 'cofre_cerrado') {
        mostrarAviso('🔒 Necesitas la llave dorada cercana para abrir este cofre', 1900);
      } else if (ev && ev.tipo === 'tirolina_inicio') {
        sonido.tirolina();
        particulas.destello(estado.x, estado.y + 1.2, estado.z, '#facc15', 10);
        mostrarAviso('🚡 ¡En tirolina! Pulsa Espacio para saltar antes', 1600);
      } else if (ev && ev.tipo === 'tirolina_fin') {
        particulas.polvo(estado.x, estado.y, estado.z, 5, '#e2e8f0');
      } else if (ev && ev.tipo === 'corriente_termica') {
        sonido.corrienteTermica();
        particulas.destello(ev.x, ev.y + 0.3, ev.z, '#fde68a', 8);
      } else if (ev && ev.tipo === 'canon_disparo') {
        statsAcum.canonesUsados++;
        sonido.canonDisparo();
        particulas.destello(ev.x, ev.y, ev.z, '#fb923c', 22);
        camara.sacudir(0.22, 0.22);
        vibrar([18, 12, 22]);
        const msgCan = ev.esIslaSecreta
          ? '🚀 ¡Rumbo a la isla secreta!'
          : (ev.esRetornoIsla ? '🚀 ¡De vuelta a la ruta!' : '🚀 ¡Cañón de largo alcance!');
        mostrarAviso(msgCan, 1750);
      } else if (ev && ev.tipo === 'portal_atajo') {
        statsAcum.portalesUsados++;
        sonido.portalAtajo();
        particulas.destello(ev.x0, ev.y0 + 1, ev.z0, '#22d3ee', 16);
        particulas.destello(ev.x1, ev.y1 + 1, ev.z1, '#a855f7', 22);
        camara.reiniciarA(estado);
        vibrar([16, 20, 24]);
        mostrarAviso('🌀 ¡Atajo secreto! +3 monedas', 1700);
      } else if (ev && ev.tipo === 'estrella_aldea') {
        const obj = escena3d.objetos.get(ev.id);
        if (obj) obj.visible = false;
        sonido.estrellaAldea(ev.completada);
        particulas.destello(estado.x, estado.y + 0.85, estado.z, '#fde047', ev.completada ? 24 : 14);
        vibrar(ev.completada ? [18, 24, 28] : 18);
        if (ev.completada) {
          mostrarAviso(
            estado.modoContrarreloj ? '⭐ ¡Plaza completada! Escudo + Turbo +6 s' : '⭐ ¡Plaza completada! Escudo + Turbo',
            2200
          );
        } else {
          mostrarAviso(`⭐ Estrella de aldea (${ev.cuenta}/${ev.total})`, 1500);
        }
      } else if (ev === 'escudo_salva') {
        sonido.escudoSalva();
        particulas.destello(estado.x, estado.y + 0.8, estado.z, '#60a5fa', 20);
        camara.reiniciarA(estado);
        camara.sacudir(0.24, 0.24);
        vibrar([24, 22, 30]);
        mostrarAviso('🛡 ¡El escudo te salvó de caer!', 1800);
      } else if (ev && ev.tipo === 'pisoton_criatura') {
        statsAcum.enemigosDerrotados++;
        sonido.pisoton();
        particulas.destello(ev.x, ev.y, ev.z, '#fde047', 16);
        particulas.ondaAerea(ev.x, ev.y - 0.3, ev.z, '#4ade80');
        camara.sacudir(0.14, 0.16);
        vibrar([14, 18, 22]);
      } else if (ev && ev.tipo === 'roca_sale_cueva') {
        particulas.polvo(ev.x, ev.y, ev.z, 6, colorPolvo('roca', mundoActual.bioma));
      } else if (ev && ev.tipo === 'enemigo_embiste') {
        sonido.embestida();
        particulas.polvo(ev.x, ev.y, ev.z, 7, colorPolvo(estado.superficie, mundoActual.bioma));
      } else if (ev && ev.tipo === 'enemigo_onda') {
        particulas.anilloPolvo(ev.x, ev.y + 0.08, ev.z, '#7dd3fc', 14);
        camara.sacudir(0.12, 0.15);
      } else if (ev && ev.tipo === 'enemigo_dispara') {
        particulas.destello(ev.x, ev.y, ev.z, '#fb923c', 10);
      } else if (ev && ev.tipo === 'derrota_dramatica') {
        if (ev.modo === 'pinchazo') {
          sonido.pinchazo();
          particulas.destello(estado.x, estado.y + 0.5, estado.z, '#fb7185', 22);
          camara.sacudir(0.26, 0.25);
          vibrar([28, 20, 42]);
          const msgP = ev.causa === 'golpe_puas_criatura'
            ? '🦔 ¡Ay, tenía las púas fuera! Espera a que las esconda'
            : ev.causa === 'golpe_rastrillo'
              ? '⛓ ¡Atrapado por el rastrillo del castillo!'
              : '🗡 ¡Ay, qué pinchazo! Vuelta al control';
          mostrarAviso(msgP, 1650);
        } else {
          sonido.lanzado();
          particulas.destello(estado.x, estado.y + 0.7, estado.z, '#fb923c', 22);
          camara.sacudir(0.32, 0.28);
          vibrar([38, 25, 48]);
          const msgL = ev.causa === 'golpe_criatura' ? '🐗 ¡Menuda embestida! Salta encima cuando se maree'
            : ev.causa === 'golpe_proyectil' ? '🔥 ¡Bola ardiente! Sáltala por encima'
            : ev.causa === 'golpe_onda' ? '❄ ¡Onda sísmica! Salta el anillo de hielo'
            : ev.causa === 'golpe_roca' ? '🪨 ¡Arrollado por la roca de la cueva!'
            : ev.causa === 'golpe_pendulo' ? '🪓 ¡Lanzado por el péndulo!'
            : ev.causa === 'golpe_geiser' ? '🌋 ¡Por los aires con el géiser!'
            : ev.causa === 'golpe_jefe' ? '👑 ¡Golpeado por el guardián! Esquiva y salta encima cuando se maree'
            : '💫 ¡Por los aires con las aspas!';
          mostrarAviso(msgL, 1650);
        }
      } else if (ev === 'reaparicion_derrota') {
        camara.reiniciarA(estado);
        particulas.destello(estado.x, estado.y + 0.5, estado.z, '#38bdf8', 14);
      } else if (ev && ev.tipo === 'aro_tiempo') {
        const obj = escena3d.objetos.get(ev.id);
        if (obj) obj.visible = false;
        sonido.aroTiempo();
        particulas.destello(estado.x, estado.y + 1.0, estado.z, '#22d3ee', 16);
        vibrar(14);
        mostrarAviso(`⏱ +${ev.segundos || 5} s extra`, 1300);
      } else if (ev === 'tiempo_agotado') {
        sonido.tiempoAgotado();
        vibrar([40, 30, 50]);
        if (modalTiempoAgotado) modalTiempoAgotado.hidden = false;
      } else if (ev && ev.tipo === 'fragil_cruje') {
        sonido.crujido();
        particulas.polvo(estado.x, estado.y, estado.z, 4, colorPolvo(estado.superficie, mundoActual.bioma));
      } else if (ev && ev.tipo === 'fragil_cae') {
        sonido.derrumbe();
        camara.sacudir(0.14, 0.18);
        const pl = colisiones.plataformas.find(q => q.id === ev.id);
        if (pl) particulas.polvo(pl.x, pl.yTop, pl.z, 9, colorPolvo('madera', mundoActual.bioma));
      } else if (ev === 'aterrizaje') {
        const velImp = estado.ultimoImpactoVel || 0;
        const fuerte = velImp >= 13.5;
        sonido.aterrizaje(estado.superficie, fuerte);
        if (fuerte) {
          particulas.anilloPolvo(estado.x, estado.y, estado.z, colorPolvo(estado.superficie, mundoActual.bioma), 14);
          camara.sacudir(Math.min(0.28, 0.11 + (velImp - 13.5) * 0.014), 0.22);
          vibrar(18);
        } else {
          particulas.polvo(estado.x, estado.y, estado.z, 6, colorPolvo(estado.superficie, mundoActual.bioma));
        }
        estado.ultimoImpactoVel = 0;
      } else if (ev && ev.tipo === 'moneda') {
        const obj = escena3d.objetos.get(ev.id);
        if (obj) obj.visible = false;
        sonido.moneda();
        particulas.destello(estado.x, estado.y, estado.z, '#fde047', 10);
        if (ev.combo >= 3) mostrarAviso(`★ Racha ×${ev.combo}`, 900);
      } else if (ev && ev.tipo === 'checkpoint') {
        const obj = escena3d.objetos.get(ev.id);
        const matCp = obj && (obj.userData.matCheckpoint || obj.children[0]?.userData?.matCheckpoint);
        if (matCp) {
          matCp.color.set('#22c55e');
          matCp.emissive.set('#22c55e');
        }
        if (bannerAyudaTramo) bannerAyudaTramo.hidden = true;
        sonido.checkpoint();
        particulas.destello(estado.x, estado.y + 0.5, estado.z, '#4ade80', 12);
        vibrar(20);
        mostrarAviso(`¡Punto de control ${ev.orden}!`, 1700);
      } else if (ev && ev.tipo === 'ofrecer_fantasma') {
        actualizarBotonesAyuda();
        if (bannerAyudaTramo && !visualizadorFantasma.activo) {
          bannerAyudaTramo.hidden = false;
        }
      } else if (ev === 'agua') {
        sonido.agua(esVolcan);
        particulas.salpicadura(estado.x, estado.y, estado.z, esVolcan);
        camara.reiniciarA(estado);
        camara.sacudir(0.24, 0.22);
        vibrar([30, 30, 40]);
        mostrarAviso(esVolcan ? '¡A la lava! Vuelta al control' : '¡Al agua! Vuelta al control', 1500);
      } else if (ev === 'vacio') {
        sonido.vacio();
        camara.reiniciarA(estado);
        camara.sacudir(0.24, 0.22);
        vibrar([30, 30, 40]);
        mostrarAviso('¡Cuidado con el barranco!', 1500);
      } else if (ev === 'meta') {
        if (bannerAyudaTramo) bannerAyudaTramo.hidden = true;
        visualizadorFantasma.detener();
        sonido.meta();
        vibrar([20, 30, 25, 30, 45]);
        particulas.destello(estado.x, estado.y + 1, estado.z, '#fbbf24', 22);
        const esAleatoria = !!faseActual.aleatoria;
        const esDiario = !!faseActual.esDiario;
        let res;
        let nuevosDesbloqueos = [];
        if (esAleatoria) {
          res = evaluarVictoria(faseActual, estado.tiempoNivel, estado.monedasRecogidas, colisiones.monedas.length);
          nuevosDesbloqueos = progreso.sumarTesorosPartida(estado.monedasRecogidas, estado.aldeasCompletadas);
          if (!esDiario) {
            progreso.registrarTopTiempo(faseActual.id, estado.tiempoNivel);
          }
          volcarEstadisticas({ fasesCompletadas: esDiario ? 0 : 1 });
        } else {
          res = progreso.registrarVictoria(
            faseActual,
            estado.tiempoNivel,
            estado.monedasRecogidas,
            colisiones.monedas.length,
            estado.aldeasCompletadas,
            estado.reapariciones
          );
          nuevosDesbloqueos = res.nuevosDesbloqueos || [];
          volcarEstadisticas();
        }
        if (nuevosDesbloqueos.length > 0) {
          sonido.recompensa();
        }
        let bloqueContra = '';
        if (estado.modoContrarreloj) {
          let medalla;
          let fantasmaGuardado = false;
          if (esAleatoria) {
            const limite = faseActual.tiempoContra || Math.round(faseActual.metaTiempo * 0.68);
            medalla = estado.tiempoRestante >= limite * 0.25 ? 'oro' : (estado.tiempoRestante >= limite * 0.1 ? 'plata' : 'bronce');
            if (esDiario && faseActual.claveDia) {
              progreso.registrarDesafioDiario(faseActual.claveDia, estado.tiempoNivel, medalla, res.estrellas);
            }
          } else {
            medalla = progreso.registrarVictoriaContrarreloj(faseActual, estado.tiempoNivel, estado.tiempoRestante).medalla;
            if (grabacionCarrera.length >= 2) {
              grabacionCarrera.push([estado.tiempoNivel, estado.x, estado.y, estado.z, estado.yaw]);
              fantasmaGuardado = progreso.guardarFantasmaRecord(faseActual.id, estado.tiempoNivel, grabacionCarrera);
            }
          }
          const avisoFant = fantasmaGuardado ? '<div class="criterio-ok">👻 ¡Nuevo fantasma de récord guardado!</div>' : '';
          const rivalDur = visualizadorFantasmaRecord.activo ? visualizadorFantasmaRecord.duracion : null;
          const etqRiv = visualizadorFantasmaRecord.etiqueta || 'Rival';
          const avisoRival = rivalDur != null
            ? (estado.tiempoNivel <= rivalDur
              ? `<div class="criterio-ok">🏁 Superaste a ${etqRiv} (${formatearTiempo(rivalDur)})</div>`
              : `<div class="criterio-no">👻 ${etqRiv} marcó ${formatearTiempo(rivalDur)}</div>`)
            : '';
          bloqueContra = `<div class="criterio-ok">⏱ Contrarreloj superado · Medalla ${medalla} (+${formatearTiempo(estado.tiempoRestante)} sobrantes)</div>${avisoRival}${avisoFant}`;
        }
        const nMedMeta = (colisiones.medallonesEstrella || []).filter(m => m.recogida).length;
        const totMedMeta = Math.max(3, (colisiones.medallonesEstrella || []).length || 3);
        const lineaMedallones = `<div class="${nMedMeta >= totMedMeta ? 'criterio-ok' : 'criterio-no'}">${nMedMeta >= totMedMeta ? '✔' : '☆'} 🌟 Medallones Estrella (${nMedMeta} / ${totMedMeta})</div>`;
        document.getElementById('meta-estrellas-fila').innerHTML = textoEstrellas(res.estrellas);
        document.getElementById('meta-titulo').textContent = estado.modoContrarreloj
          ? `¡Contrarreloj: ${faseActual.nombre}!`
          : `${faseActual.nombre} completada`;
        document.getElementById('meta-aviso-record').hidden = esAleatoria || !res.nuevoRecordTiempo;
        const elDesbloq = document.getElementById('meta-desbloqueos');
        if (elDesbloq) {
          if (nuevosDesbloqueos.length > 0) {
            elDesbloq.hidden = false;
            elDesbloq.innerHTML = nuevosDesbloqueos
              .map(txt => `<div class="item-desbloqueo">✨ ${txt}</div>`)
              .join('');
          } else {
            elDesbloq.hidden = true;
            elDesbloq.innerHTML = '';
          }
        }
        document.getElementById('meta-criterios').innerHTML = `
          ${bloqueContra}
          ${lineaMedallones}
          <div class="${res.estrellaMeta ? 'criterio-ok' : 'criterio-no'}">${res.estrellaMeta ? '✔' : '○'} ★ Alcanzar la cumbre</div>
          <div class="${res.estrellaMonedas ? 'criterio-ok' : 'criterio-no'}">${res.estrellaMonedas ? '✔' : '○'} ★ Monedas (${estado.monedasRecogidas} / ${res.reqMonedas} requeridas)</div>
          <div class="${res.estrellaTiempo ? 'criterio-ok' : 'criterio-no'}">${res.estrellaTiempo ? '✔' : '○'} ★ Tiempo objetivo (≤ ${formatearTiempo(faseActual.metaTiempo)})</div>
        `;
        document.getElementById('meta-tiempo').textContent = formatearTiempo(estado.tiempoNivel);
        document.getElementById('meta-monedas').textContent = `${estado.monedasRecogidas} / ${colisiones.monedas.length}`;
        document.getElementById('meta-caidas').textContent = String(estado.reapariciones);
        if (elMetaTopTiempos) {
          const claveTop = (esDiario && faseActual.claveDia) ? `diario-${faseActual.claveDia}` : faseActual.id;
          const tops = progreso.topTiemposFase(claveTop);
          if (tops.length > 0) {
            elMetaTopTiempos.hidden = false;
            elMetaTopTiempos.innerHTML = `
              <div class="top-titulo">🏆 Top 3 tiempos</div>
              <div class="top-lista">${tops.map((t, i) => `<span>${i + 1}º ${formatearTiempo(t)}</span>`).join('')}</div>
            `;
          } else {
            elMetaTopTiempos.hidden = true;
            elMetaTopTiempos.innerHTML = '';
          }
        }
        const btnSig = document.getElementById('btn-siguiente-fase');
        if (esAleatoria) {
          btnSig.textContent = '🎲 Nueva aleatoria';
          btnSig.hidden = false;
          if (btnMetaConfigAleatoria) btnMetaConfigAleatoria.hidden = false;
        } else {
          const sig = progreso.siguienteFaseJugable(faseActual.id);
          btnSig.textContent = (sig && sig.fase.esDesafio) ? `🏆 Desafío ${sig.fase.id} ▶` : 'Siguiente fase ▶';
          btnSig.hidden = !sig;
          if (btnMetaConfigAleatoria) btnMetaConfigAleatoria.hidden = true;
        }
        modalMeta.hidden = false;
      }
    }
  }

  // Carga inicial según URL o menú principal
  const pjIniSeguro = progreso.personajeDesbloqueado(personajeInicial) ? personajeInicial : 'mascota';
  const trIniSeguro = progreso.trajeDesbloqueado(trajeInicial) ? trajeInicial : 'clasico';
  await gestorPersonaje.seleccionar(pjIniSeguro, trIniSeguro);
  if (params.get('diario') === '1') {
    iniciarDesafioDiario();
  } else if (params.get('custom') === '1') {
    const reqC = parsearFaseCustomUrl(params);
    if (reqC) {
      Object.assign(configConstructor, reqC.config);
      cargarFase(reqC.mundo, reqC.fase, true, { contrarreloj: params.get('modo') === 'contrarreloj' });
    } else {
      cargarFase(MUNDOS[0], MUNDOS[0].fases[0], false);
      mostrarPantalla('inicio');
    }
  } else if (params.get('aleatoria')) {
    generarYJugarAleatoria({
      tipoId: params.get('aleatoria'),
      recorridoId: params.get('recorrido') || 'azar',
      mundoId: params.get('mundo') || 'azar',
      dificultadId: params.get('dificultad') || 'media',
      longitudId: params.get('longitud') || 'estandar',
      semilla: params.get('semilla') ? Number(params.get('semilla')) : null,
      contrarreloj: params.get('modo') === 'contrarreloj'
    });
  } else if (params.get('fase')) {
    const { mundo, fase } = obtenerFase(params.get('fase'));
    cargarFase(mundo, fase, params.get('directo') !== '0');
  } else if (params.get('semilla') || params.get('bioma')) {
    const biomaUrl = params.get('bioma') || 'templado';
    const mundoRel = MUNDOS.find(m => m.bioma === biomaUrl) || MUNDOS[0];
    const faseCustom = {
      id: 'libre',
      numero: 1,
      nombre: `Prueba · ${biomaUrl}`,
      semilla: Number(params.get('semilla')) || 4242,
      dificultad: Number(params.get('dificultad')) || 0.55,
      numBloques: 5,
      ancho: 9.2,
      factorSalto: 0.88,
      metaTiempo: 110
    };
    cargarFase(mundoRel, faseCustom, true);
  } else {
    cargarFase(MUNDOS[0], MUNDOS[0].fases[0], false);
    mostrarPantalla('inicio');
  }

  // Exponer estado para pruebas en Playwright
  window.__JUEGO__ = {
    MUNDOS,
    CATALOGO_PERSONAJES,
    CATALOGO_TRAJES,
    CATALOGO_ESTELAS,
    CATALOGO_LOGROS,
    TIPOS_FASE_ALEATORIA,
    ESTILOS_RECORRIDO_ALEATORIO,
    progreso,
    sonido,
    fantasma: visualizadorFantasma,
    fantasmaRecord: visualizadorFantasmaRecord,
    abrirModalLogros,
    abrirSelectorPersonajes,
    simularMeta: () => procesarEventos(['meta']),
    redimensionarLienzo,
    actualizarVisibilidadMovil,
    get esc() { return esc; },
    escena3d,
    camara,
    get modoActual() { return modoActual; },
    get modoContrarreloj() { return modoContrarreloj; },
    get modoFoto() { return modoFoto; },
    get limiteFps() { return limiteFps; },
    get faseActual() { return faseActual; },
    get estado() { return estado; },
    get colisiones() { return colisiones; },
    get climaTipo() { return instClima.visible ? climaTipoActual : null; },
    get personaje() { return gestorPersonaje; },
    cargarFasePorId: (id, opts) => {
      const { mundo, fase } = obtenerFase(id);
      cargarFase(mundo, fase, true, opts);
    },
    iniciarDesafioDiario,
    activarModoFoto,
    salirModoFoto,
    capturarFoto,
    construirUrlActual,
    aplicarAjustesMovil,
    cambiarLimiteFps,
    generarYJugarAleatoria,
    abrirGeneradorAleatoria,
    abrirConstructor,
    construirYJugarCustom,
    generarFaseCustom,
    parsearFaseCustomUrl,
    ciclarRivalContra,
    cambiarPersonaje: id => {
      progreso.setPreferencias({ personajeId: id });
      return gestorPersonaje.seleccionar(id);
    },
    cambiarTraje: id => {
      progreso.setPreferencias({ trajeId: id });
      return gestorPersonaje.setTraje(id);
    },
    setModoAyuda: establecerModoAyuda,
    activarFantasmaGuia,
    mostrarPantalla,
    reiniciar: reiniciarNivel,
    pausar: alternarPausa
  };

  let ultimo = performance.now();
  let ultimoRender = ultimo;
  let relojFondo = 0;
  let elementoFocoMando = null;

  function limpiarFocoMando() {
    if (elementoFocoMando) {
      elementoFocoMando.classList.remove('foco-mando');
      elementoFocoMando = null;
    }
  }

  function contenedorActivoMenu() {
    if (modalPersonajes && !modalPersonajes.hidden) return modalPersonajes;
    if (modalLogros && !modalLogros.hidden) return modalLogros;
    if (modalPausa && !modalPausa.hidden) return modalPausa;
    if (modalMeta && !modalMeta.hidden) return modalMeta;
    if (modalTiempoAgotado && !modalTiempoAgotado.hidden) return modalTiempoAgotado;
    if (modoFoto && hudFoto && !hudFoto.hidden) return hudFoto;
    if (modoActual === 'menu') {
      if (pantallaFases && !pantallaFases.hidden) return pantallaFases;
      if (pantallaMundos && !pantallaMundos.hidden) return pantallaMundos;
      if (pantallaAleatoria && !pantallaAleatoria.hidden) return pantallaAleatoria;
      return pantallaInicio;
    }
    return null;
  }

  function actualizarNavegacionMandoMenu(dt) {
    const nav = controles.leerNavegacionMenu(dt);
    const contMenu = contenedorActivoMenu();
    if (!contMenu) {
      limpiarFocoMando();
      if (nav.pausa && modoActual === 'jugando') alternarPausa();
      return;
    }
    if (nav.pausa && modalPausa && !modalPausa.hidden) {
      alternarPausa(false);
      return;
    }
    if (nav.volver) {
      if (modoFoto) { salirModoFoto(true); return; }
      if (modalPersonajes && !modalPersonajes.hidden) { modalPersonajes.hidden = true; return; }
      if (modalLogros && !modalLogros.hidden) { modalLogros.hidden = true; return; }
      if (modalPausa && !modalPausa.hidden) { alternarPausa(false); return; }
      if (pantallaFases && !pantallaFases.hidden) { mostrarPantalla('mundos'); return; }
      if ((pantallaMundos && !pantallaMundos.hidden) || (pantallaAleatoria && !pantallaAleatoria.hidden)) {
        mostrarPantalla('inicio');
        return;
      }
    }
    const botones = Array.from(contMenu.querySelectorAll('button:not(:disabled)')).filter(b => b.offsetParent !== null);
    if (!botones.length) { limpiarFocoMando(); return; }
    let idx = botones.indexOf(elementoFocoMando);
    if (nav.dirX !== 0 || nav.dirY !== 0) {
      const paso = nav.dirX !== 0 ? nav.dirX : nav.dirY;
      idx = idx < 0 ? 0 : (idx + paso + botones.length) % botones.length;
      limpiarFocoMando();
      elementoFocoMando = botones[idx];
      elementoFocoMando.classList.add('foco-mando');
      elementoFocoMando.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    } else if (idx >= 0 && elementoFocoMando && !elementoFocoMando.isConnected) {
      limpiarFocoMando();
    }
    if (nav.confirmar && idx >= 0 && botones[idx]) {
      botones[idx].click();
    }
  }

  function bucle(ahora) {
    requestAnimationFrame(bucle);
    if (limiteFps === 30 && (ahora - ultimoRender) < 31) return;
    ultimoRender = ahora;
    const dt = Math.min(0.05, Math.max(0.001, (ahora - ultimo) / 1000));
    ultimo = ahora;
    actualizarNavegacionMandoMenu(dt);

    if (modoActual === 'menu') {
      relojFondo += dt;
      sonido.actualizarAmbiente({ intensidadAgua: 0, enCueva: false, pausado: true, enMenu: true });
      // Cámara panorámica girando suavemente sobre el escenario en los menús
      const rad = 115;
      const cx = Math.cos(relojFondo * 0.14) * rad;
      const cz = Math.sin(relojFondo * 0.14) * rad;
      const cy = Math.max(E.alturaEn(esc, cx, cz) + 22, 46);
      camera.position.set(cx, cy, cz);
      camera.lookAt(0, 26, 0);
      escena3d.actualizar(dt, camera);
      escena3d.render(camera);
      return;
    }

    if (modoFoto) {
      const ent = controles.leer();
      camara.actualizarFoto(estado, ent, dt, esc, E);
      escena3d.actualizar(dt, camera);
      sonido.actualizarAmbiente({ intensidadAgua: 0, enCueva: false, pausado: true, enMenu: false });
      escena3d.render(camera);
      return;
    }

    if (!pausado && modalPersonajes.hidden) {
      const ent = controles.leer();
      const mundoDir = camara.entradaAMundo(ent.derecha, ent.adelante);
      const bloqueado = estado.metaAlcanzada || estado.tiempoAgotado;
      // Cámara lenta expresiva durante el primer instante del impacto cómico (pinchazo o lanzamiento)
      const factorTiempo = estado.derrota ? (estado.derrota.t < 0.22 ? 0.36 : 0.82) : 1.0;
      const dtSim = dt * factorTiempo;
      const eventos = actualizarJugador(
        estado,
        {
          moverX: bloqueado ? 0 : mundoDir.moverX,
          moverZ: bloqueado ? 0 : mundoDir.moverZ,
          saltar: bloqueado ? false : ent.saltar,
          impulso: bloqueado ? false : ent.impulso,
          picado: bloqueado ? false : ent.picado,
          dtReal: dt
        },
        dtSim,
        esc,
        colisiones,
        E
      );
      procesarEventos(eventos);
      sincronizarPlataformasDinamicas(dt);

      if (estado.tImpulsoDash > 0 || estado.enCanon) {
        particulas.destello(estado.x, estado.y + 0.4, estado.z, estado.enCanon ? '#fb923c' : '#22d3ee', 2);
      }

      // Estela desbloqueable con gemas secretas y salpicaduras en tobogán de agua
      const velH = Math.hypot(estado.vx, estado.vz);
      const idEstela = progreso.datos.estelaId || 'ninguna';
      if (!bloqueado && (velH > 3.6 || !estado.enSuelo)) {
        relojEstela += dt;
        if (relojEstela >= 0.085) {
          relojEstela = 0;
          if (estado.enToboganAgua) {
            particulas.destello(estado.x, estado.y + 0.25, estado.z, '#67e8f9', 3);
          } else if (idEstela !== 'ninguna') {
            const defEst = CATALOGO_ESTELAS.find(e => e.id === idEstela);
            if (defEst) particulas.destello(estado.x, estado.y + 0.3, estado.z, defEst.color, 2);
          }
        }
      }

      // Pasos y polvo al correr sobre el suelo
      if (estado.enSuelo && velH > 1.8 && !bloqueado) {
        pasosAcum += velH * dt;
        if (pasosAcum >= 2.35) {
          pasosAcum = 0;
          sonido.paso(estado.superficie);
          if (velH > 4.5) particulas.polvo(estado.x, estado.y, estado.z, 2, colorPolvo(estado.superficie, mundoActual.bioma));
        }
      } else {
        pasosAcum = 1.6;
      }

      camara.actualizar(estado, ent, dt, esc, colisiones, E);
      const infoSombra = infoSombraBajoJugador(estado, esc, colisiones, E);
      ultimoInfoGuia = calcularRumboGuia(estado, colisiones, dt);
      gestorPersonaje.actualizar(estado, dt, infoSombra, ultimoInfoGuia);
      visualizadorFantasma.actualizar(dt);

      // Muestreo de carrera (10 Hz) y reproducción en paralelo del fantasma de récord en Contrarreloj
      if (!bloqueado && grabacionCarrera.length < 1400) {
        relojMuestraGrabacion += dtSim;
        if (relojMuestraGrabacion >= 0.10) {
          relojMuestraGrabacion -= 0.10;
          grabacionCarrera.push([estado.tiempoNivel, estado.x, estado.y, estado.z, estado.yaw]);
        }
      }
      if (visualizadorFantasmaRecord.activo) {
        visualizadorFantasmaRecord.actualizar(estado.tiempoNivel);
      }

      for (const pm of colisiones.puertasMonumentales || []) {
        const objPm = escena3d.objetos.get(pm.id);
        const udPm = objPm?.children[0]?.userData || objPm?.userData;
        if (!udPm) continue;
        const dPm = Math.hypot(estado.x - pm.x, estado.z - pm.z);
        if (typeof udPm.setProximidad === 'function') {
          udPm.setProximidad(Math.max(0, Math.min(1, 1 - dPm / 16)));
        }
        if (!pm.abierta && dPm < 14.0 && typeof udPm.setAbierta === 'function') {
          pm.abierta = true;
          udPm.setAbierta(true, false);
        }
      }
      // Chirrido metálico al cerrarse un rastrillo cercano y rumor ambiental de cascadas/fosos/cuevas
      for (const r of colisiones.rastrillos || []) {
        const prevR = estadosRastrilloPrev.get(r.id);
        estadosRastrilloPrev.set(r.id, r.estadoRastrillo);
        if (prevR && prevR !== 'aviso' && r.estadoRastrillo === 'aviso') {
          if (Math.hypot(estado.x - r.x, estado.z - r.z) < 26) {
            sonido.chirridoRastrillo();
          }
        }
      }
      let intensidadAgua = 0;
      for (const c of cascadasNivel) {
        const d = Math.hypot(estado.x - c.x, estado.z - c.z);
        if (d < 26) intensidadAgua = Math.max(intensidadAgua, 1 - d / 26);
      }
      for (const a of colisiones.aguas || []) {
        const d = Math.hypot(estado.x - a.x, estado.z - a.z);
        if (d < 18) intensidadAgua = Math.max(intensidadAgua, (1 - d / 18) * 0.68);
      }
      for (const l of colisiones.lagos || []) {
        const d = Math.hypot(estado.x - l.x, estado.z - l.z) - (l.radio || 18);
        if (d < 14) intensidadAgua = Math.max(intensidadAgua, Math.max(0, 1 - Math.max(0, d) / 14) * 0.55);
      }
      const finEnCurso = !modalMeta.hidden || !!(modalTiempoAgotado && !modalTiempoAgotado.hidden);
      sonido.actualizarAmbiente({
        intensidadAgua,
        enCueva: !!estado.enCueva,
        pausado: finEnCurso,
        enMenu: false
      });

      particulas.actualizar(dt);
      actualizarClimaAmbiental(dt, estado.x, estado.y, estado.z);
      const jfAct = colisiones.jefe;
      const enJefeAct = !!(jfAct && jfAct.despierto && jfAct.estado !== 'derrotado');
      const enAldeaAct = !enJefeAct && (colisiones.estrellasAldea || []).some(
        ea => !ea.recogida && Math.hypot(estado.x - ea.x, estado.z - ea.z) < 22
      );
      const pctAvanceMus = calcularProgresoRuta(estado, colisiones);
      const enRectaFinalAct = !enJefeAct && pctAvanceMus >= 0.82;
      sonido.actualizarEstadoJuego({
        enMenu: false,
        pausado: finEnCurso,
        contrarreloj: estado.modoContrarreloj,
        tiempoRestante: estado.tiempoRestante,
        turbo: estado.poderes.turbo > 0 || estado.enTobogan || estado.tTurboPad > 0,
        enJefe: enJefeAct,
        enAldea: enAldeaAct,
        enRectaFinal: enRectaFinalAct
      });
      if (estado.tiempoNivel > 1.2 && (!elAviso || elAviso.hidden)) {
        const guias = [
          { arr: colisiones.canones, clave: 'canon', r: 9.0, msg: '💡 Cañón lejano: entra en la boca luminosa para cruzar al otro lado' },
          { arr: colisiones.tirolinas, clave: 'tirolina', r: 7.0, msg: '💡 Tirolina: acércate al poste para deslizarte sobre el vacío' },
          { arr: colisiones.corrientesTermicas, clave: 'termica', r: 7.0, msg: '💡 Corriente térmica: salta encima para subir planeando' },
          { arr: colisiones.medallonesEstrella, clave: 'medallon', r: 10.5, msg: '🌟 Medallón Estrella: reúne los 3 de la fase para completarla al 100%' }
        ];
        for (const g of guias) {
          if (!g.arr || !g.arr.length || progreso.guiaVista(g.clave)) continue;
          const cerca = g.arr.some(it => {
            const x = it.x != null ? it.x : it.x0;
            const z = it.z != null ? it.z : it.z0;
            return !it.recogida && Math.hypot(estado.x - x, estado.z - z) <= g.r;
          });
          if (cerca) {
            progreso.marcarGuiaVista(g.clave);
            mostrarAviso(g.msg, 2400);
            break;
          }
        }
      }

      escena3d.actualizarSombrasJugador(estado.x, estado.y, estado.z);
      if (escena3d.pradera?.setHeroXZ) {
        escena3d.pradera.setHeroXZ(estado.x, estado.z);
      } else if (escena3d.pradera?.u?.uHeroXZ) {
        escena3d.pradera.u.uHeroXZ.value.set(estado.x, estado.z);
      }
      escena3d.actualizar(dt, camera);
      relojStats += dt;
      if (relojStats >= 3.0) {
        relojStats = 0;
        volcarEstadisticas();
      }
    } else {
      sonido.actualizarAmbiente({ intensidadAgua: 0, enCueva: false, pausado: true, enMenu: false });
      sonido.actualizarEstadoJuego({
        enMenu: false,
        pausado: true,
        contrarreloj: !!(estado && estado.modoContrarreloj),
        tiempoRestante: estado ? estado.tiempoRestante : 30
      });
    }

    actualizarHudEstado();

    escena3d.render(camera);
  }

  requestAnimationFrame(bucle);
}

iniciar().catch(err => {
  console.error('Error iniciando el juego:', err);
});
