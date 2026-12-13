// Dibujo 3D de un escenario con three.js. Lo usan el editor (index.html) y el visor (visor.html).
// Cada tipo de elemento tiene una función de dibujo registrada en DIBUJOS: para añadir tipos nuevos basta con
// registrarTipo() en escenario-core.js y registrarDibujo() aquí.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { Vegetacion } from './vegetacion.js';
import { Pradera, RADIOS_PRADERA } from './pradera.js';
import { cargarGeneradorPueblos, construirPueblo, reservasDePueblo } from './pueblos3d.js';
import { geoRocaForma, materialRoca, piedrasDe, tinteRoca, formaAzar, setPBRRocas } from './rocas.js';
import { materialAgua, materialLava, ponerHondura, EntornoAgua } from './agua.js';
import { CieloFoto } from './cielo-foto.js';
import { cargarSuelos, crearMezcla, actualizarMezcla, materialTerreno, materialCamino, escalaCamino, uvEnMetros } from './suelos.js';
import { CieloDinamico } from './cielo-dinamico.js';
import {
  crearLuzRebote, direccionSolRasante, actualizarLuzRebote,
  SistemaSombrasCascada, calcularDensidadFogExp2,
  crearAtmosferaVolumetrica, actualizarAtmosferaVolumetrica
} from './fotorrealismo.js';
import { PipelinePostprocesado, detectarSoftwareWebGL } from './postprocesado.js';
import {
  crearCascadaReal, crearArcoRocaReal, crearPuertaMonumentalReal,
  crearHogueraReal, crearCristalMagicoReal, crearRuinaReal,
  crearFaunaReal, crearMonolitoReal, crearMolinoReal,
  crearCuevaReal, crearPuenteColganteReal, crearPortalMagicoReal, crearCofreTesoroReal
} from './accidentes-geo.js';
import { crearArbolEzGroup } from './arboles-ez.js';

if (typeof window !== 'undefined' && !window.THREE) {
  window.THREE = Object.assign({}, THREE, { GLTFLoader, MeshoptDecoder });
}

const E = window.Escenario;
const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// Utilidades de geometría con color por vértice
// ---------------------------------------------------------------------------
function pintarGeo(geo, color, variacion, semilla) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color), n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const rnd = E.mulberry32(semilla || 7);
  for (let k = 0; k < n; k += 3) {
    const v = variacion ? 1 + (rnd() - 0.5) * variacion : 1;
    for (let q = 0; q < 3 && k + q < n; q++) { arr[(k + q) * 3] = c.r * v; arr[(k + q) * 3 + 1] = c.g * v; arr[(k + q) * 3 + 2] = c.b * v; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}
function unir(geos) { const g = mergeGeometries(geos, false); g.computeVertexNormals(); return g; }
function mover(geo, x, y, z) { geo.translate(x, y, z); return geo; }

// Árboles a 10 m de alto (se escalan): una geometría por especie con tronco y copa en colores
const GEO_ARBOL = {};
function geoArbol(especie) {
  if (GEO_ARBOL[especie]) return GEO_ARBOL[especie];
  const T = '#6b4a2f', partes = [];
  switch (especie) {
    case 'pino':
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.25, 0.4, 4, 6), 0, 2, 0), T, 0.1));
      partes.push(pintarGeo(mover(new THREE.ConeGeometry(2.6, 4.5, 7), 0, 4.6, 0), '#2f5d33', 0.18, 1));
      partes.push(pintarGeo(mover(new THREE.ConeGeometry(2.0, 3.8, 7), 0, 6.6, 0), '#356a39', 0.18, 2));
      partes.push(pintarGeo(mover(new THREE.ConeGeometry(1.3, 3.0, 7), 0, 8.5, 0), '#3b7440', 0.18, 3));
      break;
    case 'abeto':
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.2, 0.35, 3, 6), 0, 1.5, 0), T, 0.1));
      partes.push(pintarGeo(mover(new THREE.ConeGeometry(2.2, 8.5, 8), 0, 5.6, 0), '#24472c', 0.2, 4));
      break;
    case 'palmera': {
      const tr = new THREE.CylinderGeometry(0.22, 0.38, 9, 6, 6);
      const p = tr.attributes.position;
      for (let k = 0; k < p.count; k++) { const y = p.getY(k) + 4.5; p.setX(k, p.getX(k) + Math.pow(y / 9, 2) * 1.4); }
      partes.push(pintarGeo(mover(tr, 0, 4.5, 0), '#8a6b45', 0.15));
      for (let h = 0; h < 7; h++) {
        const hoja = new THREE.ConeGeometry(0.6, 4.2, 4, 1);
        hoja.scale(1, 1, 0.25); hoja.rotateZ(-Math.PI / 2 + 0.55); hoja.translate(2, 0, 0); hoja.rotateY(h / 7 * Math.PI * 2);
        partes.push(pintarGeo(mover(hoja, 1.4, 9, 0), h % 2 ? '#3f8a3a' : '#4f9a40', 0.15, h));
      }
      break;
    }
    case 'abedul':
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.18, 0.3, 6.5, 6), 0, 3.25, 0), '#e8e4da', 0.08));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(2.2, 1), 0, 7.2, 0).scale(1, 1.35, 1), '#7fae4a', 0.2, 5));
      break;
    case 'seco':
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.2, 0.45, 7, 5), 0, 3.5, 0), '#5a4636', 0.1));
      for (let r = 0; r < 4; r++) { const b = new THREE.CylinderGeometry(0.06, 0.14, 3, 4); b.rotateZ(0.9); b.translate(1.1, 5 + r * 0.6, 0); b.rotateY(r * 1.7); partes.push(pintarGeo(b, '#5a4636', 0.1)); }
      break;
    case 'cactus':
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.55, 0.6, 6, 8), 0, 3, 0), '#4f8a43', 0.12));
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.35, 0.35, 2.2, 7), 1.1, 3.6, 0), '#4f8a43', 0.12));
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.35, 0.35, 1.0, 7).rotateZ(Math.PI / 2), 0.6, 2.6, 0), '#4f8a43', 0.12));
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.3, 0.3, 1.8, 7), -1.0, 4.2, 0), '#4f8a43', 0.12));
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 7).rotateZ(Math.PI / 2), -0.5, 3.4, 0), '#4f8a43', 0.12));
      break;
    case 'cerezo':
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.30, 0.48, 4.4, 6), 0, 2.2, 0), '#52352c', 0.1));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(2.9, 1), 0, 6.4, 0), '#f6a5c0', 0.16, 11));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(2.0, 1), 1.6, 5.6, 0.7), '#f9c6d8', 0.16, 12));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(1.9, 1), -1.5, 5.8, -0.6), '#e882a6', 0.16, 13));
      break;
    case 'almendro':
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.28, 0.45, 4.2, 6), 0, 2.1, 0), '#5d4034', 0.1));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(2.7, 1), 0, 6.2, 0), '#fff4f6', 0.14, 14));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(1.9, 1), 1.5, 5.4, 0.7), '#fde2ea', 0.14, 15));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(1.8, 1), -1.4, 5.6, -0.5), '#f8cfd9', 0.14, 16));
      break;
    default: // roble
      partes.push(pintarGeo(mover(new THREE.CylinderGeometry(0.35, 0.55, 4.5, 6), 0, 2.25, 0), T, 0.1));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(3.0, 1), 0, 6.6, 0), '#4c7d32', 0.22, 6));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(2.0, 1), 1.6, 5.6, 0.8), '#558a37', 0.22, 7));
      partes.push(pintarGeo(mover(new THREE.IcosahedronGeometry(1.9, 1), -1.5, 5.9, -0.6), '#477530', 0.22, 8));
  }
  return (GEO_ARBOL[especie] = unir(partes));
}
// Especie que se dibuja: las de modelo .glb pasan a su versión sencilla si los árboles realistas están desactivados
function especieReal(sp, ctx) { const g = E.ARBOLES_GLB[sp]; return g && !ctx.realistas ? g.sencillo : sp; }
function mezcla(ctx) { return (E.MEZCLA_BIOMA[ctx.esc.terreno.bioma] || E.MEZCLA_BIOMA.templado).map(sp => especieReal(sp, ctx)); }
// Árbol con modelo: lo dibuja la vegetación por instancias; el elemento solo lleva un cilindro invisible para poder tocarlo
function arbolesGlb(el, ctx, lista) {
  const g = new THREE.Group();
  ctx.vegetacion.registrar(el.id, lista);
  g.userData.alQuitar = () => ctx.vegetacion.quitar(el.id);
  return g;
}

// Rocas: 4 variantes de radio 1
const GEO_ROCA = [];
function geoRoca(v) {
  v = v % 4;
  if (GEO_ROCA[v]) return GEO_ROCA[v];
  const g = new THREE.IcosahedronGeometry(1, 1);
  const N = E.crearRuido(31 + v * 17), p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    const f = 1 + N.ruido(x * 1.7 + v, z * 1.7 + y) * 0.35;
    p.setXYZ(k, x * f * (1 + v * 0.1), Math.max(-0.3, y * f * 0.65), z * f);
  }
  g.translate(0, 0.25, 0);
  return (GEO_ROCA[v] = unir([pintarGeo(g, '#ffffff', 0.25, v + 3)]));
}

// Rampa (cuña) de ancho x alto x largo, con la base en y = 0 y la subida hacia +z
function geoRampa(ancho, alto, largo) {
  const a = ancho / 2, l = largo / 2;
  const v = [
    -a, 0, -l, a, 0, -l, a, 0, l, -a, 0, l, // base
    -a, alto, l, a, alto, l // arista alta
  ];
  const idx = [0, 2, 1, 0, 3, 2, /* base */ 0, 1, 5, 0, 5, 4, /* rampa */ 3, 4, 5, 3, 5, 2, /* trasera */ 0, 4, 3, /* lado */ 1, 2, 5];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed(); ng.computeVertexNormals();
  return ng;
}

// Texturas pequeñas generadas en un lienzo
function texturaRuido(tam, base, amp, semilla) {
  const c = document.createElement('canvas'); c.width = c.height = tam;
  const ctx = c.getContext('2d'), img = ctx.createImageData(tam, tam);
  const N = E.crearRuido(semilla || 5);
  for (let y = 0; y < tam; y++) for (let x = 0; x < tam; x++) {
    // ruido periódico: suma de dos octavas sobre un toro
    const a = x / tam * Math.PI * 2, b = y / tam * Math.PI * 2;
    const n = N.fbm(Math.cos(a) * 3 + 10, Math.sin(a) * 3 + Math.cos(b) * 3, 4) * 0.6 + N.ruido(Math.sin(b) * 9 + 3, Math.cos(a) * 9) * 0.4;
    const v = Math.max(0, Math.min(255, base + n * amp));
    const k = (y * tam + x) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = v; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function texturaAjedrez() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 32;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) { ctx.fillStyle = (x + y) % 2 ? '#111' : '#fff'; ctx.fillRect(x * 16, y * 16, 16, 16); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  return t;
}
export function crearEtiqueta(texto, opts) {
  opts = opts || {};
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  const fs = 44;
  ctx.font = `bold ${fs}px system-ui, sans-serif`;
  const w = Math.ceil(ctx.measureText(texto).width) + 36;
  c.width = w; c.height = fs + 26;
  ctx.font = `bold ${fs}px system-ui, sans-serif`;
  ctx.fillStyle = opts.fondo || 'rgba(15,20,30,0.72)';
  const r = 16; ctx.beginPath(); ctx.roundRect(0, 0, w, c.height, r); ctx.fill();
  ctx.fillStyle = opts.color || '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(texto, 18, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: opts.depthTest !== false, transparent: true }));
  const alto = opts.alto || 3;
  s.scale.set(alto * w / c.height, alto, 1);
  s.renderOrder = 10;
  if (opts.tamPantalla) { s.material.sizeAttenuation = false; s.scale.set(opts.tamPantalla * w / c.height, opts.tamPantalla, 1); }
  return s;
}
function texturaTexto(texto, fondo, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = fondo; ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 12; ctx.strokeRect(6, 6, 500, 244);
  ctx.fillStyle = color || '#fff8e8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let fs = 90; ctx.font = `bold ${fs}px Georgia, serif`;
  while (ctx.measureText(texto).width > 470 && fs > 20) { fs -= 6; ctx.font = `bold ${fs}px Georgia, serif`; }
  ctx.fillText(texto, 256, 132);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const TIPOS_SIEMPRE_VISIBLES = new Set([
  'lago', 'agua', 'cascada', 'torre', 'castillo', 'muralla', 'arco_roca', 'puerta_monumental',
  'cueva_real', 'cueva', 'puente_colgante_real', 'puente', 'meta', 'inicio', 'bosque', 'pueblo',
  'jefe', 'portal_magico', 'portal_atajo', 'canon_lanzador', 'tirolina', 'tobogan_agua',
  'zona_viento', 'corriente_termica', 'arbol_ez'
]);
const BLANCO_SUELO = new THREE.Color(1.02, 1.02, 1.0);
const COLOR_VEG = { hierba: new THREE.Color('#8fe04a'), trigo: new THREE.Color('#f0c43a'), flores: new THREE.Color('#ef5fae'), hierbaAlta: new THREE.Color('#2f8f3a'), bambu: new THREE.Color('#b6ef6a') };
const COLOR_AREA = { pueblo: '#f5c542', zona: '#e74c3c', bosque: '#2ecc71', rocas: '#95a5a6', riscos: '#c08a52', lago: '#3498db' };
const COLOR_ZONA = { caza: '#e67e22', elite: '#9b59b6', jefe: '#c0392b', pvp: '#e84393', segura: '#2ecc71', arena: '#3498db' };

// ---------------------------------------------------------------------------
// Registro de dibujos por tipo de elemento
// ---------------------------------------------------------------------------
export const DIBUJOS = {};
export function registrarDibujo(tipo, fn) { DIBUJOS[tipo] = fn; }

const matCache = new Map();
function mat(color, extra) {
  const k = color + JSON.stringify(extra || {});
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85 }, extra || {})));
  return matCache.get(k);
}
const MAT_VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
const MAT_VC_SUAVE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
function malla(geo, material, sombra) { const m = new THREE.Mesh(geo, material); m.castShadow = sombra !== false; m.receiveShadow = true; return m; }

// Formas básicas: color y, si se elige, una foto de la biblioteca repetida cada ~1,5 m (no se estira con el tamaño)
const matForma = (p, color) => p.textura ? matFoto(p.textura, color || p.color) : mat(color || p.color);
const geoForma = (g, p) => p.textura ? uvEnMetros(g, p.repeticion || 1.5) : g;
registrarDibujo('caja', (el) => { const p = el.props; const m = malla(geoForma(new THREE.BoxGeometry(p.ancho, p.alto, p.fondo), p), matForma(p)); m.position.y = p.alto / 2; return m; });
// Plataformas con el aspecto del decorado (props.estilo):
//   'islote': roca con la piedra de las paredes del terreno y césped encima (la foto de la hierba del suelo)
//   'piedra': piedra plana para cruzar el agua · 'madera': tablones (repisas, balsas) · sin estilo: caja de colores
const TEX_PLAT = {};
function texPlat(nombre) {
  if (!TEX_PLAT[nombre]) { const t = new THREE.TextureLoader().load((globalThis.MUNDOS_ASSETS || 'vendor/mundos/') + 'assets/rocas/' + nombre + '.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; TEX_PLAT[nombre] = t; }
  return TEX_PLAT[nombre];
}
// Texturas PBR CC0 de Poly Haven (512 px WebP en assets/texturas-ph/)
const TEX_PH = {};
const MAT_PH = {};
function cargarTexPH(clave, sufijo, srgb) {
  const k = clave + '/' + sufijo;
  if (!TEX_PH[k]) {
    const basePh = globalThis.TEXTURAS_PH_BASE || 'assets/texturas-ph/';
    const t = new THREE.TextureLoader().load(basePh + clave + '/' + sufijo + '.webp');
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    TEX_PH[k] = t;
  }
  return TEX_PH[k];
}
function matPolyHaven(clave, colorTinte = '#ffffff', extra = {}) {
  const k = clave + '|' + colorTinte + '|' + JSON.stringify(extra);
  if (!MAT_PH[k]) {
    MAT_PH[k] = new THREE.MeshStandardMaterial(Object.assign({
      map: cargarTexPH(clave, 'diff', true),
      normalMap: cargarTexPH(clave, 'nor', false),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: cargarTexPH(clave, 'rough', false),
      roughness: 0.92,
      color: colorTinte
    }, extra));
  }
  return MAT_PH[k];
}
const GEO_PLAT = {};
function geoRocaBocaAbajo(forma, v) { // roca con la cara plana arriba (y = 0) y el resto colgando
  const k = forma + v;
  if (!GEO_PLAT[k]) { const g = geoRocaForma(forma, v).clone().rotateX(Math.PI); g.computeBoundingBox(); g.translate(0, -g.boundingBox.max.y, 0); g.computeBoundingBox(); GEO_PLAT[k] = g; }
  return GEO_PLAT[k];
}
function agregarGuiasMovil(g, p, top) {
  const matRiel = mat('#334155', { roughness: 0.4, metalness: 0.75 });
  const matLuz = mat('#22d3ee', { emissive: '#06b6d4', emissiveIntensity: 0.9, roughness: 0.2 });
  const rielAncho = p.ancho + 0.16;
  const rielFondo = p.fondo + 0.16;
  for (const sz of [-1, 1]) {
    const riel = malla(new THREE.BoxGeometry(rielAncho, 0.16, 0.16), matRiel);
    riel.position.set(0, top - 0.14, sz * (rielFondo * 0.5 - 0.06));
    g.add(riel);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foco = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), matLuz);
      foco.position.set(sx * (p.ancho * 0.44), top - 0.02, sz * (p.fondo * 0.44));
      g.add(foco);
    }
  }
}

