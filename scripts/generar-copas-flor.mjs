// Genera texturas 1024x1024 RGBA para las copas de cerezo en flor y almendro en flor
// alineadas 1:1 con las UVs y silueta de las ramas del modelo `liquidambar.glb`,
// añadiendo ramilletes de flores de 5 pétalos con centros cálidos y ramitas leñosas.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const GLB_BASE = path.join(RAIZ, 'vendor', 'mundos', 'glb', 'arboles', 'liquidambar.glb');
const DESTINO = path.join(RAIZ, 'assets', 'texturas-ph');

function hash2d(x, y, sem) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(sem, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function ruidoSuave(x, y, escala, sem) {
  const sx = x / escala, sy = y / escala;
  const x0 = Math.floor(sx), y0 = Math.floor(sy);
  const fx = sx - x0, fy = sy - y0;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2d(x0, y0, sem), b = hash2d(x0 + 1, y0, sem);
  const c = hash2d(x0, y0 + 1, sem), d = hash2d(x0 + 1, y0 + 1, sem);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function lerpC(c1, c2, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * k),
    Math.round(c1[1] + (c2[1] - c1[1]) * k),
    Math.round(c1[2] + (c2[2] - c1[2]) * k)
  ];
}

function extraerTexturaCopaGlb(buf) {
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const imgIdx = gltf.materials?.[1]?.pbrMetallicRoughness?.baseColorTexture?.index ?? 1;
  const bv = gltf.bufferViews[gltf.images[imgIdx].bufferView];
  const off = binStart + (bv.byteOffset || 0);
  return buf.subarray(off, off + bv.byteLength);
}

function dibujarFlor5Petalos(rgba, w, h, cx, cy, radio, rot, colPétalo, colBorde, colCentro, colEstambre) {
  const rMax = Math.ceil(radio + 2);
  const x0 = Math.max(0, Math.floor(cx - rMax)), x1 = Math.min(w - 1, Math.ceil(cx + rMax));
  const y0 = Math.max(0, Math.floor(cy - rMax)), y1 = Math.min(h - 1, Math.ceil(cy + rMax));

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > radio * 1.08) continue;

      const ang = Math.atan2(dy, dx) + rot;
      // Contorno orgánico de 5 pétalos redondeados con pequeña muesca sakura
      const onda = 0.72 + 0.28 * Math.pow(Math.abs(Math.cos(2.5 * ang)), 0.72);
      const rLim = radio * onda;
      if (dist > rLim) continue;

      const idx = (y * w + x) * 4;
      const rn = dist / rLim;
      const aa = rn > 0.85 ? (1 - rn) / 0.15 : 1;

      let rgb;
      if (dist < radio * 0.18) {
        rgb = colEstambre;
      } else if (dist < radio * 0.34) {
        rgb = lerpC(colCentro, colPétalo, (dist - radio * 0.18) / (radio * 0.16));
      } else {
        rgb = lerpC(colPétalo, colBorde, Math.max(0, (rn - 0.35) / 0.65));
      }

      const aPrev = rgba[idx + 3] / 255;
      const mezcla = Math.min(1, aa * 0.88);
      if (aPrev > 0.08) {
        rgba[idx] = Math.round(rgba[idx] * (1 - mezcla) + rgb[0] * mezcla);
        rgba[idx + 1] = Math.round(rgba[idx + 1] * (1 - mezcla) + rgb[1] * mezcla);
        rgba[idx + 2] = Math.round(rgba[idx + 2] * (1 - mezcla) + rgb[2] * mezcla);
        rgba[idx + 3] = Math.max(rgba[idx + 3], Math.round(255 * aa));
      } else {
        rgba[idx] = rgb[0];
        rgba[idx + 1] = rgb[1];
        rgba[idx + 2] = rgb[2];
        rgba[idx + 3] = Math.round(255 * aa);
      }
    }
  }
}

