// Descarga única de los módulos y assets necesarios de narcimarquez-eng/Mundos-
// (rama claude/world-generator-viewer-kk0hn3) hacia vendor/mundos/.
// Tras descargarlo, el juego trabaja y edita directamente sobre esta copia local.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DESTINO_JS = path.join(RAIZ, 'vendor', 'mundos', 'js');

const RAMA = 'claude/world-generator-viewer-kk0hn3';
const BASE_RAW = `https://raw.githubusercontent.com/narcimarquez-eng/Mundos-/${RAMA}/`;

const ARCHIVOS_JS = [
  'escenario-core.js',
  'escena-3d.js',
  'cielo-foto.js',
  'vegetacion.js',
  'pradera.js',
  'pradera-atlas.js',
  'pueblos3d.js',
  'rocas.js',
  'agua.js',
  'suelos.js',
  'texturas-lib.js',
  'casas-glb.js',
  'casa-madera.js',
  'puestos-datos.js',
  'three-puente.js',
  'arboles.js',
  'pueblo-edits.js',
  'village-core.js',
  'catalogo-rpg.js',
  'almacen.js'
];

const PREFIJO_ASSETS = `(globalThis.MUNDOS_ASSETS || 'vendor/mundos/')`;

function adaptarRutas(codigo, nombre) {
  let out = codigo;

  if (nombre === 'pueblos3d.js') {
    out = out.replace(/(['"])js\//g, '$1vendor/mundos/js/');
    return out;
  }

  // No tocar módulos con grandes bloques de datos o lógica pura sin rutas DOM
  if ([
    'arboles.js',
    'pradera-atlas.js',
    'puestos-datos.js',
    'casa-madera.js',
    'pueblo-edits.js',
    'three-puente.js',
    'catalogo-rpg.js',
    'almacen.js',
    'escenario-core.js',
    'pradera.js'
  ].includes(nombre)) {
    return out;
  }

  if (nombre === 'suelos.js' && !out.includes("crossOrigin = 'anonymous'")) {
    out = out.replace(
      'const im = new Image();',
      "const im = new Image(); im.crossOrigin = 'anonymous';"
    );
  }

  if (nombre === 'escena-3d.js' && !out.includes('globalThis.MUNDOS_ASSETS')) {
    out = out.replace(
      "if (ruta.startsWith('rpg:')) return (this.esc.enlaces.rpgBase || E.RPG_BASE).replace(/\\/?$/, '/') + ruta.slice(4);\n    return ruta;",
      `if (ruta.startsWith('rpg:')) return (this.esc.enlaces.rpgBase || E.RPG_BASE).replace(/\\/?$/, '/') + ruta.slice(4);\n    if (!/^(https?:|blob:|data:|local:|\\/)/i.test(ruta)) return ${PREFIJO_ASSETS} + ruta;\n    return ruta;`
    );
  }

  if (nombre === 'vegetacion.js') {
    out = out.replace(
      'this.o.loader.loadAsync(def.archivo)',
      `this.o.loader.loadAsync(/^(https?:|\\/)/i.test(def.archivo) ? def.archivo : ${PREFIJO_ASSETS} + def.archivo)`
    );
  }

  // Reemplazo seguro de literales 'assets/...' y 'glb/...'
  out = out.replace(/(["'`])((?:assets|glb)\/[^"'`]*)\1/g, (_, comilla, ruta) => {
    return `${PREFIJO_ASSETS} + ${comilla}${ruta}${comilla}`;
  });

  return out;
}

function necesitaAsset(ruta) {
  if (/^assets\/texturas\/miniaturas\//.test(ruta)) return false;
  if (/^assets\/(terreno|rocas|cielos|agua)\//.test(ruta)) return true;
  if (/^assets\/texturas\/(suelo|madera|piedra|muros|tejados|setos|agua)\//.test(ruta)) return true;
  if (/^glb\/(arboles|pueblo)\//.test(ruta)) return true;
  return false;
}

async function descargarTexto(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${url}`);
  return await res.text();
}

async function main() {
  await fs.mkdir(DESTINO_JS, { recursive: true });
  console.log(`Descargando ${ARCHIVOS_JS.length} módulos de Mundos- (${RAMA})...`);

  for (const nombre of ARCHIVOS_JS) {
    const url = `${BASE_RAW}js/${nombre}`;
    const original = await descargarTexto(url);
    const adaptado = adaptarRutas(original, nombre);
    await fs.writeFile(path.join(DESTINO_JS, nombre), adaptado, 'utf8');
    console.log(`  ✓ vendor/mundos/js/${nombre} (${Math.round(adaptado.length / 1024)} KB)`);
  }

  console.log('Descargando subconjunto de assets y glb de Mundos- a vendor/mundos/...');
  const treeUrl = `https://api.github.com/repos/narcimarquez-eng/Mundos-/git/trees/${RAMA}?recursive=1`;
  const treeRes = await fetch(treeUrl, { headers: { 'User-Agent': 'nuevasplataformas' } });
  if (!treeRes.ok) throw new Error(`HTTP ${treeRes.status} al listar árbol de Mundos-`);
  const tree = await treeRes.json();
  const archivos = (tree.tree || []).filter(n => n.type === 'blob' && necesitaAsset(n.path));

  let descargados = 0;
  const lotes = 8;
  for (let i = 0; i < archivos.length; i += lotes) {
    await Promise.all(archivos.slice(i, i + lotes).map(async item => {
      const dest = path.join(RAIZ, 'vendor', 'mundos', item.path);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      const res = await fetch(BASE_RAW + item.path);
      if (!res.ok) throw new Error(`HTTP ${res.status} en ${item.path}`);
      const buf = Buffer.from(await res.arrayBuffer());
      await fs.writeFile(dest, buf);
      descargados++;
    }));
  }
  console.log(`  ✓ ${descargados} archivos de assets/glb guardados en vendor/mundos/.`);
}

main().catch(err => {
  console.error('Error descargando Mundos-:', err);
  process.exit(1);
});