function plataformaNatural(el, ctx) {
  const p = el.props, g = new THREE.Group(), h = E.hashTexto(el.id), top = p.grosor;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';

  if (p.estilo === 'trampolin') {
    const matBase = matPolyHaven('piedra', '#475569', { roughness: 0.78 });
    const matMuelle = mat('#fbbf24', { roughness: 0.25, metalness: 0.85 });
    const matCojin = matPolyHaven('ropa_cuero', '#ef4444', { roughness: 0.44, emissive: '#991b1b', emissiveIntensity: 0.22 });
    const matFlecha = mat('#fef08a', { emissive: '#facc15', emissiveIntensity: 0.85, roughness: 0.2 });

    const rPad = Math.min(p.ancho, p.fondo) * 0.48;
    const hBase = Math.max(0.16, top * 0.3);
    const base = malla(uvEnMetros(new THREE.CylinderGeometry(rPad * 1.02, rPad * 1.08, hBase, 16), 1.6), matBase);
    base.position.y = hBase * 0.5;
    g.add(base);

    // Muelle helicoidal metálico brillante
    const rMuelle = rPad * 0.58;
    const hLibre = Math.max(0.18, top - hBase - 0.18);
    const ptsMuelle = [];
    const vueltas = 3.2;
    for (let i = 0; i <= 36; i++) {
      const f = i / 36;
      const ang = f * Math.PI * 2 * vueltas;
      ptsMuelle.push(new THREE.Vector3(Math.cos(ang) * rMuelle, f * hLibre, Math.sin(ang) * rMuelle));
    }
    const geoMuelle = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsMuelle), 40, 0.085, 8, false);
    const muelle = malla(geoMuelle, matMuelle);
    muelle.position.y = hBase;
    g.add(muelle);

    // Cojín superior elástico con cuero PBR, aro dorado y aro luminoso
    const tapa = new THREE.Group();
    tapa.position.y = top;
    const cojin = malla(uvEnMetros(new THREE.CylinderGeometry(rPad, rPad * 0.96, 0.22, 18), 1.4), matCojin);
    cojin.position.y = -0.11;
    const bordeOro = malla(new THREE.TorusGeometry(rPad * 0.96, 0.08, 10, 24).rotateX(Math.PI / 2), matMuelle);
    bordeOro.position.y = -0.02;
    const aroLuz = new THREE.Mesh(new THREE.RingGeometry(rPad * 0.36, rPad * 0.56, 20).rotateX(-Math.PI / 2), matFlecha);
    aroLuz.position.y = 0.012;
    const centroLuz = new THREE.Mesh(new THREE.CircleGeometry(rPad * 0.2, 16).rotateX(-Math.PI / 2), matFlecha);
    centroLuz.position.y = 0.012;
    tapa.add(cojin, bordeOro, aroLuz, centroLuz);
    g.add(tapa);

    g.userData.tapaTrampolin = tapa;
    g.userData.muelleTrampolin = muelle;
    g.userData.topTrampolin = top;
    return g;
  }

  if (p.estilo === 'trampolin_agua') {
    const matBase = mat('#0e7490', { roughness: 0.25, metalness: 0.35 });
    const matTabla = mat('#06b6d4', { emissive: '#0891b2', emissiveIntensity: 0.42, roughness: 0.16, metalness: 0.2 });
    const matEspuma = mat('#ecfeff', { emissive: '#67e8f9', emissiveIntensity: 0.85, roughness: 0.2 });

    const base = malla(new THREE.BoxGeometry(p.ancho, top * 0.65, p.fondo), matBase);
    base.position.y = top * 0.325;
    g.add(base);

    const tapa = new THREE.Group();
    tapa.position.y = top;
    const tabla = malla(new THREE.BoxGeometry(p.ancho * 0.96, 0.22, p.fondo * 0.94), matTabla);
    tabla.position.y = -0.11;
    tapa.add(tabla);

    for (const zOff of [-0.9, 0.1, 1.0]) {
      const tira = new THREE.Mesh(new THREE.BoxGeometry(p.ancho * 0.72, 0.03, 0.22), matEspuma);
      tira.position.set(0, 0.015, zOff);
      tapa.add(tira);
    }
    const formaFl = new THREE.Shape();
    formaFl.moveTo(-1.1, -0.35);
    formaFl.lineTo(0, 0.65);
    formaFl.lineTo(1.1, -0.35);
    formaFl.lineTo(0.65, -0.35);
    formaFl.lineTo(0, 0.24);
    formaFl.lineTo(-0.65, -0.35);
    formaFl.closePath();
    const fl = new THREE.Mesh(
      new THREE.ExtrudeGeometry(formaFl, { depth: 0.04, bevelEnabled: false }).rotateX(-Math.PI / 2),
      matEspuma
    );
    fl.position.set(0, 0.02, 0);
    tapa.add(fl);
    g.add(tapa);

    g.userData.tapaTrampolin = tapa;
    g.userData.topTrampolin = top;
    return g;
  }

  if (p.estilo === 'hielo') {
    const matHielo = matPolyHaven('islote_nevado', '#bae6fd', { roughness: 0.12, metalness: 0.14 });
    const bloque = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, top, p.fondo), 1.8), matHielo);
    bloque.position.y = top * 0.5;
    const brillo = new THREE.Mesh(
      new THREE.BoxGeometry(p.ancho * 1.01, 0.10, p.fondo * 1.01),
      mat('#e0f2fe', { emissive: '#38bdf8', emissiveIntensity: 0.28, roughness: 0.08, transparent: true, opacity: 0.72 })
    );
    brillo.position.y = top - 0.04;
    g.add(bloque, brillo);
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'cornisa') {
    const usaPiedra = p.materialCornisa === 'piedra';
    const claveC = usaPiedra ? (bioma === 'volcanico' ? 'islote_volcanico' : 'piedra') : 'madera';
    const tinteC = usaPiedra ? (bioma === 'volcanico' ? '#78716c' : '#d6d3d1') : '#c29264';
    const matCornisa = matPolyHaven(claveC, tinteC);
    const matRefuerzo = matPolyHaven('madera', '#6b4423');
    const matHierro = mat('#1e293b', { roughness: 0.38, metalness: 0.8 });

    const pivote = new THREE.Group();
    pivote.position.y = top - 0.16;

    const tablero = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, 0.32, p.fondo), 1.6), matCornisa);
    pivote.add(tablero);

    for (const sx of [-1, 1]) {
      const larguero = malla(uvEnMetros(new THREE.BoxGeometry(0.16, 0.14, p.fondo * 0.98), 1.4), matRefuerzo);
      larguero.position.set(sx * (p.ancho * 0.42), -0.18, 0);
      pivote.add(larguero);
    }

    if (p.balancin) {
      const matAlertaB = mat('#f59e0b', { emissive: '#d97706', emissiveIntensity: 0.55, roughness: 0.3 });
      const ejeRot = p.balancin.eje === 'z'
        ? new THREE.CylinderGeometry(0.14, 0.14, p.ancho + 0.38, 12).rotateZ(Math.PI / 2)
        : new THREE.CylinderGeometry(0.14, 0.14, p.fondo + 0.38, 12).rotateX(Math.PI / 2);
      const ejeM = malla(ejeRot, matHierro);
      ejeM.position.y = -0.22;
      pivote.add(ejeM);

      const matBanda = matPolyHaven('ropa_cuero', '#f59e0b');
      for (const sB of [-1, 1]) {
        const tope = malla(new THREE.BoxGeometry(p.balancin.eje === 'z' ? p.ancho * 0.84 : 0.22, 0.06, p.balancin.eje === 'z' ? 0.22 : p.fondo * 0.84), matBanda);
        const flechaB = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.24), matAlertaB);
        if (p.balancin.eje === 'z') {
          tope.position.set(0, 0.165, sB * (p.fondo * 0.42));
          flechaB.position.set(0, 0.175, sB * (p.fondo * 0.32));
        } else {
          tope.position.set(sB * (p.ancho * 0.42), 0.165, 0);
          flechaB.position.set(sB * (p.ancho * 0.32), 0.175, 0);
        }
        pivote.add(tope, flechaB);
      }
      g.userData.pivoteBalancin = pivote;
    }

    g.add(pivote);
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'muralla_adarve') {
    const pal = bioma === 'volcanico'
      ? { clave: 'islote_volcanico', muro: '#57534e', remate: '#78716c', tela: '#dc2626' }
      : bioma === 'desierto'
        ? { clave: 'islote_desierto', muro: '#dfc198', remate: '#e7cfa8', tela: '#0284c7' }
        : bioma === 'nevado'
          ? { clave: 'piedra', muro: '#cbd5e1', remate: '#f1f5f9', tela: '#0284c7' }
          : bioma === 'otono'
            ? { clave: 'piedra', muro: '#d6c7b2', remate: '#a8a29e', tela: '#d97706' }
            : bioma === 'medieval'
              ? { clave: 'piedra', muro: '#ded8ce', remate: '#a8a29e', tela: '#991b1b' }
              : { clave: 'piedra', muro: '#e7e5e4', remate: '#cbd5e1', tela: '#b91c1c' };
    const matMuro = matPolyHaven(pal.clave, pal.muro);
    const matRemate = matPolyHaven('piedra', pal.remate);
    const matEstandarte = matPolyHaven('ropa_algodon', pal.tela, { side: THREE.DoubleSide, roughness: 0.78 });
    const matMadera = matPolyHaven('madera', '#7c5333');
    const hMuro = Math.max(top, 7.6);

    const cuerpo = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, hMuro, p.fondo), 2.2), matMuro);
    cuerpo.position.y = top - hMuro * 0.5;
    g.add(cuerpo);

    const cornisaM = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho + 0.36, 0.28, p.fondo + 0.16), 1.8), matRemate);
    cornisaM.position.y = top - 0.16;
    g.add(cornisaM);

    const esNieve = bioma === 'nevado';
    const esVolcan = bioma === 'volcanico';
    const esDesierto = bioma === 'desierto';
    const matNieve = esNieve ? matPolyHaven('islote_nevado', '#f8fafc', { roughness: 0.72 }) : null;
    const matBrasa = esVolcan ? mat('#ff6a00', { emissive: '#ff4500', emissiveIntensity: 1.5, roughness: 0.3 }) : null;

    // Almenas laterales con paso central despejado para correr y esquivar
    const nAlm = Math.max(3, Math.floor(p.fondo / 1.45));
    for (const sx of [-1, 1]) {
      const xPre = sx * (p.ancho * 0.5 - 0.22);
      const zocaloPre = malla(uvEnMetros(new THREE.BoxGeometry(0.42, 0.36, p.fondo), 1.6), matRemate);
      zocaloPre.position.set(xPre, top + 0.18, 0);
      g.add(zocaloPre);
      for (let k = 0; k < nAlm; k++) {
        const zA = -p.fondo * 0.42 + (k / Math.max(1, nAlm - 1)) * (p.fondo * 0.84);
        const merlon = malla(uvEnMetros(new THREE.BoxGeometry(0.44, esDesierto ? 0.54 : 0.62, 0.68), 1.4), matMuro);
        merlon.position.set(xPre, top + 0.67, zA);
        g.add(merlon);
        if (esNieve) {
          const copete = malla(uvEnMetros(new THREE.BoxGeometry(0.48, 0.14, 0.72), 1.2), matNieve);
          copete.position.set(xPre, top + 1.03, zA);
          g.add(copete);
        } else if (esDesierto) {
          const remDes = malla(uvEnMetros(new THREE.BoxGeometry(0.38, 0.22, 0.42), 1.2), matRemate);
          remDes.position.set(xPre, top + 1.04, zA);
          g.add(remDes);
        } else if (esVolcan && k % 2 === 0) {
          const brasa = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), matBrasa);
          brasa.position.set(xPre, top + 1.04, zA);
          g.add(brasa);
        }
      }
      // Estandarte heráldico colgante exterior + travesaño
      const barraEst = malla(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 6).rotateX(Math.PI / 2), matMadera);
      barraEst.position.set(sx * (p.ancho * 0.5 + 0.22), top - 0.55, 0);
      const telaEst = malla(uvEnMetros(new THREE.PlaneGeometry(1.1, 2.25), 1.2), matEstandarte);
      telaEst.rotation.y = sx * Math.PI * 0.5;
      telaEst.position.set(sx * (p.ancho * 0.5 + 0.24), top - 1.72, 0);
      g.add(barraEst, telaEst);
    }
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'puente_levadizo') {
    const matTabla = matPolyHaven('madera', '#8b5e3c');
    const matViga = matPolyHaven('madera', '#5c3b22');
    const matHierro = mat('#1e293b', { roughness: 0.34, metalness: 0.85 });
    const matOroPolea = mat('#b45309', { roughness: 0.32, metalness: 0.78 });
    const pivote = new THREE.Group();
    pivote.position.y = top - 0.16;

    const nTab = Math.max(5, Math.round(p.fondo / 0.55));
    for (let k = 0; k < nTab; k++) {
      const tb = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, 0.22, p.fondo / nTab - 0.04), 1.4), matTabla);
      tb.position.set(0, 0.05, -p.fondo * 0.5 + (k + 0.5) * (p.fondo / nTab));
      pivote.add(tb);
    }
    for (const sx of [-1, 1]) {
      const larguero = malla(uvEnMetros(new THREE.BoxGeometry(0.22, 0.24, p.fondo + 0.08), 1.4), matViga);
      larguero.position.set(sx * (p.ancho * 0.44), -0.14, 0);
      // Poste y cabezal de polea conectado mediante cadena tensada al tablero
      const xPos = sx * (p.ancho * 0.46);
      const zPoste = -p.fondo * 0.44;
      const posteP = malla(uvEnMetros(new THREE.BoxGeometry(0.2, 2.25, 0.2), 1.2), matViga);
      posteP.position.set(xPos, 1.0, zPoste);
      const ruedaPolea = malla(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12).rotateZ(Math.PI / 2), matOroPolea);
      ruedaPolea.position.set(xPos, 2.02, zPoste);
      const argolla = malla(new THREE.TorusGeometry(0.11, 0.035, 6, 12), matHierro);
      argolla.position.set(xPos, 0.2, p.fondo * 0.34);

      const pIni = new THREE.Vector3(xPos, 0.2, p.fondo * 0.34);
      const pFin = new THREE.Vector3(xPos, 2.02, zPoste);
      const seg = pFin.clone().sub(pIni);
      const cadena = malla(new THREE.CylinderGeometry(0.045, 0.045, seg.length(), 6), matHierro);
      cadena.position.copy(pIni).addScaledVector(seg, 0.5);
      cadena.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), seg.clone().normalize());
      pivote.add(larguero, posteP, ruedaPolea, argolla, cadena);
    }
    for (const sz of [-0.36, 0, 0.36]) {
      const fleje = malla(new THREE.BoxGeometry(p.ancho + 0.04, 0.05, 0.14), matHierro);
      fleje.position.set(0, 0.17, sz * p.fondo);
      pivote.add(fleje);
    }
    if (p.balancin) g.userData.pivoteBalancin = pivote;
    g.add(pivote);
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'fragil') {
    let clavePh = 'madera';
    let tinte = '#cfa37e';
    let colorGrieta = '#451a03';
    let emissiveGrieta = '#000000';
    let extra = {};
    if (bioma === 'nevado') {
      clavePh = 'islote_nevado';
      tinte = '#bae6fd';
      colorGrieta = '#0369a1';
      emissiveGrieta = '#38bdf8';
      extra = { roughness: 0.22, metalness: 0.1 };
    } else if (bioma === 'desierto') {
      clavePh = 'islote_desierto';
      tinte = '#e7b17a';
      colorGrieta = '#78350f';
    } else if (bioma === 'volcanico') {
      clavePh = 'islote_volcanico';
      tinte = '#96877e';
      colorGrieta = '#ff922b';
      emissiveGrieta = '#ff5a1f';
    }
    const matFragil = matPolyHaven(clavePh, tinte, extra);
    const cuerpo = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, top * 0.72, p.fondo), 1.6), matFragil);
    cuerpo.position.y = top * 0.56;
    g.add(cuerpo);

    const matBorde = mat(colorGrieta, {
      emissive: emissiveGrieta,
      emissiveIntensity: bioma === 'volcanico' ? 0.85 : (bioma === 'nevado' ? 0.65 : 0.1),
      roughness: 0.65
    });
    const marco = malla(new THREE.BoxGeometry(p.ancho + 0.08, 0.12, p.fondo + 0.08), matBorde);
    marco.position.y = top - 0.08;
    g.add(marco);

    // Grietas visibles cruzando la cara superior
    for (const rot of [0.55, -0.75, 1.35]) {
      const grieta = new THREE.Mesh(
        new THREE.BoxGeometry(p.ancho * 0.86, 0.04, 0.09),
        matBorde
      );
      grieta.position.set(0, top + 0.005, 0);
      grieta.rotation.y = rot + (h % 5) * 0.12;
      g.add(grieta);
    }
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'toldo_rebote') {
    const paletasToldo = bioma === 'nevado' ? [['#0284c7', '#f8fafc'], ['#0f766e', '#f1f5f9']]
      : bioma === 'desierto' ? [['#c2410c', '#fef3c7'], ['#b45309', '#fde68a']]
      : bioma === 'volcanico' ? [['#b91c1c', '#fcd34d'], ['#9a3412', '#fed7aa']]
      : bioma === 'tropical' ? [['#06b6d4', '#fef3c7'], ['#f97316', '#ecfeff']]
      : bioma === 'marisma' ? [['#4d7c0f', '#fef9c3'], ['#0f766e', '#ecfccb']]
      : [['#dc2626', '#fef9c3'], ['#2563eb', '#f8fafc'], ['#15803d', '#fef3c7']];
    const [colA, colB] = paletasToldo[h % paletasToldo.length];
    const texToldo = texturaRayas(colA, colB, 5);
    texToldo.wrapS = texToldo.wrapT = THREE.RepeatWrapping;
    texToldo.repeat.set(Math.max(1, p.ancho / 2.2), 1);
    const matLona = new THREE.MeshStandardMaterial({
      map: texToldo,
      roughness: 0.62,
      metalness: 0.04,
      emissive: colA,
      emissiveIntensity: 0.08
    });
    const matEstructura = matPolyHaven('madera', '#8c6239');
    const lona = malla(new THREE.BoxGeometry(p.ancho, 0.16, p.fondo), matLona);
    lona.position.y = top - 0.08;
    g.add(lona);
    // Faldones laterales y frontales del toldo
    for (const sz of [-1, 1]) {
      const faldon = malla(new THREE.BoxGeometry(p.ancho + 0.06, 0.28, 0.06), matLona);
      faldon.position.set(0, top - 0.22, sz * (p.fondo * 0.5));
      g.add(faldon);
    }
    for (const sx of [-1, 1]) {
      const faldonX = malla(new THREE.BoxGeometry(0.06, 0.24, p.fondo), matLona);
      faldonX.position.set(sx * (p.ancho * 0.5), top - 0.2, 0);
      g.add(faldonX);
    }
    // Puntales de madera hasta el suelo o fachada
    const altoPoste = Math.max(0.55, top - 0.14);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const poste = malla(new THREE.CylinderGeometry(0.075, 0.085, altoPoste, 8), matEstructura);
        poste.position.set(sx * (p.ancho * 0.44), altoPoste * 0.5, sz * (p.fondo * 0.43));
        g.add(poste);
      }
    }
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'balcon') {
    const matTab = matPolyHaven('madera', '#d4b48c');
    const matViga = matPolyHaven('madera', '#7c5836');
    const matForja = mat('#1e293b', { roughness: 0.38, metalness: 0.82 });
    const nT = Math.max(3, Math.round(p.ancho / 0.48));
    for (let k = 0; k < nT; k++) {
      const tb = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho / nT - 0.03, 0.16, p.fondo), 1.4), matTab);
      tb.position.set(-p.ancho * 0.5 + (k + 0.5) * (p.ancho / nT), top - 0.08, 0);
      g.add(tb);
    }
    const bastidor = malla(new THREE.BoxGeometry(p.ancho + 0.08, 0.18, p.fondo + 0.08), matViga);
    bastidor.position.y = top - 0.22;
    g.add(bastidor);
    // Ménsulas diagonales de madera bajo el balcón
    for (const sz of [-0.36, 0.36]) {
      const mensula = malla(new THREE.BoxGeometry(p.ancho * 0.76, 0.16, 0.18), matViga);
      mensula.position.set(0, top - 0.52, sz * p.fondo);
      mensula.rotation.z = 0.28;
      g.add(mensula);
    }
    // Barandilla de forja baja en un lateral exterior decorativo sin estorbar el salto longitudinal
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const balaustre = malla(new THREE.CylinderGeometry(0.045, 0.05, 0.42, 6), matForja);
        balaustre.position.set(sx * (p.ancho * 0.46), top + 0.21, sz * (p.fondo * 0.46));
        g.add(balaustre);
      }
    }
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'azotea') {
    const esBlanca = bioma === 'templado';
    const esAdobe = bioma === 'desierto';
    const colorMuro = esBlanca ? '#f5f2eb' : esAdobe ? '#dfc39d' : bioma === 'volcanico' ? '#57534e' : '#e2dcd0';
    const colorRemate = esBlanca ? '#b4532a' : esAdobe ? '#b45309' : bioma === 'volcanico' ? '#ea580c' : '#64748b';
    const matMuro = esBlanca || esAdobe
      ? mat(colorMuro, { roughness: 0.86 })
      : matPolyHaven('piedra', colorMuro);
    const matZocalo = matPolyHaven('piedra', bioma === 'volcanico' ? '#44403c' : '#94a3b8');
    const matLosa = matPolyHaven('piedra', esAdobe ? '#e7cfa8' : '#e2dcd0');
    const matCarp = matPolyHaven('madera', '#6b4423');
    const cuerpo = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, Math.max(0.3, top - 0.16), p.fondo), 2.2), matMuro);
    cuerpo.position.y = Math.max(0.15, (top - 0.16) * 0.5);
    const losa = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho + 0.16, 0.18, p.fondo + 0.16), 1.8), matLosa);
    losa.position.y = top - 0.09;
    const cornisa = malla(new THREE.BoxGeometry(p.ancho + 0.26, 0.12, p.fondo + 0.26), mat(colorRemate, { roughness: 0.65 }));
    cornisa.position.y = top - 0.22;
    g.add(cuerpo, losa, cornisa);

    // Si es una casa-torre alta (>= 2,6 m), añadir zócalo de mampostería, ventanas con alféizar y puerta
    if (top >= 2.6) {
      const hZoc = Math.min(0.95, top * 0.28);
      const zocalo = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho + 0.08, hZoc, p.fondo + 0.08), 1.8), matZocalo);
      zocalo.position.y = hZoc * 0.5;
      g.add(zocalo);
      const matCristal = mat('#fef3c7', { emissive: '#f59e0b', emissiveIntensity: 0.28, roughness: 0.25 });
      const yVent = top - 1.15;
      for (const ang of [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5]) {
        const esEjeZ = Math.abs(Math.cos(ang)) > 0.5;
        const distCara = (esEjeZ ? p.fondo : p.ancho) * 0.5 + 0.03;
        const marco = malla(new THREE.BoxGeometry(0.86, 1.05, 0.08), matCarp);
        const vidrio = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.8, 0.1), matCristal);
        const alfeizar = malla(new THREE.BoxGeometry(1.02, 0.12, 0.18), matZocalo);
        const grpV = new THREE.Group();
        alfeizar.position.set(0, -0.54, 0.04);
        grpV.add(marco, vidrio, alfeizar);
        grpV.rotation.y = ang;
        grpV.position.set(Math.sin(ang) * distCara, yVent, Math.cos(ang) * distCara);
        g.add(grpV);
      }
    }
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'pasarela_tejado') {
    const matTab = matPolyHaven('madera', '#deb887');
    const matViga = matPolyHaven('madera', '#78502b');
    const matCuerda = mat('#92400e', { roughness: 0.85 });
    const nP = Math.max(4, Math.round(p.fondo / 0.52));
    for (let k = 0; k < nP; k++) {
      const tb = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, 0.14, p.fondo / nP - 0.04), 1.4), matTab);
      tb.position.set(0, top - 0.07, -p.fondo * 0.5 + (k + 0.5) * (p.fondo / nP));
      g.add(tb);
    }
    for (const sx of [-1, 1]) {
      const larguero = malla(new THREE.BoxGeometry(0.18, 0.2, p.fondo), matViga);
      larguero.position.set(sx * (p.ancho * 0.45), top - 0.22, 0);
      g.add(larguero);
      for (const sz of [-0.46, 0, 0.46]) {
        const poste = malla(new THREE.BoxGeometry(0.13, 0.58, 0.13), matViga);
        poste.position.set(sx * (p.ancho * 0.46), top + 0.24, sz * p.fondo);
        g.add(poste);
      }
      const pasamanos = malla(new THREE.CylinderGeometry(0.035, 0.035, p.fondo, 6).rotateX(Math.PI / 2), matCuerda);
      pasamanos.position.set(sx * (p.ancho * 0.46), top + 0.46, 0);
      g.add(pasamanos);
    }
    // Banderines de feria colgando bajo los largueros
    const colsB = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#f97316'];
    const geoB = new THREE.ConeGeometry(0.15, 0.3, 3).rotateX(Math.PI);
    const nB = Math.max(4, Math.floor(p.fondo / 0.95));
    for (let k = 0; k < nB; k++) {
      const zb = -p.fondo * 0.44 + ((k + 0.5) / nB) * (p.fondo * 0.88);
      const tri = malla(geoB, mat(colsB[k % colsB.length], { roughness: 0.5 }));
      tri.scale.set(0.3, 1, 1);
      tri.position.set(p.ancho * 0.45, top - 0.44, zb);
      g.add(tri);
    }
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'puente_urbano') {
    const matSillar = matPolyHaven('piedra', bioma === 'volcanico' ? '#78716c' : '#d6d3d1');
    const matCalzada = matPolyHaven('madera', '#ccb08e');
    const tablero = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, 0.32, p.fondo), 1.8), matCalzada);
    tablero.position.y = top - 0.16;
    g.add(tablero);
    for (const sx of [-1, 1]) {
      const pretil = malla(uvEnMetros(new THREE.BoxGeometry(0.32, 0.56, p.fondo), 1.8), matSillar);
      pretil.position.set(sx * (p.ancho * 0.5 - 0.14), top + 0.12, 0);
      g.add(pretil);
      // Pilares de mampostería que bajan hasta el lecho del canal
      for (const sz of [-0.42, 0.42]) {
        const pilar = malla(uvEnMetros(new THREE.BoxGeometry(0.52, 4.4, 0.62), 2.0), matSillar);
        pilar.position.set(sx * (p.ancho * 0.42), top - 2.35, sz * p.fondo);
        g.add(pilar);
      }
    }
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'turbo_suelo') {
    const matPlaca = matPolyHaven('piedra', '#475569', { roughness: 0.42, metalness: 0.35 });
    const placa = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, top, p.fondo), 1.6), matPlaca);
    placa.position.y = top * 0.5;
    g.add(placa);

    const matFlechaT = mat('#22d3ee', { emissive: '#06b6d4', emissiveIntensity: 1.0, roughness: 0.2 });
    const matBordeT = mat('#facc15', { emissive: '#eab308', emissiveIntensity: 0.55, roughness: 0.25 });
    for (const sx of [-1, 1]) {
      const rielT = malla(new THREE.BoxGeometry(0.18, 0.08, p.fondo), matBordeT);
      rielT.position.set(sx * (p.ancho * 0.48), top + 0.02, 0);
      g.add(rielT);
    }
    const formaFl = new THREE.Shape();
    formaFl.moveTo(-0.85, -0.32);
    formaFl.lineTo(0, 0.36);
    formaFl.lineTo(0.85, -0.32);
    formaFl.lineTo(0.55, -0.32);
    formaFl.lineTo(0, 0.14);
    formaFl.lineTo(-0.55, -0.32);
    formaFl.closePath();
    const geoFl = new THREE.ExtrudeGeometry(formaFl, { depth: 0.04, bevelEnabled: false }).rotateX(-Math.PI / 2);
    for (const zOff of [-0.9, 0, 0.9]) {
      const fl = new THREE.Mesh(geoFl, matFlechaT);
      fl.position.set(0, top + 0.015, zOff);
      g.add(fl);
    }
    return g;
  }

  if (p.estilo === 'balsa') {
    if (bioma === 'nevado') {
      const matHielo = matPolyHaven('islote_nevado', '#dbeafe', { roughness: 0.24, metalness: 0.08 });
      const bloque = malla(uvEnMetros(new THREE.CylinderGeometry(p.ancho * 0.49, p.ancho * 0.53, top, 9), 2.0), matHielo);
      bloque.scale.set(1, 1, p.fondo / Math.max(0.1, p.ancho));
      bloque.position.y = top * 0.5;
      g.add(bloque);
    } else if (bioma === 'volcanico') {
      const matBasalto = matPolyHaven('islote_volcanico', '#92857c');
      const losa = malla(uvEnMetros(new THREE.CylinderGeometry(p.ancho * 0.48, p.ancho * 0.52, top, 8), 2.0), matBasalto);
      losa.scale.set(1, 1, p.fondo / Math.max(0.1, p.ancho));
      losa.position.y = top * 0.5;
      const ribeteLava = new THREE.Mesh(
        new THREE.TorusGeometry(p.ancho * 0.49, 0.06, 6, 16).rotateX(Math.PI / 2),
        mat('#ff922b', { emissive: '#ff5500', emissiveIntensity: 1.0 })
      );
      ribeteLava.scale.set(1, p.fondo / Math.max(0.1, p.ancho), 1);
      ribeteLava.position.y = top * 0.65;
      g.add(losa, ribeteLava);
    } else {
      const matTronco = matPolyHaven('madera', '#cfa87e');
      const matCuerda = mat('#a16207', { roughness: 0.85 });
      const nTroncos = Math.max(4, Math.round(p.ancho / 0.55));
      const rT = Math.min(0.24, top * 0.46);
      for (let k = 0; k < nTroncos; k++) {
        const tronco = malla(
          uvEnMetros(new THREE.CylinderGeometry(rT, rT, p.fondo, 10).rotateX(Math.PI / 2), 1.6),
          matTronco
        );
        tronco.position.set(-p.ancho * 0.5 + (k + 0.5) * (p.ancho / nTroncos), top - rT, 0);
        g.add(tronco);
      }
      for (const sz of [-1, 1]) {
        const cuerda = malla(new THREE.BoxGeometry(p.ancho + 0.06, 0.1, 0.14), matCuerda);
        cuerda.position.set(0, top - rT * 0.5, sz * p.fondo * 0.34);
        g.add(cuerda);
      }
    }
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'puente_colgante') {
    const matTabla = matPolyHaven('madera', '#d6b48a');
    const matViga = matPolyHaven('madera', '#6b4423');
    const matCuerda = mat('#a16207', { roughness: 0.88 });
    const pivote = new THREE.Group();
    pivote.position.y = top - 0.12;
    const nTab = Math.max(4, Math.round(p.fondo / 0.56));
    for (let k = 0; k < nTab; k++) {
      const tb = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, 0.16, p.fondo / nTab - 0.05), 1.4), matTabla);
      tb.position.set(0, 0.04, -p.fondo * 0.5 + (k + 0.5) * (p.fondo / nTab));
      pivote.add(tb);
    }
    for (const sx of [-1, 1]) {
      const xB = sx * (p.ancho * 0.46);
      const cuerdaBaja = malla(new THREE.CylinderGeometry(0.05, 0.05, p.fondo + 0.1, 6).rotateX(Math.PI / 2), matCuerda);
      cuerdaBaja.position.set(xB, -0.05, 0);
      pivote.add(cuerdaBaja);
      for (const sz of [-0.46, 0.46]) {
        const poste = malla(uvEnMetros(new THREE.BoxGeometry(0.14, 0.92, 0.14), 1.2), matViga);
        poste.position.set(xB, top + 0.34, sz * p.fondo);
        g.add(poste);
      }
      // Cuerda superior en catenaria ligera entre los postes
      const ptsC = [];
      for (let i = 0; i <= 10; i++) {
        const f = i / 10;
        const zC = -p.fondo * 0.46 + f * (p.fondo * 0.92);
        const sag = Math.sin(f * Math.PI) * 0.24;
        ptsC.push(new THREE.Vector3(xB, top + 0.72 - sag, zC));
      }
      const cuerdaAlta = malla(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsC), 14, 0.036, 6, false), matCuerda);
      g.add(cuerdaAlta);
    }
    g.add(pivote);
    g.userData.pivoteColgante = pivote;
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }

  if (p.estilo === 'madera') {
    const matTablon = matPolyHaven('madera', '#e2cdb5');
    const matViga = matPolyHaven('madera', '#a38262');
    const n = Math.max(3, Math.round(p.ancho / 0.5));
    for (let k = 0; k < n; k++) {
      const tb = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho / n - 0.04, 0.16, p.fondo * (0.96 + ((h >> k) & 1) * 0.04)), 1.4), matTablon);
      tb.position.set(-p.ancho / 2 + (k + 0.5) * p.ancho / n, top - 0.08, 0); tb.rotation.z = (((h >> (k + 3)) & 3) - 1.5) * 0.006; g.add(tb);
    }
    for (const sz of [-1, 1]) { const vg = malla(uvEnMetros(new THREE.BoxGeometry(p.ancho, 0.18, 0.22), 1.4), matViga); vg.position.set(0, top - 0.25, sz * p.fondo * 0.32); g.add(vg); }
    if (p.movil) agregarGuiasMovil(g, p, top);
    return g;
  }
  const roca = geoRocaBocaAbajo(p.estilo === 'piedra' ? 'losa' : 'canto', h % 3), bb = roca.boundingBox;
  const sx = p.ancho / (bb.max.x - bb.min.x) * 1.04, sz = p.fondo / (bb.max.z - bb.min.z) * 1.04;
  const hondo = p.estilo === 'piedra' ? Math.max(1.2, p.grosor * 1.6) : Math.max(2.2, Math.min(p.ancho, p.fondo) * 0.75);
  const mr = malla(roca, materialRoca(p.piedra || 'granito'));
  mr.scale.set(sx, hondo / (bb.max.y - bb.min.y), sz);
  mr.position.y = p.estilo === 'piedra' ? top : top - 0.3;
  g.add(mr);
  if (p.estilo === 'piedra') {
    // Laja superior PBR de Poly Haven para lectura clara del borde al saltar
    const tapa = malla(uvEnMetros(new THREE.CylinderGeometry(p.ancho * 0.48, p.ancho * 0.51, 0.24, 10), 2.0), matPolyHaven('piedra', '#ebe6dc'));
    tapa.scale.set(1, 1, p.fondo / Math.max(0.1, p.ancho));
    tapa.position.y = top - 0.1;
    g.add(tapa);
  }
  if (p.estilo === 'islote') { // superficie PBR por bioma y canto de roca
    const forma = new THREE.Shape(), n = 14;
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, rr = 1 + Math.sin(a * 3 + h) * 0.05; const x = Math.cos(a) * p.ancho / 2 * rr * 1.02, z = Math.sin(a) * p.fondo / 2 * rr * 1.02; if (k) forma.lineTo(x, z); else forma.moveTo(x, z); }
    const capa = new THREE.ExtrudeGeometry(forma, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.12, bevelSegments: 2 }).rotateX(Math.PI / 2);
    capa.translate(0, top, 0);
    capa.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(capa.attributes.position.count * 3).fill(0.9), 3));
    const uv = capa.attributes.uv, pos = capa.attributes.position;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 2.6, pos.getZ(i) / 2.6);
    const claveBioma = ['otono', 'desierto', 'nevado', 'volcanico'].includes(bioma) ? 'islote_' + bioma : 'islote_templado';
    const mc = matPolyHaven(claveBioma, bioma === 'volcanico' ? '#d8c8bc' : '#ffffff');
    const malCapa = new THREE.Mesh(capa, [mc, materialRoca(p.piedra || 'granito')]);
    malCapa.castShadow = malCapa.receiveShadow = true;
    g.add(malCapa);
  }
  if (p.movil) agregarGuiasMovil(g, p, top);
  return g;
}
registrarDibujo('plataforma', (el, ctx) => {
  let g;
  if (el.props.estilo && el.props.estilo !== 'color') {
    g = plataformaNatural(el, ctx);
  } else {
    const p = el.props;
    g = new THREE.Group();
    const cuerpo = malla(geoForma(new THREE.BoxGeometry(p.ancho, p.grosor * 0.8, p.fondo), p), matForma(p)); cuerpo.position.y = p.grosor * 0.4;
    const tapa = malla(new THREE.BoxGeometry(p.ancho + 0.1, p.grosor * 0.2, p.fondo + 0.1), mat(p.borde)); tapa.position.y = p.grosor * 0.9;
    g.add(cuerpo, tapa);
  }
  if (el.props && el.props.volteo) {
    const top = el.props.grosor || 1.0;
    const piv = new THREE.Group();
    piv.position.y = top * 0.5;
    while (g.children.length) {
      const ch = g.children[0];
      ch.position.y -= top * 0.5;
      piv.add(ch);
    }
    const matAvisoV = mat('#f59e0b', { emissive: '#d97706', emissiveIntensity: 0.45, roughness: 0.35 });
    for (const sz of [-1, 1]) {
      const banda = new THREE.Mesh(new THREE.BoxGeometry((el.props.ancho || 3.4) + 0.08, 0.08, 0.16), matAvisoV);
      banda.position.set(0, top * 0.5 + 0.02, sz * ((el.props.fondo || 3.4) * 0.46));
      piv.add(banda);
    }
    g.add(piv);
    g.userData.pivoteVolteo = piv;
  }
  return g;
});
registrarDibujo('rampa', (el) => { const p = el.props; return malla(geoForma(geoRampa(p.ancho, p.alto, p.largo), p), matForma(p)); });
registrarDibujo('cilindro', (el) => { const p = el.props; const m = malla(geoForma(new THREE.CylinderGeometry(p.radio, p.radio, p.alto, 24), p), matForma(p)); m.position.y = p.alto / 2; return m; });
registrarDibujo('esfera', (el) => { const p = el.props; const m = malla(new THREE.SphereGeometry(p.radio, 24, 16), mat(p.color)); m.position.y = p.radio; return m; });
registrarDibujo('muro', (el) => { const p = el.props; const m = malla(geoForma(new THREE.BoxGeometry(p.largo, p.alto, p.grosor), p), matForma(p)); m.position.y = p.alto / 2 - 0.3; return m; });
const CACHE_ALFOMBRA_PETALOS = {};
function texturaAlfombraPetalos(esAlmendro) {
  const k = esAlmendro ? 'almendro' : 'cerezo';
  if (CACHE_ALFOMBRA_PETALOS[k]) return CACHE_ALFOMBRA_PETALOS[k];
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const rng = E.crearAzar(esAlmendro ? 907 : 503);
  const cols = esAlmendro
    ? ['rgba(255,244,246,0.85)', 'rgba(252,226,235,0.8)', 'rgba(249,205,220,0.75)']
    : ['rgba(252,202,222,0.86)', 'rgba(244,148,186,0.8)', 'rgba(255,232,242,0.82)'];
  for (let i = 0; i < 160; i++) {
    const rad = Math.sqrt(rng.next()) * 116;
    const ang = rng.next() * Math.PI * 2;
    const px = 128 + Math.cos(ang) * rad;
    const py = 128 + Math.sin(ang) * rad;
    x.save();
    x.translate(px, py);
    x.rotate(rng.next() * Math.PI * 2);
    x.globalAlpha = Math.max(0.25, 1 - (rad / 120) * 0.72);
    x.fillStyle = cols[i % cols.length];
    x.beginPath();
    x.ellipse(0, 0, 3.2 + rng.next() * 2.4, 1.9 + rng.next() * 1.4, 0, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return (CACHE_ALFOMBRA_PETALOS[k] = tex);
}

registrarDibujo('arbol', (el, ctx) => {
  const sp = especieReal(el.props.especie, ctx), glb = E.ARBOLES_GLB[sp];
  if (!glb) { const m = malla(geoArbol(sp), MAT_VC); m.scale.setScalar((el.props.alto || 9) / 10); return m; }
  const datos = () => [{ e: sp, x: el.x, y: E.alturaEn(ctx.esc, el.x, el.z) + (el.y || 0) - 0.15, z: el.z, alto: (el.props.alto || glb.alto) * (el.escala || 1), rot: (el.rotY || 0) * DEG, tinte: 1 }];
  const g = arbolesGlb(el, ctx, datos());
  const alto = (el.props.alto || glb.alto);
  const toque = new THREE.Mesh(new THREE.CylinderGeometry(alto * 0.22, alto * 0.22, alto, 8).translate(0, alto / 2, 0), new THREE.MeshBasicMaterial({ visible: false }));
  g.add(toque);
  if (sp === 'cerezo_flor' || sp === 'almendro_flor') {
    const radioAlf = Math.min(5.2, alto * 0.36);
    const matAlf = new THREE.MeshStandardMaterial({
      map: texturaAlfombraPetalos(sp === 'almendro_flor'),
      transparent: true,
      alphaTest: 0.08,
      roughness: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3
    });
    const alfombra = new THREE.Mesh(new THREE.CircleGeometry(radioAlf, 20).rotateX(-Math.PI / 2), matAlf);
    alfombra.position.y = 0.09;
    alfombra.receiveShadow = true;
    g.add(alfombra);
  }
  g.userData.alColocar = () => ctx.vegetacion.registrar(el.id, datos());
  return g;
});
registrarDibujo('roca', (el, ctx) => {
  const h = E.hashTexto(el.id), p = el.props;
  const forma = !p.forma || p.forma === 'variada' ? formaAzar((h % 1000) / 1000) : p.forma;
  const ps = piedrasDe(p.piedra, h), mat = materialRoca(ps[h % ps.length], 0, tinteRoca(p.color));
  const m = malla(geoRocaForma(forma, h % 3), mat);
  m.scale.setScalar(p.tam); m.rotation.y = (h % 360) * DEG; void ctx; return m;
});

// Dispersión en un área (bosque, pedregal) con InstancedMesh; la altura sigue al terreno.
function dispersar(el, ctx, cantidad, crearInstancias) {
  const rng = E.crearAzar(el.props.semilla || 1), r = el.props.radio, esc = ctx.esc;
  const pts = [];
  const agua = esc.terreno.agua.activa ? esc.terreno.agua.nivel : -Infinity;
  const caminos = ctx.muestrasCaminos();
  const holgura = el.props.holgura || 0; // metros libres de más a los lados de los caminos (bosques junto a la pista)
  for (let k = 0; k < cantidad * 3 && pts.length < cantidad; k++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * r;
    const x = el.x + Math.cos(a) * d, z = el.z + Math.sin(a) * d;
    if (!E.dentro(esc, x, z)) continue;
    const h = E.alturaEn(esc, x, z);
    if (h < agua + 0.6) continue;
    if (caminos.some(c => c.cerca(x, z, holgura))) continue;
    pts.push({ x, z, y: h, s: rng.next(), rot: rng.next() * Math.PI * 2, v: rng.next() });
  }
  return crearInstancias(pts, rng);
}
registrarDibujo('bosque', (el, ctx) => {
  const p = el.props, area = Math.PI * p.radio * p.radio;
  const n = Math.min(4000, Math.round(area / 1000 * p.densidad));
  return dispersar(el, ctx, n, (pts, rng) => {
    const g = new THREE.Group();
    const especies = p.especie === 'mixto' ? mezcla(ctx) : [especieReal(p.especie, ctx)];
    const porEspecie = {};
    const rocas = [];
    for (const q of pts) {
      if (q.v < (p.rocas || 0) * 0.5) { rocas.push(q); continue; }
      const sp = especies[Math.floor(q.v * 997) % especies.length];
      (porEspecie[sp] = porEspecie[sp] || []).push(q);
    }
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), ejeY = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const conModelo = [];
    for (const [sp, lista] of Object.entries(porEspecie)) {
      const glb = E.ARBOLES_GLB[sp];
      if (glb) {
        for (const q of lista) conModelo.push({ e: sp, x: q.x, y: q.y - 0.15, z: q.z, alto: glb.alto * (p.tamano || 1) * (0.78 + q.s * 0.44), rot: q.rot, tinte: 0.85 + q.v * 0.3 });
        continue;
      }
      const im = new THREE.InstancedMesh(geoArbol(sp), MAT_VC, lista.length);
      lista.forEach((q, k) => {
        const alto = p.altoMin + (p.altoMax - p.altoMin) * q.s;
        p3.set(q.x - el.x, q.y - ctx.baseY - 0.2, q.z - el.z); q4.setFromAxisAngle(ejeY, q.rot); s3.setScalar(alto / 10);
        im.setMatrixAt(k, m4.compose(p3, q4, s3));
        col.setScalar(0.82 + q.v * 0.3); im.setColorAt(k, col);
      });
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
      g.add(im);
    }
    if (rocas.length) g.add(instanciasRocas(rocas, el, ctx, 0.5, 2.2, '#7d7a74', { piedra: 'mezcla', semilla: (p.semilla || 1) + 3 }));
    if (conModelo.length) { ctx.vegetacion.registrar(el.id, conModelo); g.userData.alQuitar = () => ctx.vegetacion.quitar(el.id); }
    g.userData.sinEscala = true;
    return g;
  });
});
// Rocas instanciadas: se agrupan por forma (canto, losa, bloque…, dos variantes de cada) y por foto de piedra.
// opts: { forma: 'variada' | 'canto' | …, piedra: 'mezcla' | 'granito' | …, semilla }
function instanciasRocas(pts, el, ctx, tMin, tMax, color, opts) {
  opts = opts || {};
  const g = new THREE.Group();
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), eu = new THREE.Euler(), col = new THREE.Color();
  const piedras = piedrasDe(opts.piedra, opts.semilla != null ? opts.semilla : (el.props.semilla || 1));
  const tinte = tinteRoca(color);
  const grupos = new Map();
  pts.forEach(q => {
    const t = (q.v * 7.13) % 1, forma = !opts.forma || opts.forma === 'variada' ? formaAzar(t) : opts.forma;
    const variante = Math.floor(q.v * 977) % 2, piedra = piedras[Math.floor(q.v * 313) % piedras.length];
    const k = forma + variante + piedra;
    if (!grupos.has(k)) grupos.set(k, { forma, variante, piedra, lista: [] });
    grupos.get(k).lista.push(q);
  });
  for (const gr of grupos.values()) {
    const im = new THREE.InstancedMesh(geoRocaForma(gr.forma, gr.variante), materialRoca(gr.piedra), gr.lista.length);
    gr.lista.forEach((q, k) => {
      const t = tMin + (tMax - tMin) * q.s * q.s;
      const incl = gr.forma === 'aguja' ? 0.12 : 0.18; // algo ladeadas, no todas rectas
      eu.set((q.v - 0.5) * incl, q.rot, (((q.v * 13.7) % 1) - 0.5) * incl);
      p3.set(q.x - el.x, q.y - ctx.baseY, q.z - el.z); q4.setFromEuler(eu); s3.setScalar(t);
      im.setMatrixAt(k, m4.compose(p3, q4, s3));
      col.copy(tinte).multiplyScalar(0.82 + ((q.v * 31.1) % 1) * 0.3); im.setColorAt(k, col);
    });
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
    g.add(im);
  }
  return g;
}
registrarDibujo('rocas', (el, ctx) => {
  const p = el.props;
  const g = dispersar(el, ctx, Math.min(2000, p.cantidad | 0), pts => instanciasRocas(pts, el, ctx, p.tamMin, p.tamMax, p.color, { forma: p.forma, piedra: p.piedra, semilla: p.semilla }));
  g.userData.sinEscala = true; return g;
});
// Riscos: peñascos de roca con foto real que asoman de las laderas empinadas y las cumbres. Cada risco es una
// aguja o un bloque grande, unas lajas apoyadas alrededor y derrubios ladera abajo, de la misma piedra.
function alturaGeo(geo) { if (!geo.boundingBox) geo.computeBoundingBox(); return Math.max(0.3, geo.boundingBox.max.y); }
registrarDibujo('riscos', (el, ctx) => {
  const p = el.props, esc = ctx.esc, rng = E.crearAzar((p.semilla || 1) * 7 + 3);
  const agua = esc.terreno.agua.activa ? esc.terreno.agua.nivel : -Infinity;
  const caminos = ctx.muestrasCaminos();
  const pend = (x, z) => { const e = 2; return Math.hypot(E.alturaEn(esc, x + e, z) - E.alturaEn(esc, x - e, z), E.alturaEn(esc, x, z + e) - E.alturaEn(esc, x, z - e)) / (2 * e); };
  // candidatos: en «laderas y cumbres» se quedan los más empinados y altos
  const cand = [];
  const n = Math.max(1, Math.min(200, p.cantidad | 0));
  for (let k = 0; k < n * 14; k++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * p.radio;
    const x = el.x + Math.cos(a) * d, z = el.z + Math.sin(a) * d;
    if (!E.dentro(esc, x, z)) continue;
    const y = E.alturaEn(esc, x, z);
    if (y < agua + 1) continue;
    if (caminos.some(c => c.cerca(x, z, p.altoMax * 0.4 + 3))) continue;
    cand.push({ x, z, y, s: pend(x, z), v: rng.next() });
  }
  if (p.pendiente !== false) {
    const ys = cand.map(c => c.y), y0 = Math.min(...ys), y1 = Math.max(...ys);
    cand.forEach(c => { c.nota = Math.min(1.5, c.s) + 0.6 * (c.y - y0) / Math.max(1, y1 - y0) + c.v * 0.25; });
    cand.sort((a, b) => b.nota - a.nota);
  }
  const elegidos = [], sep = Math.max(4, (p.altoMin + p.altoMax) * 0.45);
  for (const c of cand) {
    if (elegidos.length >= n) break;
    if (elegidos.some(o => Math.hypot(o.x - c.x, o.z - c.z) < sep)) continue;
    elegidos.push(c);
  }
  const mezcla = piedrasDe('mezcla', p.semilla || 1);
  const piedraDe = (x, z) => p.piedra === 'mezcla' ? mezcla[Math.floor(rng.next() * mezcla.length)]
    : p.piedra && p.piedra !== 'auto' ? p.piedra : (E.piedraPared(esc, x, z) || 'granito');
  // piezas: { forma, variante, piedra, x, y, z, alto, ancho, giro, incl: [x, z] }
  const piezas = [];
  const suelo = (x, z, r) => Math.min(E.alturaEn(esc, x, z), E.alturaEn(esc, x + r, z), E.alturaEn(esc, x - r, z), E.alturaEn(esc, x, z + r), E.alturaEn(esc, x, z - r));
  for (const c of elegidos) {
    const H = p.altoMin + (p.altoMax - p.altoMin) * Math.pow(rng.next(), 0.7);
    const piedra = piedraDe(c.x, c.z);
    // ladera abajo
    const e = 2, gx = E.alturaEn(esc, c.x + e, c.z) - E.alturaEn(esc, c.x - e, c.z), gz = E.alturaEn(esc, c.x, c.z + e) - E.alturaEn(esc, c.x, c.z - e);
    const gl = Math.hypot(gx, gz) || 1, bx = -gx / gl, bz = -gz / gl;
    const ancho = H * (0.3 + rng.next() * 0.18);
    const principal = rng.next() < 0.75 ? 'risco' : 'bloque';
    piezas.push({ forma: principal, variante: Math.floor(rng.next() * 2), piedra, x: c.x, z: c.z, y: suelo(c.x, c.z, ancho * 0.5), alto: H, ancho, giro: rng.next() * Math.PI * 2, incl: [bx * 0.1, bz * 0.1] });
    const nLajas = 2 + Math.floor(rng.next() * 3);
    for (let k = 0; k < nLajas; k++) {
      const a = rng.next() * Math.PI * 2, d = ancho * (0.55 + rng.next() * 0.6);
      const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, h = H * (0.3 + rng.next() * 0.4), w = h * (0.5 + rng.next() * 0.35);
      piezas.push({ forma: rng.next() < 0.45 ? 'risco' : rng.next() < 0.5 ? 'partida' : 'bloque', variante: Math.floor(rng.next() * 2), piedra, x, z, y: suelo(x, z, w * 0.5), alto: h, ancho: w,
        giro: rng.next() * Math.PI * 2, incl: [Math.cos(a) * 0.22, Math.sin(a) * 0.22] });
    }
    const nCantos = 3 + Math.floor(rng.next() * 5);
    for (let k = 0; k < nCantos; k++) {
      const d = ancho * (1.2 + rng.next() * 2.2), lat = (rng.next() - 0.5) * ancho * 2;
      const x = c.x + bx * d - bz * lat, z = c.z + bz * d + bx * lat, h = H * (0.05 + rng.next() * 0.08);
      piezas.push({ forma: rng.next() < 0.5 ? 'canto' : 'losa', variante: Math.floor(rng.next() * 2), piedra, x, z, y: E.alturaEn(esc, x, z), alto: h, ancho: h * 1.6, giro: rng.next() * Math.PI * 2, incl: [0.15, 0.1] });
    }
  }
  const g = new THREE.Group();
  const grupos = new Map();
  for (const q of piezas) { const k = q.forma + q.variante + q.piedra; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(q); }
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), eu = new THREE.Euler(), col = new THREE.Color();
  for (const lista of grupos.values()) {
    const { forma, variante, piedra } = lista[0];
    const geo = geoRocaForma(forma, variante), hg = alturaGeo(geo);
    if (!geo.boundingBox) geo.computeBoundingBox();
    const ag = Math.max(0.3, geo.boundingBox.max.x - geo.boundingBox.min.x);
    const im = new THREE.InstancedMesh(geo, materialRoca(piedra, 3.2), lista.length);
    lista.forEach((q, k) => {
      eu.set(q.incl[1], q.giro, -q.incl[0]);
      p3.set(q.x - el.x, q.y - ctx.baseY, q.z - el.z); q4.setFromEuler(eu);
      s3.set(q.ancho / ag, q.alto / hg, q.ancho / ag * (0.8 + ((k * 0.37) % 0.3)));
      im.setMatrixAt(k, m4.compose(p3, q4, s3));
      col.setScalar(0.88 + ((k * 0.618) % 1) * 0.2); im.setColorAt(k, col);
    });
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
    g.add(im);
  }
  g.userData.sinEscala = true;
  return g;
});
// Lámina de agua rectangular (pozas, el río del cañón): a la altura del elemento; solo se ve donde el suelo queda debajo
registrarDibujo('agua', (el, ctx) => {
  const p = el.props;
  const esLava = ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma === 'volcanico';
  const geo = new THREE.PlaneGeometry(p.ancho, p.largo, Math.max(2, Math.ceil(p.ancho / 3)), Math.max(2, Math.ceil(p.largo / 3))).rotateX(-Math.PI / 2);
  const uvs = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) uvs.setXY(i, pos.getX(i) / 9, pos.getZ(i) / 9);
  const t = (el.rotY || 0) * DEG, c = Math.cos(t), sn = Math.sin(t);
  ponerHondura(geo, ctx.esc, ctx.baseY, (x, z) => ({ x: el.x + x * c + z * sn, z: el.z - x * sn + z * c }));
  const hondo = new THREE.Color(p.color || '#2f6f8f').multiplyScalar(0.45);
  const matAgua = ctx.materialAgua({
    colorHondo: esLava ? '#c92a0a' : ('#' + hondo.getHexString()),
    colorSomero: esLava ? '#ffba38' : '#4f8a80',
    hondura: 1.4,
    esLava,
    flujo: p.corriente ? [0, -1.2 * p.corriente] : undefined,
    clave: (esLava ? 'lava' : 'agua') + hondo.getHexString() + (p.corriente || 0)
  });
  if (esLava) { matAgua.emissive.set('#ff5a00'); matAgua.emissiveIntensity = 1.25; }
  const m = new THREE.Mesh(geo, matAgua);
  m.receiveShadow = true; m.renderOrder = 2;
  const g = new THREE.Group(); g.add(m); return g;
});
registrarDibujo('lago', (el, ctx) => {
  const p = el.props;
  // disco con anillos (para que la hondura varíe de la orilla al centro) y uv en metros
  const geo = new THREE.RingGeometry(0.01, p.radio * 1.35, 72, 18).rotateX(-Math.PI / 2); // la orilla la marca el terreno
  const uvs = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) uvs.setXY(i, pos.getX(i) / 9, pos.getZ(i) / 9);
  const nivel = ctx.baseY + (p.nivel || 0) + 0.05;
  ponerHondura(geo, ctx.esc, nivel, (x, z) => ({ x: el.x + x, z: el.z + z }));
  const hp = geo.attributes.aProf; // el anillo de fuera, siempre fuera del agua: así no flota sobre terreno más bajo
  for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i), pos.getZ(i)) > p.radio * 1.3) hp.setX(i, Math.min(-0.35, hp.getX(i)));
  const hondo = new THREE.Color(p.color || '#2f6f8f').multiplyScalar(0.45);
  const m = new THREE.Mesh(geo, ctx.materialAgua({ colorHondo: '#' + hondo.getHexString(), colorSomero: '#4f8a80', hondura: 1.6, clave: 'lago' + hondo.getHexString() }));
  m.position.y = (p.nivel || 0) + 0.05; m.receiveShadow = true; m.renderOrder = 2;
  const g = new THREE.Group(); g.add(m); g.userData.sinEscala = true; return g;
});

