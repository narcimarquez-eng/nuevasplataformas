// Descarga los 4 aldeanos seleccionados de narcimarquez-eng/Armaduras-glb (rama ccr-063f7737-0xseqy)
// y los optimiza para el juego de plataformas: conserva solo las animaciones necesarias,
// limpia los accessors huérfanos y comprime las texturas embebidas con sharp a WebP (máx. 512 px).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DESTINO = path.join(RAIZ, 'assets', 'personajes');

const RAMA = 'ccr-063f7737-0xseqy';
const BASE_URL = `https://raw.githubusercontent.com/narcimarquez-eng/Armaduras-glb/${RAMA}/personajes/aldeanos/`;

const MODELOS = [
  { origen: 'sport.glb', destino: 'aldeano_sport.glb', nombre: 'Sofía · Deporte' },
  { origen: 'streetwear.glb', destino: 'aldeano_streetwear.glb', nombre: 'Álex · Urbano' },
  { origen: 'winter.glb', destino: 'aldeano_winter.glb', nombre: 'Hugo · Invierno' },
  { origen: 'summer.glb', destino: 'aldeano_summer.glb', nombre: 'Lucía · Verano' }
];

const ANIMACIONES_UTILES = new Set([
  'idle',
  'walk',
  'run',
  'jump',
  'crouch',
  'swim',
  'victory',
  'backflip',
  'hit'
]);

function limpiarAnimaciones(doc) {
  const root = doc.getRoot();
  const candidatos = new Set();

  for (const anim of [...root.listAnimations()]) {
    if (ANIMACIONES_UTILES.has(anim.getName())) continue;
    for (const s of anim.listSamplers()) {
      const inp = s.getInput();
      const out = s.getOutput();
      if (inp) candidatos.add(inp);
      if (out) candidatos.add(out);
    }
    anim.dispose();
  }

  // Eliminar accessors que solo dependían de las animaciones descartadas
  for (const acc of candidatos) {
    const refs = acc.listParents().filter(p => p !== root);
    if (refs.length === 0) acc.dispose();
  }
}

async function comprimirTexturas(doc) {
  doc.createExtension(EXTTextureWebP);
  for (const tex of doc.getRoot().listTextures()) {
    const img = tex.getImage();
    if (!img || !img.byteLength) continue;
    const webp = await sharp(Buffer.from(img))
      .resize({ width: 384, height: 384, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();
    tex.setImage(new Uint8Array(webp));
    tex.setMimeType('image/webp');
  }
}

async function main() {
  await fs.mkdir(DESTINO, { recursive: true });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

  for (const mod of MODELOS) {
    const url = BASE_URL + mod.origen;
    console.log(`Descargando ${mod.origen}...`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${url}`);
    const bytesOrigen = new Uint8Array(await res.arrayBuffer());
    const kbAntes = Math.round(bytesOrigen.byteLength / 1024);

    const doc = await io.readBinary(bytesOrigen);
    limpiarAnimaciones(doc);
    await comprimirTexturas(doc);

    const bytesFinal = await io.writeBinary(doc);
    const kbDespues = Math.round(bytesFinal.byteLength / 1024);
    const rutaSalida = path.join(DESTINO, mod.destino);
    await fs.writeFile(rutaSalida, bytesFinal);

    const animsFinal = doc.getRoot().listAnimations().map(a => a.getName());
    console.log(
      `  ✓ ${mod.destino} (${mod.nombre}): ${kbAntes} KB -> ${kbDespues} KB | anims (${animsFinal.length}): ${animsFinal.join(', ')}`
    );
  }

  console.log('Personajes listos en assets/personajes/.');
}

main().catch(err => {
  console.error('Error preparando personajes:', err);
  process.exit(1);
});