function construirCopaEnFlor(baseRgba, w, h, paleta, semilla) {
  const out = new Uint8Array(baseRgba.length);
  const {
    sombraPetalo,
    medioPetalo,
    claroPetalo,
    centroFlor,
    estambreFlor,
    broteVerde,
    ramitaColor,
    umbralBrote
  } = paleta;

  // 1. Mapa rápido de distancia al fondo transparente para distinguir ramitas delgadas de masa de hojas
  const esTallo = new Uint8Array(w * h);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = (y * w + x) * 4;
      if (baseRgba[idx + 3] < 140) continue;
      const r = baseRgba[idx], g = baseRgba[idx + 1], b = baseRgba[idx + 2];
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      // Los tallos del atlas son grises/marrones poco saturados y finos
      if (sat <= 36 && lum >= 0.22 && lum <= 0.62) {
        let huecosCerca = 0;
        for (const [ox, oy] of [[-5, 0], [5, 0], [0, -5], [0, 5]]) {
          const nx = x + ox, ny = y + oy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h && baseRgba[(ny * w + nx) * 4 + 3] < 30) huecosCerca++;
        }
        if (huecosCerca >= 2) esTallo[y * w + x] = 1;
      }
    }
  }

  // 2. Recoloreado base orgánico manteniendo la luminancia de racimos y sombras suaves
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const idx = k * 4;
      const r = baseRgba[idx], g = baseRgba[idx + 1], b = baseRgba[idx + 2], a = baseRgba[idx + 3];
      out[idx + 3] = a;
      if (a <= 4) {
        out[idx] = claroPetalo[0];
        out[idx + 1] = claroPetalo[1];
        out[idx + 2] = claroPetalo[2];
        continue;
      }

      if (esTallo[k]) {
        const ruidoT = ruidoSuave(x, y, 4, semilla + 5);
        out[idx] = Math.round(ramitaColor[0] * (0.85 + ruidoT * 0.25));
        out[idx + 1] = Math.round(ramitaColor[1] * (0.85 + ruidoT * 0.25));
        out[idx + 2] = Math.round(ramitaColor[2] * (0.85 + ruidoT * 0.25));
        continue;
      }

      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const rRacimo = ruidoSuave(x, y, 20, semilla + 11);
      const rPetalo = ruidoSuave(x, y, 7, semilla + 37);
      const rGrano = ruidoSuave(x, y, 2.5, semilla + 73);
      const rBrote = ruidoSuave(x, y, 10, semilla + 109);

      const lumRel = Math.max(0, Math.min(1, (lum - 0.08) / 0.48));
      const luz = Math.max(0, Math.min(1, lumRel * 0.56 + rRacimo * 0.24 + rPetalo * 0.14 + rGrano * 0.06));

      let rgb;
      if (rBrote < umbralBrote && lumRel < 0.44) {
        rgb = lerpC(broteVerde[0], broteVerde[1], rPetalo);
      } else if (luz < 0.45) {
        rgb = lerpC(sombraPetalo, medioPetalo, luz / 0.45);
      } else {
        rgb = lerpC(medioPetalo, claroPetalo, (luz - 0.45) / 0.55);
      }

      out[idx] = rgb[0];
      out[idx + 1] = rgb[1];
      out[idx + 2] = rgb[2];
    }
  }

  // 3. Estampar flores redondeadas de 5 pétalos sobre los nodos con follaje del atlas
  // (mantiene estrictamente el encuadre de cada ramita sin cruzar bordes de celdas UV)
  const pasoFlor = 13;
  for (let gy = 260; gy < h - 12; gy += pasoFlor) {
    for (let gx = 12; gx < w - 12; gx += pasoFlor) {
      const hx = hash2d(gx, gy, semilla + 211);
      const hy = hash2d(gx, gy, semilla + 307);
      const cx = gx + (hx - 0.5) * 9;
      const cy = gy + (hy - 0.5) * 9;
      const ix = Math.round(cx), iy = Math.round(cy);
      if (ix < 8 || ix >= w - 8 || iy < 256 || iy >= h - 8) continue;
      const k = iy * w + ix;
      if (baseRgba[k * 4 + 3] < 165 || esTallo[k]) continue;

      // Comprobar que no estamos pegados al borde de otro racimo ni sobre un tallo desnudo
      const rBase = 5.4 + hash2d(gx, gy, semilla + 409) * 4.4;
      const rot = hash2d(gx, gy, semilla + 503) * Math.PI * 2;
      const tColor = hash2d(gx, gy, semilla + 601);
      const colCentro = tColor < 0.5 ? medioPetalo : claroPetalo;
      const colBorde = tColor < 0.35 ? sombraPetalo : medioPetalo;
      const colCorazon = centroFlor;
      dibujarFlor5Petalos(out, w, h, cx, cy, rBase, rot, colCentro, colBorde, colCorazon, estambreFlor);
    }
  }

  // 4. Sangrado de color en bordes transparentes para evitar halos oscuros con mipmaps y alphaTest
  const opacoMask = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) if (out[k * 4 + 3] > 110) opacoMask[k] = 1;
  const tmp = new Uint8Array(out);
  for (let p = 0; p < 5; p++) {
    const maskNext = new Uint8Array(opacoMask);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = y * w + x;
        if (opacoMask[k]) continue;
        let rS = 0, gS = 0, bS = 0, cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const nk = yy * w + xx;
            if (opacoMask[nk]) {
              const nIdx = nk * 4;
              rS += out[nIdx];
              gS += out[nIdx + 1];
              bS += out[nIdx + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          const idx = k * 4;
          tmp[idx] = Math.round(rS / cnt);
          tmp[idx + 1] = Math.round(gS / cnt);
          tmp[idx + 2] = Math.round(bS / cnt);
          maskNext[k] = 1;
        }
      }
    }
    out.set(tmp);
    opacoMask.set(maskNext);
  }

  return out;
}