// Marcas de juego con texturas reales PBR (Poly Haven: piedra, madera y tela)
registrarDibujo('inicio', (el) => {
  const g = new THREE.Group();
  const c = el.props.color || '#22c55e';
  const matPiedra = matPolyHaven('piedra', '#e7e5e4');
  const matPiedraOsc = matPolyHaven('piedra', '#94a3b8');
  const matMadera = matPolyHaven('madera', '#8b5e3c');
  const matMaderaClara = matPolyHaven('madera', '#d99b52');
  const matTela = matPolyHaven('ropa_algodon', c, { side: THREE.DoubleSide, roughness: 0.78 });
  const matTelaClaro = matPolyHaven('ropa_algodon', '#f8fafc', { side: THREE.DoubleSide, roughness: 0.78 });
  const matLuz = mat(c, { emissive: c, emissiveIntensity: 0.45, roughness: 0.25 });

  // Pedestal empedrado octogonal en el suelo de salida
  const losa = malla(uvEnMetros(new THREE.CylinderGeometry(2.35, 2.55, 0.14, 12), 1.6), matPiedra);
  losa.position.y = 0.06;
  const aroSuelo = new THREE.Mesh(new THREE.RingGeometry(2.05, 2.32, 24).rotateX(-Math.PI / 2), matLuz);
  aroSuelo.position.y = 0.135;
  g.add(losa, aroSuelo);

  // Flecha direccional de madera tallada con ribete luminoso
  const flechaBase = malla(uvEnMetros(new THREE.ConeGeometry(0.92, 2.1, 3).rotateX(Math.PI / 2), 1.4), matMaderaClara);
  flechaBase.position.set(0, 0.18, 2.35);
  flechaBase.scale.y = 0.22;
  const flechaCentro = new THREE.Mesh(new THREE.ConeGeometry(0.54, 1.4, 3).rotateX(Math.PI / 2), matLuz);
  flechaCentro.position.set(0, 0.26, 2.42);
  flechaCentro.scale.y = 0.12;
  g.add(flechaBase, flechaCentro);

  // Pórtico de salida de piedra y madera con estandarte y banderines de tela real
  const vano = 6.2;
  for (const sx of [-1, 1]) {
    const px = sx * (vano * 0.5);
    const basa = malla(uvEnMetros(new THREE.BoxGeometry(1.05, 0.72, 1.05), 1.4), matPiedraOsc);
    basa.position.set(px, 0.36, 0);
    const poste = malla(uvEnMetros(new THREE.CylinderGeometry(0.18, 0.23, 4.35, 10), 1.6), matMadera);
    poste.position.set(px, 2.45, 0);
    const farol = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mat('#fde047', { emissive: '#f59e0b', emissiveIntensity: 1.25 }));
    farol.position.set(px, 4.78, 0);
    g.add(basa, poste, farol);
  }
  const dintel = malla(uvEnMetros(new THREE.BoxGeometry(vano + 1.1, 0.34, 0.42), 1.8), matMadera);
  dintel.position.set(0, 4.42, 0);
  const estandarte = malla(uvEnMetros(new THREE.BoxGeometry(vano * 0.74, 0.72, 0.12), 1.4), matTela);
  estandarte.position.set(0, 3.88, 0);
  g.add(dintel, estandarte);

  // Banderines de tela PBR + bandera lateral ondeando en dirección de salida
  const colsSal = [c, '#f8fafc', '#facc15', c, '#f8fafc'];
  const geoB = uvEnMetros(new THREE.ConeGeometry(0.18, 0.36, 4).rotateX(Math.PI), 1.0);
  for (let k = 0; k < 7; k++) {
    const matB = k % 2 ? matTelaClaro : matPolyHaven('ropa_algodon', colsSal[k % colsSal.length], { side: THREE.DoubleSide });
    const b = malla(geoB, matB);
    b.scale.set(1, 1, 0.3);
    b.position.set(-vano * 0.38 + (k + 0.5) * ((vano * 0.76) / 7), 3.36, 0);
    g.add(b);
  }
  const geoBandera = new THREE.PlaneGeometry(1.65, 0.95, 6, 2).rotateY(Math.PI * 0.5);
  const posB = geoBandera.attributes.position;
  for (let i = 0; i < posB.count; i++) {
    const zB = posB.getZ(i);
    posB.setX(i, posB.getX(i) + Math.sin((zB + 0.82) * 3.2) * 0.1);
  }
  geoBandera.computeVertexNormals();
  const bandera = malla(geoBandera, matTela);
  bandera.position.set(-vano * 0.5, 4.0, 0.85);
  g.add(bandera);
  return g;
});

function arco(ancho, alto, materialBanda, colorPoste, matPiedra) {
  const g = new THREE.Group();
  const mBase = matPiedra || matPolyHaven('piedra', '#94a3b8');
  const mPoste = matPolyHaven('piedra', colorPoste || '#e7e5e4');
  const mViga = matPolyHaven('madera', '#7c5333');
  const mOro = mat('#fbbf24', { emissive: '#d97706', emissiveIntensity: 0.45, roughness: 0.25, metalness: 0.7 });
  for (const s of [-1, 1]) {
    const base = malla(uvEnMetros(new THREE.BoxGeometry(1.25, 0.82, 1.25), 1.4), mBase);
    base.position.set(s * ancho / 2, 0.41, 0);
    const p = malla(uvEnMetros(new THREE.BoxGeometry(0.64, alto, 0.64), 1.8), mPoste);
    p.position.set(s * ancho / 2, alto / 2, 0);
    const capitel = malla(uvEnMetros(new THREE.BoxGeometry(0.92, 0.34, 0.92), 1.4), mBase);
    capitel.position.set(s * ancho / 2, alto + 0.17, 0);
    const remate = malla(new THREE.SphereGeometry(0.38, 12, 10), mOro);
    remate.position.set(s * ancho / 2, alto + 0.72, 0);
    g.add(base, p, capitel, remate);
  }
  const dintelMadera = malla(uvEnMetros(new THREE.BoxGeometry(ancho + 0.95, 0.26, 0.56), 1.8), mViga);
  dintelMadera.position.y = alto + 0.66;
  const banda = malla(uvEnMetros(new THREE.BoxGeometry(ancho + 0.55, 1.12, 0.28), 1.6), materialBanda);
  banda.position.y = alto;
  g.add(dintelMadera, banda);

  // Banderines triangulares de tela real PBR bajo el dintel
  const colsBand = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#f97316'];
  const nBand = Math.max(6, Math.floor(ancho / 1.35));
  const geoTri = uvEnMetros(new THREE.ConeGeometry(0.18, 0.36, 4).rotateX(Math.PI), 1.0);
  for (let k = 0; k < nBand; k++) {
    const xb = -ancho * 0.44 + ((k + 0.5) / nBand) * (ancho * 0.88);
    const tri = malla(geoTri, matPolyHaven('ropa_algodon', colsBand[k % colsBand.length], { roughness: 0.72 }));
    tri.scale.set(1, 1, 0.28);
    tri.position.set(xb, alto - 0.68, 0);
    g.add(tri);
  }
  return g;
}
let TEX_AJEDREZ = null;
registrarDibujo('meta', (el, ctx) => {
  if (!TEX_AJEDREZ) TEX_AJEDREZ = texturaAjedrez();
  const t = TEX_AJEDREZ.clone(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(Math.max(1, el.props.ancho / 8), 1); t.needsUpdate = true;
  const matMeta = new THREE.MeshStandardMaterial({
    map: t,
    normalMap: cargarTexPH('ropa_algodon', 'nor', false),
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: cargarTexPH('ropa_algodon', 'rough', false),
    roughness: 0.75
  });
  const g = arco(el.props.ancho, el.props.alto, matMeta, '#f5f5f4', matPolyHaven('piedra', '#a8a29e'));
  const tSuelo = t.clone(); tSuelo.needsUpdate = true;
  const matLinea = new THREE.MeshStandardMaterial({
    map: tSuelo,
    normalMap: cargarTexPH('piedra', 'nor', false),
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.75,
    polygonOffset: true,
    polygonOffsetFactor: -4
  });
  const linea = new THREE.Mesh(new THREE.PlaneGeometry(el.props.ancho, 1.45).rotateX(-Math.PI / 2), matLinea);
  linea.position.y = 0.14;
  const bordillo = malla(uvEnMetros(new THREE.BoxGeometry(el.props.ancho + 0.4, 0.12, 1.75), 1.8), matPolyHaven('piedra', '#e7e5e4'));
  bordillo.position.y = 0.06;
  g.add(bordillo, linea);
  if ((ctx?.esc?.elementos || []).some(e => e.tipo === 'jefe_bioma')) {
    const barrera = new THREE.Mesh(
      new THREE.PlaneGeometry(el.props.ancho - 0.6, el.props.alto - 0.4),
      new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })
    );
    barrera.position.y = (el.props.alto - 0.4) * 0.5 + 0.15;
    g.add(barrera);
    g.userData.barreraJefe = barrera;
  }
  return g;
});
registrarDibujo('checkpoint', (el) => {
  const colC = el.props.color || '#f59e0b';
  const matBanda = new THREE.MeshStandardMaterial({
    map: cargarTexPH('ropa_algodon', 'diff', true),
    normalMap: cargarTexPH('ropa_algodon', 'nor', false),
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: cargarTexPH('ropa_algodon', 'rough', false),
    color: colC,
    emissive: colC,
    emissiveIntensity: 0.35,
    roughness: 0.72
  });
  const g = arco(el.props.ancho, el.props.alto, matBanda, '#e7e5e4', matPolyHaven('piedra', '#94a3b8'));
  const losaSuelo = malla(uvEnMetros(new THREE.BoxGeometry(el.props.ancho * 0.78, 0.12, 2.0), 1.6), matPolyHaven('piedra', '#d6d3d1'));
  losaSuelo.position.y = 0.06;
  const tiraLuz = new THREE.Mesh(new THREE.BoxGeometry(el.props.ancho * 0.74, 0.04, 0.34), matBanda);
  tiraLuz.position.y = 0.13;
  g.add(losaSuelo, tiraLuz);
  const et = crearEtiqueta(String(el.props.orden), { alto: 1.6, fondo: 'rgba(0,0,0,0)' }); et.position.y = el.props.alto + 1.45; g.add(et);
  g.userData.matCheckpoint = matBanda;
  return g;
});
let TEX_MONEDA_ORO = null;
function texturaMonedaOro() {
  if (TEX_MONEDA_ORO) return TEX_MONEDA_ORO;
  const crearEstrella = (ctx, rExt, rInt, pts) => {
    ctx.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const r = i % 2 === 0 ? rExt : rInt;
      const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
      if (i === 0) ctx.moveTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      else ctx.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    }
    ctx.closePath();
  };
  const cD = document.createElement('canvas'); cD.width = cD.height = 256;
  const gD = cD.getContext('2d');
  const gradD = gD.createRadialGradient(104, 100, 12, 128, 128, 124);
  gradD.addColorStop(0, '#fff7b8');
  gradD.addColorStop(0.55, '#fbbf24');
  gradD.addColorStop(1, '#b45309');
  gD.fillStyle = gradD; gD.fillRect(0, 0, 256, 256);
  gD.strokeStyle = '#92400e'; gD.lineWidth = 10;
  gD.beginPath(); gD.arc(128, 128, 106, 0, Math.PI * 2); gD.stroke();
  gD.fillStyle = '#fef3c7';
  crearEstrella(gD, 58, 26, 5); gD.fill();
  gD.strokeStyle = '#d97706'; gD.lineWidth = 5; gD.stroke();

  const cB = document.createElement('canvas'); cB.width = cB.height = 256;
  const gB = cB.getContext('2d');
  gB.fillStyle = '#707070'; gB.fillRect(0, 0, 256, 256);
  gB.strokeStyle = '#e5e5e5'; gB.lineWidth = 14;
  gB.beginPath(); gB.arc(128, 128, 106, 0, Math.PI * 2); gB.stroke();
  gB.fillStyle = '#ffffff';
  crearEstrella(gB, 58, 26, 5); gB.fill();

  const map = new THREE.CanvasTexture(cD); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const bump = new THREE.CanvasTexture(cB); bump.colorSpace = THREE.NoColorSpace; bump.anisotropy = 4;
  return (TEX_MONEDA_ORO = { map, bump });
}

registrarDibujo('moneda', (el) => {
  const g = new THREE.Group();
  const c = el.props.color || '#ffd538';
  const { map, bump } = texturaMonedaOro();
  const matBisel = new THREE.MeshStandardMaterial({
    color: c, metalness: 0.92, roughness: 0.16, emissive: '#92400e', emissiveIntensity: 0.22
  });
  const matCara = new THREE.MeshStandardMaterial({
    map, bumpMap: bump, bumpScale: 0.08,
    color: '#ffffff', metalness: 0.88, roughness: 0.18,
    emissive: '#a16207', emissiveIntensity: 0.25
  });
  const bisel = malla(new THREE.TorusGeometry(0.55, 0.085, 10, 24), matBisel);
  const disco = malla(new THREE.CylinderGeometry(0.54, 0.54, 0.12, 24).rotateX(Math.PI / 2), matCara);
  const pivote = new THREE.Group();
  pivote.add(bisel, disco);
  pivote.position.y = 1;
  pivote.scale.setScalar(el.props.tam || 1);
  pivote.userData.girar = true;
  pivote.userData.flotar = true;
  pivote.userData.baseY = 1;
  g.add(pivote);
  return g;
});

function iconoPotenciador3D(poder, col) {
  const grp = new THREE.Group();
  const matIcono = new THREE.MeshStandardMaterial({
    color: col, emissive: col, emissiveIntensity: 0.65, roughness: 0.2, metalness: 0.5
  });
  if (poder === 'turbo') {
    const sh = new THREE.Shape();
    sh.moveTo(0.12, 0.72);
    sh.lineTo(-0.34, 0.04);
    sh.lineTo(0.02, 0.04);
    sh.lineTo(-0.18, -0.72);
    sh.lineTo(0.36, -0.02);
    sh.lineTo(0.0, -0.02);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
    geo.center();
    grp.add(malla(geo, new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#06b6d4', emissiveIntensity: 0.65, roughness: 0.2, metalness: 0.4 })));
  } else if (poder === 'supersalto') {
    for (const dy of [-0.24, 0.22]) {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0.34);
      sh.lineTo(0.42, -0.1);
      sh.lineTo(0.22, -0.22);
      sh.lineTo(0, 0.04);
      sh.lineTo(-0.22, -0.22);
      sh.lineTo(-0.42, -0.1);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
      geo.center();
      const m = malla(geo, matIcono);
      m.position.y = dy;
      grp.add(m);
    }
  } else if (poder === 'iman') {
    const torus = malla(
      new THREE.TorusGeometry(0.36, 0.13, 10, 22, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#b91c1c', emissiveIntensity: 0.4, roughness: 0.25, metalness: 0.35 })
    );
    torus.rotation.z = Math.PI;
    torus.position.y = 0.05;
    grp.add(torus);
    const matPolo = mat('#e2e8f0', { roughness: 0.2, metalness: 0.8 });
    for (const sx of [-1, 1]) {
      const polo = malla(new THREE.BoxGeometry(0.24, 0.28, 0.24), matPolo);
      polo.position.set(sx * 0.36, 0.2, 0);
      grp.add(polo);
    }
  } else {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.62);
    sh.lineTo(0.44, 0.38);
    sh.lineTo(0.36, -0.22);
    sh.lineTo(0, -0.64);
    sh.lineTo(-0.36, -0.22);
    sh.lineTo(-0.44, 0.38);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
    geo.center();
    grp.add(malla(geo, matIcono));
  }
  return grp;
}

registrarDibujo('potenciador', (el) => {
  const g = new THREE.Group();
  const colores = {
    turbo: '#06b6d4',
    supersalto: '#22c55e',
    iman: '#c084fc',
    escudo: '#3b82f6'
  };
  const col = colores[el.props.poder] || '#06b6d4';
  const pivote = new THREE.Group();
  const icono = iconoPotenciador3D(el.props.poder, col);
  const aroOrb = new THREE.Mesh(
    new THREE.TorusGeometry(0.86, 0.06, 10, 28),
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: col,
      emissiveIntensity: 0.85,
      roughness: 0.2
    })
  );
  aroOrb.rotation.x = Math.PI * 0.36;
  pivote.add(icono, aroOrb);
  pivote.position.y = 1.15;
  pivote.userData.girar = true;
  pivote.userData.flotar = true;
  pivote.userData.baseY = 1.15;
  g.add(pivote);
  return g;
});

registrarDibujo('obstaculo', (el) => {
  const g = new THREE.Group();
  const p = el.props;
  const r = p.radio || 4.1;
  const alto = p.alto || 0.72;
  const matPiedra = matPolyHaven('piedra', '#94a3b8');
  const matHierro = mat('#334155', { roughness: 0.38, metalness: 0.82 });
  const base = malla(uvEnMetros(new THREE.CylinderGeometry(0.68, 0.86, 0.34, 12), 1.4), matPiedra);
  base.position.y = 0.17;
  const poste = malla(uvEnMetros(new THREE.CylinderGeometry(0.42, 0.56, alto + 0.58, 12), 1.4), matPiedra);
  poste.position.y = (alto + 0.58) * 0.5;
  const cuello = malla(new THREE.TorusGeometry(0.46, 0.07, 8, 18).rotateX(Math.PI / 2), matHierro);
  cuello.position.y = alto;
  const capitel = malla(
    new THREE.SphereGeometry(0.48, 12, 10),
    mat('#facc15', { emissive: '#a16207', emissiveIntensity: 0.25, roughness: 0.28, metalness: 0.75 })
  );
  capitel.position.y = alto + 0.68;
  g.add(base, poste, cuello, capitel);

  const pivote = new THREE.Group();
  pivote.position.y = alto;
  const matMadera = matPolyHaven('madera', '#c28f5e');
  const barra = malla(uvEnMetros(new THREE.CylinderGeometry(0.22, 0.22, r * 2, 12).rotateZ(Math.PI / 2), 1.6), matMadera);
  pivote.add(barra);
  for (const sx of [-1, 1]) {
    const tope = malla(
      new THREE.SphereGeometry(0.36, 10, 8),
      mat('#facc15', { emissive: '#ca8a04', emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.7 })
    );
    tope.position.x = sx * r;
    pivote.add(tope);
    for (const frac of [0.32, 0.78]) {
      const bandaRoja = malla(
        new THREE.CylinderGeometry(0.245, 0.245, 0.62, 10).rotateZ(Math.PI / 2),
        mat('#ef4444', { emissive: '#991b1b', emissiveIntensity: 0.22, roughness: 0.35 })
      );
      bandaRoja.position.x = sx * (r * frac);
      pivote.add(bandaRoja);
    }
    const bandaBlanca = malla(
      new THREE.CylinderGeometry(0.245, 0.245, 0.58, 10).rotateZ(Math.PI / 2),
      mat('#f8fafc', { roughness: 0.3 })
    );
    bandaBlanca.position.x = sx * (r * 0.55);
    pivote.add(bandaBlanca);
  }
  g.add(pivote);
  g.userData.pivoteBarra = pivote;
  return g;
});

function construirCasaMaderaMundos(p, bioma) {
  const C = window.CasaMaderaLib;
  if (!C) {
    const m = malla(new THREE.BoxGeometry(p.ancho || 7.4, p.alto || 4.8, p.fondo || 6.0), mat('#d6c7b2', { roughness: 0.85 }));
    m.position.y = (p.alto || 4.8) * 0.5;
    return m;
  }
  const grp = new THREE.Group();
  const ancho = p.ancho || 7.4;
  const fondo = p.fondo || 6.0;
  const sem = p.semilla || 1;
  let tv = C.varianteTextura ? C.varianteTextura((sem * 0.618) % 1, (sem * 0.381) % 1) : null;
  if (p.modoCasa === 'madera_nieve' || bioma === 'nevado') {
    tv = Object.assign({}, tv || {}, { madera: 't06', teja: 't02', oscura: 't05', troncos: 't02' });
  } else if (p.modoCasa === 'madera_oscura' || bioma === 'volcanico') {
    tv = Object.assign({}, tv || {}, { madera: 't06', teja: 't02', oscura: 't05', puerta: 't04', troncos: 't05' });
  }
  const parts = p.variante === 'ruina_muros'
    ? C.partesRuina(THREE, { tipo: 'muros', ancho, fondo, semilla: sem })
    : C.partes(THREE, { variante: p.variante || 'cabana', ancho, fondo, hundir: 0.25, semilla: sem });
  const mats = C.materiales(THREE, tv || undefined);
  for (const [clave, geo] of Object.entries(parts)) {
    if (!geo || !mats[clave]) continue;
    const mesh = new THREE.Mesh(geo, mats[clave]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);
  }
  return grp;
}

registrarDibujo('casita', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';

  if ((p.modoCasa === 'glb' || p.modoCasa === 'glb_desierto') && window.CasasGLBLib && p.modeloGlb) {
    const L = window.CasasGLBLib;
    const respaldo = construirCasaMaderaMundos(p, bioma);
    g.add(respaldo);
    L.cargar(THREE, undefined, [p.modeloGlb]).then(() => {
      const r = L.construir(THREE, [{ x: 0, y: -0.05, z: 0, rot: 0, modelo: p.modeloGlb }], {
        ancho: p.ancho || 7.6,
        fondo: p.fondo || 6.6,
        casaVar: 'alineada',
        adosadas: true,
        modelos: [p.modeloGlb],
        semilla: p.semilla || 1
      });
      if (p.modoCasa === 'glb_desierto') {
        r.grupo.traverse(o => {
          if (!o.isMesh || !o.material) return;
          const m = o.material.clone();
          if (m.color) m.color.multiply(new THREE.Color(1.0, 0.87, 0.62));
          o.material = m;
        });
      }
      if (respaldo.parent) g.remove(respaldo);
      g.add(r.grupo);
      ctx.alCambiar && ctx.alCambiar();
    }).catch(() => {});
    return g;
  }

  g.add(construirCasaMaderaMundos(p, bioma));
  return g;
});

registrarDibujo('pieza_pueblo', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const esc = p.escala || 1;
  if (window.CasasGLBLib && p.pieza) {
    window.CasasGLBLib.cargarPieza(THREE, p.pieza).then(proto => {
      const sub = new THREE.Group();
      for (const pr of proto) {
        const mesh = new THREE.Mesh(pr.geometria, pr.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        sub.add(mesh);
      }
      if (p.alinearRuta) {
        const caja = new THREE.Box3().setFromObject(sub);
        const tam = caja.getSize(new THREE.Vector3());
        if (tam.x > tam.z * 1.15) sub.rotation.y = Math.PI / 2;
      }
      g.add(sub);
      if (p.pieza === 'farol') {
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 10, 8),
          mat('#fef08a', { emissive: '#f59e0b', emissiveIntensity: 1.5, roughness: 0.2 })
        );
        halo.position.set(0, 1.82, 0);
        g.add(halo);
      }
      g.scale.setScalar(esc);
      ctx.alCambiar && ctx.alCambiar();
    }).catch(() => {});
  }
  return g;
});

const CACHE_PUESTOS = new Map();
let loaderPuesto = null;
function cargarPuestoBase64(clave) {
  if (CACHE_PUESTOS.has(clave)) return CACHE_PUESTOS.get(clave);
  const b64 = typeof window !== 'undefined' && window.PuestosDatos && window.PuestosDatos[clave];
  if (!b64) return Promise.resolve(null);
  if (!loaderPuesto) {
    loaderPuesto = new GLTFLoader();
    loaderPuesto.setMeshoptDecoder(MeshoptDecoder);
  }
  const pr = (async () => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const gltf = await loaderPuesto.parseAsync(bytes.buffer, '');
    gltf.scene.traverse(o => {
      if (o.isMesh && o.geometry) o.geometry.userData.compartida = true;
    });
    return gltf.scene;
  })();
  CACHE_PUESTOS.set(clave, pr);
  return pr;
}

registrarDibujo('puesto_mercado', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const esc = p.escala || 1;
  cargarPuestoBase64(p.puesto || 'puesto_frutas').then(modelo => {
    if (!modelo) return;
    const clon = SkeletonUtils.clone(modelo);
    const box = new THREE.Box3().setFromObject(clon);
    const c = box.getCenter(new THREE.Vector3());
    clon.position.set(-c.x * esc, -box.min.y * esc, -c.z * esc);
    clon.scale.setScalar(esc);
    clon.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(clon);
    ctx.alCambiar && ctx.alCambiar();
  }).catch(() => {});
  return g;
});

registrarDibujo('estrella_aldea', () => {
  const g = new THREE.Group();
  const sh = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const ang = (k / 10) * Math.PI * 2 - Math.PI / 2;
    const r = k % 2 === 0 ? 0.62 : 0.27;
    const px = Math.cos(ang) * r;
    const py = Math.sin(ang) * r;
    if (k === 0) sh.moveTo(px, py); else sh.lineTo(px, py);
  }
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
  geo.center();
  const piv = new THREE.Group();
  const estrella = malla(geo, mat('#fde047', { emissive: '#f59e0b', emissiveIntensity: 0.72, roughness: 0.18, metalness: 0.55 }));
  const aro = new THREE.Mesh(
    new THREE.TorusGeometry(0.84, 0.05, 8, 28),
    mat('#fef08a', { emissive: '#eab308', emissiveIntensity: 0.7, roughness: 0.25 })
  );
  aro.rotation.x = Math.PI * 0.42;
  piv.add(estrella, aro);
  piv.position.y = 0.95;
  piv.userData.girar = true;
  piv.userData.flotar = true;
  piv.userData.baseY = 0.95;
  g.add(piv);
  return g;
});

registrarDibujo('gema_secreta', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const tam = p.tam || 1.0;
  const col = p.color || '#10b981';
  const piv = new THREE.Group();

  const cristal = malla(
    new THREE.OctahedronGeometry(0.54 * tam, 0),
    mat(col, { emissive: '#059669', emissiveIntensity: 0.62, roughness: 0.16, metalness: 0.35 })
  );
  cristal.scale.set(0.76, 1.38, 0.76);

  const nucleo = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26 * tam, 0),
    mat('#d1fae5', { emissive: '#6ee7b7', emissiveIntensity: 0.95, roughness: 0.12 })
  );
  nucleo.scale.set(0.74, 1.28, 0.74);

  const aro = new THREE.Mesh(
    new THREE.TorusGeometry(0.72 * tam, 0.045 * tam, 8, 24),
    mat('#fde047', { emissive: '#eab308', emissiveIntensity: 0.72, roughness: 0.22, metalness: 0.68 })
  );
  aro.rotation.x = Math.PI * 0.38;
  aro.rotation.y = Math.PI * 0.18;

  piv.add(cristal, nucleo, aro);
  piv.position.y = 1.05;
  piv.userData.girar = true;
  piv.userData.flotar = true;
  piv.userData.baseY = 1.05;
  g.add(piv);
  return g;
});

registrarDibujo('medallon_estrella', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const tam = p.tam || 1.15;
  const col = p.color || '#facc15';
  const piv = new THREE.Group();

  const matOroEst = mat(col, {
    emissive: '#d97706',
    emissiveIntensity: 0.45,
    metalness: 0.88,
    roughness: 0.16
  });
  const matAura = new THREE.MeshBasicMaterial({
    color: '#34d399',
    transparent: true,
    opacity: 0.72
  });

  const disco = malla(new THREE.CylinderGeometry(0.68 * tam, 0.68 * tam, 0.16 * tam, 24).rotateX(Math.PI / 2), matOroEst);
  const bisel = malla(new THREE.TorusGeometry(0.68 * tam, 0.08 * tam, 10, 24), matOroEst);

  // Estrella central en relieve por ambas caras
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.44 * tam : 0.19 * tam;
    const ang = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(ang) * r;
    const y = Math.sin(ang) * r;
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  sh.closePath();
  const geoEstrella = new THREE.ExtrudeGeometry(sh, { depth: 0.24 * tam, bevelEnabled: false });
  geoEstrella.translate(0, 0, -0.12 * tam);
  const estrella = malla(geoEstrella, mat('#fef08a', { emissive: '#f59e0b', emissiveIntensity: 0.65, metalness: 0.72, roughness: 0.2 }));

  const aroOrbita = new THREE.Mesh(new THREE.TorusGeometry(0.92 * tam, 0.045 * tam, 8, 28), matAura);
  aroOrbita.rotation.x = Math.PI * 0.34;
  aroOrbita.rotation.y = Math.PI * 0.22;

  piv.add(disco, bisel, estrella, aroOrbita);
  piv.position.y = 1.18;
  piv.userData.girar = true;
  piv.userData.flotar = true;
  piv.userData.baseY = 1.18;
  g.userData.animar = (t) => {
    aroOrbita.rotation.z = t * 1.8;
  };
  g.add(piv);
  return g;
});

registrarDibujo('aro_tiempo', (el) => {
  const g = new THREE.Group();
  const r = el.props.radio || 2.3;
  const matAro = mat('#22d3ee', { emissive: '#06b6d4', emissiveIntensity: 0.85, roughness: 0.2, metalness: 0.4 });
  const aro = malla(new THREE.TorusGeometry(r, 0.14, 10, 32), matAro);
  const centro = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    mat('#facc15', { emissive: '#eab308', emissiveIntensity: 0.9, roughness: 0.2 })
  );
  centro.userData.girar = true;
  g.add(aro, centro);
  g.userData.esAroTiempo = true;
  return g;
});

registrarDibujo('carril_movil', (el) => {
  const g = new THREE.Group();
  const p = el.props;
  const amp = p.amp || 2.2;
  const eje = p.ejeLocal || 'x';
  const matBarra = mat('#475569', { roughness: 0.38, metalness: 0.78 });
  const matTope = mat('#38bdf8', { emissive: '#0284c7', emissiveIntensity: 0.95, roughness: 0.2 });
  if (eje === 'circular') {
    const anillo = new THREE.Mesh(new THREE.TorusGeometry(amp, 0.05, 8, 28).rotateX(Math.PI / 2), matBarra);
    g.add(anillo);
    for (const sg of [-1, 1]) {
      const tope = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), matTope);
      tope.position.set(sg * amp, 0, 0);
      g.add(tope);
    }
    return g;
  }
  const largo = amp * 2 + 0.3;
  let barra;
  if (eje === 'y') {
    barra = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, largo, 8), matBarra);
  } else if (eje === 'z') {
    barra = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, largo, 8).rotateX(Math.PI / 2), matBarra);
  } else {
    barra = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, largo, 8).rotateZ(Math.PI / 2), matBarra);
  }
  g.add(barra);
  for (const sg of [-1, 1]) {
    const tope = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), matTope);
    if (eje === 'y') tope.position.set(0, sg * amp, 0);
    else if (eje === 'z') tope.position.set(0, 0, sg * amp);
    else tope.position.set(sg * amp, 0, 0);
    g.add(tope);
  }
  return g;
});

const MODELOS_ALDEANOS_NPC = [
  'assets/personajes/aldeano_sport.glb',
  'assets/personajes/aldeano_streetwear.glb',
  'assets/personajes/aldeano_winter.glb',
  'assets/personajes/aldeano_summer.glb'
];
registrarDibujo('aldeano_npc', (el, ctx) => {
  const g = new THREE.Group();
  const idx = Math.abs(el.props.variante || 0) % MODELOS_ALDEANOS_NPC.length;
  const ruta = el.props.archivo || MODELOS_ALDEANOS_NPC[idx];
  const clipPref = el.props.gesto === 'victoria' ? /victory|victoria|cheer/i : /idle|reposo|stand/i;
  ctx.cargarModelo(ruta).then(res => {
    if (!res) return;
    const obj = SkeletonUtils.clone(res.escena);
    const caja = new THREE.Box3().setFromObject(obj);
    const tam = caja.getSize(new THREE.Vector3());
    const hObj = el.props.alto || 1.72;
    const s = tam.y > 0 ? hObj / tam.y : 1;
    obj.scale.multiplyScalar(s);
    const c = caja.getCenter(new THREE.Vector3());
    obj.position.set(-c.x * s, -caja.min.y * s, -c.z * s);
    obj.traverse(o => { if (o.isMesh) { o.castShadow = !!(ctx && ctx.escena && ctx.escena.o && ctx.escena.o.calidad === 'alta'); o.receiveShadow = true; } });
    g.add(obj);
    if (res.animaciones && res.animaciones.length) ctx.animar(obj, res.animaciones, clipPref);
    ctx.alCambiar && ctx.alCambiar();
  }).catch(() => {});
  return g;
});

registrarDibujo('puerta_ciudad', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const vano = p.vano || 13.6;
  const altoArco = p.alto || 5.6;
  const matPiedra = matPolyHaven('piedra', bioma === 'templado' ? '#efeae1' : bioma === 'desierto' ? '#dfc198' : bioma === 'volcanico' ? '#57534e' : '#cbd5e1');
  const matTeja = mat(bioma === 'nevado' ? '#475569' : bioma === 'volcanico' ? '#9a3412' : '#b4532a', { roughness: 0.65 });
  const matMadera = matPolyHaven('madera', '#78502b');
  const matLuz = mat('#fef08a', { emissive: '#f59e0b', emissiveIntensity: 1.5, roughness: 0.2 });

  // Dos torreones laterales con almenas + lienzos cortos de muralla exterior
  for (const sx of [-1, 1]) {
    const xT = sx * (vano * 0.5 + 1.85);
    const torre = malla(uvEnMetros(new THREE.CylinderGeometry(1.95, 2.2, 7.6, 12), 2.2), matPiedra);
    torre.position.set(xT, 3.8, 0);
    const chapitel = malla(new THREE.ConeGeometry(2.35, 2.4, 12), matTeja);
    chapitel.position.set(xT, 8.75, 0);
    g.add(torre, chapitel);

    // Lienzo de muralla hacia los solares exteriores
    const lienzo = malla(uvEnMetros(new THREE.BoxGeometry(7.2, 4.5, 1.35), 2.2), matPiedra);
    lienzo.position.set(sx * (vano * 0.5 + 6.8), 2.25, 0);
    g.add(lienzo);
    for (let a = 0; a < 4; a++) {
      const almena = malla(new THREE.BoxGeometry(0.95, 0.65, 1.42), matPiedra);
      almena.position.set(sx * (vano * 0.5 + 4.1 + a * 1.8), 4.82, 0);
      g.add(almena);
    }
    // Faroles cálidos en la cara interior del arco
    for (const sz of [-1, 1]) {
      const farol = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), matLuz);
      farol.position.set(sx * (vano * 0.5 - 0.15), 3.7, sz * 1.05);
      g.add(farol);
    }
  }

  // Adarve transitable sobre el dintel de la puerta
  const dintel = malla(uvEnMetros(new THREE.BoxGeometry(vano + 3.6, 0.9, 2.4), 2.2), matPiedra);
  dintel.position.set(0, altoArco - 0.45, 0);
  const vigaBajo = malla(new THREE.BoxGeometry(vano + 0.4, 0.26, 2.52), matMadera);
  vigaBajo.position.set(0, altoArco - 0.96, 0);
  g.add(dintel, vigaBajo);
  for (const sz of [-1, 1]) {
    for (let k = -3; k <= 3; k++) {
      const almenaD = malla(new THREE.BoxGeometry(1.05, 0.52, 0.28), matPiedra);
      almenaD.position.set(k * 1.85, altoArco + 0.26, sz * 1.06);
      g.add(almenaD);
    }
  }
  return g;
});

