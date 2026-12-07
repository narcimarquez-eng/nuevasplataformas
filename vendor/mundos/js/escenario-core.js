// Núcleo de los escenarios, sin interfaz ni three.js: funciona en el navegador (window.Escenario) y en Node (require).
// Un escenario es un lienzo: terreno por mapa de alturas, materiales pintados, agua, caminos (curvas) y
// elementos colocados (formas básicas, naturaleza, marcas de juego, modelos .glb, pueblos, zonas, mazmorras…).
// Unidades en metros. El terreno está centrado en el origen: x y z van de -tam/2 a tam/2.
(function (raiz) {
  'use strict';

  const FORMATO = 'escenario-3d';
  const VERSION = 1;
  const RPG_BASE = 'https://narcimarquez-eng.github.io/Creador-de-mundos-Rpg/';

  // ---------------------------------------------------------------------------
  // 1. Utilidades: azar determinista, ruido, codificación
  // ---------------------------------------------------------------------------
  function mulberry32(a) {
    a = a >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function crearAzar(semilla) {
    const r = mulberry32(semilla);
    return {
      next: r,
      range: (a, b) => a + (b - a) * r(),
      int: (a, b) => Math.floor(a + (b - a + 1) * r()),
      pick: arr => arr[Math.floor(r() * arr.length)],
      chance: p => r() < p
    };
  }
  function hashTexto(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const suave = t => t * t * (3 - 2 * t);

  // Ruido de Perlin 2D con semilla
  function crearRuido(semilla) {
    const rng = mulberry32(semilla);
    const perm = new Uint8Array(256);
    for (let i = 0; i < 256; i++) perm[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
    const p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
    const GX = [1, -1, 1, -1, 1, -1, 0, 0], GY = [1, 1, -1, -1, 0, 0, 1, -1];
    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    function grad(h, x, y) { const g = h & 7; return GX[g] * x + GY[g] * y; }
    function ruido(x, y) {
      const X = Math.floor(x), Y = Math.floor(y);
      const xf = x - X, yf = y - Y;
      const xi = X & 255, yi = Y & 255;
      const u = fade(xf), v = fade(yf);
      const aa = p[p[xi] + yi], ab = p[p[xi] + yi + 1], ba = p[p[xi + 1] + yi], bb = p[p[xi + 1] + yi + 1];
      const x1 = lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u);
      const x2 = lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u);
      return lerp(x1, x2, v) * 1.414; // ~[-1, 1]
    }
    function fbm(x, y, oct, lac, gan) {
      let a = 1, f = 1, s = 0, n = 0;
      for (let o = 0; o < oct; o++) { s += a * ruido(x * f, y * f); n += a; a *= (gan || 0.5); f *= (lac || 2); }
      return s / n;
    }
    function crestas(x, y, oct) {
      let a = 1, f = 1, s = 0, n = 0, peso = 1;
      for (let o = 0; o < oct; o++) {
        let v = 1 - Math.abs(ruido(x * f, y * f));
        v *= v; v *= peso; peso = clamp(v * 2, 0, 1);
        s += a * v; n += a; a *= 0.5; f *= 2.05;
      }
      return s / n; // [0, 1]
    }
    return { ruido, fbm, crestas };
  }

  function bytesABase64(bytes) {
    if (typeof Buffer !== 'undefined' && typeof window === 'undefined') return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
    let s = '';
    const trozo = 0x8000;
    for (let i = 0; i < bytes.length; i += trozo) s += String.fromCharCode.apply(null, bytes.subarray(i, i + trozo));
    return btoa(s);
  }
  function base64ABytes(b64) {
    if (typeof Buffer !== 'undefined' && typeof window === 'undefined') { const b = Buffer.from(b64, 'base64'); return new Uint8Array(b.buffer, b.byteOffset, b.byteLength).slice(); }
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  const f32ABase64 = a => bytesABase64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  const base64AF32 = b => { const u = base64ABytes(b); return new Float32Array(u.buffer, u.byteOffset, u.byteLength / 4).slice(); };

  // ---------------------------------------------------------------------------
  // 2. Materiales del suelo y biomas
  // ---------------------------------------------------------------------------
  // id 0 = automático (según altura, pendiente y bioma)
  const MATERIALES = [
    { id: 0, nombre: 'Automático', color: '#888888' },
    { id: 1, nombre: 'Hierba', color: '#5b8a39' },
    { id: 2, nombre: 'Hierba seca', color: '#9c9a52' },
    { id: 3, nombre: 'Tierra', color: '#7b5b3b' },
    { id: 4, nombre: 'Roca', color: '#7c7873' },
    { id: 5, nombre: 'Arena', color: '#d9c58d' },
    { id: 6, nombre: 'Nieve', color: '#eef2f6' },
    { id: 7, nombre: 'Asfalto', color: '#4a4b4f' },
    { id: 8, nombre: 'Barro', color: '#4f3c2b' },
    { id: 9, nombre: 'Grava', color: '#9d958b' },
    { id: 10, nombre: 'Musgo', color: '#3d5c2b' },
    { id: 11, nombre: 'Ceniza', color: '#665c56' },
    { id: 12, nombre: 'Hielo', color: '#b9d9ea' },
    { id: 13, nombre: 'Baldosa', color: '#b3a48e' },
    // Rocas con foto real (assets/rocas/, las mismas que las rocas 3D): paredes, riscos y cumbres
    { id: 14, nombre: 'Granito', color: '#8a8580', piedra: 'granito' },
    { id: 15, nombre: 'Caliza gris', color: '#a3a19c', piedra: 'gris' },
    { id: 16, nombre: 'Roca con musgo', color: '#6e7357', piedra: 'musgo' },
    { id: 17, nombre: 'Roca en estratos', color: '#9a8a76', piedra: 'estratos' },
    { id: 18, nombre: 'Arenisca ocre', color: '#b48a5e', piedra: 'ocre' },
    { id: 19, nombre: 'Pizarra oscura', color: '#4d4c4f', piedra: 'oscura' }
  ];
  // Roca de las paredes, riscos y laderas de roca: material de una piedra
  const MATERIAL_PIEDRA = { granito: 14, gris: 15, musgo: 16, estratos: 17, ocre: 18, oscura: 19 };
  const ROCAS_PARED = [['auto', 'Según el bioma'], ['mezcla', 'Mezcla de dos (según el bioma)'], ['granito', 'Granito con líquenes'], ['gris', 'Caliza gris'],
    ['musgo', 'Roca con musgo'], ['estratos', 'Roca en estratos'], ['ocre', 'Arenisca ocre'], ['oscura', 'Pizarra oscura'], ['roca', 'Roca genérica (la de antes)']];
  const BIOMAS = {
    templado: { nombre: 'Templado', rocas: ['granito', 'gris'],  bajo: 5, medio: 1, alto: 4, cima: 6, empinado: 4, agua: '#2f6f8f' },
    desierto: { nombre: 'Desierto', rocas: ['ocre', 'estratos'],  bajo: 5, medio: 5, alto: 2, cima: 4, empinado: 4, agua: '#2b8a8f', tintePared: [1.22, 0.86, 0.64] },
    tropical: { nombre: 'Tropical', rocas: ['musgo', 'oscura'],  bajo: 5, medio: 1, alto: 10, cima: 4, empinado: 4, agua: '#1f9fa8', tintePared: [1.05, 0.92, 0.82] },
    nevado: { nombre: 'Nevado', rocas: ['gris', 'granito'],  bajo: 9, medio: 6, alto: 6, cima: 12, empinado: 4, agua: '#3d6f86' },
    volcanico: { nombre: 'Volcánico', rocas: ['gris', 'oscura'], bajo: 11, medio: 4, alto: 4, cima: 11, empinado: 19, agua: '#e85a1c', tintePared: [1.14, 0.96, 0.86] },
    otono: { nombre: 'Otoñal', rocas: ['estratos', 'musgo'],  bajo: 3, medio: 2, alto: 4, cima: 6, empinado: 4, agua: '#356b7d' },
    aurora: { nombre: 'Aurora', rocas: ['oscura', 'granito'], bajo: 6, medio: 12, alto: 4, cima: 6, empinado: 19, agua: '#1e6e8c', tintePared: [0.84, 0.94, 1.24] },
    medieval: { nombre: 'Medieval', rocas: ['granito', 'estratos'], bajo: 3, medio: 1, alto: 4, cima: 6, empinado: 15, agua: '#2d6878', tintePared: [0.96, 0.94, 0.90] },
    marisma: { nombre: 'Marisma', rocas: ['musgo', 'estratos'], bajo: 8, medio: 10, alto: 2, cima: 10, empinado: 16, agua: '#2c6e58', tintePared: [0.86, 0.94, 0.80] }
  };

  // ---------------------------------------------------------------------------
  // 3. Tipos de elemento (registro ampliable)
  // ---------------------------------------------------------------------------
  // Cada tipo: id, nombre, icono, grupo, forma ('punto' o 'area'), props por defecto y campos que se editan en el panel.
  // Campo: { k: 'ruta.de.la.prop', n: 'Nombre', t: 'num'|'rango'|'color'|'bool'|'texto'|'sel'|'glb'|'modelo', min, max, paso, op: [[valor, texto]] }
  const TIPOS = {};
  const GRUPOS = [
    { id: 'basicos', nombre: 'Formas básicas' },
    { id: 'naturaleza', nombre: 'Naturaleza' },
    { id: 'juego', nombre: 'Marcas de juego' },
    { id: 'modelos', nombre: 'Modelos GLB' },
    { id: 'puentes', nombre: 'Puentes' },
    { id: 'rpg', nombre: 'RPG (pueblos, zonas, mazmorras)' }
  ];
  function registrarTipo(def) {
    if (!def || !def.id) throw new Error('Tipo sin id');
    TIPOS[def.id] = Object.assign({ forma: 'punto', grupo: 'basicos', props: {}, campos: [], icono: '•' }, def);
    return TIPOS[def.id];
  }
  const COLOR = (k, n) => ({ k, n: n || 'Color', t: 'color' });
  const NUM = (k, n, min, max, paso) => ({ k, n, t: 'num', min, max, paso: paso || 0.5 });
  // Foto de la biblioteca del Creador de Pueblos (assets/texturas: 'madera/t01', 'piedra/t03'…); '' = solo color
  const TEX = { k: 'textura', n: 'Textura', t: 'textura' };

  registrarTipo({ id: 'caja', nombre: 'Caja', icono: '📦', grupo: 'basicos', props: { ancho: 4, alto: 4, fondo: 4, color: '#ffffff', textura: 'madera/t01' },
    campos: [NUM('ancho', 'Ancho', 0.1, 500), NUM('alto', 'Alto', 0.1, 500), NUM('fondo', 'Fondo', 0.1, 500), TEX, COLOR('color', 'Color (tiñe la textura)')] });
  registrarTipo({ id: 'plataforma', nombre: 'Plataforma', icono: '▬', grupo: 'basicos', props: { ancho: 8, grosor: 1, fondo: 8, color: '#8c7a6b', borde: '#5fa04a' },
    campos: [NUM('ancho', 'Ancho', 0.5, 500), NUM('fondo', 'Fondo', 0.5, 500), NUM('grosor', 'Grosor', 0.1, 50, 0.1),
      { k: 'estilo', n: 'Estilo', t: 'sel', op: [['color', 'Caja de colores'], ['islote', 'Islote de roca con césped'], ['piedra', 'Piedra plana'], ['madera', 'Tablones de madera']] },
      { k: 'piedra', n: 'Piedra (islote y piedra)', t: 'sel', op: [['granito', 'Granito con líquenes'], ['gris', 'Caliza gris'], ['musgo', 'Con musgo'], ['estratos', 'En estratos'], ['ocre', 'Arenisca ocre'], ['oscura', 'Pizarra oscura']] },
      TEX, COLOR('color', 'Color'), COLOR('borde', 'Color de arriba')] });
  registrarTipo({ id: 'rampa', nombre: 'Rampa', icono: '◢', grupo: 'basicos', props: { ancho: 8, alto: 3, largo: 12, color: '#9a8f80' },
    campos: [NUM('ancho', 'Ancho', 0.5, 200), NUM('alto', 'Alto', 0.1, 100), NUM('largo', 'Largo', 0.5, 300), TEX, COLOR('color')] });
  registrarTipo({ id: 'cilindro', nombre: 'Cilindro', icono: '⬭', grupo: 'basicos', props: { radio: 2, alto: 6, color: '#a0a4a8' },
    campos: [NUM('radio', 'Radio', 0.1, 200), NUM('alto', 'Alto', 0.1, 500), TEX, COLOR('color')] });
  registrarTipo({ id: 'esfera', nombre: 'Esfera', icono: '⚪', grupo: 'basicos', props: { radio: 3, color: '#c9b37a' },
    campos: [NUM('radio', 'Radio', 0.1, 200), COLOR('color')] });
  registrarTipo({ id: 'muro', nombre: 'Muro', icono: '🧱', grupo: 'basicos', props: { largo: 20, alto: 4, grosor: 1.2, color: '#ffffff', textura: 'piedra/t01' },
    campos: [NUM('largo', 'Largo', 0.5, 500), NUM('alto', 'Alto', 0.1, 100), NUM('grosor', 'Grosor', 0.1, 20, 0.1), TEX, COLOR('color', 'Color (tiñe la textura)')] });

  // Árboles con modelo .glb (glb/arboles/, preparados con tools/preparar-arboles.mjs). alto: altura del modelo en m.
  // sencillo: especie dibujada por código que los sustituye si se desactivan los árboles realistas.
  const ARBOLES_GLB = {
    liquidambar: { nombre: 'Liquidámbar', archivo: 'glb/arboles/liquidambar.glb', alto: 17.7, sencillo: 'roble' },
    cerezo_flor: { nombre: 'Cerezo en flor', archivo: 'glb/arboles/liquidambar.glb', alto: 13.5, sencillo: 'cerezo', cortezaPh: 'corteza_cerezo', copaPh: 'cerezo_copa', emissiveCopa: 0.30, escalaXZ: 1.06, escalaY: 1.02 },
    almendro_flor: { nombre: 'Almendro en flor', archivo: 'glb/arboles/liquidambar.glb', alto: 12.2, sencillo: 'almendro', cortezaPh: 'corteza_cerezo', copaPh: 'almendro_copa', emissiveCopa: 0.30, escalaXZ: 1.26, escalaY: 0.88 },
    pinsapo: { nombre: 'Pinsapo', archivo: 'glb/arboles/pinsapo.glb', alto: 19.3, sencillo: 'abeto' },
    pino_pinonero: { nombre: 'Pino piñonero', archivo: 'glb/arboles/pino_pinonero.glb', alto: 13.7, sencillo: 'pino' },
    palmera_datilera: { nombre: 'Palmera datilera', archivo: 'glb/arboles/palmera_datilera.glb', alto: 13.6, sencillo: 'palmera' }
  };
  function registrarArbolGlb(id, def) { ARBOLES_GLB[id] = def; ESPECIES.splice(ESPECIES.length - 1, 0, [id, def.nombre + ' (modelo)']); }
  // Mezcla de especies de «mixto» según el bioma: realistas y, si están desactivadas, sencillas
  const MEZCLA_BIOMA = {
    templado: ['liquidambar', 'cerezo_flor', 'almendro_flor', 'pinsapo', 'pino_pinonero'], desierto: ['palmera_datilera', 'cactus', 'seco'], tropical: ['palmera_datilera', 'liquidambar', 'cerezo_flor'],
    nevado: ['pinsapo', 'abeto'], volcanico: ['seco', 'pino_pinonero'], otono: ['liquidambar', 'cerezo_flor', 'abedul', 'seco'],
    aurora: ['pinsapo', 'cerezo_flor', 'abeto'], medieval: ['pinsapo', 'pino_pinonero', 'liquidambar'],
    marisma: ['liquidambar', 'pinsapo', 'abedul']
  };
  const ESPECIES = Object.entries(ARBOLES_GLB).map(([k, v]) => [k, v.nombre + ' (modelo)'])
    .concat([['roble', 'Roble sencillo'], ['cerezo', 'Cerezo sencillo'], ['almendro', 'Almendro sencillo'], ['pino', 'Pino sencillo'], ['abeto', 'Abeto sencillo'], ['palmera', 'Palmera sencilla'], ['abedul', 'Abedul sencillo'], ['seco', 'Árbol seco'], ['cactus', 'Cactus'], ['mixto', 'Mezcla según el bioma']]);
  registrarTipo({ id: 'arbol', nombre: 'Árbol', icono: '🌳', grupo: 'naturaleza', props: { especie: 'liquidambar', alto: 0 },
    campos: [{ k: 'especie', n: 'Especie', t: 'sel', op: ESPECIES.filter(e => e[0] !== 'mixto') }, NUM('alto', 'Altura (m, 0 = la del modelo)', 0, 60)] });
  // Rocas: forma (js/rocas.js la hace por código) y foto de piedra (assets/rocas/). El color tiñe la foto (el gris la deja igual).
  const FORMAS_ROCA = [['variada', 'Variadas'], ['canto', 'Canto rodado'], ['losa', 'Losa'], ['bloque', 'Bloque fracturado'], ['aguja', 'Aguja'], ['partida', 'Roca partida']];
  const PIEDRAS = [['mezcla', 'Mezcla'], ['granito', 'Granito con líquenes'], ['gris', 'Caliza gris'], ['musgo', 'Con musgo'], ['estratos', 'En estratos'], ['ocre', 'Arenisca ocre'], ['oscura', 'Pizarra oscura']];
  registrarTipo({ id: 'roca', nombre: 'Roca', icono: '🪨', grupo: 'naturaleza', props: { tam: 3, color: '#7d7a74', forma: 'variada', piedra: 'mezcla' },
    campos: [NUM('tam', 'Tamaño', 0.2, 100), { k: 'forma', n: 'Forma', t: 'sel', op: FORMAS_ROCA }, { k: 'piedra', n: 'Piedra', t: 'sel', op: PIEDRAS }, COLOR('color', 'Tinte')] });
  registrarTipo({ id: 'bosque', nombre: 'Bosque (área)', icono: '🌲', grupo: 'naturaleza', forma: 'area', radioDefecto: 40,
    props: { radio: 40, especie: 'mixto', densidad: 6, tamano: 1, altoMin: 6, altoMax: 13, rocas: 0.15, holgura: 0, sotobosque: 'natural', densidadSoto: 0.6, semilla: 1 },
    campos: [NUM('radio', 'Radio', 5, 2000, 1), { k: 'especie', n: 'Especie', t: 'sel', op: ESPECIES }, NUM('densidad', 'Árboles cada 1000 m²', 0.2, 40, 0.2),
      NUM('tamano', 'Tamaño de los árboles con modelo (×)', 0.3, 3, 0.05),
      NUM('altoMin', 'Altura mínima (sencillos)', 1, 60), NUM('altoMax', 'Altura máxima (sencillos)', 1, 60), NUM('rocas', 'Rocas (proporción)', 0, 1, 0.05),
      NUM('holgura', 'Espacio libre junto a los caminos (m)', 0, 40, 0.5),
      // Sotobosque: lo que crece bajo los árboles (js/pradera.js). «Natural»: hierba de sombra, menos flores y una orla de hierba alta en el borde
      { k: 'sotobosque', n: 'Sotobosque', t: 'sel', op: [['natural', 'Natural (hierba de sombra y orla)'], ['hierba', 'Hierba'], ['hierbaAlta', 'Hierba alta'], ['flores', 'Flores'], ['prado', 'Como el prado de fuera'], ['nada', 'Suelo limpio']] },
      NUM('densidadSoto', 'Densidad del sotobosque', 0, 1, 0.05), NUM('semilla', 'Semilla', 1, 99999, 1)] });
  registrarTipo({ id: 'rocas', nombre: 'Pedregal (área)', icono: '⛰', grupo: 'naturaleza', forma: 'area', radioDefecto: 25,
    props: { radio: 25, cantidad: 30, tamMin: 0.6, tamMax: 4, color: '#7d7a74', forma: 'variada', piedra: 'mezcla', semilla: 1 },
    campos: [NUM('radio', 'Radio', 2, 1000, 1), NUM('cantidad', 'Cantidad', 1, 600, 1), NUM('tamMin', 'Tamaño mínimo', 0.1, 50, 0.1), NUM('tamMax', 'Tamaño máximo', 0.1, 80, 0.1),
      { k: 'forma', n: 'Formas', t: 'sel', op: FORMAS_ROCA }, { k: 'piedra', n: 'Piedra', t: 'sel', op: PIEDRAS }, COLOR('color', 'Tinte'), NUM('semilla', 'Semilla', 1, 99999, 1)] });
  registrarTipo({ id: 'riscos', nombre: 'Riscos (área)', icono: '🪨', grupo: 'naturaleza', forma: 'area', radioDefecto: 60,
    props: { radio: 60, cantidad: 12, altoMin: 6, altoMax: 22, piedra: 'auto', pendiente: true, semilla: 1 },
    campos: [NUM('radio', 'Radio', 5, 2000, 1), NUM('cantidad', 'Riscos', 1, 200, 1), NUM('altoMin', 'Altura mínima (m)', 1, 120, 0.5), NUM('altoMax', 'Altura máxima (m)', 1, 160, 0.5),
      { k: 'piedra', n: 'Piedra', t: 'sel', op: [['auto', 'La de las paredes del terreno']].concat(PIEDRAS.filter(q => q[0] !== 'mezcla')).concat([['mezcla', 'Mezcla']]) },
      { k: 'pendiente', n: 'En las laderas empinadas y cumbres', t: 'bool' }, NUM('semilla', 'Semilla', 1, 99999, 1)] });
  // Lámina de agua rectangular a una altura dada (pozas, ríos encajados en un cañón…): solo se ve donde el suelo queda por debajo
  registrarTipo({ id: 'agua', nombre: 'Lámina de agua', icono: '🌊', grupo: 'naturaleza', props: { ancho: 20, largo: 20, color: '#2f6f8f', corriente: 0 },
    campos: [NUM('ancho', 'Ancho', 1, 2000), NUM('largo', 'Largo', 1, 2000), COLOR('color', 'Color del agua'), NUM('corriente', 'Corriente (0 = quieta)', 0, 3, 0.1)] });
  registrarTipo({ id: 'lago', nombre: 'Lago (área)', icono: '💧', grupo: 'naturaleza', forma: 'area', radioDefecto: 30,
    props: { radio: 30, nivel: 0, color: '#2f6f8f', excavar: true, forma: 1 },
    campos: [NUM('radio', 'Radio', 3, 2000, 1), NUM('nivel', 'Altura del agua (sobre el suelo del centro)', -20, 20, 0.1), COLOR('color', 'Color del agua'),
      NUM('forma', 'Semilla de la forma de la orilla', 1, 99999, 1)] });

  // Puentes (.glb del Creador de Pueblos y del puerto de Riotinto/Odiel). Todos cruzan a lo largo de su eje X local.
  // vano: largo del modelo (m); calzada: ancho transitable; extremo / centro: altura del tablero en los extremos y en
  // el centro sobre su base; rampa: hace falta subir el camino hasta el tablero.
  const PUENTES = {
    romano: { nombre: 'Romano de dos arcos', archivo: 'glb/puente0.glb', vano: 16.07, calzada: 3.12, extremo: 3.63, centro: 4.1 },
    torreon: { nombre: 'Medieval con torreón', archivo: 'glb/puente1.glb', vano: 22, calzada: 2.72, extremo: 0.91, centro: 3.31 },
    madera: { nombre: 'Madera con arcos', archivo: 'glb/puente3.glb', vano: 11.49, calzada: 2.96, extremo: 1.18, centro: 2.0 },
    riotinto: { nombre: 'Muelle de Riotinto (Odiel)', archivo: 'glb/muelle_riotinto_odiel_juego_web.glb', vano: 16.2, calzada: 3.6, extremo: 2.26, centro: 2.26 },
    muelle: { nombre: 'Muelle recto de hierro', archivo: 'glb/muelle_recto_juego_web.glb', vano: 12.2, calzada: 3.6, extremo: 2.26, centro: 2.26 }
  };
  registrarTipo({ id: 'puente', nombre: 'Puente', icono: '🌉', grupo: 'puentes', props: { modelo: 'romano', largo: 0, ancho: 0, camino: '' },
    campos: [{ k: 'modelo', n: 'Modelo', t: 'sel', op: Object.entries(PUENTES).map(([k, v]) => [k, v.nombre]) },
      NUM('largo', 'Largo (m, 0 = el del modelo)', 0, 200, 0.5), NUM('ancho', 'Ancho de la calzada (m, 0 = el del modelo)', 0, 40, 0.5)] });

  registrarTipo({ id: 'inicio', nombre: 'Punto de inicio', icono: '🚩', grupo: 'juego', props: { color: '#2ecc71' }, campos: [COLOR('color')] });
  registrarTipo({ id: 'meta', nombre: 'Meta', icono: '🏁', grupo: 'juego', props: { ancho: 14, alto: 6 }, campos: [NUM('ancho', 'Ancho', 2, 80), NUM('alto', 'Alto', 2, 30)] });
  registrarTipo({ id: 'checkpoint', nombre: 'Punto de control', icono: '⛳', grupo: 'juego', props: { orden: 1, ancho: 12, alto: 5, color: '#3498db' },
    campos: [NUM('orden', 'Orden', 1, 999, 1), NUM('ancho', 'Ancho', 2, 80), NUM('alto', 'Alto', 2, 30), COLOR('color')] });
  registrarTipo({ id: 'moneda', nombre: 'Coleccionable', icono: '🪙', grupo: 'juego', props: { color: '#f1c40f', tam: 1 }, campos: [COLOR('color'), NUM('tam', 'Tamaño', 0.2, 10, 0.1)] });
  registrarTipo({ id: 'potenciador', nombre: 'Potenciador', icono: '⚡', grupo: 'juego',
    props: { poder: 'turbo', duracion: 9 },
    campos: [{ k: 'poder', n: 'Poder', t: 'sel', op: [['turbo', 'Turbo velocidad'], ['supersalto', 'Supersalto + doble salto'], ['iman', 'Imán de monedas'], ['escudo', 'Escudo salvavidas']] }, NUM('duracion', 'Duración (s)', 2, 30, 1)] });
  registrarTipo({ id: 'obstaculo', nombre: 'Obstáculo giratorio', icono: '🌀', grupo: 'juego',
    props: { subtipo: 'barra', radio: 4.2, vel: 1.65, fase: 0, alto: 0.75 },
    campos: [NUM('radio', 'Radio', 1.5, 12, 0.2), NUM('vel', 'Velocidad (rad/s)', -5, 5, 0.1), NUM('alto', 'Altura eje', 0.3, 4, 0.1)] });
  registrarTipo({ id: 'casita', nombre: 'Casita de aldea', icono: '🏠', grupo: 'rpg',
    props: { modoCasa: 'glb', modeloGlb: 'casa_andaluza_5v', variante: 'cabana', ancho: 7.8, fondo: 6.8, alto: 5.2, escalaCasa: 1, semilla: 1 },
    campos: [NUM('ancho', 'Ancho', 3, 16, 0.5), NUM('fondo', 'Fondo', 3, 16, 0.5), NUM('alto', 'Alto', 2.5, 12, 0.5)] });
  registrarTipo({ id: 'pieza_pueblo', nombre: 'Pieza de pueblo', icono: '⛲', grupo: 'rpg',
    props: { pieza: 'fuente', escala: 1 },
    campos: [{ k: 'pieza', n: 'Pieza', t: 'texto' }, NUM('escala', 'Escala', 0.3, 3, 0.1)] });
  registrarTipo({ id: 'puesto_mercado', nombre: 'Puesto de mercado', icono: '🎪', grupo: 'rpg',
    props: { puesto: 'puesto_frutas', escala: 1 },
    campos: [{ k: 'puesto', n: 'Puesto', t: 'texto' }, NUM('escala', 'Escala', 0.3, 3, 0.1)] });
  registrarTipo({ id: 'estrella_aldea', nombre: 'Estrella de aldea', icono: '⭐', grupo: 'juego',
    props: { aldeaId: 1, orden: 1 },
    campos: [NUM('aldeaId', 'Aldea', 1, 20, 1), NUM('orden', 'Orden', 1, 10, 1)] });
  registrarTipo({ id: 'gema_secreta', nombre: 'Gema secreta', icono: '💎', grupo: 'juego',
    props: { color: '#10b981', tam: 1.0 },
    campos: [COLOR('color'), NUM('tam', 'Tamaño', 0.5, 2, 0.1)] });
  registrarTipo({ id: 'aro_tiempo', nombre: 'Aro de tiempo', icono: '⏱', grupo: 'juego',
    props: { segundos: 5, radio: 2.2 },
    campos: [NUM('segundos', 'Segundos extra', 1, 20, 1), NUM('radio', 'Radio', 1, 6, 0.2)] });
  registrarTipo({ id: 'carril_movil', nombre: 'Carril de plataforma móvil', icono: '↔', grupo: 'juego',
    props: { ejeLocal: 'x', amp: 2.2 },
    campos: [{ k: 'ejeLocal', n: 'Eje', t: 'texto' }, NUM('amp', 'Amplitud', 0.5, 10, 0.1)] });
  registrarTipo({ id: 'aldeano_npc', nombre: 'Aldeano animado', icono: '🧑', grupo: 'rpg',
    props: { variante: 0, gesto: 'reposo', alto: 1.72, archivo: '' },
    campos: [NUM('variante', 'Variante', 0, 10, 1), { k: 'gesto', n: 'Gesto', t: 'texto' }, NUM('alto', 'Altura', 1, 2.5, 0.05)] });
  registrarTipo({ id: 'puerta_ciudad', nombre: 'Puerta amurallada de ciudad', icono: '🏰', grupo: 'rpg',
    props: { vano: 13.6, alto: 5.6 },
    campos: [NUM('vano', 'Vano del arco', 8, 24, 0.2), NUM('alto', 'Altura del adarve', 4, 10, 0.2)] });
  registrarTipo({ id: 'torre_campanario', nombre: 'Torre del campanario', icono: '🔔', grupo: 'rpg',
    props: { ancho: 3.8, alto: 6.4 },
    campos: [NUM('ancho', 'Ancho base', 2.5, 7, 0.2), NUM('alto', 'Altura terraza', 4, 12, 0.2)] });
  registrarTipo({ id: 'guirnalda_calle', nombre: 'Guirnalda de calle', icono: '🎏', grupo: 'rpg',
    props: { ancho: 15, alto: 5.4 },
    campos: [NUM('ancho', 'Ancho', 6, 30, 0.5), NUM('alto', 'Altura', 3, 10, 0.2)] });
  registrarTipo({ id: 'criatura_patrulla', nombre: 'Criatura patrullera', icono: '👾', grupo: 'juego',
    props: { especie: 'setita', habilidad: 'embestidor', radio: 0.62, alto: 1.05, amp: 2.3, vel: 1.5, fase: 0, ejeLocal: 'x' },
    campos: [{ k: 'especie', n: 'Especie', t: 'texto' }, { k: 'habilidad', n: 'Habilidad', t: 'texto' }, NUM('amp', 'Amplitud', 0.5, 8, 0.1), NUM('vel', 'Velocidad', 0.4, 4, 0.1)] });
  registrarTipo({ id: 'roca_rodante', nombre: 'Roca rodante', icono: '🪨', grupo: 'juego',
    props: { sIni: 20, sFin: 4, lat: 0, radio: 0.96, vel: 6.8, fase: 0 },
    campos: [NUM('radio', 'Radio', 0.5, 2.5, 0.1), NUM('vel', 'Velocidad', 2, 16, 0.5)] });
  registrarTipo({ id: 'cueva_roca', nombre: 'Boca de cueva de rocas', icono: '🕳', grupo: 'juego',
    props: { radio: 1.45 },
    campos: [NUM('radio', 'Radio boca', 0.8, 3, 0.1)] });
  registrarTipo({ id: 'zanja_roca', nombre: 'Sumidero de rocas', icono: '🕳', grupo: 'juego',
    props: { radio: 1.25 },
    campos: [NUM('radio', 'Radio sumidero', 0.8, 3, 0.1)] });
  registrarTipo({ id: 'trampa_pinchos', nombre: 'Trampa de pinchos retráctiles', icono: '🗡', grupo: 'juego',
    props: { ancho: 2.4, fondo: 2.4, periodo: 3.4, fase: 0 },
    campos: [NUM('ancho', 'Ancho', 1.2, 6, 0.2), NUM('periodo', 'Periodo (s)', 1.8, 8, 0.2)] });
  registrarTipo({ id: 'pendulo', nombre: 'Péndulo oscilante', icono: '🪓', grupo: 'juego',
    props: { altoPivote: 6.0, largoBrazo: 5.05, radioMaza: 0.82, angMax: 0.68, vel: 1.75, fase: 0 },
    campos: [NUM('angMax', 'Ángulo máx.', 0.2, 1.2, 0.05), NUM('vel', 'Velocidad', 0.5, 4, 0.1)] });
  registrarTipo({ id: 'geiser', nombre: 'Géiser / Surtidor', icono: '🌋', grupo: 'juego',
    props: { radio: 0.92, altoChorro: 3.5, periodo: 4.2, fase: 0 },
    campos: [NUM('altoChorro', 'Altura chorro', 1.5, 8, 0.2), NUM('periodo', 'Periodo (s)', 2, 10, 0.2)] });
  registrarTipo({ id: 'tunel_cueva', nombre: 'Túnel de cueva', icono: '🕳', grupo: 'juego',
    props: { ancho: 10.6, alto: 7.4, largo: 10.6, cristal: '#38bdf8', esBoca: false },
    campos: [NUM('ancho', 'Ancho', 6, 16, 0.5), NUM('alto', 'Alto', 5, 12, 0.5), NUM('largo', 'Largo', 4, 24, 0.5)] });
  registrarTipo({ id: 'cortina_cascada', nombre: 'Cascada animada', icono: '💧', grupo: 'juego',
    props: { ancho: 8.2, alto: 9.6, lado: 1 },
    campos: [NUM('ancho', 'Ancho', 3, 18, 0.5), NUM('alto', 'Alto', 4, 18, 0.5)] });
  registrarTipo({ id: 'torre_castillo', nombre: 'Torreón de castillo', icono: '🏰', grupo: 'juego',
    props: { radio: 2.3, alto: 8.5, conTejado: true },
    campos: [NUM('radio', 'Radio', 1.4, 5, 0.2), NUM('alto', 'Alto', 4, 18, 0.5)] });
  registrarTipo({ id: 'tramo_almena', nombre: 'Tramo de muralla almenada', icono: '🧱', grupo: 'juego',
    props: { largo: 6.4, alto: 1.05, conEstandarte: true },
    campos: [NUM('largo', 'Largo', 3, 14, 0.2), NUM('alto', 'Alto', 0.6, 2.5, 0.1)] });
  registrarTipo({ id: 'junco_marisma', nombre: 'Juncal de marisma', icono: '🌾', grupo: 'naturaleza',
    props: { radio: 1.6, alto: 2.2, conNenufar: true, conLuciernagas: true },
    campos: [NUM('radio', 'Radio', 0.6, 4, 0.2), NUM('alto', 'Alto', 1.0, 4.5, 0.2)] });
  registrarTipo({ id: 'cascada', nombre: 'Cascada realista', icono: '💧', grupo: 'naturaleza',
    props: { ancho: 6.5, alto: 14, salto: 3.2, estiloAgua: 'cristalina', bruma: 0.9, rocas: true, poza: true, semilla: 1 },
    campos: [NUM('ancho', 'Ancho', 2, 18, 0.5), NUM('alto', 'Alto', 3, 36, 0.5)] });
  registrarTipo({ id: 'arco_roca', nombre: 'Arco de roca natural', icono: '⛰', grupo: 'naturaleza',
    props: { vano: 16, alto: 11, grosor: 4.2, espesor: 2.6, semilla: 1 },
    campos: [NUM('vano', 'Vano', 6, 32, 0.5), NUM('alto', 'Alto', 3, 24, 0.5)] });
  registrarTipo({ id: 'puerta_monumental', nombre: 'Puerta monumental', icono: '⛩', grupo: 'pueblo',
    props: { estilo: 'durin', ancho: 8.0, alto: 9.8, grosor: 2.4, modoApertura: 'cercania', velocidad: 0.9, runasBrillo: 1.5, antorchas: true, semilla: 1 },
    campos: [NUM('ancho', 'Ancho', 3, 20, 0.5), NUM('alto', 'Alto', 4, 24, 0.5)] });
  registrarTipo({ id: 'hoguera', nombre: 'Hoguera con brasas', icono: '🔥', grupo: 'pueblo',
    props: { estilo: 'campamento', tam: 1.25, intensidad: 12, alcance: 28, semilla: 1 },
    campos: [NUM('tam', 'Tamaño', 0.5, 3, 0.1)] });
  registrarTipo({ id: 'cristal_magico', nombre: 'Cúmulo de cristal mágico', icono: '💎', grupo: 'naturaleza',
    props: { color: 'mithril', tam: 1.7, cantidad: 9, brillo: 1.6, alcance: 22, semilla: 1 },
    campos: [NUM('tam', 'Tamaño', 0.5, 4, 0.1)] });
  registrarTipo({ id: 'ruina', nombre: 'Ruina antigua con hiedra', icono: '🏛', grupo: 'pueblo',
    props: { estilo: 'arco_roto', ancho: 11, alto: 8.5, musgo: 0.9, hiedra: true, escombros: true, semilla: 1 },
    campos: [NUM('ancho', 'Ancho', 5, 24, 0.5), NUM('alto', 'Alto', 4, 18, 0.5)] });
  registrarTipo({ id: 'fauna', nombre: 'Bandada / fauna viva', icono: '🕊', grupo: 'naturaleza',
    props: { especie: 'pajaros', cantidad: 16, radio: 28, altura: 18, velocidad: 1.0, semilla: 1 },
    campos: [NUM('cantidad', 'Cantidad', 4, 40, 1), NUM('radio', 'Radio', 6, 80, 1)] });
  registrarTipo({ id: 'monolito', nombre: 'Monolito rúnico', icono: '🗿', grupo: 'pueblo',
    props: { estilo: 'obelisco_runico', tam: 1.4, colorRunas: '#4ae6ff', musgo: 0.75, luz: true, semilla: 1 },
    campos: [NUM('tam', 'Tamaño', 0.6, 2.5, 0.1)] });
  registrarTipo({ id: 'molino', nombre: 'Molino medieval de aspas', icono: '🌬', grupo: 'pueblo',
    props: { estilo: 'viento', alto: 12.5, radioAspas: 5.6, velocidad: 1.0, semilla: 1 },
    campos: [NUM('alto', 'Alto', 5, 20, 0.5)] });
  registrarTipo({ id: 'arbol_ez', nombre: 'Árbol EZ PBR', icono: '🌳', grupo: 'naturaleza',
    props: { preset: 'roble_real', alto: 12, seed: 101 },
    campos: [NUM('alto', 'Alto', 4, 24, 0.5)] });
  registrarTipo({ id: 'cueva_real', nombre: 'Cueva abovedada real', icono: '🕳', grupo: 'naturaleza',
    props: { ancho: 10.4, alto: 7.8, fondo: 32, tunel: true, perfilBoveda: 'moria', iluminacion: 'cristales', suelo: 'piedra', semilla: 1 },
    campos: [NUM('ancho', 'Ancho', 5, 16, 0.5), NUM('fondo', 'Fondo', 10, 60, 1)] });
  registrarTipo({ id: 'puente_colgante_real', nombre: 'Puente colgante real', icono: '🌉', grupo: 'pueblo',
    props: { estilo: 'cuerda', ancho: 4.4, largo: 24, flecha: 1.5, antorchas: false, balanceo: true, semilla: 1 },
    campos: [NUM('ancho', 'Ancho', 2, 10, 0.2), NUM('largo', 'Largo', 8, 60, 1)] });
  registrarTipo({ id: 'portal_magico', nombre: 'Portal mágico real', icono: '🌀', grupo: 'juego',
    props: { estilo: 'arcano', ancho: 3.8, alto: 5.6, destX: null, destY: null, destZ: null, semilla: 1 },
    campos: [NUM('ancho', 'Ancho', 2.4, 8, 0.2)] });
  registrarTipo({ id: 'cofre_real', nombre: 'Cofre del tesoro real', icono: '🧰', grupo: 'juego',
    props: { estilo: 'real', tam: 1.3, botin: 'oro', monedas: 10, sinLlave: true, grupoId: 'artesanal', semilla: 1 },
    campos: [NUM('tam', 'Tamaño', 0.7, 2.2, 0.1)] });
  registrarTipo({ id: 'rastrillo_castillo', nombre: 'Rastrillo levadizo', icono: '⛓', grupo: 'juego',
    props: { ancho: 6.2, alto: 5.8, periodo: 4.0, fase: 0 },
    campos: [NUM('ancho', 'Ancho', 3, 12, 0.2), NUM('periodo', 'Periodo (s)', 2, 8, 0.2)] });
  registrarTipo({ id: 'mecanismo', nombre: 'Mecanismo interactivo', icono: '⚙', grupo: 'juego',
    props: { variante: 'placa', efecto: 'abrir_rastrillo', radio: 1.45, duracion: 9.0, radioEfecto: 28 },
    campos: [{ k: 'variante', n: 'Tipo', t: 'texto' }, { k: 'efecto', n: 'Efecto', t: 'texto' }, NUM('duracion', 'Duración (s)', 2, 25, 0.5)] });
  registrarTipo({ id: 'jefe_bioma', nombre: 'Guardián de bioma', icono: '👑', grupo: 'juego',
    props: { especie: 'golem', nombre: 'Gólem de Musgo y Piedra', vidaMax: 3, radioArena: 8.5 },
    campos: [{ k: 'especie', n: 'Especie', t: 'texto' }, { k: 'nombre', n: 'Nombre', t: 'texto' }, NUM('vidaMax', 'Vida', 1, 6, 1)] });
  registrarTipo({ id: 'canal_tobogan_agua', nombre: 'Canal de tobogán acuático', icono: '🌊', grupo: 'juego',
    props: { puntos: [], ancho: 7.4, esLava: false }, campos: [NUM('ancho', 'Ancho', 4, 12, 0.5)] });
  registrarTipo({ id: 'corriente_termica', nombre: 'Corriente térmica ascendente', icono: '💨', grupo: 'juego',
    props: { radio: 2.3, alto: 8.5, fuerza: 24, color: '#fde68a' },
    campos: [NUM('radio', 'Radio', 1.2, 5, 0.2), NUM('alto', 'Altura', 4, 16, 0.5)] });
  registrarTipo({ id: 'tirolina', nombre: 'Tirolina aérea', icono: '🚡', grupo: 'juego',
    props: { dx: 0, dy: -2, dz: 18, vel: 13.5 },
    campos: [NUM('dx', 'Delta X', -50, 50, 0.5), NUM('dy', 'Delta Y', -25, 10, 0.5), NUM('dz', 'Delta Z', -50, 50, 0.5)] });
  registrarTipo({ id: 'llave_cofre', nombre: 'Llave de tesoro', icono: '🔑', grupo: 'juego',
    props: { grupoId: '1' }, campos: [{ k: 'grupoId', n: 'Grupo', t: 'texto' }] });
  registrarTipo({ id: 'cofre_tesoro', nombre: 'Cofre del tesoro', icono: '🧰', grupo: 'juego',
    props: { grupoId: '1', monedas: 8 }, campos: [{ k: 'grupoId', n: 'Grupo', t: 'texto' }, NUM('monedas', 'Monedas', 3, 20, 1)] });
  registrarTipo({ id: 'zona_viento', nombre: 'Zona de viento lateral', icono: '💨', grupo: 'juego',
    props: { ancho: 11, largo: 12, alto: 7.5, dirX: 1, dirZ: 0, fuerza: 7.4, color: '#bae6fd' },
    campos: [NUM('ancho', 'Ancho', 4, 24, 0.5), NUM('largo', 'Largo', 4, 30, 0.5), NUM('fuerza', 'Fuerza', 2, 16, 0.2)] });
  registrarTipo({ id: 'canon_lanzador', nombre: 'Cañón lanzador', icono: '💣', grupo: 'juego',
    props: { dx: 0, dy: 2, dz: 22, duracion: 1.45, alturaArco: 7.2 },
    campos: [NUM('dx', 'Delta X', -90, 90, 0.5), NUM('dy', 'Delta Y', -30, 40, 0.5), NUM('dz', 'Delta Z', -90, 90, 0.5)] });
  registrarTipo({ id: 'medallon_estrella', nombre: 'Medallón Estrella', icono: '🌟', grupo: 'juego',
    props: { indice: 1, color: '#facc15', tam: 1.15 },
    campos: [NUM('indice', 'Índice', 1, 3, 1), NUM('tam', 'Tamaño', 0.5, 2.5, 0.05)] });
  registrarTipo({ id: 'portal_atajo', nombre: 'Portal de atajo', icono: '🌀', grupo: 'juego',
    props: { destX: 0, destY: 0, destZ: 0, dx: 0, dy: 2, dz: 14, color: '#a855f7' },
    campos: [NUM('dx', 'Delta X', -80, 80, 0.5), NUM('dy', 'Delta Y', -25, 25, 0.5), NUM('dz', 'Delta Z', -80, 80, 0.5)] });
  registrarTipo({ id: 'luz', nombre: 'Luz', icono: '💡', grupo: 'juego', props: { color: '#ffd38a', intensidad: 40, alcance: 30 },
    campos: [COLOR('color'), NUM('intensidad', 'Intensidad', 0, 2000, 1), NUM('alcance', 'Alcance (m)', 1, 300, 1)] });
  registrarTipo({ id: 'cartel', nombre: 'Cartel', icono: '🪧', grupo: 'juego', props: { texto: 'Cartel', color: '#8b5a2b' }, campos: [{ k: 'texto', n: 'Texto', t: 'texto' }, COLOR('color')] });
  registrarTipo({ id: 'camara', nombre: 'Punto de vista', icono: '🎥', grupo: 'juego', props: { altura: 12, inclinacion: -20 },
    campos: [NUM('altura', 'Altura de la cámara', 0, 500, 0.5), NUM('inclinacion', 'Inclinación (°)', -89, 45, 1)] });

  registrarTipo({ id: 'glb', nombre: 'Modelo GLB', icono: '🧊', grupo: 'modelos', props: { modelo: '', alturaObjetivo: 0, sombras: true },
    campos: [{ k: 'modelo', n: 'Modelo', t: 'glb' }, NUM('alturaObjetivo', 'Ajustar a altura (m, 0 = original)', 0, 500, 0.1), { k: 'sombras', n: 'Sombras', t: 'bool' }] });

  const ESTILOS_PUEBLO = [['andaluz', 'Andaluz (casas encaladas)'], ['l2_fantasy', 'Fantasía (L2)'], ['european', 'Europeo'], ['fortified', 'Fortificado'], ['trade', 'Comercio'], ['dwarven', 'Enano'], ['elven', 'Élfico'], ['desert', 'Desierto'], ['nordic', 'Nórdico'], ['oriental', 'Oriental'], ['swamp', 'Pantano']];
  registrarTipo({ id: 'pueblo', nombre: 'Pueblo', icono: '🏘', grupo: 'rpg', forma: 'area', radioDefecto: 100,
    props: { radio: 100, nivel: 1, cfg: null, notas: '' },
    campos: [{ k: 'cfg.size', n: 'Tamaño (2 aldea – 5 ciudadela)', t: 'rango', min: 2, max: 5, paso: 1 }, { k: 'cfg.style', n: 'Estilo', t: 'sel', op: ESTILOS_PUEBLO },
      { k: 'cfg.casas', n: 'Casas', t: 'sel', op: [['variada', 'Las del estilo'], ['andaluza', 'Andaluzas encaladas'], ['glb', 'Entramado y cabaña'], ['original', 'Piedra y tejado'], ['madera', 'Madera'], ['mixta', 'Piedra y madera']] },
      { k: 'cfg.seed', n: 'Semilla', t: 'num', min: 1, max: 99999, paso: 1 }, { k: 'cfg.hasWalls', n: 'Murallas', t: 'bool' }, { k: 'cfg.hasRiver', n: 'Río', t: 'bool' },
      NUM('nivel', 'Nivel', 1, 99, 1), { k: 'notas', n: 'Notas', t: 'texto' }],
    accion: 'pueblo' });
  registrarTipo({ id: 'zona', nombre: 'Zona de combate', icono: '⚔', grupo: 'rpg', forma: 'area', radioDefecto: 60,
    props: { radio: 60, subtipo: 'caza', nivelMin: 1, nivelMax: 5, enemigos: [], semilla: 1 },
    campos: [NUM('radio', 'Radio', 5, 2000, 1), { k: 'subtipo', n: 'Tipo', t: 'sel', op: [['caza', 'Caza'], ['elite', 'Élite'], ['jefe', 'Jefe'], ['pvp', 'PvP'], ['segura', 'Segura'], ['arena', 'Arena / circuito']] },
      NUM('nivelMin', 'Nivel mínimo', 1, 99, 1), NUM('nivelMax', 'Nivel máximo', 1, 99, 1), NUM('semilla', 'Semilla de colocación', 1, 99999, 1)],
    accion: 'zona' });
  registrarTipo({ id: 'mazmorra', nombre: 'Mazmorra', icono: '🕳', grupo: 'rpg', props: { nivel: 10, dungeon: null },
    campos: [NUM('nivel', 'Nivel', 1, 99, 1)], accion: 'mazmorra' });
  registrarTipo({ id: 'enemigo', nombre: 'Enemigo', icono: '🐉', grupo: 'rpg', props: { modelo: '', alturaObjetivo: 2.4, nivel: 1 },
    campos: [{ k: 'modelo', n: 'Modelo', t: 'modelo', grupo: 'enemigos' }, NUM('alturaObjetivo', 'Altura (m)', 0.2, 60, 0.1), NUM('nivel', 'Nivel', 1, 99, 1)] });

  function leerRuta(obj, ruta) { return ruta.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }
  function escribirRuta(obj, ruta, valor) {
    const ks = ruta.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = {}; o = o[ks[i]]; }
    o[ks[ks.length - 1]] = valor;
  }

  // Configuración del Creador de Pueblos (misma forma que defaultTownCfg de Creador-de-mundos-Rpg/js/world-core.js)
  function cfgPuebloPorDefecto(semilla, size) {
    const r = crearAzar(semilla || 1);
    const style = r.pick(['l2_fantasy', 'european', 'fortified', 'trade']);
    size = size || 3;
    return {
      style, terrainType: r.pick(['plains', 'valley', 'hills']), relief: r.int(20, 60), seed: r.int(1, 99999), size,
      houseDensity: r.int(65, 95), specialCount: clamp(size * 2 + r.int(-1, 1), 2, 10), maxFloors: r.int(2, 3), roadWidth: 7.0,
      trazado: 'manzanas', curve: Math.round(r.range(2, 9) * 2) / 2, treeDensity: r.int(55, 85),
      hasWalls: size >= 3, hasRiver: false, hasMagic: true, hasProps: true, hasLamps: true, hasFences: true, hasGardens: true,
      time: 'day', rotation: 0, exits: []
    };
  }
  function radioPueblo(size) { return 42 + size * 14 + 30; }

  // ---------------------------------------------------------------------------
  // 4. Escenario: creación, terreno y alturas
  // ---------------------------------------------------------------------------
  function nuevoId(esc, pref) { return (pref || 'e') + '_' + (esc.nextId++); }

  function crearVacio(opts) {
    opts = opts || {};
    const tam = clamp(Math.round(opts.tam || 1024), 64, 16384);
    const res = [65, 129, 257, 513].includes(opts.res) ? opts.res : 257;
    const ahora = new Date().toISOString();
    return {
      format: FORMATO, version: VERSION,
      id: opts.id || ('esc-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36)),
      nombre: opts.nombre || 'Escenario sin nombre',
      descripcion: opts.descripcion || '',
      plantilla: opts.plantilla || 'vacio',
      semilla: opts.semilla || 1,
      nextId: 1,
      creado: ahora, actualizado: ahora,
      terreno: {
        tam, res,
        bioma: opts.bioma || 'templado',
        gen: Object.assign({ tipo: 'plano', escala: 300, altura: 40, octavas: 5, base: 0, semilla: opts.semilla || 1 }, opts.gen || {}),
        alturas: new Float32Array(res * res),
        materiales: new Uint8Array(res * res),
        vegetacion: new Uint8Array(res * res), // hierba, trigo, flores… pintados (ver codVegetacion); 0 = automático
        hierbaAuto: 0.6,                        // densidad de la hierba automática sobre los suelos de hierba (0 = sin)
        agua: { activa: false, nivel: 0, color: null },
        bordes: 'cortado' // 'cortado' (se ve el borde) o 'infinito' (suelo que se extiende)
      },
      ambiente: { hora: 13, niebla: 0.35, nubes: 0.4, cielo: 'foto' },   // cielo: 'foto' (fotos 360°) o 'procedural'
      caminos: [],
      elementos: [],
      enlaces: { rpgBase: RPG_BASE },
      glbs: {} // modelos importados: { id: { nombre, bytes(base64 solo al exportar con modelos) } }
    };
  }

  function paso(esc) { return esc.terreno.tam / (esc.terreno.res - 1); }
  function idx(esc, i, j) { return j * esc.terreno.res + i; }
  function xDe(esc, i) { return -esc.terreno.tam / 2 + i * paso(esc); }
  function aRejilla(esc, x, z) { const p = paso(esc), m = esc.terreno.tam / 2; return { gi: (x + m) / p, gj: (z + m) / p }; }
  function dentro(esc, x, z) { const m = esc.terreno.tam / 2; return x >= -m && x <= m && z >= -m && z <= m; }

  // Altura del terreno en un punto (interpolación bilineal)
  function alturaEn(esc, x, z) {
    const t = esc.terreno, r = t.res, h = t.alturas;
    const g = aRejilla(esc, x, z);
    const gi = clamp(g.gi, 0, r - 1.0001), gj = clamp(g.gj, 0, r - 1.0001);
    const i = Math.floor(gi), j = Math.floor(gj), fx = gi - i, fz = gj - j;
    const a = h[j * r + i], b = h[j * r + i + 1], c = h[(j + 1) * r + i], d = h[(j + 1) * r + i + 1];
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
  }
  // Altura del suelo visible: terreno o agua (lo que esté más alto)
  function sueloEn(esc, x, z) {
    const h = alturaEn(esc, x, z);
    const a = esc.terreno.agua;
    return a && a.activa ? Math.max(h, a.nivel) : h;
  }
  function pendienteIdx(esc, i, j) {
    const t = esc.terreno, r = t.res, h = t.alturas, p = paso(esc);
    const i0 = Math.max(0, i - 1), i1 = Math.min(r - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(r - 1, j + 1);
    const dx = (h[j * r + i1] - h[j * r + i0]) / ((i1 - i0) * p);
    const dz = (h[j1 * r + i] - h[j0 * r + i]) / ((j1 - j0) * p);
    return Math.hypot(dx, dz);
  }
  // Rango de alturas guardado (para los materiales automáticos punto a punto). Se olvida al cambiar el terreno.
  const cacheRango = new WeakMap();
  function rangoCache(esc) {
    let r = cacheRango.get(esc.terreno.alturas);
    if (!r) { r = rangoAlturas(esc); cacheRango.set(esc.terreno.alturas, r); }
    return r;
  }
  function olvidarRango(esc) { cacheRango.delete(esc.terreno.alturas); }
  function rangoAlturas(esc) {
    const h = esc.terreno.alturas;
    let mn = Infinity, mx = -Infinity;
    for (let k = 0; k < h.length; k++) { if (h[k] < mn) mn = h[k]; if (h[k] > mx) mx = h[k]; }
    return { min: mn, max: mx };
  }

  // Material automático según bioma, altura y pendiente
  function materialAuto(esc, i, j, rango) {
    const t = esc.terreno, b = BIOMAS[t.bioma] || BIOMAS.templado;
    const h = t.alturas[j * t.res + i];
    const s = pendienteIdx(esc, i, j);
    if (s > 0.85) return rocaPared(esc, i, j, b.empinado);
    const agua = t.agua && t.agua.activa ? t.agua.nivel : -Infinity;
    if (h < agua + 1.2) return b.bajo;
    const r = rango || rangoAlturas(esc);
    const base = Math.max(r.min, agua === -Infinity ? r.min : agua);
    const span = Math.max(1, r.max - base);
    const rel = (h - base) / span;
    if (t.cotaNieve != null ? h > t.cotaNieve : (rel > 0.82 && r.max - base > 40)) return b.cima === 4 ? rocaPared(esc, i, j, 4) : b.cima; // cotaNieve: altura fija (opcional)
    if (rel > 0.6 && s > 0.45) return b.alto === 4 ? rocaPared(esc, i, j, 4) : b.alto;
    return b.medio;
  }
  // Piedra de las paredes en (i, j) según terreno.rocaPared: 'auto' (la del bioma), 'mezcla' (dos del bioma por manchas
  // de ~150 m), una piedra concreta o 'roca' (la genérica de antes, material 4)
  const ruidoRocas = new Map();
  function piedraPared(esc, x, z) {
    const t = esc.terreno, b = BIOMAS[t.bioma] || BIOMAS.templado, modo = t.rocaPared || 'auto';
    if (modo === 'roca') return null;
    if (MATERIAL_PIEDRA[modo]) return modo;
    const par = b.rocas || ['granito', 'gris'];
    if (modo !== 'mezcla') return par[0];
    const sem = (t.gen && t.gen.semilla) || 1;
    let N = ruidoRocas.get(sem);
    if (!N) { N = crearRuido(sem * 131 + 7); ruidoRocas.set(sem, N); }
    return N.fbm(x / 150, z / 150, 2) > 0.05 ? par[1] : par[0];
  }
  function rocaPared(esc, i, j, porDefecto) {
    const pd = piedraPared(esc, xDe(esc, i), xDe(esc, j));
    return pd ? MATERIAL_PIEDRA[pd] : porDefecto;
  }

  function materialEn(esc, i, j, rango) {
    const m = esc.terreno.materiales[j * esc.terreno.res + i];
    return m || materialAuto(esc, i, j, rango);
  }

  // Genera las alturas a partir de los parámetros de esc.terreno.gen
  const TIPOS_TERRENO = [['plano', 'Plano'], ['colinas', 'Colinas'], ['montanas', 'Montañas'], ['isla', 'Isla'], ['archipielago', 'Archipiélago'],
    ['valle', 'Valle'], ['dunas', 'Dunas'], ['mesetas', 'Mesetas (escalones)'], ['canon', 'Cañón'], ['crater', 'Cráter / volcán'],
    ['canones', 'Cañones con repisas'], ['desfiladero', 'Desfiladeros entre montañas'], ['mesas', 'Mesas y agujas de roca'],
    ['acantilados', 'Costa de acantilados'], ['tepuis', 'Tepuis (mesetas gigantes)']];

  // ---------------------------------------------------------------------------
  // Relieve llamativo: cañones, desfiladeros, mesas, agujas, acantilados. Todo se mide en metros: el borde de una
  // forma es la curva donde un ruido vale un umbral, y la distancia a ella sale del valor y del gradiente del ruido,
  // así las paredes quedan verticales (unos pocos metros) sea cual sea la escala.
  // ---------------------------------------------------------------------------
  const suaveEntre = (a, b, x) => suave(clamp((x - a) / (b - a), 0, 1));
  function hash2(sem, i, j) {
    let h = (sem ^ Math.imul(i, 0x27D4EB2D) ^ Math.imul(j, 0x165667B1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85EBCA6B); h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  // Distancia (m) con signo a la curva f = umbral; positiva donde f > umbral
  function distanciaCurva(f, x, z, umbral) {
    const e = 2, v = f(x, z) - (umbral || 0);
    const gx = (f(x + e, z) - f(x - e, z)) / (2 * e), gz = (f(x, z + e) - f(x, z - e)) / (2 * e);
    return v / Math.max(1e-7, Math.hypot(gx, gz));
  }
  // Perfil de una pared en escalones: 0 en el fondo (t <= 0) y 1 arriba (t >= 1), con `n` repisas planas
  function perfilEscalones(t, n) {
    if (t <= 0) return 0; if (t >= 1) return 1;
    let s = 0;
    for (let k = 0; k < n; k++) { const c = (k + 0.5) / n; s += suaveEntre(c - 0.18 / n, c + 0.18 / n, t) / n; }
    return s;
  }
  // Cañón: cauce = ceros de un ruido deformado. Devuelve metros a restar (0..1 de profundidad) en (x, z)
  function crearCanones(N, escala, opts) {
    const o = Object.assign({ ancho: 60, repisas: 3, sinuoso: 0.35 }, opts || {});
    const campo = (x, z) => {
      const wx = x + N.ruido(x / (escala * 0.6) + 5.2, z / (escala * 0.6) - 1.3) * escala * o.sinuoso;
      const wz = z + N.ruido(x / (escala * 0.6) - 7.7, z / (escala * 0.6) + 3.1) * escala * o.sinuoso;
      return N.fbm(wx / escala, wz / escala, 2);
    };
    return function profundidad(x, z) {
      const v = campo(x, z);
      if (Math.abs(v) > 0.25) return 0;
      const d = Math.abs(distanciaCurva(campo, x, z, 0));
      const ancho = o.ancho * (0.75 + 0.5 * (N.ruido(x / (escala * 0.5) + 11, z / (escala * 0.5) - 4) * 0.5 + 0.5));
      if (d >= ancho) return 0;
      const t = d / ancho;
      return 1 - perfilEscalones((t - 0.12) / 0.88, o.repisas);   // fondo plano en el 12 % central
    };
  }
  // Mesas: terrazas de paredes verticales donde un ruido supera varios umbrales (devuelve 0..1, nº de pisos)
  function crearMesas(N, escala, pisos, umbral0) {
    const campo = (x, z) => N.fbm(x / escala + 31.7, z / escala - 12.9, 3);
    return function altura(x, z) {
      const v = campo(x, z);
      if (v < umbral0 - 0.05) return 0;
      const e = 2;
      const g = Math.max(1e-7, Math.hypot((campo(x + e, z) - campo(x - e, z)) / (2 * e), (campo(x, z + e) - campo(x, z - e)) / (2 * e)));
      let s = 0;
      for (let k = 0; k < pisos; k++) {
        const d = (v - (umbral0 + k * 0.13)) / g;           // metros hacia dentro del piso k
        s += 0.88 * suaveEntre(-2.5, 2.5, d) + 0.12 * suaveEntre(-30, -2, d);   // pared y talud de derrubios
      }
      return s / pisos;
    };
  }
  // Agujas de roca: columnas sueltas, como mucho una por celda. Devuelve la altura de la aguja (m) en (x, z)
  function crearAgujas(semilla, celda, prob, radio, alto) {
    return function aguja(x, z, peso) {
      const i = Math.floor(x / celda), j = Math.floor(z / celda);
      if (hash2(semilla, i, j) > prob * (peso == null ? 1 : peso)) return 0;
      const r = radio * (0.7 + 0.6 * hash2(semilla + 1, i, j));
      const px = (i + 0.2 + 0.6 * hash2(semilla + 2, i, j)) * celda, pz = (j + 0.2 + 0.6 * hash2(semilla + 3, i, j)) * celda;
      const d = Math.hypot(x - px, z - pz);
      if (d > r * 2.2) return 0;
      const H = alto * (0.6 + 0.8 * hash2(semilla + 4, i, j));
      return H * (0.86 * (1 - suaveEntre(r * 0.8, r, d)) + 0.14 * (1 - suaveEntre(r, r * 2.2, d)));
    };
  }

  function formasRelieve(g, N, H, m) {
    const E = Math.max(10, g.escala || 300), sem = ((g.semilla || 1) * 2654435761) >>> 0;
    const cosas = {
      canon: crearCanones(N, E * 1.1, { ancho: clamp(E * 0.16, 18, 220), repisas: 3 }),
      garganta: crearCanones(N, E * 1.3, { ancho: clamp(E * 0.05, 8, 60), repisas: 1, sinuoso: 0.5 }),
      mesa: crearMesas(N, E * 0.55, 3, 0.05),
      tepui: crearMesas(N, E * 0.9, 1, 0.12),
      aguja: crearAgujas(sem, clamp(E * 0.3, 40, 400), 0.3, clamp(E * 0.025, 5, 30), H * 0.55),
      farallon: crearAgujas(sem + 7, clamp(E * 0.2, 30, 300), 0.35, clamp(E * 0.02, 5, 22), H * 0.9)
    };
    cosas.costa = (x, z) => {
      const esc1 = 1 / E, f = (a, b) => N.fbm(a * esc1 * 0.8 + 3.3, b * esc1 * 0.8 - 7.1, clamp(g.octavas || 5, 1, 8)) + 0.12 - Math.pow(Math.hypot(a, b) / m, 3) * 0.55;
      return distanciaCurva(f, x, z, 0);
    };
    return cosas;
  }

  function generarTerreno(esc, gen) {
    const t = esc.terreno;
    if (gen) t.gen = Object.assign({}, t.gen, gen);
    const g = t.gen, r = t.res, m = t.tam / 2;
    const N = crearRuido((g.semilla || 1) * 7919 + 13);
    const esc1 = 1 / Math.max(10, g.escala || 300);
    const H = g.altura == null ? 40 : g.altura, oct = clamp(g.octavas || 5, 1, 8), base = g.base || 0;
    const formas = formasRelieve(g, N, H, m);
    for (let j = 0; j < r; j++) {
      for (let i = 0; i < r; i++) {
        const x = -m + i * t.tam / (r - 1), z = -m + j * t.tam / (r - 1);
        const nx = x * esc1, nz = z * esc1;
        const d = Math.hypot(x, z) / m; // 0 centro, 1 borde
        let h = 0;
        switch (g.tipo) {
          case 'plano': h = N.fbm(nx * 2, nz * 2, 3) * 0.3; break;
          case 'colinas': h = (N.fbm(nx, nz, oct) * 0.5 + 0.5) * H; break;
          case 'montanas': { const c = N.crestas(nx, nz, oct); h = Math.pow(c, 1.6) * H + N.fbm(nx * 3, nz * 3, 3) * H * 0.05; break; }
          case 'isla': { const f = N.fbm(nx, nz, oct) * 0.45 + 0.55 - Math.pow(d, 2.2) * 1.1; h = f * H; break; }
          case 'archipielago': { const f = N.fbm(nx * 1.6, nz * 1.6, oct) * 0.9 + 0.12 - Math.pow(d, 3) * 0.8; h = f * H; break; }
          case 'valle': { const v = Math.abs(x + N.fbm(nz * 0.7, 3.1, 3) * m * 0.25) / m; h = (Math.pow(v, 1.4) * 0.9 + N.fbm(nx, nz, oct) * 0.18) * H; break; }
          case 'dunas': { const w = N.fbm(nx * 0.6, nz * 0.6, 2) * 3; h = (Math.abs(Math.sin(nx * 9 + w + nz * 2.5)) * 0.55 + N.fbm(nx * 1.5, nz * 1.5, oct) * 0.45) * H * 0.5; break; }
          case 'mesetas': { const f = (N.fbm(nx, nz, oct) * 0.5 + 0.5) * H; const st = Math.max(2, H / 6); const k = Math.floor(f / st); const fr = (f - k * st) / st; h = (k + suave(clamp((fr - 0.75) * 4, 0, 1))) * st; break; }
          case 'canon': { const c = 1 - Math.abs(N.fbm(nx * 0.8, nz * 0.8, 3)); const v = Math.pow(c, 10); h = (1 - v) * H + N.fbm(nx * 4, nz * 4, 3) * H * 0.04; break; }
          case 'canones': {
            // Altiplano suave cortado por una red de cañones con repisas, y alguna aguja en el fondo
            const alti = (0.82 + N.fbm(nx * 0.7, nz * 0.7, oct) * 0.18) * H;
            const p = formas.canon(x, z);
            h = alti - p * Math.min(H * 0.85, alti - H * 0.04) + formas.aguja(x, z, p > 0.92 ? 1 : 0) + N.fbm(nx * 6, nz * 6, 2) * H * 0.012;
            break;
          }
          case 'desfiladero': {
            // Montañas de crestas con gargantas estrechas y verticales que las atraviesan
            const c = N.crestas(nx, nz, oct);
            const monte = (0.35 + Math.pow(c, 1.4) * 0.65) * H;
            const p = formas.garganta(x, z);
            h = monte - p * Math.max(0, monte - H * 0.08);
            break;
          }
          case 'mesas': {
            const llano = (N.fbm(nx * 1.3, nz * 1.3, oct) * 0.5 + 0.5) * H * 0.12;
            h = llano + formas.mesa(x, z) * H + formas.aguja(x, z, 1);
            break;
          }
          case 'tepuis': {
            const llano = (N.fbm(nx, nz, oct) * 0.5 + 0.5) * H * 0.1;
            const t = formas.tepui(x, z);
            h = llano + t * H + (t > 0.98 ? N.fbm(nx * 5, nz * 5, 3) * H * 0.03 : 0);
            break;
          }
          case 'acantilados': {
            // Tierra que cae en vertical al mar (nivel 0): la costa es la curva c = 0 de un ruido
            const c = N.fbm(nx * 0.8 + 3.3, nz * 0.8 - 7.1, oct) + 0.12 - Math.pow(d, 3) * 0.55;
            if (c > -0.03) {
              const dm = formas.costa(x, z);                // metros tierra adentro desde el borde
              const alto = H * (0.55 + 0.45 * (N.ruido(nx * 1.7 + 9, nz * 1.7) * 0.5 + 0.5));
              const tierra = alto * (0.9 * suaveEntre(-1.5, 2.5, dm) + 0.1 * suaveEntre(-12, 0, dm)) + Math.max(0, c) * H * 0.6;
              h = dm < -12 ? -H * 0.12 : tierra - (1 - suaveEntre(-12, -1.5, dm)) * H * 0.12;
            } else h = -H * 0.12 + c * H * 0.3;
            h += formas.farallon(x, z, c < 0 ? suaveEntre(-0.14, -0.04, c) : 0);   // farallones solo cerca de la costa
            break;
          }
          case 'crater': { const anillo = Math.exp(-Math.pow((d - 0.18) / 0.09, 2)); const cono = Math.max(0, 1 - d * 1.6); h = (cono * 0.75 + anillo * 0.35 - (d < 0.18 ? (0.18 - d) * 2.4 : 0)) * H + N.fbm(nx * 2, nz * 2, oct) * H * 0.08; break; }
          default: h = 0;
        }
        t.alturas[j * r + i] = h + base;
      }
    }
    if (g.riscos > 0) ponerRiscos(esc, N, g.riscos);
    return esc;
  }

  // Riscos en las laderas altas y empinadas: bandas de roca con paredes verticales (escalones de la ladera) y
  // peñascos que asoman. riscos: 0–1. Solo donde ya hay pendiente y altura, así los valles y llanos no cambian.
  // Riscos en las laderas de un escenario ya hecho (los circuitos diseñados los ponen después de modelar el relieve)
  function riscosEnLaderas(esc, fuerza, semilla) {
    ponerRiscos(esc, crearRuido((semilla || (esc.terreno.gen && esc.terreno.gen.semilla) || 1) * 7919 + 13), fuerza);
  }
  function ponerRiscos(esc, N, fuerza) {
    const t = esc.terreno, r = t.res, h = t.alturas, p = paso(esc), m = t.tam / 2;
    const orig = h.slice();
    const rg = rangoAlturas(esc), agua = t.agua && t.agua.activa ? t.agua.nivel : rg.min;
    const span = Math.max(1, rg.max - Math.max(rg.min, agua));
    const escalon = clamp(span * 0.06, 4, 30);                // alto de cada banda de roca
    const L = clamp(escalon * 3, 12, 90);                      // tamaño de los peñascos
    for (let j = 1; j < r - 1; j++) for (let i = 1; i < r - 1; i++) {
      const k = j * r + i, h0 = orig[k];
      const dx = (orig[k + 1] - orig[k - 1]) / (2 * p), dz = (orig[k + r] - orig[k - r]) / (2 * p);
      const s = Math.hypot(dx, dz);
      const rel = (h0 - Math.max(rg.min, agua)) / span;
      const x = -m + i * p, z = -m + j * p;
      // dónde hay riscos: laderas de más de ~25° en la mitad alta, con manchas para que no sea todo igual
      const mancha = suaveEntre(-0.15, 0.2, N.fbm(x / (L * 6) + 40.3, z / (L * 6) - 17.1, 2));
      const w = fuerza * suaveEntre(0.35, 0.75, s) * suaveEntre(0.25, 0.55, rel) * mancha;
      if (w <= 0.001) continue;
      // escalones: la ladera se rompe en rellanos y paredes (desplazados con ruido para que no sean curvas de nivel)
      const hd = h0 + N.ruido(x / (L * 1.7) + 7.7, z / (L * 1.7)) * escalon * 0.6;
      const kk = Math.floor(hd / escalon), fr = hd / escalon - kk;
      const escal = (kk + suaveEntre(0.68, 0.9, fr)) * escalon - (hd - h0);
      // peñascos: crestas de un ruido que asoman como bloques de borde vivo
      const c = 1 - Math.abs(N.ruido(x / L - 3.1, z / L + 9.4));
      const pena = suaveEntre(0.78, 0.86, c) * escalon * 0.9 + suaveEntre(0.9, 0.97, c) * escalon * 0.6;
      h[k] = lerp(h0, escal, Math.min(1, w * 1.2)) + pena * w;
    }
    olvidarRango(esc);
  }

  // ---------------------------------------------------------------------------
  // 5. Pinceles (esculpir y pintar). Devuelven la región cambiada en índices de rejilla.
  // ---------------------------------------------------------------------------
  function regionPincel(esc, x, z, radio) {
    const r = esc.terreno.res, p = paso(esc), g = aRejilla(esc, x, z), rr = radio / p;
    return { i0: clamp(Math.floor(g.gi - rr), 0, r - 1), i1: clamp(Math.ceil(g.gi + rr), 0, r - 1), j0: clamp(Math.floor(g.gj - rr), 0, r - 1), j1: clamp(Math.ceil(g.gj + rr), 0, r - 1) };
  }
  function caida(d, radio) { if (d >= radio) return 0; return 0.5 * (Math.cos(Math.PI * d / radio) + 1); }

  // op: { modo: 'subir'|'bajar'|'suavizar'|'aplanar'|'ruido'|'nivel'|'meseta'|'canon'|'terrazas', x, z, radio,
  //       fuerza (m por aplicación o 0–1), objetivo (altura donde empieza el trazo), alto (m de la meseta o del cañón),
  //       repisas (escalones de las paredes del cañón), escalon (m de cada terraza) }
  function esculpir(esc, op) {
    const t = esc.terreno, r = t.res, h = t.alturas, p = paso(esc);
    const reg = regionPincel(esc, op.x, op.z, op.radio);
    const f0 = op.fuerza == null ? 1 : op.fuerza;
    const N = op.modo === 'ruido' ? crearRuido(op.semilla || 99) : null;
    const orig = op.modo === 'suavizar' ? h.slice() : null;
    for (let j = reg.j0; j <= reg.j1; j++) {
      for (let i = reg.i0; i <= reg.i1; i++) {
        const x = -t.tam / 2 + i * p, z = -t.tam / 2 + j * p;
        const w = caida(Math.hypot(x - op.x, z - op.z), op.radio);
        if (w <= 0) continue;
        const k = j * r + i;
        switch (op.modo) {
          case 'subir': h[k] += f0 * w; break;
          case 'bajar': h[k] -= f0 * w; break;
          case 'suavizar': {
            let s = 0, n = 0;
            for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
              const ii = i + di, jj = j + dj;
              if (ii < 0 || jj < 0 || ii >= r || jj >= r) continue;
              s += orig[jj * r + ii]; n++;
            }
            h[k] = lerp(orig[k], s / n, clamp(f0, 0, 1) * w);
            break;
          }
          case 'aplanar': case 'nivel': h[k] = lerp(h[k], op.objetivo, clamp(f0, 0, 1) * w); break;
          case 'ruido': h[k] += N.ruido(x * 0.08, z * 0.08) * f0 * w; break;
          case 'meseta': {
            // Sube hasta objetivo + alto con una pared vertical en el borde del pincel
            const d = Math.hypot(x - op.x, z - op.z), borde = Math.max(p * 1.2, op.radio * 0.12);
            const meta = op.objetivo + (op.alto == null ? 15 : op.alto);
            const pared = 1 - suaveEntre(op.radio - borde, op.radio, d);
            if (meta > h[k]) h[k] = lerp(h[k], meta, pared * clamp(f0 * 3, 0, 1));
            break;
          }
          case 'canon': {
            // Excava hasta objetivo − profundidad, con fondo plano y paredes en escalones
            const d = Math.hypot(x - op.x, z - op.z);
            const prof = op.alto == null ? 15 : op.alto;
            const t = d / op.radio;
            const fondo = op.objetivo - prof * (1 - perfilEscalones((t - 0.3) / 0.7, op.repisas || 2));
            if (fondo < h[k]) h[k] = lerp(h[k], fondo, clamp(f0 * 3, 0, 1));
            break;
          }
          case 'terrazas': {
            const st = Math.max(0.5, op.escalon || 6);
            const kk = Math.floor(h[k] / st), fr = h[k] / st - kk;
            const meta = (kk + suaveEntre(0.72, 0.95, fr)) * st;
            h[k] = lerp(h[k], meta, clamp(f0, 0, 1) * w);
            break;
          }
        }
      }
    }
    return reg;
  }

  // Pinta material (0 = volver a automático). Borde con algo de mezcla para que no quede recortado.
  function pintar(esc, op) {
    const t = esc.terreno, r = t.res, p = paso(esc);
    const reg = regionPincel(esc, op.x, op.z, op.radio);
    const rnd = mulberry32(Math.floor((op.x * 31 + op.z * 17) * 100) ^ 0x9e3779b9);
    for (let j = reg.j0; j <= reg.j1; j++) {
      for (let i = reg.i0; i <= reg.i1; i++) {
        const x = -t.tam / 2 + i * p, z = -t.tam / 2 + j * p;
        const w = caida(Math.hypot(x - op.x, z - op.z), op.radio);
        if (w <= 0) continue;
        if (w > 0.45 || rnd() < w * 2) t.materiales[j * r + i] = op.material | 0;
      }
    }
    return reg;
  }

  // Allana un área circular hacia una altura (por defecto la media del centro), con transición suave en el borde.
  function allanarArea(esc, x, z, radio, objetivo, margen) {
    const t = esc.terreno, r = t.res, p = paso(esc);
    margen = margen == null ? Math.max(6, radio * 0.35) : margen;
    if (objetivo == null) {
      let s = 0, n = 0;
      for (let a = 0; a < 16; a++) { const ang = a / 16 * Math.PI * 2; s += alturaEn(esc, x + Math.cos(ang) * radio * 0.5, z + Math.sin(ang) * radio * 0.5); n++; }
      s += alturaEn(esc, x, z) * 4; n += 4;
      objetivo = s / n;
    }
    const reg = regionPincel(esc, x, z, radio + margen);
    for (let j = reg.j0; j <= reg.j1; j++) for (let i = reg.i0; i <= reg.i1; i++) {
      const d = Math.hypot(-t.tam / 2 + i * p - x, -t.tam / 2 + j * p - z);
      if (d > radio + margen) continue;
      const w = d <= radio ? 1 : suave(1 - (d - radio) / margen);
      const k = j * r + i;
      t.alturas[k] = lerp(t.alturas[k], objetivo, w);
    }
    return { region: reg, altura: objetivo };
  }

  // ---------------------------------------------------------------------------
  // 5b. Vegetación baja: hierba, trigo, flores, hierba alta y bambú (se dibuja con js/pradera.js)
  // ---------------------------------------------------------------------------
  // Cada punto de la rejilla guarda un byte: 0 = automático (hierba según el suelo), 255 = nada (borrado a mano),
  // 1–250 = tipo pintado y densidad: 1 + tipo·50 + (densidad − 1), con densidad 1–50.
  const PRADERA = [['hierba', 'Hierba'], ['trigo', 'Trigo'], ['flores', 'Flores'], ['hierbaAlta', 'Hierba alta'], ['bambu', 'Bambú']];
  const VEG_NADA = 255;
  function codVegetacion(tipo, densidad) {
    const t = typeof tipo === 'number' ? tipo : PRADERA.findIndex(p => p[0] === tipo);
    if (t < 0) return 0;
    return 1 + t * 50 + (clamp(Math.round(densidad * 50), 1, 50) - 1);
  }
  function decodVegetacion(v) {
    if (v === 0) return null;
    if (v === VEG_NADA) return { tipo: null, d: 0 };
    v -= 1;
    return { tipo: PRADERA[Math.floor(v / 50)][0], d: (v % 50 + 1) / 50 };
  }
  const SUELOS_CON_HIERBA = { 1: 1, 2: 0.85, 10: 0.75, 5: 0.28, 6: 0.20 }; // hierba, seca, musgo, matorral árido, matas alpinas
  const ruidosVeg = new WeakMap();
  // Qué crece en un punto: { tipo, d (0–1), tinte (material del suelo) } o null
  function vegetacionEn(esc, x, z) {
    const t = esc.terreno, r = t.res;
    if (!dentro(esc, x, z)) return null;
    const g = aRejilla(esc, x, z), i = Math.round(g.gi), j = Math.round(g.gj), k = j * r + i;
    const mat = t.materiales[k] || 0;
    const pint = t.vegetacion ? decodVegetacion(t.vegetacion[k]) : null;
    const agua = t.agua && t.agua.activa ? t.agua.nivel : -Infinity;
    if (pint) {
      if (!pint.tipo) return null;
      if (alturaEn(esc, x, z) < agua + 0.2) return null;
      return { tipo: pint.tipo, d: pint.d, suelo: mat || materialAuto(esc, i, j, rangoCache(esc)), pintado: true };
    }
    if (!(t.hierbaAuto > 0)) return null;
    const suelo = mat || materialAuto(esc, i, j, rangoCache(esc));
    const f = SUELOS_CON_HIERBA[suelo];
    if (!f) return null;
    if (pendienteIdx(esc, i, j) > 0.75) return null;
    if (alturaEn(esc, x, z) < agua + 0.4) return null;
    let N = ruidosVeg.get(t);
    if (!N || N.semilla !== t.gen.semilla) { N = crearRuido((t.gen.semilla || 1) * 13 + 5); N.semilla = t.gen.semilla; ruidosVeg.set(t, N); }
    const manchas = N.fbm(x / 45, z / 45, 3) * 0.5 + 0.5;               // claros y zonas tupidas
    if (suelo === 5 && manchas < 0.55) return null;
    if (suelo === 6 && manchas < 0.59) return null;
    const prado = N.ruido(x / 90 + 40, z / 90 - 17);                   // praderas con flores
    const alta = N.ruido(x / 70 - 9, z / 70 + 23);                     // matorral de hierba alta
    const d = clamp(t.hierbaAuto * f * (0.35 + manchas * 0.9), 0, 1);
    const tipo = (suelo === 5) ? (alta > 0.25 ? 'trigo' : 'hierba')
      : (suelo === 6) ? 'hierba'
      : (prado > 0.5 ? 'flores' : alta > 0.5 && suelo !== 2 ? 'hierbaAlta' : 'hierba');
    return { tipo, d: tipo === 'hierbaAlta' ? d * 0.7 : d, suelo };
  }
  // op: { x, z, radio, tipo: 'hierba'|'trigo'|'flores'|'hierbaAlta'|'bambu'|'auto'|'nada', densidad (0–1) }
  function pintarVegetacion(esc, op) {
    const t = esc.terreno, r = t.res, p = paso(esc);
    if (!t.vegetacion) t.vegetacion = new Uint8Array(r * r);
    const reg = regionPincel(esc, op.x, op.z, op.radio);
    const rnd = mulberry32(Math.floor((op.x * 29 + op.z * 13) * 100) ^ 0x51ed27);
    for (let j = reg.j0; j <= reg.j1; j++) for (let i = reg.i0; i <= reg.i1; i++) {
      const w = caida(Math.hypot(-t.tam / 2 + i * p - op.x, -t.tam / 2 + j * p - op.z), op.radio);
      if (w <= 0) continue;
      if (!(w > 0.45 || rnd() < w * 2)) continue;
      const k = j * r + i;
      if (op.tipo === 'auto') t.vegetacion[k] = 0;
      else if (op.tipo === 'nada') t.vegetacion[k] = VEG_NADA;
      else t.vegetacion[k] = codVegetacion(op.tipo, (op.densidad == null ? 0.7 : op.densidad) * Math.min(1, 0.4 + w));
    }
    return reg;
  }

  // ---------------------------------------------------------------------------
  // 6. Caminos y pistas (curvas Catmull-Rom por puntos de control)
  // ---------------------------------------------------------------------------
  const TIPOS_CAMINO = [['tierra', 'Tierra', 3], ['grava', 'Grava', 9], ['asfalto', 'Asfalto (carretera)', 7], ['piedra', 'Empedrado', 13], ['arena', 'Arena', 5], ['barro', 'Barro', 8], ['nieve', 'Nieve pisada', 6], ['adoquin', 'Adoquín', 13], ['riachuelo', 'Riachuelo (agua)', 8]];
  // El riachuelo es el último tipo: no es una superficie de camino, es agua que corre en el sentido de los puntos
  const esRio = c => c && c.tipo === 'riachuelo';
  function profundidadRio(c) { return c.profundidad || clamp(c.ancho * 0.22, 0.5, 2); }

  function crearCamino(esc, opts) {
    opts = opts || {};
    const c = {
      id: nuevoId(esc, 'c'), nombre: opts.nombre || ('Camino ' + (esc.caminos.length + 1)),
      tipo: opts.tipo || 'tierra', ancho: opts.ancho || 6, cerrado: !!opts.cerrado,
      bordes: opts.bordes == null ? (opts.tipo === 'asfalto') : !!opts.bordes, // líneas blancas en los bordes
      puntos: (opts.puntos || []).map(p => ({ x: p.x, z: p.z })),
      tramos: (opts.tramos || []).map(t => Object.assign({}, t)),     // superficie distinta por tramos: [{ desde, hasta, tipo }]
      barreras: (opts.barreras || []).map(b => Object.assign({}, b))  // vallas y barreras: [{ tipo, lado, desde, hasta, separacion }]
    };
    esc.caminos.push(c);
    return c;
  }

  // Vallas y barreras que se ponen a los lados de un camino. paso: metros entre piezas. alto: m.
  const TIPOS_BARRERA = [
    ['cinta', 'Cinta de balizar', { paso: 4, alto: 1.0 }],
    ['valla_madera', 'Valla de madera', { paso: 2.5, alto: 1.1 }],
    ['guardarrail', 'Guardarraíl', { paso: 2, alto: 0.75 }],
    ['neumaticos', 'Muro de neumáticos', { paso: 0.75, alto: 0.75 }],
    ['muro', 'Muro de hormigón', { paso: 2, alto: 0.9 }],
    ['balas_paja', 'Balas de paja', { paso: 1.3, alto: 0.6 }],
    ['conos', 'Conos', { paso: 3, alto: 0.5 }],
    ['valla_publi', 'Vallas publicitarias', { paso: 3, alto: 1.2 }],
    ['seto', 'Seto', { paso: 2, alto: 1.3 }],
    ['muro_piedra', 'Muro de piedra', { paso: 2, alto: 1.0 }]
  ];
  const LADOS = [['ambos', 'Los dos lados'], ['izq', 'Izquierda'], ['der', 'Derecha']];
  function largoCamino(camino, muestras) { const mu = muestras || muestrearCamino(camino, 2); return mu.length ? mu[mu.length - 1].d : 0; }
  // ¿Está la distancia d (m desde el inicio) dentro del tramo [desde, hasta]? En un circuito el tramo puede dar la vuelta.
  function enTramo(t, d, cerrado) {
    if (t.hasta >= t.desde) return d >= t.desde && d <= t.hasta;
    return cerrado && (d >= t.desde || d <= t.hasta);
  }
  // Superficie del camino a d metros del inicio (el último tramo que la cubre manda)
  function superficieEn(camino, d) {
    const ts = camino.tramos || [];
    for (let k = ts.length - 1; k >= 0; k--) if (enTramo(ts[k], d, camino.cerrado)) return ts[k].tipo;
    return camino.tipo;
  }
  // Punto del camino más cercano a (x, z): { d, dist, lado (+1 izquierda, −1 derecha según el sentido), x, z }
  function proyectarEnCamino(camino, x, z, muestras) {
    const mu = muestras || muestrearCamino(camino, 1.5);
    let best = null;
    for (let k = 0; k + 1 < mu.length; k++) {
      const a = mu[k], b = mu[k + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-9;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1);
      const px = a.x + dx * t, pz = a.z + dz * t, dist = Math.hypot(x - px, z - pz);
      if (!best || dist < best.dist) best = { d: a.d + (b.d - a.d) * t, dist, lado: (dx * (z - a.z) - dz * (x - a.x)) > 0 ? 1 : -1, x: px, z: pz };
    }
    return best;
  }
  // Camino que pisa un punto (para el juego: agarre, ruido, polvo): { camino, d, tipo, lateral } o null
  const cacheMuestras = new WeakMap();
  function caminoEn(esc, x, z) {
    let mejor = null;
    for (const c of esc.caminos) {
      if (c.puntos.length < 2) continue;
      let mu = cacheMuestras.get(c);
      const firma = JSON.stringify(c.puntos) + c.cerrado;
      if (!mu || mu.firma !== firma) { mu = muestrearCamino(c, 1.5); mu.firma = firma; cacheMuestras.set(c, mu); }
      const p = proyectarEnCamino(c, x, z, mu);
      if (p && p.dist <= c.ancho / 2 && (!mejor || p.dist < mejor.lateral)) mejor = { camino: c, d: p.d, tipo: superficieEn(c, p.d), lateral: p.dist };
    }
    return mejor;
  }

  // Muestrea la curva cada ~paso metros: [{ x, z, d (distancia acumulada) }]
  function muestrearCamino(camino, pasoM) {
    const P = camino.puntos;
    pasoM = pasoM || 2;
    if (P.length < 2) return P.map(p => ({ x: p.x, z: p.z, d: 0 }));
    const n = P.length, cerr = camino.cerrado && n >= 3;
    const get = k => cerr ? P[(k + n) % n] : P[clamp(k, 0, n - 1)];
    const segs = cerr ? n : n - 1;
    const out = [];
    let dAcum = 0, prev = null;
    for (let s = 0; s < segs; s++) {
      const p0 = get(s - 1), p1 = get(s), p2 = get(s + 1), p3 = get(s + 2);
      const largo = Math.hypot(p2.x - p1.x, p2.z - p1.z);
      const pasos = Math.max(1, Math.ceil(largo / pasoM));
      for (let q = 0; q < pasos; q++) {
        const t = q / pasos, t2 = t * t, t3 = t2 * t;
        const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        const pt = { x: cr(p0.x, p1.x, p2.x, p3.x), z: cr(p0.z, p1.z, p2.z, p3.z) };
        if (prev) dAcum += Math.hypot(pt.x - prev.x, pt.z - prev.z);
        pt.d = dAcum; out.push(pt); prev = pt;
      }
    }
    const ult = cerr ? P[0] : P[n - 1];
    dAcum += Math.hypot(ult.x - prev.x, ult.z - prev.z);
    out.push({ x: ult.x, z: ult.z, d: dAcum });
    return out;
  }

  // Alturas suavizadas a lo largo del camino (la rasante): media móvil de la altura del terreno
  function rasante(esc, muestras, ventana, cerrado) {
    const n = muestras.length;
    const base = muestras.map(m => alturaEn(esc, m.x, m.z));
    const w = ventana || 6, out = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      let s = 0, c = 0;
      for (let q = -w; q <= w; q++) {
        let kk = k + q;
        if (cerrado) kk = (kk + n) % n; else if (kk < 0 || kk >= n) continue;
        s += base[kk]; c++;
      }
      out[k] = s / c;
    }
    if (esc.terreno.agua && esc.terreno.agua.activa) for (let k = 0; k < n; k++) out[k] = Math.max(out[k], esc.terreno.agua.nivel + 0.4);
    return out;
  }

  // Ajusta el terreno al camino: lo allana a lo ancho con su rasante y suaviza los taludes.
  // opts: { margen (m de talud), ventana (muestras de la media móvil de la rasante), pintar,
  //         perfil(d, y) → y: retoca la rasante a d metros del inicio (cambios de rasante, saltos, terraplenes…),
  //         respetar(d) → true: deja el terreno como está ahí (p. ej. bajo un puente, donde pasa el río) }
  function ajustarTerrenoACamino(esc, camino, opts) {
    opts = opts || {};
    const mu = muestrearCamino(camino, Math.max(1, paso(esc) * 0.75));
    if (mu.length < 2) return null;
    const ras = rasante(esc, mu, opts.ventana || Math.round(10 / Math.max(1, paso(esc) * 0.75)), camino.cerrado);
    if (opts.perfil && !esRio(camino)) for (let k = 0; k < ras.length; k++) ras[k] = opts.perfil(mu[k].d, ras[k]);
    const t = esc.terreno, r = t.res, p = paso(esc);
    const rio = esRio(camino), prof = rio ? profundidadRio(camino) : 0;
    let margenK = null;
    if (rio) { // el agua solo baja: rasante que nunca sube en el sentido del río; el cauce se excava por debajo
      const orig = Float32Array.from(ras);
      for (let k = 1; k < ras.length; k++) ras[k] = Math.min(ras[k], ras[k - 1]);
      // donde atraviesa una loma corta más hondo: allí las laderas son más anchas (un valle, no una zanja)
      margenK = new Float32Array(ras.length);
      for (let k = 0; k < ras.length; k++) { margenK[k] = Math.max(4, camino.ancho * 1.2) + (orig[k] - ras[k]) * 4; ras[k] -= prof; }
    }
    const medio = camino.ancho / 2 + (rio ? 0.3 : 0.6);
    let margen = opts.margen == null ? Math.max(4, camino.ancho * 0.8) : opts.margen;
    if (margenK) margen = Math.min(80, Math.max(...margenK));
    const celda = 8, cubos = new Map();
    mu.forEach((m, k) => { const key = Math.floor(m.x / celda) + ',' + Math.floor(m.z / celda); if (!cubos.has(key)) cubos.set(key, []); cubos.get(key).push(k); });
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const m of mu) { minX = Math.min(minX, m.x); maxX = Math.max(maxX, m.x); minZ = Math.min(minZ, m.z); maxZ = Math.max(maxZ, m.z); }
    const lim = medio + margen;
    const g0 = aRejilla(esc, minX - lim, minZ - lim), g1 = aRejilla(esc, maxX + lim, maxZ + lim);
    const reg = { i0: clamp(Math.floor(g0.gi), 0, r - 1), i1: clamp(Math.ceil(g1.gi), 0, r - 1), j0: clamp(Math.floor(g0.gj), 0, r - 1), j1: clamp(Math.ceil(g1.gj), 0, r - 1) };
    const alcance = Math.ceil(lim / celda);
    const nuevas = t.alturas.slice();
    for (let j = reg.j0; j <= reg.j1; j++) for (let i = reg.i0; i <= reg.i1; i++) {
      const x = -t.tam / 2 + i * p, z = -t.tam / 2 + j * p;
      const cx = Math.floor(x / celda), cz = Math.floor(z / celda);
      let best = Infinity, bk = -1;
      for (let a = -alcance; a <= alcance; a++) for (let b = -alcance; b <= alcance; b++) {
        const l = cubos.get((cx + a) + ',' + (cz + b));
        if (!l) continue;
        for (const k of l) { const d = Math.hypot(mu[k].x - x, mu[k].z - z); if (d < best) { best = d; bk = k; } }
      }
      if (bk < 0 || best > lim) continue;
      const mk = margenK ? Math.min(80, margenK[bk]) : margen;
      if (best > medio + mk) continue;
      if (opts.respetar && opts.respetar(mu[bk].d)) continue;
      const w = best <= medio ? 1 : suave(1 - (best - medio) / mk);
      const k = j * r + i;
      if (rio) {
        // cauce redondeado: más hondo en el centro; solo excava, nunca levanta
        const fondo = ras[bk] + prof * 0.45 * Math.min(1, best / medio) ** 2;
        nuevas[k] = Math.min(t.alturas[k], lerp(t.alturas[k], fondo, w));
        if (opts.pintar !== false && best <= medio + 1 && !t.materiales[k]) t.materiales[k] = best <= medio * 0.7 ? 9 : 8;
        continue;
      }
      // Si hay varios caminos cerca, nos quedamos con el cambio de mayor peso
      nuevas[k] = lerp(t.alturas[k], ras[bk], w);
      if (opts.pintar && best <= camino.ancho / 2) t.materiales[k] = materialCamino(camino, mu[bk].d);
    }
    t.alturas.set(nuevas);
    return reg;
  }
  // Altura del agua a lo largo de un riachuelo (por muestra): fondo suavizado, que nunca sube, + 60 % de la hondura
  function nivelesRio(esc, camino, muestras) {
    const mu = muestras || muestrearCamino(camino, 1.5);
    const ras = rasante(esc, mu, 4, false);
    for (let k = 1; k < ras.length; k++) ras[k] = Math.min(ras[k], ras[k - 1]);
    const prof = profundidadRio(camino);
    return ras.map(v => v + prof * 0.6);
  }
  function materialCamino(c, d) { const tipo = d == null ? c.tipo : superficieEn(c, d); const t = TIPOS_CAMINO.find(x => x[0] === tipo); return t ? t[2] : 3; }
  function distanciaACamino(camino, x, z, muestras) {
    const mu = muestras || muestrearCamino(camino, 3);
    let best = Infinity;
    for (const m of mu) { const d = Math.hypot(m.x - x, m.z - z); if (d < best) best = d; }
    return best;
  }

  // ---------------------------------------------------------------------------
  // 7. Elementos
  // ---------------------------------------------------------------------------
  function copiaProfunda(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

  function crearElemento(esc, tipo, x, z, props) {
    const def = TIPOS[tipo];
    if (!def) throw new Error('Tipo de elemento desconocido: ' + tipo);
    const el = {
      id: nuevoId(esc, tipo.slice(0, 3)), tipo,
      nombre: (props && props.nombre) || def.nombre,
      x: +x || 0, y: 0, z: +z || 0, rotY: 0, escala: 1,
      props: Object.assign(copiaProfunda(def.props), copiaProfunda(props || {}))
    };
    delete el.props.nombre;
    if (tipo === 'pueblo') {
      if (!el.props.cfg) el.props.cfg = cfgPuebloPorDefecto(hashTexto(el.id + esc.semilla), 3);
      if (!props || props.radio == null) el.props.radio = radioPueblo(el.props.cfg.size);
    }
    if (tipo === 'mazmorra' && !el.props.dungeon) el.props.dungeon = { id: el.id, name: el.nombre, nivel: el.props.nivel };
    if (def.forma === 'area' && el.props.semilla === 1) el.props.semilla = 1 + (hashTexto(el.id + esc.id) % 99998);
    esc.elementos.push(el);
    return el;
  }
  function buscarElemento(esc, id) { return esc.elementos.find(e => e.id === id) || null; }
  function buscarCamino(esc, id) { return esc.caminos.find(c => c.id === id) || null; }
  function quitar(esc, id) {
    const a = esc.elementos.length, b = esc.caminos.length;
    esc.elementos = esc.elementos.filter(e => e.id !== id);
    esc.caminos = esc.caminos.filter(c => c.id !== id);
    return a !== esc.elementos.length || b !== esc.caminos.length;
  }
  function duplicarElemento(esc, id) {
    const e = buscarElemento(esc, id);
    if (!e) return null;
    const n = copiaProfunda(e);
    n.id = nuevoId(esc, e.tipo.slice(0, 3));
    n.x += 6; n.z += 6;
    esc.elementos.push(n);
    return n;
  }
  function radioElemento(el) {
    const p = el.props || {};
    if (p.radio) return p.radio * (el.escala || 1);
    switch (el.tipo) {
      case 'caja': case 'plataforma': return Math.hypot(p.ancho || 4, p.fondo || 4) / 2 * (el.escala || 1);
      case 'rampa': return Math.hypot(p.ancho || 8, p.largo || 12) / 2 * (el.escala || 1);
      case 'muro': return (p.largo || 20) / 2 * (el.escala || 1);
      case 'roca': return (p.tam || 3) * (el.escala || 1);
      case 'meta': case 'checkpoint': return (p.ancho || 12) / 2;
      default: return 3 * (el.escala || 1);
    }
  }

  // --- Lagos: vaso de orilla irregular excavado en el terreno ---
  function excavarLago(esc, el) {
    const t = esc.terreno, r = t.res, p = paso(esc), R = el.props.radio;
    const N = crearRuido((el.props.forma || 1) * 977 + 3);
    const rr = a => R * (0.78 + 0.34 * (N.fbm(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4 + 5, 3) * 0.5 + 0.5));
    // nivel del agua: un poco por debajo del suelo más bajo de la orilla, para que no se salga
    let minOrilla = Infinity, suma = 0;
    for (let k = 0; k < 32; k++) { const a = k / 32 * Math.PI * 2, x = el.x + Math.cos(a) * rr(a), z = el.z + Math.sin(a) * rr(a); const h = alturaEn(esc, x, z); minOrilla = Math.min(minOrilla, h); suma += h; }
    const W = Math.max(minOrilla, suma / 32 - 2) - 0.35;
    const prof = clamp(R * 0.07, 1.2, 6);
    const reg = regionPincel(esc, el.x, el.z, R * 2);
    const rios = esc.caminos.filter(c => esRio(c) && c.puntos.length >= 2).map(c => ({ c, mu: muestrearCamino(c, 3) }));
    const enRio = (x, z) => rios.some(o => distanciaACamino(o.c, x, z, o.mu) < o.c.ancho * 1.2);
    for (let j = reg.j0; j <= reg.j1; j++) for (let i = reg.i0; i <= reg.i1; i++) {
      const x = -t.tam / 2 + i * p, z = -t.tam / 2 + j * p, dx = x - el.x, dz = z - el.z;
      const dd = Math.hypot(dx, dz), tt = dd / rr(Math.atan2(dz, dx));
      const enDisco = dd < R * 1.4; // hasta donde se dibuja el agua del lago
      if (tt > 1.75 && !enDisco) continue;
      const k = j * r + i, h = t.alturas[k];
      if (tt < 1) {
        // vaso: hondo en el centro y subiendo suave hasta la orilla (justo por debajo del agua)
        t.alturas[k] = Math.min(h, W - 0.15 - prof * Math.pow(1 - tt * tt, 0.8));
      } else if (tt < 1.35) {
        // orilla: del nivel del agua al terreno, en suave
        const orilla = lerp(W + 0.08, h, suave((tt - 1) / 0.35));
        t.alturas[k] = h > W + 0.08 ? Math.min(h, orilla) : (enRio(x, z) ? h : W + 0.08); // reborde que contiene el agua, salvo donde entra un río
      } else if (h < W + 0.1 && !enRio(x, z)) {
        // más reborde donde el terreno baja por fuera (entero mientras quede dentro del disco de agua)
        t.alturas[k] = lerp(W + 0.1, h, enDisco ? 0 : suave(clamp((tt - 1.35) / 0.4, 0, 1)));
      }
      if (!t.materiales[k] && tt > 0.75 && tt < 1.15) t.materiales[k] = 5; // arena en la orilla
      else if (!t.materiales[k] && tt <= 0.75) t.materiales[k] = 8;      // barro en el fondo
    }
    el.props.nivel = Math.round((W - alturaEn(esc, el.x, el.z)) * 100) / 100;
    return reg;
  }

  // --- Puentes sobre caminos ---
  // Cruces de caminos con riachuelos: [{ camino, rio, d (m en el camino), x, z, dx, dz (dirección del camino) }]
  function crucesCaminoRio(esc) {
    const out = [];
    const rios = esc.caminos.filter(c => esRio(c) && c.puntos.length >= 2);
    for (const c of esc.caminos) {
      if (esRio(c) || c.puntos.length < 2) continue;
      const mc = muestrearCamino(c, 2);
      for (const rio of rios) {
        const mr = muestrearCamino(rio, 2);
        for (let a = 0; a + 1 < mc.length; a++) for (let b = 0; b + 1 < mr.length; b++) {
          const p = mc[a], q = mc[a + 1], u = mr[b], v = mr[b + 1];
          const d1x = q.x - p.x, d1z = q.z - p.z, d2x = v.x - u.x, d2z = v.z - u.z;
          const den = d1x * d2z - d1z * d2x;
          if (Math.abs(den) < 1e-9) continue;
          const s1 = ((u.x - p.x) * d2z - (u.z - p.z) * d2x) / den, s2 = ((u.x - p.x) * d1z - (u.z - p.z) * d1x) / den;
          if (s1 < 0 || s1 > 1 || s2 < 0 || s2 > 1) continue;
          const l = Math.hypot(d1x, d1z) || 1;
          const x = p.x + d1x * s1, z = p.z + d1z * s1;
          if (out.some(o => o.camino === c && o.rio === rio && Math.hypot(o.x - x, o.z - z) < 5)) continue; // el mismo cruce en el borde de dos tramos
          out.push({ camino: c, rio, d: p.d + (q.d - p.d) * s1, x, z, dx: d1x / l, dz: d1z / l });
        }
      }
    }
    return out;
  }
  // Coloca un puente en el camino más cercano: centrado, a lo largo de él, ancho como el camino y largo para cubrir el
  // cauce; la base a la altura de las orillas. Devuelve el camino o null.
  function ajustarPuenteACamino(esc, el, rioAncho) {
    let best = null;
    for (const c of esc.caminos) {
      if (esRio(c) || c.puntos.length < 2) continue;
      const pr = proyectarEnCamino(c, el.x, el.z);
      if (pr && pr.dist < Math.max(12, c.ancho) && (!best || pr.dist < best.pr.dist)) best = { c, pr };
    }
    if (!best) return null;
    const { c, pr } = best, def = PUENTES[el.props.modelo] || PUENTES.romano;
    const mu = muestrearCamino(c, 1);
    let k = mu.findIndex(m => m.d >= pr.d); if (k < 1) k = 1;
    const dx = mu[k].x - mu[k - 1].x, dz = mu[k].z - mu[k - 1].z, l = Math.hypot(dx, dz) || 1;
    el.x = Math.round(pr.x * 10) / 10; el.z = Math.round(pr.z * 10) / 10;
    el.rotY = Math.round(Math.atan2(-dz / l, dx / l) * 1800 / Math.PI) / 10;
    el.props.camino = c.id;
    if (!el.props.ancho) el.props.ancho = Math.max(def.calzada, c.ancho + 1);
    if (!el.props.largo) el.props.largo = Math.max(def.vano, (rioAncho || 5) * 2.2 + 8);
    const L = el.props.largo / 2;
    const hA = alturaEn(esc, el.x - dx / l * L, el.z - dz / l * L), hB = alturaEn(esc, el.x + dx / l * L, el.z + dz / l * L);
    el.y = Math.round((Math.max(hA, hB) - 0.2 - alturaEn(esc, el.x, el.z)) * 100) / 100;
    return c;
  }
  // Pone un puente en cada cruce de camino y riachuelo que no lo tenga. modelos: lista de modelos a repartir;
  // vados: cuántos cruces (los primeros de cada camino) se dejan como vado. Devuelve los puentes nuevos.
  function ponerPuentes(esc, opts) {
    opts = opts || {};
    const modelos = opts.modelos || ['romano'];
    const nuevos = [];
    let n = 0;
    const cruces = crucesCaminoRio(esc).sort((a, b) => a.camino === b.camino ? a.d - b.d : 0);
    const vistos = new Map();
    for (const cr of cruces) {
      const ya = esc.elementos.some(e => e.tipo === 'puente' && Math.hypot(e.x - cr.x, e.z - cr.z) < 15);
      const iC = (vistos.get(cr.camino.id) || 0); vistos.set(cr.camino.id, iC + 1);
      if (ya || iC < (opts.vados || 0)) continue;
      const el = crearElemento(esc, 'puente', cr.x, cr.z, { modelo: modelos[n++ % modelos.length], nombre: 'Puente ' + (esc.elementos.filter(e => e.tipo === 'puente').length + 1) });
      ajustarPuenteACamino(esc, el, cr.rio.ancho);
      nuevos.push(el);
    }
    return nuevos;
  }
  // Tramos de un camino que van por un puente: [{ d0, d1, alto (altura del tablero en los extremos), rampa, arco }]
  function puentesDeCamino(esc, c) {
    const out = [];
    for (const el of esc.elementos) {
      if (el.tipo !== 'puente' || el.props.camino !== c.id) continue;
      const def = PUENTES[el.props.modelo] || PUENTES.romano;
      const pr = proyectarEnCamino(c, el.x, el.z);
      if (!pr || pr.dist > c.ancho) continue;
      const L = (el.props.largo || def.vano) / 2;
      out.push({
        d0: pr.d - L, d1: pr.d + L,
        alto: alturaEn(esc, el.x, el.z) + (el.y || 0) + def.extremo,
        arco: Math.max(0, def.centro - def.extremo),
        rampa: Math.max(4, def.extremo * 3)
      });
    }
    return out;
  }

  // Terraplenes de los puentes de un camino: sube el terreno del camino antes y después de cada puente hasta la altura
  // del tablero, con una pendiente suave (como mucho «pendiente», 7 % por defecto). Sin ellos el camino tiene que subir
  // al tablero en unos pocos metros (una rampa de salto). El terreno bajo el puente (el cauce) no se toca.
  // opts: los de ajustarTerrenoACamino (su perfil y respetar se combinan con los de los puentes). Sin puentes: null.
  function terraplenesPuentes(esc, c, opts) {
    opts = opts || {};
    const pu = puentesDeCamino(esc, c);
    if (!pu.length) return null;
    const mu = muestrearCamino(c, 2), total = mu[mu.length - 1].d;
    const pend = opts.pendiente || 0.07;
    const largos = pu.map(b => {
      const sube = d => { const q = puntoEnD(mu, d, c.cerrado); return Math.max(0, b.alto - alturaEn(esc, q.x, q.z)); };
      return { b, antes: clamp(sube(b.d0 - 6) / pend, 12, 90), despues: clamp(sube(b.d1 + 6) / pend, 12, 90) };
    });
    const dist = (d, a) => { let x = d - a; if (c.cerrado) x = ((x % total) + total * 1.5) % total - total / 2; return x; };
    const perfil = (d, y) => {
      if (opts.perfil) y = opts.perfil(d, y);
      for (const { b, antes, despues } of largos) {
        const r0 = dist(d, b.d0), r1 = dist(d, b.d1);
        let f = 0;
        if (r0 < 0 && r0 > -antes) f = suave(1 + r0 / antes);
        else if (r1 > 0 && r1 < despues) f = suave(1 - r1 / despues);
        else if (r0 >= 0 && r1 <= 0) f = 1;
        if (f > 0) y = Math.max(y, lerp(y, b.alto - 0.1, f));
      }
      return y;
    };
    const respetar = d => (opts.respetar && opts.respetar(d)) || largos.some(({ b }) => dist(d, b.d0) > -1.5 && dist(d, b.d1) < 1.5);
    return ajustarTerrenoACamino(esc, c, Object.assign({}, opts, { perfil, respetar }));
  }
  function puntoEnD(mu, d, cerrado) {
    const total = mu[mu.length - 1].d;
    if (cerrado) d = ((d % total) + total) % total; else d = clamp(d, 0, total);
    let a = 0, b = mu.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (mu[m].d < d) a = m; else b = m; }
    const t = (d - mu[a].d) / Math.max(1e-6, mu[b].d - mu[a].d);
    return { x: lerp(mu[a].x, mu[b].x, t), z: lerp(mu[a].z, mu[b].z, t) };
  }

  // Nivel del agua en (x, z) combinando mar/plano global, lagos y riachuelos (-Infinity si está seco)
  const cacheNivelesRio = new WeakMap();
  function aguaEn(esc, x, z) {
    let nivel = -Infinity;
    const ag = esc.terreno.agua;
    if (ag && ag.activa) nivel = Math.max(nivel, ag.nivel);
    for (const el of esc.elementos || []) {
      if (el.tipo !== 'lago') continue;
      const r = (el.props && el.props.radio || 30) * 1.25;
      if (Math.hypot(x - el.x, z - el.z) <= r) {
        nivel = Math.max(nivel, alturaEn(esc, el.x, el.z) + (el.props && el.props.nivel || 0) + 0.05);
      }
    }
    for (const c of esc.caminos || []) {
      if (!esRio(c) || !c.puntos || c.puntos.length < 2) continue;
      let cache = cacheNivelesRio.get(c);
      const firma = JSON.stringify(c.puntos) + c.ancho;
      if (!cache || cache.firma !== firma) {
        const mu = muestrearCamino(c, 2);
        cache = { firma, mu, niv: nivelesRio(esc, c, mu) };
        cacheNivelesRio.set(c, cache);
      }
      const pr = proyectarEnCamino(c, x, z, cache.mu);
      if (pr && pr.dist <= c.ancho * 0.72) {
        let best = 0, bestD = Infinity;
        for (let k = 0; k < cache.mu.length; k++) {
          const dd = Math.abs(cache.mu[k].d - pr.d);
          if (dd < bestD) { bestD = dd; best = k; }
        }
        nivel = Math.max(nivel, cache.niv[best]);
      }
    }
    return nivel;
  }

  // Altura real de conducción en (x, z), teniendo en cuenta la rasante de puentes y rampas
  function alturaCalzadaEn(esc, x, z) {
    const yTerreno = alturaEn(esc, x, z);
    const hit = caminoEn(esc, x, z);
    if (!hit || esRio(hit.camino)) {
      return { y: yTerreno, enPuente: false, superficie: null, camino: null, d: 0 };
    }
    const puentes = puentesDeCamino(esc, hit.camino);
    let y = yTerreno, enPuente = false;
    if (puentes.length) {
      let mejor = null;
      for (const b of puentes) {
        const fuera = hit.d < b.d0 ? b.d0 - hit.d : hit.d > b.d1 ? hit.d - b.d1 : 0;
        if (fuera > b.rampa) continue;
        const t = 1 - fuera / b.rampa;
        const f = t * t * (3 - 2 * t);
        if (!mejor || f > mejor.f) {
          const extra = (fuera === 0 && b.d1 > b.d0) ? Math.sin(Math.PI * clamp((hit.d - b.d0) / (b.d1 - b.d0), 0, 1)) * (b.arco || 0) : 0;
          mejor = { alto: b.alto + extra, f, fuera };
        }
      }
      if (mejor) {
        const yTab = lerp(yTerreno, mejor.alto + 0.08, mejor.f);
        if (yTab > y) y = yTab;
        if (mejor.fuera === 0) enPuente = true;
      }
    }
    return { y, enPuente, superficie: enPuente ? 'piedra' : hit.tipo, camino: hit.camino, d: hit.d };
  }

  // --- Salidas del pueblo y caminos del escenario ---
  // El Creador de Pueblos hace cada salida como una calle recta desde la plaza hasta el borde de su terreno (un
  // cuadrado de lado max(240, (42 + 14·size + 65)·2) m), girado cfg.rotation grados. Ángulos locales con atan2(z, x).
  function mitadTerrenoPueblo(cfg) { return Math.max(240, (42 + 14 * ((cfg && cfg.size) || 3) + 65) * 2) / 2; }
  function puntoSalidaPueblo(el, angulo) {
    const cfg = el.props.cfg || {}, r = (cfg.rotation || 0) * Math.PI / 180, a = angulo * Math.PI / 180, h = mitadTerrenoPueblo(cfg);
    // la calle de salida llega hasta el borde del cuadrado: en diagonal, más lejos
    const lado = h / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    const lx = Math.cos(a) * lado, lz = Math.sin(a) * lado;
    return { x: el.x + lx * Math.cos(r) - lz * Math.sin(r), z: el.z + lx * Math.sin(r) + lz * Math.cos(r) };
  }
  function anguloLocalPueblo(el, x, z) {
    const r = ((el.props.cfg && el.props.cfg.rotation) || 0) * Math.PI / 180, dx = x - el.x, dz = z - el.z;
    const lx = dx * Math.cos(r) + dz * Math.sin(r), lz = -dx * Math.sin(r) + dz * Math.cos(r);
    return Math.round((((Math.atan2(lz, lx) * 180 / Math.PI) % 360 + 360) % 360) * 10) / 10;
  }
  // ¿Está (x, z) dentro del cuadrado de terreno del pueblo (donde mandan sus calles)?
  function dentroTerrenoPueblo(el, x, z, margen) {
    const cfg = el.props.cfg; if (!cfg) return false;
    const r = (cfg.rotation || 0) * Math.PI / 180, dx = x - el.x, dz = z - el.z;
    const lx = dx * Math.cos(r) + dz * Math.sin(r), lz = -dx * Math.sin(r) + dz * Math.cos(r);
    const h = mitadTerrenoPueblo(cfg) - (margen || 0);
    return Math.abs(lx) < h && Math.abs(lz) < h;
  }
  // Un camino que pasa por el pueblo: entra por una salida, rodea la plaza y sale por otra. Pone esas dos salidas al
  // pueblo y cambia los puntos del camino que quedaban dentro por el recorrido por sus calles. Devuelve true si lo hace.
  function atravesarPueblo(esc, el, c) {
    const cfg = el.props.cfg; if (!cfg || c.puntos.length < 2) return false;
    const mu = muestrearCamino(c, 2), n = mu.length;
    let k0 = 0;
    mu.forEach((m, k) => { if (Math.hypot(m.x - el.x, m.z - el.z) < Math.hypot(mu[k0].x - el.x, mu[k0].z - el.z)) k0 = k; });
    if (!dentroTerrenoPueblo(el, mu[k0].x, mu[k0].z)) return false;
    let a = k0, b = k0;
    while (a > 0 && dentroTerrenoPueblo(el, mu[a].x, mu[a].z)) a--;
    while (b < n - 1 && dentroTerrenoPueblo(el, mu[b].x, mu[b].z)) b++;
    if (dentroTerrenoPueblo(el, mu[a].x, mu[a].z) || dentroTerrenoPueblo(el, mu[b].x, mu[b].z)) return false; // pasa por la salida: no
    const angA = anguloLocalPueblo(el, mu[a].x, mu[a].z), angB = anguloLocalPueblo(el, mu[b].x, mu[b].z);
    cfg.exits = [{ angle: angA, gate: null, to: c.nombre, roadId: c.id }, { angle: angB, gate: null, to: c.nombre, roadId: c.id }];
    // recorrido por dentro: borde → calle de salida → alrededor de la plaza (radio 11 m) → calle de salida → borde
    const r = (cfg.rotation || 0) * Math.PI / 180;
    const polar = (angDeg, dist) => { const t = angDeg * Math.PI / 180, lx = Math.cos(t) * dist, lz = Math.sin(t) * dist; return { x: el.x + lx * Math.cos(r) - lz * Math.sin(r), z: el.z + lx * Math.sin(r) + lz * Math.cos(r) }; };
    let delta = ((angB - angA + 540) % 360) - 180;
    const dentro = [puntoSalidaPueblo(el, angA), polar(angA, 30), polar(angA, 13)];
    const pasos = Math.max(2, Math.ceil(Math.abs(delta) / 45));
    for (let k = 1; k < pasos; k++) dentro.push(polar(angA + delta * k / pasos, 11));
    dentro.push(polar(angB, 13), polar(angB, 30), puntoSalidaPueblo(el, angB));
    const dA = mu[a].d, dB = mu[b].d;
    const dP = c.puntos.map(p => proyectarEnCamino(c, p.x, p.z, mu).d);
    const antes = c.puntos.filter((p, i) => dP[i] <= dA), despues = c.puntos.filter((p, i) => dP[i] >= dB);
    const red = p => ({ x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
    c.puntos = antes.concat(dentro.map(red), despues);
    return true;
  }

  // Une los caminos que llegan al pueblo con sus salidas. desdeSalidas = true: los caminos van a las salidas que ya
  // tiene el pueblo (las elegidas en el Creador de Pueblos); si no, se crean salidas donde llegan los caminos.
  // Devuelve cuántos caminos se han conectado.
  function conectarCaminosPueblo(esc, el, opts) {
    opts = opts || {};
    const cfg = el.props.cfg; if (!cfg) return 0;
    const h = mitadTerrenoPueblo(cfg), dentroT = p => { const a = anguloLocalPueblo(el, p.x, p.z) * Math.PI / 180; const lado = h / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); return Math.hypot(p.x - el.x, p.z - el.z) < lado * 0.995; };
    const usarSalidas = opts.desdeSalidas && Array.isArray(cfg.exits) && cfg.exits.length;
    const nuevas = [];
    let n = 0;
    for (const c of esc.caminos) {
      if (esRio(c) || c.puntos.length < 2) continue;
      for (const fin of [0, 1]) {
        const pts = fin ? c.puntos.slice().reverse() : c.puntos.slice();
        if (!dentroT(pts[0])) continue;
        const j = pts.findIndex(p => !dentroT(p));
        if (j < 0) continue; // el camino está entero dentro del pueblo
        const fuera = pts[j];
        let q, ang;
        if (usarSalidas) {
          let best = null;
          for (const e of cfg.exits) { const pq = puntoSalidaPueblo(el, e.angle); const d = Math.hypot(pq.x - fuera.x, pq.z - fuera.z); if (!best || d < best.d) best = { d, pq, e }; }
          q = best.pq; ang = best.e.angle; best.e.roadId = c.id; best.e.to = c.nombre;
        } else {
          // dirección por la que llega el camino: del centro al primer punto de fuera
          ang = anguloLocalPueblo(el, fuera.x, fuera.z);
          q = puntoSalidaPueblo(el, ang);
          nuevas.push({ angle: ang, gate: null, to: c.nombre, roadId: c.id });
        }
        const resto = pts.slice(j);
        const nuevo = [{ x: Math.round(q.x * 10) / 10, z: Math.round(q.z * 10) / 10 }].concat(resto);
        c.puntos = fin ? nuevo.reverse() : nuevo;
        n++;
      }
    }
    if (!usarSalidas && nuevas.length) cfg.exits = nuevas;
    return n;
  }

  // Coloca un pueblo: allana su terreno. Devuelve la región cambiada.
  function prepararPueblo(esc, el) {
    if (el.tipo !== 'pueblo') return null;
    const cfg = el.props.cfg || (el.props.cfg = cfgPuebloPorDefecto(1, 3));
    el.props.radio = el.props.radio || radioPueblo(cfg.size);
    return allanarArea(esc, el.x, el.z, el.props.radio * 0.9).region;
  }

  // ---------------------------------------------------------------------------
  // 8. Plantillas
  // ---------------------------------------------------------------------------
  const PLANTILLAS = {};
  function registrarPlantilla(def) { PLANTILLAS[def.id] = def; return def; }

  function buscarSitio(esc, rng, filtro, intentos) {
    const m = esc.terreno.tam / 2;
    for (let k = 0; k < (intentos || 200); k++) {
      const x = rng.range(-m * 0.85, m * 0.85), z = rng.range(-m * 0.85, m * 0.85);
      if (filtro(x, z)) return { x, z };
    }
    return null;
  }
  function sobreAgua(esc, x, z, margen) { const a = esc.terreno.agua; return !a.activa || alturaEn(esc, x, z) > a.nivel + (margen || 0); }

  registrarPlantilla({ id: 'vacio', nombre: 'Lienzo vacío', icono: '⬜', desc: 'Suelo plano de hierba. Empieza desde cero.',
    aplicar(esc) { generarTerreno(esc, { tipo: 'plano', altura: 0 }); } });

  registrarPlantilla({ id: 'rpg', nombre: 'Mundo RPG', icono: '🏰', desc: 'Isla grande con montañas, pueblos unidos por caminos, zonas de combate, bosques y una mazmorra.',
    tam: 2048,
    aplicar(esc, rng) {
      esc.terreno.agua = { activa: true, nivel: 2, color: null };
      generarTerreno(esc, { tipo: 'isla', escala: 520, altura: 110, octavas: 6 });
      const pueblos = [];
      for (let k = 0; k < 4; k++) {
        const s = buscarSitio(esc, rng, (x, z) => {
          const h = alturaEn(esc, x, z);
          return h > 8 && h < 45 && pueblos.every(p => Math.hypot(p.x - x, p.z - z) > esc.terreno.tam * 0.22) && pendienteIdx(esc, Math.round(aRejilla(esc, x, z).gi), Math.round(aRejilla(esc, x, z).gj)) < 0.25;
        }, 600) || buscarSitio(esc, rng, (x, z) => sobreAgua(esc, x, z, 6), 400);
        if (!s) continue;
        const el = crearElemento(esc, 'pueblo', s.x, s.z, { nombre: ['Valdris', 'Lorrin', 'Ostmark', 'Elarion', 'Brennhal'][k], nivel: 1 + k * 5,
          cfg: cfgPuebloPorDefecto(rng.int(1, 99999), k === 0 ? 4 : rng.int(2, 3)) });
        el.props.radio = radioPueblo(el.props.cfg.size);
        prepararPueblo(esc, el);
        pueblos.push(el);
      }
      // Caminos entre pueblos seguidos y una mazmorra al final
      for (let k = 0; k + 1 < pueblos.length; k++) {
        const a = pueblos[k], b = pueblos[k + 1];
        const mx = (a.x + b.x) / 2 + rng.range(-80, 80), mz = (a.z + b.z) / 2 + rng.range(-80, 80);
        const c = crearCamino(esc, { tipo: 'tierra', ancho: 6, puntos: [{ x: a.x, z: a.z }, { x: mx, z: mz }, { x: b.x, z: b.z }], nombre: a.nombre + ' – ' + b.nombre });
        ajustarTerrenoACamino(esc, c);
        const z = crearElemento(esc, 'zona', mx + rng.range(-40, 40), mz + rng.range(-40, 40), { nombre: 'Zona ' + (k + 1), nivelMin: 1 + k * 5, nivelMax: 5 + k * 5, radio: 70,
          subtipo: k === pueblos.length - 2 ? 'jefe' : 'caza' });
        void z;
      }
      for (const p of pueblos) { prepararPueblo(esc, p); conectarCaminosPueblo(esc, p); }
      const alto = buscarSitio(esc, rng, (x, z) => alturaEn(esc, x, z) > 55, 800);
      if (alto) crearElemento(esc, 'mazmorra', alto.x, alto.z, { nombre: 'Cripta de la montaña', nivel: 20 });
      for (let k = 0; k < 10; k++) {
        const s = buscarSitio(esc, rng, (x, z) => { const h = alturaEn(esc, x, z); return h > 6 && h < 50 && pueblos.every(p => Math.hypot(p.x - x, p.z - z) > p.props.radio + 60); });
        if (s) crearElemento(esc, 'bosque', s.x, s.z, { radio: rng.int(40, 110), densidad: rng.range(3, 8) });
      }
      if (pueblos[0]) crearElemento(esc, 'inicio', pueblos[0].x + pueblos[0].props.radio * 0.3, pueblos[0].z);
    } });

  registrarPlantilla({ id: 'rally', nombre: 'Circuito de rally', icono: '🏎', desc: 'Colinas con un circuito de grava y asfalto que cruza un pueblo andaluz con su iglesia, barreras, riachuelos con puentes y un vado, lagos y bosques.',
    tam: 1536, bioma: 'templado',
    aplicar(esc, rng) {
      generarTerreno(esc, { tipo: 'colinas', escala: 380, altura: 45, octavas: 5 });
      const R = esc.terreno.tam * 0.3, n = 14, pts = [];
      const N = crearRuido(rng.int(1, 1e6));
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2;
        const rr = R * (0.72 + 0.45 * (N.ruido(Math.cos(a) * 1.3, Math.sin(a) * 1.3) * 0.5 + 0.5));
        pts.push({ x: Math.cos(a) * rr * 1.15, z: Math.sin(a) * rr * 0.85 });
      }
      const c = crearCamino(esc, { tipo: 'grava', ancho: 11, cerrado: true, puntos: pts, nombre: 'Circuito' });
      ajustarTerrenoACamino(esc, c, { margen: 12 });
      const m = esc.terreno.tam / 2;
      // Pueblo blanco andaluz EN la pista: el circuito entra por una salida, rodea la plaza y sale por la otra
      const cfgP = cfgPuebloPorDefecto(rng.int(1, 99999), 5); // grande: muchas casas
      Object.assign(cfgP, { style: 'andaluz', casas: 'andaluza', trazado: 'adosadas', houseDensity: 100, maxFloors: 2, puestos: false, hasWalls: false, hasRiver: false, hasMagic: false, specialCount: 0, treeDensity: 35, relief: 0, rotation: 0 });
      const hP = mitadTerrenoPueblo(cfgP);
      let mu0 = muestrearCamino(c, 2);
      const total0 = mu0[mu0.length - 1].d;
      // el tramo más recto entre el 30 % y el 75 % de la vuelta (lejos de la salida)
      let mejor = null;
      for (const q of mu0) {
        if (q.d < total0 * 0.3 || q.d > total0 * 0.75) continue;
        const k = mu0.indexOf(q), A = mu0[Math.max(0, k - 40)], B = mu0[Math.min(mu0.length - 1, k + 40)];
        const recta = Math.hypot(B.x - A.x, B.z - A.z) / Math.max(1, B.d - A.d);
        if (!mejor || recta > mejor.recta) mejor = { q, recta };
      }
      const pueblo = crearElemento(esc, 'pueblo', Math.round(mejor.q.x), Math.round(mejor.q.z), { nombre: 'Villarrally', nivel: 1, cfg: cfgP });
      atravesarPueblo(esc, pueblo, c);
      prepararPueblo(esc, pueblo);
      ajustarTerrenoACamino(esc, c, { margen: 12 });
      prepararPueblo(esc, pueblo);
      // Iglesia de la Granada (Moguer): torre de 48 m, en el centro, junto a la plaza y con la fachada mirando a ella.
      // Ocupa un solar de 81 × 64 m (props.huella): el pueblo no pone casas, calles ni árboles ahí.
      const cfgPu = pueblo.props.cfg; // el elemento guarda su propia copia
      const HUELLA = [81, 64], dIg = 16.4 + 4 + HUELLA[1] / 2;
      const muP = muestrearCamino(c, 3).filter(q => Math.hypot(q.x - pueblo.x, q.z - pueblo.z) < hP);
      let ig = null;
      for (let k = 0; k < 24; k++) { // el lado de la plaza más lejos de la pista
        const a = k / 24 * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
        const cx = pueblo.x + ux * dIg, cz = pueblo.z + uz * dIg;
        let holgura = Infinity; // distancia de la pista al rectángulo del solar
        for (const q of muP) {
          const dx = q.x - cx, dz = q.z - cz, a1 = Math.abs(dx * ux + dz * uz) - HUELLA[1] / 2, a2 = Math.abs(-dx * uz + dz * ux) - HUELLA[0] / 2;
          holgura = Math.min(holgura, Math.hypot(Math.max(a1, 0), Math.max(a2, 0)) + Math.min(Math.max(a1, a2), 0));
        }
        if (!ig || holgura > ig.holgura) ig = { x: cx, z: cz, ux, uz, holgura };
      }
      allanarArea(esc, ig.x, ig.z, Math.hypot(HUELLA[0], HUELLA[1]) / 2 + 2, alturaEn(esc, pueblo.x, pueblo.z), 14);
      const iglesia = crearElemento(esc, 'glb', Math.round(ig.x), Math.round(ig.z), { nombre: 'Iglesia de Ntra. Sra. de la Granada (Moguer)', modelo: 'glb/edificios/iglesia_granada_moguer.glb', alturaObjetivo: 48, huella: HUELLA });
      iglesia.rotY = Math.round(Math.atan2(-ig.ux, -ig.uz) * 180 / Math.PI); // la fachada (+z del modelo) mira a la plaza
      // Lo que va a lo largo de la vuelta, con la pista ya pasando por el pueblo
      const mu = muestrearCamino(c, 2), total = mu[mu.length - 1].d;
      const enD = d => { let k = 0; while (k < mu.length - 1 && mu[k].d < d) k++; const a = mu[Math.max(0, k - 1)], b = mu[Math.min(mu.length - 1, k + 1)]; return { x: mu[k].x, z: mu[k].z, rot: Math.atan2(b.x - a.x, b.z - a.z) * 180 / Math.PI }; };
      const s0 = enD(4);
      const meta = crearElemento(esc, 'meta', s0.x, s0.z, { ancho: 16 }); meta.rotY = s0.rot;
      const ini = crearElemento(esc, 'inicio', enD(total - 14).x, enD(total - 14).z); ini.rotY = s0.rot;
      const enPueblo = d => { const p = enD(d); return dentroTerrenoPueblo(pueblo, p.x, p.z, -20); };
      for (let k = 1; k <= 5; k++) { let d = total * k / 6; while (enPueblo(d) && d < total - 30) d += 20; const p = enD(d); const cp = crearElemento(esc, 'checkpoint', p.x, p.z, { orden: k, ancho: 15, nombre: 'Control ' + k }); cp.rotY = p.rot; }
      // Superficie mixta: un tramo de asfalto y un charco de barro (fuera del pueblo)
      let r1 = Math.round(total * 0.12), r2 = Math.round(total * 0.27);
      c.tramos.push({ desde: r1, hasta: r2, tipo: 'asfalto' }, { desde: Math.round(total * 0.86), hasta: Math.round(total * 0.89), tipo: 'barro' });
      // Barreras: neumáticos en la salida, guardarraíl en el asfalto, cinta para el público y paja en dos controles
      // (dentro del pueblo no se ponen: allí mandan sus calles)
      const red = v => Math.round(v);
      c.barreras.push(
        { tipo: 'neumaticos', lado: 'ambos', desde: red(total - 40), hasta: 40, separacion: 1.2 },
        { tipo: 'guardarrail', lado: 'ambos', desde: r1, hasta: r2, separacion: 0.8 },
        { tipo: 'cinta', lado: 'ambos', desde: 45, hasta: r1 - 5, separacion: 5 },
        { tipo: 'cinta', lado: 'ambos', desde: r2 + 5, hasta: red(total - 45), separacion: 5 },
        { tipo: 'balas_paja', lado: 'ambos', desde: red(total * 2 / 6 - 18), hasta: red(total * 2 / 6 + 18), separacion: 1.5 },
        { tipo: 'balas_paja', lado: 'ambos', desde: red(total * 5 / 6 - 18), hasta: red(total * 5 / 6 + 18), separacion: 1.5 },
        { tipo: 'valla_publi', lado: 'izq', desde: 12, hasta: 36, separacion: 3 });
      const cercaIglesia = (x, z) => Math.hypot(x - ig.x, z - ig.z) < 70;
      // Riachuelo de un lado a otro del mapa, lejos del pueblo: cruza la pista por dos vados
      const N2 = crearRuido(rng.int(1, 1e6));
      const zR = pueblo.z > 0 ? -m * 0.5 : m * 0.5, rpts = [];
      for (let k = 0; k <= 10; k++) {
        const x = -m * 0.97 + k * m * 0.194;
        rpts.push({ x, z: zR + N2.ruido(k * 0.6, 3.3) * m * 0.12 });
      }
      if (alturaEn(esc, rpts[0].x, rpts[0].z) < alturaEn(esc, rpts[rpts.length - 1].x, rpts[rpts.length - 1].z)) rpts.reverse(); // nace en el lado alto
      const rio = crearCamino(esc, { tipo: 'riachuelo', ancho: 5, nombre: 'Riachuelo', puntos: rpts });
      ajustarTerrenoACamino(esc, rio);
      // Lagos de tres tamaños, y un segundo riachuelo que baja desde lo alto hasta el más grande
      const lagos = [];
      for (const R of [70, 40, 22]) {
        const s2 = buscarSitio(esc, rng, (x, z) => Math.abs(x) < m - R * 1.6 && Math.abs(z) < m - R * 1.6 && distanciaACamino(c, x, z, mu) > R * 1.5 + 20 &&
          Math.hypot(x - pueblo.x, z - pueblo.z) > hP + R * 1.5 && !cercaIglesia(x, z) && distanciaACamino(rio, x, z) > R * 1.5 + 10 && lagos.every(l => Math.hypot(l.x - x, l.z - z) > (l.props.radio + R) * 1.8), 1500);
        if (!s2) continue;
        const lago = crearElemento(esc, 'lago', s2.x, s2.z, { radio: R, nombre: R > 50 ? 'Lago grande' : R > 30 ? 'Lago' : 'Charca', forma: rng.int(1, 99999) });
        excavarLago(esc, lago);
        lagos.push(lago);
      }
      let rio2 = null;
      if (lagos[0]) {
        const L = lagos[0];
        let alto = null;
        for (let k = 0; k < 300; k++) {
          const a = rng.next() * Math.PI * 2, d = rng.range(m * 0.45, m * 0.8), x = L.x + Math.cos(a) * d, z = L.z + Math.sin(a) * d;
          if (Math.abs(x) > m * 0.95 || Math.abs(z) > m * 0.95 || Math.hypot(x - pueblo.x, z - pueblo.z) < hP + 30) continue;
          const h = alturaEn(esc, x, z);
          if (!alto || h > alto.h) alto = { x, z, h };
        }
        if (alto) {
          const pts2 = [];
          for (let k = 0; k <= 6; k++) {
            const f = k / 6, x = alto.x + (L.x - alto.x) * f, z = alto.z + (L.z - alto.z) * f;
            const off = k > 0 && k < 6 ? N2.ruido(k * 0.8, 9.1) * 60 : 0, dx = L.x - alto.x, dz = L.z - alto.z, dl = Math.hypot(dx, dz) || 1;
            pts2.push({ x: x - dz / dl * off, z: z + dx / dl * off });
          }
          rio2 = crearCamino(esc, { tipo: 'riachuelo', ancho: 3.5, nombre: 'Arroyo del lago', puntos: pts2 });
          ajustarTerrenoACamino(esc, rio2);
          excavarLago(esc, L); // que el arroyo desemboque en el lago
        }
      }
      // Puentes donde los caminos cruzan los riachuelos (el muelle de Riotinto el primero); un cruce de la pista queda como vado
      const puentes = ponerPuentes(esc, { modelos: ['riotinto', 'romano', 'madera', 'torreon', 'muelle'] });
      const dePista = puentes.filter(pu => pu.props.camino === c.id);
      if (dePista.length > 1) quitar(esc, dePista[dePista.length - 1].id);
      const libre = (x, z) => distanciaACamino(c, x, z, mu) > 45 && Math.hypot(x - pueblo.x, z - pueblo.z) > hP + 25 && !cercaIglesia(x, z) && distanciaACamino(rio, x, z) > 15 &&
        (!rio2 || distanciaACamino(rio2, x, z) > 12) && lagos.every(l => Math.hypot(l.x - x, l.z - z) > l.props.radio * 1.4 + 10);
      for (let k = 0; k < 14; k++) {
        const s = buscarSitio(esc, rng, libre);
        if (s) crearElemento(esc, 'bosque', s.x, s.z, { radio: rng.int(30, 80), densidad: rng.range(4, 10), especie: rng.pick(['pinsapo', 'pino_pinonero', 'mixto']) });
      }
      for (let k = 0; k < 8; k++) {
        const s = buscarSitio(esc, rng, (x, z) => { const d = distanciaACamino(c, x, z, mu); return d > 12 && d < 30 && Math.hypot(x - pueblo.x, z - pueblo.z) > hP && !cercaIglesia(x, z); });
        if (s) crearElemento(esc, 'rocas', s.x, s.z, { radio: 10, cantidad: 8, tamMax: 2.5 });
      }
    } });

  // Generador compartido para variantes temáticas de rally pensadas para jugabilidad y calidad visual
  function construirCircuitoRally(esc, rng, cfg) {
    if (cfg.agua) esc.terreno.agua = Object.assign({ activa: true, nivel: 0, color: null }, cfg.agua);
    if (cfg.bordes) esc.terreno.bordes = cfg.bordes;
    if (cfg.ambiente) Object.assign(esc.ambiente, cfg.ambiente);
    generarTerreno(esc, cfg.terreno);

    const m = esc.terreno.tam / 2;
    const R = esc.terreno.tam * (cfg.radioFactor || 0.30);
    const n = cfg.nPuntos || 16;
    const N = crearRuido(rng.int(1, 1e6));
    const pts = [];
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2;
      const onda = N.ruido(Math.cos(a) * (cfg.frecForma || 1.4), Math.sin(a) * (cfg.frecForma || 1.4)) * 0.5 + 0.5;
      const rr = R * (0.68 + (cfg.amplitudForma || 0.46) * onda);
      let x = Math.cos(a) * rr * (cfg.xFactor || 1.12);
      let z = Math.sin(a) * rr * (cfg.zFactor || 0.88);
      if (cfg.elevMinima != null && alturaEn(esc, x, z) < cfg.elevMinima) {
        // En islas/costa, asegura tierra firme antes de trazar la pista
        allanarArea(esc, x, z, 28, cfg.elevMinima + 1.4, 34);
      }
      pts.push({ x, z });
    }

    const c = crearCamino(esc, {
      tipo: cfg.tipoCamino || 'grava',
      ancho: cfg.ancho || 11,
      cerrado: true,
      bordes: Boolean(cfg.bordesCamino),
      puntos: pts,
      nombre: cfg.nombreCamino || 'Circuito'
    });
    if (cfg.elevMinima != null) {
      for (const p of muestrearCamino(c, 16)) {
        if (alturaEn(esc, p.x, p.z) < cfg.elevMinima) {
          allanarArea(esc, p.x, p.z, 20, cfg.elevMinima + 0.9, 26);
        }
      }
    }
    ajustarTerrenoACamino(esc, c, { margen: cfg.margen || 13 });

    // Pueblo opcional en el tramo más recto entre 30% y 72%
    let pueblo = null, hP = 0;
    if (cfg.pueblo) {
      const cfgP = cfgPuebloPorDefecto(rng.int(1, 99999), cfg.pueblo.size || 4);
      Object.assign(cfgP, {
        style: cfg.pueblo.style || 'european',
        casas: cfg.pueblo.casas || 'glb',
        trazado: cfg.pueblo.trazado || 'variado',
        houseDensity: 90, maxFloors: 2, puestos: false, hasWalls: false, hasRiver: false, hasMagic: false, specialCount: 0,
        treeDensity: cfg.pueblo.treeDensity ?? 30, relief: 0, rotation: 0
      });
      hP = mitadTerrenoPueblo(cfgP);
      const mu0 = muestrearCamino(c, 2), total0 = mu0[mu0.length - 1].d;
      let mejor = null;
      for (let k = 0; k < mu0.length; k++) {
        const q = mu0[k];
        if (q.d < total0 * 0.30 || q.d > total0 * 0.72) continue;
        const A = mu0[Math.max(0, k - 36)], B = mu0[Math.min(mu0.length - 1, k + 36)];
        const recta = Math.hypot(B.x - A.x, B.z - A.z) / Math.max(1, B.d - A.d);
        if (!mejor || recta > mejor.recta) mejor = { q, recta };
      }
      if (mejor) {
        pueblo = crearElemento(esc, 'pueblo', Math.round(mejor.q.x), Math.round(mejor.q.z), { nombre: cfg.pueblo.nombre || 'Aldea', nivel: 1, cfg: cfgP });
        atravesarPueblo(esc, pueblo, c);
        prepararPueblo(esc, pueblo);
        ajustarTerrenoACamino(esc, c, { margen: cfg.margen || 13 });
        prepararPueblo(esc, pueblo);
      }
    }

    const mu = muestrearCamino(c, 2), total = mu[mu.length - 1].d;
    const enD = d => {
      let k = 0; while (k < mu.length - 1 && mu[k].d < d) k++;
      const a = mu[Math.max(0, k - 1)], b = mu[Math.min(mu.length - 1, k + 1)];
      return { x: mu[k].x, z: mu[k].z, rot: Math.atan2(b.x - a.x, b.z - a.z) * 180 / Math.PI };
    };
    const s0 = enD(4);
    crearElemento(esc, 'meta', s0.x, s0.z, { ancho: 16 }).rotY = s0.rot;
    const pIni = enD(total - 14);
    crearElemento(esc, 'inicio', pIni.x, pIni.z).rotY = s0.rot;

    const enPueblo = d => {
      if (!pueblo) return false;
      const p = enD(d);
      return dentroTerrenoPueblo(pueblo, p.x, p.z, -20);
    };
    for (let k = 1; k <= 5; k++) {
      let d = total * k / 6;
      while (enPueblo(d) && d < total - 35) d += 22;
      const p = enD(d);
      crearElemento(esc, 'checkpoint', p.x, p.z, { orden: k, ancho: 15, nombre: 'Control ' + k }).rotY = p.rot;
    }

    const red = v => Math.round(v);
    for (const tr of (cfg.tramos || [])) {
      const d0 = red(total * tr.desdeF), d1 = red(total * tr.hastaF);
      c.tramos.push({ desde: d0, hasta: d1, tipo: tr.tipo });
      if (tr.barrera) {
        c.barreras.push({ tipo: tr.barrera, lado: 'ambos', desde: d0, hasta: d1, separacion: 0.9 });
      }
    }
    c.barreras.push(
      { tipo: cfg.barreraSalida || 'neumaticos', lado: 'ambos', desde: red(total - 38), hasta: 38, separacion: 1.2 },
      { tipo: 'balas_paja', lado: 'ambos', desde: red(total * 2 / 6 - 16), hasta: red(total * 2 / 6 + 16), separacion: 1.4 },
      { tipo: 'balas_paja', lado: 'ambos', desde: red(total * 5 / 6 - 16), hasta: red(total * 5 / 6 + 16), separacion: 1.4 },
      { tipo: 'valla_publi', lado: 'izq', desde: 12, hasta: 34, separacion: 3 }
    );
    if (cfg.barreraLateral) {
      c.barreras.push({ tipo: cfg.barreraLateral, lado: 'ambos', desde: 44, hasta: red(total - 44), separacion: 3.8 });
    }

    // Riachuelo(s) cruzando la pista en un sector alejado del pueblo (para garantizar puente + vado)
    let rio = null, rio2 = null;
    if (cfg.rioDesdeCentro) {
      // En islas: nacen en el interior alto y bajan hacia el mar cruzando el circuito costero
      let pico = { x: 0, z: 0, h: alturaEn(esc, 0, 0) };
      for (let k = 0; k < 40; k++) {
        const a = k / 40 * Math.PI * 2, x = Math.cos(a) * R * 0.35, z = Math.sin(a) * R * 0.35;
        const h = alturaEn(esc, x, z);
        if (h > pico.h) pico = { x, z, h };
      }
      const pCruces = [enD(total * 0.18), enD(total * 0.82)];
      const hacerBrazo = (dest, anchoB, nombreB) => {
        const dx = dest.x - pico.x, dz = dest.z - pico.z, dl = Math.hypot(dx, dz) || 1;
        const ux = dx / dl, uz = dz / dl;
        const bpts = [];
        for (let k = 0; k <= 6; k++) {
          const dist = (dl * 1.45) * (k / 6);
          bpts.push({ x: clamp(pico.x + ux * dist, -m * 0.94, m * 0.94), z: clamp(pico.z + uz * dist, -m * 0.94, m * 0.94) });
        }
        const rB = crearCamino(esc, { tipo: 'riachuelo', ancho: anchoB, profundidad: cfg.profundidadRio || 0.7, nombre: nombreB, puntos: bpts });
        ajustarTerrenoACamino(esc, rB);
        return rB;
      };
      rio = hacerBrazo(pCruces[0], cfg.anchoRio || 5.0, 'Río de la Isla');
      rio2 = hacerBrazo(pCruces[1], 4.2, 'Arroyo de la Playa');
    } else {
      const refRio = enD(total * 0.19);
      const zR = pueblo ? (pueblo.z > 0 ? -m * 0.28 : m * 0.28) : refRio.z;
      const N2 = crearRuido(rng.int(1, 1e6));
      const rpts = [];
      for (let k = 0; k <= 10; k++) {
        const x = -m * 0.94 + k * m * 0.188;
        let z = zR + N2.ruido(k * 0.55, 4.7) * m * 0.14;
        if (pueblo && Math.hypot(x - pueblo.x, z - pueblo.z) < hP + 28) {
          z += (z >= pueblo.z ? 1 : -1) * (hP + 32);
        }
        rpts.push({ x, z: clamp(z, -m * 0.92, m * 0.92) });
      }
      if (alturaEn(esc, rpts[0].x, rpts[0].z) < alturaEn(esc, rpts[rpts.length - 1].x, rpts[rpts.length - 1].z)) rpts.reverse();
      rio = crearCamino(esc, { tipo: 'riachuelo', ancho: cfg.anchoRio || 5.5, profundidad: cfg.profundidadRio || undefined, nombre: 'Riachuelo', puntos: rpts });
      ajustarTerrenoACamino(esc, rio);
    }

    // Lagos evitando la pista, el pueblo y el riachuelo
    const lagos = [];
    for (const R of (cfg.radiosLago || [58, 32])) {
      const s2 = buscarSitio(esc, rng, (x, z) =>
        Math.abs(x) < m - R * 1.6 && Math.abs(z) < m - R * 1.6 &&
        distanciaACamino(c, x, z, mu) > R * 1.45 + 22 &&
        (!pueblo || Math.hypot(x - pueblo.x, z - pueblo.z) > hP + R * 1.45) &&
        (!rio || distanciaACamino(rio, x, z) > R * 1.45 + 12) &&
        (!rio2 || distanciaACamino(rio2, x, z) > R * 1.45 + 12) &&
        (!cfg.agua || alturaEn(esc, x, z) > (cfg.agua.nivel || 0) + 3) &&
        lagos.every(l => Math.hypot(l.x - x, l.z - z) > (l.props.radio + R) * 1.7), 1200);
      if (!s2) continue;
      const lago = crearElemento(esc, 'lago', s2.x, s2.z, { radio: R, nombre: R > 45 ? 'Lago grande' : 'Lago', forma: rng.int(1, 99999) });
      excavarLago(esc, lago);
      lagos.push(lago);
    }

    // Poner puentes dejando el primer cruce como vado natural (si hay >= 2 cruces)
    const cruces = crucesCaminoRio(esc).filter(cr => cr.camino.id === c.id);
    const modelosP = cfg.puentes || ['romano', 'madera', 'riotinto'];
    if (cruces.length >= 2) {
      ponerPuentes(esc, { modelos: modelosP, vados: 1 });
    } else if (cruces.length === 1) {
      ponerPuentes(esc, { modelos: modelosP, vados: 0 });
    }

    // Bosques y rocas adaptados al bioma
    const libre = (x, z) =>
      distanciaACamino(c, x, z, mu) > 42 &&
      (!pueblo || Math.hypot(x - pueblo.x, z - pueblo.z) > hP + 24) &&
      (!rio || distanciaACamino(rio, x, z) > 14) &&
      (!rio2 || distanciaACamino(rio2, x, z) > 14) &&
      (!cfg.agua || alturaEn(esc, x, z) > (cfg.agua.nivel || 0) + 1.5) &&
      lagos.every(l => Math.hypot(l.x - x, l.z - z) > l.props.radio * 1.4 + 10);

    for (let k = 0; k < (cfg.numBosques || 14); k++) {
      const s = buscarSitio(esc, rng, libre);
      if (s) {
        crearElemento(esc, 'bosque', s.x, s.z, {
          radio: rng.int(28, 78),
          densidad: rng.range(cfg.densidadBosque?.[0] || 4, cfg.densidadBosque?.[1] || 9),
          especie: rng.pick(cfg.especies || ['mixto'])
        });
      }
    }
    for (let k = 0; k < (cfg.numRocas || 9); k++) {
      const s = buscarSitio(esc, rng, (x, z) => {
        const d = distanciaACamino(c, x, z, mu);
        return d > 13 && d < 34 && (!pueblo || Math.hypot(x - pueblo.x, z - pueblo.z) > hP) && (!cfg.agua || alturaEn(esc, x, z) > (cfg.agua.nivel || 0) + 1);
      });
      if (s) {
        crearElemento(esc, 'rocas', s.x, s.z, {
          radio: 11,
          cantidad: cfg.cantRocas || 8,
          tamMin: cfg.tamRoca?.[0] || 0.8,
          tamMax: cfg.tamRoca?.[1] || 2.8,
          piedra: cfg.piedra || 'mezcla',
          forma: cfg.formaRoca || 'variada'
        });
      }
    }
  }

  registrarPlantilla({ id: 'rally_sierra', nombre: 'Rally Sierra Nevada', icono: '❄️',
    desc: 'Puerto alpino nevado con asfalto, tramos de nieve y grava, aldea nórdica, puentes y vado helado.',
    tam: 1536, bioma: 'nevado',
    aplicar(esc, rng) {
      construirCircuitoRally(esc, rng, {
        terreno: { tipo: 'colinas', escala: 360, altura: 52, octavas: 5 },
        ambiente: { hora: 9.1, niebla: 0.24, nubes: 0.45 },
        tipoCamino: 'asfalto', ancho: 11, bordesCamino: true,
        tramos: [
          { desdeF: 0.14, hastaF: 0.30, tipo: 'nieve', barrera: 'guardarrail' },
          { desdeF: 0.72, hastaF: 0.84, tipo: 'grava' }
        ],
        barreraLateral: 'guardarrail',
        pueblo: { nombre: 'Puerto Blanco', style: 'nordic', casas: 'glb', size: 4, treeDensity: 25 },
        puentes: ['romano', 'madera'],
        especies: ['pinsapo', 'abeto'],
        densidadBosque: [5, 10],
        piedra: 'gris'
      });
    } });

  registrarPlantilla({ id: 'rally_desierto', nombre: 'Rally del Desierto', icono: '🏜',
    desc: 'Dunas y cañones al atardecer con pista rápida de arena y tierra, oasis, poblado y formaciones de roca ocre.',
    tam: 1536, bioma: 'desierto',
    aplicar(esc, rng) {
      construirCircuitoRally(esc, rng, {
        terreno: { tipo: 'dunas', escala: 350, altura: 34, octavas: 5 },
        ambiente: { hora: 17.0, niebla: 0.22, nubes: 0.24 },
        tipoCamino: 'arena', ancho: 12,
        amplitudForma: 0.50,
        tramos: [
          { desdeF: 0.15, hastaF: 0.32, tipo: 'tierra', barrera: 'balas_paja' },
          { desdeF: 0.76, hastaF: 0.88, tipo: 'grava' }
        ],
        barreraLateral: 'cinta',
        pueblo: { nombre: 'Oasis Sur', style: 'desert', casas: 'original', size: 4, treeDensity: 20 },
        puentes: ['madera', 'romano'],
        radiosLago: [62, 28],
        especies: ['palmera_datilera', 'cactus'],
        densidadBosque: [1.5, 4],
        numBosques: 12,
        piedra: 'ocre', formaRoca: 'aguja', tamRoca: [1.4, 4.2], cantRocas: 9
      });
    } });

  registrarPlantilla({ id: 'rally_otono', nombre: 'Rally Bosque de Otoño', icono: '🍂',
    desc: 'Tarde dorada entre hayedos y liquidámbares con asfalto rápido, zonas profundas de barro, aldea y puentes.',
    tam: 1536, bioma: 'otono',
    aplicar(esc, rng) {
      construirCircuitoRally(esc, rng, {
        terreno: { tipo: 'colinas', escala: 390, altura: 42, octavas: 5 },
        ambiente: { hora: 16.3, niebla: 0.28, nubes: 0.48 },
        tipoCamino: 'grava', ancho: 11,
        tramos: [
          { desdeF: 0.11, hastaF: 0.28, tipo: 'asfalto', barrera: 'guardarrail' },
          { desdeF: 0.40, hastaF: 0.46, tipo: 'barro' },
          { desdeF: 0.82, hastaF: 0.89, tipo: 'barro' }
        ],
        barreraLateral: 'valla_madera',
        pueblo: { nombre: 'Valdorado', style: 'european', casas: 'glb', size: 4, treeDensity: 32 },
        puentes: ['romano', 'madera', 'torreon'],
        especies: ['liquidambar', 'mixto'],
        densidadBosque: [6, 11], numBosques: 16,
        piedra: 'musgo'
      });
    } });

  registrarPlantilla({ id: 'rally_costa', nombre: 'Rally Costa Tropical', icono: '🏝',
    desc: 'Circuito isleño rodeando el mar con asfalto costero, playa de arena, puentes de hierro y palmeras.',
    tam: 1536, bioma: 'tropical',
    aplicar(esc, rng) {
      construirCircuitoRally(esc, rng, {
        terreno: { tipo: 'isla', escala: 390, altura: 40, octavas: 5, base: -4 },
        agua: { activa: true, nivel: 0, color: '#1f9fa8' },
        bordes: 'infinito',
        ambiente: { hora: 11.2, niebla: 0.16, nubes: 0.34 },
        tipoCamino: 'asfalto', ancho: 11, bordesCamino: true,
        radioFactor: 0.25, amplitudForma: 0.28, elevMinima: 4.8, profundidadRio: 0.75, rioDesdeCentro: true,
        tramos: [
          { desdeF: 0.16, hastaF: 0.28, tipo: 'arena' },
          { desdeF: 0.74, hastaF: 0.86, tipo: 'grava', barrera: 'guardarrail' }
        ],
        barreraLateral: 'guardarrail',
        pueblo: { nombre: 'Puerto Palma', style: 'andaluz', casas: 'andaluza', size: 3, treeDensity: 30 },
        puentes: ['riotinto', 'muelle'],
        radiosLago: [38],
        especies: ['palmera_datilera', 'liquidambar'],
        densidadBosque: [4, 8],
        piedra: 'granito'
      });
    } });

  // ---------------------------------------------------------------------------
  // Nivel de plataformas integrado en el terreno: una ruta que sube del valle a una cumbre por una cresta con
  // caídas a los lados (no se puede rodear un obstáculo por abajo). Los obstáculos están tallados en el relieve
  // (escalones, grietas, paredes, pilares de roca) y las plataformas puras sirven para llegar a otra parte del
  // terreno: cruzar un abismo o subir por una pared. Medidas pensadas para un salto de SALTO.largo m en horizontal
  // y SALTO.alto m de subida (el juego puede ajustar su física a esto).
  const SALTO = { largo: 5, alto: 2.4 };
  const SALTO_TRAMPOLIN = { largo: 9.0, alto: 5.0 };
  const ESTILO_BIOMA_PLAT = {
    templado: { ladera: 1, senda: 3, hierba: 0.78, cotaNieve: 100000, especies: ['pinsapo', 'liquidambar', 'cerezo_flor', 'almendro_flor', 'mixto', 'pino_pinonero'], pueblo: true, lagos: 2 },
    otono:    { ladera: 2, senda: 3, hierba: 0.52, cotaNieve: 100000, especies: ['liquidambar', 'cerezo_flor', 'pino_pinonero'], pueblo: true, lagos: 2 },
    desierto: { ladera: 5, senda: 9, hierba: 0.34, cotaNieve: 100000, especies: ['palmera_datilera', 'cactus'], pueblo: true, lagos: 1 },
    nevado:   { ladera: 6, senda: 9, hierba: 0.28, cotaNieve: 65,     especies: ['pinsapo'], pueblo: true, lagos: 2 },
    volcanico:{ ladera: 4, senda: 9, hierba: 0,    cotaNieve: 100000, especies: ['seco'], pueblo: false, lagos: 0 },
    aurora:   { ladera: 6, senda: 13, hierba: 0.22, cotaNieve: 55,    especies: ['pinsapo', 'cerezo_flor'], pueblo: true, lagos: 2 },
    tropical: { ladera: 1, senda: 5, hierba: 0.72, cotaNieve: 100000, especies: ['palmera_datilera', 'cerezo_flor', 'liquidambar'], pueblo: true, lagos: 2 },
    medieval: { ladera: 1, senda: 13, hierba: 0.62, cotaNieve: 78,    especies: ['pinsapo', 'pino_pinonero', 'liquidambar'], pueblo: true, lagos: 1 },
    marisma:  { ladera: 10, senda: 8, hierba: 0.76, cotaNieve: 100000, especies: ['liquidambar', 'pinsapo'], pueblo: true, lagos: 2 }
  };
  // Tramos: cada uno devuelve su largo y, una vez colocado, su perfil (altura, hueco) y sus elementos.
  function tramosPlataformas(rng, opts) {
    opts = opts || {};
    const dif = opts.dificultad != null ? clamp(opts.dificultad, 0, 1) : 0.65;
    const fS = opts.factorSalto != null ? clamp(opts.factorSalto, 0.65, 1.0) : (0.76 + dif * 0.22);
    const permitidos = opts.tiposPermitidos ? new Set(opts.tiposPermitidos) : null;
    const permite = t => !permitidos || permitidos.has(t);
    const T = [];
    const llano = (largo, o) => T.push(Object.assign({ tipo: 'llano', largo }, o || {}));
    const rampa = (largo, sube) => T.push({ tipo: 'rampa', largo, sube });
    const escalones = (n) => { const alto = rng.range(1.4, 1.65 + dif * 0.45), huella = rng.range(5.5, 7.5); T.push({ tipo: 'escalones', largo: n * huella + 2, n, alto, huella }); };
    const descenso = (n) => { const k = n || rng.int(3, 4); const alto = rng.range(1.45, 1.85), huella = rng.range(5.8, 7.2); T.push({ tipo: 'descenso', largo: k * huella + 2, n: k, alto, huella, sube: -k * alto }); };
    const grieta = () => T.push({ tipo: 'grieta', largo: rng.range(3.0 * fS + 0.4, 4.55 * fS) });
    const saltoCanon = (largo = 52, sube = 7.5) => T.push({ tipo: 'salto_canon', largo, sube });
    const abismo = (n, sube) => { // plataformas flotantes sobre un tajo
      const pl = [];
      let s = 0, y = 0;
      for (let k = 0; k < n; k++) {
        const hueco = rng.range(2.8 * fS + 0.4, 4.25 * fS), tam = rng.pick([4.2, 4.8, 5.2, 6]);
        s += hueco + tam / 2;
        y += sube / n + rng.range(-0.35, 0.35);
        pl.push({ s, lat: (k % 2 ? 1 : -1) * rng.range(0.5, 2.4 * fS + 0.4), y, tam });
        s += tam / 2;
      }
      s += rng.range(2.8 * fS + 0.4, 4.1 * fS);
      T.push({ tipo: 'abismo', largo: s, pl, sube });
    };
    const muro = () => { const alto = rng.range(8.5, 12.5), n = Math.ceil(alto / 2.05); T.push({ tipo: 'muro', largo: 16, alto, n }); };
    // Puente colgante estrecho y roto sobre un tajo profundo
    const pasarela = (n, sube = 1.5) => {
      const pl = [];
      let s = 0, y = 0;
      for (let k = 0; k < n; k++) {
        const hueco = rng.range(2.1 * fS + 0.25, 3.25 * fS);
        const ancho = rng.range(2.65, 3.15);
        const largoS = rng.range(4.2, 5.3);
        s += hueco + largoS / 2;
        y += sube / n + rng.range(-0.22, 0.22);
        pl.push({ s, lat: (k % 2 ? 1 : -1) * rng.range(0.15, 1.25 * fS), y, ancho, largoS, estilo: 'madera', grosor: 0.7 });
        s += largoS / 2;
      }
      s += rng.range(2.2 * fS + 0.25, 3.3 * fS);
      T.push({ tipo: 'pasarela', largo: s, pl, sube });
    };
    // Muelles/trampolines: 'escalada' para saltar paredes verticales o 'canon' para cruzar grandes barrancos
    const trampolines = (modo = 'escalada', n = 2) => {
      if (modo === 'escalada') {
        const cortes = [];
        const pl = [];
        let sAct = 8;
        let yAct = 0;
        const pasos = Math.max(1, Math.min(2, n));
        for (let k = 0; k < pasos; k++) {
          const alto = rng.range(4.25, 4.75);
          pl.push({ s: sAct - 2.9, lat: k % 2 ? 1.4 : -1.4, y: yAct + 0.65, tam: 3.4, estilo: 'trampolin', rebote: 16.8, grosor: 0.9 });
          cortes.push({ sWall: sAct, alto });
          yAct += alto;
          sAct += 11;
        }
        T.push({ tipo: 'trampolines', modo: 'escalada', largo: sAct, cortes, pl, sube: yAct });
        return;
      }
      const pl = [];
      let s = 0, y = 0;
      const sube = rng.range(2.0, 4.0);
      for (let k = 0; k < n; k++) {
        const hueco = k === 0
          ? clamp(rng.range(2.3 * fS + 0.3, 3.7 * fS + 0.3), 2.2, 4.15)
          : clamp(rng.range(3.6 * fS + 0.6, 5.6 * fS + 0.6), 3.4, 6.4);
        const tam = 3.6;
        s += hueco + tam / 2;
        y += sube / n + rng.range(-0.4, 0.5);
        pl.push({ s, lat: (k % 2 ? 1 : -1) * rng.range(0.4, 1.8), y, tam, estilo: 'trampolin', rebote: 16.6, grosor: 0.9 });
        s += tam / 2;
      }
      s += clamp(rng.range(3.8 * fS + 0.6, 5.8 * fS + 0.6), 3.6, 6.5);
      T.push({ tipo: 'trampolines', modo: 'canon', largo: s, pl, sube });
    };
    const varB = !!opts.variarBloques;
    // Plataformas móviles (oscilación lateral, ascensor vertical o transbordador longitudinal)
    const moviles = (n, sube = 2) => {
      const pl = [];
      let s = 0, y = 0;
      const offEje = varB ? rng.int(0, 2) : 0;
      for (let k = 0; k < n; k++) {
        const hueco = rng.range(2.2 * fS + 0.3, 3.4 * fS);
        const tam = rng.pick([3.9, 4.3, 4.6]);
        s += hueco + tam / 2;
        y += sube / n + rng.range(-0.18, 0.22);
        const modoMov = varB ? ((k + offEje) % 3) : (k % 2);
        let movil, latPl = 0;
        if (modoMov === 1) {
          movil = { ejeLocal: 'y', amp: rng.range(1.05, 1.45), vel: rng.range(1.05, 1.35), fase: k * 1.4 };
          latPl = k % 4 === 1 ? -1.4 : 1.4;
        } else if (modoMov === 2) {
          movil = { ejeLocal: 'z', amp: rng.range(0.85, 1.15), vel: rng.range(1.05, 1.35), fase: k * 1.5 };
          latPl = (k % 2 ? 1 : -1) * 0.9;
        } else {
          movil = { ejeLocal: 'x', amp: rng.range(2.0, 2.75), vel: rng.range(1.1, 1.45), fase: k * 1.6 };
        }
        pl.push({
          s,
          lat: latPl,
          y,
          tam,
          estilo: k % 2 ? 'madera' : 'piedra',
          grosor: 1.0,
          movil
        });
        s += tam / 2;
      }
      s += rng.range(2.3 * fS + 0.3, 3.5 * fS);
      T.push({ tipo: 'moviles', largo: s, pl, sube });
    };
    // Plataformas quebradizas que tiemblan y se derrumban tras pisarlas
    const fragiles = (n, sube = 1.5) => {
      const pl = [];
      let s = 0, y = 0;
      for (let k = 0; k < n; k++) {
        const hueco = rng.range(2.0 * fS + 0.3, 3.05 * fS);
        const tam = rng.range(3.35, 3.85);
        s += hueco + tam / 2;
        y += sube / n + rng.range(-0.2, 0.22);
        pl.push({
          s,
          lat: (k % 2 ? 1 : -1) * rng.range(0.35, 1.75 * fS),
          y,
          tam,
          estilo: 'fragil',
          fragil: true,
          grosor: 0.85
        });
        s += tam / 2;
      }
      s += rng.range(2.1 * fS + 0.3, 3.15 * fS);
      T.push({ tipo: 'fragiles', largo: s, pl, sube });
    };
    // Bifurcación: camino seguro principal vs. camino elevado frágil con monedas extra
    const bifurcacion = (n = 4, sube = 2, modoBif = 'normal') => {
      const pl = [];
      let s = 0, yP = 0, yB = modoBif === 'puentes' ? 1.4 : 0.7;
      const sgB = varB && rng.next() < 0.5 ? -1 : 1;
      for (let k = 0; k < n; k++) {
        const hueco = rng.range(2.2 * fS + 0.25, 3.0 * fS);
        const tamP = modoBif === 'puentes' ? rng.range(3.8, 4.3) : rng.range(4.1, 4.5);
        const tamB = modoBif === 'puentes' ? rng.range(3.2, 3.6) : rng.range(2.9, 3.25);
        s += hueco + tamP / 2;
        yP += sube / n + rng.range(-0.18, 0.22);
        yB += (sube + (modoBif === 'puentes' ? 1.2 : 0.9)) / n;
        pl.push({
          s, lat: -2.4 * sgB, y: yP, tam: tamP,
          estilo: modoBif === 'puentes' ? 'madera' : 'islote',
          grosor: modoBif === 'puentes' ? 0.75 : 1.2,
          ruta: 'principal'
        });
        pl.push({
          s,
          lat: 2.8 * sgB,
          y: yB,
          tam: tamB,
          estilo: modoBif === 'puentes' ? 'madera' : (k % 2 === 1 ? 'fragil' : 'madera'),
          fragil: modoBif === 'puentes' ? false : (k % 2 === 1),
          grosor: 0.85,
          ruta: 'bonus'
        });
        s += tamP / 2;
      }
      s += rng.range(2.2 * fS + 0.25, 3.1 * fS);
      T.push({ tipo: 'bifurcacion', modo: modoBif, conTurbo: modoBif === 'puentes', sgB, largo: s, pl, sube });
    };
    // Islas en zigzag amplio a izquierda y derecha + isla lateral bonus con potenciador
    const zigzagIslas = (n = 5, sube = 2.5) => {
      const pl = [];
      let s = 0, y = 0, latPrev = 0;
      const sg0 = rng.next() < 0.5 ? -1 : 1;
      const idxBonus = Math.max(1, Math.floor(n / 2));
      for (let k = 0; k < n; k++) {
        const tam = rng.range(4.4, 4.9);
        const lat = sg0 * (k % 2 === 0 ? 1 : -1) * rng.range(2.35, 3.05);
        const dLat = Math.max(0, Math.abs(lat - latPrev) - tam * 0.68);
        const maxDs = Math.max(1.8, Math.sqrt(Math.max(4, (3.75 * fS) ** 2 - dLat * dLat)));
        const hueco = rng.range(Math.max(1.6, maxDs * 0.72), maxDs);
        s += hueco + tam / 2;
        y += sube / n + rng.range(-0.22, 0.25);
        pl.push({ s, lat, y, tam, ruta: 'principal' });
        if (k === idxBonus) {
          pl.push({ s: s + 0.4, lat: -Math.sign(lat) * 3.4, y: y + 0.65, tam: 3.4, ruta: 'bonus' });
        }
        s += tam / 2;
        latPrev = lat;
      }
      s += rng.range(2.2 * fS + 0.3, 3.2 * fS);
      T.push({ tipo: 'abismo', subtipo: 'zigzag', largo: s, pl, sube });
    };
    // Cañón combinado: alterna islotes firmes, plataformas móviles y losas quebradizas
    const canonMixto = (n = 5, sube = 2.4) => {
      const pl = [];
      let s = 0, y = 0;
      for (let k = 0; k < n; k++) {
        const hueco = rng.range(2.0 * fS + 0.25, 3.05 * fS);
        const tam = rng.pick([3.8, 4.2, 4.5]);
        s += hueco + tam / 2;
        y += sube / n + rng.range(-0.15, 0.2);
        const rol = k % 3; // 0: móvil X, 1: frágil, 2: móvil Y o piedra firme
        const movil = rol === 0
          ? { ejeLocal: 'x', amp: rng.range(1.8, 2.5), vel: rng.range(1.05, 1.35), fase: k * 1.3 }
          : (rol === 2 ? { ejeLocal: 'y', amp: rng.range(0.95, 1.25), vel: rng.range(1.0, 1.28), fase: k * 1.5 } : null);
        const fragil = rol === 1;
        pl.push({
          s,
          lat: rol === 0 ? 0 : (k % 2 ? 1 : -1) * rng.range(0.6, 1.6),
          y,
          tam,
          estilo: fragil ? 'fragil' : (rol === 2 ? 'madera' : 'piedra'),
          fragil,
          grosor: fragil ? 0.85 : 1.0,
          movil
        });
        s += tam / 2;
      }
      s += rng.range(2.1 * fS + 0.25, 3.1 * fS);
      T.push({ tipo: 'moviles', subtipo: 'mixto', largo: s, pl, sube });
    };
    // Río al fondo de un cañón que corta la cresta: se cruza saltando por pilares de roca que salen del agua
    const rio = (n, sube) => {
      const pi = [];
      let s = 0, rPrev = 0;
      for (let k = 0; k < n; k++) { const r = rng.range(2.0, 2.55); s += rPrev + r + rng.range(2.2 * fS + 0.2, 3.25 * fS); rPrev = r; pi.push({ s, r, lat: rng.range(-2.6, 2.6), y: (k + 1) * sube / n + rng.range(-0.35, 0.35) }); }
      s += rPrev + rng.range(2.4 * fS + 0.2, 3.3 * fS);
      T.push({ tipo: 'rio', largo: s, pi, sube });
    };
    // Poza encajada entre paredes, a la altura de la ruta: se cruza por piedras (caer al agua es caer)
    const lago = (n) => {
      const pd = [];
      let s = 0;
      for (let k = 0; k < n; k++) { const tam = rng.range(2.5, 3.4); s += rng.range(2.2 * fS + 0.2, 3.2 * fS) + tam / 2; pd.push({ s, tam, lat: (k % 2 ? 1 : -1) * rng.range(0.5, 2.5), y: rng.range(-0.3, 0.5) }); s += tam / 2; }
      s += rng.range(2.2 * fS + 0.2, 3.1 * fS);
      T.push({ tipo: 'lago', largo: s, pd });
    };
    const pilares = (n, sube) => {
      const pi = [];
      let s = 0;
      let rPrev = 0;
      for (let k = 0; k < n; k++) { // de borde a borde, 2,4–3,4 m (el primero, desde el borde del tajo)
        const r = rng.range(2.15, 2.75); s += rPrev + r + rng.range(2.2 * fS + 0.2, 3.35 * fS); rPrev = r;
        pi.push({ s, r, lat: rng.range(-2.2, 2.2), y: (k + 1) * sube / n + rng.range(-0.5, 0.5) });
      }
      s += rPrev;
      s += rng.range(3.4 * fS + 0.4, 4.7 * fS);
      T.push({ tipo: 'pilares', largo: s, pi, sube });
    };
    // Tobogán rápido en U con pad turbo al inicio
    const tobogan = (largo = 36, baja = 10.5) => {
      const patronMonedas = varB ? rng.int(0, 2) : 0;
      T.push({ tipo: 'tobogan', largo, baja, sube: -baja, patronMonedas });
    };
    // Tobogán de agua vertiginoso que desemboca en trampolín de lanzamiento y salto sobre lago con balsas
    const toboganAgua = (largoSlide = 29, baja = 10.5) => {
      const uRampa = largoSlide;
      const largo = uRampa + 24.5;
      const pl = [
        { s: uRampa - 0.5, lat: 0, y: -baja + 0.52, tam: 4.4, ancho: 6.4, largoS: 4.2, estilo: 'trampolin_agua', rebote: 16.4, grosor: 0.52 },
        { s: uRampa + 9.8, lat: 0, y: -baja + 0.16, tam: 5.8, ancho: 6.2, largoS: 5.8, estilo: 'balsa', grosor: 0.6 },
        { s: uRampa + 17.6, lat: 0, y: -baja + 0.18, tam: 4.4, ancho: 5.0, largoS: 4.4, estilo: 'balsa', grosor: 0.55 }
      ];
      T.push({ tipo: 'tobogan_agua', largo, uRampa, baja, sube: -baja, pl });
    };
    // Pueblo integrado en la ruta con 3 urbanismos jugables distintos:
    // 'canal' (puentes + gabarra + pasarela de tejados), 'alcazaba' (3 terrazas escalonadas + patios) y 'muralla_tejados' (foso + galerías y balcones)
    let cuentaAldeasTramo = 0;
    let ultimoModoAldea = '';
    const MODOS_ALDEA = ['canal', 'alcazaba', 'muralla_tejados'];
    const MAPA_SEMILLA_ALDEA = {
      4242: 'canal',
      1414: 'alcazaba',
      2222: 'muralla_tejados',
      404: 'alcazaba',
      707: 'canal',
      5555: 'muralla_tejados'
    };
    const aldea = (modoForzado) => {
      cuentaAldeasTramo++;
      let modoAldea = modoForzado || opts.modoAldea || '';
      if (!modoAldea) {
        if (!varB) {
          modoAldea = MAPA_SEMILLA_ALDEA[opts.semilla] || MODOS_ALDEA[Math.abs((opts.semilla || 0) + cuentaAldeasTramo) % MODOS_ALDEA.length];
        } else {
          const dispM = ultimoModoAldea ? MODOS_ALDEA.filter(m => m !== ultimoModoAldea) : MODOS_ALDEA;
          modoAldea = rng.pick(dispM);
        }
      }
      ultimoModoAldea = modoAldea;
      const ladoAldea = varB ? (rng.next() < 0.5 ? -1 : 1) : (((opts.semilla || 1) + cuentaAldeasTramo) % 2 === 0 ? 1 : -1);
      const offsetPuesto = varB ? rng.int(0, 3) : ((opts.semilla || 0) % 4);
      const largo = modoAldea === 'alcazaba' ? 64 : 62;
      const sube = modoAldea === 'canal' ? 1.6 : (modoAldea === 'alcazaba' ? 4.4 : 0);
      T.push({ tipo: 'aldea', modoAldea, largo, nPares: 3, ladoAldea, offsetPuesto, sube });
    };
    // Lago abierto con muelles, balsas flotantes y trampolín central
    const lagoSalto = (n = 5) => {
      const pl = [];
      let s = 2.2;
      const mid = Math.floor(n / 2);
      const sgLago = varB && rng.next() < 0.5 ? -1 : 1;
      let gapMaxNext = null;
      for (let k = 0; k < n; k++) {
        const esTramp = n >= 4 && k === mid;
        const maxGap = gapMaxNext || (3.0 * fS);
        const hueco = rng.range(Math.max(1.9, maxGap - 0.8), maxGap);
        const tam = esTramp ? 3.4 : rng.range(3.25, 3.7);
        s += hueco + tam / 2;
        const movil = (!esTramp && k % 2 === 1 && dif >= 0.35)
          ? { ejeLocal: 'x', amp: rng.range(1.1, 1.55), vel: rng.range(0.95, 1.25), fase: k * 1.3 }
          : null;
        pl.push({
          s,
          lat: movil ? 0 : (esTramp ? 0 : sgLago * (k % 2 ? 1 : -1) * rng.range(0.5, 1.85)),
          y: esTramp ? 0.22 : rng.range(-0.15, 0.2),
          tam,
          estilo: esTramp ? 'trampolin' : 'balsa',
          rebote: esTramp ? 15.8 : 0,
          grosor: esTramp ? 0.65 : 0.55,
          movil
        });
        s += tam / 2;
        gapMaxNext = esTramp ? (4.4 * fS) : null;
      }
      const finGap = gapMaxNext || (3.0 * fS);
      s += rng.range(Math.max(1.9, finGap - 0.7), finGap) + 2.2;
      T.push({ tipo: 'lago_salto', largo: s, pl, sube: 0 });
    };
    // Puente ancho con barras giratorias saltables
    const molinos = (n = 3, conTurbo = false) => {
      const largo = Math.max(30, n * 10 + (conTurbo ? 10 : 6));
      T.push({ tipo: 'molinos', largo, n, conTurbo, sube: 0 });
    };
    // Cueva transitable abovedada con estalactitas, cristales y peligros subterráneos
    const cueva = () => {
      const conRoca = dif >= 0.5 && rng.next() < 0.68;
      const sube = conRoca ? rng.range(2.2, 3.4) : rng.range(-0.8, 1.8);
      T.push({ tipo: 'cueva', largo: 30, sube, conRoca });
    };
    // Cascada animada cayendo al fondo de una poza con piedras húmedas y pasarela de balancín
    const cascada = (n = 4, sube = 0.8) => {
      const pl = [];
      const lado = rng.next() < 0.5 ? 1 : -1;
      let s = 2.4;
      for (let k = 0; k < n; k++) {
        const hueco = rng.range(1.85 * fS + 0.2, 2.7 * fS);
        const esBalancin = k === 1 && dif >= 0.42;
        const largoS = esBalancin ? 4.4 : 3.4;
        const anchoP = esBalancin ? 2.4 : 3.4;
        s += hueco + largoS / 2;
        const lat = esBalancin
          ? -lado * 0.4
          : (k === 2 ? lado * 0.55 : -lado * rng.range(0.55, 1.35));
        const movil = (!esBalancin && k === 2 && dif >= 0.54)
          ? { ejeLocal: 'x', amp: 1.0, vel: rng.range(1.0, 1.24), fase: k * 1.4 }
          : null;
        pl.push({
          s,
          lat: movil ? lado * 0.2 : lat,
          y: (k + 1) * sube / n + rng.range(-0.15, 0.2),
          tam: Math.min(anchoP, largoS),
          ancho: anchoP,
          largoS,
          estilo: esBalancin ? 'cornisa' : 'piedra',
          materialCornisa: esBalancin ? 'madera' : undefined,
          balancin: esBalancin ? { eje: 'x', maxAng: 0.26 + dif * 0.06, vel: 2.4 } : undefined,
          grosor: esBalancin ? 0.55 : 1.25,
          movil
        });
        s += largoS / 2;
      }
      s += rng.range(1.95 * fS + 0.2, 2.8 * fS) + 2.4;
      T.push({ tipo: 'cascada', largo: s, ladoCascada: lado, pl, sube });
    };
    // Zona estrecha de cornisas y vigas basculantes sobre abismo
    const cornisa = (n = 4, sube = 1.4) => {
      const pl = [];
      let s = 0, y = 0;
      for (let k = 0; k < n; k++) {
        const hueco = rng.range(2.15 * fS + 0.2, 2.95 * fS);
        const esDescanso = k === 2;
        const anchoP = esDescanso ? 3.1 : rng.range(2.2, 2.48);
        const largoS = esDescanso ? 4.3 : rng.range(5.0, 5.6);
        const esBalancin = !esDescanso && (k === 1 || (k === 3 && dif >= 0.45));
        s += hueco + largoS / 2;
        y += sube / n + rng.range(-0.15, 0.2);
        pl.push({
          s,
          lat: (k % 2 ? 1 : -1) * rng.range(0.22, 0.65),
          y,
          tam: anchoP,
          ancho: anchoP,
          largoS,
          estilo: 'cornisa',
          materialCornisa: esDescanso ? 'piedra' : 'madera',
          balancin: esBalancin ? { eje: k === 1 ? 'x' : 'z', maxAng: 0.26 + dif * 0.08, vel: 2.5 } : undefined,
          grosor: esDescanso ? 0.95 : 0.65,
          esDescanso
        });
        s += largoS / 2;
      }
      s += rng.range(2.15 * fS + 0.2, 2.95 * fS);
      T.push({ tipo: 'cornisa', largo: s, pl, sube });
    };
    // Paso por muralla almenada elevada con puente levadizo de brecha
    const muralla = (n = 4, sube = 1.6) => {
      const pl = [];
      let s = 0, y = 0;
      for (let k = 0; k < n; k++) {
        const hueco = rng.range(2.05 * fS + 0.2, 2.85 * fS);
        const esPuente = k === 1;
        const anchoP = esPuente ? 3.2 : 4.6;
        const largoS = esPuente ? 5.2 : rng.range(6.0, 6.8);
        s += hueco + largoS / 2;
        y += sube / n + rng.range(-0.12, 0.22);
        pl.push({
          s,
          lat: (k % 2 ? 1 : -1) * rng.range(0.18, 0.55),
          y,
          tam: anchoP,
          ancho: anchoP,
          largoS,
          estilo: esPuente ? 'puente_levadizo' : 'muralla_adarve',
          balancin: (esPuente && dif >= 0.45) ? { eje: 'x', maxAng: 0.24, vel: 2.4 } : undefined,
          grosor: esPuente ? 0.6 : 1.4,
          esPuente
        });
        s += largoS / 2;
      }
      s += rng.range(2.05 * fS + 0.2, 2.85 * fS);
      T.push({ tipo: 'muralla', largo: s, pl, sube });
    };
    // Fortaleza / Castillo con foso, puentes levadizos, portón con rastrillo, patio de armas y torreón
    const castillo = () => {
      const pl = [
        {
          s: 6.5, lat: 0, y: 0.16, tam: 3.8, ancho: 3.8, largoS: 4.6,
          estilo: 'puente_levadizo', grosor: 0.58, ruta: 'principal'
        },
        {
          s: 12.6, lat: 0, y: 0.28, tam: 3.6, ancho: 3.6, largoS: 4.6,
          estilo: 'puente_levadizo', grosor: 0.58,
          balancin: dif >= 0.5 ? { eje: 'x', maxAng: 0.22, vel: 2.3 } : undefined,
          ruta: 'principal'
        }
      ];
      T.push({ tipo: 'castillo', largo: 48, sube: 2.4, pl });
    };

    // Inicio configurable por fase (compacto y variado en fases aleatorias)
    llano(opts.inicioCorto ? 12 : 24, { inicio: true });
    const intro = opts.intro || 'clasico';
    if (intro === 'directo') { /* entra directamente al primer gran tramo sin pasillo repetido */ }
    else if (intro === 'tobogan_inicio') { tobogan(26, 7.8); llano(10, { control: true }); }
    else if (intro === 'muelles_inicio') { trampolines('canon', 1); llano(10, { control: true }); }
    else if (intro === 'islas_inicio') { zigzagIslas(3, 1.4); llano(10, { control: true }); }
    else if (intro === 'pasarela') { pasarela(3, 1.2); llano(12, { control: true }); }
    else if (intro === 'trampolin') { trampolines('escalada', 1); llano(12, { control: true }); }
    else if (intro === 'descenso') { descenso(3); llano(8); grieta(); llano(12, { control: true }); }
    else if (intro === 'pilares') { pilares(4, 2); llano(12, { control: true }); }
    else if (intro === 'fragiles') { fragiles(4, 1.2); llano(12, { control: true }); }
    else { escalones(3); llano(10); grieta(); llano(12, { control: true }); }

    const mapaBloques = {
      abismo: () => { rampa(varB ? rng.int(18, 28) : 30, varB ? rng.range(4.5, 7) : 6.5); abismo(rng.int(4, 5), 3); llano(12, { control: true }); },
      pilares: () => { pilares(rng.int(4, 5), 2.5); escalones(2); llano(10, { control: true }); },
      muro: () => {
        const alto = rng.range(8.5, 12.5), n = Math.ceil(alto / 2.05);
        T.push({ tipo: 'muro', largo: 16, alto, n, dirMuro: varB && rng.next() < 0.5 ? -1 : 1 });
        llano(12, { control: true });
      },
      grieta: () => { grieta(); rampa(24, 6); llano(8); grieta(); llano(12, { control: true }); },
      rio: () => { rio(rng.int(4, 5), 2); llano(12, { control: true }); },
      lago: () => { lago(rng.int(4, 5)); escalones(2); llano(12, { control: true }); },
      pasarela: () => { pasarela(rng.int(4, 5), 2); llano(12, { control: true }); },
      trampolines: () => { trampolines(rng.next() < 0.5 ? 'escalada' : 'canon', 2); llano(12, { control: true }); },
      trampolines_escalada: () => { trampolines('escalada', 2); llano(12, { control: true }); },
      trampolines_canon: () => { trampolines('canon', rng.int(2, 3)); llano(12, { control: true }); },
      moviles: () => { moviles(rng.int(3, 4), 2); llano(12, { control: true }); },
      fragiles: () => { fragiles(rng.int(4, 5), 2); llano(12, { control: true }); },
      bifurcacion: () => { bifurcacion(4, 2); llano(12, { control: true }); },
      descenso: () => { descenso(rng.int(3, 4)); llano(10, { control: true }); },
      tobogan: () => {
        const lT = varB ? rng.int(28, 42) : 36;
        const bT = varB ? Math.round(rng.range(8.5, 12.8) * 10) / 10 : 10.5;
        tobogan(lT, bT);
        llano(12, { control: true });
      },
      tobogan_agua: () => {
        const lS = varB ? rng.int(26, 32) : 29;
        const bA = varB ? Math.round(rng.range(9.2, 11.8) * 10) / 10 : 10.5;
        toboganAgua(lS, bA);
        llano(12, { control: true });
      },
      aldea: () => { aldea(); llano(12, { control: true }); },
      lago_salto: () => { lagoSalto(varB ? rng.int(4, 6) : 5); llano(12, { control: true }); },
      molinos: () => { molinos(rng.int(2, 3), false); llano(12, { control: true }); },
      zigzag_islas: () => { zigzagIslas(rng.int(4, 5), rng.range(1.5, 3.2)); llano(11, { control: true }); },
      tobogan_salto: () => { tobogan(rng.int(26, 33), rng.range(8.5, 11.2)); llano(7); trampolines('canon', rng.int(1, 2)); llano(11, { control: true }); },
      slalom_molinos: () => { molinos(rng.int(3, 4), true); llano(11, { control: true }); },
      canon_mixto: () => { canonMixto(rng.int(4, 5), rng.range(1.8, 3.0)); llano(11, { control: true }); },
      doble_puente: () => { bifurcacion(rng.int(4, 5), rng.range(1.5, 2.5), 'puentes'); llano(11, { control: true }); },
      rampa_descenso: () => { rampa(22, -rng.range(6.5, 9.0)); grieta(); descenso(3); llano(10, { control: true }); },
      cueva: () => { cueva(); llano(12, { control: true }); },
      cascada: () => { cascada(4, rng.range(0.4, 1.2)); llano(12, { control: true }); },
      cornisa: () => { cornisa(4, rng.range(0.8, 1.8)); llano(12, { control: true }); },
      muralla: () => { muralla(4, rng.range(0.8, 2.0)); llano(12, { control: true }); },
      castillo: () => { castillo(); llano(12, { control: true }); },
      salto_canon: () => { saltoCanon(varB ? rng.int(48, 56) : 52, varB ? Math.round(rng.range(6.0, 9.5) * 10) / 10 : 7.5); llano(12, { control: true }); }
    };

    if (Array.isArray(opts.bloques) && opts.bloques.length) {
      for (const clave of opts.bloques) {
        if (mapaBloques[clave]) mapaBloques[clave]();
      }
    } else {
      const catalogoBloques = [
        { req: 'abismo', fn: mapaBloques.abismo },
        { req: 'pilares', fn: mapaBloques.pilares },
        { req: 'muro', fn: mapaBloques.muro },
        { req: 'pasarela', fn: mapaBloques.pasarela },
        { req: 'trampolines', fn: mapaBloques.trampolines },
        { req: 'moviles', fn: mapaBloques.moviles },
        { req: 'fragiles', fn: mapaBloques.fragiles },
        { req: 'bifurcacion', fn: mapaBloques.bifurcacion },
        { req: 'tobogan', fn: mapaBloques.tobogan },
        { req: 'tobogan_agua', fn: mapaBloques.tobogan_agua },
        { req: 'aldea', fn: mapaBloques.aldea },
        { req: 'lago_salto', fn: mapaBloques.lago_salto },
        { req: 'molinos', fn: mapaBloques.molinos },
        { req: 'cueva', fn: mapaBloques.cueva },
        { req: 'cascada', fn: mapaBloques.cascada },
        { req: 'cornisa', fn: mapaBloques.cornisa },
        { req: 'muralla', fn: mapaBloques.muralla },
        { req: 'castillo', fn: mapaBloques.castillo },
        { req: 'salto_canon', fn: mapaBloques.salto_canon },
        { req: 'rio', fn: mapaBloques.rio },
        { req: 'lago', fn: mapaBloques.lago }
      ];
      const numBloques = opts.numBloques != null ? Math.max(2, Math.min(6, opts.numBloques | 0)) : 5;
      const disp = permitidos ? catalogoBloques.filter(b => permite(b.req)) : catalogoBloques.slice();
      for (let k = disp.length - 1; k > 0; k--) { const j = rng.int(0, k); [disp[k], disp[j]] = [disp[j], disp[k]]; }
      disp.slice(0, numBloques).forEach(b => b.fn());
    }

    // Tramo final configurable
    const fin = opts.final || 'abismo';
    if (fin === 'trampolines') { trampolines('canon', 2); escalones(2); rampa(16, 4); }
    else if (fin === 'moviles') { moviles(3, 3); escalones(2); }
    else if (fin === 'fragiles') { fragiles(4, 2); escalones(3); }
    else if (fin === 'pasarela') { pasarela(4, 2); rampa(18, 4); }
    else if (fin === 'muro') { muro(); escalones(2); }
    else if (fin === 'molinos') { molinos(2); rampa(16, 4); }
    else if (permite('abismo')) { abismo(rng.int(4, 5), 4); escalones(3); rampa(18, 4); }
    else { escalones(4); rampa(20, 6); }

    llano(34, { cumbre: true });
    return T;
  }

  function generarEjeRuta(total, Tm, rng, trazado) {
    const lim = Tm * 0.42;
    if (!trazado || trazado === 'clasico') {
      const eje = [];
      let x = -Tm * 0.34, z = -Tm * 0.3, a = Math.atan2(Tm * 0.6, Tm * 0.68) + rng.range(-0.2, 0.2);
      const fase = rng.range(0, 6.28), amp = rng.range(0.35, 0.6);
      for (let s = 0; s <= total; s += 1) {
        const rumbo = a + Math.sin(s / 70 + fase) * amp;
        let dx = Math.cos(rumbo), dz = Math.sin(rumbo);
        if (Math.abs(x) > lim * 0.9 || Math.abs(z) > lim * 0.9) {
          const l = Math.hypot(x, z) || 1;
          dx = dx * 0.6 - x / l * 0.4;
          dz = dz * 0.6 - z / l * 0.4;
          const n = Math.hypot(dx, dz); dx /= n; dz /= n;
          a = Math.atan2(dz, dx) - Math.sin(s / 70 + fase) * amp;
        }
        eje.push({ s, x, z, tx: dx, tz: dz });
        x += dx; z += dz;
      }
      return eje;
    }

    const ang0 = rng.range(0, Math.PI * 2);
    const espejo = rng.next() < 0.5 ? -1 : 1;
    const fase = rng.range(0, Math.PI * 2);
    const pts = [];

    if (trazado === 'herradura' || trazado === 'espiral') {
      const M = Math.max(500, Math.ceil(total * 5));
      const crudos = [];
      if (trazado === 'herradura') {
        const span = clamp(total / rng.range(122, 146), 2.05, 3.35);
        const R = clamp(total / span, 95, 195);
        for (let i = 0; i <= M; i++) {
          const u = i / M;
          const th = ang0 + espejo * (u - 0.5) * span;
          const rr = R + Math.sin(u * Math.PI * 2 + fase) * 8;
          crudos.push({ x: Math.cos(th) * rr, z: Math.sin(th) * rr });
        }
      } else {
        const R0 = rng.range(196, 218), R1 = rng.range(84, 98);
        const span = clamp(total / ((R0 + R1) * 0.5), 1.75, 3.25);
        for (let i = 0; i <= M; i++) {
          const u = i / M;
          const th = ang0 + espejo * u * span;
          const rr = lerp(R0, R1, u) + Math.sin(u * Math.PI * 2.5 + fase) * 5;
          crudos.push({ x: Math.cos(th) * rr, z: Math.sin(th) * rr });
        }
      }
      // Remuestrear a paso exacto de 1 m en longitud de arco
      const acum = [0];
      for (let i = 1; i < crudos.length; i++) {
        acum.push(acum[i - 1] + Math.hypot(crudos[i].x - crudos[i - 1].x, crudos[i].z - crudos[i - 1].z));
      }
      const lReal = acum[acum.length - 1] || 1;
      const escR = total / lReal;
      for (const c of crudos) { c.x *= escR; c.z *= escR; }
      for (let i = 0; i < acum.length; i++) acum[i] *= escR;

      let idx = 0;
      const sMax = Math.floor(total);
      for (let s = 0; s <= sMax; s += 1) {
        while (idx < acum.length - 2 && acum[idx + 1] < s) idx++;
        const dsSeg = Math.max(1e-5, acum[idx + 1] - acum[idx]);
        const f = clamp((s - acum[idx]) / dsSeg, 0, 1);
        pts.push({
          s,
          x: lerp(crudos[idx].x, crudos[idx + 1].x, f),
          z: lerp(crudos[idx].z, crudos[idx + 1].z, f)
        });
      }
    } else {
      // Integración por longitud de arco exacta (zigzag, ese, cresta_azar)
      let x = 0, z = 0;
      const pasoInt = 0.25;
      const sMax = Math.floor(total);
      for (let s4 = 0; s4 <= sMax * 4; s4++) {
        const s = s4 * pasoInt;
        let rumbo;
        if (trazado === 'zigzag') {
          rumbo = ang0 + espejo * (0.68 * Math.sin(s / 46 + fase) + 0.14 * Math.cos(s / 24 + fase * 0.6));
        } else if (trazado === 'ese') {
          rumbo = ang0 + espejo * (0.84 * Math.sin((s / Math.max(1, total)) * Math.PI * 2 + fase * 0.25));
        } else {
          rumbo = ang0 + espejo * (0.54 * Math.sin(s / 54 + fase));
        }
        if (s4 % 4 === 0) pts.push({ s: s4 / 4, x, z });
        x += Math.cos(rumbo) * pasoInt;
        z += Math.sin(rumbo) * pasoInt;
      }
    }

    // Centrar dentro de [-232, 232] sin deformar las distancias de 1 m
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const q of pts) {
      if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x;
      if (q.z < minZ) minZ = q.z; if (q.z > maxZ) maxZ = q.z;
    }
    const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
    const margenX = Math.max(0, 232 - (maxX - minX) * 0.5);
    const margenZ = Math.max(0, 232 - (maxZ - minZ) * 0.5);
    const offX = trazado === 'herradura' || trazado === 'espiral' ? 0 : rng.range(-Math.min(24, margenX), Math.min(24, margenX));
    const offZ = trazado === 'herradura' || trazado === 'espiral' ? 0 : rng.range(-Math.min(24, margenZ), Math.min(24, margenZ));
    for (const q of pts) {
      q.x = q.x - cx + offX;
      q.z = q.z - cz + offZ;
    }
    const eje = [];
    for (let i = 0; i < pts.length; i++) {
      const a2 = pts[Math.max(0, i - 1)], b2 = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b2.x - a2.x, dz = b2.z - a2.z;
      const n = Math.hypot(dx, dz) || 1;
      eje.push({ s: pts[i].s, x: pts[i].x, z: pts[i].z, tx: dx / n, tz: dz / n });
    }
    return eje;
  }

  function nivelPlataformas(esc, rng, opts) {
    opts = opts || {};
    const t = esc.terreno, Tm = t.tam, r = t.res, p = paso(esc);
    const estiloBioma = ESTILO_BIOMA_PLAT[t.bioma] || ESTILO_BIOMA_PLAT.templado;
    const tramos = tramosPlataformas(rng, opts);
    let total = 0;
    for (const tr of tramos) { tr.s0 = total; total += tr.largo; tr.s1 = total; }
    // 1. Eje de la ruta: clásico en campaña o curvas variadas (herradura, espiral, zigzag, ese, cresta libre) en aleatorias
    const eje = generarEjeRuta(total, Tm, rng, opts.trazado);
    const en = s => eje[Math.max(0, Math.min(eje.length - 1, Math.round(s)))];
    const aMundo = (s, lat) => { const q = en(s); return { x: q.x - q.tz * lat, z: q.z + q.tx * lat }; };
    // 2. Alturas del recorrido (absolutas): compensa si hay descensos o toboganes para quedar siempre sobre el valle
    const base = t.alturas.slice();
    const baseEn = (xx, zz) => alturaEn(esc, xx, zz);
    let Hrel = 0, minRel = 0;
    for (const tr of tramos) {
      if (tr.tipo === 'rampa' || tr.tipo === 'abismo' || tr.tipo === 'pilares' || tr.tipo === 'rio'
        || tr.tipo === 'pasarela' || tr.tipo === 'moviles' || tr.tipo === 'fragiles'
        || tr.tipo === 'bifurcacion' || tr.tipo === 'trampolines' || tr.tipo === 'tobogan' || tr.tipo === 'tobogan_agua' || tr.tipo === 'aldea'
        || tr.tipo === 'cueva' || tr.tipo === 'cascada' || tr.tipo === 'cornisa'
        || tr.tipo === 'muralla' || tr.tipo === 'castillo' || tr.tipo === 'salto_canon') {
        Hrel += (tr.sube || 0);
      } else if (tr.tipo === 'escalones') Hrel += tr.n * tr.alto;
      else if (tr.tipo === 'descenso') Hrel -= tr.n * tr.alto;
      else if (tr.tipo === 'muro') Hrel += tr.alto;
      minRel = Math.min(minRel, Hrel);
    }
    let refBase = baseEn(eje[0].x, eje[0].z);
    if (opts.entorno) {
      for (let i = 0; i < eje.length; i += 8) refBase = Math.max(refBase, baseEn(eje[i].x, eje[i].z));
    }
    const extraEntorno = opts.entorno === 'descenso' ? 18 : (opts.entorno === 'islas' ? 2 : 0);
    let H = refBase + 12 + Math.max(0, -minRel) + extraEntorno;
    for (const tr of tramos) {
      tr.h0 = H;
      if (tr.tipo === 'rampa' || tr.tipo === 'abismo' || tr.tipo === 'pilares' || tr.tipo === 'rio'
        || tr.tipo === 'pasarela' || tr.tipo === 'moviles' || tr.tipo === 'fragiles'
        || tr.tipo === 'bifurcacion' || tr.tipo === 'trampolines' || tr.tipo === 'tobogan' || tr.tipo === 'tobogan_agua' || tr.tipo === 'aldea'
        || tr.tipo === 'cueva' || tr.tipo === 'cascada' || tr.tipo === 'cornisa'
        || tr.tipo === 'muralla' || tr.tipo === 'castillo' || tr.tipo === 'salto_canon') {
        H += (tr.sube || 0);
      } else if (tr.tipo === 'escalones') H += tr.n * tr.alto;
      else if (tr.tipo === 'descenso') H -= tr.n * tr.alto;
      else if (tr.tipo === 'muro') H += tr.alto;
      tr.h1 = H;
    }
    const ANCHO = opts.ancho || 9; // media anchura de la parte transitable
    const Nv = crearRuido(rng.int(1, 99999));
    const busca = s => { let lo = 0, hi = tramos.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (tramos[m].s0 <= s) lo = m; else hi = m - 1; } return tramos[lo]; };
    // perfil(s, lat) → { h, hueco, ancho }
    const perfil = (s, lat) => {
      const tr = busca(Math.max(0, Math.min(total - 0.001, s))), u = s - tr.s0;
      switch (tr.tipo) {
        case 'rampa': return { h: tr.h0 + tr.sube * suave(u / tr.largo) };
        case 'tobogan': {
          const hBaseT = tr.h0 - tr.baja * suave(u / tr.largo);
          const borde = Math.max(0, Math.abs(lat) - 3.7);
          return { h: hBaseT + Math.min(3.0, borde * 0.75), ancho: Math.max(ANCHO, 8.5), tobogan: true };
        }
        case 'tobogan_agua': {
          if (u <= tr.uRampa + 1.0) {
            const hBaseT = tr.h0 - tr.baja * suave(clamp(u / tr.uRampa, 0, 1));
            const borde = Math.max(0, Math.abs(lat) - 3.6);
            return { h: hBaseT + Math.min(3.2, borde * 0.8), ancho: Math.max(ANCHO, 8.6), tobogan: true };
          }
          if (u > tr.largo - 2.2) return { h: tr.h1 };
          if (Math.abs(lat) >= 16.5) return { h: tr.h1 + 4.2, pared: true, ancho: 23 };
          return { h: tr.h1 - 4.4, charca: true, ancho: 16.5 };
        }
        case 'aldea': {
          const anchoUrb = Math.max(ANCHO + 15.5, 24.5);
          const modoA = tr.modoAldea || 'canal';
          if (modoA === 'canal') {
            if (u >= 22.5 && u <= 38.5) {
              if (Math.abs(lat) >= 16.2) return { h: tr.h0 + 4.8, pared: true, ancho: anchoUrb };
              return { h: tr.h0 - 4.4, charca: true, ancho: 16.2 };
            }
            const hPlaza = u > 38.5 ? tr.h1 : tr.h0;
            const extraBarrio = Math.abs(lat) > 15.0 ? 0.9 : 0;
            return { h: hPlaza + extraBarrio, ancho: anchoUrb, aldea: true };
          }
          if (modoA === 'alcazaba') {
            const hT = u < 20.8 ? tr.h0 : (u < 41.8 ? tr.h0 + 2.2 : tr.h1);
            const extraBarrio = Math.abs(lat) > 15.2 ? 0.85 : 0;
            return { h: hT + extraBarrio, ancho: anchoUrb, aldea: true };
          }
          // 'muralla_tejados': foso urbano central que obliga a subir por balcones, azoteas y puentes de tejado
          if (u >= 24.5 && u <= 37.5) {
            if (Math.abs(lat) >= 16.2) return { h: tr.h0 + 4.8, pared: true, ancho: anchoUrb };
            return { h: tr.h0 - 4.2, charca: true, ancho: 16.2 };
          }
          const extraB = Math.abs(lat) > 15.0 ? 0.85 : 0;
          return { h: tr.h0 + extraB, ancho: anchoUrb, aldea: true };
        }
        case 'molinos': return { h: tr.h0, ancho: Math.max(ANCHO, 9.8), molinos: true };
        case 'lago_salto': {
          if (u < 2.2) return { h: tr.h0 };
          if (u > tr.largo - 2.2) return { h: tr.h1 };
          if (Math.abs(lat) >= 16.5) return { h: tr.h0 + 4.2, pared: true, ancho: 23 };
          return { h: tr.h0 - 4.2, charca: true, ancho: 16.5 };
        }
        case 'escalones': { const k = Math.min(tr.n, Math.max(0, Math.floor((u - 1) / tr.huella) + 1)); return { h: tr.h0 + k * tr.alto }; }
        case 'descenso': { const k = Math.min(tr.n, Math.max(0, Math.floor((u - 1) / tr.huella) + 1)); return { h: tr.h0 - k * tr.alto }; }
        case 'grieta': case 'abismo': case 'pasarela': case 'moviles': case 'fragiles': case 'bifurcacion': case 'cornisa': case 'muralla':
          return u < p * 0.8 ? { h: tr.h0 } : u > tr.largo - p * 0.8 ? { h: tr.h1 } : { h: tr.h0, hueco: true };
        case 'salto_canon':
          return u < 4.6 ? { h: tr.h0 } : u > tr.largo - 4.6 ? { h: tr.h1 } : { h: tr.h0, hueco: true, canonHueco: true };
        case 'castillo': {
          if (u < 2.4) return { h: tr.h0 };
          if (u < 16.4) {
            if (Math.abs(lat) >= 13.5) return { h: tr.h0 + 4.5, pared: true, ancho: 19 };
            return { h: tr.h0 - 4.4, charca: true, ancho: 13.5 };
          }
          if (u < 36.0) return { h: tr.h0, ancho: 14.5, castillo: true };
          if (u < 42.0) return { h: tr.h0 + 1.2, ancho: 11.5, castillo: true };
          return { h: tr.h1, ancho: 11.5, castillo: true };
        }
        case 'cueva': {
          if (Math.abs(lat) >= 5.5) return { h: tr.h0 + Math.max(0, tr.sube || 0) + 7.8, pared: true, ancho: 11.5 };
          return { h: tr.h0 + (tr.sube || 0) * suave(u / tr.largo), ancho: 5.8, cueva: true };
        }
        case 'cascada': {
          if (u < 2.4) return { h: tr.h0 };
          if (u > tr.largo - 2.4) return { h: tr.h1 };
          const lado = tr.ladoCascada || 1;
          if (lat * lado >= 6.8) return { h: tr.h0 + 9.4, pared: true, ancho: 16 };
          if (-lat * lado >= 12.5) return { h: tr.h0 + 4.0, pared: true, ancho: 16 };
          return { h: tr.h0 - 4.4, charca: true, ancho: 13 };
        }
        case 'trampolines': {
          if (tr.modo === 'canon') return u < p * 0.8 ? { h: tr.h0 } : u > tr.largo - p * 0.8 ? { h: tr.h1 } : { h: tr.h0, hueco: true };
          let hAct = tr.h0;
          for (const c of tr.cortes || []) {
            if (u >= c.sWall - 0.5 + Nv.ruido(lat / 6, tr.s0 + c.sWall) * 0.5) hAct += c.alto;
          }
          return { h: hAct };
        }
        case 'muro': return { h: u < tr.largo - 1.5 + Nv.ruido(lat / 6, tr.s0) * 0.35 ? tr.h0 : tr.h1 };
        case 'lago': {
          if (u < p * 0.8 || u > tr.largo - p * 0.8) return { h: u < tr.largo / 2 ? tr.h0 : tr.h1 };
          const dl = Math.abs(lat);
          if (dl < ANCHO - 1) return { h: tr.h0 - 4.5, charca: true };
          return { h: tr.h0 + 5, pared: true };
        }
        case 'rio':
        case 'pilares': {
          for (const pi of tr.pi) if (Math.hypot(u - pi.s, lat - pi.lat) < pi.r + p * 0.4) return { h: tr.h0 + pi.y, pilar: true };
          return u < p * 0.8 ? { h: tr.h0 } : u > tr.largo - p * 0.8 ? { h: tr.h1 } : { h: tr.h0, hueco: true };
        }
        default: return { h: tr.h0, ancho: tr.cumbre ? ANCHO + 5 : undefined };
      }
    };
    // altura de la ruta suavizada (para la forma del macizo: sin escalones ni huecos)
    const hSuave = new Float32Array(eje.length);
    { const crudo = eje.map(q => perfil(q.s, 0).h); for (let i = 0; i < eje.length; i++) { let a2 = 0, n2 = 0; for (let d = -18; d <= 18; d++) { const v = crudo[Math.max(0, Math.min(eje.length - 1, i + d))]; a2 += v; n2++; } hSuave[i] = a2 / n2; } }
    // 3. Tallar el terreno: cada punto toma el perfil del punto del eje más cercano
    // para cada punto de la rejilla, el punto del eje más cercano (se recorre cada punto del eje y su entorno)
    const ALC = 175, mejorD = new Float32Array(r * r).fill(Infinity), mejorI = new Int32Array(r * r).fill(-1);
    // Macizo: la ruta va por el borde de una montaña que baja al valle. Es la envolvente (el máximo) de unos conos suaves
    // bajo cada punto de la ruta: continuo aunque la ruta serpentee. Bajo la ruta queda un cortado de 10–22 m (no se
    // sube andando desde abajo) y luego una ladera tendida (≤ ~25°) que se funde con el valle.
    const macizo = base.slice();
    const corteEn = qi => 10 + (Nv.ruido(eje[qi].s / 40, 11) * 0.5 + 0.5) * 12;
    const rad = Math.ceil(ALC / p), m0 = Tm / 2;
    eje.forEach((q, qi) => {
      const ci = Math.round((q.x + m0) / p), cj = Math.round((q.z + m0) / p);
      const cono = qi % 2 === 0, hq = hSuave[qi] - corteEn(qi), bq = alturaEn(esc, q.x, q.z);
      const alc = opts.entorno === 'islas'
        ? Math.max(18, (hq - bq) * 0.85) + (Nv.ruido(q.s / 40, 21) * 0.5 + 0.5) * 10
        : Math.max(60, (hq - bq) * 2.3) + (Nv.ruido(q.s / 60, 21) * 0.5 + 0.5) * 30;
      for (let j = Math.max(0, cj - rad); j <= Math.min(r - 1, cj + rad); j++) for (let i = Math.max(0, ci - rad); i <= Math.min(r - 1, ci + rad); i++) {
        const k = j * r + i, d = (-m0 + i * p - q.x) ** 2 + (-m0 + j * p - q.z) ** 2;
        if (d < mejorD[k]) { mejorD[k] = d; mejorI[k] = qi; }
        if (cono && hq > base[k]) { const v = lerp(hq, base[k], suaveEntre(0, alc, Math.sqrt(d) - ANCHO - 6)); if (v > macizo[k]) macizo[k] = v; }
      }
    });
    const sendero = new Set();
    for (let j = 0; j < r; j++) for (let i = 0; i < r; i++) {
      const wx = -Tm / 2 + i * p, wz = -Tm / 2 + j * p;
      const best = mejorI[j * r + i] >= 0 ? eje[mejorI[j * r + i]] : null, bd = mejorD[j * r + i];
      if (!best || bd > ALC * ALC) continue;
      const k = j * r + i, b = base[k];
      // posición a lo largo (s) y de lado (lat), proyectando sobre la tangente del punto más cercano
      const s = best.s + ((wx - best.x) * best.tx + (wz - best.z) * best.tz);
      const lat = -(wx - best.x) * best.tz + (wz - best.z) * best.tx;
      // más allá de los extremos de la ruta, la distancia cuenta como si fuera de lado (el macizo la rodea igual)
      const fuera = Math.max(0, -s, s - total), dl = Math.hypot(lat, fuera);
      const pf = perfil(Math.max(0, Math.min(total - 0.01, s)), lat), ancho = (pf.ancho || ANCHO) + Nv.ruido(s / 25, lat / 40 + 3) * 1.5;
      const mz = macizo[k], caida = Math.max(0, pf.h - mz), margen = 2.5 + caida * (0.22 + (Nv.ruido(s / 18, lat) * 0.5 + 0.5) * 0.25);
      if (pf.hueco || pf.pilar) {
        if (pf.pilar) { t.alturas[k] = pf.h; continue; }
        // tajo: un barranco que corta el macizo de lado a lado, con el fondo bien por debajo de la ruta
        const fondo = Math.min(b, pf.h - 14) - 4;
        const lado = ancho + margen + (pf.canonHueco ? 44 : 10);
        t.alturas[k] = dl < lado ? lerp(fondo, mz, suaveEntre(lado - 8, lado, dl)) : mz;
        if (dl < lado - 6 && busca(Math.max(0, Math.min(total - 0.01, s))).tipo === 'rio') t.materiales[k] = 9; // lecho del río: grava, sin hierba
        continue;
      }
      const anchoEf = pf.pared ? (pf.ancho || (ANCHO + 2.5)) : (pf.ancho || (pf.charca ? ANCHO + 2.5 : ancho)); // las paredes/orillas enteras hasta el borde
      const w = suaveEntre(anchoEf, anchoEf + margen, dl);
      t.alturas[k] = lerp(pf.h, mz, w);
      if (dl < 1.4 && !pf.ancho && !pf.charca) sendero.add(k);
      if (pf.charca) t.materiales[k] = 9;
      if (pf.cueva) t.materiales[k] = 13;
      if (pf.castillo && dl < 12.0) t.materiales[k] = 13;
      if (pf.aldea && dl < 12.5) t.materiales[k] = 13;
      if (pf.molinos && dl < 4.8) t.materiales[k] = 13;
      if (pf.tobogan && dl < 3.6) t.materiales[k] = t.bioma === 'volcanico' ? 19 : (t.bioma === 'nevado' ? 6 : 9);
    }
    // los bordes de los tajos, rectos: el punto cuyo eje cae en el tajo pero está pegado a suelo transitable no se suaviza
    // 4. Suelo: senda según bioma por el centro, roca en las paredes (lo hace el material automático por pendiente)
    for (let j = 1; j < r - 1; j++) for (let i = 1; i < r - 1; i++) {
      const k = j * r + i;
      if (mejorI[k] < 0 || t.materiales[k] || Math.abs(t.alturas[k] - base[k]) < 0.5) continue;
      if (pendienteIdx(esc, i, j) < 0.8) t.materiales[k] = estiloBioma.ladera;
    }
    for (const k of sendero) { // la senda, solo donde se pisa (no por las paredes ni los bordes de los tajos)
      const i = k % r, j = (k - i) / r, h = t.alturas[k];
      const empinado = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a2, b2]) => { const ii = i + a2, jj = j + b2; return ii >= 0 && jj >= 0 && ii < r && jj < r && Math.abs(t.alturas[jj * r + ii] - h) > p * 0.9; });
      if (!empinado) t.materiales[k] = estiloBioma.senda;
    }
    t.rocaPared = t.rocaPared || 'mezcla';
    // 5. Elementos: salida, controles, plataformas, repisas, monedas, meta y un punto de vista
    const rotEn = s => { const q = en(s); return Math.round(Math.atan2(q.tx, q.tz) * 180 / Math.PI); };
    const ponerY = (el, hAbs) => { el.y = Math.max(0, hAbs - alturaEn(esc, el.x, el.z)); return el; };
    const moneda = (s, lat, hAbs) => { const q = aMundo(s, lat); return ponerY(crearElemento(esc, 'moneda', q.x, q.z), hAbs + 1.6); };
    const plataforma = (s, lat, hAbs, tam, props) => {
      const q = aMundo(s, lat);
      const pFinal = Object.assign({ ancho: tam, fondo: tam, grosor: (props && props.grosor) || 1.2, color: '#8c7a6b', borde: '#7bc96f', textura: 'piedra/t02' }, props || {});
      if (t.bioma === 'medieval' && !pFinal.fragil && !pFinal.rebote && !pFinal.volteo && !pFinal.colgante
        && (!pFinal.estilo || pFinal.estilo === 'piedra' || pFinal.estilo === 'madera')) {
        pFinal.estilo = 'muralla_adarve';
        pFinal.textura = '';
      } else if (t.bioma === 'marisma' && !pFinal.fragil && !pFinal.rebote && !pFinal.volteo && !pFinal.colgante
        && (!pFinal.estilo || pFinal.estilo === 'piedra')) {
        pFinal.estilo = 'balsa';
        pFinal.textura = '';
      }
      const grosor = pFinal.grosor;
      const el = crearElemento(esc, 'plataforma', Math.round(q.x * 10) / 10, Math.round(q.z * 10) / 10, pFinal);
      el.rotY = rotEn(s);
      return ponerY(el, hAbs - grosor); // la cara de arriba, exactamente a la altura hAbs
    };
    // en 'escalada' el trampolín apoya al ras del suelo (grosor 0.48 <= subidaPaso) para activar al pisarlo o saltar encima
    if (tramos.some(tr => tr.tipo === 'trampolines' && tr.modo === 'escalada')) {
      for (const tr of tramos) {
        if (tr.tipo === 'trampolines' && tr.modo === 'escalada') {
          tr.pl.forEach((pl, k) => { pl.grosor = 0.48; pl.y = (k === 0 ? 0 : tr.cortes[0].alto) + 0.48; });
        }
      }
    }
    const potenciador = (s, lat, hAbs, poder, duracion = 9) => {
      const q = aMundo(s, lat);
      return ponerY(crearElemento(esc, 'potenciador', q.x, q.z, { poder, duracion }), hAbs + 1.4);
    };
    const aroTiempo = (s, lat, hAbs, segundos = 5) => {
      const q = aMundo(s, lat);
      const el = ponerY(crearElemento(esc, 'aro_tiempo', q.x, q.z, { segundos, radio: 2.3 }), hAbs + 2.1);
      el.rotY = rotEn(s);
      return el;
    };
    const gemaSecreta = (s, lat, hAbs, color = '#10b981') => {
      const q = aMundo(s, lat);
      return ponerY(crearElemento(esc, 'gema_secreta', Math.round(q.x * 10) / 10, Math.round(q.z * 10) / 10, { color, tam: 1.0 }), hAbs);
    };
    const ponerTermica = (s, lat, hAbs, alto = 8.5, radio = 2.35) => {
      const q = aMundo(s, lat);
      return ponerY(crearElemento(esc, 'corriente_termica', Math.round(q.x * 10) / 10, Math.round(q.z * 10) / 10, {
        radio, alto, fuerza: 26, color: t.bioma === 'volcanico' ? '#fb923c' : '#fde68a'
      }), hAbs);
    };
    const ponerTirolina = (s0, lat0, h0, s1, lat1, h1, vel = 13.5) => {
      const q0 = aMundo(s0, lat0);
      const q1 = aMundo(s1, lat1);
      const x0 = Math.round(q0.x * 10) / 10, z0 = Math.round(q0.z * 10) / 10;
      const x1 = Math.round(q1.x * 10) / 10, z1 = Math.round(q1.z * 10) / 10;
      return ponerY(crearElemento(esc, 'tirolina', x0, z0, {
        dx: Math.round((x1 - x0) * 10) / 10,
        dy: Math.round((h1 - h0) * 10) / 10,
        dz: Math.round((z1 - z0) * 10) / 10,
        vel
      }), h0);
    };
    const ponerLlaveYCofre = (grupoId, sL, latL, hL, sC, latC, hC, monedas = 8) => {
      const ql = aMundo(sL, latL);
      const qc = aMundo(sC, latC);
      ponerY(crearElemento(esc, 'llave_cofre', Math.round(ql.x * 10) / 10, Math.round(ql.z * 10) / 10, { grupoId }), hL + 0.15);
      const cofre = ponerY(crearElemento(esc, 'cofre_tesoro', Math.round(qc.x * 10) / 10, Math.round(qc.z * 10) / 10, { grupoId, monedas }), hC);
      cofre.rotY = rotEn(sC);
      return cofre;
    };
    const ponerViento = (s, lat, hAbs, largo = 12, dirLat = 1, fuerza = 7.4) => {
      const qEje = en(s);
      const q = aMundo(s, lat);
      const el = ponerY(crearElemento(esc, 'zona_viento', Math.round(q.x * 10) / 10, Math.round(q.z * 10) / 10, {
        ancho: 11,
        largo,
        alto: 7.5,
        dirX: Math.round((-qEje.tz * dirLat) * 1000) / 1000,
        dirZ: Math.round((qEje.tx * dirLat) * 1000) / 1000,
        fuerza,
        color: t.bioma === 'desierto' ? '#fde68a' : '#bae6fd'
      }), hAbs);
      el.rotY = rotEn(s);
      return el;
    };
    const ponerCanonCoords = (x0, h0, z0, x1, h1, z1, duracion = 2.35, alturaArco = 18.0, extraProps = {}, numMonedasArco = 0) => {
      const xr0 = Math.round(x0 * 10) / 10, zr0 = Math.round(z0 * 10) / 10;
      const xr1 = Math.round(x1 * 10) / 10, zr1 = Math.round(z1 * 10) / 10;
      const dx = Math.round((xr1 - xr0) * 10) / 10;
      const dy = Math.round((h1 - h0) * 10) / 10;
      const dz = Math.round((zr1 - zr0) * 10) / 10;
      const el = ponerY(crearElemento(esc, 'canon_lanzador', xr0, zr0, Object.assign({
        dx, dy, dz, duracion, alturaArco
      }, extraProps || {})), h0);
      el.rotY = Math.round(Math.atan2(dx, dz) * 180 / Math.PI);
      for (let k = 1; k <= numMonedasArco; k++) {
        const fA = k / (numMonedasArco + 1);
        const mx = Math.round((xr0 + dx * fA) * 10) / 10;
        const mz = Math.round((zr0 + dz * fA) * 10) / 10;
        const my = h0 + 0.4 + dy * fA + Math.sin(fA * Math.PI) * alturaArco;
        ponerY(crearElemento(esc, 'moneda', mx, mz), my);
      }
      return el;
    };
    const ponerCanon = (s0, lat0, h0, s1, lat1, h1, duracion = 2.35, alturaArco = 18.0, extraProps = {}, numMonedasArco = 0) => {
      const q0 = aMundo(s0, lat0);
      const q1 = aMundo(s1, lat1);
      return ponerCanonCoords(q0.x, h0, q0.z, q1.x, h1, q1.z, duracion, alturaArco, extraProps, numMonedasArco);
    };
    const ponerIslaCanon = (tr, sigTr, finTr, plataformasArr) => {
      const sMid = tr.s1 + sigTr.largo * 0.45;
      const qMid = en(sMid);
      const limBorde = Tm / 2 - 26;
      for (const distLat of [62, 54, 48]) {
        for (const lado of [1, -1]) {
          const ix = Math.round((qMid.x - qMid.tz * lado * distLat) * 10) / 10;
          const iz = Math.round((qMid.z + qMid.tx * lado * distLat) * 10) / 10;
          if (Math.abs(ix) > limBorde || Math.abs(iz) > limBorde) continue;
          let lejosDeRuta = true;
          for (let qi = 0; qi < eje.length; qi += 3) {
            const q = eje[qi];
            if (Math.hypot(ix - q.x, iz - q.z) < 34) { lejosDeRuta = false; break; }
          }
          if (!lejosDeRuta) continue;
          const hIsla = Math.round((Math.max(tr.h1, finTr.h0, baseEn(ix, iz) + 6) + 9.5) * 10) / 10;
          const grosorIsla = 2.6;
          const elIsla = crearElemento(esc, 'plataforma', ix, iz, {
            ancho: 13.0,
            fondo: 13.0,
            grosor: grosorIsla,
            color: '#8c7a6b',
            borde: '#f59e0b',
            estilo: t.bioma === 'nevado' ? 'hielo' : 'islote',
            piedra: piedraPared(esc, ix, iz) || 'granito',
            textura: 'piedra/t02'
          });
          elIsla.rotY = rotEn(sMid);
          ponerY(elIsla, hIsla - grosorIsla);
          plataformasArr.push({
            el: elIsla, h: hIsla, tam: 13.0, ancho: 13.0, largoS: 13.0,
            s: sMid, lat: lado * distLat, ruta: 'bonus', tramo: tr
          });

          const qSalida = aMundo(tr.s1 - 2.4, lado * 3.8);
          const dirX = ix - qSalida.x, dirZ = iz - qSalida.z;
          const magIda = Math.max(1, Math.hypot(dirX, dirZ));
          const xDestIsla = ix - (dirX / magIda) * 2.6;
          const zDestIsla = iz - (dirZ / magIda) * 2.6;
          ponerCanonCoords(qSalida.x, tr.h1, qSalida.z, xDestIsla, hIsla + 0.35, zDestIsla, 2.45, 19.0, {
            esIslaSecreta: true
          }, 5);

          for (let kc = 0; kc < 6; kc++) {
            const angC = (kc / 6) * Math.PI * 2;
            ponerY(crearElemento(esc, 'moneda', Math.round((ix + Math.cos(angC) * 4.0) * 10) / 10, Math.round((iz + Math.sin(angC) * 4.0) * 10) / 10), hIsla + 1.5);
          }
          ponerY(crearElemento(esc, 'potenciador', ix, iz, {
            poder: poderesCiclo[idxPoder++ % poderesCiclo.length], duracion: 11
          }), hIsla + 1.4);
          totalPotenciadores++;

          for (const angF of [Math.PI * 0.25, -Math.PI * 0.25]) {
            const fx = Math.round((ix + Math.cos(angF) * 4.8) * 10) / 10;
            const fz = Math.round((iz + Math.sin(angF) * 4.8) * 10) / 10;
            const fEl = ponerY(crearElemento(esc, 'pieza_pueblo', fx, fz, { pieza: 'farol', escala: 1.05 }), hIsla);
            fEl.rotY = rotEn(sMid);
          }

          const qReg = aMundo(finTr.s0 + 3.0, 0);
          const rDx = qReg.x - ix, rDz = qReg.z - iz;
          const magReg = Math.max(1, Math.hypot(rDx, rDz));
          const xCanonRet = ix + (rDx / magReg) * 3.2;
          const zCanonRet = iz + (rDz / magReg) * 3.2;
          ponerCanonCoords(xCanonRet, hIsla, zCanonRet, qReg.x, finTr.h0 + 0.35, qReg.z, 2.35, 18.0, {
            esRetornoIsla: true
          }, 4);
          return true;
        }
      }
      return false;
    };
    const ponerPortalAtajo = (s0, lat0, h0, s1, lat1, h1, color = '#a855f7') => {
      const q0 = aMundo(s0, lat0);
      const q1 = aMundo(s1, lat1);
      const x0 = Math.round(q0.x * 10) / 10, z0 = Math.round(q0.z * 10) / 10;
      const x1 = Math.round(q1.x * 10) / 10, z1 = Math.round(q1.z * 10) / 10;
      const el = ponerY(crearElemento(esc, 'portal_atajo', x0, z0, {
        destX: x1,
        destY: Math.round(h1 * 100) / 100,
        destZ: z1,
        dx: Math.round((x1 - x0) * 10) / 10,
        dy: Math.round((h1 - h0) * 10) / 10,
        dz: Math.round((z1 - z0) * 10) / 10,
        color
      }), h0);
      el.rotY = rotEn(s0);
      return el;
    };
    let nControl = 0;
    let aldeaIdx = 0;
    const plataformas = [];
    const poderesCiclo = ['turbo', 'supersalto', 'iman', 'escudo'];
    let idxPoder = 0;
    let totalPotenciadores = 0;
    let totalAros = 0;
    let totalCanones = 0;
    let totalPortales = 0;
    const difNivel = opts.dificultad ?? 0.5;
    const tramosSalidaControl = [];
    for (let idxTr = 0; idxTr < tramos.length; idxTr++) {
      const tr = tramos[idxTr];
      if (tr.inicio) { const q = en(tr.s0 + 4); const el = crearElemento(esc, 'inicio', q.x, q.z); el.rotY = rotEn(tr.s0 + 4); }
      if (tr.control) {
        const sc = tr.s0 + tr.largo / 2;
        const q = en(sc);
        const el = crearElemento(esc, 'checkpoint', q.x, q.z, { orden: ++nControl, ancho: ANCHO * 2 - 2, alto: 6.2, nombre: 'Control ' + nControl });
        el.rotY = rotEn(sc);
        tramosSalidaControl.push({ s: tr.s0 + 2.5, h: tr.h0 });
      }
      if (tr.tipo === 'llano' && tr.s0 > 18 && !opts.esDesafio) {
        const sigTr = tramos[idxTr + 1];
        const finTr = tramos[idxTr + 2];
        if (sigTr && finTr && finTr.tipo === 'llano') {
          if (totalCanones < 1 && ((sigTr.tipo === 'lago_salto' && difNivel >= 0.55) || (sigTr.tipo === 'molinos' && difNivel >= 0.72) || (sigTr.tipo === 'abismo' && difNivel >= 0.45) || (sigTr.tipo === 'pasarela' && difNivel >= 0.65))) {
            if (ponerIslaCanon(tr, sigTr, finTr, plataformas)) totalCanones++;
          } else if (totalPortales < 1 && tr.s0 > 24 && (sigTr.tipo === 'bifurcacion' || sigTr.tipo === 'muro' || sigTr.tipo === 'cascada')) {
            ponerPortalAtajo(tr.s1 - 2.6, -3.1, tr.h1, finTr.s0 + 2.6, 0, finTr.h0 + 0.35, t.bioma === 'volcanico' ? '#f97316' : '#a855f7');
            totalPortales++;
          }
        }
      }
      if (tr.tipo === 'salto_canon') {
        ponerCanon(tr.s0 + 2.5, 0, tr.h0, tr.s1 - 2.3, 0, tr.h1 + 0.35, 2.35, 18.0, { enRutaPrincipal: true }, 6);
        for (const sgF of [-4.2, 4.2]) {
          const qF = aMundo(tr.s1 - 2.3, sgF);
          if (dentro(esc, qF.x, qF.z)) {
            const fEl = ponerY(crearElemento(esc, 'pieza_pueblo', Math.round(qF.x * 10) / 10, Math.round(qF.z * 10) / 10, { pieza: 'farol', escala: 1.05 }), tr.h1);
            fEl.rotY = rotEn(tr.s1 - 2.3);
          }
        }
      }
      if (tr.tipo === 'grieta') moneda(tr.s0 + tr.largo / 2, 0, tr.h0 + 1);
      if (tr.tipo === 'abismo') {
        tr.pl.forEach((pl, k) => {
          const q0 = aMundo(tr.s0 + pl.s, pl.lat);
          const estiloAb = t.bioma === 'nevado' ? 'hielo' : 'islote';
          const esVolteoAb = difNivel >= 0.65 && k === 1 && pl.ruta !== 'bonus' && tr.pl.length >= 4;
          const volteoAb = esVolteoAb ? { periodo: 5.4, duracionVuelta: 1.0, fase: k * 0.6 } : undefined;
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            estilo: estiloAb, piedra: piedraPared(esc, q0.x, q0.z) || 'granito', textura: '', grosor: 1.2, volteo: volteoAb
          });
          plataformas.push({ el, h: tr.h0 + pl.y, tam: pl.tam, ancho: pl.tam, largoS: pl.tam, s: tr.s0 + pl.s, lat: pl.lat, ruta: pl.ruta, volteo: volteoAb, tramo: tr });
          if (pl.ruta === 'bonus') {
            potenciador(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y + 0.1, poderesCiclo[idxPoder++ % poderesCiclo.length], 10);
            totalPotenciadores++;
            moneda(tr.s0 + pl.s, pl.lat - Math.sign(pl.lat || 1) * 0.9, tr.h0 + pl.y + 0.2);
          } else if (k % 2 === 1) {
            moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y);
          }
        });
      }
      if (tr.tipo === 'tobogan') {
        const elPad = plataforma(tr.s0 + 2.2, 0, tr.h0 + 0.16, 4.2, {
          ancho: 4.4, fondo: 3.4, grosor: 0.2, estilo: 'turbo_suelo', textura: ''
        });
        plataformas.push({ el: elPad, h: tr.h0 + 0.16, tam: 4.2, ancho: 4.4, largoS: 3.4, s: tr.s0 + 2.2, lat: 0, tramo: tr });
        const patM = tr.patronMonedas || 0;
        for (let k = 1; k <= 6; k++) {
          const f = k / 7;
          const u = f * tr.largo;
          const latM = patM === 1
            ? (k % 2 ? 2.1 : -2.1)
            : (patM === 2 ? lerp(-2.2, 2.2, (k - 1) / 5) : Math.sin(k * 1.15) * 1.9);
          const hM = tr.h0 - tr.baja * suave(u / tr.largo);
          moneda(tr.s0 + u, latM, hM);
        }
        const hMit = tr.h0 - tr.baja * suave(0.42);
        potenciador(tr.s0 + tr.largo * 0.42, 0, hMit, idxPoder++ % 2 === 0 ? 'turbo' : 'iman', 9);
        totalPotenciadores++;
        const hAro = tr.h0 - tr.baja * suave(0.74);
        aroTiempo(tr.s0 + tr.largo * 0.74, 0, hAro, 5);
        totalAros++;
      }
      if (tr.tipo === 'tobogan_agua') {
        const elPad = plataforma(tr.s0 + 1.8, 0, tr.h0 + 0.16, 4.4, {
          ancho: 4.8, fondo: 3.4, grosor: 0.2, estilo: 'turbo_suelo', textura: ''
        });
        plataformas.push({ el: elPad, h: tr.h0 + 0.16, tam: 4.4, ancho: 4.8, largoS: 3.4, s: tr.s0 + 1.8, lat: 0, tramo: tr });

        const qIni = en(tr.s0);
        const ptsCanal = [];
        const r2v = v => Math.round(v * 100) / 100;
        for (let k = 0; k <= 16; k++) {
          const uC = (k / 16) * (tr.uRampa + 0.3);
          const qc = en(tr.s0 + uC);
          const yc = tr.h0 - tr.baja * suave(clamp(uC / tr.uRampa, 0, 1));
          ptsCanal.push([
            r2v(qc.x - qIni.x),
            r2v(yc - tr.h0 + 0.08),
            r2v(qc.z - qIni.z),
            Math.round(qc.tx * 1000) / 1000,
            Math.round(qc.tz * 1000) / 1000
          ]);
        }
        ponerY(crearElemento(esc, 'canal_tobogan_agua', Math.round(qIni.x * 10) / 10, Math.round(qIni.z * 10) / 10, {
          puntos: ptsCanal,
          ancho: 7.4,
          esLava: t.bioma === 'volcanico'
        }), tr.h0);

        // Lago al pie del tobogán de agua con trampolín de lanzamiento y balsas hasta la orilla
        const sIniAgua = tr.s0 + tr.uRampa + 1.0;
        const sFinAgua = tr.s1 - 2.2;
        const largoAgua = Math.max(8, sFinAgua - sIniAgua);
        const smAgua = sIniAgua + largoAgua * 0.5;
        const qAgua = en(smAgua);
        const nivelAgua = tr.h1 - 0.85;
        const ag = crearElemento(esc, 'agua', Math.round(qAgua.x * 10) / 10, Math.round(qAgua.z * 10) / 10, {
          ancho: 38,
          largo: Math.round(largoAgua * 10) / 10,
          color: t.bioma === 'volcanico' ? '#e85a1c' : '#1b7f9e',
          corriente: 0.72,
          nombre: t.bioma === 'volcanico' ? 'Lago de magma' : 'Lago del tobogán'
        });
        ag.rotY = rotEn(smAgua);
        ag.y = nivelAgua - alturaEn(esc, ag.x, ag.z);
        tr.nivelAgua = nivelAgua;

        tr.pl.forEach((pl) => {
          const estP = (!pl.rebote && t.bioma === 'nevado') ? 'hielo' : (pl.estilo || 'balsa');
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            ancho: pl.ancho || pl.tam,
            fondo: pl.largoS || pl.tam,
            estilo: estP,
            rebote: pl.rebote || 0,
            grosor: pl.grosor || 0.58,
            textura: ''
          });
          plataformas.push({
            el,
            h: tr.h0 + pl.y,
            tam: pl.tam,
            ancho: pl.ancho || pl.tam,
            largoS: pl.largoS || pl.tam,
            s: tr.s0 + pl.s,
            lat: pl.lat,
            rebote: pl.rebote || 0,
            tramo: tr
          });
        });

        for (const [kM, fS] of [0.25, 0.5, 0.75].entries()) {
          const uM = fS * (tr.uRampa - 3);
          const hM = tr.h0 - tr.baja * suave(uM / tr.uRampa);
          moneda(tr.s0 + uM, kM === 1 ? 1.5 : -1.5, hM + 0.1);
        }
        // Arco parabólico de monedas y gema secreta sobre el gran salto acuático
        moneda(tr.s0 + tr.uRampa + 2.4, 0, tr.h1 + 2.4);
        moneda(tr.s0 + tr.uRampa + 8.0, 0, tr.h1 + 2.5);
        gemaSecreta(tr.s0 + tr.uRampa + 5.2, 0, tr.h1 + 4.1);
        moneda(tr.s0 + tr.uRampa + 17.6, 0, tr.h1 + 0.4);
        aroTiempo(tr.s0 + tr.uRampa + 13.5, 0, tr.h1 + 1.1, 5);
        totalAros++;
      }
      if (tr.tipo === 'aldea') {
        aldeaIdx++;
        const idAldea = aldeaIdx;
        const modoA = tr.modoAldea || 'canal';
        const ladoA = tr.ladoAldea || 1;
        const offPuesto = tr.offsetPuesto || 0;
        const listaArbAldea = estiloBioma.especies.filter(e => e !== 'mixto');
        const modelosAndaluz = ['casa_andaluza_5v', 'casa_rustica', 'casa_dos_plantas', 'casa_andaluza_5v_b'];
        const varsMadera = ['taller', 'cabana', 'piedra'];

        const ponerExacto = (el, hBaseAbs) => { el.y = hBaseAbs - alturaEn(esc, el.x, el.z); return el; };
        const cotaPlazaEn = (uLocal) => {
          if (modoA === 'canal') return uLocal > 38.5 ? tr.h1 : tr.h0;
          if (modoA === 'alcazaba') return uLocal < 20.8 ? tr.h0 : (uLocal < 41.8 ? tr.h0 + 2.2 : tr.h1);
          return tr.h0;
        };
        const platUrbana = (uLocal, latP, hTopAbs, anchoP, fondoP, grosorP, propsExtra, rutaTag) => {
          const sAbs = tr.s0 + uLocal;
          const q = aMundo(sAbs, latP);
          const el = ponerExacto(crearElemento(esc, 'plataforma', Math.round(q.x * 10) / 10, Math.round(q.z * 10) / 10,
            Object.assign({ ancho: anchoP, fondo: fondoP, grosor: grosorP, color: '#8c7a6b', borde: '#7bc96f', textura: '' }, propsExtra || {})),
            hTopAbs - grosorP);
          el.rotY = rotEn(sAbs);
          const reg = {
            el, h: hTopAbs, tam: anchoP, ancho: anchoP, largoS: fondoP,
            s: sAbs, lat: latP, rebote: (propsExtra && propsExtra.rebote) || (propsExtra && propsExtra.estilo === 'toldo_rebote' ? 15.2 : 0),
            movil: (propsExtra && propsExtra.movil) || undefined, ruta: rutaTag || 'principal', tramo: tr
          };
          plataformas.push(reg);
          return reg;
        };
        const ponerPieza = (pieza, uLocal, latP, hBaseAbs, rotExtra = 0, escala = 1, alinearRuta = false) => {
          const sAbs = tr.s0 + uLocal;
          const qp = aMundo(sAbs, latP);
          const el = ponerExacto(crearElemento(esc, 'pieza_pueblo', Math.round(qp.x * 10) / 10, Math.round(qp.z * 10) / 10,
            { pieza, escala, alinearRuta }), hBaseAbs - 0.04);
          el.rotY = rotEn(sAbs) + rotExtra;
          return el;
        };
        const crearPropsCasa = (idxVar, esRuina = false, azarRef = rng) => {
          if (t.bioma === 'templado' || t.bioma === 'desierto') {
            const mod = modelosAndaluz[(idxVar + offPuesto) % modelosAndaluz.length];
            return {
              modoCasa: t.bioma === 'desierto' ? 'glb_desierto' : 'glb',
              modeloGlb: mod,
              ancho: 7.4,
              fondo: 6.4,
              alto: mod === 'casa_dos_plantas' ? 6.2 : 4.5,
              escalaCasa: mod === 'casa_dos_plantas' ? 0.70 : 0.90,
              semilla: azarRef.int(1, 9999)
            };
          }
          if (t.bioma === 'otono') {
            return (idxVar + offPuesto) % 2 === 0
              ? { modoCasa: 'glb', modeloGlb: 'casa_entramado', ancho: 7.2, fondo: 6.4, alto: 6.5, escalaCasa: 0.92, semilla: azarRef.int(1, 9999) }
              : { modoCasa: 'madera', variante: varsMadera[idxVar % varsMadera.length], ancho: 7.2, fondo: 5.8, alto: 4.7, escalaCasa: 1, semilla: azarRef.int(1, 9999) };
          }
          if (t.bioma === 'nevado') {
            return (idxVar + offPuesto) % 2 === 0
              ? { modoCasa: 'glb', modeloGlb: 'cabana', ancho: 7.6, fondo: 6.6, alto: 5.1, escalaCasa: 0.90, semilla: azarRef.int(1, 9999) }
              : { modoCasa: 'madera_nieve', variante: idxVar % 2 ? 'piedra' : 'cabana', ancho: 7.2, fondo: 5.8, alto: 4.7, escalaCasa: 1, semilla: azarRef.int(1, 9999) };
          }
          return {
            modoCasa: 'madera_oscura',
            variante: esRuina ? 'ruina_muros' : (idxVar % 2 ? 'piedra' : 'taller'),
            ancho: 7.2,
            fondo: 5.8,
            alto: esRuina ? 2.6 : 4.7,
            escalaCasa: 1,
            semilla: azarRef.int(1, 9999)
          };
        };

        // 1. Puertas amuralladas de entrada y salida + guirnaldas festivas entre fachadas
        for (const [uG, hG] of [[3.2, tr.h0], [tr.largo - 3.2, tr.h1]]) {
          const qG = en(tr.s0 + uG);
          const pG = ponerExacto(crearElemento(esc, 'puerta_ciudad', Math.round(qG.x * 10) / 10, Math.round(qG.z * 10) / 10,
            { vano: 13.8, alto: 5.6 }), hG - 0.05);
          pG.rotY = rotEn(tr.s0 + uG);
        }
        for (const uGuir of [12.5, tr.largo - 13.5]) {
          const qB = en(tr.s0 + uGuir);
          const elB = ponerExacto(crearElemento(esc, 'guirnalda_calle', Math.round(qB.x * 10) / 10, Math.round(qB.z * 10) / 10,
            { ancho: 17.5, alto: 5.5 }), cotaPlazaEn(uGuir));
          elB.rotY = rotEn(tr.s0 + uGuir);
        }

        // 2. Tejido urbano en dos anillos: calle principal (|lat|=11.4) + barrio exterior con muros de patio (|lat|=19.2)
        const uCasasCalle = modoA === 'alcazaba' ? [12.0, 31.2, 51.5] : [13.0, 31.0, 49.0];
        uCasasCalle.forEach((uC, k) => {
          for (const sg of [-1, 1]) {
            // En 'canal' y 'muralla_tejados', k===1 cae sobre el canal/foso: colocar las casas sobre los malecones altos exteriores
            const enCanalMedio = (modoA === 'canal' || modoA === 'muralla_tejados') && k === 1;
            const latC = sg * (enCanalMedio ? 19.6 : 11.4);
            const hC = enCanalMedio ? (tr.h0 + 4.8) : cotaPlazaEn(uC);
            const qc = aMundo(tr.s0 + uC, latC);
            const cas = ponerExacto(crearElemento(esc, 'casita', Math.round(qc.x * 10) / 10, Math.round(qc.z * 10) / 10,
              crearPropsCasa(k * 2 + (sg > 0 ? 1 : 0))), hC - 0.06);
            cas.rotY = rotEn(tr.s0 + uC) + (sg > 0 ? 90 : -90);
          }
        });
        const rngUrb = crearAzar((((opts.semilla || 1) * 1597334677) + idAldea * 381201) >>> 0);
        for (const [iB, uB] of [[0, 18.0], [1, 44.5]]) {
          for (const sg of [-1, 1]) {
            const latB = sg * 19.2;
            const hB = cotaPlazaEn(uB) + 0.85;
            const qb = aMundo(tr.s0 + uB, latB);
            if (!dentro(esc, qb.x, qb.z)) continue;
            const propsExt = crearPropsCasa(6 + iB * 2 + (sg > 0 ? 1 : 0), iB === 1 && sg === ladoA && t.bioma === 'volcanico', rngUrb);
            const casB = ponerExacto(crearElemento(esc, 'casita', Math.round(qb.x * 10) / 10, Math.round(qb.z * 10) / 10, propsExt), hB - 0.06);
            casB.rotY = rotEn(tr.s0 + uB) + (sg > 0 ? 95 : -95);
            ponerPieza('muro_patio', uB, sg * 15.0, cotaPlazaEn(uB), 0, 1.0, true);
          }
        }

        if (listaArbAldea.length) {
          for (const [idxA, [uA, latA]] of [[10.0, 8.2 * ladoA], [53.0, -8.2 * ladoA], [46.0, 15.6 * ladoA]].entries()) {
            const qa = aMundo(tr.s0 + uA, latA);
            if (!dentro(esc, qa.x, qa.z)) continue;
            const arb = crearElemento(esc, 'arbol', Math.round(qa.x * 10) / 10, Math.round(qa.z * 10) / 10, {
              especie: (idxA < 2 ? rng : rngUrb).pick(listaArbAldea), alto: 9.2
            });
            ponerExacto(arb, cotaPlazaEn(uA) - 0.12);
          }
        }

        // 3. Dos puestos de mercado, fuente de plaza y mobiliario urbano
        const puestos = ['puesto_frutas', 'puesto_libros', 'puesto_armas', 'puesto_pescado'];
        const ponerPuesto = (uM, latM, idxM) => {
          const qpM = aMundo(tr.s0 + uM, latM);
          const elP = ponerExacto(crearElemento(esc, 'puesto_mercado', Math.round(qpM.x * 10) / 10, Math.round(qpM.z * 10) / 10, {
            puesto: puestos[(idAldea + offPuesto + idxM) % puestos.length], escala: 1.0
          }), cotaPlazaEn(uM) - 0.04);
          elP.rotY = rotEn(tr.s0 + uM) + (latM > 0 ? 90 : -90);
        };
        ponerPuesto(11.2, -6.2 * ladoA, 0);
        ponerPuesto(modoA === 'alcazaba' ? 28.5 : 46.5, 6.2 * ladoA, 1);

        const uFuente = modoA === 'alcazaba' ? 50.5 : 47.5;
        ponerPieza('fuente', uFuente, -4.4 * ladoA, cotaPlazaEn(uFuente), 0, 1.0);
        ponerPieza('farol', 6.8, 6.4, tr.h0, 90, 1.0);
        ponerPieza('farol', 6.8, -6.4, tr.h0, -90, 1.0);
        ponerPieza('farol', tr.largo - 7.0, 6.4, tr.h1, 90, 1.0);
        ponerPieza('farol', tr.largo - 7.0, -6.4, tr.h1, -90, 1.0);
        ponerPieza('banco', 14.8, 6.4 * ladoA, tr.h0, ladoA > 0 ? 90 : -90, 1.0);
        ponerPieza('banco', tr.largo - 11.5, -6.2 * ladoA, tr.h1, ladoA > 0 ? -90 : 90, 1.0);
        ponerPieza('jardinera', 9.2, 6.2 * ladoA, tr.h0, 0, 1.0);
        ponerPieza('jardinera_arbol', tr.largo - 9.5, 6.0 * ladoA, tr.h1, 0, 0.95);
        ponerPieza('barril', 14.5, -6.6 * ladoA, tr.h0, 22, 1.0);

        const estrella = (uE, latE, hBaseStar, orden) => {
          const qe = aMundo(tr.s0 + uE, latE);
          return ponerExacto(crearElemento(esc, 'estrella_aldea', qe.x, qe.z, { aldeaId: idAldea, orden }), hBaseStar);
        };

        // 4. Torre del Campanario en la plaza final (transitable en su terraza superior + balcón intermedio desde la plaza)
        const uTorre = modoA === 'alcazaba' ? 51.0 : 48.2;
        const latTorre = 5.8 * ladoA;
        const hBaseTorre = cotaPlazaEn(uTorre);
        const altoTorre = modoA === 'alcazaba' ? 4.6 : 5.0;
        const qTorre = aMundo(tr.s0 + uTorre, latTorre);
        const elTorre = ponerExacto(crearElemento(esc, 'torre_campanario', Math.round(qTorre.x * 10) / 10, Math.round(qTorre.z * 10) / 10,
          { ancho: 3.8, alto: altoTorre }), hBaseTorre - 0.05);
        elTorre.rotY = rotEn(tr.s0 + uTorre);
        // Balcón lateral con toldo bajo el campanario para poder subir también desde la propia plaza final
        platUrbana(uTorre - 4.4, 3.6 * ladoA, hBaseTorre + 0.78, 3.0, 3.0, 0.78, { estilo: 'toldo_rebote', rebote: 15.0 }, 'bonus');
        platUrbana(uTorre - 1.2, 3.2 * ladoA, hBaseTorre + 2.75, 3.2, 3.4, 0.55, { estilo: 'balcon' }, 'bonus');

        tr.rutaPrincipal = [];

        // 5. Mecánica urbana específica del pueblo (ruta principal integrada + circuito alto de azoteas y 3 estrellas)
        if (modoA === 'canal') {
          const uCanal = 30.5, qCan = en(tr.s0 + uCanal);
          const nivelAgua = tr.h0 - 0.85;
          const ag = crearElemento(esc, 'agua', Math.round(qCan.x * 10) / 10, Math.round(qCan.z * 10) / 10, {
            ancho: 32, largo: 16.4,
            color: t.bioma === 'volcanico' ? '#e85a1c' : '#25708b',
            corriente: 0.45, nombre: t.bioma === 'volcanico' ? 'Canal de magma' : 'Canal de la villa'
          });
          ag.rotY = rotEn(tr.s0 + uCanal);
          ag.y = nivelAgua - alturaEn(esc, ag.x, ag.z);
          tr.nivelAgua = nivelAgua;

          // Ruta principal por malecones, arcos de puente urbano y gabarra móvil en el canal
          const m1 = platUrbana(21.8, 0, tr.h0 + 0.14, 5.6, 2.8, 1.1, { estilo: 'azotea' }, 'principal');
          const p1 = platUrbana(26.2, -1.0 * ladoA, tr.h0 + 0.85, 3.8, 4.2, 0.42, { estilo: 'puente_urbano' }, 'principal');
          const gb = platUrbana(30.8, 0, tr.h0 + 0.65, 3.8, 3.8, 0.55, {
            estilo: 'balsa', movil: { ejeLocal: 'x', amp: 1.35, vel: 1.12, fase: 0.5 }
          }, 'principal');
          const p2 = platUrbana(35.4, 1.0 * ladoA, tr.h0 + 1.35, 3.8, 4.2, 0.42, { estilo: 'puente_urbano' }, 'principal');
          const m2 = platUrbana(39.6, 0, tr.h1 + 0.12, 5.6, 2.8, 1.1, { estilo: 'azotea' }, 'principal');
          tr.rutaPrincipal.push(m1, p1, gb, p2, m2);
          moneda(tr.s0 + 26.2, -1.0 * ladoA, tr.h0 + 0.95);
          moneda(tr.s0 + 30.8, 0, tr.h0 + 0.85);
          moneda(tr.s0 + 35.4, 1.0 * ladoA, tr.h0 + 1.45);

          // Circuito alto por toldos de mercado -> balcón -> azotea -> pasarela aérea sobre el canal -> campanario
          platUrbana(11.8, -4.4 * ladoA, tr.h0 + 0.82, 3.2, 3.2, 0.82, { estilo: 'toldo_rebote', rebote: 15.2 }, 'bonus');
          platUrbana(16.8, -5.8 * ladoA, tr.h0 + 2.85, 3.8, 4.2, 0.55, { estilo: 'balcon' }, 'bonus');
          platUrbana(22.2, -5.8 * ladoA, tr.h0 + 4.25, 4.2, 4.6, 4.25, { estilo: 'azotea' }, 'bonus');
          platUrbana(30.5, -0.6 * ladoA, tr.h0 + 4.65, 3.4, 8.6, 0.5, { estilo: 'pasarela_tejado' }, 'bonus');
          platUrbana(39.2, 4.8 * ladoA, tr.h0 + 5.15, 4.2, 4.6, 3.6, { estilo: 'azotea' }, 'bonus');

          estrella(16.8, -5.8 * ladoA, tr.h0 + 3.25, 1);
          estrella(30.5, -0.6 * ladoA, tr.h0 + 5.05, 2);
          estrella(uTorre, latTorre, hBaseTorre + altoTorre + 0.45, 3);
          aroTiempo(tr.s0 + 43.5, 0, tr.h1, 5);
          totalAros++;
        } else if (modoA === 'alcazaba') {
          // Muretes de contención decorativos en los saltos de terraza + escalinatas de piedra y toldos de bazar
          for (const sgM of [-1, 1]) {
            ponerPieza('muro_patio', 20.8, sgM * 9.8, tr.h0 + 0.2, 0, 1.0);
            ponerPieza('muro_patio', 41.8, sgM * 9.8, tr.h0 + 2.4, 0, 1.0);
          }
          const e1a = platUrbana(18.0, -2.8 * ladoA, tr.h0 + 1.15, 4.0, 3.4, 1.15, { estilo: 'azotea' }, 'principal');
          const e1b = platUrbana(21.8, -2.8 * ladoA, tr.h0 + 2.28, 4.2, 3.6, 2.28, { estilo: 'azotea' }, 'principal');
          const e2a = platUrbana(39.0, 2.8 * ladoA, tr.h0 + 3.35, 4.0, 3.4, 1.15, { estilo: 'azotea' }, 'principal');
          const e2b = platUrbana(42.8, 2.8 * ladoA, tr.h1 + 0.08, 4.2, 3.6, 2.28, { estilo: 'azotea' }, 'principal');
          tr.rutaPrincipal.push(e1a, e1b, e2a, e2b);

          // Aspa de molino urbano en el patio central (Terraza 2), esquivable por el lateral o saltable
          const sAspa = tr.s0 + 30.8, qAspa = en(sAspa);
          const obAldea = ponerExacto(crearElemento(esc, 'obstaculo', Math.round(qAspa.x * 10) / 10, Math.round(qAspa.z * 10) / 10, {
            subtipo: 'barra', radio: 3.3, vel: 1.42 * ladoA, fase: 0.4, alto: 0.72
          }), tr.h0 + 2.2);
          obAldea.rotY = rotEn(sAspa);
          tr.obstaculos = [{ id: obAldea.id, s: sAspa, radio: 3.3, vel: 1.42 * ladoA, fase: 0.4, alto: 0.72 }];
          moneda(tr.s0 + 18.0, -2.8 * ladoA, tr.h0 + 1.25);
          moneda(tr.s0 + 30.8, -4.1 * ladoA, tr.h0 + 2.3);
          moneda(tr.s0 + 39.0, 2.8 * ladoA, tr.h0 + 3.45);

          // Circuito de azoteas escalonadas desde el bazar hasta el campanario alto
          platUrbana(14.5, 4.4 * ladoA, tr.h0 + 0.82, 3.2, 3.2, 0.82, { estilo: 'toldo_rebote', rebote: 15.4 }, 'bonus');
          platUrbana(21.2, 5.8 * ladoA, tr.h0 + 4.15, 4.2, 4.4, 4.2, { estilo: 'azotea' }, 'bonus');
          platUrbana(30.8, 1.2 * ladoA, tr.h0 + 5.25, 3.4, 7.6, 0.5, { estilo: 'pasarela_tejado' }, 'bonus');
          platUrbana(40.5, 5.4 * ladoA, tr.h0 + 6.35, 4.2, 4.4, 4.15, { estilo: 'azotea' }, 'bonus');

          estrella(21.2, 5.4 * ladoA, tr.h0 + 4.55, 1);
          estrella(30.8, 1.2 * ladoA, tr.h0 + 5.65, 2);
          estrella(uTorre, latTorre, hBaseTorre + altoTorre + 0.45, 3);
          aroTiempo(tr.s0 + 47.0, -1.5 * ladoA, tr.h1, 5);
          totalAros++;
        } else {
          // 'muralla_tejados': foso central con agua/lava que obliga a cruzar por los balcones y pasarelas aéreas de las casas
          const uFoso = 31.0, qFoso = en(tr.s0 + uFoso);
          const nivelAgua = tr.h0 - 0.85;
          const ag = crearElemento(esc, 'agua', Math.round(qFoso.x * 10) / 10, Math.round(qFoso.z * 10) / 10, {
            ancho: 32, largo: 13.4,
            color: t.bioma === 'volcanico' ? '#e85a1c' : '#266d86',
            corriente: 0.3, nombre: t.bioma === 'volcanico' ? 'Foso de magma' : 'Foso de la villa'
          });
          ag.rotY = rotEn(tr.s0 + uFoso);
          ag.y = nivelAgua - alturaEn(esc, ag.x, ag.z);
          tr.nivelAgua = nivelAgua;

          // Ruta principal por porche escalonado -> balcón de fachada -> puente aéreo sobre el foso -> balcón de bajada
          platUrbana(23.8, 0, tr.h0 + 0.14, 10.5, 2.2, 1.1, { estilo: 'azotea' }, 'bonus');
          platUrbana(38.2, 0, tr.h0 + 0.14, 10.5, 2.2, 1.1, { estilo: 'azotea' }, 'bonus');
          const b0 = platUrbana(19.2, -3.4 * ladoA, tr.h0 + 1.35, 4.0, 3.6, 1.35, { estilo: 'azotea' }, 'principal');
          const b1 = platUrbana(23.8, -3.6 * ladoA, tr.h0 + 2.75, 4.0, 4.0, 0.55, { estilo: 'balcon' }, 'principal');
          const pt = platUrbana(31.0, -3.2 * ladoA, tr.h0 + 2.95, 3.8, 8.0, 0.5, { estilo: 'pasarela_tejado' }, 'principal');
          const b2 = platUrbana(38.2, -2.6 * ladoA, tr.h0 + 1.65, 4.0, 4.0, 0.55, { estilo: 'balcon' }, 'principal');
          tr.rutaPrincipal.push(b0, b1, pt, b2);
          moneda(tr.s0 + 23.8, -3.6 * ladoA, tr.h0 + 2.85);
          moneda(tr.s0 + 31.0, -3.2 * ladoA, tr.h0 + 3.05);
          moneda(tr.s0 + 38.2, -2.6 * ladoA, tr.h0 + 1.75);

          // Circuito alto opuesto por toldo elástico -> azotea alta -> pasarela de tejados -> campanario
          platUrbana(15.2, 4.6 * ladoA, tr.h0 + 0.82, 3.2, 3.2, 0.82, { estilo: 'toldo_rebote', rebote: 15.4 }, 'bonus');
          platUrbana(21.8, 5.4 * ladoA, tr.h0 + 4.25, 4.2, 4.4, 4.25, { estilo: 'azotea' }, 'bonus');
          platUrbana(31.0, 4.8 * ladoA, tr.h0 + 4.65, 3.4, 8.4, 0.5, { estilo: 'pasarela_tejado' }, 'bonus');
          platUrbana(40.2, 5.4 * ladoA, tr.h0 + 4.85, 4.2, 4.4, 4.85, { estilo: 'azotea' }, 'bonus');

          estrella(21.8, 5.4 * ladoA, tr.h0 + 4.65, 1);
          estrella(31.0, 4.8 * ladoA, tr.h0 + 5.05, 2);
          estrella(uTorre, latTorre, hBaseTorre + altoTorre + 0.45, 3);
          aroTiempo(tr.s0 + 44.5, 0, tr.h0, 5);
          totalAros++;
        }

        // Recompensa en lo alto de la Torre del Campanario + tirolina de descenso, llave y cofre en plaza
        moneda(tr.s0 + uTorre - 1.1, latTorre, hBaseTorre + altoTorre + 0.1);
        moneda(tr.s0 + uTorre + 1.1, latTorre, hBaseTorre + altoTorre + 0.1);
        potenciador(tr.s0 + uTorre, latTorre - 1.1 * ladoA, hBaseTorre + altoTorre + 0.1, poderesCiclo[idxPoder++ % poderesCiclo.length], 10);
        gemaSecreta(tr.s0 + uTorre, latTorre + 1.1 * ladoA, hBaseTorre + altoTorre + 0.25);
        platUrbana(uTorre + 2.8, latTorre, hBaseTorre + altoTorre, 2.2, 2.4, 0.45, { estilo: 'balcon' }, 'bonus');
        ponerTirolina(tr.s0 + uTorre + 2.8, latTorre, hBaseTorre + altoTorre + 0.05, tr.s1 + 2.0, 0, tr.h1 + 0.3, 14.0);
        ponerLlaveYCofre(`aldea_${idAldea}`, tr.s0 + 13.0, -4.0 * ladoA, tr.h0, tr.s0 + uFuente, -2.2 * ladoA, cotaPlazaEn(uFuente), 8);
        if (t.bioma === 'desierto' || t.bioma === 'volcanico') {
          ponerTermica(tr.s0 + 10.2, 3.8 * ladoA, tr.h0, 8.8, 2.35);
        }
        totalPotenciadores++;
      }
      if (tr.tipo === 'lago_salto') {
        // Embarcaderos de entrada y salida flanqueados por farol y barril
        for (const [sM, hM] of [[tr.s0 + 1.4, tr.h0], [tr.s1 - 1.4, tr.h1]]) {
          const muelle = plataforma(sM, 0, hM + 0.08, 4.8, { estilo: 'madera', ancho: 4.8, fondo: 2.8, grosor: 0.22, textura: '' });
          plataformas.push({ el: muelle, h: hM + 0.08, tam: 4.8, ancho: 4.8, largoS: 2.8, s: sM, lat: 0, tramo: tr });
          const qF = aMundo(sM, 3.2);
          const fEl = ponerY(crearElemento(esc, 'pieza_pueblo', Math.round(qF.x * 10) / 10, Math.round(qF.z * 10) / 10, { pieza: 'farol', escala: 1 }), hM - 0.02);
          fEl.rotY = rotEn(sM) + 90;
          const qB = aMundo(sM, -3.1);
          ponerY(crearElemento(esc, 'pieza_pueblo', Math.round(qB.x * 10) / 10, Math.round(qB.z * 10) / 10, { pieza: 'barril', escala: 1 }), hM - 0.02);
        }
        const sm = tr.s0 + tr.largo / 2, q = en(sm);
        const nivelAgua = tr.h0 - 0.85;
        const ag = crearElemento(esc, 'agua', Math.round(q.x * 10) / 10, Math.round(q.z * 10) / 10, {
          ancho: 42, largo: Math.round((tr.largo - 2.4) * 10) / 10,
          color: t.bioma === 'volcanico' ? '#e85a1c' : '#26738e',
          corriente: 0.25, nombre: t.bioma === 'volcanico' ? 'Lago de lava' : 'Lago del salto'
        });
        ag.rotY = rotEn(sm);
        ag.y = nivelAgua - alturaEn(esc, ag.x, ag.z);
        tr.nivelAgua = nivelAgua;

        tr.pl.forEach((pl, k) => {
          const estLago = (!pl.rebote && t.bioma === 'nevado') ? 'hielo' : (pl.estilo || 'balsa');
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            estilo: estLago,
            rebote: pl.rebote || 0,
            movil: pl.movil || undefined,
            grosor: pl.grosor || 0.55,
            textura: ''
          });
          plataformas.push({
            el, h: tr.h0 + pl.y, tam: pl.tam, ancho: pl.tam, largoS: pl.tam,
            s: tr.s0 + pl.s, lat: pl.lat, rebote: pl.rebote || 0, movil: pl.movil || undefined, tramo: tr
          });
          moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y + (pl.rebote ? 2.4 : 0.1));
        });
        const listaArbLago = estiloBioma.especies.filter(e => e !== 'mixto');
        if (listaArbLago.length) {
          for (const [sOrilla, latOrilla] of [[tr.s0 + tr.largo * 0.35, -19.5], [tr.s0 + tr.largo * 0.65, 19.5]]) {
            const qo = aMundo(sOrilla, latOrilla);
            if (dentro(esc, qo.x, qo.z)) {
              const arb = crearElemento(esc, 'arbol', Math.round(qo.x * 10) / 10, Math.round(qo.z * 10) / 10, {
                especie: rng.pick(listaArbLago), alto: 10
              });
              arb.y = -0.15;
            }
          }
        }
        aroTiempo(sm, 0, tr.h0 + 1.5, 5);
        totalAros++;
      }
      if (tr.tipo === 'molinos') {
        const nM = tr.n || 3;
        tr.obstaculos = [];
        if (tr.conTurbo) {
          const padM = plataforma(tr.s0 + 2.2, 0, tr.h0 + 0.16, 4.0, {
            ancho: 4.2, fondo: 3.2, grosor: 0.2, estilo: 'turbo_suelo', textura: ''
          });
          plataformas.push({ el: padM, h: tr.h0 + 0.16, tam: 4.0, ancho: 4.2, largoS: 3.2, s: tr.s0 + 2.2, lat: 0, tramo: tr });
        }
        const sIniM = tr.conTurbo ? tr.s0 + 5 : tr.s0;
        const lUtilM = tr.largo - (tr.conTurbo ? 5 : 0);
        for (let k = 0; k < nM; k++) {
          const so = sIniM + ((k + 1) * lUtilM) / (nM + 1);
          const qo = en(so);
          const vel = (k % 2 ? -1 : 1) * rng.range(1.45, 1.82);
          const fase = k * 1.15;
          const ob = ponerY(crearElemento(esc, 'obstaculo', Math.round(qo.x * 10) / 10, Math.round(qo.z * 10) / 10, {
            subtipo: 'barra', radio: 4.1, vel, fase, alto: 0.72
          }), tr.h0);
          ob.rotY = rotEn(so);
          tr.obstaculos.push({ id: ob.id, s: so, radio: 4.1, vel, fase, alto: 0.72 });
          if (k + 1 < nM) moneda(so + lUtilM / (2 * (nM + 1)), k % 2 ? -2.2 : 2.2, tr.h0);
        }
        potenciador(tr.s0 + tr.largo * 0.5, 3.6, tr.h0, idxPoder++ % 2 === 0 ? 'escudo' : 'supersalto', 10);
        totalPotenciadores++;
      }
      if (tr.tipo === 'pasarela') {
        const esColgante = difNivel >= 0.48 && (t.bioma === 'templado' || t.bioma === 'otono' || t.bioma === 'nevado');
        const estPas = esColgante ? 'puente_colgante' : (t.bioma === 'nevado' ? 'hielo' : 'madera');
        tr.pl.forEach((pl, k) => {
          const colg = esColgante ? { eje: 'x', maxAng: 0.14 } : undefined;
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.ancho, {
            ancho: pl.ancho, fondo: pl.largoS, grosor: pl.grosor || 0.7, estilo: estPas, colgante: colg, textura: ''
          });
          plataformas.push({ el, h: tr.h0 + pl.y, tam: pl.ancho, ancho: pl.ancho, largoS: pl.largoS, s: tr.s0 + pl.s, lat: pl.lat, colgante: colg, tramo: tr });
          if (k % 2 === 0) moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y + 0.2);
        });
        if ((t.bioma === 'nevado' || t.bioma === 'desierto') && difNivel >= 0.70 && tr.largo >= 18) {
          ponerViento(tr.s0 + tr.largo * 0.5, 0, tr.h0 + 0.4, Math.min(13, tr.largo * 0.55), idxTr % 2 ? 1 : -1, t.bioma === 'nevado' ? 7.4 : 6.6);
        }
      }
      if (tr.tipo === 'trampolines') {
        tr.pl.forEach((pl, k) => {
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            estilo: 'trampolin', rebote: pl.rebote || 16.6, grosor: pl.grosor || 0.65, textura: ''
          });
          plataformas.push({ el, h: tr.h0 + pl.y, tam: pl.tam, ancho: pl.tam, largoS: pl.tam, s: tr.s0 + pl.s, lat: pl.lat, rebote: pl.rebote, tramo: tr });
          moneda(tr.s0 + pl.s + 2.4, pl.lat, tr.h0 + pl.y + (tr.modo === 'escalada' ? 3.8 : 3.2));
        });
      }
      if (tr.tipo === 'moviles') {
        tr.pl.forEach((pl, k) => {
          const q0 = aMundo(tr.s0 + pl.s, pl.lat);
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            estilo: pl.estilo || 'piedra', piedra: piedraPared(esc, q0.x, q0.z) || 'granito',
            fragil: !!pl.fragil, grosor: pl.grosor || 1.0, movil: pl.movil || undefined, textura: ''
          });
          plataformas.push({ el, h: tr.h0 + pl.y, tam: pl.tam, ancho: pl.tam, largoS: pl.tam, s: tr.s0 + pl.s, lat: pl.lat, fragil: !!pl.fragil, movil: pl.movil || undefined, tramo: tr });
          if (k % 2 === 1) moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y + 0.6);
        });
      }
      if (tr.tipo === 'fragiles') {
        tr.pl.forEach((pl, k) => {
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            estilo: 'fragil', fragil: true, grosor: pl.grosor || 0.85, textura: ''
          });
          plataformas.push({ el, h: tr.h0 + pl.y, tam: pl.tam, ancho: pl.tam, largoS: pl.tam, s: tr.s0 + pl.s, lat: pl.lat, fragil: true, tramo: tr });
          if (k % 2 === 1) moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y);
        });
      }
      if (tr.tipo === 'bifurcacion') {
        if (tr.conTurbo) {
          const latPad = -2.4 * (tr.sgB || 1);
          const padB = plataforma(tr.s0 - 1.8, latPad, tr.h0 + 0.16, 3.4, {
            ancho: 3.4, fondo: 2.8, grosor: 0.2, estilo: 'turbo_suelo', textura: ''
          });
          plataformas.push({ el: padB, h: tr.h0 + 0.16, tam: 3.4, ancho: 3.4, largoS: 2.8, s: tr.s0 - 1.8, lat: latPad, ruta: 'bonus', tramo: tr });
        }
        const bonusPls = tr.pl.filter(q => q.ruta === 'bonus');
        tr.pl.forEach(pl => {
          const q0 = aMundo(tr.s0 + pl.s, pl.lat);
          const esColgB = tr.modo === 'puentes' && pl.ruta === 'bonus';
          const colgB = esColgB ? { eje: 'x', maxAng: 0.13 } : undefined;
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            estilo: esColgB ? 'puente_colgante' : (pl.estilo || 'islote'),
            piedra: piedraPared(esc, q0.x, q0.z) || 'granito',
            fragil: !!pl.fragil,
            colgante: colgB,
            grosor: pl.grosor || 1.1,
            textura: ''
          });
          plataformas.push({ el, h: tr.h0 + pl.y, tam: pl.tam, ancho: pl.tam, largoS: pl.tam, s: tr.s0 + pl.s, lat: pl.lat, fragil: !!pl.fragil, colgante: colgB, ruta: pl.ruta, tramo: tr });
          if (pl.ruta === 'bonus') moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y + 0.3);
        });
        if (tr.modo === 'puentes' && bonusPls.length) {
          const midB = bonusPls[Math.floor(bonusPls.length / 2)];
          potenciador(tr.s0 + midB.s, midB.lat, tr.h0 + midB.y + 0.2, poderesCiclo[idxPoder++ % poderesCiclo.length], 10);
          totalPotenciadores++;
        }
      }
      if (tr.tipo === 'pilares' || tr.tipo === 'rio') tr.pi.forEach((pi, k) => { if (k % 2 === 0) moneda(tr.s0 + pi.s, pi.lat, tr.h0 + pi.y); });
      if (tr.tipo === 'rio' || tr.tipo === 'lago') {
        // la lámina de agua: en el río, al fondo del cañón y a lo largo de él; en la poza, entre sus paredes
        const sm = tr.s0 + tr.largo / 2, q = en(sm);
        let nivelAgua, ancho, largo;
        if (tr.tipo === 'rio') {
          let fondo = Infinity;
          for (let u = 2; u < tr.largo - 2; u += 1) for (const lat of [-4, 0, 4]) { const qq = aMundo(tr.s0 + u, lat); if (!tr.pi.some(pi => Math.hypot(u - pi.s, lat - pi.lat) < pi.r + 1.5)) fondo = Math.min(fondo, alturaEn(esc, qq.x, qq.z)); }
          nivelAgua = fondo + 1.6; largo = tr.largo + 2; ancho = (ANCHO + 30) * 2;
        } else { nivelAgua = tr.h0 - 0.9; largo = tr.largo; ancho = (ANCHO - 1) * 2 + 3; } // ancho: de lado; largo: a lo largo de la ruta (bordes metidos en la roca)
        const ag = crearElemento(esc, 'agua', Math.round(q.x * 10) / 10, Math.round(q.z * 10) / 10, { ancho: Math.round(ancho * 10) / 10, largo: Math.round(largo * 10) / 10, color: t.bioma === 'volcanico' ? '#e85a1c' : (tr.tipo === 'rio' ? '#2c6c7a' : '#2f6f8f'), corriente: tr.tipo === 'rio' ? 1 : 0, nombre: t.bioma === 'volcanico' ? 'Lava' : (tr.tipo === 'rio' ? 'Río del cañón' : 'Poza') });
        ag.rotY = rotEn(sm); ag.y = nivelAgua - alturaEn(esc, ag.x, ag.z); tr.nivelAgua = nivelAgua; // (puede ser negativa: el centro cae en un pilar)
      }
      if (tr.tipo === 'lago') {
        tr.pd.forEach((pd, k) => {
          const q0 = aMundo(tr.s0 + pd.s, pd.lat);
          const el = plataforma(tr.s0 + pd.s, pd.lat, tr.h0 + pd.y, pd.tam, { estilo: 'piedra', piedra: piedraPared(esc, q0.x, q0.z) || 'gris', textura: '', grosor: 1.6 });
          plataformas.push({ el, h: tr.h0 + pd.y, tam: pd.tam, ancho: pd.tam, largoS: pd.tam, s: tr.s0 + pd.s, lat: pd.lat, tramo: tr });
          if (k % 2 === 0) moneda(tr.s0 + pd.s, pd.lat, tr.h0 + pd.y);
        });
      }
      if (tr.tipo === 'muro') {
        // repisas pegadas a la pared en escalera ascendente sin solape horizontal (0 golpes de cabeza)
        const sPared = tr.s0 + tr.largo - 2;
        const span = Math.min(ANCHO - 1.8, 6.6);
        const pasoLat = (2 * span) / Math.max(1, tr.n - 1);
        const tamRep = Math.min(3.0, Math.max(2.3, pasoLat - 0.25));
        const dirM = tr.dirMuro || 1;
        tr.repisasDetalle = [];
        for (let k = 0; k < tr.n; k++) {
          const hk = tr.h0 + (k + 1) * tr.alto / (tr.n + 0.5);
          const lat = (tr.n === 1 ? 0 : -span + k * pasoLat) * dirM;
          const el = plataforma(sPared - 1.9, lat, hk, tamRep, { estilo: 'madera', grosor: 0.8, color: '#7a6a58', borde: '#9c8f7c', textura: 'madera/t01' });
          (tr.repisas = tr.repisas || []).push(hk);
          tr.repisasDetalle.push({ id: el.id, s: sPared - 1.9, lat, h: hk, tam: tamRep });
        }
        moneda(sPared + 3, 0, tr.h1);
        if (t.bioma === 'desierto' || t.bioma === 'volcanico') {
          ponerTermica(sPared - 5.2, 0, tr.h0, Math.max(8.5, tr.alto * 0.9), 2.35);
        }
      }
      if (tr.tipo === 'cueva') {
        const hCueva = u => tr.h0 + (tr.sube || 0) * suave(clamp(u / tr.largo, 0, 1));
        const segsCueva = [
          { u: 5.0, esBoca: true, esSalida: false },
          { u: 15.0, esBoca: false, esSalida: false },
          { u: 25.0, esBoca: true, esSalida: true }
        ];
        for (const sgC of segsCueva) {
          const qc = en(tr.s0 + sgC.u);
          const tun = ponerY(crearElemento(esc, 'tunel_cueva', Math.round(qc.x * 10) / 10, Math.round(qc.z * 10) / 10, {
            ancho: 10.6,
            alto: 7.4,
            largo: 10.8,
            esBoca: sgC.esBoca,
            esSalida: sgC.esSalida
          }), hCueva(sgC.u));
          tun.rotY = rotEn(tr.s0 + sgC.u);
        }
        for (const [idxM, uM] of [6.0, 12.0, 18.0, 24.0].entries()) {
          moneda(tr.s0 + uM, (idxM % 2 ? 1 : -1) * 1.5, hCueva(uM));
        }
        aroTiempo(tr.s0 + 15.0, 0, hCueva(15.0), 5);
        totalAros++;
        potenciador(tr.s1 - 2.6, 0, tr.h1, poderesCiclo[idxPoder++ % poderesCiclo.length], 9);
        totalPotenciadores++;
        if ((opts.dificultad ?? 0.5) >= 0.45) {
          const qMecC = aMundo(tr.s0 + 5.5, -2.2);
          const mecC = ponerY(crearElemento(esc, 'mecanismo', Math.round(qMecC.x * 10) / 10, Math.round(qMecC.z * 10) / 10, {
            variante: 'placa', efecto: 'desactivar_pinchos', radio: 1.4, duracion: 8.5, radioEfecto: 24
          }), hCueva(5.5));
          mecC.rotY = rotEn(tr.s0 + 5.5);
        }
      }
      if (tr.tipo === 'cascada') {
        const sm = tr.s0 + tr.largo / 2;
        const q = en(sm);
        const nivelAgua = tr.h0 - 0.9;
        const ladoC = tr.ladoCascada || 1;
        const ag = crearElemento(esc, 'agua', Math.round(q.x * 10) / 10, Math.round(q.z * 10) / 10, {
          ancho: 26,
          largo: Math.round((tr.largo - 3.6) * 10) / 10,
          color: t.bioma === 'volcanico' ? '#e85a1c' : '#25708b',
          corriente: 0.75,
          nombre: t.bioma === 'volcanico' ? 'Cascada de magma' : 'Poza de la cascada'
        });
        ag.rotY = rotEn(sm);
        ag.y = nivelAgua - alturaEn(esc, ag.x, ag.z);
        tr.nivelAgua = nivelAgua;

        const qCasc = aMundo(sm, ladoC * 4.4);
        const cortina = crearElemento(esc, 'cortina_cascada', Math.round(qCasc.x * 10) / 10, Math.round(qCasc.z * 10) / 10, {
          ancho: 8.8,
          alto: 9.6,
          lado: ladoC
        });
        cortina.rotY = rotEn(sm);
        cortina.y = nivelAgua - alturaEn(esc, cortina.x, cortina.z);

        tr.pl.forEach((pl) => {
          const q0 = aMundo(tr.s0 + pl.s, pl.lat);
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            ancho: pl.ancho || pl.tam,
            fondo: pl.largoS || pl.tam,
            estilo: pl.estilo || 'piedra',
            materialCornisa: pl.materialCornisa || undefined,
            balancin: pl.balancin || undefined,
            movil: pl.movil || undefined,
            piedra: piedraPared(esc, q0.x, q0.z) || 'gris',
            grosor: pl.grosor || 1.1,
            textura: ''
          });
          plataformas.push({
            el,
            h: tr.h0 + pl.y,
            tam: pl.tam,
            ancho: pl.ancho || pl.tam,
            largoS: pl.largoS || pl.tam,
            s: tr.s0 + pl.s,
            lat: pl.lat,
            balancin: pl.balancin || undefined,
            movil: pl.movil || undefined,
            tramo: tr
          });
          moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y + (pl.balancin ? 0.35 : 0.1));
        });
        aroTiempo(sm, 0, tr.h0 + 1.1, 5);
        totalAros++;
      }
      if (tr.tipo === 'cornisa') {
        tr.pl.forEach((pl, k) => {
          const esVolteoCor = !!pl.esDescanso && difNivel >= 0.85;
          const volteoCor = esVolteoCor ? { periodo: 5.4, duracionVuelta: 0.9, fase: 0.4 } : undefined;
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            ancho: pl.ancho || pl.tam,
            fondo: pl.largoS || pl.tam,
            estilo: 'cornisa',
            materialCornisa: pl.materialCornisa || 'madera',
            balancin: pl.balancin || undefined,
            volteo: volteoCor,
            grosor: pl.grosor || 0.7,
            textura: ''
          });
          plataformas.push({
            el,
            h: tr.h0 + pl.y,
            tam: pl.tam,
            ancho: pl.ancho || pl.tam,
            largoS: pl.largoS || pl.tam,
            s: tr.s0 + pl.s,
            lat: pl.lat,
            balancin: pl.balancin || undefined,
            volteo: volteoCor,
            tramo: tr
          });
          moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y + (pl.balancin ? 0.45 : 0.15));
        });
        if ((t.bioma === 'nevado' || t.bioma === 'desierto') && difNivel >= 0.70) {
          ponerViento(tr.s0 + tr.largo * 0.52, 0, tr.h0 + 0.5, Math.min(13, tr.largo * 0.55), idxTr % 2 ? 1 : -1, t.bioma === 'nevado' ? 7.6 : 6.8);
        }
        potenciador(tr.s1 + 1.2, 0, tr.h1, poderesCiclo[idxPoder++ % poderesCiclo.length], 9);
        totalPotenciadores++;
      }
      if (tr.tipo === 'muralla') {
        tr.pl.forEach((pl) => {
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            ancho: pl.ancho || pl.tam,
            fondo: pl.largoS || pl.tam,
            estilo: pl.estilo || 'muralla_adarve',
            balancin: pl.balancin || undefined,
            grosor: pl.grosor || 1.2,
            textura: ''
          });
          plataformas.push({
            el,
            h: tr.h0 + pl.y,
            tam: pl.tam,
            ancho: pl.ancho || pl.tam,
            largoS: pl.largoS || pl.tam,
            s: tr.s0 + pl.s,
            lat: pl.lat,
            balancin: pl.balancin || undefined,
            tramo: tr
          });
          moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y + (pl.balancin ? 0.35 : 0.15));
        });
        const plGemaMur = tr.pl[Math.floor(tr.pl.length / 2)];
        if (plGemaMur) {
          gemaSecreta(tr.s0 + plGemaMur.s, plGemaMur.lat, tr.h0 + plGemaMur.y + 2.65);
        }
        const plMecMur = tr.pl[1] || tr.pl[0];
        if (plMecMur) {
          const qMecM = aMundo(tr.s0 + plMecMur.s, plMecMur.lat);
          const mecM = ponerY(crearElemento(esc, 'mecanismo', Math.round(qMecM.x * 10) / 10, Math.round(qMecM.z * 10) / 10, {
            variante: 'placa', efecto: 'abrir_rastrillo', radio: 1.35, duracion: 8.5, radioEfecto: 24
          }), tr.h0 + plMecMur.y);
          mecM.rotY = rotEn(tr.s0 + plMecMur.s);
        }
        // Torreones flanqueando entrada y salida del paso por la muralla (y centrales en bioma medieval)
        const torresMur = [
          [1.0, tr.h0, -6.2], [1.0, tr.h0, 6.2],
          [tr.largo - 1.0, tr.h1, -6.2], [tr.largo - 1.0, tr.h1, 6.2]
        ];
        if (t.bioma === 'medieval') {
          torresMur.push([tr.largo * 0.5, (tr.h0 + tr.h1) * 0.5, -6.5], [tr.largo * 0.5, (tr.h0 + tr.h1) * 0.5, 6.5]);
        }
        for (const [uT, hT, latT] of torresMur) {
          const qt = aMundo(tr.s0 + uT, latT);
          if (dentro(esc, qt.x, qt.z)) {
            const tor = ponerY(crearElemento(esc, 'torre_castillo', Math.round(qt.x * 10) / 10, Math.round(qt.z * 10) / 10, {
              radio: t.bioma === 'medieval' ? 2.15 : 2.0, alto: t.bioma === 'medieval' ? 9.0 : 7.4, conTejado: true
            }), hT - 0.5);
            tor.rotY = rotEn(tr.s0 + uT);
          }
        }
        potenciador(tr.s1 + 1.2, 0, tr.h1, poderesCiclo[idxPoder++ % poderesCiclo.length], 9);
        totalPotenciadores++;
      }
      if (tr.tipo === 'castillo') {
        const smFoso = tr.s0 + 9.4;
        const qFoso = en(smFoso);
        const nivelAgua = tr.h0 - 0.9;
        const ag = crearElemento(esc, 'agua', Math.round(qFoso.x * 10) / 10, Math.round(qFoso.z * 10) / 10, {
          ancho: 26,
          largo: 14.2,
          color: t.bioma === 'volcanico' ? '#e85a1c' : '#23667e',
          corriente: 0.28,
          nombre: t.bioma === 'volcanico' ? 'Foso de magma' : 'Foso del castillo'
        });
        ag.rotY = rotEn(smFoso);
        ag.y = nivelAgua - alturaEn(esc, ag.x, ag.z);
        tr.nivelAgua = nivelAgua;

        for (const pl of tr.pl) {
          const el = plataforma(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y, pl.tam, {
            ancho: pl.ancho || pl.tam,
            fondo: pl.largoS || pl.tam,
            estilo: pl.estilo || 'puente_levadizo',
            balancin: pl.balancin || undefined,
            grosor: pl.grosor || 0.58,
            textura: ''
          });
          plataformas.push({
            el,
            h: tr.h0 + pl.y,
            tam: pl.tam,
            ancho: pl.ancho || pl.tam,
            largoS: pl.largoS || pl.tam,
            s: tr.s0 + pl.s,
            lat: pl.lat,
            balancin: pl.balancin || undefined,
            ruta: 'principal',
            tramo: tr
          });
          moneda(tr.s0 + pl.s, pl.lat, tr.h0 + pl.y + (pl.balancin ? 0.35 : 0.15));
        }

        // Portón con rastrillo móvil a la entrada del patio de armas
        const difCast = opts && opts.dificultad != null ? clamp(opts.dificultad, 0, 1) : 0.65;
        const qRas = en(tr.s0 + 17.6);
        const elRas = ponerY(crearElemento(esc, 'rastrillo_castillo', Math.round(qRas.x * 10) / 10, Math.round(qRas.z * 10) / 10, {
          ancho: 6.4,
          alto: 5.8,
          periodo: Math.round((4.2 - difCast * 0.65) * 100) / 100,
          fase: 0.4
        }), tr.h0);
        elRas.rotY = rotEn(tr.s0 + 17.6);

        // Torreones de entrada, esquinas del patio y salida fortificada + lienzos laterales
        for (const [uT, hT, latT, radT, altT, tej] of [
          [17.6, tr.h0, -5.8, 2.25, 8.8, true],
          [17.6, tr.h0, 5.8, 2.25, 8.8, true],
          [35.2, tr.h0, -8.8, 2.45, 9.6, true],
          [35.2, tr.h0, 8.8, 2.45, 9.6, false],
          [44.6, tr.h1, -6.5, 2.1, 8.2, true],
          [44.6, tr.h1, 6.5, 2.1, 8.2, true]
        ]) {
          const qt = aMundo(tr.s0 + uT, latT);
          if (dentro(esc, qt.x, qt.z)) {
            const tor = ponerY(crearElemento(esc, 'torre_castillo', Math.round(qt.x * 10) / 10, Math.round(qt.z * 10) / 10, {
              radio: radT, alto: altT, conTejado: tej
            }), hT - 0.5);
            tor.rotY = rotEn(tr.s0 + uT);
          }
        }
        for (const sgM of [-1, 1]) {
          const muroLat = plataforma(tr.s0 + 26.4, sgM * 9.0, tr.h0 + 4.4, 2.0, {
            ancho: 1.8, fondo: 16.5, grosor: 4.9, estilo: 'muralla_adarve', textura: ''
          });
          plataformas.push({
            el: muroLat, h: tr.h0 + 4.4, tam: 2.0, ancho: 1.8, largoS: 16.5,
            s: tr.s0 + 26.4, lat: sgM * 9.0, ruta: 'bonus', tramo: tr
          });
        }

        // Barra giratoria de entrenamiento en el centro del patio (esquivable por lat = ±4.2)
        const sAspa = tr.s0 + 26.5;
        const qAspa = en(sAspa);
        const obCast = ponerY(crearElemento(esc, 'obstaculo', Math.round(qAspa.x * 10) / 10, Math.round(qAspa.z * 10) / 10, {
          subtipo: 'barra', radio: 3.3, vel: 1.55, fase: 0.5, alto: 0.72
        }), tr.h0);
        obCast.rotY = rotEn(sAspa);
        tr.obstaculos = [{ id: obCast.id, s: sAspa, radio: 3.3, vel: 1.55, fase: 0.5, alto: 0.72 }];

        // Ruta alta bonus sobre muralla lateral mediante trampolín en el patio
        const trmpCast = plataforma(tr.s0 + 21.8, 5.2, tr.h0 + 0.55, 3.0, {
          estilo: 'trampolin', rebote: 15.8, grosor: 0.55, textura: ''
        });
        plataformas.push({
          el: trmpCast, h: tr.h0 + 0.55, tam: 3.0, ancho: 3.0, largoS: 3.0,
          s: tr.s0 + 21.8, lat: 5.2, rebote: 15.8, ruta: 'bonus', tramo: tr
        });
        moneda(tr.s0 + 26.4, 9.0, tr.h0 + 4.6);
        gemaSecreta(tr.s0 + 23.2, 9.0, tr.h0 + 4.55);
        potenciador(tr.s0 + 28.8, 9.0, tr.h0 + 4.5, poderesCiclo[idxPoder++ % poderesCiclo.length], 10);
        totalPotenciadores++;

        moneda(tr.s0 + 26.5, -4.2, tr.h0 + 0.2);
        aroTiempo(tr.s0 + 38.8, 0, tr.h0 + 1.2, 5);
        totalAros++;

        // Palanca para mantener abierto el rastrillo y placa que desactiva pinchos del patio
        const qPalCast = aMundo(tr.s0 + 18.9, -3.5);
        const palCast = ponerY(crearElemento(esc, 'mecanismo', Math.round(qPalCast.x * 10) / 10, Math.round(qPalCast.z * 10) / 10, {
          variante: 'palanca', efecto: 'abrir_rastrillo', radio: 1.5, duracion: 9.5, radioEfecto: 26
        }), tr.h0);
        palCast.rotY = rotEn(tr.s0 + 18.9);

        const qPlaCast = aMundo(tr.s0 + 23.0, 3.2);
        const plaCast = ponerY(crearElemento(esc, 'mecanismo', Math.round(qPlaCast.x * 10) / 10, Math.round(qPlaCast.z * 10) / 10, {
          variante: 'placa', efecto: 'desactivar_pinchos', radio: 1.45, duracion: 9.0, radioEfecto: 26
        }), tr.h0);
        plaCast.rotY = rotEn(tr.s0 + 23.0);

        // Bloque 6: tirolina desde adarve alto hacia salida + llave y cofre en el patio (+ térmica en desierto/volcán)
        ponerTirolina(tr.s0 + 29.8, 9.0, tr.h0 + 4.45, tr.s0 + 44.8, 2.2, tr.h1 + 0.35, 14.5);
        ponerLlaveYCofre(`castillo_${Math.round(tr.s0)}`, tr.s0 + 22.8, -4.8, tr.h0, tr.s0 + 33.8, -4.2, tr.h0, 8);
        if (t.bioma === 'desierto' || t.bioma === 'volcanico') {
          ponerTermica(tr.s0 + 22.2, -6.6, tr.h0, 9.2, 2.4);
        }
      }
      if (tr.cumbre) {
        if (opts.esDesafio) {
          const JEFES_BIOMA = {
            templado: { especie: 'golem', nombre: 'Gólem de Musgo y Piedra' },
            otono: { especie: 'caballero', nombre: 'Caballero de la Fortaleza' },
            desierto: { especie: 'escorpion', nombre: 'Escorpión de Arenisca' },
            nevado: { especie: 'yeti', nombre: 'Yeti de la Cumbre' },
            volcanico: { especie: 'titan_magma', nombre: 'Titán de Magma' },
            aurora: { especie: 'espectro_aurora', nombre: 'Centinela de la Aurora' },
            tropical: { especie: 'coloso_coral', nombre: 'Coloso del Arrecife' },
            medieval: { especie: 'dragon_hierro', nombre: 'Guardián de la Gran Muralla' },
            marisma: { especie: 'guardian_cieno', nombre: 'Guardián de las Marismas' }
          };
          const defJ = JEFES_BIOMA[t.bioma] || JEFES_BIOMA.templado;
          const sJefe = tr.s0 + tr.largo * 0.36;
          const qJ = en(sJefe);
          const jefe = ponerY(crearElemento(esc, 'jefe_bioma', Math.round(qJ.x * 10) / 10, Math.round(qJ.z * 10) / 10, {
            especie: defJ.especie, nombre: defJ.nombre, vidaMax: 3, radioArena: 8.5
          }), tr.h1);
          jefe.rotY = (rotEn(sJefe) + 180) % 360;
        }
        const q = en(tr.s0 + tr.largo * 0.6);
        const meta = crearElemento(esc, 'meta', q.x, q.z, { ancho: ANCHO * 2, alto: 6 }); meta.rotY = rotEn(tr.s0 + tr.largo * 0.6);
        tr.meta = meta;
      }
    }
    // Garantizar potenciadores, aros de tiempo y árboles pegados a tramos firmes en todas las fases
    for (let k = 0; k < tramosSalidaControl.length && totalPotenciadores < 2; k++) {
      const ref = tramosSalidaControl[k];
      potenciador(ref.s, (k % 2 ? 1 : -1) * 2.4, ref.h, poderesCiclo[idxPoder++ % poderesCiclo.length], 9);
      totalPotenciadores++;
    }
    for (let k = 0; k < tramosSalidaControl.length && totalAros < 3; k++) {
      const ref = tramosSalidaControl[k];
      aroTiempo(ref.s + 2.5, 0, ref.h, 5);
      totalAros++;
    }
    const listaArbCerca = estiloBioma.especies.filter(e => e !== 'mixto');
    for (const tr of tramos) {
      if (tr.tipo !== 'rampa' && tr.tipo !== 'llano' && tr.tipo !== 'tobogan') continue;
      if (tr.largo < 16 || !listaArbCerca.length) continue;
      const sm = tr.s0 + tr.largo * 0.5;
      const sg = rng.next() < 0.5 ? 1 : -1;
      const latA = sg * (ANCHO + rng.range(4.0, 6.8));
      const qa = aMundo(sm, latA);
      if (dentro(esc, qa.x, qa.z) && alturaEn(esc, qa.x, qa.z) >= Math.min(tr.h0, tr.h1) - 4) {
        const arb = crearElemento(esc, 'arbol', Math.round(qa.x * 10) / 10, Math.round(qa.z * 10) / 10, {
          especie: rng.pick(listaArbCerca), alto: Math.round(rng.range(9, 14))
        });
        arb.y = -0.15;
      }
    }
    // Garantizar exactamente 3 Medallones Estrella (rutas altas, islas secretas o desvíos del recorrido)
    const candMed = [];
    const gemasExist = esc.elementos.filter(e => e.tipo === 'gema_secreta');
    const cercaDeGema = (x, z) => gemasExist.some(g => Math.hypot(g.x - x, g.z - z) < 4.5);
    const agregarCandMed = (x, z, hAbs, sOrden = 0) => {
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(hAbs)) return;
      if (!dentro(esc, x, z) || cercaDeGema(x, z)) return;
      if (candMed.some(c => Math.hypot(c.x - x, c.z - z) < 22)) return;
      candMed.push({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, hAbs, sOrden });
    };
    const islaBonus = plataformas.find(pl => pl.ruta === 'bonus' && (pl.tam || 0) >= 12);
    if (islaBonus) {
      agregarCandMed(islaBonus.el.x, islaBonus.el.z, islaBonus.h + 2.25, islaBonus.s || total * 0.5);
    }
    for (const pl of plataformas) {
      if (pl.ruta === 'bonus' && pl.el && (!islaBonus || pl !== islaBonus)) {
        agregarCandMed(pl.el.x, pl.el.z, pl.h + 1.65, pl.s || total * 0.4);
      }
    }
    for (const fPct of [0.24, 0.52, 0.78, 0.38, 0.66, 0.14]) {
      const sCand = total * fPct;
      const trC = busca(Math.max(0, Math.min(total - 0.01, sCand)));
      if (trC && trC.meta) continue;
      const pfC = perfil(sCand, 0);
      if (!pfC.hueco && !pfC.charca && !pfC.pared) {
        const latM = ((Math.round(sCand) % 2) ? 1 : -1) * Math.min(3.2, ANCHO * 0.36);
        const qM = aMundo(sCand, latM);
        agregarCandMed(qM.x, qM.z, pfC.h + 1.9, sCand);
      } else {
        const plCerca = plataformas.find(pl => Math.abs((pl.s || 0) - sCand) < 18 && pl.el);
        if (plCerca) {
          agregarCandMed(plCerca.el.x, plCerca.el.z, plCerca.h + 1.75, plCerca.s || sCand);
        }
      }
    }
    for (let pct = 0.12; candMed.length < 3 && pct <= 0.88; pct += 0.08) {
      const sCand = total * pct;
      const qM = aMundo(sCand, 0);
      const hT = alturaEn(esc, qM.x, qM.z);
      agregarCandMed(qM.x, qM.z, hT + 2.0, sCand);
    }
    candMed.sort((a, b) => a.sOrden - b.sOrden).slice(0, 3).forEach((m, i) => {
      ponerY(crearElemento(esc, 'medallon_estrella', m.x, m.z, {
        indice: i + 1,
        color: '#facc15',
        tam: 1.15
      }), m.hAbs);
    });

    // punto de vista: en el valle, mirando la cumbre
    const fin = en(total - 10), mitad = en(total * 0.5);
    const v = crearElemento(esc, 'camara', Math.round(mitad.x - mitad.tz * 70), Math.round(mitad.z + mitad.tx * 70), { altura: 40, inclinacion: -15 });
    v.rotY = Math.round(Math.atan2(fin.x - v.x, fin.z - v.z) * 180 / Math.PI);
    return { eje, tramos, total, plataformas, salto: SALTO, saltoTrampolin: SALTO_TRAMPOLIN, ancho: ANCHO, distRuta: mejorD, mejorI, hSuave };
  }

  // ¿Se puede pasar el nivel? Devuelve la lista de problemas (vacía = jugable). Mismas reglas que test/plataformas.test.js:
  // dentro del terreno; sin escalones de más de un salto al caminar; grietas de 2 m a un salto largo; cadenas de
  // plataformas y repisas a menos de un salto; tajos hondos que no se pueden rodear; la ruta no pasa cerca de sí misma.
  function comprobarNivelPlataformas(esc, n) {
    const { eje, tramos, salto, saltoTrampolin, plataformas } = n, mal = [];
    const sTramp = saltoTrampolin || SALTO_TRAMPOLIN;
    const aM = (s, lat) => { const i = Math.max(0, Math.min(eje.length - 2, Math.floor(s))), f = s - i, q = eje[i]; return { x: q.x + q.tx * f - q.tz * lat, z: q.z + q.tz * f + q.tx * lat }; };
    const suelo = (s, lat) => { const q = aM(s, lat); return alturaEn(esc, q.x, q.z); };
    if (eje.some(q => !dentro(esc, q.x, q.z))) mal.push('la ruta se sale del terreno');
    for (let i = 0; i < eje.length; i += 4) for (let j = i + 60; j < eje.length; j += 4) if (Math.hypot(eje[i].x - eje[j].x, eje[i].z - eje[j].z) < 40) { mal.push('la ruta pasa cerca de sí misma'); i = eje.length; break; }
    for (const tr of tramos) {
      if (tr.tipo === 'llano' || tr.tipo === 'rampa' || tr.tipo === 'escalones' || tr.tipo === 'descenso'
        || tr.tipo === 'tobogan' || tr.tipo === 'molinos' || tr.tipo === 'cueva') {
        let prev = suelo(tr.s0 + 1, 0);
        for (let s = tr.s0 + 1.5; s < tr.s1 - 1; s += 0.5) { const h = suelo(s, 0); if (h - prev >= salto.alto) { mal.push(tr.tipo + ': escalón demasiado alto'); break; } prev = h; }
      }
      if (tr.tipo === 'aldea') {
        const rutaA = (tr.rutaPrincipal || []).slice().sort((a, b) => a.s - b.s);
        let hPrev = tr.h0;
        for (const wp of rutaA) {
          if (wp.h - hPrev > salto.alto + 0.05) mal.push('aldea: escalón urbano fuera de alcance');
          hPrev = wp.h;
        }
        if (tr.h1 - hPrev > salto.alto + 0.05) mal.push('aldea: salida urbana fuera de alcance');
      }
      if (tr.tipo === 'lago_salto' || tr.tipo === 'cascada') {
        const lista = plataformas.filter(q => q.tramo === tr).sort((a, b) => a.s - b.s);
        const margenOrilla = tr.tipo === 'cascada' ? 2.4 : 2.2;
        let sP = tr.s0 + margenOrilla, hP = tr.h0, limL = salto.largo, limA = salto.alto;
        for (const pl of lista) {
          const half = (pl.largoS || pl.tam) / 2;
          if (pl.s - half - sP > limL || pl.h - hP > limA) mal.push(tr.tipo + ': plataforma fuera de alcance');
          sP = pl.s + half; hP = pl.h;
          limL = pl.rebote > 0 ? sTramp.largo : salto.largo;
          limA = pl.rebote > 0 ? sTramp.alto : salto.alto;
        }
        if ((tr.s1 - margenOrilla) - sP > limL || tr.h1 - hP > limA) mal.push(tr.tipo + ': orilla final fuera de alcance');
        const sm = (tr.s0 + tr.s1) / 2;
        if (tr.tipo === 'lago_salto') {
          if ([0, -8, 8, -14, 14].some(lat => suelo(sm, lat) >= tr.h0 - 1.5)) mal.push('lago_salto: poco hondo o rodeable');
        } else {
          if ([0, -2, 2].some(lat => suelo(sm, lat) >= tr.h0 - 1.5)) mal.push('cascada: poza poco honda');
        }
      }
      if (tr.tipo === 'tobogan_agua') {
        const lista = plataformas.filter(q => q.tramo === tr).sort((a, b) => a.s - b.s);
        let sP = tr.s0 + (tr.uRampa || 29) - 2.6, hP = tr.h1, limL = salto.largo, limA = salto.alto;
        for (const pl of lista) {
          if (pl.estilo === 'turbo_suelo' || (pl.el && pl.el.props && pl.el.props.estilo === 'turbo_suelo')) continue;
          const half = (pl.largoS || pl.tam) / 2;
          if (pl.s - half - sP > limL || pl.h - hP > limA) mal.push('tobogan_agua: plataforma fuera de alcance');
          sP = pl.s + half; hP = pl.h;
          limL = pl.rebote > 0 ? sTramp.largo : salto.largo;
          limA = pl.rebote > 0 ? sTramp.alto : salto.alto;
        }
        if ((tr.s1 - 2.2) - sP > limL || tr.h1 - hP > limA) mal.push('tobogan_agua: orilla final fuera de alcance');
        const smAgua = tr.s0 + (tr.uRampa || 29) + 9.0;
        if ([0, -8, 8, -14, 14].some(lat => suelo(smAgua, lat) >= tr.h1 - 1.5)) mal.push('tobogan_agua: lago poco hondo o rodeable');
      }
      const esHuecoAbierto = tr.tipo === 'grieta' || tr.tipo === 'abismo' || tr.tipo === 'rio'
        || tr.tipo === 'pasarela' || tr.tipo === 'moviles' || tr.tipo === 'fragiles'
        || tr.tipo === 'bifurcacion' || tr.tipo === 'cornisa' || tr.tipo === 'muralla'
        || tr.tipo === 'salto_canon' || (tr.tipo === 'trampolines' && tr.modo === 'canon');
      if (esHuecoAbierto) {
        const sm = tr.tipo === 'rio' ? tr.s0 + (tr.pi[0].s + tr.pi[1].s) / 2 : (tr.s0 + tr.s1) / 2;
        const libre = lat => tr.tipo !== 'rio' || !tr.pi.some(pi => Math.hypot(sm - tr.s0 - pi.s, lat - pi.lat) < pi.r + 1.5);
        if ([0, -14, 14, -25, 25, -40, 40].some(lat => libre(lat) && suelo(sm, lat) >= tr.h0 - 6)) mal.push(tr.tipo + ': se puede rodear o no es hondo');
      }
      if (tr.tipo === 'lago') {
        let sP = tr.s0, hP = tr.h0;
        for (const pd of tr.pd) {
          if (tr.s0 + pd.s - pd.tam / 2 - sP > salto.largo || tr.h0 + pd.y - hP > salto.alto) mal.push('poza: piedra fuera de alcance');
          sP = tr.s0 + pd.s + pd.tam / 2; hP = tr.h0 + pd.y;
        }
        if (tr.s1 - sP > salto.largo || tr.h1 - hP > salto.alto) mal.push('poza: la otra orilla fuera de alcance');
        const sm = (tr.s0 + tr.s1) / 2;
        if ([-1, 1].some(sg => suelo(sm, sg * (n.ancho + 0.5)) < tr.h0 + 3)) mal.push('poza: se puede rodear por las paredes');
        if (suelo(sm, 0) > tr.h0 - 2) mal.push('poza: poco honda');
      }
      if (tr.tipo === 'grieta') {
        let hueco = 0;
        for (let s = tr.s0 - 3; s < tr.s1 + 3; s += 0.1) if (suelo(s, 0) < tr.h0 - 0.6) hueco += 0.1;
        if (hueco > salto.largo || hueco < 2) mal.push('grieta de ' + hueco.toFixed(1) + ' m');
      }
      if (tr.tipo === 'abismo' || tr.tipo === 'pasarela' || tr.tipo === 'fragiles' || tr.tipo === 'bifurcacion' || tr.tipo === 'cornisa' || tr.tipo === 'muralla') {
        const lista = plataformas.filter(q => q.tramo === tr && q.ruta !== 'bonus').sort((a, b) => a.s - b.s);
        let sP = tr.s0, hP = tr.h0, latP = null;
        for (const pl of lista) {
          const semilargo = (pl.largoS || pl.tam) / 2;
          const gapS = Math.max(0, pl.s - semilargo - sP);
          const gapLat = latP === null ? 0 : Math.max(0, Math.abs(pl.lat - latP) - (pl.ancho || pl.tam) * 0.72);
          if (Math.hypot(gapS, gapLat) > salto.largo || pl.h - hP > salto.alto) mal.push(tr.tipo + ': plataforma fuera de alcance');
          sP = pl.s + semilargo; hP = pl.h; latP = pl.lat;
        }
        if (tr.s1 - sP > salto.largo || tr.h1 - hP > salto.alto) mal.push(tr.tipo + ': el otro borde fuera de alcance');
      }
      if (tr.tipo === 'castillo') {
        const lista = plataformas.filter(q => q.tramo === tr && q.ruta !== 'bonus').sort((a, b) => a.s - b.s);
        let sP = tr.s0 + 2.4, hP = tr.h0;
        for (const pl of lista) {
          const half = (pl.largoS || pl.tam) / 2;
          if (pl.s - half - sP > salto.largo || pl.h - hP > salto.alto) mal.push('castillo: puente levadizo fuera de alcance');
          sP = pl.s + half; hP = pl.h;
        }
        if ((tr.s0 + 16.4) - sP > salto.largo || tr.h0 - hP > salto.alto) mal.push('castillo: entrada del patio fuera de alcance');
        if (suelo(tr.s0 + 9.4, 0) >= tr.h0 - 1.5) mal.push('castillo: foso poco hondo');
      }
      if (tr.tipo === 'moviles') {
        let sP = tr.s0, hP = tr.h0;
        for (const pl of plataformas.filter(q => q.tramo === tr).sort((a, b) => a.s - b.s)) {
          const semilargo = (pl.largoS || pl.tam) / 2;
          const ampY = pl.movil && pl.movil.ejeLocal === 'y' ? pl.movil.amp : 0;
          const ampZ = pl.movil && pl.movil.ejeLocal === 'z' ? pl.movil.amp : 0;
          if ((pl.s - ampZ) - semilargo - sP > salto.largo || (pl.h - ampY) - hP > salto.alto) mal.push('moviles: plataforma fuera de alcance');
          sP = (pl.s + ampZ) + semilargo; hP = pl.h + ampY;
        }
        if (tr.s1 - sP > salto.largo || tr.h1 - hP > salto.alto) mal.push('moviles: el otro borde fuera de alcance');
      }
      if (tr.tipo === 'trampolines') {
        const lista = plataformas.filter(q => q.tramo === tr).sort((a, b) => a.s - b.s);
        if (tr.modo === 'canon') {
          let sP = tr.s0, hP = tr.h0, limLargo = salto.largo, limAlto = salto.alto;
          for (const pl of lista) {
            const half = (pl.largoS || pl.tam) / 2;
            if (pl.s - half - sP > limLargo || pl.h - hP > limAlto) mal.push('trampolines: plataforma fuera de alcance');
            sP = pl.s + half; hP = pl.h;
            limLargo = sTramp.largo; limAlto = sTramp.alto;
          }
          if (tr.s1 - sP > limLargo || tr.h1 - hP > limAlto) mal.push('trampolines: el otro borde fuera de alcance');
        } else if (tr.modo === 'escalada') {
          let yBase = tr.h0;
          for (let k = 0; k < (tr.cortes || []).length; k++) {
            const c = tr.cortes[k];
            const pl = lista[k];
            if (!pl || (yBase + c.alto) - pl.h > sTramp.alto) mal.push('trampolines: pared demasiado alta');
            if (c.alto <= salto.alto) mal.push('trampolines: pared se salta sin muelle');
            yBase += c.alto;
          }
        }
      }
      if (tr.tipo === 'pilares' || tr.tipo === 'rio') {
        let sP = tr.s0, hP = tr.h0;
        for (const pi of tr.pi) {
          if (tr.s0 + pi.s - pi.r - sP > salto.largo || tr.h0 + pi.y - hP > salto.alto) mal.push('pilares: pilar fuera de alcance');
          sP = tr.s0 + pi.s + pi.r; hP = tr.h0 + pi.y;
        }
        if (tr.s1 - sP > salto.largo || tr.h1 - hP > salto.alto) mal.push('pilares: el otro borde fuera de alcance');
      }
      if (tr.tipo === 'salto_canon') {
        if (tr.largo < 44) mal.push('salto_canon: abismo demasiado corto');
        const qIniC = aM(tr.s0 + 2.5, 0);
        const canPrincipal = (esc.elementos || []).find(e => e.tipo === 'canon_lanzador'
          && e.props?.enRutaPrincipal && Math.hypot(e.x - qIniC.x, e.z - qIniC.z) < 3.0);
        if (!canPrincipal) {
          mal.push('salto_canon: falta cañón lanzador principal');
        } else {
          const qFinC = aM(tr.s1 - 2.3, 0);
          const distAterr = Math.hypot((canPrincipal.x + canPrincipal.props.dx) - qFinC.x, (canPrincipal.z + canPrincipal.props.dz) - qFinC.z);
          if (distAterr > 3.5) mal.push('salto_canon: destino del cañón desalineado');
        }
      }
      if (tr.tipo === 'muro' && tr.repisas) {
        let h = tr.h0, latPrev = null;
        const det = tr.repisasDetalle || tr.repisas.map((hr, k) => ({ h: hr, lat: (k % 2 ? 1 : -1) * 2.4, tam: 3.4 }));
        for (const rep of det) {
          if (rep.h - h > salto.alto) mal.push('muro: repisa fuera de alcance');
          if (latPrev !== null && Math.abs(rep.lat - latPrev) - rep.tam * 0.5 > salto.largo * 0.85) mal.push('muro: repisa muy separada en lateral');
          h = rep.h; latPrev = rep.lat;
        }
        if (tr.h1 - h > salto.alto) mal.push('muro: lo alto fuera de alcance');
        if (suelo(tr.s1 + 1, 0) - suelo(tr.s1 - 6, 0) < 8) mal.push('muro: la pared se sube andando');
      }
    }
    return [...new Set(mal)];
  }

  registrarPlantilla({ id: 'plataformas', nombre: 'Plataformas en el terreno', icono: '🍄', fijo: { tam: 640, res: 513 }, bioma: 'templado',
    desc: 'Nivel de plataformas por el propio terreno: del valle a la cumbre por una cresta, con escalones, grietas que saltar, pilares de roca, una pared con repisas y abismos que se cruzan con plataformas flotantes. Cada semilla da un nivel comprobado: se puede pasar con el salto previsto.',
    aplicar(esc, rng, opts) {
      opts = opts || {};
      const estiloBioma = ESTILO_BIOMA_PLAT[esc.terreno.bioma] || ESTILO_BIOMA_PLAT.templado;
      // Se genera y se comprueba; si algo no se puede pasar, se rehace con otra variante (misma semilla, mismo resultado siempre)
      let nivel = null, problemas = [], intento = 0;
      for (; intento < 12; intento++) {
        esc.elementos = []; esc.caminos = []; esc.terreno.materiales.fill(0);
        if (opts.entorno) {
          esc.terreno.gen.semilla = (opts.semilla || 1) + intento * 97;
          esc.terreno.agua = { activa: false, nivel: 0, color: null };
          esc.terreno.bordes = opts.entorno === 'islas' ? 'infinito' : 'finito';
        }
        if (opts.entorno === 'islas') {
          generarTerreno(esc, { tipo: 'archipielago', escala: 185, altura: 12, octavas: 5, base: -8 });
        } else {
          generarTerreno(esc, { tipo: 'colinas', escala: 260, altura: 10, octavas: 4 });
        }
        nivel = nivelPlataformas(esc, rng, opts);
        decorarValle(esc, rng, nivel, opts);                  // montañas, islas, cañón, lagos, río y pueblo
        if (opts.entorno === 'islas') {
          let minRutaH = Infinity;
          for (const tr of nivel.tramos) minRutaH = Math.min(minRutaH, tr.h0, tr.h1);
          esc.terreno.agua = {
            activa: true,
            nivel: Math.round((minRutaH - 7.5) * 10) / 10,
            color: esc.terreno.bioma === 'volcanico' ? '#e85a1c' : null
          };
        }
        problemas = comprobarNivelPlataformas(esc, nivel);
        if (!problemas.length) break;
      }
      decorarRutaViva(esc, nivel, opts);
      poblarPeligrosYCriaturas(esc, nivel, opts);
      esc.terreno.hierbaAuto = opts.hierbaAuto != null ? opts.hierbaAuto : estiloBioma.hierba;
      esc.terreno.cotaNieve = estiloBioma.cotaNieve;
      if (opts.hora != null) esc.ambiente.hora = opts.hora;
      if (opts.niebla != null) esc.ambiente.niebla = opts.niebla;
      if (opts.cieloDinamico || opts.santuarioMundos) {
        esc.ambiente.cieloDinamico = true;
        esc.ambiente.nubes = opts.nubes != null ? opts.nubes : 0.48;
      }
      // Resumen ligero de la ruta para cámara inteligente y pruebas automáticas de física
      const ejeResumen = [];
      for (let i = 0; i < nivel.eje.length; i += 2) {
        const q = nivel.eje[i];
        ejeResumen.push({ s: q.s, x: Math.round(q.x * 100) / 100, z: Math.round(q.z * 100) / 100, tx: Math.round(q.tx * 1000) / 1000, tz: Math.round(q.tz * 1000) / 1000 });
      }
      const ult = nivel.eje[nivel.eje.length - 1];
      if (ult && ejeResumen[ejeResumen.length - 1]?.s !== ult.s) {
        ejeResumen.push({ s: ult.s, x: Math.round(ult.x * 100) / 100, z: Math.round(ult.z * 100) / 100, tx: Math.round(ult.tx * 1000) / 1000, tz: Math.round(ult.tz * 1000) / 1000 });
      }
      const tramosResumen = nivel.tramos.map(tr => ({
        tipo: tr.tipo,
        modo: tr.modo || undefined,
        modoAldea: tr.modoAldea || undefined,
        ladoAldea: tr.ladoAldea || undefined,
        rutaPrincipal: tr.rutaPrincipal ? tr.rutaPrincipal.map(wp => ({
          id: wp.el ? wp.el.id : undefined,
          s: Math.round(wp.s * 100) / 100,
          lat: Math.round(wp.lat * 100) / 100,
          h: Math.round(wp.h * 100) / 100,
          ancho: wp.ancho,
          largoS: wp.largoS,
          movil: !!wp.movil
        })) : undefined,
        s0: Math.round(tr.s0 * 100) / 100,
        s1: Math.round(tr.s1 * 100) / 100,
        uRampa: tr.uRampa != null ? Math.round(tr.uRampa * 100) / 100 : undefined,
        h0: Math.round(tr.h0 * 100) / 100,
        h1: Math.round(tr.h1 * 100) / 100,
        baja: tr.baja != null ? Math.round(tr.baja * 100) / 100 : undefined,
        ladoCascada: tr.ladoCascada || undefined,
        nivelAgua: tr.nivelAgua != null ? Math.round(tr.nivelAgua * 100) / 100 : undefined,
        obstaculos: tr.obstaculos || undefined,
        cortes: tr.cortes ? tr.cortes.map(c => ({ sWall: c.sWall, alto: c.alto })) : undefined,
        pi: tr.pi ? tr.pi.map(pi => ({ s: pi.s, r: pi.r, lat: pi.lat, y: pi.y })) : undefined,
        pl: tr.pl ? tr.pl.map(pl => ({
          s: pl.s, lat: pl.lat, y: pl.y, tam: pl.tam,
          ancho: pl.ancho, largoS: pl.largoS, estilo: pl.estilo,
          rebote: pl.rebote, movil: pl.movil, balancin: pl.balancin, fragil: pl.fragil, ruta: pl.ruta
        })) : undefined,
        pd: tr.pd ? tr.pd.map(pd => ({ s: pd.s, lat: pd.lat, y: pd.y, tam: pd.tam })) : undefined,
        repisas: tr.repisasDetalle || undefined
      }));
      const platResumen = nivel.plataformas.map(pl => ({
        id: pl.el.id, s: pl.s, lat: pl.lat, h: pl.h, tam: pl.tam, ancho: pl.ancho, largoS: pl.largoS,
        movil: pl.movil || undefined, balancin: pl.balancin || undefined, fragil: !!pl.fragil, rebote: pl.rebote || undefined, ruta: pl.ruta || undefined,
        tipoTramo: pl.tramo.tipo
      }));
      // lo que el juego necesita saber del nivel
      esc.juego = { tipo: 'plataformas', salto: Object.assign({}, SALTO), saltoTrampolin: Object.assign({}, SALTO_TRAMPOLIN),
        jugable: !problemas.length, intentos: intento + 1, problemas,
        trazado: opts.trazado || 'clasico', entorno: opts.entorno || 'valle',
        recorrido: Math.round(nivel.total), desnivel: Math.round(nivel.tramos[nivel.tramos.length - 1].h1 - nivel.tramos[0].h0),
        ancho: nivel.ancho, eje: ejeResumen, tramos: tramosResumen, plataformas: platResumen,
        toboganes: tramosResumen.filter(t => t.tipo === 'tobogan' || t.tipo === 'tobogan_agua').map(t => ({
          tipo: t.tipo, s0: t.s0, s1: t.s1, uRampa: t.uRampa, h0: t.h0, h1: t.h1, baja: t.baja
        })),
        toboganesAgua: tramosResumen.filter(t => t.tipo === 'tobogan_agua').map(t => ({ s0: t.s0, s1: t.s1, uRampa: t.uRampa, h0: t.h0, h1: t.h1 })),
        corrientesTermicas: esc.elementos.filter(e => e.tipo === 'corriente_termica').map(e => ({ id: e.id, x: e.x, z: e.z })),
        tirolinas: esc.elementos.filter(e => e.tipo === 'tirolina').map(e => ({ id: e.id, x: e.x, z: e.z })),
        llavesCofre: esc.elementos.filter(e => e.tipo === 'llave_cofre').map(e => ({ id: e.id, grupoId: e.props.grupoId })),
        cofresTesoro: esc.elementos.filter(e => e.tipo === 'cofre_tesoro').map(e => ({ id: e.id, grupoId: e.props.grupoId })),
        potenciadores: esc.elementos.filter(e => e.tipo === 'potenciador').map(e => ({ id: e.id, poder: e.props.poder })),
        obstaculos: esc.elementos.filter(e => e.tipo === 'obstaculo').map(e => ({ id: e.id, subtipo: e.props.subtipo })),
        arosTiempo: esc.elementos.filter(e => e.tipo === 'aro_tiempo').map(e => ({ id: e.id, segundos: e.props.segundos })),
        estrellasAldea: esc.elementos.filter(e => e.tipo === 'estrella_aldea').map(e => ({ id: e.id, aldeaId: e.props.aldeaId, orden: e.props.orden })),
        gemasSecretas: esc.elementos.filter(e => e.tipo === 'gema_secreta').map(e => ({ id: e.id, x: e.x, z: e.z })),
        medallonesEstrella: esc.elementos.filter(e => e.tipo === 'medallon_estrella').map(e => ({ id: e.id, indice: e.props.indice, x: e.x, z: e.z })),
        criaturas: esc.elementos.filter(e => e.tipo === 'criatura_patrulla').map(e => ({ id: e.id, especie: e.props.especie, habilidad: e.props.habilidad })),
        mecanismos: esc.elementos.filter(e => e.tipo === 'mecanismo').map(e => ({ id: e.id, variante: e.props.variante, efecto: e.props.efecto })),
        jefe: esc.elementos.filter(e => e.tipo === 'jefe_bioma').map(e => ({ id: e.id, especie: e.props.especie, nombre: e.nombre || e.props.nombre, vidaMax: e.props.vidaMax }))[0] || null,
        peligros: esc.elementos.filter(e => e.tipo === 'roca_rodante' || e.tipo === 'pendulo' || e.tipo === 'geiser' || e.tipo === 'trampa_pinchos' || e.tipo === 'rastrillo_castillo').map(e => ({ id: e.id, tipo: e.tipo })) };
    } });

  registrarPlantilla({ id: 'fase_artesanal', nombre: 'Fase artesanal', icono: '⚒', fijo: { tam: 640, res: 513 }, bioma: 'templado',
    aplicar(esc, _rng, opts) {
      opts = opts || {};
      const ss = (a, b, v) => {
        const u = clamp((v - a) / (b - a || 1), 0, 1);
        return u * u * (3 - 2 * u);
      };
      const t = esc.terreno, r = t.res, m = t.tam / 2, p = paso(esc);
      t.agua = { activa: true, nivel: 3.5, color: null };
      t.rocaPared = 'auto';

      const alturaCorredor = z => {
        // Meseta salida + cueva + mirador (-118..-44) -> foso puente (-44..-20) -> meseta puente (-20..-8.5)
        // -> cañón arco roca (-8.5..+8.5) -> meseta portal (+8.5..+23.5) -> salto escalones (+23.5..+34.5)
        // -> meseta molino y cañón (+34.5..+48) -> gran abismo (+48..+86.5) -> santuario meta (+86.5..+114)
        let h = 14.0;
        if (z < -118) h = lerp(14.0, 26.0, ss(-118, -142, z));
        else if (z <= -44) h = 14.0;
        else if (z <= -20) h = 14.0 - 13.0 * ss(-44, -40.5, z) * (1 - ss(-23.5, -20, z));
        else if (z <= -8.5) h = 14.0;
        else if (z <= 8.5) h = 14.0 - 13.0 * ss(-8.5, -5.5, z) * (1 - ss(5.5, 8.5, z));
        else if (z <= 23.5) h = 14.0;
        else if (z <= 34.5) h = 14.0 - 8.5 * ss(23.5, 26.0, z) * (1 - ss(31.5, 34.5, z)) + 7.0 * ss(31.5, 34.5, z);
        else if (z <= 48) h = 21.0;
        else if (z <= 86.5) h = 21.0 - 20.0 * ss(48, 52, z) * (1 - ss(82.5, 86.5, z)) + 1.0 * ss(82.5, 86.5, z);
        else if (z <= 114) h = 22.0;
        else h = lerp(22.0, 32.0, ss(114, 140, z));
        return h;
      };

      const esZonaFoso = z => (z > -43.5 && z < -20.5) || (z > -8.0 && z < 8.0) || (z > 48.5 && z < 86.0);

      for (let j = 0; j < r; j++) {
        const z = -m + j * p;
        const hCent = alturaCorredor(z);
        const foso = esZonaFoso(z);
        for (let i = 0; i < r; i++) {
          const x = -m + i * p;
          const ax = Math.abs(x);
          let h = hCent;

          if (ax > 7.8) {
            const kLat = ss(7.8, 16.5, ax);
            if (z >= -92 && z <= -50) {
              // Macizo montañoso abrazando ambos lados de la cueva sin entrar en la bóveda (|x| <= 7.8 queda limpio)
              const envZ = ss(-92, -84, z) * (1 - ss(-58, -50, z));
              h = lerp(hCent, 28.0 + 3.5 * Math.sin(z * 0.11), kLat * envZ);
            } else if (x > 9.8 && z >= -46 && z <= -18) {
              // Farallón izquierdo-frontal de la cascada real (x = 14.5, z = -32)
              const kDer = ss(9.8, 15.0, x) * ss(-46, -39, z) * (1 - ss(-25, -18, z));
              h = lerp(h, 27.5, kDer);
            } else if (x < -11.5 && z >= 52 && z <= 82) {
              // Farallón izquierdo de la segunda cascada en el gran abismo
              const kIzq = ss(11.5, 17.5, -x) * ss(52, 59, z) * (1 - ss(75, 82, z));
              h = lerp(h, 28.0, kIzq);
            } else if (foso) {
              h = lerp(hCent, 1.2 + Math.max(0, ax - 18) * 0.45, kLat);
            } else {
              h = lerp(hCent, Math.max(2.0, hCent - 4.5 * ss(8.5, 18.0, ax)), kLat * 0.85);
            }
          }

          // Relieve alpino exterior lejano totalmente determinista
          if (ax > 26 || Math.abs(z) > 125) {
            const distBorde = Math.max(Math.max(0, ax - 26), Math.max(0, Math.abs(z) - 125));
            const kExt = ss(0, 34, distBorde);
            const crestas = 22.0 + 18.0 * Math.pow(Math.sin(x * 0.025 + z * 0.018), 2)
              + 10.0 * Math.cos(x * 0.042 - z * 0.031);
            h = lerp(h, crestas, kExt);
          }

          t.alturas[j * r + i] = Math.round(h * 1000) / 1000;
        }
      }
      olvidarRango(esc);

      const estiloBioma = ESTILO_BIOMA_PLAT[t.bioma] || ESTILO_BIOMA_PLAT.templado;
      t.hierbaAuto = styleVal(opts.hierbaAuto, estiloBioma.hierba);
      function styleVal(v, d) { return v != null ? v : d; }
      t.cotaNieve = estiloBioma.cotaNieve;
      for (let j = 0; j < r; j++) {
        const zM = -m + j * p;
        for (let i = 0; i < r; i++) {
          const xM = -m + i * p;
          if (Math.abs(xM) <= 6.8 && zM >= -88.5 && zM <= -52.5) {
            t.materiales[j * r + i] = 4;
            t.vegetacion[j * r + i] = VEG_NADA;
          } else {
            t.materiales[j * r + i] = materialAuto(esc, i, j, rangoCache(esc));
          }
        }
      }

      esc.ambiente.hora = opts.hora != null ? opts.hora : 16.4;
      esc.ambiente.niebla = opts.niebla != null ? opts.niebla : 0.22;
      esc.ambiente.cieloDinamico = true;
      esc.ambiente.nubes = opts.nubes != null ? opts.nubes : 0.44;

      const ponerAbs = (tipo, x, z, hAbs, props, rotY = 0, nombre = '') => {
        const el = crearElemento(esc, tipo, x, z, props);
        el.y = Math.round((hAbs - alturaEn(esc, x, z)) * 1000) / 1000;
        el.rotY = rotY;
        if (nombre) el.nombre = nombre;
        return el;
      };
      const addCamino = pts => crearCamino(esc, {
        tipo: 'tierra',
        ancho: 4.4,
        puntos: pts.map(pt => ({ x: pt[0], z: pt[1] }))
      });

      // Tramos de camino de tierra en las mesetas sólidas (sin invadir foso/cueva)
      addCamino([[0, -108], [0, -87]]);
      addCamino([[0, -53], [0, -45]]);
      addCamino([[0, -19], [0, -9]]);
      addCamino([[0, 9], [0, 22]]);
      addCamino([[0, 35.5], [0, 46]]);
      addCamino([[0, 89], [0, 106]]);

      // 1) Plaza de Salida + Puerta Monumental de Durin + Cueva Real Abovedada (z = -107 .. -54)
      ponerAbs('inicio', 0, -107, 14.0, {}, 0);
      ponerAbs('hoguera', -5.4, -102, 14.0, { estilo: 'campamento', tam: 1.25, intensidad: 0, semilla: 11 }, 0);
      ponerAbs('hoguera', 5.4, -102, 14.0, { estilo: 'campamento', tam: 1.25, intensidad: 0, semilla: 12 }, 0);
      ponerAbs('puerta_monumental', 0, -90, 14.0, {
        estilo: 'durin', ancho: 8.6, alto: 9.8, grosor: 2.2,
        modoApertura: 'cercania', abierta: false, velocidad: 1.5, runasBrillo: 1.85, antorchas: false, semilla: 17
      }, 180, 'Puerta de Durin');
      ponerAbs('cueva_real', 0, -86, 14.0, {
        ancho: 10.4, alto: 7.8, fondo: 32, tunel: true,
        perfilBoveda: 'moria', iluminacion: 'cristales', suelo: 'piedra', semilla: 23
      }, 180);

      // Cristales, plataforma central, Medallón #1 y monedas dentro de la cueva real
      ponerAbs('cristal_magico', -3.8, -76, 14.0, { color: 'mithril', tam: 1.45, cantidad: 7, brillo: 1.8, alcance: 18, semilla: 24 }, 20);
      ponerAbs('cristal_magico', 3.8, -64, 14.0, { color: 'amatista', tam: 1.45, cantidad: 7, brillo: 1.8, alcance: 18, semilla: 25 }, -25);
      ponerAbs('plataforma', 0, -70, 14.0, { ancho: 3.4, fondo: 3.4, grosor: 1.35, estilo: 'piedra', forma: 'caja' }, 0);
      ponerAbs('medallon_estrella', 0, -70, 15.45, { indice: 1, tam: 1.0 }, 0);
      for (const zMon of [-99, -95, -82, -78, -62, -58]) {
        ponerAbs('moneda', 0, zMon, 14.2, {}, 0);
      }

      // 2) Salida de cueva + Checkpoint #1 + Puente Colgante Real + Cascada 22m
      ponerAbs('pendulo', 0, -51, 14.0, { altoPivote: 6.2, largoBrazo: 5.0, radioMaza: 0.78, angMax: 0.65, vel: 1.7, fase: 0.4 }, 0);
      ponerAbs('checkpoint', 0, -47.5, 14.0, { ancho: 9.2, alto: 4.8, orden: 1 }, 0);
      ponerAbs('potenciador', -2.4, -46.5, 14.0, { poder: 'escudo' }, 0);

      ponerAbs('cascada', 14.5, -32, 3.0, {
        ancho: 8.2, alto: 23.0, salto: 4.0, estiloAgua: 'cristalina',
        bruma: 0.92, rocas: true, poza: true, semilla: 31
      }, -90);
      ponerAbs('puente_colgante_real', 0, -32, 14.0, {
        estilo: 'cuerda', ancho: 4.4, largo: 24, flecha: 1.5,
        antorchas: false, balanceo: true, semilla: 37
      }, 0);
      // Monedas y aro siguiendo la curva parabólica de puente_colgante_real (y = 14 - 4*1.5*u*(1-u))
      for (const zP of [-40, -36, -32, -28, -24]) {
        const uP = (zP - (-44)) / 24;
        const yP = 14.0 - 4 * 1.5 * uP * (1 - uP) + 0.35;
        ponerAbs('moneda', 0, zP, yP, {}, 0);
      }
      ponerAbs('aro_tiempo', 0, -32, 13.8, { radio: 2.3, segundos: 5 }, 0);

      // 3) Terraza intermedia + Checkpoint #2 + Criatura + Arco de Roca Transitable por Encima
      ponerAbs('checkpoint', 0, -17.0, 14.0, { ancho: 9.2, alto: 4.8, orden: 2 }, 0);
      ponerAbs('criatura_patrulla', 0, -12.0, 14.0, {
        especie: 'slime', amp: 2.6, vel: 2.2, fase: 0.2, radio: 0.62, ejeLocal: 'x', habilidad: 'embestidor'
      }, 0);

      ponerAbs('arco_roca', 0, 0, 12.2, {
        vano: 14, alto: 4.2, grosor: 5.4, espesor: 1.4, transitableEncima: true, semilla: 43
      }, 90);
      // Cima del arco (alto+espesor = 5.6 => 12.2 + 5.6 = 17.8) + monedas siguiendo la curvatura
      for (const zA of [-5.2, -2.6, 2.6, 5.2]) {
        const sA = Math.min(1, Math.abs(zA) / 9.52);
        const yA = 12.2 + 5.6 * Math.pow(Math.max(0, 1 - sA * sA), 0.72) + 0.45;
        ponerAbs('moneda', 0, zA, yA, {}, 0);
      }
      ponerAbs('medallon_estrella', 0, 0, 18.0, { indice: 2, tam: 1.0 }, 0);
      ponerAbs('aro_tiempo', 0, 0, 19.2, { radio: 2.3, segundos: 5 }, 0);

      // 4) Cofre del Tesoro Real + Péndulo lateral + Portal Mágico Real (con escalones alternativos)
      ponerAbs('pendulo', 4.6, 14.2, 13.4, { altoPivote: 6.2, largoBrazo: 4.8, radioMaza: 0.72, angMax: 0.62, vel: 1.85, fase: 1.8 }, 90);
      ponerAbs('plataforma', 4.6, 14.2, 13.4, { ancho: 3.4, fondo: 3.4, grosor: 1.0, estilo: 'piedra', forma: 'caja' }, 0);
      ponerAbs('plataforma', 7.4, 17.5, 13.6, { ancho: 4.4, fondo: 4.4, grosor: 1.0, estilo: 'piedra', forma: 'caja' }, 0);
      ponerAbs('cofre_real', 7.4, 18.2, 14.6, { estilo: 'real', tam: 1.35, botin: 'oro', monedas: 10, sinLlave: true, grupoId: 'artesanal', semilla: 49 }, -38);

      ponerAbs('portal_magico', 0, 21.5, 14.0, {
        estilo: 'arcano', ancho: 3.8, alto: 5.6, destX: 0, destY: 21.3, destZ: 36.5, semilla: 53
      }, 180, 'Portal al Mirador');
      ponerAbs('portal_magico', 0, 36.5, 21.0, {
        estilo: 'feerico', ancho: 3.8, alto: 5.6, semilla: 54
      }, 0, 'Portal de Llegada');
      // Ruta alternativa a pie con escalones de piedra bordeando el cortado
      ponerAbs('plataforma', -4.4, 25.4, 14.6, { ancho: 3.8, fondo: 3.4, grosor: 1.0, estilo: 'piedra', forma: 'caja' }, 0);
      ponerAbs('plataforma', -4.4, 28.9, 16.8, { ancho: 3.8, fondo: 3.4, grosor: 1.0, estilo: 'piedra', forma: 'caja' }, 0);
      ponerAbs('plataforma', -4.4, 32.4, 19.0, { ancho: 3.8, fondo: 3.4, grosor: 1.0, estilo: 'piedra', forma: 'caja' }, 0);

      // 5) Meseta del Molino + Checkpoint #3 + Cañón de Largo Alcance sobre Gran Abismo
      ponerAbs('checkpoint', 0, 40.0, 21.0, { ancho: 9.2, alto: 4.8, orden: 3 }, 0);
      ponerAbs('molino', -12.5, 42.0, 21.0, { estilo: 'viento', alto: 13.5, radioAspas: 5.8, velocidad: 1.0, semilla: 59 }, 48);
      ponerAbs('potenciador', 2.4, 41.0, 21.0, { poder: 'turbo' }, 0);
      ponerAbs('criatura_patrulla', 0, 42.6, 21.0, {
        especie: 'escarabajo', amp: 2.5, vel: 2.4, fase: 1.1, radio: 0.64, ejeLocal: 'x', habilidad: 'pinchudo'
      }, 0);
      ponerAbs('aro_tiempo', 0, 43.2, 22.1, { radio: 2.3, segundos: 5 }, 0);
      ponerAbs('canon_lanzador', 0, 45.2, 21.0, {
        dx: 0, dy: 1.0, dz: 44.8, duracion: 1.95, alturaArco: 12.5, enRutaPrincipal: true
      }, 0);

      // Gran arco escenográfico y segunda cascada atravesados en vuelo por el cañón
      ponerAbs('arco_roca', 0, 67.5, 11.5, {
        vano: 26, alto: 16.5, grosor: 4.2, espesor: 2.4, transitableEncima: false, semilla: 61
      }, 0);
      ponerAbs('cascada', -18.0, 67.0, 3.2, {
        ancho: 8.6, alto: 24.0, salto: 4.2, estiloAgua: 'cristalina',
        bruma: 0.92, rocas: true, poza: true, semilla: 63
      }, 90);
      ponerAbs('fauna', 0, 67.0, 22.0, { especie: 'pajaros', cantidad: 16, radio: 30, altura: 6, velocidad: 1.0, semilla: 65 }, 0);

      // 6) Isla del Santuario Final + Medallón #3 + Ruinas + Monolitos + Meta
      ponerAbs('plataforma', -6.6, 95.0, 21.4, { ancho: 4.2, fondo: 4.2, grosor: 1.0, estilo: 'piedra', forma: 'caja' }, 0);
      ponerAbs('medallon_estrella', -6.6, 95.0, 22.6, { indice: 3, tam: 1.0 }, 0);
      ponerAbs('cristal_magico', -8.8, 97.5, 22.0, { color: 'esmeralda', tam: 1.65, cantidad: 8, brillo: 1.7, alcance: 20, semilla: 71 }, 25);
      ponerAbs('ruina', 13.0, 96.0, 22.0, { estilo: 'arco_roto', ancho: 11, alto: 8.5, musgo: 0.95, hiedra: true, escombros: true, semilla: 73 }, -42);
      ponerAbs('monolito', -6.5, 100.5, 22.0, { estilo: 'obelisco_runico', tam: 1.4, colorRunas: '#4ae6ff', musgo: 0.8, luz: false, semilla: 75 }, 22);
      ponerAbs('monolito', 6.5, 100.5, 22.0, { estilo: 'obelisco_runico', tam: 1.4, colorRunas: '#a78bfa', musgo: 0.8, luz: false, semilla: 76 }, -22);
      ponerAbs('hoguera', 5.8, 98.5, 22.0, { estilo: 'brasero_piedra', tam: 1.3, intensidad: 0, semilla: 77 }, 0);
      ponerAbs('aro_tiempo', 0, 95.0, 23.1, { radio: 2.3, segundos: 5 }, 0);
      for (const zFin of [91.5, 94.5, 97.5, 100.5]) {
        ponerAbs('moneda', 0, zFin, 22.2, {}, 0);
      }
      ponerAbs('meta', 0, 104.5, 22.0, { ancho: 12, alto: 6 }, 0);

      // Arboleda 100% EZ-Tree PBR + aldeanos + mobiliario artesanal (sin árboles low-poly)
      const arbolesEz = [
        [-11.5, -101, 'cerezo', 11.5, 81],
        [11.5, -99, 'roble_real', 12.0, 82],
        [-12.5, -46, 'abedul_real', 11.5, 83],
        [12.5, 13, 'arce_rojo', 11.0, 84],
        [-14.5, 95, 'cerezo', 12.2, 85],
        [14.5, 98, 'roble_real', 11.8, 86]
      ];
      for (const [ax, az, preset, altoEz, seedEz] of arbolesEz) {
        ponerAbs('arbol_ez', ax, az, alturaEn(esc, ax, az) - 0.15, { preset, alto: altoEz, seed: seedEz }, seedEz * 17);
      }
      for (const [nx, nz, varNpc, rotN, gesto] of [
        [-5.2, -104.5, 0, 125, 'saludar'],
        [5.2, -104.5, 1, -125, 'reposo'],
        [-5.2, -15.5, 2, 110, 'saludar'],
        [5.2, 101.5, 3, -135, 'animar']
      ]) {
        ponerAbs('aldeano_npc', nx, nz, alturaEn(esc, nx, nz) + 0.02, { variante: varNpc, gesto, alto: 1.72 }, rotN);
      }
      for (const [pz, pLat, pTipo, pRot] of [
        [-105, -6.4, 'farol', 90], [-105, 6.4, 'farol', -90],
        [-97, -6.6, 'valla', 0], [-97, 6.6, 'valla', 0],
        [-93, -6.6, 'banco', 90], [-93, 6.6, 'barril', -18],
        [-50, -6.4, 'farol', 90], [-50, 6.4, 'farol', -90],
        [-16, -6.4, 'farol', 90], [-16, 6.4, 'farol', -90],
        [12, -6.4, 'valla', 0], [12, 6.4, 'valla', 0],
        [96, -6.4, 'farol', 90], [96, 6.4, 'farol', -90]
      ]) {
        ponerAbs('pieza_pueblo', pLat, pz, alturaEn(esc, pLat, pz) - 0.03, { pieza: pTipo, escala: 1.0, alinearRuta: true }, pRot);
      }

      // Eje y tramos deterministas (s = 0 en z = -110 hasta s = 218 en z = +108)
      const ejeResumen = [];
      for (let s = 0; s <= 218; s += 2) {
        ejeResumen.push({ s, x: 0, z: -110 + s, tx: 0, tz: 1 });
      }
      const tramosResumen = [
        { tipo: 'llano', s0: 0, s1: 24, h0: 14, h1: 14, inicio: true },
        { tipo: 'cueva', s0: 24, s1: 56, h0: 14, h1: 14 },
        { tipo: 'llano', s0: 56, s1: 66, h0: 14, h1: 14, control: true },
        { tipo: 'abismo', s0: 66, s1: 90, h0: 14, h1: 14 },
        { tipo: 'llano', s0: 90, s1: 101.5, h0: 14, h1: 14, control: true },
        { tipo: 'abismo', s0: 101.5, s1: 118.5, h0: 14, h1: 14 },
        { tipo: 'llano', s0: 118.5, s1: 134, h0: 14, h1: 14 },
        { tipo: 'muro', s0: 134, s1: 144, h0: 14, h1: 21 },
        { tipo: 'llano', s0: 144, s1: 158, h0: 21, h1: 21, control: true },
        { tipo: 'salto_canon', s0: 158, s1: 196, h0: 21, h1: 22 },
        { tipo: 'llano', s0: 196, s1: 218, h0: 22, h1: 22, meta: true }
      ];
      const platResumen = esc.elementos.filter(e => e.tipo === 'plataforma').map(el => ({
        id: el.id,
        s: Math.round((el.z + 110) * 100) / 100,
        lat: Math.round(el.x * 100) / 100,
        h: Math.round((alturaEn(esc, el.x, el.z) + el.y + (el.props.grosor || 1)) * 100) / 100,
        tam: el.props.ancho || 3.4,
        ancho: el.props.ancho || 3.4,
        largoS: el.props.fondo || 3.4
      }));

      esc.juego = {
        tipo: 'plataformas',
        salto: Object.assign({}, SALTO),
        saltoTrampolin: Object.assign({}, SALTO_TRAMPOLIN),
        jugable: true,
        intentos: 1,
        problemas: [],
        trazado: 'artesanal',
        entorno: 'valle',
        recorrido: 218,
        desnivel: 8,
        ancho: 8.6,
        eje: ejeResumen,
        tramos: tramosResumen,
        plataformas: platResumen,
        toboganes: [],
        toboganesAgua: [],
        corrientesTermicas: [],
        tirolinas: [],
        llavesCofre: [],
        cofresTesoro: esc.elementos.filter(e => e.tipo === 'cofre_real').map(e => ({ id: e.id, grupoId: e.props.grupoId })),
        potenciadores: esc.elementos.filter(e => e.tipo === 'potenciador').map(e => ({ id: e.id, poder: e.props.poder })),
        obstaculos: [],
        arosTiempo: esc.elementos.filter(e => e.tipo === 'aro_tiempo').map(e => ({ id: e.id, segundos: e.props.segundos })),
        estrellasAldea: [],
        gemasSecretas: [],
        medallonesEstrella: esc.elementos.filter(e => e.tipo === 'medallon_estrella').map(e => ({ id: e.id, indice: e.props.indice, x: e.x, z: e.z })),
        criaturas: esc.elementos.filter(e => e.tipo === 'criatura_patrulla').map(e => ({ id: e.id, especie: e.props.especie, habilidad: e.props.habilidad })),
        mecanismos: [],
        jefe: null,
        peligros: esc.elementos.filter(e => e.tipo === 'pendulo').map(e => ({ id: e.id, tipo: e.tipo }))
      };
    } });

  // Distribuye criaturas con habilidades variadas (embestidor, pinchudo, artillero, saltador) y peligros dinámicos
  // (rocas con cueva y sumidero, trampas de pinchos, péndulos y géiseres burbujeantes) con semilla independiente.
  function poblarPeligrosYCriaturas(esc, nivel, opts) {
    opts = opts || {};
    const eje = nivel.eje;
    if (!eje || eje.length < 6) return;
    const bioma = esc.terreno.bioma || 'templado';
    const dif = opts.dificultad != null ? clamp(opts.dificultad, 0, 1) : 0.55;
    const rngP = crearAzar((((opts.semilla || 1) * 2246822519) + 3266489917) >>> 0);

    // Elenco variado por bioma: especie icónica principal + compañeros con distintas skills
    const elencoBioma = bioma === 'volcanico'
      ? [['magma', 'artillero'], ['escarabajo', 'embestidor'], ['yeti', 'saltador'], ['erizo', 'pinchudo']]
      : bioma === 'aurora'
        ? [['yeti', 'saltador'], ['magma', 'artillero'], ['erizo', 'pinchudo'], ['escarabajo', 'embestidor']]
        : bioma === 'tropical'
          ? [['escarabajo', 'embestidor'], ['setita', 'saltador'], ['erizo', 'pinchudo'], ['magma', 'artillero']]
        : bioma === 'medieval'
          ? [['jabali', 'embestidor'], ['erizo', 'pinchudo'], ['escarabajo', 'embestidor'], ['magma', 'artillero']]
        : bioma === 'marisma'
          ? [['setita', 'saltador'], ['escarabajo', 'embestidor'], ['erizo', 'pinchudo'], ['setita', 'artillero']]
        : bioma === 'nevado'
        ? [['yeti', 'saltador'], ['erizo', 'pinchudo'], ['escarabajo', 'embestidor'], ['magma', 'artillero']]
        : bioma === 'desierto'
          ? [['escarabajo', 'embestidor'], ['magma', 'artillero'], ['erizo', 'pinchudo'], ['jabali', 'embestidor']]
          : bioma === 'otono'
            ? [['erizo', 'pinchudo'], ['jabali', 'embestidor'], ['setita', 'artillero'], ['yeti', 'saltador']]
            : [['setita', 'embestidor'], ['jabali', 'embestidor'], ['erizo', 'pinchudo'], ['setita', 'saltador']];

    const en = s => {
      const sc = clamp(s, 0, eje.length - 1.001);
      const i = Math.min(eje.length - 2, Math.floor(sc)), f = sc - i, q = eje[i];
      return { x: q.x + q.tx * f, z: q.z + q.tz * f, tx: q.tx, tz: q.tz };
    };
    const aMundo = (s, lat) => { const q = en(s); return { x: q.x - q.tz * lat, z: q.z + q.tx * lat }; };
    const rotEn = s => { const q = en(s); return Math.round(Math.atan2(q.tx, q.tz) * 180 / Math.PI); };
    const ponerExacto = (el, hBaseAbs) => { el.y = hBaseAbs - alturaEn(esc, el.x, el.z); return el; };

    let totalCriaturas = 0;
    let totalPeligros = 0;

    const crearCriatura = (s, lat, hSuelo, amp = 2.2, ejeLocal = 'x', conMonedaAlta = true, forzarInicial = false) => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const hReal = hSuelo != null ? hSuelo : alturaEn(esc, rx, rz);
      const par = forzarInicial
        ? elencoBioma[0]
        : elencoBioma[totalCriaturas % elencoBioma.length];
      const especie = par[0];
      // En el primer encuentro de iniciación nunca activar púas superiores al instante para premiar el primer pisotón
      const habilidad = (forzarInicial && par[1] === 'pinchudo') ? 'embestidor' : par[1];
      const vel = Math.round(rngP.range(1.35, 1.75 + dif * 0.45) * 100) / 100;
      const el = ponerExacto(crearElemento(esc, 'criatura_patrulla', rx, rz, {
        especie,
        habilidad,
        radio: 0.62,
        alto: 1.05,
        amp: Math.round(amp * 100) / 100,
        vel,
        fase: forzarInicial ? 0.25 : Math.round(rngP.range(0, 6.2) * 100) / 100,
        ejeLocal
      }), hReal);
      el.rotY = rotEn(s);
      if (conMonedaAlta) {
        const mAlta = crearElemento(esc, 'moneda', rx, rz);
        ponerExacto(mAlta, hReal + 3.35);
      }
      totalCriaturas++;
      return el;
    };

    const crearRocaRodante = (sIni, sFin, lat) => {
      const qIni = aMundo(sIni, lat);
      const qFin = aMundo(sFin, lat);
      if (!dentro(esc, qIni.x, qIni.z)) return null;
      const sgDir = sFin < sIni ? -1 : 1;
      const rotBajada = rotEn(sIni) + (sgDir < 0 ? 180 : 0);

      // Boca de cueva emisora en lo alto de la cuesta y sumidero rocoso al pie
      const sCueva = sIni - sgDir * 0.85;
      const qCueva = aMundo(sCueva, lat);
      if (dentro(esc, qCueva.x, qCueva.z)) {
        const cx = Math.round(qCueva.x * 10) / 10, cz = Math.round(qCueva.z * 10) / 10;
        const cueva = ponerExacto(crearElemento(esc, 'cueva_roca', cx, cz, { radio: 1.48 }), alturaEn(esc, cx, cz) - 0.12);
        cueva.rotY = rotBajada;
      }
      if (dentro(esc, qFin.x, qFin.z)) {
        const zx = Math.round(qFin.x * 10) / 10, zz = Math.round(qFin.z * 10) / 10;
        const zanja = ponerExacto(crearElemento(esc, 'zanja_roca', zx, zz, { radio: 1.28 }), alturaEn(esc, zx, zz) - 0.06);
        zanja.rotY = rotBajada + 180;
      }

      const el = crearElemento(esc, 'roca_rodante', Math.round(qIni.x * 10) / 10, Math.round(qIni.z * 10) / 10, {
        sIni: Math.round(sIni * 10) / 10,
        sFin: Math.round(sFin * 10) / 10,
        lat: Math.round(lat * 100) / 100,
        radio: 0.96,
        vel: Math.round((6.2 + dif * 2.4) * 100) / 100,
        fase: Math.round(rngP.range(0, 1) * 100) / 100
      });
      el.rotY = rotBajada;
      totalPeligros++;
      return el;
    };

    const crearPinchos = (s, lat, hSuelo, fase = 0) => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const hReal = hSuelo != null ? hSuelo : alturaEn(esc, rx, rz);
      const el = ponerExacto(crearElemento(esc, 'trampa_pinchos', rx, rz, {
        ancho: 2.4,
        fondo: 2.4,
        periodo: Math.round((3.6 - dif * 0.65) * 100) / 100,
        fase: Math.round(fase * 100) / 100
      }), hReal);
      el.rotY = rotEn(s);
      totalPeligros++;
      return el;
    };

    const crearPendulo = (s, hSuelo, fase = 0) => {
      const q = en(s);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const hReal = hSuelo != null ? hSuelo : alturaEn(esc, rx, rz);
      const el = ponerExacto(crearElemento(esc, 'pendulo', rx, rz, {
        altoPivote: 6.0,
        largoBrazo: 5.05,
        radioMaza: 0.82,
        angMax: Math.round((0.64 + dif * 0.12) * 100) / 100,
        vel: Math.round((1.55 + dif * 0.45) * 100) / 100,
        fase: Math.round(fase * 100) / 100
      }), hReal);
      el.rotY = rotEn(s);
      totalPeligros++;
      return el;
    };

    const crearGeiser = (s, lat, hSuelo, fase = 0) => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const hReal = hSuelo != null ? hSuelo : alturaEn(esc, rx, rz);
      const el = ponerExacto(crearElemento(esc, 'geiser', rx, rz, {
        radio: 0.92,
        altoChorro: 3.5,
        periodo: Math.round((4.5 - dif * 0.8) * 100) / 100,
        fase: Math.round(fase * 100) / 100
      }), hReal);
      el.rotY = rotEn(s);
      totalPeligros++;
      return el;
    };

    let idxTramo = 0;
    for (const tr of nivel.tramos || []) {
      const largo = tr.s1 - tr.s0;
      idxTramo++;

      // Criatura inicial estilo 1-1 a 18,5 m de la salida en inicios largos para enseñar el pisotón
      if (tr.inicio && largo >= 20) {
        crearCriatura(tr.s0 + 18.5, 0, tr.h0, 2.3, 'x', true, true);
        continue;
      }

      if (tr.cumbre) {
        if (largo >= 18 && (dif >= 0.45 || totalPeligros < 2)) {
          crearPendulo(tr.s0 + 3.2, tr.h1, rngP.range(0, 3.14));
        }
        if (largo >= 20 && dif >= 0.62) {
          crearCriatura(tr.s0 + 8.5, 0, tr.h1, 2.3, 'x', true);
        }
        continue;
      }

      // Cuevas transitables: pinchos alternados en el suelo cavernoso, criatura subterránea y roca rodante si hay pendiente
      if (tr.tipo === 'cueva') {
        const hCueva = u => tr.h0 + (tr.sube || 0) * suave(clamp(u / Math.max(1, largo), 0, 1));
        const sgP = idxTramo % 2 === 0 ? 1 : -1;
        crearPinchos(tr.s0 + 9.2, sgP * 1.45, hCueva(9.2), idxTramo * 0.7);
        crearPinchos(tr.s0 + 20.8, -sgP * 1.45, hCueva(20.8), idxTramo * 0.7 + 1.4);
        crearCriatura(tr.s0 + 15.0, 0, hCueva(15.0), 2.1, 'x', true);
        if (tr.conRoca && tr.h1 > tr.h0 + 1.5) {
          crearRocaRodante(tr.s1 - 2.4, tr.s0 + 2.4, -sgP * 1.6);
        } else if (dif >= 0.6) {
          crearGeiser(tr.s0 + 24.5, sgP * 1.6, hCueva(24.5), idxTramo * 1.1);
        }
        continue;
      }

      // Cascadas: péndulo sobre el cruce húmedo y criatura guardiana en la orilla de salida
      if (tr.tipo === 'cascada') {
        if (dif >= 0.4) {
          crearPendulo(tr.s0 + largo * 0.48, tr.h0 + 0.35, idxTramo * 1.25);
        }
        const ladoC = tr.ladoCascada || 1;
        crearCriatura(tr.s1 - 1.2, -ladoC * 1.6, tr.h1, 1.35, 'x', true);
        continue;
      }

      // Cornisas estrechas y balancines: péndulos sincronizados y trampa de pinchos en la piedra de descanso
      if (tr.tipo === 'cornisa') {
        crearPendulo(tr.s0 + largo * 0.36, lerp(tr.h0, tr.h1, 0.36), idxTramo * 0.9);
        if (dif >= 0.55) {
          crearPendulo(tr.s0 + largo * 0.72, lerp(tr.h0, tr.h1, 0.72), idxTramo * 0.9 + 1.55);
        }
        const plDesc = (tr.pl || []).find(q => q.esDescanso);
        if (plDesc && dif >= 0.48) {
          crearPinchos(tr.s0 + plDesc.s, plDesc.lat, tr.h0 + plDesc.y, idxTramo * 1.3);
        }
        continue;
      }

      // Murallas almenadas: rastrillo móvil sobre adarve, ariete/péndulo en la brecha, pinchos y guardia
      if (tr.tipo === 'muralla') {
        const plRast = tr.pl && tr.pl[2];
        if (plRast) {
          const qR = aMundo(tr.s0 + plRast.s, plRast.lat);
          if (dentro(esc, qR.x, qR.z)) {
            const elR = ponerExacto(crearElemento(esc, 'rastrillo_castillo', Math.round(qR.x * 10) / 10, Math.round(qR.z * 10) / 10, {
              ancho: 4.4,
              alto: 5.2,
              periodo: Math.round((4.1 - dif * 0.6) * 100) / 100,
              fase: idxTramo * 0.7
            }), tr.h0 + plRast.y);
            elR.rotY = rotEn(tr.s0 + plRast.s);
            totalPeligros++;
          }
        }
        const plPuente = tr.pl && tr.pl[1];
        if (plPuente) {
          crearPendulo(tr.s0 + plPuente.s, tr.h0 + plPuente.y + 0.15, idxTramo * 1.15);
        }
        const plFinM = tr.pl && tr.pl[3];
        if (plFinM) {
          crearCriatura(tr.s0 + plFinM.s, plFinM.lat, tr.h0 + plFinM.y, 1.35, 'x', true);
          if (dif >= 0.52) crearPinchos(tr.s0 + plFinM.s, plFinM.lat, tr.h0 + plFinM.y, idxTramo * 0.9);
        }
        continue;
      }

      // Castillos: pinchos en el patio, guardia entre torreones y péndulo en la escalinata alta
      if (tr.tipo === 'castillo') {
        totalPeligros++; // cuenta el rastrillo principal colocado en el portón
        crearPinchos(tr.s0 + 22.0, -2.2, tr.h0, idxTramo * 0.9);
        crearCriatura(tr.s0 + 31.5, 2.0, tr.h0, 2.2, 'x', true);
        if (dif >= 0.5) {
          crearPendulo(tr.s0 + 39.0, tr.h0 + 1.2, idxTramo * 1.4);
        }
        continue;
      }

      // Rampas: rocas rodantes saliendo de su cueva en la cumbre y cayendo al sumidero + criatura
      if (tr.tipo === 'rampa' && largo >= 15) {
        if (tr.h1 > tr.h0 + 1.5) {
          const latR = (idxTramo % 2 === 0 ? 1 : -1) * 1.35;
          crearRocaRodante(tr.s1 - 2.2, tr.s0 + 2.2, latR);
          if (dif >= 0.50 && largo >= 20) {
            crearRocaRodante(tr.s1 - 2.2, tr.s0 + 2.2, -latR);
          }
        } else {
          crearPendulo(tr.s0 + largo * 0.5, (tr.h0 + tr.h1) * 0.5, idxTramo * 1.1);
        }
        if (largo >= 20) {
          const sCr = tr.s0 + largo * 0.48;
          crearCriatura(sCr, 0, lerp(tr.h0, tr.h1, 0.48), 2.2, 'x', true);
        }
        continue;
      }

      // Escalones amplios: criatura con habilidad sobre peldaño intermedio y géiser o pinchos
      if (tr.tipo === 'escalones' && tr.n >= 2) {
        const kEsc = Math.min(tr.n, 2);
        const sPel = tr.s0 + 1 + (kEsc - 0.45) * tr.huella;
        const hPel = tr.h0 + kEsc * tr.alto;
        crearCriatura(sPel, 0, hPel, 2.3, 'x', true);
        const sG = tr.s0 + 1 + (1 - 0.45) * tr.huella;
        const latG = (idxTramo % 2 ? 1 : -1) * 1.45;
        if (bioma === 'volcanico' || bioma === 'nevado' || idxTramo % 2 === 0) {
          crearGeiser(sG, latG, tr.h0 + tr.alto, idxTramo * 0.9);
        } else {
          crearPinchos(sG, latG, tr.h0 + tr.alto, idxTramo * 0.7);
        }
        if (dif >= 0.62 && tr.n >= 3) {
          crearPinchos(tr.s0 + 1 + (3 - 0.45) * tr.huella, -latG, tr.h0 + 3 * tr.alto, idxTramo * 1.2);
        }
        continue;
      }

      // Llanos normales sin punto de control: rotación entre péndulo, géiser burbujeante y trampa de pinchos + criatura
      if (tr.tipo === 'llano' && !tr.control) {
        if (largo >= 9) {
          const modP = idxTramo % 3;
          if (modP === 0) crearPendulo(tr.s0 + largo * 0.5, tr.h0, idxTramo * 1.3);
          else if (modP === 1) crearGeiser(tr.s0 + largo * 0.5, 0, tr.h0, idxTramo * 0.8);
          else crearPinchos(tr.s0 + largo * 0.5, 0, tr.h0, idxTramo * 0.95);
        }
        if (largo >= 13.5) {
          crearCriatura(tr.s0 + largo * 0.24, (idxTramo % 2 ? 1 : -1) * 1.8, tr.h0, 1.45, 'x', true);
        }
        continue;
      }

      // Toboganes en niveles intermedios/altos: pinchos en un lateral para forzar trazada en slalom
      if ((tr.tipo === 'tobogan' || tr.tipo === 'tobogan_agua') && dif >= 0.55) {
        const lSlide = tr.tipo === 'tobogan_agua' ? (tr.uRampa || 29) : largo;
        const hT = tr.h0 - (tr.baja || 10) * suave(0.54);
        crearPinchos(tr.s0 + lSlide * 0.54, (idxTramo % 2 ? 1 : -1) * 1.95, hT, idxTramo * 1.15);
        continue;
      }

      // Salida de puntos de control largos (a >= 4,6 m del arco de reaparición sc = s0 + largo/2)
      if (tr.tipo === 'llano' && tr.control && largo >= 11.5 && (dif >= 0.45 || totalPeligros < 2)) {
        const sBorde = tr.s1 - 1.3;
        const latB = (idxTramo % 2 ? 1 : -1) * 1.5;
        if (bioma === 'volcanico' || bioma === 'desierto') {
          crearGeiser(sBorde, latB, tr.h0, idxTramo * 1.2);
        } else if (idxTramo % 2 === 0) {
          crearPinchos(sBorde, latB, tr.h0, idxTramo * 0.85);
        } else {
          crearPendulo(sBorde, tr.h0, idxTramo * 1.4);
        }
      }

      // Dentro de los pueblos: erizo pinchudo patrullando en la plaza final (dejando libre lat = 0)
      if (tr.tipo === 'aldea') {
        const ladoA = tr.ladoAldea || 1;
        const qA = aMundo(tr.s1 - 12.5, 2.7 * ladoA);
        if (dentro(esc, qA.x, qA.z)) {
          const rxA = Math.round(qA.x * 10) / 10, rzA = Math.round(qA.z * 10) / 10;
          const elA = ponerExacto(crearElemento(esc, 'criatura_patrulla', rxA, rzA, {
            especie: 'erizo',
            habilidad: 'pinchudo',
            radio: 0.62,
            alto: 1.05,
            amp: 1.15,
            vel: 1.45,
            fase: 0.4,
            ejeLocal: 'x'
          }), tr.h1);
          elA.rotY = rotEn(tr.s1 - 12.5);
          ponerExacto(crearElemento(esc, 'moneda', rxA, rzA), tr.h1 + 3.35);
          totalCriaturas++;
        }
      }

      // En tramos de molinos: géiser lateral en el carril opuesto (-2,2) y pinchos en niveles intermedios/altos
      if (tr.tipo === 'molinos' && (bioma === 'volcanico' || bioma === 'nevado' || dif >= 0.48)) {
        crearGeiser(tr.s0 + largo * 0.5, -2.25, tr.h0, idxTramo * 1.1);
        if (dif >= 0.55) {
          crearPinchos(tr.s0 + largo * 0.32, 2.25, tr.h0, idxTramo * 0.75);
        }
      }
    }

    // Garantía mínima: toda fase cuenta al menos con 2 criaturas y 2 peligros dinámicos
    if (totalCriaturas < 2) {
      const trCand = (nivel.tramos || []).find(t => t.tipo === 'llano' && t.control && (t.s1 - t.s0) >= 11);
      if (trCand) crearCriatura(trCand.s1 - 1.4, 2.2, trCand.h0, 1.1, 'x', true);
    }
    if (totalPeligros < 2) {
      const trCand = (nivel.tramos || []).filter(t => t.tipo === 'llano' && t.control && (t.s1 - t.s0) >= 10);
      for (const tc of trCand) {
        if (totalPeligros >= 2) break;
        crearPendulo(tc.s1 - 1.2, tc.h0, totalPeligros * 1.5);
      }
    }
  }

  // Pobla los márgenes de la ruta, salidas, puntos de control, abismos, aldeas y cumbres
  // usando una semilla propia para mantener intacto el determinismo de las 20 fases de campaña.
  function decorarRutaViva(esc, nivel, opts) {
    opts = opts || {};
    const eje = nivel.eje;
    if (!eje || eje.length < 4) return;
    const ANCHO = nivel.ancho || 8;
    const bioma = esc.terreno.bioma || 'templado';
    const rngD = crearAzar((((opts.semilla || 1) * 2654435761) + 1013904223) >>> 0);
    const estiloBioma = ESTILO_BIOMA_PLAT[bioma] || ESTILO_BIOMA_PLAT.templado;
    const piedraBioma = bioma === 'volcanico' ? 'oscura'
      : bioma === 'desierto' ? 'ocre'
      : bioma === 'nevado' ? 'gris'
      : bioma === 'otono' ? 'estratos' : 'musgo';
    const variantesNpc = bioma === 'nevado' ? [2, 0]
      : bioma === 'desierto' ? [3, 1]
      : [0, 1, 3, 2];

    const en = s => {
      const sc = clamp(s, 0, eje.length - 1.001);
      const i = Math.min(eje.length - 2, Math.floor(sc)), f = sc - i, q = eje[i];
      return { x: q.x + q.tx * f, z: q.z + q.tz * f, tx: q.tx, tz: q.tz };
    };
    const aMundo = (s, lat) => { const q = en(s); return { x: q.x - q.tz * lat, z: q.z + q.tx * lat }; };
    const rotEn = s => { const q = en(s); return Math.round(Math.atan2(q.tx, q.tz) * 180 / Math.PI); };
    const ponerAbs = (el, hAbs) => { el.y = hAbs - alturaEn(esc, el.x, el.z); return el; };
    const ponerSobreSuelo = (el, hundir = 0.04) => { el.y = -hundir; return el; };

    const ponerPieza = (pieza, s, lat, hRef, rotExtra = 0, escala = 1, alinearRuta = false) => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const hS = alturaEn(esc, rx, rz);
      if (hRef != null && hS < hRef - 2.6) return null;
      const el = crearElemento(esc, 'pieza_pueblo', rx, rz, { pieza, escala, alinearRuta: !!alinearRuta });
      el.rotY = rotEn(s) + rotExtra;
      return ponerSobreSuelo(el, 0.04);
    };

    const ponerRoca = (s, lat, tam, forma, hAbs = null) => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const el = crearElemento(esc, 'roca', rx, rz, {
        tam: Math.round(tam * 10) / 10,
        forma: forma || 'variada',
        piedra: piedraBioma
      });
      el.rotY = rngD.int(0, 359);
      if (hAbs != null) return ponerAbs(el, hAbs);
      return ponerSobreSuelo(el, tam * 0.16);
    };

    const ponerAldeano = (s, lat, hRef, rotExtra = 0, gesto = 'reposo') => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const el = crearElemento(esc, 'aldeano_npc', rx, rz, {
        variante: rngD.pick(variantesNpc),
        gesto,
        alto: 1.72
      });
      el.rotY = rotEn(s) + rotExtra;
      if (hRef != null && Math.abs(alturaEn(esc, rx, rz) - hRef) < 1.8) return ponerSobreSuelo(el, 0.02);
      return hRef != null ? ponerAbs(el, hRef) : ponerSobreSuelo(el, 0.02);
    };

    const ponerArbolRuta = (s, lat, especie, alto, hRef = null) => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const hS = alturaEn(esc, rx, rz);
      if (hRef != null && hS < hRef - 4.0) return null;
      const arb = crearElemento(esc, 'arbol', rx, rz, {
        especie,
        alto: Math.round(alto * 10) / 10
      });
      arb.rotY = rngD.int(0, 359);
      arb.y = -0.15;
      return arb;
    };

    // 1. Carriles guía metálicos con balizas luminosas en todas las plataformas móviles
    for (const pl of nivel.plataformas || []) {
      if (!pl.movil || !(pl.movil.amp > 0)) continue;
      const grosor = (pl.el && pl.el.props && pl.el.props.grosor) || 1.0;
      const carril = crearElemento(esc, 'carril_movil', pl.el.x, pl.el.z, {
        ejeLocal: pl.movil.ejeLocal || 'x',
        amp: pl.movil.amp
      });
      carril.rotY = pl.el.rotY || 0;
      ponerAbs(carril, pl.h - grosor * 0.5);
    }

    const especiesRuta = (estiloBioma.especies || []).filter(e => e !== 'mixto');
    const huecosConAgujas = new Set(['abismo', 'pasarela', 'moviles', 'fragiles', 'bifurcacion', 'rio', 'cornisa', 'muralla']);
    const ponerAlmena = (s, lat, hRef, largoAlm = 6.2, conEstandarte = false) => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const hS = alturaEn(esc, rx, rz);
      if (hRef != null && hS < hRef - 3.2) return null;
      const el = crearElemento(esc, 'tramo_almena', rx, rz, { largo: largoAlm, alto: 1.15, conEstandarte: !!conEstandarte });
      el.rotY = rotEn(s);
      return ponerAbs(el, hRef != null ? hRef - 0.15 : hS);
    };
    const ponerTorreVig = (s, lat, hRef, alto = 8.4, radio = 2.0) => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const hS = alturaEn(esc, rx, rz);
      if (hRef != null && hS < hRef - 4.5) return null;
      const el = crearElemento(esc, 'torre_castillo', rx, rz, { radio, alto, conTejado: true });
      el.rotY = rotEn(s);
      return ponerAbs(el, (hRef != null ? Math.min(hRef, hS) : hS) - 0.6);
    };
    const ponerJuncal = (s, lat, hRef = null, conNenufar = true) => {
      const q = aMundo(s, lat);
      if (!dentro(esc, q.x, q.z)) return null;
      const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
      const hS = alturaEn(esc, rx, rz);
      const yObjetivo = hRef != null ? Math.max(hS, hRef) : hS;
      const el = crearElemento(esc, 'junco_marisma', rx, rz, {
        radio: Math.round(rngD.range(1.2, 2.0) * 10) / 10,
        alto: Math.round(rngD.range(1.8, 2.7) * 10) / 10,
        conNenufar: !!conNenufar,
        conLuciernagas: true
      });
      el.rotY = rngD.int(0, 359);
      return ponerAbs(el, yObjetivo - 0.08);
    };

    // 2. Poblar cada tramo de la ruta manteniendo despejado el carril jugable central
    for (const tr of nivel.tramos || []) {
      const largo = tr.s1 - tr.s0;
      const hMed = (tr.h0 + tr.h1) * 0.5;

      if (tr.inicio) {
        for (const sg of [-1, 1]) {
          ponerPieza('farol', tr.s0 + 3.6, sg * (ANCHO - 1.45), tr.h0, sg > 0 ? 90 : -90, 1.0);
          if (bioma === 'medieval') {
            ponerAlmena(tr.s0 + 6.8, sg * (ANCHO - 0.55), tr.h0, 6.8, true);
            ponerTorreVig(tr.s0 + 1.8, sg * (ANCHO + 1.9), tr.h0, 8.8, 2.05);
          } else {
            ponerPieza('valla', tr.s0 + 6.4, sg * (ANCHO - 0.75), tr.h0, 0, 1.0, true);
            if (largo >= 13) ponerPieza('valla', tr.s0 + 10.6, sg * (ANCHO - 0.75), tr.h0, 0, 1.0, true);
            if (bioma === 'marisma') ponerJuncal(tr.s0 + 5.0, sg * (ANCHO + 1.6), tr.h0 - 0.4, true);
          }
          ponerRoca(tr.s0 + 2.2, sg * (ANCHO + 1.1), rngD.range(1.4, 2.3), 'bloque');
        }
        ponerPieza('banco', tr.s0 + 8.0, ANCHO - 1.75, tr.h0, 90, 1.0);
        ponerPieza('barril', tr.s0 + 7.6, -(ANCHO - 1.75), tr.h0, 18, 1.0);
        ponerPieza('tocon', tr.s0 + 9.2, -(ANCHO - 1.9), tr.h0, 0, 1.0);
        ponerAldeano(tr.s0 + 5.6, -(ANCHO - 2.15), tr.h0, -112, 'victoria');
        if (bioma === 'templado') {
          if (!ponerArbolRuta(tr.s0 + 6.4, -(ANCHO + 0.6), 'cerezo_flor', rngD.range(10.5, 13.0), tr.h0)) {
            ponerArbolRuta(tr.s0 + 6.4, -(ANCHO - 0.8), 'cerezo_flor', rngD.range(10.5, 13.0), tr.h0);
          }
          if (!ponerArbolRuta(tr.s0 + 9.2, ANCHO + 0.6, 'almendro_flor', rngD.range(9.8, 12.2), tr.h0)) {
            ponerArbolRuta(tr.s0 + 9.2, ANCHO - 0.8, 'almendro_flor', rngD.range(9.8, 12.2), tr.h0);
          }
        } else if (bioma === 'otono') {
          if (!ponerArbolRuta(tr.s0 + 8.2, -(ANCHO + 0.6), 'cerezo_flor', rngD.range(10.5, 13.0), tr.h0)) {
            ponerArbolRuta(tr.s0 + 8.2, -(ANCHO - 0.8), 'cerezo_flor', rngD.range(10.5, 13.0), tr.h0);
          }
        }
        continue;
      }

      if (tr.cumbre) {
        const sMeta = tr.s0 + largo * 0.6;
        for (const sg of [-1, 1]) {
          ponerPieza('farol', sMeta - 3.2, sg * (ANCHO - 1.3), tr.h1, sg > 0 ? 90 : -90, 1.05);
          ponerPieza('farol', sMeta + 3.4, sg * (ANCHO - 1.3), tr.h1, sg > 0 ? 90 : -90, 1.05);
          if (bioma === 'medieval') {
            ponerAlmena(tr.s0 + 5.0, sg * (ANCHO - 0.55), tr.h1, 6.4, true);
            ponerAlmena(sMeta + 5.2, sg * (ANCHO - 0.55), tr.h1, 6.4, false);
            ponerTorreVig(sMeta - 0.5, sg * (ANCHO + 2.1), tr.h1, 9.4, 2.15);
          } else {
            ponerPieza('valla', tr.s0 + 4.5, sg * (ANCHO - 0.75), tr.h1, 0, 1.0, true);
            ponerPieza('valla', sMeta + 5.2, sg * (ANCHO - 0.75), tr.h1, 0, 1.0, true);
            if (bioma === 'marisma') ponerJuncal(sMeta + 2.0, sg * (ANCHO + 1.7), tr.h1 - 0.4, true);
          }
          ponerPieza(bioma === 'volcanico' ? 'barril' : 'jardinera_arbol', sMeta + 1.4, sg * (ANCHO - 1.55), tr.h1, 0, 0.95);
          ponerAldeano(sMeta - 1.6, sg * (ANCHO - 2.25), tr.h1, sg > 0 ? 115 : -115, 'victoria');
          ponerRoca(sMeta + 6.8, sg * (ANCHO + 0.8), rngD.range(1.8, 3.0), bioma === 'volcanico' ? 'aguja' : 'partida');
        }
        ponerPieza('banco', sMeta + 5.8, ANCHO - 2.1, tr.h1, 90, 1.0);
        continue;
      }

      if (tr.control) {
        const sc = tr.s0 + largo * 0.5;
        for (const sg of [-1, 1]) {
          ponerPieza('farol', sc - 1.6, sg * (ANCHO - 1.2), tr.h0, sg > 0 ? 90 : -90, 1.0);
          if (bioma === 'medieval') {
            ponerAlmena(sc + 1.6, sg * (ANCHO - 0.55), tr.h0, 5.8, false);
            ponerTorreVig(sc, sg * (ANCHO + 1.9), tr.h0, 8.2, 1.95);
          } else {
            ponerPieza('valla', sc + 2.8, sg * (ANCHO - 0.75), tr.h0, 0, 1.0, true);
            if (bioma === 'marisma') ponerJuncal(sc, sg * (ANCHO + 1.5), tr.h0 - 0.4, true);
          }
        }
        ponerPieza('banco', sc + 2.2, ANCHO - 1.75, tr.h0, 90, 1.0);
        ponerPieza(bioma === 'volcanico' || bioma === 'desierto' ? 'barril' : 'jardinera', sc - 2.4, -(ANCHO - 1.75), tr.h0, 0, 1.0);
      }

      if (tr.tipo === 'aldea') {
        const ladoA = tr.ladoAldea || 1;
        const modoA = tr.modoAldea || 'canal';
        ponerAldeano(tr.s0 + 8.4, -4.6 * ladoA, tr.h0, ladoA > 0 ? -85 : 85, 'reposo');
        ponerAldeano(tr.s0 + 17.8, 6.4 * ladoA, tr.h0, ladoA > 0 ? 95 : -95, 'victoria');
        ponerAldeano(tr.s1 - 14.5, -6.2 * ladoA, tr.h1, ladoA > 0 ? -90 : 90, 'victoria');
        ponerAldeano(tr.s1 - 8.6, 4.8 * ladoA, tr.h1, ladoA > 0 ? 105 : -105, 'reposo');
        if (modoA === 'alcazaba') {
          ponerAldeano(tr.s0 + 29.0, 5.4 * ladoA, tr.h0 + 2.2, ladoA > 0 ? 90 : -90, 'victoria');
        }
        ponerPieza('lenera', tr.s0 + 9.5, 7.6 * ladoA, tr.h0, ladoA > 0 ? 90 : -90, 0.95);
        ponerPieza('tocon', tr.s1 - 10.5, -7.2 * ladoA, tr.h1, 0, 1.0);
        if (bioma === 'templado') {
          ponerArbolRuta(tr.s0 + 2.5, -13.5 * ladoA, 'cerezo_flor', rngD.range(10.5, 13.2), tr.h0);
          ponerArbolRuta(tr.s1 - 2.5, 13.5 * ladoA, 'almendro_flor', rngD.range(9.8, 12.4), tr.h1);
        } else if (bioma === 'otono') {
          ponerArbolRuta(tr.s0 + 2.5, 13.5 * ladoA, 'cerezo_flor', rngD.range(10.5, 13.0), tr.h0);
        }
        continue;
      }
      if (tr.tipo === 'castillo' && (bioma === 'templado' || bioma === 'otono')) {
        ponerArbolRuta(tr.s0 + 26.0, -14.2, 'cerezo_flor', rngD.range(11.0, 13.5), tr.h0);
        if (bioma === 'templado') ponerArbolRuta(tr.s0 + 30.0, 14.2, 'almendro_flor', rngD.range(10.0, 12.5), tr.h0);
      }

      // Tramos continuos (rampas, llanos, escalones, descensos, toboganes y molinos)
      if (tr.tipo === 'rampa' || tr.tipo === 'llano' || tr.tipo === 'escalones' || tr.tipo === 'descenso'
        || tr.tipo === 'tobogan' || tr.tipo === 'molinos') {
        const pasoS = tr.tipo === 'molinos' ? 12.5 : 10.5;
        const latBorde = tr.tipo === 'molinos' ? (ANCHO - 0.65) : (ANCHO - 0.85);
        let idxP = 0;
        for (let s = tr.s0 + 4.0; s <= tr.s1 - 3.8; s += pasoS, idxP++) {
          const tRel = clamp((s - tr.s0) / Math.max(1, largo), 0, 1);
          const hS = lerp(tr.h0, tr.h1, tRel);
          const sg = (idxP % 2 === 0 ? 1 : -1) * (rngD.chance(0.25) ? -1 : 1);

          // Vallas protectoras o almenas medievales en bordes expuestos
          if (bioma === 'medieval') {
            ponerAlmena(s, -1 * (ANCHO - 0.55), hS, 6.2, idxP % 2 === 0);
            ponerAlmena(s, 1 * (ANCHO - 0.55), hS, 6.2, idxP % 2 === 1);
            if (idxP % 3 === 1) ponerTorreVig(s, sg * (ANCHO + 1.9), hS, 8.4, 1.95);
          } else if (idxP % 2 === 0) {
            ponerPieza('valla', s, sg * latBorde, hS, 0, 1.0, true);
          }
          // Faroles cálidos de referencia visual cada ~22 m
          if (idxP % 2 === 1 && tr.tipo !== 'escalones') {
            ponerPieza('farol', s, -sg * (latBorde - 0.35), hS, -sg > 0 ? 90 : -90, 0.98);
          }

          // Detalle natural por bioma en el arcén exterior (fuera del paso)
          if (tr.tipo !== 'molinos') {
            const latNat = sg * (ANCHO + rngD.range(0.3, 2.2));
            if (bioma === 'volcanico') {
              ponerRoca(s + 1.8, latNat, rngD.range(1.6, 3.2), idxP % 2 ? 'aguja' : 'partida');
            } else if (bioma === 'desierto') {
              if (idxP % 2 === 0) ponerRoca(s + 1.5, latNat, rngD.range(1.4, 2.6), 'losa');
              else ponerPieza('barril', s + 1.4, sg * (latBorde - 0.55), hS, 15, 0.95);
            } else if (bioma === 'nevado') {
              if (idxP % 2 === 0) ponerPieza('pino', s + 1.6, sg * (ANCHO - 0.2), hS, rngD.int(0, 359), rngD.range(0.9, 1.2));
              else ponerRoca(s + 1.6, latNat, rngD.range(1.3, 2.5), 'partida');
            } else if (bioma === 'marisma') {
              ponerJuncal(s + 1.2, sg * (ANCHO + rngD.range(0.6, 2.8)), hS - 0.3, idxP % 2 === 0);
              if (idxP % 3 === 1) ponerPieza('tocon', s + 1.4, sg * (latBorde - 0.5), hS, rngD.int(0, 359), 1.0);
            } else {
              if (idxP % 3 === 0) ponerPieza('pino', s + 1.6, sg * (ANCHO - 0.15), hS, rngD.int(0, 359), rngD.range(0.85, 1.15));
              else if (idxP % 3 === 1) ponerPieza('tocon', s + 1.4, sg * (latBorde - 0.5), hS, rngD.int(0, 359), 1.0);
              else ponerRoca(s + 1.5, latNat, rngD.range(1.2, 2.2), 'canto');
            }
          }

          // Árbol cercano adicional para enmarcar tramos largos
          if (especiesRuta.length && largo >= 22 && idxP === 1) {
            const qa = aMundo(s, -sg * (ANCHO + rngD.range(2.6, 5.0)));
            if (dentro(esc, qa.x, qa.z) && alturaEn(esc, qa.x, qa.z) >= hS - 5) {
              const arb = crearElemento(esc, 'arbol', Math.round(qa.x * 10) / 10, Math.round(qa.z * 10) / 10, {
                especie: rngD.pick(especiesRuta),
                alto: Math.round(rngD.range(8.5, 13))
              });
              arb.y = -0.15;
            }
          }
        }
      }

      // Bordes de salto y agujas rocosas en abismos / tajos para dar escala vertical
      if (bioma === 'marisma' && (tr.tipo === 'lago_salto' || tr.tipo === 'rio' || tr.tipo === 'doble_puente')) {
        for (let k = 0; k < 3; k++) {
          const sJ = tr.s0 + (k + 0.5) * (largo / 3);
          const sgJ = k % 2 ? 1 : -1;
          ponerJuncal(sJ, sgJ * (ANCHO + rngD.range(2.2, 6.0)), tr.nivelAgua != null ? tr.nivelAgua : hMed - 1.2, true);
        }
      }
      if (huecosConAgujas.has(tr.tipo) || tr.tipo === 'grieta' || tr.tipo === 'trampolines') {
        for (const sg of [-1, 1]) {
          ponerPieza('farol', tr.s0 - 1.1, sg * (ANCHO - 1.6), tr.h0, sg > 0 ? 90 : -90, 0.95);
          ponerRoca(tr.s1 + 1.2, sg * (ANCHO - 1.3), rngD.range(1.1, 1.8), 'bloque');
        }
        if (huecosConAgujas.has(tr.tipo)) {
          const nAgujas = Math.max(2, Math.min(4, Math.round(largo / 14)));
          for (let k = 0; k < nAgujas; k++) {
            const sAg = lerp(tr.s0 + 3, tr.s1 - 3, (k + 0.5) / nAgujas);
            const sg = k % 2 === 0 ? 1 : -1;
            const latAg = sg * (ANCHO + rngD.range(5.5, 11.5));
            ponerRoca(sAg, latAg, rngD.range(4.2, 7.2), 'aguja', hMed - rngD.range(4.5, 8.5));
          }
        }
      }
    }

    if (opts.santuarioMundos) {
      const sMax = eje.length - 4;
      const ponerElementoSantuario = (tipo, s, lat, props, rotExtra = 0, hAbs = null) => {
        const sc = clamp(s, 4, sMax);
        const q = aMundo(sc, lat);
        if (!dentro(esc, q.x, q.z)) return null;
        const rx = Math.round(q.x * 10) / 10, rz = Math.round(q.z * 10) / 10;
        const el = crearElemento(esc, tipo, rx, rz, props);
        el.rotY = rotEn(sc) + rotExtra;
        return hAbs != null ? ponerAbs(el, hAbs) : ponerSobreSuelo(el, 0.08);
      };
      const alturaRutaEn = sRef => {
        for (const tr of nivel.tramos || []) {
          if (sRef >= tr.s0 && sRef <= tr.s1) return lerp(tr.h0, tr.h1, (sRef - tr.s0) / Math.max(0.01, tr.s1 - tr.s0));
        }
        return (nivel.tramos[0] && nivel.tramos[0].h0) || 12;
      };

      // Arcos de roca majestuosos enmarcando la ruta sin obstaculizar el carril central
      ponerElementoSantuario('arco_roca', 28, 0, { vano: 24, alto: 13.5, grosor: 3.4, espesor: 2.2, semilla: 61 }, 0, alturaRutaEn(28) - 1.2);
      ponerElementoSantuario('arco_roca', Math.round(sMax * 0.62), 0, { vano: 26, alto: 14.5, grosor: 3.6, espesor: 2.4, semilla: 62 }, 0, alturaRutaEn(sMax * 0.62) - 1.2);

      // Puerta monumental y ruinas antiguas en terrazas laterales visibles desde inicio y ruta
      ponerElementoSantuario('puerta_monumental', 15, -(ANCHO + 7.4), { estilo: 'durin', ancho: 7.4, alto: 9.2, grosor: 2.2, modoApertura: 'cercania', runasBrillo: 1.75, antorchas: false, semilla: 71 }, 58, alturaRutaEn(15) - 0.6);
      ponerElementoSantuario('ruina', 36, ANCHO + 8.5, { estilo: 'arco_roto', ancho: 11, alto: 8.2, musgo: 0.95, hiedra: true, escombros: true, semilla: 81 }, -35, alturaRutaEn(36) - 1.0);
      ponerElementoSantuario('ruina', Math.round(sMax * 0.45), -(ANCHO + 9.2), { estilo: 'columnata', ancho: 12, alto: 8.8, musgo: 0.85, hiedra: true, escombros: true, semilla: 82 }, 35, alturaRutaEn(sMax * 0.45) - 1.0);

      // Cascadas realistas volumétricas + molino de viento + monolitos y cristales mágicos
      ponerElementoSantuario('cascada', 22, ANCHO + 11.5, { ancho: 7.2, alto: 18, salto: 3.6, estiloAgua: 'cristalina', bruma: 0.92, rocas: true, poza: true, semilla: 91 }, -90, alturaRutaEn(22) - 6.5);
      ponerElementoSantuario('cascada', Math.round(sMax * 0.50), -(ANCHO + 12.0), { ancho: 7.8, alto: 19, salto: 3.8, estiloAgua: 'cristalina', bruma: 0.92, rocas: true, poza: true, semilla: 92 }, 90, alturaRutaEn(sMax * 0.50) - 7.0);
      ponerElementoSantuario('molino', Math.round(sMax * 0.34), ANCHO + 11.0, { estilo: 'viento', alto: 13.0, radioAspas: 5.8, velocidad: 1.0, semilla: 95 }, -45, alturaRutaEn(sMax * 0.34) - 0.8);

      ponerElementoSantuario('monolito', 11, ANCHO + 5.2, { estilo: 'obelisco_runico', tam: 1.4, colorRunas: '#4ae6ff', musgo: 0.8, luz: true, semilla: 101 }, -25, alturaRutaEn(11) - 0.4);
      ponerElementoSantuario('monolito', Math.round(sMax * 0.84), -(ANCHO + 5.5), { estilo: 'obelisco_runico', tam: 1.5, colorRunas: '#a78bfa', musgo: 0.75, luz: true, semilla: 102 }, 25, alturaRutaEn(sMax * 0.84) - 0.4);

      ponerElementoSantuario('cristal_magico', 18, ANCHO + 5.4, { color: 'mithril', tam: 1.65, cantidad: 9, brillo: 1.7, alcance: 24, semilla: 111 }, 15, alturaRutaEn(18) - 0.4);
      ponerElementoSantuario('cristal_magico', Math.round(sMax * 0.56), -(ANCHO + 6.0), { color: 'amatista', tam: 1.85, cantidad: 10, brillo: 1.75, alcance: 24, semilla: 112 }, -20, alturaRutaEn(sMax * 0.56) - 0.4);
      ponerElementoSantuario('hoguera', 9, -(ANCHO + 4.4), { estilo: 'campamento', tam: 1.35, intensidad: 12, alcance: 28, semilla: 121 }, 0, alturaRutaEn(9) - 0.3);
      ponerElementoSantuario('hoguera', Math.round(sMax * 0.78), ANCHO + 4.8, { estilo: 'brasero_piedra', tam: 1.35, intensidad: 12, alcance: 28, semilla: 122 }, 0, alturaRutaEn(sMax * 0.78) - 0.3);

      // Arboleda EZ-Tree PBR multicolor (roble, cerezo, abedul, arce rojo, ciprés)
      const presetsEz = ['roble_real', 'cerezo', 'abedul_real', 'arce_rojo', 'cipres'];
      for (let i = 0; i < 5; i++) {
        const sAr = Math.round(lerp(8, sMax - 6, i / 4));
        const sgAr = i % 2 === 0 ? -1 : 1;
        ponerElementoSantuario('arbol_ez', sAr, sgAr * (ANCHO + 5.8 + (i % 3) * 1.4), {
          preset: presetsEz[i % presetsEz.length],
          alto: 11 + (i % 3) * 2.2,
          seed: 300 + i * 37
        }, rngD.int(0, 359), alturaRutaEn(sAr) - 0.8);
      }

      // Bandadas de fauna viva surcando el cielo del Santuario
      ponerElementoSantuario('fauna', 24, 0, { especie: 'pajaros', cantidad: 16, radio: 30, altura: 18, velocidad: 1.05, semilla: 141 }, 0);
      ponerElementoSantuario('fauna', Math.round(sMax * 0.65), 0, { especie: 'pajaros', cantidad: 16, radio: 32, altura: 20, velocidad: 1.0, semilla: 142 }, 40);
    }
  }

  // Alrededores del nivel de plataformas, separados por un barranco infranqueable en huecos (d > 44 m)
  // pero acercando bosques y mesetas hasta d ~ 24 m junto a las zonas sólidas para mayor integración con el paisaje.
  function decorarValle(esc, rng, nivel, opts) {
    opts = opts || {};
    const t = esc.terreno, r = t.res, p = paso(esc), m = t.tam / 2;
    const estiloBioma = ESTILO_BIOMA_PLAT[t.bioma] || ESTILO_BIOMA_PLAT.templado;
    const dR = (x, z) => { const g = aRejilla(esc, x, z), i = Math.max(0, Math.min(r - 1, Math.round(g.gi))), j = Math.max(0, Math.min(r - 1, Math.round(g.gj))); const d = nivel.distRuta[j * r + i]; return d === Infinity ? 999 : Math.sqrt(d); };
    const enEje = s => nivel.eje[Math.max(0, Math.min(nivel.eje.length - 1, Math.round(s)))];
    const hEje = s => nivel.hSuave ? nivel.hSuave[Math.max(0, Math.min(nivel.hSuave.length - 1, Math.round(s)))] : alturaEn(esc, enEje(s).x, enEje(s).z);
    const tiposHueco = new Set(['grieta', 'abismo', 'rio', 'lago', 'lago_salto', 'cascada', 'tobogan_agua', 'pasarela', 'moviles', 'fragiles', 'bifurcacion', 'cornisa', 'muralla', 'castillo', 'salto_canon']);
    const esHuecoEje = new Uint8Array(nivel.eje.length);
    for (const tr of nivel.tramos) {
      if (tiposHueco.has(tr.tipo) || (tr.tipo === 'trampolines' && tr.modo === 'canon')) {
        const i0 = Math.max(0, Math.floor(tr.s0 - 14));
        const i1 = Math.min(nivel.eje.length - 1, Math.ceil(tr.s1 + 14));
        for (let i = i0; i <= i1; i++) esHuecoEje[i] = 1;
      }
    }
    const enZonaHueco = (x, z) => {
      const g = aRejilla(esc, x, z);
      const i = Math.max(0, Math.min(r - 1, Math.round(g.gi)));
      const j = Math.max(0, Math.min(r - 1, Math.round(g.gj)));
      const mi = nivel.mejorI ? nivel.mejorI[j * r + i] : -1;
      return mi >= 0 ? esHuecoEje[mi] === 1 : true;
    };
    // 1. Balcones/mesetas laterales, islas oceánicas o murallas de cañón según opts.entorno
    const N = crearRuido(rng.int(1, 99999));
    let minHTramo = Infinity;
    for (const tr of nivel.tramos) minHTramo = Math.min(minHTramo, tr.h0, tr.h1);
    const nivelMarIslas = minHTramo - 7.5;
    for (let j = 0; j < r; j++) for (let i = 0; i < r; i++) {
      const k = j * r + i, x = -m + i * p, z = -m + j * p;
      const d = nivel.distRuta[k] === Infinity ? 999 : Math.sqrt(nivel.distRuta[k]);
      const mi = nivel.mejorI ? nivel.mejorI[k] : -1;
      if (opts.entorno === 'islas') {
        if (d <= 22) continue;
        // Canal abierto de mar/lava alrededor de las islas del recorrido y archipiélago exterior escénico
        if (d < 66) {
          const fHundir = suaveEntre(22, 36, d);
          t.alturas[k] = Math.min(t.alturas[k], lerp(t.alturas[k], nivelMarIslas - 4.5, fHundir));
          continue;
        }
        const islaExt = N.fbm(x / 85 + 4.1, z / 85 - 2.7, 4) * 24 + N.ruido(x / 34, z / 34) * 5;
        const fExt = suaveEntre(68, 96, d) * (1 - suaveEntre(245, 310, Math.hypot(x, z)));
        const multIsla = t.bioma === 'marisma' ? 0.52 : 1.0;
        t.alturas[k] = nivelMarIslas - (t.bioma === 'marisma' ? 2.8 : 5) + islaExt * fExt * multIsla;
        continue;
      }
      if (opts.entorno === 'canon') {
        if (d <= 46) continue; // respeta el fondo del desfiladero (d <= 40 exigido en huecos abiertos)
        const hRef = (mi >= 0 && nivel.hSuave) ? nivel.hSuave[mi] : minHTramo + 12;
        const pared = 22 + (1 - Math.abs(N.ruido(x / 95, z / 95))) * 26 + N.fbm(x / 48, z / 48, 3) * 9;
        const fC = suaveEntre(46, 70, d);
        const hMuro = hRef + pared;
        if (hMuro > t.alturas[k]) t.alturas[k] = lerp(t.alturas[k], hMuro, fC);
        continue;
      }
      const dMin = (mi >= 0 && !esHuecoEje[mi]) ? 24 : 44;
      if (d <= dMin) continue; // franja del barranco intacta para no abrir atajos
      if (mi >= 0 && nivel.hSuave) {
        const hRef = nivel.hSuave[mi];
        const ondulacion = N.fbm(x / 72, z / 72, 3) * 14 + N.ruido(x / 32, z / 32) * 3.5;
        const hBalcon = hRef - 1.5 + ondulacion;
        const fBalcon = suaveEntre(dMin, dMin + 16, d);
        if (hBalcon > t.alturas[k]) t.alturas[k] = lerp(t.alturas[k], hBalcon, fBalcon);
      }
      const cresta = 1 - Math.abs(N.ruido(x / 145, z / 145));
      const fMont = suaveEntre(0.24, 0.94, Math.max(Math.abs(x), Math.abs(z)) / m) * suaveEntre(56, 118, d);
      if (fMont > 0) {
        const multMont = t.bioma === 'medieval' ? 1.36 : 1.0;
        t.alturas[k] += fMont * fMont * (24 + cresta * cresta * 54 + N.fbm(x / 65, z / 65, 3) * 11) * multMont;
      }
    }
    olvidarRango(esc);
    // en mesetas y laderas de montañas, material del bioma donde la pendiente lo permite (roca en paredes y cumbres)
    for (let j = 1; j < r - 1; j++) for (let i = 1; i < r - 1; i++) {
      const k = j * r + i;
      if (t.materiales[k] || nivel.distRuta[k] < 45 * 45) continue;
      const pe = pendienteIdx(esc, i, j), h = t.alturas[k];
      if (pe < 0.62 - Math.max(0, h - 85) * 0.008) t.materiales[k] = estiloBioma.ladera;
    }
    const bajo = (x, z) => alturaEn(esc, x, z) < 14;
    const dentroM = (x, z, R) => Math.abs(x) < m - R && Math.abs(z) < m - R;
    // 2. Lagos en balcones laterales (o gran lago central en herradura/espiral; en 'islas' ya rodea el mar abierto)
    const lagos = [];
    const radiosLagos = opts.entorno === 'islas' || estiloBioma.lagos === 0
      ? []
      : (estiloBioma.lagos === 1 ? [rng.int(22, 30)] : [rng.int(24, 32), rng.int(18, 24)]);
    const sitiosLago = opts.variarBloques
      ? [
          { frac: rng.range(0.18, 0.42), sg: rng.next() < 0.5 ? 1 : -1 },
          { frac: rng.range(0.56, 0.82), sg: rng.next() < 0.5 ? -1 : 1 }
        ]
      : [
          { frac: 0.27, sg: rng.next() < 0.5 ? 1 : -1 },
          { frac: 0.66, sg: rng.next() < 0.5 ? -1 : 1 }
        ];
    if (radiosLagos.length && (opts.trazado === 'herradura' || opts.trazado === 'espiral') && dR(0, 0) > 92) {
      const Rc = Math.min(34, radiosLagos[0] + 4);
      const hCentro = hEje(nivel.total * 0.45) - 4;
      allanarArea(esc, 0, 0, Rc * 1.2, hCentro, 16);
      const Lc = crearElemento(esc, 'lago', 0, 0, { radio: Rc, nombre: 'Lago del anfiteatro', forma: rng.int(1, 99999) });
      excavarLago(esc, Lc);
      lagos.push(Lc);
    }
    for (let li = 0; li < radiosLagos.length; li++) {
      const R = radiosLagos[li];
      let sl = null;
      let hObjetivoLago = null;
      const cand = sitiosLago[li] || sitiosLago[0];
      for (const sOff of [0, 0.05, -0.05, 0.1, -0.1]) {
        const s = clamp((cand.frac + sOff) * nivel.total, 30, nivel.total - 30);
        const q = enEje(s);
        for (const sg of [cand.sg, -cand.sg]) {
          for (const lat of [98, 108, 90, 118]) {
            const lx = q.x - q.tz * (lat * sg), lz = q.z + q.tx * (lat * sg);
            if (!dentroM(lx, lz, R * 1.7 + 8)) continue;
            if (dR(lx, lz) < R * 1.8 + 46) continue;
            if (lagos.some(l => Math.hypot(l.x - lx, l.z - lz) < (l.props.radio + R) * 2.1)) continue;
            sl = { x: lx, z: lz };
            hObjetivoLago = hEje(s) - 1.5;
            break;
          }
          if (sl) break;
        }
        if (sl) break;
      }
      if (!sl) {
        sl = buscarSitio(esc, rng, (x, z) => dentroM(x, z, R * 1.6) && dR(x, z) > R * 1.8 + 52 && bajo(x, z)
          && lagos.every(l => Math.hypot(l.x - x, l.z - z) > (l.props.radio + R) * 1.8), 1000);
      }
      if (!sl) continue;
      if (hObjetivoLago != null) allanarArea(esc, sl.x, sl.z, R * 1.15, hObjetivoLago, 14);
      const L = crearElemento(esc, 'lago', sl.x, sl.z, { radio: R, nombre: li === 0 ? 'Lago del mirador' : 'Charca alta', forma: rng.int(1, 99999) });
      excavarLago(esc, L);
      lagos.push(L);
    }
    const lejosLagos = (x, z, extra) => lagos.every(l => Math.hypot(l.x - x, l.z - z) > l.props.radio * 1.6 + (extra || 14));
    // 3. Pueblo pequeño en balcón cercano (visible desde la ruta) o en el valle
    const pueblos = [];
    const conPueblo = opts.conPueblo != null ? opts.conPueblo : estiloBioma.pueblo;
    const rPueblo = radioPueblo(1); // ~86 m; prepararPueblo aplana hasta ~108 m
    const minDistPueblo = Math.ceil(rPueblo * 1.26) + 48; // ~157 m: nunca invade el barranco d <= 45
    let sP = null, hPueblo = null;
    if (conPueblo) {
      const sgPref = sitiosLago[0] ? -sitiosLago[0].sg : 1;
      for (const sOff of [0, 0.08, -0.08, 0.16, -0.16]) {
        const s = clamp((0.46 + sOff) * nivel.total, 40, nivel.total - 40);
        const q = enEje(s);
        for (const sg of [sgPref, -sgPref]) {
          for (const lat of [162, 174, 186, 198]) {
            const px = q.x - q.tz * (lat * sg), pz = q.z + q.tx * (lat * sg);
            if (!dentroM(px, pz, 92)) continue;
            if (dR(px, pz) < minDistPueblo) continue;
            if (!lejosLagos(px, pz, rPueblo * 0.9 + 20)) continue;
            sP = { x: px, z: pz };
            hPueblo = hEje(s) - 3;
            break;
          }
          if (sP) break;
        }
        if (sP) break;
      }
      if (!sP) {
        sP = buscarSitio(esc, rng, (x, z) => dentroM(x, z, 100) && dR(x, z) > minDistPueblo + 20 && bajo(x, z) && llano(esc, x, z, 28) && lejosLagos(x, z, 35), 1200);
      }
    }
    if (sP) {
      const cfg = cfgPuebloPorDefecto(rng.int(1, 99999), 1);
      if (t.bioma === 'templado') Object.assign(cfg, { style: 'andaluz', casas: 'andaluza', trazado: 'adosadas', hasWalls: false, hasMagic: false });
      else if (t.bioma === 'desierto') Object.assign(cfg, { style: 'desert', casas: 'andaluza', hasWalls: false, hasMagic: false });
      else if (t.bioma === 'otono') Object.assign(cfg, { style: 'european', casas: 'variada', hasWalls: false, hasMagic: false });
      else if (t.bioma === 'nevado') Object.assign(cfg, { style: 'nordic', casas: 'cabana', hasWalls: false, hasMagic: false });
      else if (t.bioma === 'volcanico') Object.assign(cfg, { style: 'dwarven', casas: 'original', hasWalls: true, hasMagic: false });
      else Object.assign(cfg, { hasWalls: false, hasMagic: false });
      const pu = crearElemento(esc, 'pueblo', Math.round(sP.x), Math.round(sP.z), { nombre: rng.pick(['Valdehondo', 'Peñaclara', 'Riofrío', 'Villarriscos', 'Fuenteroca']), nivel: 1, cfg });
      if (hPueblo != null) allanarArea(esc, pu.x, pu.z, rPueblo * 0.85, hPueblo, 16);
      prepararPueblo(esc, pu);
      pueblos.push(pu);
    }
    const lejosPueblo = (x, z, d) => pueblos.every(pu => Math.hypot(pu.x - x, pu.z - z) > pu.props.radio + d);
    // 4. Río que baja de las montañas hasta el lago principal si tiene margen
    if (lagos[0] && t.bioma !== 'desierto') {
      const L = lagos[0];
      for (let intento = 0; intento < 35; intento++) {
        const a = rng.next() * Math.PI * 2, d = rng.range(70, 150);
        const ox = Math.max(-m * 0.94, Math.min(m * 0.94, L.x + Math.cos(a) * d)), oz = Math.max(-m * 0.94, Math.min(m * 0.94, L.z + Math.sin(a) * d));
        if (alturaEn(esc, ox, oz) < alturaEn(esc, L.x, L.z) + 14) continue;
        const pts = [];
        for (let k = 0; k <= 7; k++) {
          const f = k / 7, x = ox + (L.x - ox) * f, z = oz + (L.z - oz) * f, dl = Math.hypot(L.x - ox, L.z - oz) || 1;
          const off = k > 0 && k < 7 ? N.ruido(k * 0.7, 5.3) * 20 : 0;
          pts.push({ x: x - (L.z - oz) / dl * off, z: z + (L.x - ox) / dl * off });
        }
        const rioTmp = { puntos: pts, cerrado: false };
        const muestrasRio = muestrearCamino(rioTmp, 6);
        if (!muestrasRio.every(q => dR(q.x, q.z) > 62 && lejosPueblo(q.x, q.z, 18))) continue;
        const rio = crearCamino(esc, { tipo: 'riachuelo', ancho: 4.5, nombre: 'Río de la sierra', puntos: pts });
        ajustarTerrenoACamino(esc, rio);
        excavarLago(esc, L);
        break;
      }
    }
    // 5. Bosques, árboles cercanos en bordes de balcones/islas, rocas y riscos 3D a lo largo de todo el recorrido
    const suave2 = (x, z) => { const g = aRejilla(esc, x, z); return pendienteIdx(esc, Math.round(g.gi), Math.round(g.gj)) < 0.42; };
    const sobreMar = (x, z) => opts.entorno !== 'islas' || alturaEn(esc, x, z) > nivelMarIslas + 0.9;
    if (estiloBioma.especies.length) {
      const nBosques = t.bioma === 'desierto' ? 6 : 16;
      bosquesDonde(esc, rng, nBosques,
        (x, z) => dR(x, z) > (enZonaHueco(x, z) ? 50 : 28) && dR(x, z) < 195 && sobreMar(x, z) && suave2(x, z) && lejosPueblo(x, z, 20) && lejosLagos(x, z, 14),
        g => ({ radio: g.int(18, 38), especie: g.pick(estiloBioma.especies), densidad: t.bioma === 'desierto' ? g.range(1.4, 2.5) : g.range(2.6, 5.2) }));

      const listaArb = estiloBioma.especies.filter(e => e !== 'mixto');
      if (listaArb.length) {
        let puestos = 0;
        for (let k = 0; k < 42 && puestos < 18; k++) {
          const s = rng.range(18, nivel.total - 18);
          const q = enEje(s);
          const sg = k % 2 ? 1 : -1;
          const lat = sg * (opts.entorno === 'islas' ? rng.range(74, 128) : rng.range(26, 54));
          const ax = q.x - q.tz * lat, az = q.z + q.tx * lat;
          if (!dentroM(ax, az, 12) || dR(ax, az) < (enZonaHueco(ax, az) ? 47 : 24) || !sobreMar(ax, az) || !suave2(ax, az)) continue;
          if (!lejosPueblo(ax, az, 16) || !lejosLagos(ax, az, 8)) continue;
          crearElemento(esc, 'arbol', Math.round(ax * 10) / 10, Math.round(az * 10) / 10, {
            especie: rng.pick(listaArb),
            alto: Math.round(rng.range(9, 15))
          });
          puestos++;
        }
      }
    }
    for (let k = 0; k < 7; k++) {
      const s2 = buscarSitio(esc, rng, (x, z) => dR(x, z) > 52 && dR(x, z) < 160 && lejosPueblo(x, z, 18) && lejosLagos(x, z, 10), 260);
      if (s2) crearElemento(esc, 'rocas', s2.x, s2.z, { radio: rng.int(9, 18), cantidad: rng.int(8, 16), tamMin: 0.9, tamMax: 3.4, semilla: rng.int(1, 9999) });
    }
    const nRiscosValle = opts.entorno === 'canon' ? 11 : 5;
    for (let k = 0; k < nRiscosValle; k++) {
      const s3 = buscarSitio(esc, rng, (x, z) => dR(x, z) > 54 && dR(x, z) < 155 && lejosPueblo(x, z, 22) && lejosLagos(x, z, 12), 260);
      if (s3) crearElemento(esc, 'riscos', s3.x, s3.z, { radio: rng.int(12, 24), cantidad: rng.int(4, 9), alto: rng.int(10, opts.entorno === 'canon' ? 26 : 18), semilla: rng.int(1, 9999) });
    }
  }

  registrarPlantilla({ id: 'plataformas_lago', nombre: 'Plataformas flotantes', icono: '🍄', desc: 'Lago con una cadena de plataformas flotantes que suben hasta la meta (solo plataformas).',
    tam: 512, bioma: 'tropical',
    aplicar(esc, rng) {
      esc.terreno.agua = { activa: true, nivel: 0, color: null };
      generarTerreno(esc, { tipo: 'archipielago', escala: 160, altura: 14, octavas: 4, base: -3 });
      allanarArea(esc, -150, 0, 30, 4);
      crearElemento(esc, 'inicio', -150, 0).rotY = 90;
      let x = -120, z = 0, y = 4, dir = 0;
      const colores = ['#c0392b', '#e67e22', '#8e44ad', '#16a085', '#2980b9'];
      for (let k = 0; k < 22; k++) {
        dir += rng.range(-0.6, 0.6);
        x += Math.cos(dir) * rng.range(9, 14); z += Math.sin(dir) * rng.range(9, 14);
        y += rng.range(0.5, 2.6);
        const suelo = alturaEn(esc, x, z);
        const p = crearElemento(esc, 'plataforma', x, z, { ancho: rng.pick([5, 6, 8]), fondo: rng.pick([5, 6, 8]), grosor: 1.2, borde: rng.pick(['#5fa04a', '#7bc96f', '#e9d8a6']), color: colores[k % colores.length] });
        p.y = Math.max(1, y - Math.max(0, suelo));
        if (k % 3 === 1) { const m = crearElemento(esc, 'moneda', x, z); m.y = p.y + 2; }
      }
      const meta = crearElemento(esc, 'meta', x + 8, z, { ancho: 8, alto: 5 });
      const pf = crearElemento(esc, 'plataforma', x + 8, z, { ancho: 12, fondo: 12, grosor: 1.5, color: '#f1c40f', borde: '#ffffff' });
      pf.y = Math.max(1, y - Math.max(0, alturaEn(esc, x + 8, z)));
      meta.y = pf.y; meta.rotY = 90;
      for (let k = 0; k < 6; k++) { const s = buscarSitio(esc, rng, (xx, zz) => alturaEn(esc, xx, zz) > 1.5); if (s) crearElemento(esc, 'bosque', s.x, s.z, { radio: 18, especie: 'palmera_datilera', densidad: 5 }); }
    } });

  registrarPlantilla({ id: 'islas', nombre: 'Archipiélago', icono: '🏝', desc: 'Islas tropicales con playas y palmeras.', tam: 2048, bioma: 'tropical',
    aplicar(esc, rng) {
      esc.terreno.agua = { activa: true, nivel: 0, color: null };
      generarTerreno(esc, { tipo: 'archipielago', escala: 420, altura: 60, octavas: 6, base: -6 });
      for (let k = 0; k < 16; k++) { const s = buscarSitio(esc, rng, (x, z) => { const h = alturaEn(esc, x, z); return h > 3 && h < 30; }); if (s) crearElemento(esc, 'bosque', s.x, s.z, { radio: rng.int(20, 60), especie: 'palmera_datilera', densidad: rng.range(2, 6) }); }
    } });

  registrarPlantilla({ id: 'montanas', nombre: 'Cordillera', icono: '🏔', desc: 'Montañas escarpadas con cumbres nevadas y un valle.', tam: 4096, bioma: 'templado',
    aplicar(esc, rng) {
      esc.terreno.agua = { activa: true, nivel: 8, color: null };
      esc.terreno.rocaPared = 'mezcla';
      generarTerreno(esc, { tipo: 'montanas', escala: 1100, altura: 420, octavas: 7, riscos: 0.8 });
      ponerRiscosEnCumbres(esc, rng, 10, 160, 10, 45);
      for (let k = 0; k < 18; k++) { const s = buscarSitio(esc, rng, (x, z) => { const h = alturaEn(esc, x, z); return h > 12 && h < 150; }); if (s) crearElemento(esc, 'bosque', s.x, s.z, { radio: rng.int(60, 160), especie: rng.pick(['pinsapo', 'pino_pinonero']), densidad: rng.range(1.5, 4) }); }
    } });

  registrarPlantilla({ id: 'desierto', nombre: 'Desierto', icono: '🏜', desc: 'Dunas, mesetas rocosas y un oasis.', tam: 2048, bioma: 'desierto',
    aplicar(esc, rng) {
      generarTerreno(esc, { tipo: 'dunas', escala: 500, altura: 50, octavas: 5 });
      const oasis = buscarSitio(esc, rng, () => true);
      if (oasis) { crearElemento(esc, 'lago', oasis.x, oasis.z, { radio: 35, color: '#2b8a8f' }); crearElemento(esc, 'bosque', oasis.x, oasis.z, { radio: 60, especie: 'palmera_datilera', densidad: 2 }); }
      for (let k = 0; k < 12; k++) { const s = buscarSitio(esc, rng, () => true); if (s) crearElemento(esc, 'bosque', s.x, s.z, { radio: rng.int(30, 80), especie: 'cactus', densidad: 0.6, rocas: 0.4 }); }
    } });

  registrarPlantilla({ id: 'volcan', nombre: 'Volcán', icono: '🌋', desc: 'Isla volcánica con cráter, ceniza y roca.', tam: 2048, bioma: 'volcanico',
    aplicar(esc) {
      esc.terreno.agua = { activa: true, nivel: 3, color: null };
      generarTerreno(esc, { tipo: 'crater', escala: 300, altura: 260, octavas: 5 });
    } });

  // Relieve llamativo: cañones, acantilados, desfiladeros, mesas y tepuis. Piden detalle alto (513², resMin) para que
  // las paredes queden verticales: con menos puntos serían laderas. El diálogo «Nuevo» lo propone al elegirlas.
  // Áreas de riscos en las laderas altas y empinadas (los peñascos 3D eligen dentro los sitios más empinados)
  function ponerRiscosEnCumbres(esc, rng, n, radio, altoMin, altoMax) {
    const r = rangoAlturas(esc), corte = r.min + (r.max - r.min) * 0.5;
    const puestos = [];
    for (let k = 0; k < n; k++) {
      const s = buscarSitio(esc, rng, (x, z) => alturaEn(esc, x, z) > corte && sobreAgua(esc, x, z, 3)
        && puestos.every(p => Math.hypot(p.x - x, p.z - z) > radio * 1.5), 400);
      if (!s) continue;
      puestos.push(s);
      crearElemento(esc, 'riscos', s.x, s.z, { radio, cantidad: Math.round(radio / 12), altoMin, altoMax, piedra: 'auto', pendiente: true, semilla: rng.int(1, 99999) });
    }
  }
  function bosquesDonde(esc, rng, n, filtro, props) {
    for (let k = 0; k < n; k++) { const s = buscarSitio(esc, rng, filtro, 300); if (s) crearElemento(esc, 'bosque', s.x, s.z, props(rng)); }
  }
  function llano(esc, x, z, r) {
    const h0 = alturaEn(esc, x, z);
    return [[r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => Math.abs(alturaEn(esc, x + a, z + b) - h0) < r * 0.25);
  }
  registrarPlantilla({ id: 'gran_canon', nombre: 'Gran Cañón', icono: '🏜', resMin: 513, tam: 2048, bioma: 'desierto',
    desc: 'Altiplano desértico cortado por cañones de paredes en escalones, con agujas de roca en el fondo.',
    aplicar(esc, rng) {
      esc.terreno.cotaNieve = 100000;   // las cimas son del mismo suelo que el llano (no roca ni nieve)
      generarTerreno(esc, { tipo: 'canones', escala: 650, altura: 120, octavas: 5 });
      const r = rangoAlturas(esc);
      bosquesDonde(esc, rng, 10, (x, z) => alturaEn(esc, x, z) > r.max - 30 && llano(esc, x, z, 20), g => ({ radio: g.int(30, 70), especie: 'cactus', densidad: 0.5, rocas: 0.5 }));
      bosquesDonde(esc, rng, 6, (x, z) => alturaEn(esc, x, z) < r.min + 15 && llano(esc, x, z, 10), g => ({ radio: g.int(15, 30), especie: 'palmera_datilera', densidad: 1.2 }));
      const v = buscarSitio(esc, rng, (x, z) => alturaEn(esc, x, z) > r.max - 25 && llano(esc, x, z, 15), 400);
      if (v) crearElemento(esc, 'camara', v.x, v.z, {});
    } });
  registrarPlantilla({ id: 'costa_acantilados', nombre: 'Costa de acantilados', icono: '🌊', resMin: 513, tam: 2048, bioma: 'templado',
    desc: 'Tierra que cae en vertical al mar, calas al pie de las paredes y farallones de roca en el agua.',
    aplicar(esc, rng) {
      esc.terreno.agua = { activa: true, nivel: 0, color: null };
      generarTerreno(esc, { tipo: 'acantilados', escala: 520, altura: 70, octavas: 5 });
      bosquesDonde(esc, rng, 14, (x, z) => alturaEn(esc, x, z) > 30 && llano(esc, x, z, 25), g => ({ radio: g.int(40, 110), especie: g.pick(['pino_pinonero', 'pinsapo']), densidad: g.range(1.2, 3) }));
      const v = buscarSitio(esc, rng, (x, z) => { const h = alturaEn(esc, x, z); return h > 25 && [[30, 0], [-30, 0], [0, 30], [0, -30]].some(([a, b]) => alturaEn(esc, x + a, z + b) < 0); }, 2000);
      if (v) crearElemento(esc, 'camara', v.x, v.z, {});
    } });
  registrarPlantilla({ id: 'desfiladeros', nombre: 'Desfiladeros', icono: '⛰', resMin: 513, tam: 2048, bioma: 'templado',
    desc: 'Montañas con crestas cortadas por gargantas estrechas y profundas de paredes verticales.',
    aplicar(esc, rng) {
      esc.terreno.rocaPared = 'mezcla';
      generarTerreno(esc, { tipo: 'desfiladero', escala: 700, altura: 240, octavas: 6, riscos: 0.7 });
      ponerRiscosEnCumbres(esc, rng, 8, 90, 6, 26);
      const r = rangoAlturas(esc);
      bosquesDonde(esc, rng, 16, (x, z) => alturaEn(esc, x, z) < r.min + (r.max - r.min) * 0.45 && llano(esc, x, z, 20), g => ({ radio: g.int(40, 120), especie: g.pick(['pinsapo', 'liquidambar']), densidad: g.range(1.5, 3.5) }));
    } });
  registrarPlantilla({ id: 'valle_mesas', nombre: 'Valle de las mesas', icono: '🗿', resMin: 513, tam: 2048, bioma: 'desierto',
    desc: 'Llanura roja con mesas de paredes verticales en terrazas y agujas de roca sueltas.',
    aplicar(esc, rng) {
      esc.terreno.cotaNieve = 100000;   // las cimas son del mismo suelo que el llano (no roca ni nieve)
      generarTerreno(esc, { tipo: 'mesas', escala: 600, altura: 70, octavas: 5 });
      bosquesDonde(esc, rng, 12, (x, z) => alturaEn(esc, x, z) < 12 && llano(esc, x, z, 15), g => ({ radio: g.int(30, 80), especie: 'cactus', densidad: 0.5, rocas: 0.6 }));
    } });
  registrarPlantilla({ id: 'tepuis', nombre: 'Tepuis', icono: '🗻', resMin: 513, tam: 4096, bioma: 'tropical',
    desc: 'Selva con mesetas gigantes de paredes verticales de cientos de metros.',
    aplicar(esc, rng) {
      esc.terreno.cotaNieve = 100000;   // las cimas son del mismo suelo que el llano (no roca ni nieve)
      generarTerreno(esc, { tipo: 'tepuis', escala: 1200, altura: 320, octavas: 5 });
      bosquesDonde(esc, rng, 24, (x, z) => alturaEn(esc, x, z) < 40 && llano(esc, x, z, 25), g => ({ radio: g.int(60, 160), especie: 'palmera_datilera', densidad: g.range(1.5, 3.5) }));
    } });

  // Crea un escenario a partir de una plantilla
  function crear(opts) {
    opts = opts || {};
    const pl = PLANTILLAS[opts.plantilla || 'vacio'] || PLANTILLAS.vacio;
    const semilla = opts.semilla || Math.floor(Math.random() * 99999) + 1;
    // pl.fijo: tamaño y detalle que la plantilla necesita sí o sí (el nivel de plataformas: sus saltos se miden en la rejilla)
    if (pl.fijo) opts = Object.assign({}, opts, pl.fijo);
    const res = opts.res || pl.resMin;   // pl.resMin: detalle que la plantilla pide si no se elige otro
    const esc = crearVacio(Object.assign({}, opts, { res, semilla, tam: opts.tam || pl.tam || 1024, bioma: opts.bioma || pl.bioma || 'templado', plantilla: pl.id }));
    esc.terreno.gen.semilla = semilla;
    pl.aplicar(esc, crearAzar(semilla * 31 + 7), opts);
    if (opts.nombre) esc.nombre = opts.nombre; else esc.nombre = pl.disenado ? pl.nombre : pl.nombre + ' ' + semilla; // los diseñados no dependen de la semilla
    return esc;
  }

  // ---------------------------------------------------------------------------
  // 9. Guardado: a objeto JSON y de vuelta
  // ---------------------------------------------------------------------------
  function serializar(esc, opts) {
    opts = opts || {};
    const o = Object.assign({}, esc);
    o.terreno = Object.assign({}, esc.terreno, { alturas: f32ABase64(esc.terreno.alturas), materiales: bytesABase64(esc.terreno.materiales),
      vegetacion: esc.terreno.vegetacion ? bytesABase64(esc.terreno.vegetacion) : undefined });
    o.caminos = copiaProfunda(esc.caminos);
    o.elementos = copiaProfunda(esc.elementos);
    o.glbs = {};
    for (const [k, v] of Object.entries(esc.glbs || {})) {
      o.glbs[k] = { nombre: v.nombre, tam: v.tam || 0 };
      if (opts.modelos && opts.modelos[k]) o.glbs[k].bytes = opts.modelos[k];
    }
    o.actualizado = new Date().toISOString();
    return o;
  }

  function deserializar(o) {
    if (typeof o === 'string') o = JSON.parse(o);
    if (!o || o.format !== FORMATO) throw new Error('No es un archivo de escenario (format = "' + FORMATO + '")');
    if ((o.version | 0) > VERSION) throw new Error('El escenario es de una versión más nueva (' + o.version + ')');
    const esc = crearVacio({ tam: o.terreno.tam, res: o.terreno.res, id: o.id });
    Object.assign(esc, copiaProfunda(Object.assign({}, o, { terreno: undefined, glbs: undefined })));
    const t = o.terreno;
    Object.assign(esc.terreno, copiaProfunda(Object.assign({}, t, { alturas: undefined, materiales: undefined, vegetacion: undefined })));
    const n = t.res * t.res;
    esc.terreno.alturas = typeof t.alturas === 'string' ? base64AF32(t.alturas) : new Float32Array(t.alturas || n);
    esc.terreno.materiales = typeof t.materiales === 'string' ? base64ABytes(t.materiales) : new Uint8Array(t.materiales || n);
    esc.terreno.vegetacion = typeof t.vegetacion === 'string' ? base64ABytes(t.vegetacion) : new Uint8Array(n);
    if (esc.terreno.alturas.length !== n || esc.terreno.materiales.length !== n || esc.terreno.vegetacion.length !== n) throw new Error('El terreno no tiene el tamaño esperado');
    esc.terreno.agua = Object.assign({ activa: false, nivel: 0, color: null }, t.agua || {});
    esc.ambiente = Object.assign(crearVacio().ambiente, o.ambiente || {});
    esc.enlaces = Object.assign({ rpgBase: RPG_BASE }, o.enlaces || {});
    esc.caminos = (o.caminos || []).map(c => Object.assign({ tramos: [], barreras: [] }, c)); esc.elementos = o.elementos || [];
    esc.glbs = {};
    const modelos = {};
    for (const [k, v] of Object.entries(o.glbs || {})) { esc.glbs[k] = { nombre: v.nombre, tam: v.tam || 0 }; if (v.bytes) modelos[k] = v.bytes; }
    // nextId seguro aunque el archivo venga editado a mano
    let max = esc.nextId | 0;
    for (const e of esc.elementos.concat(esc.caminos)) { const m = /_(\d+)$/.exec(e.id || ''); if (m) max = Math.max(max, +m[1] + 1); }
    esc.nextId = max;
    return { escenario: esc, modelos };
  }

  // Cambia la resolución o el tamaño del terreno remuestreando alturas y materiales
  function remuestrear(esc, res, tam) {
    const t = esc.terreno;
    tam = tam || t.tam; res = res || t.res;
    const viejo = { terreno: { tam: t.tam, res: t.res, alturas: t.alturas, materiales: t.materiales } };
    const nh = new Float32Array(res * res), nm = new Uint8Array(res * res), nv = new Uint8Array(res * res);
    const vv = t.vegetacion || new Uint8Array(t.res * t.res);
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      const x = -tam / 2 + i * tam / (res - 1), z = -tam / 2 + j * tam / (res - 1);
      if (dentro(viejo, x, z)) {
        nh[j * res + i] = alturaEn(viejo, x, z);
        const g = aRejilla(viejo, x, z);
        nm[j * res + i] = t.materiales[Math.round(g.gj) * t.res + Math.round(g.gi)];
        nv[j * res + i] = vv[Math.round(g.gj) * t.res + Math.round(g.gi)];
      } else nh[j * res + i] = alturaEn(viejo, x, z);
    }
    t.tam = tam; t.res = res; t.alturas = nh; t.materiales = nm; t.vegetacion = nv;
    return esc;
  }

  const API = {
    FORMATO, VERSION, RPG_BASE, nivelPlataformas, comprobarNivelPlataformas, SALTO, MATERIALES, MATERIAL_PIEDRA, ROCAS_PARED, piedraPared, riscosEnLaderas, perfilEscalones, BIOMAS, TIPOS, GRUPOS, PLANTILLAS, TIPOS_TERRENO, TIPOS_CAMINO, ESPECIES, ESTILOS_PUEBLO, ARBOLES_GLB, MEZCLA_BIOMA, registrarArbolGlb,
    mulberry32, crearAzar, crearRuido, hashTexto, clamp, lerp,
    registrarTipo, registrarPlantilla, leerRuta, escribirRuta, cfgPuebloPorDefecto, radioPueblo,
    crearVacio, crear, generarTerreno, paso, idx, xDe, aRejilla, dentro, alturaEn, sueloEn, pendienteIdx, rangoAlturas, rangoCache, olvidarRango,
    materialAuto, materialEn, esculpir, pintar, allanarArea, caida,
    PRADERA, VEG_NADA, codVegetacion, decodVegetacion, vegetacionEn, pintarVegetacion,
    TIPOS_BARRERA, LADOS, largoCamino, enTramo, superficieEn, proyectarEnCamino, caminoEn,
    crearCamino, muestrearCamino, rasante, ajustarTerrenoACamino, materialCamino, distanciaACamino,
    dentroTerrenoPueblo, atravesarPueblo,
    PUENTES, excavarLago, crucesCaminoRio, ajustarPuenteACamino, ponerPuentes, puentesDeCamino, terraplenesPuentes, puntoEnD, aguaEn, alturaCalzadaEn,
    esRio, profundidadRio, nivelesRio, mitadTerrenoPueblo, puntoSalidaPueblo, anguloLocalPueblo, conectarCaminosPueblo,
    crearElemento, buscarElemento, buscarCamino, quitar, duplicarElemento, radioElemento, prepararPueblo, copiaProfunda,
    serializar, deserializar, remuestrear, bytesABase64, base64ABytes
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else raiz.Escenario = API;
})(typeof window !== 'undefined' ? window : globalThis);
