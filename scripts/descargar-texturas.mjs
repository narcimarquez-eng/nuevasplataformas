// Descarga texturas PBR CC0 de Poly Haven (https://polyhaven.com/textures) para plataformas y elementos,
// y las convierte a WebP de 512 px para cargar rápido tanto en PC como en móvil.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DESTINO = path.join(RAIZ, 'assets', 'texturas-ph');

const TEXTURAS = {
  madera: ['weathered_brown_planks'],
  piedra: ['rock_boulder_dry'],
  islote_templado: ['aerial_grass_rock'],
  islote_otono: ['forest_leaves_02'],
  islote_desierto: ['sand_01'],
  islote_nevado: ['snow_02'],
  islote_volcanico: ['rock_06'],
  ropa_denim: ['denim_fabric'],
  ropa_algodon: ['cotton_jersey', 'waffle_pique_cotton', 'fabric_pattern_07'],
  ropa_punto: ['knitted_fleece', 'wool_boucle', 'fabric_pattern_05'],
  ropa_cuero: ['brown_leather', 'fabric_leather_02'],
  ropa_guante: ['leather_white', 'fabric_leather_01'],
  corteza_cerezo: ['sakura_bark']
};

const MAPAS = [
  [['Diffuse', 'diffuse'], 'diff'],
  [['nor_gl', 'Normal', 'normal_gl'], 'nor'],
  [['Rough', 'roughness'], 'rough']
];

async function descargarBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

function buscarUrlMapa(datos, clavesPh) {
  for (const clavePh of clavesPh) {
    const grupo = datos?.[clavePh]?.['1k'];
    const url = grupo?.jpg?.url || grupo?.png?.url;
    if (url) return url;
  }
  return null;
}

async function descargarEntrada(clave, candidatos) {
  const errores = [];
  for (const idPh of candidatos) {
    try {
      const resApi = await fetch(`https://api.polyhaven.com/files/${idPh}`);
      if (!resApi.ok) throw new Error(`HTTP ${resApi.status} en API Poly Haven`);
      const datos = await resApi.json();

      const urls = {};
      for (const [clavesPh, sufijo] of MAPAS) {
        const url = buscarUrlMapa(datos, clavesPh);
        if (!url) throw new Error(`Falta mapa ${clavesPh.join('/')} 1k jpg/png en ${idPh}`);
        urls[sufijo] = url;
      }

      const carpeta = path.join(DESTINO, clave);
      await fs.mkdir(carpeta, { recursive: true });
      const info = { fuente: idPh, licencia: 'CC0 Poly Haven' };

      for (const [, sufijo] of MAPAS) {
        const buf = await descargarBuffer(urls[sufijo]);
        const rutaRel = `assets/texturas-ph/${clave}/${sufijo}.webp`;
        const rutaAbs = path.join(RAIZ, rutaRel);
        const calidad = sufijo === 'nor' ? 88 : 82;
        await sharp(buf)
          .resize(512, 512, { fit: 'cover' })
          .webp({ quality: calidad })
          .toFile(rutaAbs);
        info[sufijo] = rutaRel;
      }
      return info;
    } catch (err) {
      errores.push(`${idPh}: ${err.message}`);
    }
  }
  throw new Error(`Ningún candidato válido para ${clave}: ${errores.join(' | ')}`);
}

async function existeArchivo(ruta) {
  return fs.stat(ruta).then(s => s.isFile() && s.size > 0).catch(() => false);
}

async function main() {
  await fs.mkdir(DESTINO, { recursive: true });
  let manifiestoPrev = {};
  try {
    manifiestoPrev = JSON.parse(await fs.readFile(path.join(DESTINO, 'manifiesto.json'), 'utf8'));
  } catch {}
  const manifiesto = {};

  for (const [clave, candidatos] of Object.entries(TEXTURAS)) {
    const rutas = ['diff', 'nor', 'rough'].map(s => `assets/texturas-ph/${clave}/${s}.webp`);
    const yaCompleta = (await Promise.all(rutas.map(r => existeArchivo(path.join(RAIZ, r))))).every(Boolean);
    if (yaCompleta && manifiestoPrev[clave]?.fuente) {
      manifiesto[clave] = manifiestoPrev[clave];
      console.log(`  • Ya existe ${clave} (${manifiesto[clave].fuente})`);
      continue;
    }
    const info = await descargarEntrada(clave, candidatos);
    manifiesto[clave] = info;
    console.log(`  ✓ Poly Haven ${clave} (${info.fuente}) -> diff/nor/rough 512px WebP`);
  }

  await fs.writeFile(path.join(DESTINO, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2), 'utf8');
  console.log('Manifiesto guardado en assets/texturas-ph/manifiesto.json');
}

main().catch(err => {
  console.error('Error descargando texturas Poly Haven:', err);
  process.exit(1);
});