registrarDibujo('torre_campanario', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const ancho = p.ancho || 3.8;
  const alto = p.alto || 6.4;
  const matPiedra = matPolyHaven('piedra', bioma === 'templado' ? '#f5f1e8' : bioma === 'desierto' ? '#e2c499' : bioma === 'volcanico' ? '#57534e' : '#d6d3d1');
  const matEsquina = matPolyHaven('piedra', '#94a3b8');
  const matTeja = mat(bioma === 'nevado' ? '#334155' : bioma === 'volcanico' ? '#ea580c' : '#b4532a', { roughness: 0.55 });
  const matOro = mat('#fbbf24', { emissive: '#d97706', emissiveIntensity: 0.48, roughness: 0.22, metalness: 0.85 });

  // Cuerpo macizo hasta la terraza del campanario (y = alto)
  const fuste = malla(uvEnMetros(new THREE.BoxGeometry(ancho, alto, ancho), 2.0), matPiedra);
  fuste.position.y = alto * 0.5;
  const cornisa = malla(new THREE.BoxGeometry(ancho + 0.44, 0.28, ancho + 0.44), matEsquina);
  cornisa.position.y = alto - 0.14;
  g.add(fuste, cornisa);

  // Esfera de reloj iluminada en las 4 caras
  const matEsfera = mat('#fefce8', { emissive: '#fde68a', emissiveIntensity: 0.35, roughness: 0.3 });
  for (let c = 0; c < 4; c++) {
    const esfera = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 18).rotateX(Math.PI / 2), matEsfera);
    const ang = c * Math.PI * 0.5;
    esfera.rotation.y = ang;
    esfera.position.set(Math.sin(ang) * (ancho * 0.5 + 0.03), alto * 0.72, Math.cos(ang) * (ancho * 0.5 + 0.03));
    g.add(esfera);
  }

  // Cuerpo abierto de campanas arriba (deja 2,6 m libres para estar de pie en y = alto)
  const altoCamp = 2.85;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pilar = malla(new THREE.BoxGeometry(0.42, altoCamp, 0.42), matEsquina);
      pilar.position.set(sx * (ancho * 0.42), alto + altoCamp * 0.5, sz * (ancho * 0.42));
      g.add(pilar);
    }
  }
  const tejado = malla(new THREE.ConeGeometry(ancho * 0.78, 2.2, 4).rotateY(Math.PI * 0.25), matTeja);
  tejado.position.y = alto + altoCamp + 1.1;
  const campana = malla(new THREE.CylinderGeometry(0.24, 0.54, 0.68, 14), matOro);
  campana.position.y = alto + altoCamp - 0.52;
  g.add(tejado, campana);
  return g;
});

registrarDibujo('guirnalda_calle', (el) => {
  const g = new THREE.Group();
  const largo = el.props.ancho || 15;
  const alto = el.props.alto || 5.4;
  const cols = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#f97316', '#ec4899'];
  const geoTri = new THREE.ConeGeometry(0.2, 0.4, 3).rotateX(Math.PI);
  const matFarolillo = mat('#fef08a', { emissive: '#f59e0b', emissiveIntensity: 1.35, roughness: 0.25 });
  const n = Math.max(8, Math.floor(largo / 1.1));
  for (let k = 0; k < n; k++) {
    const f = (k + 0.5) / n;
    const x = (f - 0.5) * largo;
    const pandeo = Math.sin(f * Math.PI) * 0.75;
    const y = alto - pandeo;
    if (k % 3 === 1) {
      const farolillo = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), matFarolillo);
      farolillo.position.set(x, y - 0.08, 0);
      g.add(farolillo);
    } else {
      const band = malla(geoTri, mat(cols[k % cols.length], { roughness: 0.45 }));
      band.scale.set(1, 1, 0.25);
      band.position.set(x, y - 0.14, 0);
      g.add(band);
    }
  }
  return g;
});

registrarDibujo('criatura_patrulla', (el) => {
  const g = new THREE.Group();
  const esp = el.props.especie || 'setita';
  const hab = el.props.habilidad || 'embestidor';
  const pivote = new THREE.Group();
  const matOjoBlanco = mat('#f8fafc', { roughness: 0.2 });
  const matPupila = mat('#0f172a', { roughness: 0.15 });
  const matPie = mat(esp === 'magma' ? '#292524' : esp === 'yeti' ? '#0284c7' : '#78350f', { roughness: 0.65 });

  const pieIzq = malla(new THREE.SphereGeometry(0.18, 10, 8), matPie);
  const pieDer = malla(new THREE.SphereGeometry(0.18, 10, 8), matPie);
  pieIzq.scale.set(0.95, 0.65, 1.35);
  pieDer.scale.set(0.95, 0.65, 1.35);
  pieIzq.position.set(-0.22, 0.12, 0.04);
  pieDer.position.set(0.22, 0.12, 0.04);
  pivote.add(pieIzq, pieDer);

  let grupoPuas = null;
  if (esp === 'setita') {
    const tallo = malla(new THREE.CylinderGeometry(0.28, 0.34, 0.52, 14), mat('#fef3c7', { roughness: 0.6 }));
    tallo.position.y = 0.38;
    const colCopa = hab === 'artillero' ? '#9333ea' : '#ef4444';
    const copa = malla(new THREE.SphereGeometry(0.56, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), mat(colCopa, { roughness: 0.42 }));
    copa.position.y = 0.56;
    pivote.add(tallo, copa);
    for (const [mx, my, mz] of [[0, 1.05, 0], [-0.34, 0.86, 0.22], [0.34, 0.86, -0.2], [0.18, 0.9, 0.36], [-0.22, 0.88, -0.34]]) {
      const mota = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat('#fffbeb', { roughness: 0.5 }));
      mota.scale.set(1, 0.45, 1);
      mota.position.set(mx, my, mz);
      pivote.add(mota);
    }
  } else if (esp === 'jabali') {
    const lomo = malla(new THREE.SphereGeometry(0.50, 16, 12), mat('#7c2d12', { roughness: 0.68 }));
    lomo.scale.set(0.95, 0.84, 1.24);
    lomo.position.y = 0.48;
    const cresta = malla(new THREE.BoxGeometry(0.12, 0.22, 0.68), mat('#451a03', { roughness: 0.8 }));
    cresta.position.set(0, 0.88, -0.05);
    const hocico = malla(new THREE.CylinderGeometry(0.18, 0.21, 0.18, 12).rotateX(Math.PI * 0.5), mat('#fda4af', { roughness: 0.55 }));
    hocico.position.set(0, 0.42, 0.56);
    pivote.add(lomo, cresta, hocico);
    for (const sx of [-1, 1]) {
      const colmillo = malla(new THREE.ConeGeometry(0.055, 0.28, 8), mat('#fef9c3', { roughness: 0.28, metalness: 0.15 }));
      colmillo.position.set(sx * 0.21, 0.46, 0.54);
      colmillo.rotation.set(0.45, 0, -sx * 0.35);
      const oreja = malla(new THREE.ConeGeometry(0.09, 0.22, 6), mat('#7c2d12', { roughness: 0.7 }));
      oreja.position.set(sx * 0.28, 0.84, 0.18);
      oreja.rotation.z = -sx * 0.4;
      pivote.add(colmillo, oreja);
    }
  } else if (esp === 'erizo') {
    const cuerpo = malla(new THREE.SphereGeometry(0.48, 14, 12), mat('#b45309', { roughness: 0.65 }));
    cuerpo.scale.set(1.0, 0.86, 1.12);
    cuerpo.position.y = 0.48;
    const capucha = malla(new THREE.SphereGeometry(0.44, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mat('#78350f', { roughness: 0.72 }));
    capucha.position.set(0, 0.56, -0.06);
    pivote.add(cuerpo, capucha);
  } else if (esp === 'escarabajo') {
    const caparazon = malla(new THREE.SphereGeometry(0.52, 16, 12), mat('#d97706', { roughness: 0.25, metalness: 0.68, emissive: '#92400e', emissiveIntensity: 0.2 }));
    caparazon.scale.set(0.96, 0.78, 1.18);
    caparazon.position.y = 0.48;
    const franja = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.98), mat('#2dd4bf', { emissive: '#0d9488', emissiveIntensity: 0.45, roughness: 0.25 }));
    franja.position.set(0, 0.68, -0.02);
    const cuerno = malla(new THREE.ConeGeometry(0.11, 0.42, 8), mat('#fef08a', { metalness: 0.6, roughness: 0.3 }));
    cuerno.rotation.x = 0.68;
    cuerno.position.set(0, 0.72, 0.54);
    pivote.add(caparazon, franja, cuerno);
  } else if (esp === 'yeti') {
    const bola = malla(new THREE.SphereGeometry(0.5, 16, 12), mat('#e0f2fe', { roughness: 0.55, emissive: '#38bdf8', emissiveIntensity: 0.12 }));
    bola.position.y = 0.54;
    pivote.add(bola);
    for (const sx of [-1, 1]) {
      const cuerno = malla(new THREE.ConeGeometry(0.1, 0.34, 7), mat('#38bdf8', { emissive: '#0284c7', emissiveIntensity: 0.45, roughness: 0.2 }));
      cuerno.position.set(sx * 0.3, 1.02, 0);
      cuerno.rotation.z = -sx * 0.35;
      pivote.add(cuerno);
    }
  } else {
    const nucleo = new THREE.Mesh(new THREE.SphereGeometry(0.47, 14, 12), mat('#ff6a00', { emissive: '#ea580c', emissiveIntensity: 1.1, roughness: 0.35 }));
    nucleo.position.y = 0.50;
    const coraza = malla(new THREE.SphereGeometry(0.52, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), matPolyHaven('islote_volcanico', '#57534e'));
    coraza.position.y = 0.54;
    pivote.add(nucleo, coraza);
  }

  // Púas retráctiles superiores para enemigos pinchudos (se despliegan en aviso/activo)
  if (hab === 'pinchudo' || esp === 'erizo') {
    grupoPuas = new THREE.Group();
    grupoPuas.position.set(0, 0.56, -0.02);
    const matPua = mat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 0.55, roughness: 0.28, metalness: 0.35 });
    const dirs = [
      [0, 1, 0], [0.55, 0.82, 0], [-0.55, 0.82, 0],
      [0, 0.82, -0.55], [0.45, 0.72, -0.45], [-0.45, 0.72, -0.45],
      [0.38, 0.85, 0.32], [-0.38, 0.85, 0.32]
    ];
    for (const [dx, dy, dz] of dirs) {
      const v = new THREE.Vector3(dx, dy, dz).normalize();
      const pua = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.42, 7), matPua);
      pua.position.copy(v).multiplyScalar(0.42);
      pua.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      grupoPuas.add(pua);
    }
    grupoPuas.scale.setScalar(0.18);
    pivote.add(grupoPuas);
  }

  // Estrellas cómicas de mareo cuando un embestidor frena aturdido
  const haloMareo = new THREE.Group();
  haloMareo.position.set(0, 1.26, 0);
  haloMareo.visible = false;
  const matEstrella = new THREE.MeshBasicMaterial({ color: '#fde047' });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const est = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matEstrella);
    est.position.set(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34);
    haloMareo.add(est);
  }
  pivote.add(haloMareo);

  const yOjos = esp === 'setita' ? 0.44 : (esp === 'jabali' ? 0.58 : 0.56);
  const zOjos = esp === 'setita' ? 0.28 : (esp === 'jabali' ? 0.47 : 0.43);
  for (const sx of [-1, 1]) {
    const blanco = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), matOjoBlanco);
    blanco.position.set(sx * 0.16, yOjos, zOjos);
    const pup = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), esp === 'magma' ? mat('#fde047', { emissive: '#facc15', emissiveIntensity: 1.2 }) : matPupila);
    pup.position.set(sx * 0.16, yOjos, zOjos + 0.075);
    const ceja = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.05), matPupila);
    ceja.position.set(sx * 0.16, yOjos + 0.11, zOjos + 0.05);
    ceja.rotation.z = sx * 0.28;
    pivote.add(blanco, pup, ceja);
  }

  g.add(pivote);
  g.userData.cuerpoCriatura = pivote;
  g.userData.piesCriatura = [pieIzq, pieDer];
  g.userData.puasCriatura = grupoPuas;
  g.userData.haloMareoCriatura = haloMareo;
  return g;
});

registrarDibujo('cueva_roca', (el, ctx) => {
  const g = new THREE.Group();
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const r = el.props.radio || 1.45;
  const matRoca = bioma === 'volcanico'
    ? matPolyHaven('islote_volcanico', '#57534e')
    : bioma === 'nevado'
      ? matPolyHaven('islote_nevado', '#cbd5e1')
      : bioma === 'desierto'
        ? matPolyHaven('islote_desierto', '#c27838')
        : matPolyHaven('piedra', '#78716c');
  const matMadera = matPolyHaven('madera', '#7c5333');
  const matOscuro = new THREE.MeshBasicMaterial({ color: '#050811' });

  // Domo rocoso trasero excavado en la cuesta + arco frontal esculpido + garganta negra profunda
  const domo = malla(uvEnMetros(new THREE.SphereGeometry(r * 1.38, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), 2.0), matRoca);
  domo.scale.set(1.08, 0.96, 1.25);
  domo.position.set(0, 0, -r * 0.55);
  g.add(domo);

  const arco = malla(uvEnMetros(new THREE.TorusGeometry(r * 0.95, r * 0.36, 10, 18, Math.PI), 1.8), matRoca);
  arco.position.set(0, r * 0.2, 0.15);
  g.add(arco);

  const bocaNegra = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 18), matOscuro);
  bocaNegra.position.set(0, r * 0.42, 0.12);
  const tunelNegro = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r * 0.88, r * 1.4, 14, 1, true).rotateX(Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: '#04060d', side: THREE.BackSide }));
  tunelNegro.position.set(0, r * 0.42, -r * 0.55);
  g.add(bocaNegra, tunelNegro);

  // Entibado rústico de mina / dintel y rocas laterales
  for (const sx of [-1, 1]) {
    const poste = malla(new THREE.BoxGeometry(0.24, r * 1.05, 0.24), matMadera);
    poste.position.set(sx * r * 0.82, r * 0.52, 0.28);
    poste.rotation.z = -sx * 0.06;
    const pedrusco = malla(uvEnMetros(new THREE.DodecahedronGeometry(r * 0.42, 0), 1.4), matRoca);
    pedrusco.position.set(sx * r * 1.18, r * 0.25, 0.32);
    g.add(poste, pedrusco);
  }
  const viga = malla(new THREE.BoxGeometry(r * 1.95, 0.24, 0.28), matMadera);
  viga.position.set(0, r * 1.08, 0.28);
  g.add(viga);
  return g;
});

registrarDibujo('zanja_roca', (el, ctx) => {
  const g = new THREE.Group();
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const r = el.props.radio || 1.25;
  const matRoca = bioma === 'volcanico'
    ? matPolyHaven('islote_volcanico', '#57534e')
    : matPolyHaven('piedra', '#64748b');

  const brocal = malla(uvEnMetros(new THREE.TorusGeometry(r * 0.92, 0.28, 8, 16).rotateX(Math.PI * 0.5), 1.6), matRoca);
  brocal.position.y = 0.10;
  const fosoNegro = new THREE.Mesh(
    new THREE.CircleGeometry(r * 0.88, 16).rotateX(-Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: bioma === 'volcanico' ? '#431407' : '#050811' })
  );
  fosoNegro.position.y = 0.08;
  g.add(brocal, fosoNegro);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const canto = malla(new THREE.DodecahedronGeometry(0.28, 0), matRoca);
    canto.position.set(Math.cos(a) * r * 0.98, 0.16, Math.sin(a) * r * 0.98);
    g.add(canto);
  }
  return g;
});

registrarDibujo('trampa_pinchos', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const ancho = p.ancho || 2.4;
  const fondo = p.fondo || 2.4;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const matMarco = matPolyHaven(bioma === 'volcanico' ? 'islote_volcanico' : 'piedra', '#64748b');
  const matPlaca = mat('#1e293b', { roughness: 0.42, metalness: 0.72 });
  const matAcero = mat('#e2e8f0', { roughness: 0.2, metalness: 0.88 });
  const matPunta = mat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 0.55, roughness: 0.25 });

  const base = malla(uvEnMetros(new THREE.BoxGeometry(ancho, 0.16, fondo), 1.6), matMarco);
  base.position.y = 0.08;
  const rejilla = malla(new THREE.BoxGeometry(ancho * 0.84, 0.18, fondo * 0.84), matPlaca);
  rejilla.position.y = 0.09;
  g.add(base, rejilla);

  const grupoPinchos = new THREE.Group();
  const pasoX = ancho * 0.26;
  const pasoZ = fondo * 0.26;
  const matOsc = new THREE.MeshBasicMaterial({ color: '#090d16' });
  for (const ix of [-1, 0, 1]) {
    for (const iz of [-1, 0, 1]) {
      const xP = ix * pasoX;
      const zP = iz * pasoZ;
      const hueco = new THREE.Mesh(new THREE.CircleGeometry(0.14, 10).rotateX(-Math.PI * 0.5), matOsc);
      hueco.position.set(xP, 0.19, zP);
      g.add(hueco);

      const pua = new THREE.Group();
      const cuerpoPua = malla(new THREE.ConeGeometry(0.115, 0.78, 8), matAcero);
      cuerpoPua.position.y = 0.39;
      const punta = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 8), matPunta);
      punta.position.y = 0.72;
      pua.add(cuerpoPua, punta);
      pua.position.set(xP, 0.12, zP);
      grupoPinchos.add(pua);
    }
  }
  grupoPinchos.scale.set(1, 0.04, 1);
  g.add(grupoPinchos);
  g.userData.grupoPinchos = grupoPinchos;
  return g;
});

registrarDibujo('roca_rodante', (el, ctx) => {
  const g = new THREE.Group();
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const r = el.props.radio || 0.96;
  const bola = new THREE.Group();
  let matBola;
  if (bioma === 'nevado') {
    matBola = matPolyHaven('islote_nevado', '#f1f5f9', { roughness: 0.45 });
  } else if (bioma === 'volcanico') {
    matBola = matPolyHaven('islote_volcanico', '#78716c');
  } else if (bioma === 'desierto') {
    matBola = matPolyHaven('islote_desierto', '#d97706');
  } else {
    matBola = matPolyHaven('piedra', '#94a3b8');
  }
  const nucleo = malla(uvEnMetros(new THREE.IcosahedronGeometry(r, 2), 1.6), matBola);
  bola.add(nucleo);
  const colorVeta = bioma === 'volcanico' ? '#ff5a00' : bioma === 'nevado' ? '#38bdf8' : '#475569';
  const aroGiro = new THREE.Mesh(
    new THREE.TorusGeometry(r * 0.96, 0.07, 8, 20),
    mat(colorVeta, { emissive: bioma === 'volcanico' ? '#ea580c' : '#000000', emissiveIntensity: bioma === 'volcanico' ? 1.1 : 0, roughness: 0.5 })
  );
  bola.add(aroGiro);
  bola.position.y = r;
  g.add(bola);
  g.userData.bolaRodante = bola;
  return g;
});

registrarDibujo('pendulo', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const altoP = p.altoPivote || 6.0;
  const largoB = p.largoBrazo || 5.05;
  const rMaza = p.radioMaza || 0.82;
  const vano = 11.4;
  const matMadera = matPolyHaven('madera', '#8c6239');
  const matPiedra = matPolyHaven('piedra', '#94a3b8');
  const matHierro = mat('#1e293b', { roughness: 0.32, metalness: 0.85 });

  for (const sx of [-1, 1]) {
    const xCol = sx * (vano * 0.5);
    const basa = malla(new THREE.BoxGeometry(1.1, 0.9, 1.1), matPiedra);
    basa.position.set(xCol, 0.45, 0);
    const poste = malla(uvEnMetros(new THREE.CylinderGeometry(0.28, 0.34, altoP, 10), 1.8), matMadera);
    poste.position.set(xCol, altoP * 0.5, 0);
    g.add(basa, poste);
  }
  const travesano = malla(uvEnMetros(new THREE.BoxGeometry(vano + 1.2, 0.42, 0.48), 2.0), matMadera);
  travesano.position.set(0, altoP + 0.12, 0);
  const cojinete = malla(new THREE.CylinderGeometry(0.32, 0.32, 0.72, 12).rotateX(Math.PI * 0.5), matHierro);
  cojinete.position.set(0, altoP, 0);
  g.add(travesano, cojinete);

  const pivote = new THREE.Group();
  pivote.position.set(0, altoP, 0);
  const cadena = malla(new THREE.CylinderGeometry(0.09, 0.09, largoB, 8), matHierro);
  cadena.position.y = -largoB * 0.5;
  const maza = malla(
    new THREE.CylinderGeometry(rMaza * 0.72, rMaza * 0.72, rMaza * 2.1, 14).rotateZ(Math.PI * 0.5),
    bioma === 'volcanico' ? matPolyHaven('islote_volcanico', '#57534e') : matMadera
  );
  maza.position.y = -largoB;
  const colAlerta = bioma === 'nevado' ? '#38bdf8' : '#ef4444';
  for (const sx of [-0.65, 0, 0.65]) {
    const anilla = malla(
      new THREE.TorusGeometry(rMaza * 0.74, 0.075, 8, 18).rotateY(Math.PI * 0.5),
      mat(colAlerta, { emissive: colAlerta, emissiveIntensity: 0.45, roughness: 0.3, metalness: 0.6 })
    );
    anilla.position.set(sx * rMaza, -largoB, 0);
    pivote.add(anilla);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const puaM = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 6), matHierro);
      puaM.position.set(sx * rMaza, -largoB + Math.cos(a) * (rMaza * 0.84), Math.sin(a) * (rMaza * 0.84));
      puaM.rotation.x = a;
      pivote.add(puaM);
    }
  }
  pivote.add(cadena, maza);
  g.add(pivote);
  g.userData.brazoPendulo = pivote;
  return g;
});

registrarDibujo('geiser', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const r = p.radio || 0.92;
  const alto = p.altoChorro || 3.5;
  const esFuego = bioma === 'volcanico' || bioma === 'desierto';
  const colNucleo = esFuego ? '#ff6a00' : '#38bdf8';
  const colHalo = esFuego ? '#fde047' : '#e0f2fe';
  const matRoca = matPolyHaven(
    bioma === 'volcanico' ? 'islote_volcanico' : (bioma === 'nevado' ? 'islote_nevado' : 'piedra'),
    bioma === 'volcanico' ? '#44403c' : '#64748b'
  );

  // Cráter rocoso esculpido con corona irregular de piedras y garganta hundida
  const grupoCrater = new THREE.Group();
  const falda = malla(uvEnMetros(new THREE.CylinderGeometry(r * 0.86, r * 1.38, 0.42, 16, 1, true), 1.6), matRoca);
  falda.position.y = 0.20;
  const paredInt = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.84, r * 0.58, 0.36, 14, 1, true),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9, side: THREE.BackSide })
  );
  paredInt.position.y = 0.23;
  grupoCrater.add(falda, paredInt);

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const escP = 0.24 + (i % 3) * 0.06;
    const canto = malla(uvEnMetros(new THREE.DodecahedronGeometry(r * escP, 0), 1.2), matRoca);
    canto.scale.set(1.15, 0.82, 1.0);
    canto.position.set(Math.cos(a) * r * 1.02, 0.30, Math.sin(a) * r * 1.02);
    canto.rotation.set((i % 2) * 0.3, -a, 0.22);
    grupoCrater.add(canto);
  }

  // Poza líquida incandescente / hidrotermal en el interior del cráter
  const matBoca = mat(colNucleo, { emissive: colNucleo, emissiveIntensity: 0.85, roughness: 0.22 });
  const boca = new THREE.Mesh(new THREE.CircleGeometry(r * 0.78, 20).rotateX(-Math.PI * 0.5), matBoca);
  boca.position.y = 0.22;
  grupoCrater.add(boca);
  g.add(grupoCrater);

  // Burbujas 3D que se hinchan y estallan continuamente sobre la poza
  const matBurbuja = new THREE.MeshStandardMaterial({
    color: colHalo,
    emissive: colNucleo,
    emissiveIntensity: 0.95,
    roughness: 0.14,
    transparent: true,
    opacity: 0.86
  });
  const matAroPop = new THREE.MeshBasicMaterial({
    color: colHalo,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const burbujasPoza = [];
  const geoBurb = new THREE.SphereGeometry(r * 0.16, 10, 8);
  const geoPop = new THREE.RingGeometry(r * 0.12, r * 0.20, 14).rotateX(-Math.PI * 0.5);
  const semillasB = [
    [0.0, 0.0, 0.0, 1.25],
    [0.34, 0.18, 0.17, 0.95],
    [-0.32, 0.22, 0.33, 1.05],
    [0.18, -0.35, 0.51, 0.88],
    [-0.26, -0.28, 0.67, 1.12],
    [0.42, -0.10, 0.81, 0.82],
    [-0.10, 0.40, 0.93, 0.92]
  ];
  for (const [ox, oz, faseB, escB] of semillasB) {
    const esf = new THREE.Mesh(geoBurb, matBurbuja);
    esf.position.set(ox * r, 0.24, oz * r);
    const aro = new THREE.Mesh(geoPop, matAroPop);
    aro.position.set(ox * r, 0.245, oz * r);
    aro.visible = false;
    g.add(esf, aro);
    burbujasPoza.push({ esf, aro, ox: ox * r, oz: oz * r, faseB, escB });
  }

  // Columna eruptiva turbulenta de doble capa + espuma burbujeante ascendente
  const chorro = new THREE.Group();
  const matChorro = new THREE.MeshBasicMaterial({
    color: colNucleo,
    transparent: true,
    opacity: 0.82,
    depthWrite: false
  });
  const matEspuma = new THREE.MeshBasicMaterial({
    color: colHalo,
    transparent: true,
    opacity: 0.78,
    depthWrite: false
  });
  const colExt = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.80, r * 0.50, alto, 14), matChorro);
  colExt.position.y = alto * 0.5;
  const colInt = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.44, r * 0.26, alto * 1.04, 10), matEspuma);
  colInt.position.y = alto * 0.52;
  const corona = new THREE.Mesh(new THREE.SphereGeometry(r * 0.88, 12, 10), matEspuma);
  corona.scale.set(1, 0.58, 1);
  corona.position.y = alto;
  chorro.add(colExt, colInt, corona);

  const burbujasChorro = [];
  for (let k = 0; k < 5; k++) {
    const bc = new THREE.Mesh(new THREE.SphereGeometry(r * (0.28 + (k % 2) * 0.08), 10, 8), matEspuma);
    const aK = k * 2.1;
    bc.userData = { faseK: k / 5, rx: Math.cos(aK) * r * 0.34, rz: Math.sin(aK) * r * 0.34, altoMax: alto };
    chorro.add(bc);
    burbujasChorro.push(bc);
  }

  chorro.position.y = 0.22;
  chorro.scale.set(0.55, 0.05, 0.55);
  g.add(chorro);

  g.userData.grupoCraterGeiser = grupoCrater;
  g.userData.chorroGeiser = chorro;
  g.userData.burbujasPozaGeiser = burbujasPoza;
  g.userData.burbujasChorroGeiser = burbujasChorro;
  g.userData.matBocaGeiser = matBoca;
  g.userData.matChorroGeiser = matChorro;
  return g;
});

registrarDibujo('tunel_cueva', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const ancho = p.ancho || 10.6;
  const alto = p.alto || 7.4;
  const largo = p.largo || 10.6;
  const rX = ancho * 0.56;

  const claveRoca = bioma === 'volcanico'
    ? 'islote_volcanico'
    : bioma === 'nevado'
      ? 'islote_nevado'
      : bioma === 'desierto'
        ? 'islote_desierto'
        : 'piedra';
  const tinteRoca = bioma === 'volcanico' ? '#57534e' : (bioma === 'nevado' ? '#cbd5e1' : (bioma === 'desierto' ? '#c2824b' : '#78716c'));
  const matBoveda = matPolyHaven(claveRoca, tinteRoca, {
    side: THREE.DoubleSide,
    emissive: bioma === 'volcanico' ? '#2c0d04' : '#0f172a',
    emissiveIntensity: 0.22
  });
  const matMadera = matPolyHaven('madera', '#7c5333');
  const colCristal = p.cristal || (bioma === 'volcanico' ? '#fb923c' : (bioma === 'otono' ? '#fbbf24' : '#38bdf8'));
  const matCristal = mat(colCristal, { emissive: colCristal, emissiveIntensity: 1.25, roughness: 0.2 });

  // Bóveda rocosa continua a lo largo del eje Z (altura amplia de 7,4 m para no estorbar a la cámara)
  const geoBoveda = new THREE.CylinderGeometry(1, 1, largo + 1.2, 16, 1, true, -Math.PI * 0.5, Math.PI)
    .rotateX(-Math.PI * 0.5)
    .scale(rX, alto, 1);
  uvEnMetros(geoBoveda, 2.4);
  const boveda = malla(geoBoveda, matBoveda);
  boveda.position.y = -0.35;
  g.add(boveda);

  // Costillas rocosas transversales para silueta cavernosa y peñascos en la base lateral
  for (const zArc of [-largo * 0.34, 0, largo * 0.34]) {
    const costilla = malla(
      uvEnMetros(new THREE.TorusGeometry(1, 0.08, 7, 14, Math.PI).scale(rX * 0.96, alto * 0.95, 1), 2.0),
      matBoveda
    );
    costilla.position.set(0, -0.25, zArc);
    g.add(costilla);
  }
  for (const sx of [-1, 1]) {
    for (const zR of [-largo * 0.35, 0, largo * 0.35]) {
      const ped = malla(uvEnMetros(new THREE.DodecahedronGeometry(0.95, 0), 1.4), matBoveda);
      ped.position.set(sx * (ancho * 0.50), 0.35, zR);
      ped.rotation.set(zR, sx, 0.3);
      g.add(ped);
    }
  }

  // Estalactitas en lo alto del techo (por encima de y = 5,4 m, despejando totalmente al personaje)
  for (let i = 0; i < 4; i++) {
    const zE = -largo * 0.38 + (i / 3) * (largo * 0.76);
    const xE = (i % 2 === 0 ? -1 : 1) * (1.2 + (i % 3) * 0.65);
    const hEst = 1.25 + (i % 2) * 0.45;
    const est = malla(uvEnMetros(new THREE.ConeGeometry(0.36, hEst, 6).rotateX(Math.PI), 1.2), matBoveda);
    est.position.set(xE, alto - 0.65 - hEst * 0.45, zE);
    g.add(est);
  }

  // Racimos luminosos de cristales / antorchas laterales que bañan el interior de la cueva
  for (const sx of [-1, 1]) {
    const zLuz = sx > 0 ? -largo * 0.18 : largo * 0.18;
    const xBase = sx * (ancho * 0.44);
    for (let k = -1; k <= 1; k++) {
      const cr = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.72 - Math.abs(k) * 0.15, 6), matCristal);
      cr.position.set(xBase, 2.35 + Math.abs(k) * 0.08, zLuz + k * 0.22);
      cr.rotation.z = sx * (0.48 + k * 0.16);
      cr.rotation.x = k * 0.25;
      g.add(cr);
    }
  }

  // Entibado de mina en boca de entrada y salida
  if (p.esBoca) {
    const zEnt = p.esSalida ? largo * 0.44 : -largo * 0.44;
    for (const sx of [-1, 1]) {
      const poste = malla(uvEnMetros(new THREE.BoxGeometry(0.42, 5.2, 0.42), 1.6), matMadera);
      poste.position.set(sx * (ancho * 0.44), 2.4, zEnt);
      poste.rotation.z = sx * 0.06;
      g.add(poste);
    }
    const viga = malla(uvEnMetros(new THREE.BoxGeometry(ancho * 0.94, 0.44, 0.48), 1.8), matMadera);
    viga.position.set(0, 5.05, zEnt);
    g.add(viga);
  }

  return g;
});

registrarDibujo('cortina_cascada', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const esLava = bioma === 'volcanico';
  const esNieve = bioma === 'nevado';
  const ancho = p.ancho || 8.2;
  const alto = p.alto || 9.6;
  const lado = p.lado || 1;
  // Con rotY = atan2(tx, tz), el lado +lat equivale a local -X
  const dirHaciaCauce = lado;
  const xSaliente = -lado * 2.55;

  const matRoca = matPolyHaven(
    esLava ? 'islote_volcanico' : (esNieve ? 'islote_nevado' : 'piedra'),
    esLava ? '#57534e' : (esNieve ? '#cbd5e1' : '#78716c')
  );

  // Saliente superior rocoso en el acantilado de donde brota la cascada
  const repisa = malla(uvEnMetros(new THREE.BoxGeometry(2.6, 1.35, ancho + 1.8), 2.0), matRoca);
  repisa.position.set(xSaliente - lado * 1.15, alto - 0.65, 0);
  g.add(repisa);
  for (const sz of [-1, 1]) {
    const canto = malla(uvEnMetros(new THREE.DodecahedronGeometry(1.15, 0), 1.4), matRoca);
    canto.position.set(xSaliente - lado * 0.65, alto - 0.35, sz * (ancho * 0.54));
    g.add(canto);
  }

  // Geometría parabólica de cortina descendente en XZ/Y
  const geoCortina = new THREE.PlaneGeometry(ancho, alto + 1.0, 10, 18);
  const posC = geoCortina.attributes.position;
  for (let i = 0; i < posC.count; i++) {
    const uOrig = posC.getX(i);
    const vOrig = posC.getY(i);
    const f = Math.max(0, Math.min(1, 1 - (vOrig + (alto + 1.0) * 0.5) / (alto + 1.0)));
    const xC = xSaliente + dirHaciaCauce * (2.35 * Math.pow(f, 0.72));
    const yC = alto - (alto + 0.35) * (0.22 * f + 0.78 * f * f);
    const ondaZ = Math.sin(uOrig * 1.4) * 0.12 * f;
    posC.setXYZ(i, xC + dirHaciaCauce * ondaZ, yC, uOrig);
  }
  geoCortina.computeVertexNormals();

  const baseAssets = globalThis.MUNDOS_ASSETS || 'vendor/mundos/';
  const texFlujo = new THREE.TextureLoader().load(baseAssets + 'assets/texturas/agua/t01.jpg');
  texFlujo.wrapS = texFlujo.wrapT = THREE.RepeatWrapping;
  texFlujo.repeat.set(2.4, 2.8);
  texFlujo.colorSpace = THREE.SRGBColorSpace;

  const texNorm = new THREE.TextureLoader().load(baseAssets + 'assets/agua/waternormals.jpg');
  texNorm.wrapS = texNorm.wrapT = THREE.RepeatWrapping;
  texNorm.repeat.set(2.2, 2.6);

  const matCortina = new THREE.MeshStandardMaterial({
    map: texFlujo,
    normalMap: texNorm,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: esLava ? '#ff922b' : (esNieve ? '#bae6fd' : '#7dd3fc'),
    emissive: esLava ? '#ff4500' : (esNieve ? '#0284c7' : '#0369a1'),
    emissiveIntensity: esLava ? 1.25 : 0.36,
    roughness: esLava ? 0.32 : 0.12,
    metalness: 0.08,
    transparent: true,
    opacity: esLava ? 0.94 : 0.86,
    side: THREE.DoubleSide
  });
  const cortina = new THREE.Mesh(geoCortina, matCortina);
  g.add(cortina);

  // Velo exterior de espuma blanca/incandescente animada
  const texVelo = texFlujo.clone();
  texVelo.repeat.set(3.2, 3.6);
  texVelo.needsUpdate = true;
  const matVelo = new THREE.MeshBasicMaterial({
    map: texVelo,
    color: esLava ? '#fde047' : '#f0f9ff',
    transparent: true,
    opacity: esLava ? 0.42 : 0.34,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const velo = new THREE.Mesh(geoCortina, matVelo);
  velo.position.x = dirHaciaCauce * 0.16;
  g.add(velo);

  // Nube de bruma y aros de salpicadura en la poza base
  const xImpacto = xSaliente + dirHaciaCauce * 2.35;
  const matBruma = new THREE.MeshBasicMaterial({
    color: esLava ? '#fdba74' : '#f0f9ff',
    transparent: true,
    opacity: 0.72,
    depthWrite: false
  });
  const esferasBruma = [];
  for (let k = 0; k < 7; k++) {
    const zB = -ancho * 0.40 + (k / 6) * (ancho * 0.80);
    const eb = new THREE.Mesh(new THREE.SphereGeometry(0.68 + (k % 2) * 0.18, 10, 8), matBruma);
    eb.position.set(xImpacto + (k % 2 ? 0.25 : -0.15), 0.12, zB);
    eb.userData = { fase: k * 0.85, baseY: 0.12 };
    g.add(eb);
    esferasBruma.push(eb);
  }
  const arosSalp = [];
  for (let k = 0; k < 3; k++) {
    const aro = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.92, 18).rotateX(-Math.PI * 0.5), matBruma);
    aro.position.set(xImpacto, 0.08, (k - 1) * (ancho * 0.32));
    aro.userData = { fase: k / 3 };
    g.add(aro);
    arosSalp.push(aro);
  }

  g.userData.animarCascada = (t, dt) => {
    texFlujo.offset.y += dt * 1.45;
    texNorm.offset.y += dt * 1.9;
    texVelo.offset.y += dt * 2.15;
    for (const eb of esferasBruma) {
      const s = 0.88 + Math.sin(t * 5.2 + eb.userData.fase) * 0.24;
      eb.scale.set(s * 1.15, s * 0.78, s * 1.15);
      eb.position.y = eb.userData.baseY + Math.abs(Math.sin(t * 4.1 + eb.userData.fase)) * 0.35;
    }
    for (const aro of arosSalp) {
      const f = ((t * 0.95 + aro.userData.fase) % 1 + 1) % 1;
      aro.scale.setScalar(0.65 + f * 1.85);
    }
  };

  return g;
});