async function main() {
  const bufGlb = await fs.readFile(GLB_BASE);
  const imgBuf = extraerTexturaCopaGlb(bufGlb);
  const { data, info } = await sharp(imgBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

  const variantes = [
    {
      carpeta: 'cerezo_copa',
      semilla: 101,
      paleta: {
        sombraPetalo: [204, 104, 144],
        medioPetalo: [246, 168, 200],
        claroPetalo: [255, 234, 243],
        centroFlor: [216, 74, 122],
        estambreFlor: [248, 206, 118],
        broteVerde: [[102, 142, 74], [140, 178, 96]],
        ramitaColor: [88, 62, 54],
        umbralBrote: 0.12
      }
    },
    {
      carpeta: 'almendro_copa',
      semilla: 202,
      paleta: {
        sombraPetalo: [216, 198, 208],
        medioPetalo: [250, 232, 240],
        claroPetalo: [255, 250, 249],
        centroFlor: [228, 134, 162],
        estambreFlor: [246, 204, 122],
        broteVerde: [[108, 150, 76], [150, 188, 102]],
        ramitaColor: [94, 68, 56],
        umbralBrote: 0.14
      }
    }
  ];

  for (const v of variantes) {
    const dir = path.join(DESTINO, v.carpeta);
    await fs.mkdir(dir, { recursive: true });
    const rgbaOut = construirCopaEnFlor(data, info.width, info.height, v.paleta, v.semilla);
    const destino = path.join(dir, 'diff.webp');
    await sharp(rgbaOut, { raw: { width: info.width, height: info.height, channels: 4 } })
      .webp({ quality: 92, alphaQuality: 100 })
      .toFile(destino);
    console.log(`  ✓ Generada copa en flor ${v.carpeta}/diff.webp (${info.width}x${info.height})`);
  }
}

main().catch(err => {
  console.error('Error generando copas en flor:', err);
  process.exit(1);
});