registrarDibujo('torre_castillo', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const r = p.radio || 2.3;
  const alto = p.alto || 8.5;
  const clave = bioma === 'volcanico' ? 'islote_volcanico' : (bioma === 'desierto' ? 'islote_desierto' : 'piedra');
  const tinte = bioma === 'volcanico' ? '#57534e' : (bioma === 'desierto' ? '#dfc198' : (bioma === 'nevado' ? '#cbd5e1' : (bioma === 'medieval' ? '#dfd8cc' : '#e7e5e4')));
  const matPiedra = matPolyHaven(clave, tinte);
  const matOscuro = matPolyHaven('piedra', bioma === 'volcanico' ? '#44403c' : '#94a3b8');
  const matTeja = mat(bioma === 'volcanico' ? '#9a3412' : (bioma === 'nevado' ? '#334155' : (bioma === 'desierto' ? '#b45309' : (bioma === 'medieval' ? '#7f1d1d' : '#b4532a'))), { roughness: 0.58 });
  const matTela = matPolyHaven('ropa_algodon', bioma === 'volcanico' ? '#ef4444' : (bioma === 'nevado' ? '#38bdf8' : (bioma === 'medieval' ? '#991b1b' : '#dc2626')), { side: THREE.DoubleSide });
  const matLuz = mat('#fde047', { emissive: '#f59e0b', emissiveIntensity: 1.4 });
  const matHierro = mat('#0f172a', { roughness: 0.4, metalness: 0.7 });

  const zocalo = malla(uvEnMetros(new THREE.CylinderGeometry(r * 1.12, r * 1.24, 1.5, 14), 2.0), matOscuro);
  zocalo.position.y = 0.75;
  const fuste = malla(uvEnMetros(new THREE.CylinderGeometry(r, r * 1.08, alto, 14), 2.2), matPiedra);
  fuste.position.y = alto * 0.5;
  const corona = malla(uvEnMetros(new THREE.CylinderGeometry(r * 1.16, r * 1.04, 0.75, 14), 1.8), matOscuro);
  corona.position.y = alto + 0.15;
  g.add(zocalo, fuste, corona);

  const esNieve = bioma === 'nevado';
  const esDesierto = bioma === 'desierto';
  const esVolcan = bioma === 'volcanico';
  const matNieve = esNieve ? matPolyHaven('islote_nevado', '#f8fafc', { roughness: 0.72 }) : null;
  const matBrasa = esVolcan ? mat('#ff5400', { emissive: '#ff4500', emissiveIntensity: 1.55, roughness: 0.28 }) : null;

  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const almena = malla(uvEnMetros(new THREE.BoxGeometry(r * 0.42, esDesierto ? 0.56 : 0.72, 0.44), 1.2), matPiedra);
    almena.position.set(Math.sin(a) * r * 1.02, alto + 0.86, Math.cos(a) * r * 1.02);
    almena.rotation.y = a;
    g.add(almena);
    if (esNieve) {
      const cop = malla(uvEnMetros(new THREE.BoxGeometry(r * 0.46, 0.16, 0.48), 1.0), matNieve);
      cop.position.set(Math.sin(a) * r * 1.02, alto + 1.28, Math.cos(a) * r * 1.02);
      cop.rotation.y = a;
      g.add(cop);
    } else if (esDesierto) {
      const pico = malla(uvEnMetros(new THREE.BoxGeometry(r * 0.26, 0.24, 0.34), 1.0), matOscuro);
      pico.position.set(Math.sin(a) * r * 1.02, alto + 1.24, Math.cos(a) * r * 1.02);
      pico.rotation.y = a;
      g.add(pico);
    }
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const saetera = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 0.12), matHierro);
    saetera.position.set(Math.sin(a) * (r + 0.04), alto * 0.62, Math.cos(a) * (r + 0.04));
    saetera.rotation.y = a;
    g.add(saetera);
  }

  // Antorcha muralla con soporte de hierro y llama animada parpadeante
  const soporteA = malla(new THREE.CylinderGeometry(0.06, 0.08, 0.55, 6).rotateX(Math.PI / 2), matHierro);
  soporteA.position.set(0, alto * 0.35, r + 0.16);
  const cuencoA = malla(new THREE.CylinderGeometry(0.18, 0.1, 0.22, 8), matHierro);
  cuencoA.position.set(0, alto * 0.41, r + 0.36);
  const llama = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.44, 8), matLuz);
  llama.position.set(0, alto * 0.41 + 0.26, r + 0.36);
  g.add(soporteA, cuencoA, llama);
  g.userData.animar = (t) => {
    const fase = el.x * 0.7 + el.z * 0.5;
    const s = 0.88 + Math.sin(t * 14 + fase) * 0.14 + Math.cos(t * 23 + fase) * 0.08;
    llama.scale.set(0.95, s * 1.15, 0.95);
    llama.rotation.z = Math.sin(t * 9 + fase) * 0.08;
  };

  if (p.conTejado !== false) {
    if (esDesierto) {
      const cupula = malla(uvEnMetros(new THREE.SphereGeometry(r * 0.98, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), 1.8), matTeja);
      cupula.position.y = alto + 0.48;
      const pinaculo = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65, 8), matLuz);
      pinaculo.position.y = alto + r * 0.96 + 0.75;
      g.add(cupula, pinaculo);
    } else if (esVolcan) {
      const coronaVol = malla(uvEnMetros(new THREE.CylinderGeometry(r * 0.85, r * 0.98, 0.65, 12), 1.6), matOscuro);
      coronaVol.position.y = alto + 0.65;
      const brasero = new THREE.Mesh(new THREE.DodecahedronGeometry(r * 0.56, 0), matBrasa);
      brasero.position.y = alto + 1.08;
      g.add(coronaVol, brasero);
    } else {
      const tejado = malla(new THREE.ConeGeometry(r * 1.24, 2.8, 14), esNieve ? matNieve : matTeja);
      tejado.position.y = alto + 1.85;
      if (bioma === 'medieval') {
        const alero = malla(new THREE.CylinderGeometry(r * 1.05, r * 1.48, 0.55, 8), matTeja);
        alero.position.y = alto + 0.85;
        g.add(alero);
      }
      const mastil = malla(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 6), matHierro);
      mastil.position.y = alto + 3.85;
      const band = malla(new THREE.PlaneGeometry(1.4, 0.78), matTela);
      band.position.set(0.7, alto + 4.15, 0);
      g.add(tejado, mastil, band);
    }
  }
  return g;
});

registrarDibujo('tramo_almena', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const largo = p.largo || 6.4;
  const alto = p.alto || 1.1;
  const matMuro = matPolyHaven('piedra', '#ded8ce');
  const matRemate = matPolyHaven('piedra', '#a8a29e');
  const matMadera = matPolyHaven('madera', '#7c5333');
  const matEstandarte = matPolyHaven('ropa_algodon', '#991b1b', { side: THREE.DoubleSide, roughness: 0.75 });
  const matRibete = mat('#f59e0b', { roughness: 0.4, metalness: 0.6 });

  // Zócalo que desciende por la ladera para que el lienzo de muralla asiente sólido
  const baseM = malla(uvEnMetros(new THREE.BoxGeometry(0.68, 4.4, largo), 2.0), matMuro);
  baseM.position.y = -2.0;
  const peto = malla(uvEnMetros(new THREE.BoxGeometry(0.62, alto, largo), 1.8), matMuro);
  peto.position.y = alto * 0.5;
  const albardilla = malla(uvEnMetros(new THREE.BoxGeometry(0.74, 0.18, largo + 0.12), 1.6), matRemate);
  albardilla.position.y = alto + 0.06;
  g.add(baseM, peto, albardilla);

  const nMer = Math.max(3, Math.floor(largo / 1.45));
  for (let k = 0; k < nMer; k++) {
    const zM = -largo * 0.41 + (k / Math.max(1, nMer - 1)) * (largo * 0.82);
    const merlon = malla(uvEnMetros(new THREE.BoxGeometry(0.56, 0.58, 0.72), 1.2), matMuro);
    merlon.position.set(0, alto + 0.42, zM);
    const remM = malla(new THREE.BoxGeometry(0.64, 0.12, 0.78), matRemate);
    remM.position.set(0, alto + 0.74, zM);
    g.add(merlon, remM);
  }
  if (p.conEstandarte) {
    const barra = malla(new THREE.CylinderGeometry(0.045, 0.045, 1.1, 6).rotateZ(Math.PI / 2), matMadera);
    barra.position.set(0.35, alto * 0.6, 0);
    const tela = malla(new THREE.PlaneGeometry(0.95, 1.8), matEstandarte);
    tela.rotation.y = Math.PI * 0.5;
    tela.position.set(0.55, alto * 0.6 - 0.95, 0);
    const borde = malla(new THREE.BoxGeometry(0.05, 0.14, 0.98), matRibete);
    borde.position.set(0.55, alto * 0.6 - 1.82, 0);
    g.add(barra, tela, borde);
  }
  return g;
});

registrarDibujo('junco_marisma', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const r = p.radio || 1.6;
  const alto = p.alto || 2.2;
  const h = Math.abs(Math.round((el.x * 13 + el.z * 7) * 10));

  const matFango = matPolyHaven('piedra', '#4a3d2b', { roughness: 0.92 });
  const matTallo = mat('#4d7c0f', { roughness: 0.65 });
  const matTalloClaro = mat('#65a30d', { roughness: 0.62 });
  const matEspiga = mat('#78350f', { roughness: 0.82 });
  const matHojaAgua = mat('#3f6212', { roughness: 0.55, side: THREE.DoubleSide });
  const matFlor = mat('#fef3c7', { emissive: '#fde68a', emissiveIntensity: 0.25, roughness: 0.45 });
  const matLuciernaga = mat('#bef264', { emissive: '#a3e635', emissiveIntensity: 1.9 });

  const islote = malla(uvEnMetros(new THREE.CylinderGeometry(r * 0.62, r * 0.78, 0.55, 8), 1.6), matFango);
  islote.position.y = 0.08;
  g.add(islote);

  const juncos = new THREE.Group();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + (h % 5) * 0.2;
    const rad = r * (0.14 + (k % 3) * 0.14);
    const hT = alto * (0.72 + (k % 4) * 0.14);
    const tallo = malla(new THREE.CylinderGeometry(0.03, 0.055, hT, 5), k % 2 ? matTallo : matTalloClaro);
    tallo.position.set(Math.cos(a) * rad, hT * 0.5 + 0.15, Math.sin(a) * rad);
    tallo.rotation.z = Math.cos(a) * 0.14;
    tallo.rotation.x = Math.sin(a) * 0.14;
    juncos.add(tallo);
    if (k % 2 === 0) {
      const esp = malla(new THREE.CylinderGeometry(0.065, 0.065, 0.36, 7), matEspiga);
      esp.position.set(Math.cos(a) * (rad + 0.08), hT * 0.92 + 0.15, Math.sin(a) * (rad + 0.08));
      juncos.add(esp);
    }
  }
  g.add(juncos);

  if (p.conNenufar !== false) {
    for (let k = 0; k < 2; k++) {
      const aN = (k * 2.1) + (h % 3) * 0.5;
      const distN = r * (0.75 + k * 0.22);
      const disco = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 12, 1, false, 0.3, Math.PI * 1.85), matHojaAgua);
      disco.position.set(Math.cos(aN) * distN, 0.05, Math.sin(aN) * distN);
      g.add(disco);
      if (k === 0) {
        const flor = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 6).rotateX(Math.PI), matFlor);
        flor.position.set(disco.position.x, 0.14, disco.position.z);
        g.add(flor);
      }
    }
  }

  const lucs = [];
  if (p.conLuciernagas !== false) {
    for (let k = 0; k < 3; k++) {
      const lm = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), matLuciernaga);
      lm.position.set(Math.cos(k * 2.1) * (r * 0.55), alto * (0.55 + k * 0.18), Math.sin(k * 2.1) * (r * 0.55));
      g.add(lm);
      lucs.push({ m: lm, bx: lm.position.x, by: lm.position.y, bz: lm.position.z, fase: k * 2.1 + h * 0.3 });
    }
  }

  g.userData.animar = (t) => {
    juncos.rotation.z = Math.sin(t * 1.9 + h * 0.2) * 0.06;
    juncos.rotation.x = Math.cos(t * 1.5 + h * 0.3) * 0.05;
    for (const l of lucs) {
      l.m.position.set(
        l.bx + Math.sin(t * 2.2 + l.fase) * 0.28,
        l.by + Math.cos(t * 2.8 + l.fase) * 0.18,
        l.bz + Math.cos(t * 1.9 + l.fase) * 0.28
      );
    }
  };
  return g;
});

registrarDibujo('cascada', (el, ctx) => crearCascadaReal(el, ctx));
registrarDibujo('arco_roca', (el, ctx) => crearArcoRocaReal(el, ctx));
registrarDibujo('puerta_monumental', (el, ctx) => crearPuertaMonumentalReal(el, ctx));
registrarDibujo('hoguera', (el, ctx) => crearHogueraReal(el, ctx));
registrarDibujo('cristal_magico', el => crearCristalMagicoReal(el));
registrarDibujo('ruina', (el, ctx) => crearRuinaReal(el, ctx));
registrarDibujo('fauna', (el, ctx) => crearFaunaReal(el, ctx));
registrarDibujo('monolito', (el, ctx) => crearMonolitoReal(el, ctx));
registrarDibujo('molino', (el, ctx) => crearMolinoReal(el, ctx));
registrarDibujo('cueva_real', (el, ctx) => crearCuevaReal(el, ctx));
registrarDibujo('puente_colgante_real', (el, ctx) => crearPuenteColganteReal(el, ctx));
registrarDibujo('portal_magico', (el, ctx) => crearPortalMagicoReal(el, ctx));
registrarDibujo('cofre_real', (el, ctx) => crearCofreTesoroReal(el, ctx));
registrarDibujo('arbol_ez', el => {
  const p = el.props || {};
  const g = new THREE.Group();
  g.name = 'ArbolEz_' + (p.preset || 'roble_real');
  crearArbolEzGroup(p.preset || 'roble_real', { alto: p.alto || 12, seed: p.seed || 101 }).then(ar => {
    if (!ar) return;
    ar.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(ar);
  }).catch(() => {});
  return g;
});

registrarDibujo('rastrillo_castillo', (el, ctx) => {
  const g = new THREE.Group();
  const p = el.props;
  const bioma = (ctx && ctx.esc && ctx.esc.terreno && ctx.esc.terreno.bioma) || 'templado';
  const ancho = p.ancho || 6.2;
  const alto = p.alto || 5.8;
  const clave = bioma === 'volcanico' ? 'islote_volcanico' : (bioma === 'desierto' ? 'islote_desierto' : 'piedra');
  const tinte = bioma === 'volcanico' ? '#57534e' : (bioma === 'desierto' ? '#dfc198' : '#d6d3d1');
  const matPiedra = matPolyHaven(clave, tinte);
  const matMadera = matPolyHaven('madera', '#7c5333');
  const matHierro = mat('#1e293b', { roughness: 0.32, metalness: 0.86 });
  const matPunta = mat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 0.45, roughness: 0.25 });
  const matLuz = mat('#fde047', { emissive: '#f59e0b', emissiveIntensity: 1.4 });

  for (const sx of [-1, 1]) {
    const xP = sx * (ancho * 0.5 + 0.65);
    const pilar = malla(uvEnMetros(new THREE.BoxGeometry(1.3, alto + 0.8, 1.4), 2.0), matPiedra);
    pilar.position.set(xP, (alto + 0.8) * 0.5, 0);
    const almena = malla(uvEnMetros(new THREE.BoxGeometry(0.52, 0.6, 0.52), 1.2), matPiedra);
    almena.position.set(xP, alto + 1.1, 0);
    const farol = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), matLuz);
    farol.position.set(xP - sx * 0.62, 3.1, 0.58);
    g.add(pilar, almena, farol);
  }
  const dintel = malla(uvEnMetros(new THREE.BoxGeometry(ancho + 2.4, 1.15, 1.5), 2.0), matPiedra);
  dintel.position.set(0, alto + 0.22, 0);
  const viga = malla(uvEnMetros(new THREE.BoxGeometry(ancho + 0.8, 0.36, 0.45), 1.6), matMadera);
  viga.position.set(0, alto - 0.52, 0);
  g.add(dintel, viga);

  // Reja levadiza con barrotes de hierro y púas metálicas en la base
  const reja = new THREE.Group();
  const marcoSup = malla(uvEnMetros(new THREE.BoxGeometry(ancho - 0.15, 0.24, 0.22), 1.4), matMadera);
  marcoSup.position.y = 3.55;
  reja.add(marcoSup);
  const nBar = 7;
  for (let k = 0; k < nBar; k++) {
    const xb = -ancho * 0.43 + (k / (nBar - 1)) * (ancho * 0.86);
    const bar = malla(new THREE.CylinderGeometry(0.095, 0.095, 3.2, 8), matHierro);
    bar.position.set(xb, 1.9, 0);
    const pua = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 7).rotateX(Math.PI), matPunta);
    pua.position.set(xb, 0.18, 0);
    reja.add(bar, pua);
  }
  for (const yh of [0.65, 1.85, 3.05]) {
    const trav = malla(new THREE.BoxGeometry(ancho - 0.15, 0.14, 0.2), matHierro);
    trav.position.set(0, yh, 0);
    reja.add(trav);
  }
  reja.position.y = 3.35;
  g.add(reja);
  g.userData.rejaRastrillo = reja;
  return g;
});

registrarDibujo('mecanismo', (el) => {
  const g = new THREE.Group();
  const p = el.props;
  const esPalanca = p.variante === 'palanca';
  const matPiedra = matPolyHaven('piedra', '#94a3b8');
  const matMetal = mat('#334155', { roughness: 0.28, metalness: 0.84 });
  const matLuz = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#f59e0b',
    emissiveIntensity: 1.25,
    roughness: 0.25
  });

  if (esPalanca) {
    const base = malla(uvEnMetros(new THREE.BoxGeometry(1.3, 0.46, 1.15), 1.2), matPiedra);
    base.position.y = 0.23;
    const caja = malla(new THREE.BoxGeometry(0.62, 0.42, 0.56), matMetal);
    caja.position.y = 0.62;
    const brazo = new THREE.Group();
    brazo.position.set(0, 0.72, 0);
    const asta = malla(new THREE.CylinderGeometry(0.065, 0.08, 1.28, 10), matMetal);
    asta.position.y = 0.62;
    const orbe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), matLuz);
    orbe.position.y = 1.28;
    brazo.add(asta, orbe);
    brazo.rotation.z = -0.45;
    g.add(base, caja, brazo);
    g.userData.brazoPalanca = brazo;
    g.userData.matLuzMecanismo = matLuz;
  } else {
    const r = p.radio || 1.45;
    const marco = malla(uvEnMetros(new THREE.CylinderGeometry(r * 0.96, r * 1.06, 0.2, 20), 1.4), matPiedra);
    marco.position.y = 0.1;
    const placa = malla(new THREE.CylinderGeometry(r * 0.76, r * 0.8, 0.16, 18), matMetal);
    placa.position.y = 0.24;
    const aro = new THREE.Mesh(new THREE.TorusGeometry(r * 0.78, 0.06, 8, 24).rotateX(Math.PI / 2), matLuz);
    aro.position.y = 0.26;
    placa.add(aro);
    g.add(marco, placa);
    g.userData.placaMovil = placa;
    g.userData.matLuzMecanismo = matLuz;
  }
  return g;
});

registrarDibujo('jefe_bioma', (el) => {
  const g = new THREE.Group();
  const esp = el.props.especie || 'golem';
  const clave = esp === 'titan_magma' ? 'islote_volcanico'
    : esp === 'escorpion' ? 'islote_desierto'
    : (esp === 'yeti' || esp === 'espectro_aurora') ? 'islote_nevado'
    : 'piedra';
  const colorCuerpo = esp === 'caballero' ? '#475569'
    : esp === 'titan_magma' ? '#3f1d18'
    : esp === 'escorpion' ? '#d97706'
    : esp === 'espectro_aurora' ? '#312e81'
    : esp === 'coloso_coral' ? '#0d9488'
    : esp === 'dragon_hierro' ? '#334155'
    : esp === 'guardian_cieno' ? '#3f6212'
    : esp === 'yeti' ? '#e2e8f0'
    : '#65a30d';
  const colorNucleo = esp === 'caballero' ? '#ef4444'
    : esp === 'titan_magma' ? '#ff5400'
    : esp === 'escorpion' ? '#f59e0b'
    : esp === 'espectro_aurora' ? '#34d399'
    : esp === 'coloso_coral' ? '#fb7185'
    : esp === 'dragon_hierro' ? '#f59e0b'
    : esp === 'guardian_cieno' ? '#a3e635'
    : esp === 'yeti' ? '#38bdf8'
    : '#a3e635';

  const matCuerpo = esp === 'caballero'
    ? mat('#475569', { roughness: 0.3, metalness: 0.82 })
    : matPolyHaven(clave, colorCuerpo);
  const matOscuro = mat('#1e293b', { roughness: 0.38, metalness: 0.72 });
  const matNucleo = new THREE.MeshStandardMaterial({
    color: colorNucleo,
    emissive: colorNucleo,
    emissiveIntensity: 1.35,
    roughness: 0.22
  });

  const cuerpo = new THREE.Group();
  const torso = malla(uvEnMetros(new THREE.DodecahedronGeometry(1.18, 1), 1.6), matCuerpo);
  torso.scale.set(1.12, 1.05, 0.92);
  torso.position.y = 1.48;
  cuerpo.add(torso);

  const pecho = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), matNucleo);
  pecho.position.set(0, 1.52, 0.96);
  cuerpo.add(pecho);

  for (const sx of [-1, 1]) {
    const pierna = malla(uvEnMetros(new THREE.CylinderGeometry(0.32, 0.38, 0.95, 10), 1.2), matOscuro);
    pierna.position.set(sx * 0.56, 0.48, 0);
    cuerpo.add(pierna);
  }

  const cabeza = new THREE.Group();
  cabeza.position.set(0, 2.55, 0.14);
  const casco = malla(uvEnMetros(new THREE.BoxGeometry(1.05, 0.85, 0.95), 1.2), matCuerpo);
  cabeza.add(casco);
  if (esp === 'caballero' || esp === 'golem' || esp === 'titan_magma') {
    for (const sx of [-1, 1]) {
      const cuerno = malla(new THREE.ConeGeometry(0.16, 0.62, 7), matOscuro);
      cuerno.position.set(sx * 0.48, 0.52, 0);
      cuerno.rotation.z = -sx * 0.35;
      cabeza.add(cuerno);
    }
  }
  for (const sx of [-1, 1]) {
    const ojo = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), matNucleo);
    ojo.position.set(sx * 0.24, 0.06, 0.48);
    cabeza.add(ojo);
  }
  cuerpo.add(cabeza);

  const brazoIzq = new THREE.Group();
  brazoIzq.position.set(-1.35, 1.85, 0);
  const b1 = malla(uvEnMetros(new THREE.BoxGeometry(0.55, 1.35, 0.55), 1.2), matCuerpo);
  b1.position.y = -0.55;
  brazoIzq.add(b1);

  const brazoDer = new THREE.Group();
  brazoDer.position.set(1.35, 1.85, 0);
  const b2 = malla(uvEnMetros(new THREE.BoxGeometry(0.55, 1.35, 0.55), 1.2), matCuerpo);
  b2.position.y = -0.55;
  brazoDer.add(b2);

  if (esp === 'escorpion') {
    const cola = malla(uvEnMetros(new THREE.TorusGeometry(0.95, 0.18, 8, 16, Math.PI * 1.15), 1.2), matCuerpo);
    cola.rotation.y = Math.PI / 2;
    cola.position.set(0, 1.95, -0.78);
    const aguijon = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 8), matNucleo);
    aguijon.position.set(0, 2.88, -0.25);
    aguijon.rotation.x = Math.PI * 0.42;
    cuerpo.add(cola, aguijon);
  }

  cuerpo.add(brazoIzq, brazoDer);
  g.add(cuerpo);

  const haloMareo = new THREE.Group();
  haloMareo.position.y = 3.25;
  const matEst = new THREE.MeshBasicMaterial({ color: '#fde047' });
  for (let k = 0; k < 4; k++) {
    const est = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), matEst);
    const a = (k / 4) * Math.PI * 2;
    est.position.set(Math.cos(a) * 0.78, 0, Math.sin(a) * 0.78);
    haloMareo.add(est);
  }
  haloMareo.visible = false;
  g.add(haloMareo);

  g.userData.cuerpoJefe = cuerpo;
  g.userData.cabezaJefe = cabeza;
  g.userData.brazoIzq = brazoIzq;
  g.userData.brazoDer = brazoDer;
  g.userData.haloMareoJefe = haloMareo;
  g.userData.matNucleoJefe = matNucleo;
  g.userData.colorNucleoBase = colorNucleo;
  return g;
});

function crearTexturaAguaTobogan(esLava) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = esLava ? '#c2410c' : '#0284c7';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 42; i++) {
    const x = (i * 47) % 256;
    const y = (i * 83) % 256;
    const len = 36 + (i % 4) * 18;
    const grad = ctx.createLinearGradient(x, y, x, y + len);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, esLava ? 'rgba(254,215,170,0.68)' : 'rgba(224,242,254,0.68)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, 5 + (i % 3) * 3, len);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 4.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

registrarDibujo('canal_tobogan_agua', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const pts = Array.isArray(p.puntos) ? p.puntos : [];
  if (pts.length < 2) return g;
  const semiAncho = (p.ancho || 7.4) * 0.5;
  const esLava = !!p.esLava;
  const texAgua = crearTexturaAguaTobogan(esLava);
  const matAgua = new THREE.MeshStandardMaterial({
    map: texAgua,
    color: esLava ? '#fb923c' : '#38bdf8',
    emissive: esLava ? '#ea580c' : '#0369a1',
    emissiveIntensity: esLava ? 0.55 : 0.25,
    roughness: 0.14,
    metalness: 0.18,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide
  });
  const matBorde = mat(esLava ? '#57534e' : '#0ea5e9', {
    roughness: 0.3,
    metalness: 0.2,
    transparent: !esLava,
    opacity: esLava ? 1.0 : 0.85
  });

  const pos = [];
  const uvs = [];
  const idx = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z, tx, tz] = pts[i];
    const nx = -tz;
    const nz = tx;
    const vCoord = i / (pts.length - 1);
    pos.push(x - nx * semiAncho, y + 0.08, z - nz * semiAncho);
    uvs.push(0, vCoord * 4);
    pos.push(x + nx * semiAncho, y + 0.08, z + nz * semiAncho);
    uvs.push(1, vCoord * 4);
    if (i < pts.length - 1) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geoAgua = new THREE.BufferGeometry();
  geoAgua.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geoAgua.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geoAgua.setIndex(idx);
  geoAgua.computeVertexNormals();
  const lamina = new THREE.Mesh(geoAgua, matAgua);
  lamina.receiveShadow = true;
  g.add(lamina);

  // Barandillas / pretiles curvos laterales que enmarcan el canal acuático
  for (const sg of [-1, 1]) {
    const curvePts = pts.map(([x, y, z, tx, tz]) =>
      new THREE.Vector3(x + sg * (-tz) * (semiAncho + 0.18), y + 0.42, z + sg * tx * (semiAncho + 0.18))
    );
    const bar = malla(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 28, 0.24, 8, false), matBorde);
    g.add(bar);
  }

  g.userData.animar = (_reloj, dt) => {
    texAgua.offset.y -= dt * 1.85;
  };
  return g;
});

registrarDibujo('corriente_termica', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const r = p.radio || 2.3;
  const alto = p.alto || 8.5;
  const col = p.color || '#fde68a';

  const base = malla(
    uvEnMetros(new THREE.TorusGeometry(r * 0.92, 0.26, 8, 22).rotateX(Math.PI / 2), 1.4),
    matPolyHaven('islote_desierto', '#b45309')
  );
  base.position.y = 0.16;
  const disco = new THREE.Mesh(
    new THREE.CircleGeometry(r * 0.82, 18).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, depthWrite: false })
  );
  disco.position.y = 0.08;
  const columna = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.92, r * 0.72, alto, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
  );
  columna.position.y = alto * 0.5;
  g.add(base, disco, columna);

  const aros = [];
  const matAro = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.68, depthWrite: false });
  for (let k = 0; k < 4; k++) {
    const aro = new THREE.Mesh(new THREE.TorusGeometry(r * 0.76, 0.06, 6, 20).rotateX(Math.PI / 2), matAro);
    g.add(aro);
    aros.push({ mesh: aro, fase: k / 4 });
  }
  g.userData.animar = (reloj) => {
    for (const a of aros) {
      const f = (reloj * 0.65 + a.fase) % 1;
      a.mesh.position.y = 0.35 + f * (alto - 0.5);
      const escA = 0.78 + Math.sin(f * Math.PI) * 0.28;
      a.mesh.scale.set(escA, 1, escA);
      a.mesh.rotation.y = reloj * 1.8 + a.fase * 6;
    }
  };
  return g;
});

registrarDibujo('tirolina', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const dx = p.dx || 0;
  const dy = p.dy || -2;
  const dz = p.dz || 18;
  const matMadera = matPolyHaven('madera', '#8b5e3c');
  const matHierro = mat('#334155', { roughness: 0.3, metalness: 0.85 });
  const matLuz = mat('#facc15', { emissive: '#eab308', emissiveIntensity: 0.9, roughness: 0.2 });

  const hPoste = 2.6;
  const crearPoste = (px, py, pz, conLuz) => {
    const pg = new THREE.Group();
    pg.position.set(px, py, pz);
    const mastil = malla(uvEnMetros(new THREE.CylinderGeometry(0.14, 0.18, hPoste, 10), 1.4), matMadera);
    mastil.position.y = hPoste * 0.5;
    const tope = malla(new THREE.BoxGeometry(0.45, 0.24, 0.45), matHierro);
    tope.position.y = hPoste;
    pg.add(mastil, tope);
    if (conLuz) {
      const baliza = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), matLuz);
      baliza.position.y = hPoste + 0.26;
      pg.add(baliza);
    }
    return pg;
  };

  g.add(crearPoste(0, 0, 0, true), crearPoste(dx, dy, dz, false));

  const iniV = new THREE.Vector3(0, hPoste - 0.08, 0);
  const finV = new THREE.Vector3(dx, dy + hPoste - 0.08, dz);
  const dist = iniV.distanceTo(finV);
  const cable = malla(new THREE.CylinderGeometry(0.038, 0.038, Math.max(0.5, dist), 8), matHierro);
  cable.position.copy(iniV).lerp(finV, 0.5);
  cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), finV.clone().sub(iniV).normalize());
  g.add(cable);

  // Polea colgante animada que se desliza a lo largo del cable durante el uso
  const polea = new THREE.Group();
  const rueda = malla(new THREE.TorusGeometry(0.16, 0.045, 8, 16), mat('#f59e0b', { metalness: 0.7, roughness: 0.25 }));
  const manillar = malla(new THREE.BoxGeometry(0.75, 0.08, 0.08), matHierro);
  manillar.position.y = -0.35;
  const gancho = malla(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 8), matHierro);
  gancho.position.y = -0.18;
  polea.add(rueda, gancho, manillar);
  polea.position.copy(iniV);
  g.add(polea);

  g.userData.poleaTirolina = polea;
  g.userData.iniTirolina = iniV;
  g.userData.finTirolina = finV;
  return g;
});

registrarDibujo('zona_viento', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const ancho = p.ancho || 11;
  const largo = p.largo || 12;
  const alto = p.alto || 7.5;
  const col = p.color || '#bae6fd';
  const dirLen = Math.hypot(p.dirX || 0, p.dirZ || 0) || 1;
  const dirW = new THREE.Vector3((p.dirX || 1) / dirLen, 0, (p.dirZ || 0) / dirLen);
  const rotLocal = -((el.rotY || 0) * DEG);
  dirW.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotLocal);
  const yawDir = Math.atan2(dirW.x, dirW.z);

  const grpDir = new THREE.Group();
  grpDir.rotation.y = yawDir;
  g.add(grpDir);

  const matLinea = new THREE.MeshBasicMaterial({
    color: col, transparent: true, opacity: 0.52, depthWrite: false
  });
  const lineas = [];
  for (let i = 0; i < 12; i++) {
    const linea = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.6 + (i % 3) * 0.9), matLinea);
    const lx = ((i % 4) - 1.5) * (ancho * 0.22);
    const ly = 0.8 + (i % 5) * (alto * 0.16);
    const lz = -largo * 0.4 + ((i * 2.1) % (largo * 0.8));
    linea.position.set(lx, ly, lz);
    linea.userData = { lx, ly, fase: i * 0.77, span: largo * 0.85 };
    grpDir.add(linea);
    lineas.push(linea);
  }
  g.userData.lineasViento = lineas;
  g.userData.animar = (t) => {
    for (const ln of lineas) {
      const span = ln.userData.span || 10;
      const prog = ((t * 1.15 + ln.userData.fase) % 1 + 1) % 1;
      ln.position.z = -span * 0.5 + prog * span;
      ln.position.y = ln.userData.ly + Math.sin(t * 3.5 + ln.userData.fase * 5) * 0.22;
    }
  };
  return g;
});

registrarDibujo('canon_lanzador', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const colAcento = p.esIslaSecreta ? '#f59e0b' : (p.esRetornoIsla ? '#22c55e' : '#38bdf8');
  const matMadera = matPolyHaven('madera', '#7c4a26');
  const matHierro = mat('#1e293b', { roughness: 0.28, metalness: 0.88 });
  const matOro = mat('#f59e0b', { roughness: 0.25, metalness: 0.82 });
  const matBrillo = mat(colAcento, { emissive: colAcento, emissiveIntensity: 1.05, roughness: 0.2 });

  const base = malla(uvEnMetros(new THREE.BoxGeometry(2.1, 0.45, 2.4), 1.4), matMadera);
  base.position.y = 0.225;
  g.add(base);
  for (const sx of [-0.95, 0.95]) {
    const soporte = malla(uvEnMetros(new THREE.BoxGeometry(0.24, 1.05, 1.35), 1.2), matMadera);
    soporte.position.set(sx, 0.72, 0);
    g.add(soporte);
  }

  const distH = Math.max(8, Math.hypot(p.dx || 0, p.dz || 20));
  const dy = p.dy != null ? p.dy : 2;
  const alturaArco = p.alturaArco != null ? p.alturaArco : 7.2;

  const tuberia = new THREE.Group();
  tuberia.position.y = 1.15;
  const elev = Math.atan2(dy + alturaArco * 0.55, distH);
  tuberia.rotation.x = -(Math.max(0.28, Math.min(0.88, elev)));
  const cano = malla(new THREE.CylinderGeometry(0.58, 0.72, 2.35, 16).rotateX(Math.PI / 2), matHierro);
  const anilloMid = malla(new THREE.TorusGeometry(0.68, 0.08, 8, 20), matOro);
  anilloMid.position.z = 0.25;
  const boca = malla(new THREE.TorusGeometry(0.60, 0.09, 8, 20), matOro);
  boca.position.z = 1.15;
  const auraBoca = new THREE.Mesh(new THREE.CircleGeometry(0.54, 16), matBrillo);
  auraBoca.position.z = 1.18;
  tuberia.add(cano, anilloMid, boca, auraBoca);
  g.add(tuberia);

  const aroEntrada = new THREE.Mesh(
    new THREE.TorusGeometry(1.45, 0.075, 8, 24).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: colAcento, transparent: true, opacity: 0.72 })
  );
  aroEntrada.position.y = 0.14;
  g.add(aroEntrada);

  // Guía luminosa del arco parabólico + diana en el aterrizaje lejano
  const cuentasArco = [];
  const geoCuenta = new THREE.SphereGeometry(0.22, 10, 8);
  const matCuenta = new THREE.MeshBasicMaterial({ color: colAcento, transparent: true, opacity: 0.78 });
  for (let k = 1; k <= 7; k++) {
    const f = k / 8;
    const mC = new THREE.Mesh(geoCuenta, matCuenta);
    mC.position.set(0, 1.15 + dy * f + Math.sin(f * Math.PI) * alturaArco, distH * f);
    mC.userData.fase = f;
    cuentasArco.push(mC);
    g.add(mC);
  }

  const diana = new THREE.Group();
  diana.position.set(0, dy - 0.18, distH);
  const anilloExt = new THREE.Mesh(
    new THREE.RingGeometry(1.55, 1.95, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: colAcento, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
  );
  const anilloInt = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 1.05, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  anilloInt.position.y = 0.02;
  diana.add(anilloExt, anilloInt);
  g.add(diana);

  g.userData.animar = (t) => {
    const s = 1 + Math.sin(t * 4.2) * 0.07;
    aroEntrada.scale.set(s, 1, s);
    diana.scale.setScalar(1 + Math.sin(t * 3.6) * 0.06);
    for (const mC of cuentasArco) {
      const pAnim = 0.75 + Math.max(0, Math.sin(t * 5.0 - mC.userData.fase * 6.5)) * 0.7;
      mC.scale.setScalar(pAnim);
    }
  };
  return g;
});

registrarDibujo('portal_atajo', (el) => {
  const g = new THREE.Group();
  const p = el.props || {};
  const col = p.color || '#a855f7';
  const matPiedra = matPolyHaven('piedra', '#64748b');
  const matLuz = mat(col, { emissive: col, emissiveIntensity: 1.05, roughness: 0.2 });

  const base = malla(uvEnMetros(new THREE.CylinderGeometry(1.65, 1.85, 0.26, 16), 1.6), matPiedra);
  base.position.y = 0.13;
  g.add(base);

  const marco = malla(new THREE.TorusGeometry(1.38, 0.16, 10, 24), matPiedra);
  marco.position.y = 1.62;
  const aroLuz = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.07, 8, 24), matLuz);
  aroLuz.position.y = 1.62;
  const vortex = new THREE.Mesh(
    new THREE.CircleGeometry(1.12, 24),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
  );
  vortex.position.y = 1.62;
  g.add(marco, aroLuz, vortex);

  g.userData.vortexPortal = vortex;
  g.userData.animar = (t) => {
    aroLuz.rotation.z = t * 1.4;
    const sc = 0.94 + Math.sin(t * 4.5) * 0.06;
    vortex.scale.setScalar(sc);
  };
  return g;
});

registrarDibujo('llave_cofre', () => {
  const g = new THREE.Group();
  const piv = new THREE.Group();
  const matOro = mat('#fde047', { emissive: '#f59e0b', emissiveIntensity: 0.65, roughness: 0.18, metalness: 0.85 });
  const anillo = malla(new THREE.TorusGeometry(0.28, 0.06, 8, 18), matOro);
  anillo.position.y = 0.42;
  const tallo = malla(new THREE.CylinderGeometry(0.055, 0.055, 0.68, 10), matOro);
  tallo.position.y = -0.05;
  const diente1 = malla(new THREE.BoxGeometry(0.22, 0.07, 0.07), matOro);
  diente1.position.set(0.12, -0.32, 0);
  const diente2 = malla(new THREE.BoxGeometry(0.16, 0.07, 0.07), matOro);
  diente2.position.set(0.10, -0.18, 0);
  piv.add(anillo, tallo, diente1, diente2);
  piv.position.y = 1.0;
  piv.userData.girar = true;
  piv.userData.flotar = true;
  piv.userData.baseY = 1.0;
  g.add(piv);
  return g;
});

registrarDibujo('cofre_tesoro', () => {
  const g = new THREE.Group();
  const matMadera = matPolyHaven('madera', '#d4a574');
  const matHierro = mat('#64748b', { roughness: 0.3, metalness: 0.8 });
  const matOro = mat('#facc15', { emissive: '#eab308', emissiveIntensity: 0.85, roughness: 0.18, metalness: 0.85 });

  const caja = malla(uvEnMetros(new THREE.BoxGeometry(1.55, 0.78, 1.05), 1.4), matMadera);
  caja.position.y = 0.39;
  for (const sx of [-0.58, 0.58]) {
    const banda = malla(new THREE.BoxGeometry(0.12, 0.80, 1.08), matHierro);
    banda.position.set(sx, 0.40, 0);
    g.add(banda);
  }
  const ribete = malla(new THREE.BoxGeometry(1.59, 0.09, 1.09), matOro);
  ribete.position.y = 0.76;
  const cerradura = malla(new THREE.BoxGeometry(0.28, 0.30, 0.12), matOro);
  cerradura.position.set(0, 0.64, 0.54);

  const brillo = new THREE.Mesh(
    new THREE.BoxGeometry(1.28, 0.16, 0.78),
    mat('#fef08a', { emissive: '#f59e0b', emissiveIntensity: 1.2, roughness: 0.2 })
  );
  brillo.position.y = 0.76;
  brillo.visible = false;

  const tapa = new THREE.Group();
  tapa.position.set(0, 0.78, -0.52);
  const tapaArco = malla(
    uvEnMetros(new THREE.CylinderGeometry(0.525, 0.525, 1.55, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), 1.4),
    matMadera
  );
  tapaArco.position.set(0, 0, 0.52);
  tapa.add(tapaArco);

  g.add(caja, ribete, cerradura, brillo, tapa);
  g.userData.tapaCofre = tapa;
  g.userData.brilloCofre = brillo;
  return g;
});

registrarDibujo('luz', (el, ctx) => {
  const g = new THREE.Group(), p = el.props;
  const bombilla = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: p.color }));
  bombilla.position.y = 3;
  const poste = malla(new THREE.CylinderGeometry(0.07, 0.1, 3, 8), mat('#333333')); poste.position.y = 1.5;
  const luz = new THREE.PointLight(p.color, p.intensidad, p.alcance, 2); luz.position.y = 3;
  g.add(bombilla, poste, luz); void ctx; return g;
});
registrarDibujo('cartel', (el) => {
  const g = new THREE.Group();
  const poste = malla(new THREE.BoxGeometry(0.25, 2.6, 0.25), mat('#5a3d22')); poste.position.y = 1.3;
  const tabla = malla(new THREE.BoxGeometry(2.6, 1.3, 0.12), [mat(el.props.color), mat(el.props.color), mat(el.props.color), mat(el.props.color),
    new THREE.MeshStandardMaterial({ map: texturaTexto(el.props.texto || '', el.props.color) }), new THREE.MeshStandardMaterial({ map: texturaTexto(el.props.texto || '', el.props.color) })]);
  tabla.position.y = 2.5;
  g.add(poste, tabla); return g;
});
registrarDibujo('camara', (el, ctx) => {
  const g = new THREE.Group();
  if (!ctx.editor) return g;
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.6, 4).rotateX(-Math.PI / 2), mat('#222', { emissive: '#3498db', emissiveIntensity: 0.6 }));
  c.position.y = el.props.altura; c.rotation.x = el.props.inclinacion * DEG;
  const palo = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, el.props.altura, 4), new THREE.MeshBasicMaterial({ color: '#3498db' })); palo.position.y = el.props.altura / 2;
  g.add(c, palo); return g;
});

// Modelos GLB (importados o de la biblioteca del Creador RPG)
function marcadorFalta(texto) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), new THREE.MeshStandardMaterial({ color: '#c0392b', wireframe: true }));
  m.position.y = 0.75; g.add(m);
  const et = crearEtiqueta(texto, { alto: 0.8 }); et.position.y = 2.2; g.add(et);
  return g;
}
function dibujarModelo(el, ctx, ruta, altura) {
  const g = new THREE.Group();
  if (!ruta) { g.add(marcadorFalta('Sin modelo')); return g; }
  const temporal = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#888', wireframe: true }));
  temporal.position.y = 0.5; temporal.scale.setScalar(Math.max(1, altura || 2)); g.add(temporal);
  ctx.cargarModelo(ruta).then(res => {
    g.remove(temporal);
    if (!res) { g.add(marcadorFalta('No se pudo cargar')); return; }
    const obj = SkeletonUtils.clone(res.escena);
    // base en y = 0, centrado en x/z y, si se pide, escalado a una altura
    const caja = new THREE.Box3().setFromObject(obj), tam = caja.getSize(new THREE.Vector3());
    const s = altura > 0 && tam.y > 0 ? altura / tam.y : 1;
    obj.scale.multiplyScalar(s);
    const c = caja.getCenter(new THREE.Vector3());
    obj.position.set(-c.x * s, -caja.min.y * s, -c.z * s);
    obj.traverse(o => { if (o.isMesh) { o.castShadow = el.props.sombras !== false; o.receiveShadow = true; } });
    g.add(obj);
    if (res.animaciones && res.animaciones.length) ctx.animar(obj, res.animaciones);
    ctx.alCambiar();
  });
  return g;
}
// Puentes: el .glb tal cual (cruza a lo largo de su X), estirado al largo y al ancho de la calzada
registrarDibujo('puente', (el, ctx) => {
  const def = E.PUENTES[el.props.modelo] || E.PUENTES.romano;
  const g = new THREE.Group();
  const sx = (el.props.largo || def.vano) / def.vano, sz = (el.props.ancho || def.calzada) / def.calzada;
  const tmp = new THREE.Mesh(new THREE.BoxGeometry(def.vano * sx, def.centro, def.calzada * sz), new THREE.MeshBasicMaterial({ color: '#888', wireframe: true }));
  tmp.position.y = def.centro / 2; g.add(tmp);
  ctx.cargarModelo(def.archivo).then(res => {
    g.remove(tmp);
    if (!res) { g.add(marcadorFalta('No se pudo cargar el puente')); return; }
    const obj = SkeletonUtils.clone(res.escena);
    obj.scale.set(sx, 1, sz);
    obj.traverse(o => { if (o.isMesh) { o.castShadow = !!(ctx && ctx.escena && ctx.escena.o && ctx.escena.o.calidad === 'alta'); o.receiveShadow = true; } });
    g.add(obj);
    ctx.alCambiar();
  });
  return g;
});
// Edificios de esta app (glb/edificios/) con su altura real: se usa si el elemento no pide otra
export const EDIFICIOS = [
  { ruta: (globalThis.MUNDOS_ASSETS || 'vendor/mundos/') + 'glb/edificios/iglesia_granada_moguer.glb', nombre: 'Iglesia de la Granada (Moguer) · torre de 48 m', alto: 48 }
];
registrarDibujo('glb', (el, ctx) => dibujarModelo(el, ctx, el.props.modelo, el.props.alturaObjetivo || (EDIFICIOS.find(e => e.ruta === el.props.modelo) || {}).alto || 0));
registrarDibujo('enemigo', (el, ctx) => {
  const g = dibujarModelo(el, ctx, el.props.modelo, el.props.alturaObjetivo || 2.4);
  if (ctx.editor || ctx.etiquetas) { const et = crearEtiqueta((el.nombre || 'Enemigo') + ' · Nv ' + el.props.nivel, { alto: 0.9 }); et.position.y = (el.props.alturaObjetivo || 2.4) + 1; g.add(et); }
  return g;
});

// RPG: maqueta del pueblo (casas y muralla a partir de su configuración del Creador de Pueblos)
const PALETAS_PUEBLO = {
  andaluz: ['#f5f2ea', '#b4532a'], l2_fantasy: ['#d9cdb4', '#8b3a2f'], european: ['#e8dcc6', '#9c4a30'], fortified: ['#b8ad9c', '#5d4a3a'], trade: ['#e6d2a8', '#a4532d'],
  dwarven: ['#8f8577', '#4b4038'], elven: ['#e9efe0', '#3f7a5a'], desert: ['#e3c99a', '#c9a46a'], nordic: ['#8a6a4a', '#3e4a52'], oriental: ['#e7dcc8', '#7a2a2a'], swamp: ['#7a6a52', '#4a5a3a']
};
registrarDibujo('pueblo', (el, ctx) => {
  const cfg = el.props.cfg || E.cfgPuebloPorDefecto(1, 3), R = el.props.radio, esc = ctx.esc;
  const g = new THREE.Group(); g.userData.sinEscala = true;
  const [pared, tejado] = PALETAS_PUEBLO[cfg.style] || PALETAS_PUEBLO.european;
  const rng = E.crearAzar(cfg.seed || 1);
  const yLocal = (x, z) => E.alturaEn(esc, el.x + x, el.z + z) - ctx.baseY;
  // Suelo de la plaza y calles principales
  const suelo = new THREE.CircleGeometry(R * 0.2, 40).rotateX(-Math.PI / 2);
  const ps = suelo.attributes.position;
  for (let k = 0; k < ps.count; k++) ps.setY(k, yLocal(ps.getX(k), ps.getZ(k)) + 0.08);
  const mSuelo = malla(pintarGeo(suelo, '#b3a48e', 0.05), MAT_VC_SUAVE, false); mSuelo.userData.maqueta = true; g.add(mSuelo);
  const geos = [];
  const rot = (cfg.rotation || 0) * DEG;
  // calles: las 4 principales y, hasta el borde del terreno del pueblo, las de salida hacia los caminos
  const calles = [0, 1, 2, 3].map(s => ({ a: rot + s * Math.PI / 2, largo: R * 0.95 }));
  for (const ex of (cfg.exits || [])) calles.push({ a: rot + ex.angle * DEG, largo: E.mitadTerrenoPueblo(cfg) / Math.max(Math.abs(Math.cos(ex.angle * DEG)), Math.abs(Math.sin(ex.angle * DEG))) });
  calles.forEach((cl, s) => {
    const a = cl.a, ancho = cfg.roadWidth || 7, n = Math.ceil(cl.largo / 4);
    const calle = new THREE.PlaneGeometry(ancho, cl.largo, 1, n).rotateX(-Math.PI / 2);
    calle.translate(0, 0, cl.largo / 2); calle.rotateY(-a + Math.PI / 2);
    const pc = calle.attributes.position;
    for (let k = 0; k < pc.count; k++) pc.setY(k, yLocal(pc.getX(k), pc.getZ(k)) + 0.07);
    geos.push(pintarGeo(calle, '#9c8f7c', 0.05, s));
  });
  // Casas en anillos, sin pisar las calles
  const nCasas = Math.round((cfg.size || 3) * 9 * (cfg.houseDensity || 80) / 80);
  // sin casas en los solares de los edificios del escenario (la iglesia…)
  const solares = reservasDePueblo(esc, el, E.dentroTerrenoPueblo).pols;
  const enSolar = (x, z) => solares.some(P => { let d = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) d = !d; } return d; });
  const casas = [];
  for (let k = 0; k < nCasas * 6 && casas.length < nCasas; k++) {
    const a = rng.next() * Math.PI * 2, d = R * (0.24 + rng.next() * 0.58);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    // distancia a las calles (4 rectas desde el centro)
    let lejos = true;
    for (let s = 0; s < 4; s++) { const b = rot + s * Math.PI / 2; const dist = Math.abs(-Math.sin(b) * x + Math.cos(b) * z); const proy = Math.cos(b) * x + Math.sin(b) * z; if (proy > 0 && dist < (cfg.roadWidth || 7) / 2 + 5) lejos = false; }
    if (!lejos || casas.some(c => Math.hypot(c.x - x, c.z - z) < 11)) continue;
    if ([[0, 0], [6, 6], [-6, 6], [6, -6], [-6, -6]].some(([ox, oz]) => enSolar(el.x + x + ox, el.z + z + oz))) continue;
    casas.push({ x, z, w: 6 + rng.next() * 4, f: 6 + rng.next() * 3, pisos: 1 + Math.floor(rng.next() * (cfg.maxFloors || 2)), a: Math.atan2(z, x) });
  }
  for (const c of casas) {
    const h = c.pisos * 3.2, y = yLocal(c.x, c.z);
    const cuerpo = new THREE.BoxGeometry(c.w, h + 1, c.f); cuerpo.translate(0, (h + 1) / 2 - 1, 0);
    const techo = new THREE.ConeGeometry(Math.hypot(c.w, c.f) / 2 + 0.4, 3.4, 4); techo.rotateY(Math.PI / 4); techo.scale(c.w / Math.hypot(c.w, c.f) * 1.41, 1, c.f / Math.hypot(c.w, c.f) * 1.41); techo.translate(0, h + 1.7, 0);
    for (const [geo, col] of [[cuerpo, pared], [techo, tejado]]) { geo.rotateY(-c.a); geo.translate(c.x, y, c.z); geos.push(pintarGeo(geo, col, 0.12, Math.round(c.x * 13))); }
  }
  // Muralla con 4 puertas y torres
  if (cfg.hasWalls) {
    const rm = R * 0.88, segs = 48;
    for (let k = 0; k < segs; k++) {
      const a0 = k / segs * Math.PI * 2, a1 = (k + 1) / segs * Math.PI * 2, am = (a0 + a1) / 2;
      const enPuerta = [0, 1, 2, 3].some(s => { let d = Math.abs(((am - rot - s * Math.PI / 2) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI); return d < 0.07; });
      if (enPuerta) continue;
      const x0 = Math.cos(a0) * rm, z0 = Math.sin(a0) * rm, x1 = Math.cos(a1) * rm, z1 = Math.sin(a1) * rm;
      const largo = Math.hypot(x1 - x0, z1 - z0) + 0.4, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      const w = new THREE.BoxGeometry(largo, 7, 1.6); w.translate(0, 2.5, 0); w.rotateY(-Math.atan2(z1 - z0, x1 - x0)); w.translate(mx, yLocal(mx, mz), mz);
      geos.push(pintarGeo(w, '#8d8478', 0.08, k));
      if (k % 6 === 0) { const t = new THREE.CylinderGeometry(2.4, 2.6, 11, 8); t.translate(x0, yLocal(x0, z0) + 4, z0); geos.push(pintarGeo(t, '#7f776b', 0.08, k + 99)); }
    }
  }
  if (geos.length) { const mq = malla(unir(geos), MAT_VC); mq.userData.maqueta = true; g.add(mq); }
  if (ctx.editor || ctx.etiquetas) { const et = crearEtiqueta('🏘 ' + el.nombre + ' · Nv ' + (el.props.nivel || 1), { alto: Math.max(4, R * 0.06) }); et.position.y = yLocal(0, 0) + 22; g.add(et); }
  return g;
});
registrarDibujo('zona', (el, ctx) => {
  const p = el.props, g = new THREE.Group(); g.userData.sinEscala = true;
  const col = COLOR_ZONA[p.subtipo] || '#e74c3c';
  // Enemigos colocados en la zona
  const lista = (p.enemigos || []).filter(e => e && e.modelo);
  const rng = E.crearAzar(p.semilla || 1);
  let total = 0;
  for (const en of lista) {
    for (let k = 0; k < Math.min(20, en.cantidad || 1) && total < 40; k++, total++) {
      const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * p.radio * 0.75;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const m = dibujarModelo({ props: { sombras: true } }, ctx, en.modelo, en.alto || 2.4);
      m.position.set(x, E.alturaEn(ctx.esc, el.x + x, el.z + z) - ctx.baseY, z);
      m.rotation.y = rng.next() * Math.PI * 2;
      g.add(m);
    }
  }
  if (ctx.editor || ctx.etiquetas) {
    const et = crearEtiqueta('⚔ ' + el.nombre + ' · Nv ' + p.nivelMin + '–' + p.nivelMax, { alto: Math.max(3, p.radio * 0.05), fondo: 'rgba(80,10,10,0.7)' });
    et.position.y = E.alturaEn(ctx.esc, el.x, el.z) - ctx.baseY + 12; g.add(et);
  }
  g.userData.colorArea = col;
  return g;
});
registrarDibujo('mazmorra', (el, ctx) => {
  const g = new THREE.Group();
  const piedra = '#6f6a63';
  for (const s of [-1, 1]) { const p = malla(new THREE.BoxGeometry(1.6, 6, 1.6), mat(piedra)); p.position.set(s * 3, 3, 0); g.add(p); }
  const din = malla(new THREE.BoxGeometry(8.2, 1.6, 2), mat('#5d5852')); din.position.y = 6.6; g.add(din);
  const hueco = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 6), new THREE.MeshBasicMaterial({ color: '#050505' })); hueco.position.set(0, 3, -0.2); g.add(hueco);
  const fondo = malla(new THREE.BoxGeometry(9, 8, 6), mat('#57524b')); fondo.position.set(0, 3.5, -3.4); g.add(fondo);
  for (let k = 0; k < 5; k++) { const r = malla(geoRoca(k), mat('#6a655d', { vertexColors: true, flatShading: true })); r.scale.setScalar(1.5 + (k % 3)); r.position.set(-5 + k * 2.5, 0, -6 - (k % 2) * 2); g.add(r); }
  if (ctx.editor || ctx.etiquetas) { const et = crearEtiqueta('🕳 ' + el.nombre + ' · Nv ' + el.props.nivel, { alto: 2.4 }); et.position.y = 10; g.add(et); }
  return g;
});

// ---------------------------------------------------------------------------
// Vallas y barreras a lado y lado de los caminos (por instancias; las piezas largas van de un poste al siguiente)
// ---------------------------------------------------------------------------
const BLANCO = new THREE.Color(1, 1, 1);
function texturaRayas(c1, c2, n) {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8;
  const ctx = cv.getContext('2d');
  for (let k = 0; k < n * 2; k++) { ctx.fillStyle = k % 2 ? c2 : c1; ctx.fillRect(k * 64 / (n * 2), 0, 64 / (n * 2) + 1, 8); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Material con una foto de la biblioteca del Creador de Pueblos (assets/texturas, js/texturas-lib.js)
const cacheFotos = new Map();
function matFoto(id, color, extra) {
  const k = id + color + JSON.stringify(extra || {});
  if (cacheFotos.has(k)) return cacheFotos.get(k);
  const T = window.TexturasLib;
  let map = T ? T.textura(THREE, id) : null;
  if (!map) { // grupos que no están en el catálogo de TexturasLib (setos, hierba): se cargan por su ruta
    map = new THREE.TextureLoader().load((globalThis.MUNDOS_ASSETS || 'vendor/mundos/') + 'assets/texturas/' + id + '.jpg');
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  }
  const m = new THREE.MeshStandardMaterial(Object.assign({ color: map ? color : '#9a8a78', map, roughness: 0.9 }, extra || {}));
  cacheFotos.set(k, m);
  return m;
}
const cachePiezas = {};
const pieza = (id, crear) => () => cachePiezas[id] || (cachePiezas[id] = crear());
const PIEZAS = {
  poste_madera: pieza('poste_madera', () => ({ geo: new THREE.BoxGeometry(0.14, 1.15, 0.14).translate(0, 0.5, 0), mat: matFoto('madera/t01', '#c9b49a') })),
  riel_madera: pieza('riel_madera', () => ({ geo: new THREE.BoxGeometry(1, 0.11, 0.05), mat: matFoto('madera/t07', '#d8c6ae') })),
  poste_metal: pieza('poste_metal', () => ({ geo: new THREE.BoxGeometry(0.1, 0.8, 0.12).translate(0, 0.3, 0), mat: mat('#9aa1a8', { metalness: 0.15, roughness: 0.55 }) })),
  bionda: pieza('bionda', () => ({ geo: new THREE.BoxGeometry(1, 0.32, 0.07), mat: mat('#d3d8de', { metalness: 0.2, roughness: 0.35 }) })),
  neumatico: pieza('neumatico', () => ({ geo: new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14).translate(0, 0.12, 0), mat: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }) })),
  muro: pieza('muro', () => {
    const f = new THREE.Shape([[-0.3, 0], [0.3, 0], [0.3, 0.08], [0.12, 0.3], [0.09, 0.9], [-0.09, 0.9], [-0.12, 0.3], [-0.3, 0.08]].map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(f, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2);
    return { geo: uvEnMetros(g, 1.5), mat: Object.assign(matFoto('piedra/t07', '#ffffff'), {}) };
  }),
  poste_cinta: pieza('poste_cinta', () => ({ geo: new THREE.CylinderGeometry(0.025, 0.03, 1.0, 6).translate(0, 0.5, 0), mat: mat('#e8e8e8'), sombra: false })),
  cinta: pieza('cinta', () => { const t = texturaRayas('#e3262b', '#ffffff', 4); return { geo: new THREE.PlaneGeometry(1, 0.08), mat: new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.6 }), sombra: false }; }),
  bala_paja: pieza('bala_paja', () => ({ geo: uvEnMetros(new THREE.BoxGeometry(1.2, 0.6, 0.6).translate(0, 0.3, 0), 0.6), mat: matFoto('hierba/t03', '#f2e2b0') })),
  cono: pieza('cono', () => ({ geo: unir([pintarGeo(new THREE.ConeGeometry(0.17, 0.5, 12).translate(0, 0.27, 0), '#f26a1b', 0), pintarGeo(new THREE.BoxGeometry(0.4, 0.03, 0.4).translate(0, 0.015, 0), '#222222', 0)]), mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }) })),
  panel_publi: pieza('panel_publi', () => ({ geo: new THREE.BoxGeometry(2.8, 0.9, 0.06).translate(0, 0.85, 0), mat: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }) })),
  seto: pieza('seto', () => ({ geo: uvEnMetros(new THREE.BoxGeometry(1, 1.3, 0.9).translate(0, 0.62, 0), 1.2), mat: matFoto('setos/t01', '#ffffff', { roughness: 1 }) })),
  muro_piedra: pieza('muro_piedra', () => ({ geo: uvEnMetros(new THREE.BoxGeometry(1, 1.0, 0.6).translate(0, 0.45, 0), 1.2), mat: matFoto('piedra/t01', '#ffffff') })),
  pata_publi: pieza('pata_publi', () => ({ geo: new THREE.BoxGeometry(0.06, 0.45, 0.4).translate(0, 0.22, 0), mat: mat('#555a60') }))
};
const COLORES_PUBLI = ['#1f6fd1', '#d62a2a', '#f2c12e', '#2c9a4b', '#ffffff', '#111111'].map(c => new THREE.Color(c));

// Recorre las barreras de un camino y añade sus piezas a «piezas» (id → [{ m: Matrix4, color }])
function colocarBarreras(esc, c, piezas) {
  const mu = E.muestrearCamino(c, 1);
  const total = mu[mu.length - 1].d;
  if (total <= 0) return;
  const enD = d => {
    if (c.cerrado) d = ((d % total) + total) % total; else d = E.clamp(d, 0, total);
    let a = 0, b = mu.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (mu[m].d < d) a = m; else b = m; }
    const t = (d - mu[a].d) / Math.max(1e-6, mu[b].d - mu[a].d);
    let dx = mu[b].x - mu[a].x, dz = mu[b].z - mu[a].z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    return { x: mu[a].x + (mu[b].x - mu[a].x) * t, z: mu[a].z + (mu[b].z - mu[a].z) * t, dx, dz };
  };
  const meter = (id, m, color) => (piezas[id] = piezas[id] || []).push({ m, color });
  const q = new THREE.Quaternion(), eje = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
  const poner = (id, p, giro, esc1, color) => meter(id, new THREE.Matrix4().compose(v.set(p.x, p.y, p.z), q.setFromAxisAngle(eje, giro), s.setScalar(esc1 || 1)), color);
  // pieza larga de a a b (a la altura h sobre el suelo), con su largo como escala en x
  const tramo = (id, a, b, h, color) => {
    const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z), largo = dir.length();
    if (largo < 0.05) return;
    meter(id, new THREE.Matrix4().compose(v.set((a.x + b.x) / 2, (a.y + b.y) / 2 + h, (a.z + b.z) / 2), new THREE.Quaternion().setFromUnitVectors(X, dir.normalize()), s.set(largo + 0.02, 1, 1)), color);
  };
  for (const b of c.barreras || []) {
    const def = (E.TIPOS_BARRERA.find(t => t[0] === b.tipo) || E.TIPOS_BARRERA[0])[2];
    let d0 = b.desde || 0, d1 = b.hasta == null ? total : b.hasta;
    if (d1 < d0) { if (!c.cerrado) continue; d1 += total; }
    const n = Math.max(1, Math.round((d1 - d0) / def.paso));
    const lados = b.lado === 'izq' ? [1] : b.lado === 'der' ? [-1] : [1, -1];
    for (const lado of lados) {
      const off = lado * (c.ancho / 2 + (b.separacion == null ? 1 : b.separacion));
      const pts = [];
      for (let k = 0; k <= n; k++) {
        const p = enD(d0 + (d1 - d0) * k / n);
        const x = p.x - p.dz * off, z = p.z + p.dx * off;
        pts.push({ x, z, y: E.alturaEn(esc, x, z), giro: Math.atan2(p.dx, p.dz) });
      }
      const rnd = E.mulberry32(E.hashTexto(c.id + b.tipo + lado + d0));
      const pueblos = esc.elementos.filter(e => e.tipo === 'pueblo' && e.props.cfg);
      const enPueblo = p => pueblos.some(pu => E.dentroTerrenoPueblo(pu, p.x, p.z, -2));
      pts.forEach((p, k) => {
        if (enPueblo(p)) return; // dentro del pueblo mandan sus calles
        let sig = pts[k + 1];
        if (sig && enPueblo(sig)) sig = null;
        switch (b.tipo) {
          case 'valla_madera': poner('poste_madera', p, p.giro); if (sig) { tramo('riel_madera', p, sig, 0.45); tramo('riel_madera', p, sig, 0.9); } break;
          case 'guardarrail': poner('poste_metal', p, p.giro); if (sig) tramo('bionda', p, sig, 0.55); break;
          case 'muro': if (sig) tramo('muro', p, sig, 0, new THREE.Color(k % 2 ? '#c9c4ba' : '#bdb7ac')); break;
          case 'cinta': poner('poste_cinta', p, p.giro); if (sig) tramo('cinta', p, sig, 0.92); break;
          case 'seto': if (sig) tramo('seto', p, sig, 0, new THREE.Color().setHSL(0.3, 0.2, 0.85 + rnd() * 0.15)); break;
          case 'muro_piedra': if (sig) tramo('muro_piedra', p, sig, 0); break;
          case 'neumaticos': {
            const col = k % 2 ? new THREE.Color('#1c1c1c') : (k % 4 === 0 ? new THREE.Color('#e9e9e9') : new THREE.Color('#c62828'));
            for (let h = 0; h < 3; h++) poner('neumatico', { x: p.x, y: p.y + h * 0.24, z: p.z }, rnd() * 6, 1, h === 2 ? col : new THREE.Color('#1c1c1c'));
            break;
          }
          case 'balas_paja': if (k < pts.length - 1 || pts.length === 1) poner('bala_paja', p, p.giro + Math.PI / 2 + (rnd() - 0.5) * 0.1); break;
          case 'conos': poner('cono', p, rnd() * 6); break;
          case 'valla_publi': if (k < pts.length - 1 || pts.length === 1) {
            const giro = p.giro + Math.PI / 2;
            poner('panel_publi', p, giro, 1, COLORES_PUBLI[Math.floor(rnd() * COLORES_PUBLI.length)]);
            for (const sx of [-1.1, 1.1]) poner('pata_publi', { x: p.x + Math.cos(giro) * sx, y: p.y, z: p.z - Math.sin(giro) * sx }, giro);
          } break;
        }
      });
    }
  }
}

// ---------------------------------------------------------------------------
// La escena
// ---------------------------------------------------------------------------
export class Escena3D {
  // opts: { scene, renderer, editor, calidad: 'baja'|'media'|'alta', cargarModeloLocal(id) → Promise<ArrayBuffer>, alCambiar() }
  constructor(opts) {
    this.o = Object.assign({ editor: false, calidad: 'media', etiquetas: true, mostrarAreas: true }, opts);
    this.scene = opts.scene;
    this.renderer = opts.renderer;
    this.raiz = new THREE.Group(); this.scene.add(this.raiz);
    this.gTerreno = new THREE.Group(); this.gCaminos = new THREE.Group(); this.gElementos = new THREE.Group(); this.gAreas = new THREE.Group();
    this.gBarreras = new THREE.Group(); this.gBarreras.name = 'barreras';
    this.raiz.add(this.gTerreno, this.gCaminos, this.gElementos, this.gAreas, this.gBarreras);
    this.objetos = new Map(); // id → Object3D
    this.modelos = new Map(); // ruta → Promise<{ escena, animaciones }>
    this.mezcladores = [];
    this.reloj = 0;
    this._muestrasCaminos = null;
    this.loader = new GLTFLoader();
    const draco = new DRACOLoader(); draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.186.1/examples/jsm/libs/draco/gltf/');
    this.loader.setDRACOLoader(draco); this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.vegetacion = new Vegetacion({ renderer: this.renderer, loader: this.loader, calidad: this.o.calidad, especies: E.ARBOLES_GLB });
    this.raiz.add(this.vegetacion.grupo);
    this.tiempoAgua = { value: 0 };
    this.matsAgua = [];
    this.entornoAgua = new EntornoAgua(this.renderer);
    setPBRRocas(true);
    this.pradera = new Pradera({ renderer: this.renderer, calidad: this.o.calidad, sombras: this.o.calidad === 'alta' });
    this.raiz.add(this.pradera.grupo);
    // Texturas reales del suelo y de los caminos: mientras cargan se ven los colores planos. Si la gráfica no puede
    // con su shader, se vuelve a los colores planos y se avisa (con el error, para poder arreglarlo).
    const r0 = this.renderer;
    const antes = r0.debug.onShaderError;
    r0.debug.onShaderError = (gl, prog, vs, fs) => {
      const log = (gl.getProgramInfoLog(prog) || '') + ' ' + (gl.getShaderInfoLog(fs) || '') + ' ' + (gl.getShaderInfoLog(vs) || '');
      console.error('Error de shader:', log);
      const src = gl.getShaderSource(fs) || '';
      if (/muestraCapa/.test(src) && this.suelos) this.desactivarSuelos('La gráfica de este dispositivo no admite las texturas del suelo; se usan colores planos. (' + log.trim().slice(0, 160) + ')');
      else if (typeof antes === 'function') antes(gl, prog, vs, fs);
    };
    const tactil = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    if (this.o.texturasSuelo !== false) cargarSuelos(this.o.calidad === 'baja' || tactil ? 256 : 512).then(s => {
      if (this._sinSuelos) return;
      this.suelos = s;
      if (this.esc) { this.construirTerreno(); this.construirCaminos(); }
    }).catch(e => this.o.alAviso && this.o.alAviso('No se pudieron cargar las texturas del suelo: ' + e.message));
    this._crearAmbiente();
    this.texSuelo = texturaRuido(256, 200, 55, 11);
  }

  desactivarSuelos(motivo) {
    if (this._sinSuelos) return;
    this._sinSuelos = true; this.suelos = null; this._matCamino = null;
    setTimeout(() => { if (this.esc) { this.construirTerreno(); this.construirCaminos(); } }, 0);
    if (motivo && this.o.alAviso) this.o.alAviso(motivo);
  }

  // --- Cielo, sol dinámico Hora Dorada y niebla ---
  _crearAmbiente() {
    this.cielo = new Sky(); this.cielo.scale.setScalar(10000);
    const u = this.cielo.material.uniforms;
    u.turbidity.value = 3.2; u.rayleigh.value = 1.35; u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.84;
    this.scene.add(this.cielo);
    this.cieloFoto = new CieloFoto(this.o.rutaCielos);
    this.cieloFoto.malla.visible = false;
    this.scene.add(this.cieloFoto.malla);
    this.cieloDinamico = new CieloDinamico({ brillo: 2.15 });
    this.cieloDinamico.malla.visible = false;
    this.scene.add(this.cieloDinamico.malla);
    this.luzRebote = crearLuzRebote();
    this.luzRebote.intensity = 0;
    this.scene.add(this.luzRebote, this.luzRebote.target);
    this.atmosferaVol = crearAtmosferaVolumetrica(580);
    this.atmosferaVol.visible = false;
    this.scene.add(this.atmosferaVol);
    this.modoCielo = 'foto';
    this.uDirSolAgua = { value: new THREE.Vector3(0.45, 0.38, 0.55).normalize() };
    this.uColorSolAgua = { value: new THREE.Color('#ffd394') };
    this.uColorCieloRefAgua = { value: new THREE.Color('#ffdcb8') };
    this.sol = new THREE.DirectionalLight('#ffe4ba', 2.65);
    this.sol.castShadow = this.o.calidad !== 'baja';
    const sm = this.o.calidad === 'alta' ? 4096 : 2048;
    this.sol.shadow.mapSize.set(sm, sm);
    this.sol.shadow.bias = -0.00025; this.sol.shadow.normalBias = 0.35; this.sol.shadow.radius = 3.2;
    this.scene.add(this.sol, this.sol.target);
    this.csm = new SistemaSombrasCascada(this.scene, this.sol, {
      activo: false,
      sombras: this.o.calidad !== 'baja',
      perfil: 'equilibrado',
      calidad: this.o.calidad
    });
    this.csm.sol1.visible = false;
    this.csm.sol2.visible = false;
    // Luz suave de contra/relleno atmosférico opuesta al sol para modelar volúmenes en Hora Dorada
    this.contraLuz = new THREE.DirectionalLight('#9ec5ff', 0.42);
    this.contraLuz.castShadow = false;
    this.scene.add(this.contraLuz);
    this.hemi = new THREE.HemisphereLight('#ffe6c7', '#5a6072', 0.95);
    this.scene.add(this.hemi);
    this._colorNiebla = new THREE.Color('#decab8');
    this._niebla = 0.35;
    this.scene.fog = new THREE.Fog('#decab8', 300, 3000);
    this.foco = new THREE.Vector3();
    this.post = null;
    this._profCueva = 0;
    this._habiaOclusionCueva = false;
    this._lucesDinamicasSucias = true;
  }
  setHora(h, guardarBase = true) {
    if (guardarBase) this.horaBase = h;
    this.hora = h;
    const usarDin = !!(this.esc && this.esc.ambiente && this.esc.ambiente.cieloDinamico);
    const t = (h - 6) / 12; // 0 amanecer, 0.5 mediodía, 1 anochecer
    const elev = Math.sin(t * Math.PI) * 70; // grados
    const azim = 30 + (t - 0.5) * 160;
    const dia = THREE.MathUtils.clamp((elev + 6) / 20, 0, 1);
    const ocaso = THREE.MathUtils.clamp(1 - Math.abs(elev - 4) / 14, 0, 1) * dia;
    const dorada = THREE.MathUtils.clamp(1 - Math.abs(elev - 22) / 24, 0, 1) * dia;
    const sunBase = new THREE.Vector3().setFromSphericalCoords(1, (90 - Math.max(elev, -10)) * DEG, azim * DEG);
    const sun = direccionSolRasante(sunBase, usarDin);
    this.cielo.material.uniforms.sunPosition.value.copy(sun);
    this.dirSol = sun.clone();
    const bioma = this.esc && this.esc.terreno && this.esc.terreno.bioma;
    const esVolcan = bioma === 'volcanico';
    const esAurora = bioma === 'aurora';
    this.sol.intensity = (0.2 + 2.75 * dia + 0.22 * dorada) * (esVolcan ? 1.18 : 1);
    this.sol.color.set('#fff2dc')
      .lerp(new THREE.Color('#ffbe73'), dorada * 0.72)
      .lerp(new THREE.Color('#ff8e47'), ocaso * 0.85);
    if (esVolcan) this.sol.color.lerp(new THREE.Color('#ffdca8'), 0.35);
    if (dia < 0.05) this.sol.color.set('#8fa6d8');
    if (esAurora && dia < 0.25) {
      this.sol.intensity = 1.48;
      this.sol.color.set('#bae6fd');
    }
    this._baseSolColor = this.sol.color.clone();
    this._baseSolInt = this.sol.intensity;
    if (this.csm) {
      this.csm.configurar({ activo: usarDin, sombras: this.o.calidad !== 'baja', perfil: 'equilibrado', calidad: this.o.calidad });
      this.csm.aplicarLuz(this._baseSolColor, this._baseSolInt);
      this.csm.sol1.visible = !!this.csm.sol1.castShadow;
      this.csm.sol2.visible = !!this.csm.sol2.castShadow;
    }
    if (this.contraLuz) {
      this.contraLuz.visible = !usarDin;
      this.contraLuz.position.set(-sun.x * 80, Math.max(24, sun.y * 55 + 22), -sun.z * 80);
      this.contraLuz.intensity = (0.14 + 0.34 * dia) * (esVolcan ? 1.25 : 1);
      this.contraLuz.color.set(esVolcan ? '#ffb482' : '#9cc4ff').lerp(new THREE.Color('#ffd3a8'), dorada * 0.35);
      if (esAurora && dia < 0.25) {
        this.contraLuz.intensity = 0.65;
        this.contraLuz.color.set('#34d399');
      }
    }
    this.hemi.intensity = (0.24 + 0.84 * dia) * (esVolcan ? 1.42 : 1);
    this.vegetacion.setLuz(0.16 + 0.86 * dia);
    if (esAurora && dia < 0.25) {
      this.hemi.intensity = 1.08;
      this.vegetacion.setLuz(0.76);
    }
    this._baseHemiInt = this.hemi.intensity;
    if (this.pradera && this.pradera.setSol) this.pradera.setSol(sun, esAurora ? Math.max(dia, 0.55) : dia);
    if (guardarBase || this._ultimaHoraEntorno == null || Math.abs(h - this._ultimaHoraEntorno) > 0.35) {
      this._entornoPendiente = true;
    }
    const cieloDorado = new THREE.Color(esVolcan ? '#ffe4c4' : '#d6e6ff').lerp(new THREE.Color('#ffe0b5'), dorada * 0.65);
    this.hemi.color.copy(cieloDorado).lerp(new THREE.Color('#33406a'), 1 - dia);
    const sueloHemi = bioma === 'nevado' ? '#8fa8c8' : bioma === 'desierto' ? '#9c7850' : bioma === 'otono' ? '#86623e' : bioma === 'tropical' ? '#4ea898' : bioma === 'medieval' ? '#536b54' : bioma === 'marisma' ? '#3d5a46' : esVolcan ? '#b86a42' : esAurora ? '#2e3b64' : '#586c4c';
    this.hemi.groundColor.set(sueloHemi).lerp(new THREE.Color('#161b26'), 1 - dia);
    if (esAurora && dia < 0.25) {
      this.hemi.color.set('#7dd3fc');
      this.hemi.groundColor.set('#283154');
    }
    const nieblaDia = bioma === 'desierto' ? '#e7cfb0' : bioma === 'nevado' ? '#d8e3f0' : bioma === 'otono' ? '#e2cab0' : bioma === 'tropical' ? '#bde8f2' : bioma === 'medieval' ? '#d4dde8' : bioma === 'marisma' ? '#bfd4c6' : esVolcan ? '#e2baa0' : esAurora ? '#1c2b4f' : '#cddbe8';
    const niebla = new THREE.Color(nieblaDia)
      .lerp(new THREE.Color('#f0c59b'), dorada * 0.52)
      .lerp(new THREE.Color('#e69f6e'), ocaso * 0.78)
      .lerp(new THREE.Color('#0c1220'), 1 - dia);
    if (esAurora && dia < 0.25) niebla.set('#0e1936');
    this._colorNiebla.copy(niebla);
    this.setNiebla(this._niebla);
    this.scene.background = niebla.clone();
    if (this.uDirSolAgua) this.uDirSolAgua.value.copy(sun).normalize();
    if (this.uColorSolAgua) this.uColorSolAgua.value.copy(this.sol.color);
    if (this.uColorCieloRefAgua) this.uColorCieloRefAgua.value.copy(niebla).lerp(this.sol.color, 0.32);
    const uT = this.terreno && this.terreno.material && this.terreno.material.userData.u;
    if (uT) {
      if (uT.uDirSol) uT.uDirSol.value.copy(sun).normalize();
      if (uT.uRebote && this.hemi) uT.uRebote.value.copy(this.hemi.groundColor);
    }
    if (this.matsAgua) {
      for (const m of this.matsAgua) {
        if (m.userData?.u?.uDirSol) m.userData.u.uDirSol.value.copy(sun).normalize();
        if (m.userData?.u?.uColorSol) m.userData.u.uColorSol.value.copy(this.sol.color);
        const esLv = m.userData?.u?.uEsLava?.value > 0.5;
        m.envMapIntensity = esLv ? 0.22 : (0.48 + 0.78 * (esAurora ? Math.max(dia, 0.55) : dia));
      }
    }
    this._dia = dia; this._ocaso = ocaso;
    if (this._ajustarLuzCielo) this._ajustarLuzCielo();
    this.cieloFoto.ajustar(dia, Math.max(ocaso, dorada * 0.55), sun, niebla);
    if (this.cieloDinamico) {
      this.cieloDinamico.ajustar({
        dia,
        ocaso: Math.max(ocaso, dorada * 0.55),
        nubes: (this.esc && this.esc.ambiente && this.esc.ambiente.nubes != null) ? this.esc.ambiente.nubes : 0.48,
        niebla: (this.esc && this.esc.ambiente && this.esc.ambiente.niebla != null) ? this.esc.ambiente.niebla : 0.3,
        dirSol: sun,
        colorSol: this.sol.color,
        horizonte: niebla,
        bioma: bioma || 'templado'
      });
    }
    actualizarLuzRebote(this.luzRebote, sun, this.foco, this.radioSombra || 200, dia, ocaso, usarDin);
    this._baseReboteInt = this.luzRebote ? this.luzRebote.intensity : 0;
    if (this.atmosferaVol) {
      actualizarAtmosferaVolumetrica(this.atmosferaVol, {
        dirSol: sun,
        colorSol: this.sol.color,
        colorHorizonte: niebla,
        intensidad: usarDin ? 0.55 : 0
      });
    }
    if (this.post) this.post.actualizarAtmosfera(dia, ocaso);
    this._mostrarCielo();
    this.renderer.toneMappingExposure = usarDin
      ? (0.50 + 0.40 * dia)
      : ((esAurora && dia < 0.25) ? 0.86 : ((0.32 + 0.26 * dia) * (esVolcan ? 1.2 : 1.04)));
    if (usarDin && this._profCueva > 0.001) this._aplicarOclusionCueva();
    this._colocarSol();
  }
  _asegurarCieloNocturno() {
    if (this.grupoCieloNocturno) return this.grupoCieloNocturno;
    const g = new THREE.Group();
    g.name = 'CieloNocturno';
    const nEst = 420;
    const pos = new Float32Array(nEst * 3);
    const col = new Float32Array(nEst * 3);
    const palEst = [new THREE.Color('#ffffff'), new THREE.Color('#bae6fd'), new THREE.Color('#a7f3d0'), new THREE.Color('#ddd6fe')];
    for (let i = 0; i < nEst; i++) {
      const th = (i * 2.39996) % (Math.PI * 2);
      const ph = Math.acos(0.06 + ((i * 0.61803) % 0.94));
      const rad = 920;
      pos[i * 3] = Math.sin(ph) * Math.cos(th) * rad;
      pos[i * 3 + 1] = Math.cos(ph) * rad;
      pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * rad;
      const c = palEst[i % palEst.length];
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geoPts = new THREE.BufferGeometry();
    geoPts.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geoPts.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geoPts, new THREE.PointsMaterial({
      size: 5.5,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      fog: false,
      depthWrite: false
    }));
    g.add(pts);

    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 128;
    const cx = cv.getContext('2d');
    const gr = cx.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0.0, 'rgba(52, 211, 153, 0)');
    gr.addColorStop(0.28, 'rgba(52, 211, 153, 0.72)');
    gr.addColorStop(0.62, 'rgba(34, 211, 238, 0.48)');
    gr.addColorStop(0.88, 'rgba(168, 85, 247, 0.28)');
    gr.addColorStop(1.0, 'rgba(168, 85, 247, 0)');
    cx.fillStyle = gr;
    cx.fillRect(0, 0, 256, 128);
    const texAur = new THREE.CanvasTexture(cv);
    texAur.colorSpace = THREE.SRGBColorSpace;

    const grupoAur = new THREE.Group();
    const cortinas = [];
    for (let k = 0; k < 3; k++) {
      const matAur = new THREE.MeshBasicMaterial({
        map: texAur,
        transparent: true,
        opacity: 0.56 - k * 0.1,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false
      });
      const angSpan = Math.PI * 1.15;
      const geoAur = new THREE.CylinderGeometry(720 - k * 55, 760 - k * 55, 210 + k * 24, 36, 1, true, -angSpan * 0.5 + k * 0.65, angSpan);
      const mallaAur = new THREE.Mesh(geoAur, matAur);
      mallaAur.position.y = 260 + k * 28;
      grupoAur.add(mallaAur);
      cortinas.push({ malla: mallaAur, vel: 0.035 + k * 0.018, baseY: mallaAur.position.y });
    }
    this.grupoAuroras = grupoAur;
    this._cortinasAurora = cortinas;
    g.add(grupoAur);
    g.visible = false;
    this.grupoCieloNocturno = g;
    this.scene.add(g);
    return g;
  }
  // modo: 'foto' (fotos 360°, también 'auto' y por defecto) o 'procedural' (Sky de three.js con nubes calculadas)
  setCielo(modo) {
    this.modoCielo = modo === 'procedural' ? 'procedural' : 'foto';
    if (this.modoCielo === 'foto') this.cieloFoto.cargar(() => { this._entornoPendiente = true; if (this.entornoAgua) this.entornoAgua.ultima = null; });
    this._mostrarCielo();
    this._entornoPendiente = true;
  }
  _mostrarCielo() {
    const foto = this.modoCielo === 'foto';
    const bioma = this.esc && this.esc.terreno && this.esc.terreno.bioma;
    const esNoche = (this._dia != null && this._dia < 0.14) || bioma === 'aurora';
    const usarDin = !!(this.esc && this.esc.ambiente && this.esc.ambiente.cieloDinamico);
    if (this.cieloDinamico) this.cieloDinamico.malla.visible = usarDin;
    if (this.atmosferaVol) this.atmosferaVol.visible = usarDin && !esNoche;
    this.cieloFoto.malla.visible = !usarDin && foto && !esNoche;
    this.cielo.visible = !usarDin && !foto && !esNoche && (this._dia == null ? 1 : this._dia) > 0.02;
    if (esNoche && !usarDin) {
      const gn = this._asegurarCieloNocturno();
      gn.visible = true;
      if (this.grupoAuroras) this.grupoAuroras.visible = (bioma === 'aurora' || bioma === 'nevado');
    } else if (this.grupoCieloNocturno) {
      this.grupoCieloNocturno.visible = false;
    }
  }
  // Fuerza de las sombras de nubes (0–1): con el cielo de fotos, siempre algo; con el calculado, según sus nubes; de
  // noche, nada. ambiente.sombrasNubes (0–1) la escala; false las quita.
  _sombraNubes() {
    const a = this.esc && this.esc.ambiente;
    if (!a || a.sombrasNubes === false || this.o.sombrasNubes === false) return 0;
    const base = this.modoCielo === 'foto' ? 0.8 : Math.min(1, (a.nubes == null ? 0.4 : a.nubes) * 1.6);
    return base * (a.sombrasNubes == null ? 1 : +a.sombrasNubes) * (this._dia == null ? 1 : this._dia);
  }
  _ajustarLuzCielo() {
    if (!this.scene.environment) return;
    const dia = this._dia == null ? 1 : this._dia;
    const esVolcan = this.esc && this.esc.terreno && this.esc.terreno.bioma === 'volcanico';
    const target = (0.12 + 0.28 * dia) * (esVolcan ? 1.45 : 1);
    this._baseEnvInt = target;
    const ext = 1 - THREE.MathUtils.clamp(this._profCueva || 0, 0, 1);
    this.scene.environmentIntensity = target * (0.02 + 0.98 * Math.pow(ext, 1.55));
  }
  setNubes(n) { // 0–1
    const u = this.cielo.material.uniforms;
    if (u.cloudCoverage) { u.cloudCoverage.value = n; u.cloudDensity.value = 0.25 + n * 0.4; }
  }
  crearMaterialAgua(opts) {
    this._cacheAgua = this._cacheAgua || {};
    if (opts && opts.clave && this._cacheAgua[opts.clave]) return this._cacheAgua[opts.clave];
    const esLava = !!(opts && opts.esLava);
    const m = esLava
      ? materialLava(Object.assign({ tiempo: this.tiempoAgua }, opts))
      : materialAgua(Object.assign({
          tiempo: this.tiempoAgua,
          dirSol: this.uDirSolAgua,
          colorSol: this.uColorSolAgua,
          colorCieloRef: this.uColorCieloRefAgua
        }, opts));
    m.userData.u = m.userData.u || {};
    m.userData.u.uEsLava = { value: esLava ? 1 : 0 };
    if (!m.userData.u.uColorCieloRef && this.uColorCieloRefAgua) m.userData.u.uColorCieloRef = this.uColorCieloRefAgua;
    if (this.dirSol && m.userData.u.uDirSol) m.userData.u.uDirSol.value.copy(this.dirSol).normalize();
    if (this.sol && m.userData.u.uColorSol) m.userData.u.uColorSol.value.copy(this.sol.color);
    if (this.entornoAgua.textura) m.envMap = this.entornoAgua.textura;
    this.matsAgua.push(m); this._entornoPendiente = true;
    if (opts && opts.clave) this._cacheAgua[opts.clave] = m;
    return m;
  }
  setNiebla(n) { // 0–1
    this._niebla = n == null ? 0.35 : n;
    const tam = this.esc ? this.esc.terreno.tam : 1024;
    const usarDin = !!(this.esc && this.esc.ambiente && this.esc.ambiente.cieloDinamico);
    const col = this._colorNiebla || new THREE.Color('#decab8');
    if (usarDin) {
      const dens = calcularDensidadFogExp2(this._niebla, tam);
      if (!this.scene.fog || !this.scene.fog.isFogExp2) {
        this.scene.fog = new THREE.FogExp2(col, dens);
      } else {
        this.scene.fog.color.copy(col);
        this.scene.fog.density = dens;
      }
    } else {
      const lejos = THREE.MathUtils.lerp(Math.max(6000, tam * 3), Math.max(250, tam * 0.25), this._niebla);
      if (!this.scene.fog || this.scene.fog.isFogExp2) {
        this.scene.fog = new THREE.Fog(col, lejos * 0.08, lejos);
      } else {
        this.scene.fog.color.copy(col);
        this.scene.fog.near = lejos * 0.08;
        this.scene.fog.far = lejos;
      }
    }
  }
  setFoco(x, z, radio) {
    this.foco.set(x, this.esc ? E.alturaEn(this.esc, x, z) : 0, z);
    if (radio) this.radioSombra = radio;
    this._colocarSol();
  }
  actualizarSombrasJugador(x, y, z) {
    if (!this.sol || this.o.calidad === 'baja') return;
    const dx = x - this.foco.x, dz = z - this.foco.z;
    if (this.csm && this.csm._activo && (dx * dx + dz * dz) < 0.35) return;
    this.foco.set(x, y, z);
    this.radioSombra = this.o.calidad === 'alta' ? 56 : 44;
    this._colocarSol();
  }
  setCalidad(calidad) {
    this.o.calidad = calidad || 'media';
    const baja = this.o.calidad === 'baja';
    if (this.sol) {
      this.sol.castShadow = !baja;
      const sm = this.o.calidad === 'alta' ? 4096 : 2048;
      if (this.sol.shadow.mapSize.width !== sm) {
        this.sol.shadow.mapSize.set(sm, sm);
        if (this.sol.shadow.map) { this.sol.shadow.map.dispose(); this.sol.shadow.map = null; }
      }
    }
    if (this.terreno) {
      this.terreno.castShadow = !baja;
      if (this.esc) {
        const r = this.esc.terreno.res;
        const pasoEsperado = (r >= 513 && !this.o.editor && this.o.calidad !== 'alta') ? 2 : 1;
        if (this._pasoMallaTerreno && this._pasoMallaTerreno !== pasoEsperado) this.construirTerreno();
      }
    }
    if (this.pradera) {
      if (this.pradera.setSombras) this.pradera.setSombras(this.o.calidad === 'alta');
      if (this.pradera.setCalidad) this.pradera.setCalidad(this.o.calidad);
      else if (typeof RADIOS_PRADERA !== 'undefined') {
        this.pradera.r = RADIOS_PRADERA[this.o.calidad] || RADIOS_PRADERA.media;
        this.pradera.invalidar();
      }
    }
    if (this.csm) {
      const usarDin = !!(this.esc && this.esc.ambiente && this.esc.ambiente.cieloDinamico);
      this.csm.configurar({ activo: usarDin, sombras: !baja, perfil: 'equilibrado', calidad: this.o.calidad });
      this.csm.sol1.visible = !!this.csm.sol1.castShadow;
      this.csm.sol2.visible = !!this.csm.sol2.castShadow;
      if (this._baseSolColor && this._baseSolInt != null) {
        this.csm.aplicarLuz(this._baseSolColor, this._baseSolInt);
      }
    }
  }
  _colocarSol(camara) {
    if (!this.dirSol) return;
    const r = this.radioSombra || 200;
    const tam = this.esc ? this.esc.terreno.tam : 1024;
    if (this.csm) {
      this.csm.actualizar(camara || this._ultimaCamara, this.dirSol, this.foco, r, tam);
      return;
    }
    this.sol.position.copy(this.foco).addScaledVector(this.dirSol, r * 3);
    this.sol.target.position.copy(this.foco);
    const c = this.sol.shadow.camera;
    c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 1; c.far = r * 7;
    c.updateProjectionMatrix();
  }
  _aplicarPresupuestoLuces(camara) {
    if (!this.scene) return;
    const ahora = this.reloj || 0;
    if (this._lucesDinamicasSucias || !this._lucesPuntuales || !this._lucesSpot || (ahora - (this._tScanLuces || -9) > 1.5)) {
      const pts = [];
      const spots = [];
      this.scene.traverse(o => {
        if (o.isPointLight) pts.push(o);
        else if (o.isSpotLight) spots.push(o);
      });
      this._lucesPuntuales = pts;
      this._lucesSpot = spots;
      this._lucesDinamicasSucias = false;
      this._tScanLuces = ahora;
    }
    const sw = detectarSoftwareWebGL();
    const MAX_PT = sw ? 0 : (this.o.calidad === 'alta' ? 6 : 2);
    const MAX_SP = sw ? 0 : 2;
    const pts = this._lucesPuntuales;
    const spots = this._lucesSpot;
    if (MAX_PT === 0 && MAX_SP === 0) {
      for (let i = 0; i < pts.length; i++) pts[i].visible = false;
      for (let i = 0; i < spots.length; i++) spots[i].visible = false;
      return;
    }
    if (!this._vTmpLuz) this._vTmpLuz = new THREE.Vector3();
    const vTmp = this._vTmpLuz;
    const cp = camara ? camara.position : null;
    const priorizar = (lista, limite) => {
      if (lista.length <= limite) {
        for (let i = 0; i < lista.length; i++) lista[i].visible = true;
        return;
      }
      const cand = [];
      for (let i = 0; i < lista.length; i++) {
        const l = lista[i];
        if (l.intensity <= 0.005) { l.visible = false; continue; }
        l.getWorldPosition(vTmp);
        const d2 = cp ? vTmp.distanceToSquared(cp) : 0;
        const alc = Math.max(8, l.distance || 24);
        cand.push({ l, score: d2 / (alc * alc * 0.35 + 16) });
      }
      cand.sort((a, b) => a.score - b.score);
      for (let i = 0; i < cand.length; i++) cand[i].l.visible = i < limite;
    };
    priorizar(pts, MAX_PT);
    priorizar(spots, MAX_SP);
  }
  _aplicarOclusionCueva() {
    const p = THREE.MathUtils.clamp(this._profCueva || 0, 0, 1);
    const ext = 1 - p;
    const fHemi = 0.04 + 0.96 * Math.pow(ext, 1.45);
    const fEnv = 0.03 + 0.97 * Math.pow(ext, 1.55);
    const fReb = Math.pow(ext, 1.8);
    const fSol = 0.04 + 0.96 * Math.pow(ext, 1.35);
    if (this._baseHemiInt != null) this.hemi.intensity = this._baseHemiInt * fHemi;
    if (this.luzRebote && this._baseReboteInt != null) this.luzRebote.intensity = this._baseReboteInt * fReb;
    if (this.scene.environment && this._baseEnvInt != null) this.scene.environmentIntensity = this._baseEnvInt * fEnv;
    if (this._baseSolInt != null && this._baseSolColor) {
      const solInt = this._baseSolInt * fSol;
      if (this.csm) this.csm.aplicarLuz(this._baseSolColor, solInt);
      else this.sol.intensity = solInt;
    }
    if (this.scene.fog && this._colorNiebla) {
      if (!this._colorNieblaCueva) this._colorNieblaCueva = new THREE.Color('#090b10');
      this.scene.fog.color.copy(this._colorNiebla).lerp(this._colorNieblaCueva, p * 0.92);
    }
    this._habiaOclusionCueva = p > 0.001;
  }
  _actualizarOclusionCueva(camara, dt) {
    let profObj = 0;
    const usarDin = !!(this.esc && this.esc.ambiente && this.esc.ambiente.cieloDinamico);
    if (usarDin && camara && this.esc && this.esc.elementos) {
      const cp = camara.position;
      for (const el of this.esc.elementos) {
        if (el.tipo !== 'cueva_real' && el.tipo !== 'cueva') continue;
        const p = el.props || {};
        const a = (el.rotY || 0) * DEG;
        const cs = Math.cos(a), sn = Math.sin(a);
        const dx = cp.x - el.x, dz = cp.z - el.z;
        const lx = dx * cs - dz * sn;
        const lz = dx * sn + dz * cs;
        const hw = Math.max(3, p.ancho || 8) * 0.5 + 1.0;
        const fondo = Math.max(6, p.fondo || 24);
        const yB = this._baseY(el);
        const alto = Math.max(3, p.alto || 6);
        if (Math.abs(lx) <= hw && lz <= 0.8 && lz >= -(fondo + 0.8) && cp.y >= yB - 1.5 && cp.y <= yB + alto + 1.5) {
          let dBoca = Math.max(0, -lz);
          if (p.tunel) dBoca = Math.min(dBoca, Math.max(0, fondo + lz));
          const u = THREE.MathUtils.clamp(dBoca / 9.5, 0, 1);
          const s = u * u * (3 - 2 * u);
          profObj = Math.max(profObj, 0.25 + 0.75 * s);
        }
      }
    }
    const prev = this._profCueva || 0;
    const k = dt > 0 ? (1 - Math.exp(-6.0 * dt)) : 1;
    const sig = prev + (profObj - prev) * k;
    this._profCueva = Math.abs(sig - profObj) < 0.0005 ? profObj : sig;
    if (this._profCueva > 0.0005 || this._habiaOclusionCueva) {
      this._aplicarOclusionCueva();
    }
  }
  redimensionarPost(w, h, pr) {
    if (this.post) {
      this.post.sincronizarTamano(this._ultimaCamara);
    }
  }
  render(camara) {
    if (!camara) return;
    this._ultimaCamara = camara;
    this._aplicarPresupuestoLuces(camara);
    const usarDin = !!(this.esc && this.esc.ambiente && this.esc.ambiente.cieloDinamico);
    if (usarDin) {
      if (!this.post) {
        this.post = new PipelinePostprocesado(this.renderer, this.scene, camara, {
          activo: true,
          bloom: true,
          ssao: this.o.calidad === 'alta',
          vignette: true
        });
        this.post.actualizarAtmosfera(this._dia, this._ocaso);
      }
      this.post.render(camara);
    } else {
      this.renderer.render(this.scene, camara);
    }
  }

  // --- Construcción completa ---
  construir(esc) {
    this.esc = esc;
    this.pradera.usar(esc, this);
    this._muestrasCaminos = null;
    this.construirTerreno();
    this.construirAgua();
    this.construirCaminos();
    this.reconstruirElementos();
    this.setHora(esc.ambiente.hora);
    this.setNiebla(esc.ambiente.niebla);
    this.setNubes(esc.ambiente.nubes == null ? 0.4 : esc.ambiente.nubes);
    this.setCielo(esc.ambiente.cielo);
    this.setFoco(0, 0, Math.min(esc.terreno.tam * 0.6, this.o.editor ? 700 : 220));
  }

  construirTerreno() {
    const esc = this.esc, t = esc.terreno, r = t.res;
    if (this.terreno) { this.gTerreno.remove(this.terreno); this.terreno.geometry.dispose(); }
    if (this.falda) { this.gTerreno.remove(this.falda); this.falda.geometry.dispose(); }
    const pasoMalla = (r >= 513 && !this.o.editor && this.o.calidad !== 'alta') ? 2 : 1;
    const rm = Math.floor((r - 1) / pasoMalla) + 1;
    this._pasoMallaTerreno = pasoMalla;
    this._resMallaTerreno = rm;
    const geo = new THREE.PlaneGeometry(t.tam, t.tam, rm - 1, rm - 1).rotateX(-Math.PI / 2);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(rm * rm * 3), 3));
    // uv en metros para la textura de detalle
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * t.tam / 6, uv.getY(k) * t.tam / 6);
    let m;
    if (this.suelos) { this.mezcla = crearMezcla(r); m = materialTerreno(this.suelos, this.mezcla, esc, { calidad: this.o.calidad }); }
    else { this.mezcla = null; m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, map: this.texSuelo }); }
    this.terreno = new THREE.Mesh(geo, m);
    this.terreno.receiveShadow = true; this.terreno.castShadow = this.o.calidad !== 'baja';
    this.terreno.name = 'terreno';
    this.gTerreno.add(this.terreno);
    // Falda en los bordes para que el terreno parezca un bloque
    this.falda = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#5b4a3a', roughness: 1, side: THREE.DoubleSide }));
    this.falda.visible = t.bordes !== 'infinito' || this.o.editor;
    this.gTerreno.add(this.falda);
    this._rango = E.rangoAlturas(esc);
    this.actualizarTerreno();
  }

  // Actualiza alturas y colores (en una región de la rejilla o entero)
  actualizarTerreno(reg, soloColor) {
    const esc = this.esc, t = esc.terreno, r = t.res;
    const pasoMalla = this._pasoMallaTerreno || 1;
    const rm = this._resMallaTerreno || r;
    if (!this.terreno || this.terreno.geometry.attributes.position.count !== rm * rm) return this.construirTerreno();
    const pos = this.terreno.geometry.attributes.position, col = this.terreno.geometry.attributes.color;
    if (!reg) { reg = { i0: 0, i1: r - 1, j0: 0, j1: r - 1 }; E.olvidarRango(esc); this._rango = E.rangoCache(esc); }
    const i0 = Math.max(0, reg.i0 - 1), i1 = Math.min(r - 1, reg.i1 + 1), j0 = Math.max(0, reg.j0 - 1), j1 = Math.min(r - 1, reg.j1 + 1);
    const mi0 = Math.floor(i0 / pasoMalla), mi1 = Math.min(rm - 1, Math.ceil(i1 / pasoMalla));
    const mj0 = Math.floor(j0 / pasoMalla), mj1 = Math.min(rm - 1, Math.ceil(j1 / pasoMalla));
    const cols = E.MATERIALES.map(m => new THREE.Color(m.color));
    if (!this._ruidoColor || this._ruidoColor.semilla !== t.gen.semilla) { this._ruidoColor = E.crearRuido((t.gen.semilla || 1) + 555); this._ruidoColor.semilla = t.gen.semilla; }
    const N = this._ruidoColor, p = E.paso(esc), m0 = -t.tam / 2;
    const tinteP = (E.BIOMAS[t.bioma] || {}).tintePared || null;
    for (let mj = mj0; mj <= mj1; mj++) {
      const j = Math.min(r - 1, mj * pasoMalla);
      for (let mi = mi0; mi <= mi1; mi++) {
        const i = Math.min(r - 1, mi * pasoMalla);
        const k = j * r + i;
        const km = mj * rm + mi;
        if (!soloColor) pos.setY(km, t.alturas[k]);
        const c = this.mezcla ? BLANCO_SUELO : (cols[E.materialEn(esc, i, j, this._rango)] || cols[1]);
        // variación: grano fino por vértice + manchas grandes, para que el suelo no sea plano
        const x = m0 + i * p, z = m0 + j * p;
        const mancha = N.fbm(x / 90, z / 90, 3);
        const v = (0.94 + ((Math.imul(k, 2654435761) >>> 0) % 1000) / 1000 * 0.12) * (0.92 + mancha * 0.16);
        const calido = Math.max(0, N.ruido(x / 260 + 7, z / 260 - 3)) * 0.12;
        let cr = (c.r + calido * 0.5) * v, cg = (c.g + calido * 0.25) * v, cb = c.b * v;
        if (t.bioma === 'volcanico') { cr *= 1.26; cg *= 1.22; cb *= 1.18; }
        // Paredes del bioma (arenisca roja en el desierto…): tinte sobre la roca de las pendientes fuertes
        if (tinteP && !t.materiales[k]) {
          const s = E.pendienteIdx(esc, i, j);
          if (s > 0.85) { const f = Math.min(1, (s - 0.85) / 0.6); cr *= 1 + (tinteP[0] - 1) * f; cg *= 1 + (tinteP[1] - 1) * f; cb *= 1 + (tinteP[2] - 1) * f; }
        }
        if (this.verVegetacion) { // en el editor, al pintar vegetación: color de lo que crece encima
          const veg = E.vegetacionEn(esc, x, z);
          if (veg) { const cv = COLOR_VEG[veg.tipo]; const f = 0.25 + 0.6 * veg.d; cr += (cv.r - cr) * f; cg += (cv.g - cg) * f; cb += (cv.b - cb) * f; }
        }
        col.setXYZ(km, cr, cg, cb);
      }
    }
    pos.needsUpdate = true; col.needsUpdate = true;
    if (this.mezcla) actualizarMezcla(this.mezcla, esc, { i0, i1, j0, j1 }, this._rango);
    if (this.pradera) this.pradera.invalidar(i0 === 0 && j0 === 0 && i1 === r - 1 && j1 === r - 1 ? null : reg);
    if (!soloColor) {
      this.terreno.geometry.computeVertexNormals();
      this.terreno.geometry.computeBoundingSphere(); this.terreno.geometry.computeBoundingBox();
      this._actualizarFalda();
    }
  }
  _actualizarFalda() {
    const esc = this.esc, t = esc.terreno, r = t.res, m = t.tam / 2, p = E.paso(esc);
    const fondo = Math.min(this._rango.min, t.agua.activa ? t.agua.nivel : this._rango.min) - Math.max(10, t.tam * 0.02);
    const borde = [];
    for (let i = 0; i < r; i++) borde.push([i, 0]);
    for (let j = 1; j < r; j++) borde.push([r - 1, j]);
    for (let i = r - 2; i >= 0; i--) borde.push([i, r - 1]);
    for (let j = r - 2; j >= 0; j--) borde.push([0, j]);
    const v = [];
    for (let k = 0; k < borde.length - 1; k++) {
      const [ia, ja] = borde[k], [ib, jb] = borde[k + 1];
      const ax = -m + ia * p, az = -m + ja * p, bx = -m + ib * p, bz = -m + jb * p;
      const ha = t.alturas[ja * r + ia], hb = t.alturas[jb * r + ib];
      v.push(ax, ha, az, bx, hb, bz, bx, fondo, bz, ax, ha, az, bx, fondo, bz, ax, fondo, az);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    this.falda.geometry.dispose(); this.falda.geometry = g;
  }

  construirAgua() {
    const esc = this.esc, a = esc.terreno.agua;
    if (this.agua) { this.gTerreno.remove(this.agua); this.agua.geometry.dispose(); this.agua = null; }
    if (!a.activa) return;
    const esLava = esc.terreno.bioma === 'volcanico';
    const B = E.BIOMAS[esc.terreno.bioma] || E.BIOMAS.templado;
    const tam = this.o.editor || esc.terreno.bordes !== 'infinito' ? esc.terreno.tam : esc.terreno.tam * 8;
    const seg = Math.min(200, Math.max(64, Math.round(tam / 12)));
    const geo = new THREE.PlaneGeometry(tam, tam, seg, seg).rotateX(-Math.PI / 2);
    const uvs = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) uvs.setXY(i, pos.getX(i) / 12, pos.getZ(i) / 12);
    ponerHondura(geo, esc, a.nivel);
    const hondo = new THREE.Color(a.color || B.agua).multiplyScalar(0.5);
    const matMar = this.crearMaterialAgua({
      colorHondo: esLava ? '#c92a0a' : ('#' + hondo.getHexString()),
      colorSomero: esLava ? '#ffba38' : '#4f8f86',
      hondura: esLava ? 2.2 : 3,
      esLava,
      clave: esLava ? 'mar_lava' : ('mar_' + hondo.getHexString())
    });
    if (esLava) { matMar.emissive.set('#ff5a00'); matMar.emissiveIntensity = 1.15; }
    this.agua = new THREE.Mesh(geo, matMar);
    this.agua.position.y = a.nivel; this.agua.receiveShadow = true; this.agua.name = 'agua'; this.agua.renderOrder = 2;
    this.gTerreno.add(this.agua);
  }

  // --- Caminos ---
  muestrasCaminos() {
    if (this._muestrasCaminos) return this._muestrasCaminos;
    this._muestrasCaminos = this.esc.caminos.filter(c => c.puntos.length >= 2).map(c => {
      const mu = E.muestrearCamino(c, 3), lim = c.ancho / 2 + 1.5;
      const celdas = new Map();
      for (const m of mu) { const k = Math.floor(m.x / 10) + ',' + Math.floor(m.z / 10); if (!celdas.has(k)) celdas.set(k, []); celdas.get(k).push(m); }
      return { cerca(x, z, extra) {
        const cx = Math.floor(x / 10), cz = Math.floor(z / 10), L = lim + (extra || 0), n = Math.ceil(L / 10);
        for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const l = celdas.get((cx + a) + ',' + (cz + b)); if (l) for (const m of l) if (Math.hypot(m.x - x, m.z - z) < L) return true; }
        return false;
      },
      // distancia al borde del camino (hasta ~10 m; más allá, 99)
      borde(x, z) {
        const cx = Math.floor(x / 10), cz = Math.floor(z / 10);
        let d = Infinity;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = celdas.get((cx + a) + ',' + (cz + b)); if (l) for (const m of l) d = Math.min(d, Math.hypot(m.x - x, m.z - z)); }
        return d === Infinity ? 99 : d - c.ancho / 2;
      } };
    });
    return this._muestrasCaminos;
  }
  construirCaminos() {
    this._muestrasCaminos = null;
    this.pradera.invalidar();
    for (const o of this.gCaminos.children.slice()) { this.gCaminos.remove(o); o.geometry && o.geometry.dispose(); }
    for (const c of this.esc.caminos) this.gCaminos.add(this._mallaCamino(c));
    this.construirBarreras();
  }
  construirBarreras() {
    for (const o of this.gBarreras.children.slice()) { this.gBarreras.remove(o); o.dispose && o.dispose(); }
    const piezas = {};
    for (const c of this.esc.caminos) if (c.puntos.length >= 2 && (c.barreras || []).length) colocarBarreras(this.esc, c, piezas);
    for (const [id, lista] of Object.entries(piezas)) {
      const def = PIEZAS[id]();
      const im = new THREE.InstancedMesh(def.geo, def.mat, lista.length);
      lista.forEach((it, k) => { im.setMatrixAt(k, it.m); if (it.color) im.setColorAt(k, it.color); });
      if (lista.some(it => it.color)) for (let k = 0; k < lista.length; k++) if (!lista[k].color) im.setColorAt(k, BLANCO);
      im.castShadow = def.sombra !== false; im.receiveShadow = true; im.computeBoundingSphere();
      this.gBarreras.add(im);
    }
  }
  _mallaRio(c) {
    const esc = this.esc, mu = E.muestrearCamino(c, 1.5), g = new THREE.BufferGeometry();
    if (mu.length >= 2) {
      const niv = E.nivelesRio(esc, c, mu), cruz = [-1.1, -0.8, -0.55, -0.35, -0.15, 0, 0.15, 0.35, 0.55, 0.8, 1.1], W = cruz.length; // ancha: la orilla la marca el terreno
      const pos = [], uv = [], idx = [], prof = [];
      for (let k = 0; k < mu.length; k++) {
        const a = mu[Math.max(0, k - 1)], b = mu[Math.min(mu.length - 1, k + 1)];
        let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        for (const u of cruz) { const x = mu[k].x - dz * u * c.ancho, z = mu[k].z + dx * u * c.ancho; pos.push(x, niv[k], z); uv.push((u + 0.5) * c.ancho / 5, mu[k].d / 5); prof.push(Math.abs(u) >= 0.8 ? Math.min(-0.35, niv[k] - E.alturaEn(esc, x, z)) : niv[k] - E.alturaEn(esc, x, z)); } // el borde exterior, siempre fuera del agua
        if (k > 0) for (let q = 0; q < W - 1; q++) { const a0 = (k - 1) * W + q, a1 = a0 + 1, b0 = k * W + q, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); }
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('aProf', new THREE.Float32BufferAttribute(prof, 1));
      g.setIndex(idx); g.computeVertexNormals();
    }
    // río abajo: las ondas avanzan en el sentido del camino (v crece con la distancia)
    if (!this._matRio) this._matRio = this.crearMaterialAgua({ flujo: [0.08, -1], colorSomero: '#4d6f5c', colorHondo: '#0c2f36', hondura: 0.7 });
    const m = new THREE.Mesh(g, this._matRio);
    m.receiveShadow = true; m.userData.caminoId = c.id; m.renderOrder = 2;
    return m;
  }
  _mallaCamino(c) {
    const esc = this.esc;
    if (E.esRio(c)) return this._mallaRio(c);
    const mu = E.muestrearCamino(c, 1.5);
    const g = new THREE.BufferGeometry();
    if (mu.length < 2) { const m = new THREE.Mesh(g); m.userData.caminoId = c.id; return m; }
    // Color de la superficie en cada punto (por tramos, con 3 m de transición) y líneas blancas donde hay asfalto o bordes
    const colTipo = tp => { const t = E.TIPOS_CAMINO.find(x => x[0] === tp) || E.TIPOS_CAMINO[0]; return new THREE.Color(E.MATERIALES[t[2]].color); };
    const cache = {}, colDe = tp => cache[tp] || (cache[tp] = colTipo(tp));
    const blanco = new THREE.Color('#f2f2f2');
    const hayLineas = c.bordes || c.tipo === 'asfalto' || (c.tramos || []).some(t => t.tipo === 'asfalto');
    const tex = !!this.suelos;
    // con texturas: dos columnas más por fuera, transparentes, para fundir el borde con el terreno
    const cruz = (hayLineas ? [-0.5, -0.47, -0.462, -0.448, -0.44, -0.2, 0, 0.2, 0.44, 0.448, 0.462, 0.47, 0.5] : [-0.5, -0.42, -0.2, 0, 0.2, 0.42, 0.5]);
    if (tex) { cruz.unshift(-0.56); cruz.push(0.56); }
    const tipos = E.TIPOS_CAMINO.map(t => t[0]);
    // Puentes de este camino: bajo el tablero no se dibuja el camino y a los lados sube en rampa hasta él
    const puentes = E.puentesDeCamino(esc, c);
    const enPuente = d => puentes.some(b => d > b.d0 + 0.4 && d < b.d1 - 0.4);
    // rampa: { alto (tablero), f (0 lejos del puente … 1 en su extremo) } o null
    const rampaEn = d => {
      let r = null;
      for (const b of puentes) {
        const fuera = d < b.d0 ? b.d0 - d : d > b.d1 ? d - b.d1 : 0;
        if (fuera > b.rampa) continue;
        const f = THREE.MathUtils.smoothstep(1 - fuera / b.rampa, 0, 1);
        if (!r || f > r.f) r = { alto: b.alto, f };
      }
      return r;
    };
    const hueco = new Uint8Array(mu.length);
    const pueblos = esc.elementos.filter(e => e.tipo === 'pueblo' && e.props.cfg);
    let pesos = null;
    const pesosEn = d => { const p = new Array(8).fill(0); for (const dd of [d - 1.5, d, d, d + 1.5]) p[Math.max(0, tipos.indexOf(E.superficieEn(c, dd)))] += 0.25; return p; };
    const escTex = escalaCamino(c.tipo);
    const pA = [], pB = [], extra = [];
    let base = null, lineas = false;
    const muestraSup = d => {
      const a = colDe(E.superficieEn(c, d - 1.5)), b = colDe(E.superficieEn(c, d)), cc = colDe(E.superficieEn(c, d + 1.5));
      base = new THREE.Color((a.r + b.r * 2 + cc.r) / 4, (a.g + b.g * 2 + cc.g) / 4, (a.b + b.b * 2 + cc.b) / 4);
      lineas = c.bordes || E.superficieEn(c, d) === 'asfalto';
    };
    const colorEn = u => { const a = Math.abs(u); if (lineas && a > 0.445 && a < 0.465) return blanco; if (a > 0.466) return base.clone().multiplyScalar(0.82); return base; };
    const pos = [], col = [], uv = [], idx = [];
    const W = cruz.length;
    const agua = esc.terreno.agua.activa ? esc.terreno.agua.nivel + 0.3 : -Infinity;
    for (let k = 0; k < mu.length; k++) {
      const a = mu[Math.max(0, k - 1)], b = mu[Math.min(mu.length - 1, k + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const nx = -dz, nz = dx;
      muestraSup(mu[k].d);
      if (tex) pesos = pesosEn(mu[k].d);
      // bajo un puente o dentro de un pueblo (allí la calzada son las calles del pueblo) no se dibuja
      hueco[k] = (puentes.length && enPuente(mu[k].d)) || pueblos.some(pu => E.dentroTerrenoPueblo(pu, mu[k].x, mu[k].z, 1)) ? 1 : 0;
      const rampa = puentes.length ? rampaEn(mu[k].d) : null;
      for (let q = 0; q < W; q++) {
        const u = cruz[q], x = mu[k].x + nx * u * c.ancho, z = mu[k].z + nz * u * c.ancho;
        let y = Math.max(E.alturaEn(esc, x, z), agua) + (Math.abs(u) > 0.49 ? 0.06 : 0.14);
        if (rampa) y = Math.max(y, THREE.MathUtils.lerp(y, rampa.alto + 0.05, rampa.f));
        pos.push(x, y, z);
        const v = 0.95 + ((k * 7 + q * 13) % 10) / 100;
        if (tex) {
          const au = Math.abs(u), linea = lineas && au > 0.445 && au < 0.465 ? 1 : 0;
          const borde = au > 0.47 ? 0.8 : 1; // arcén algo más oscuro
          col.push(v * borde, v * borde, v * borde);
          pA.push(pesos[0], pesos[1], pesos[2], pesos[3]); pB.push(pesos[4], pesos[5], pesos[6], pesos[7]);
          extra.push(0, linea, au > 0.55 ? 0 : au > 0.5 ? 0.55 : 1);
          uv.push((u + 0.5) * c.ancho / escTex, mu[k].d / escTex);
        } else {
          const cc = colorEn(u);
          col.push(cc.r * v, cc.g * v, cc.b * v);
          uv.push((u + 0.5) * c.ancho / 6, mu[k].d / 6);
        }
      }
      if (k > 0 && !(hueco[k] && hueco[k - 1])) for (let q = 0; q < W - 1; q++) { const a0 = (k - 1) * W + q, a1 = a0 + 1, b0 = k * W + q, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (tex) {
      g.setAttribute('aPesosA', new THREE.Float32BufferAttribute(pA, 4));
      g.setAttribute('aPesosB', new THREE.Float32BufferAttribute(pB, 4));
      g.setAttribute('aExtra', new THREE.Float32BufferAttribute(extra, 3));
    }
    g.setIndex(idx); g.computeVertexNormals();
    if (tex && !this._matCamino) this._matCamino = materialCamino(this.suelos);
    const m = new THREE.Mesh(g, tex ? this._matCamino : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: c.tipo === 'asfalto' ? 0.75 : 0.95, map: this.texSuelo, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.receiveShadow = true; m.userData.caminoId = c.id;
    return m;
  }

  // --- Elementos ---
  _ctx(el) {
    const self = this;
    return {
      esc: this.esc, editor: this.o.editor, etiquetas: this.o.etiquetas,
      baseY: this._baseY(el),
      tiempoAgua: this.tiempoAgua,
      escena: this,
      estadoLuzDia: {
        dia: this._dia == null ? 1 : this._dia,
        ocaso: this._ocaso || 0,
        intensidadSol: this.sol ? this.sol.intensity : 2,
        intensidadAmbiente: this.hemi ? this.hemi.intensity : 1
      },
      cargarModelo: ruta => self.cargarModelo(ruta),
      animar: (obj, anims, patron) => self._animar(obj, anims, patron),
      muestrasCaminos: () => self.muestrasCaminos(),
      vegetacion: this.vegetacion, realistas: this.o.arbolesRealistas !== false,
      materialAgua: opts => self.crearMaterialAgua(opts),
      alCambiar: () => self.o.alCambiar && self.o.alCambiar()
    };
  }
  _baseY(el) { return E.alturaEn(this.esc, el.x, el.z) + (el.y || 0); }
  _limpiarMonedasInst() {
    for (const key of ['monedasInst', 'monedasBiselInst']) {
      const m = this[key];
      if (!m) continue;
      this.gElementos.remove(m);
      if (m.geometry) m.geometry.dispose();
      if (m.material) m.material.dispose();
      this[key] = null;
    }
    this._monedasDatos = null;
  }
  _actualizarInstanciaMoneda(i, reloj = this.reloj) {
    const d = this._monedasDatos && this._monedasDatos[i];
    if (!d || !this.monedasInst) return;
    if (!this._mMonTmp) {
      this._mMonTmp = new THREE.Matrix4();
      this._pMonTmp = new THREE.Vector3();
      this._qMonTmp = new THREE.Quaternion();
      this._eMonTmp = new THREE.Euler();
      this._sMonTmp = new THREE.Vector3();
    }
    if (!d.visible) {
      this._mMonTmp.makeScale(0, 0, 0);
    } else {
      const fl = Math.sin(reloj * 3.2 + d.x) * 0.14;
      this._pMonTmp.set(d.x, d.baseY + fl, d.z);
      this._eMonTmp.set(0, d.rotBase + reloj * 2.4, 0);
      this._qMonTmp.setFromEuler(this._eMonTmp);
      this._sMonTmp.setScalar(d.tam);
      this._mMonTmp.compose(this._pMonTmp, this._qMonTmp, this._sMonTmp);
    }
    this.monedasInst.setMatrixAt(i, this._mMonTmp);
    if (this.monedasBiselInst) this.monedasBiselInst.setMatrixAt(i, this._mMonTmp);
    this.monedasInst.instanceMatrix.needsUpdate = true;
    if (this.monedasBiselInst) this.monedasBiselInst.instanceMatrix.needsUpdate = true;
  }
  _construirMonedasInstanciadas(monedas) {
    this._limpiarMonedasInst();
    if (!monedas.length) return;
    const { map, bump } = texturaMonedaOro();
    const matCara = new THREE.MeshStandardMaterial({
      map, bumpMap: bump, bumpScale: 0.08,
      color: '#ffffff', metalness: 0.88, roughness: 0.18,
      emissive: '#a16207', emissiveIntensity: 0.25
    });
    const matBisel = new THREE.MeshStandardMaterial({
      color: '#ffd538', metalness: 0.92, roughness: 0.16,
      emissive: '#92400e', emissiveIntensity: 0.22
    });
    const geoDisco = new THREE.CylinderGeometry(0.54, 0.54, 0.12, 24).rotateX(Math.PI / 2);
    const geoBisel = new THREE.TorusGeometry(0.55, 0.085, 10, 24);
    const im = new THREE.InstancedMesh(geoDisco, matCara, monedas.length);
    const imBisel = new THREE.InstancedMesh(geoBisel, matBisel, monedas.length);
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    imBisel.castShadow = true; imBisel.receiveShadow = true; imBisel.frustumCulled = false;
    im.name = 'MonedasInstanciadas';
    imBisel.name = 'MonedasBiselInstanciadas';
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    imBisel.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.monedasInst = im;
    this.monedasBiselInst = imBisel;
    this.gElementos.add(im, imBisel);

    const self = this;
    this._monedasDatos = [];
    monedas.forEach((el, i) => {
      const item = {
        id: el.id,
        x: el.x,
        baseY: this._baseY(el) + 1,
        z: el.z,
        rotBase: (el.rotY || 0) * DEG,
        tam: el.props?.tam || 1,
        visible: true
      };
      this._monedasDatos.push(item);
      this._actualizarInstanciaMoneda(i, this.reloj);
      const proxy = {
        userData: { elId: el.id, monedaPBR: true, instanciada: true, indiceInst: i },
        position: {
          set(nx, ny, nz) {
            item.x = nx;
            item.baseY = ny + 1;
            item.z = nz;
            self._actualizarInstanciaMoneda(i, self.reloj);
          }
        },
        get visible() { return item.visible; },
        set visible(v) {
          const nv = !!v;
          if (item.visible === nv) return;
          item.visible = nv;
          self._actualizarInstanciaMoneda(i, self.reloj);
        },
        traverse(cb) {
          cb({ isMesh: true, material: im.material, visible: item.visible });
        }
      };
      this.objetos.set(el.id, proxy);
    });
  }
  reconstruirElementos() {
    this.pradera.invalidar();
    this._lucesDinamicasSucias = true;
    this._tCullEl = 9;
    this._limpiarMonedasInst();
    for (const id of Array.from(this.objetos.keys())) this.quitarElemento(id);
    const monedas = [];
    for (const el of this.esc.elementos) {
      if (!this.o.editor && el.tipo === 'moneda') monedas.push(el);
      else this.actualizarElemento(el);
    }
    if (monedas.length) this._construirMonedasInstanciadas(monedas);
  }
  actualizarElemento(el) {
    this.quitarElemento(el.id);
    this._lucesDinamicasSucias = true;
    if (el.tipo === 'puente' && this.esc) setTimeout(() => this.construirCaminos(), 0); // el camino sube al tablero
    const fn = DIBUJOS[el.tipo];
    const g = new THREE.Group();
    g.userData.elId = el.id;
    g.userData.elTipo = el.tipo;
    if (fn) { try { g.add(fn(el, this._ctx(el))); } catch (e) { console.error('Error dibujando', el, e); g.add(marcadorFalta('Error: ' + el.tipo)); } }
    else g.add(marcadorFalta('Tipo sin dibujo: ' + el.tipo));
    this.colocar(el, g);
    this.gElementos.add(g);
    this.objetos.set(el.id, g);
    // Contorno de las áreas
    const def = E.TIPOS[el.tipo];
    if (def && def.forma === 'area' && (this.o.editor || this.o.mostrarAreas)) {
      const col = (g.children[0] && g.children[0].userData.colorArea) || COLOR_AREA[el.tipo] || '#ffffff';
      const aro = this._aro(el.x, el.z, el.props.radio, col);
      aro.userData.elId = el.id; this.gAreas.add(aro);
      g.userData.aro = aro;
    }
    return g;
  }
  colocar(el, g) {
    g = g || this.objetos.get(el.id);
    if (!g) return;
    const def = E.TIPOS[el.tipo] || {};
    g.position.set(el.x, this._baseY(el), el.z);
    const area = def.forma === 'area';
    g.rotation.set(0, area ? 0 : (el.rotY || 0) * DEG, 0);
    g.scale.setScalar(area ? 1 : (el.escala || 1));
    g.traverse(o => { if (o.userData.alColocar) o.userData.alColocar(); });
  }
  // Pueblos completos: se construyen al acercarse la cámara (a menos de 900 m) y se quitan al alejarse (1200 m);
  // mientras tanto se ve la maqueta. Uno por vuelta, para no congelar la imagen.
  _pueblosCerca(camara, dt) {
    this._tPueblos = (this._tPueblos || 0) + dt;
    if (this._tPueblos < 0.4 || !this.esc) return;
    this._tPueblos = 0;
    this.pueblosVivos = this.pueblosVivos || new Map();
    const activos = this.o.pueblosReales !== false;
    const cp = camara.position;
    let construido = false;
    for (const el of this.esc.elementos) {
      if (el.tipo !== 'pueblo' || !el.props.cfg) continue;
      const d = Math.hypot(cp.x - el.x, cp.y - E.alturaEn(this.esc, el.x, el.z), cp.z - el.z);
      let vivo = this.pueblosVivos.get(el.id);
      if (vivo && (!activos || d > 1200)) { this._quitarPueblo(el.id); continue; }
      // si se ha movido un edificio con solar (la iglesia…) dentro del pueblo, se rehace
      if (vivo && vivo.firmaReservas != null && reservasDePueblo(this.esc, el, E.dentroTerrenoPueblo).firma !== vivo.firmaReservas && !construido) { this._quitarPueblo(el.id); vivo = null; }
      if (vivo || !activos || d > 900 || construido) continue;
      if (!window.VillageLib) {
        if (!this._cargandoPueblos) {
          this._cargandoPueblos = true;
          cargarGeneradorPueblos().catch(e => { console.warn(e); this.o.alAviso && this.o.alAviso('No se pudo cargar el generador de pueblos: ' + e.message); this.o.pueblosReales = false; })
            .finally(() => { this._cargandoPueblos = false; });
        }
        return;
      }
      const g = this.objetos.get(el.id);
      if (!g) continue;
      try {
        const rs = reservasDePueblo(this.esc, el, E.dentroTerrenoPueblo);
        const p = construirPueblo(window.VillageLib, el, g, (x, z) => E.alturaEn(this.esc, x, z), THREE, rs.pols);
        p.firmaReservas = rs.firma;
        this.pueblosVivos.set(el.id, p);
        g.traverse(o => { if (o.userData.maqueta) o.visible = false; });
      } catch (e) { console.warn('Pueblo', el.nombre, e); this.pueblosVivos.set(el.id, { destroy() {} }); }
      construido = true;
      if (this.o.alCambiar) this.o.alCambiar();
    }
  }
  _quitarPueblo(id) {
    const p = this.pueblosVivos && this.pueblosVivos.get(id);
    if (!p) return;
    p.destroy(); this.pueblosVivos.delete(id);
    const g = this.objetos.get(id);
    if (g) g.traverse(o => { if (o.userData.maqueta) o.visible = true; });
  }
  setPueblosReales(v) { this.o.pueblosReales = v; if (!v && this.pueblosVivos) for (const id of Array.from(this.pueblosVivos.keys())) this._quitarPueblo(id); }
  quitarElemento(id) {
    this._quitarPueblo(id);
    const g = this.objetos.get(id);
    if (!g) return;
    if (g.userData && g.userData.instanciada) {
      g.visible = false;
      this.objetos.delete(id);
      return;
    }
    this.gElementos.remove(g);
    g.traverse(o => { if (o.userData.alQuitar) o.userData.alQuitar(); });
    if (g.userData.aro) { this.gAreas.remove(g.userData.aro); g.userData.aro.geometry.dispose(); }
    this.mezcladores = this.mezcladores.filter(m => { let dentroG = false; m.raiz.traverseAncestors(a => { if (a === g) dentroG = true; }); return !dentroG; });
    g.traverse(o => {
      if (o.geometry && !o.geometry.userData?.casasGLB && !o.geometry.userData?.compartida
        && !Object.values(GEO_ARBOL).includes(o.geometry) && !GEO_ROCA.includes(o.geometry)) {
        o.geometry.dispose();
      }
    });
    this.objetos.delete(id);
  }
  _aro(x, z, r, color) {
    const n = Math.max(48, Math.min(256, Math.round(r))), pts = [];
    for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; pts.push(px, E.sueloEn(this.esc, px, pz) + 0.6, pz); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color, dashSize: 4, gapSize: 2.5, transparent: true, opacity: 0.9, depthTest: false }));
    l.computeLineDistances(); l.renderOrder = 5;
    return l;
  }
  setMostrarAreas(v) { this.o.mostrarAreas = v; this.gAreas.visible = v; }

  // --- Modelos .glb ---
  // ruta: 'local:<id>' (importado, en IndexedDB), 'rpg:<ruta>' (biblioteca del Creador RPG) o una URL
  resolverRuta(ruta) {
    if (ruta.startsWith('rpg:')) return (this.esc.enlaces.rpgBase || E.RPG_BASE).replace(/\/?$/, '/') + ruta.slice(4);
    const base = this.o.baseAssets != null ? this.o.baseAssets : (globalThis.MUNDOS_ASSETS || '');
    if (base && !/^(https?:|blob:|data:|local:|\/|\.|assets\/)/i.test(ruta)) return base + ruta;
    return ruta;
  }
  cargarModelo(ruta) {
    const clave = ruta.startsWith('local:') ? ruta : this.resolverRuta(ruta);
    if (this.modelos.has(clave)) return this.modelos.get(clave);
    const pr = (async () => {
      try {
        this._cargando = (this._cargando || 0) + 1; this.o.alCargar && this.o.alCargar(this._cargando);
        let gltf;
        if (ruta.startsWith('local:')) {
          const buf = this.o.cargarModeloLocal ? await this.o.cargarModeloLocal(ruta.slice(6)) : null;
          if (!buf) throw new Error('Modelo local no encontrado: ' + ruta);
          gltf = await this.loader.parseAsync(buf, '');
        } else gltf = await this.loader.loadAsync(clave);
        return { escena: gltf.scene, animaciones: gltf.animations || [] };
      } catch (e) {
        console.warn('No se pudo cargar el modelo', ruta, e);
        this.modelos.delete(clave);
        return null;
      } finally { this._cargando--; this.o.alCargar && this.o.alCargar(this._cargando); }
    })();
    this.modelos.set(clave, pr);
    return pr;
  }
  _animar(obj, anims, patron) {
    if (this.o.editor && !this.o.animarEnEditor) return;
    const mx = new THREE.AnimationMixer(obj);
    const rx = patron || /idle|reposo|espera|stand/i;
    const clip = anims.find(a => rx.test(a.name)) || anims.find(a => /idle|reposo|espera|stand/i.test(a.name)) || anims[0];
    const accion = mx.clipAction(clip); accion.play(); accion.time = Math.random() * clip.duration;
    mx.raiz = obj;
    this.mezcladores.push(mx);
  }
  _actualizarCullingElementos(camara, dt) {
    if (this.o.editor || !camara || !this.esc) return;
    const cp = camara.position;
    if (!this._ultCamCull) {
      this._ultCamCull = cp.clone();
      this._tCullEl = 9;
    } else {
      const jx = cp.x - this._ultCamCull.x, jz = cp.z - this._ultCamCull.z;
      if (jx * jx + jz * jz > 144) this._tCullEl = 9;
    }
    this._tCullEl = (this._tCullEl || 0) + dt;
    if (this._tCullEl < 0.15) return;
    this._tCullEl = 0;
    this._ultCamCull.copy(cp);
    const fx = this.foco ? this.foco.x : cp.x;
    const fz = this.foco ? this.foco.z : cp.z;
    const maxNpc2 = 68 * 68;
    const maxProp2 = 140 * 140;
    const hijos = this.gElementos.children;
    for (let i = 0; i < hijos.length; i++) {
      const g = hijos[i];
      const ud = g.userData;
      if (!ud || ud.forzarVisible) continue;
      const tipo = ud.elTipo;
      if (!tipo || TIPOS_SIEMPRE_VISIBLES.has(tipo)) {
        if (!g.visible) g.visible = true;
        continue;
      }
      const dxC = g.position.x - cp.x, dzC = g.position.z - cp.z;
      const dxF = g.position.x - fx, dzF = g.position.z - fz;
      const d2 = Math.min(dxC * dxC + dzC * dzC, dxF * dxF + dzF * dzF);
      g.visible = d2 <= (tipo === 'aldeano_npc' ? maxNpc2 : maxProp2);
    }
  }
  actualizar(dt, camara) {
    this.reloj += dt;
    const usarDin = !!(this.esc && this.esc.ambiente && this.esc.ambiente.cieloDinamico);
    if (camara) {
      this._ultimaCamara = camara;
      this._actualizarCullingElementos(camara, dt);
      this._actualizarOclusionCueva(camara, dt);
      this.vegetacion.actualizar(camara, dt);
      this.pradera.actualizar(camara, dt);
      this._pueblosCerca(camara, dt);
      this._tCsm = (this._tCsm || 0) + dt;
      if (usarDin && this.csm && this._tCsm > 0.12) {
        this._tCsm = 0;
        this._colocarSol(camara);
      }
    }
    this.tiempoAgua.value += dt;
    // Progresión solar dinámica suave alrededor de la Hora Dorada para sombras y reflejos vivos
    if (!this.o.editor && this.horaBase != null && this.reloj - (this._tSolDin || 0) > 1.2) {
      this._tSolDin = this.reloj;
      const deriva = Math.sin(this.reloj * 0.045) * 0.28;
      this.setHora(this.horaBase + deriva, false);
    }
    // el cielo hecho mapa de entorno: reflejo del agua y luz ambiente del cielo para el terreno, las rocas y los árboles
    // (los coches del juego llevan su propio envMap). Se rehace al cambiar la hora (como mucho cada 1,5 s)
    const luzCielo = this.o.luzCielo !== false;
    if ((this.matsAgua.length || luzCielo) && this._entornoPendiente && this.reloj - (this._tEntorno || -9) > 1.5) {
      this._entornoPendiente = false; this._tEntorno = this.reloj;
      this._ultimaHoraEntorno = this.hora;
      const domo = usarDin ? this.cieloDinamico : (this.modoCielo === 'foto' ? this.cieloFoto : null);
      const tex = this.entornoAgua.actualizar(this.cielo, this._colorNiebla || this.scene.fog.color, false, domo);
      for (const m of this.matsAgua) { if (!m.envMap) m.needsUpdate = true; m.envMap = tex; }
      if (luzCielo) { this.scene.environment = tex; this._ajustarLuzCielo(); }
    }
    // sombras de nubes en el terreno
    const uT = this.terreno && this.terreno.material && this.terreno.material.userData.u;
    if (uT && uT.uTiempo) { uT.uTiempo.value = this.reloj; uT.uSombraNubes.value = this._sombraNubes(); }
    if (this.cielo.material.uniforms.time) this.cielo.material.uniforms.time.value = this.reloj;
    if (this.cieloDinamico && this.cieloDinamico.malla.visible) this.cieloDinamico.actualizar(this.reloj);
    if (this.atmosferaVol && this.atmosferaVol.visible) {
      const tam = this.esc ? this.esc.terreno.tam : 1024;
      actualizarAtmosferaVolumetrica(this.atmosferaVol, {
        tiempo: this.reloj,
        camara,
        dirSol: this.dirSol,
        radio: Math.min(2600, Math.max(420, tam * 0.85)),
        baseY: this._rango ? this._rango.min - 10 : -10
      });
    }
    if (this.grupoCieloNocturno && this.grupoCieloNocturno.visible) {
      if (camara) this.grupoCieloNocturno.position.set(camara.position.x, 0, camara.position.z);
      for (const ct of this._cortinasAurora || []) {
        ct.malla.rotation.y = Math.sin(this.reloj * ct.vel) * 0.16;
        ct.malla.position.y = ct.baseY + Math.sin(this.reloj * 0.25 + ct.baseY) * 14;
      }
    }
    if (!this._vTmpMix) this._vTmpMix = new THREE.Vector3();
    for (const m of this.mezcladores) {
      if (camara && m.raiz) {
        m.raiz.getWorldPosition(this._vTmpMix);
        if (this._vTmpMix.distanceToSquared(camara.position) > 4225) continue;
      }
      m.update(dt);
    }
    if (this._monedasDatos && this._monedasDatos.length && this.monedasInst) {
      let hubo = false;
      for (let i = 0; i < this._monedasDatos.length; i++) {
        if (!this._monedasDatos[i].visible) continue;
        this._actualizarInstanciaMoneda(i, this.reloj);
        hubo = true;
      }
      if (hubo) {
        this.monedasInst.instanceMatrix.needsUpdate = true;
        if (this.monedasBiselInst) this.monedasBiselInst.instanceMatrix.needsUpdate = true;
      }
    }
    this.gElementos.traverse(o => {
      if (o.userData.girar) o.rotation.y += dt * 2.4;
      if (o.userData.flotar && o.visible) o.position.y = (o.userData.baseY || 1) + Math.sin(this.reloj * 3.2 + (o.parent ? o.parent.position.x : 0)) * 0.14;
      if (o.userData.animarCascada) o.userData.animarCascada(this.reloj, dt);
      if (o.userData.animar) o.userData.animar(this.reloj, dt);
    });
  }

  // --- Consultas ---
  // Punto del terreno bajo un rayo (marcha a lo largo del rayo sobre el mapa de alturas)
  rayoTerreno(rayo, conAgua) {
    const esc = this.esc;
    if (!esc) return null;
    const o = rayo.origin, d = rayo.direction;
    const pasoR = Math.max(0.5, E.paso(esc) * 0.5), max = esc.terreno.tam * 3;
    const suelo = (x, z) => conAgua ? E.sueloEn(esc, x, z) : E.alturaEn(esc, x, z);
    let tPrev = 0, prevSobre = o.y - suelo(o.x, o.z);
    if (prevSobre < 0) return null;
    // Avance con paso que crece con la distancia
    for (let t = pasoR; t < max; t += pasoR * (1 + t / 400)) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      const m = esc.terreno.tam / 2;
      if (Math.abs(x) > m * 1.5 || Math.abs(z) > m * 1.5) { if (d.y >= 0) return null; continue; }
      const sobre = y - suelo(x, z);
      if (sobre < 0 && E.dentro(esc, x, z)) {
        let a = tPrev, b = t;
        for (let k = 0; k < 18; k++) { const c = (a + b) / 2; const yy = o.y + d.y * c, xx = o.x + d.x * c, zz = o.z + d.z * c; if (yy - suelo(xx, zz) > 0) a = c; else b = c; }
        const tt = (a + b) / 2;
        return new THREE.Vector3(o.x + d.x * tt, o.y + d.y * tt, o.z + d.z * tt);
      }
      tPrev = t; prevSobre = sobre;
    }
    return null;
  }
  // Elemento bajo un rayo (devuelve su id)
  rayoElemento(raycaster) {
    const hits = raycaster.intersectObjects(this.gElementos.children, true);
    for (const h of hits) {
      if (h.object.isSprite) continue;
      let o = h.object;
      while (o && !o.userData.elId) o = o.parent;
      if (o) return { id: o.userData.elId, punto: h.point, dist: h.distance };
    }
    return null;
  }
}
