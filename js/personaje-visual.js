// Personajes jugables: mascota estilizada procedural, autómata solar desbloqueable y 4 aldeanos (.glb) + 5 trajes.
// Gestiona carga en caché, subclips de salto, transiciones de animación, squash & stretch y sombra proyectada.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { METADATOS_PERSONAJES, CATALOGO_TRAJES } from './progreso.js';

export const CATALOGO_PERSONAJES = METADATOS_PERSONAJES;
export { CATALOGO_TRAJES };

function crearTexturaSombra() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  g.addColorStop(0, 'rgba(10, 16, 24, 0.58)');
  g.addColorStop(0.6, 'rgba(10, 16, 24, 0.25)');
  g.addColorStop(1, 'rgba(10, 16, 24, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const CACHE_TEX_ROPA = new Map();
const CACHE_MATS_MASCOTA = new Map();

function cargarTexRopa(clave, sufijo, srgb, rx = 2, ry = 2) {
  const k = `${clave}/${sufijo}/${rx}x${ry}`;
  if (!CACHE_TEX_ROPA.has(k)) {
    const t = new THREE.TextureLoader().load(`assets/texturas-ph/${clave}/${sufijo}.webp`);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    CACHE_TEX_ROPA.set(k, t);
  }
  return CACHE_TEX_ROPA.get(k);
}

function crearTexturaOjo() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 256);

  // Sombra sutil superior en la esclerótica
  const som = ctx.createLinearGradient(0, 50, 0, 130);
  som.addColorStop(0, 'rgba(148, 163, 184, 0.45)');
  som.addColorStop(1, 'rgba(248, 250, 252, 0)');
  ctx.fillStyle = som;
  ctx.fillRect(0, 0, 256, 256);

  const cx = 128;
  const cy = 128;
  // Anillo exterior oscuro del iris
  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.fillStyle = '#0f294a';
  ctx.fill();

  // Gradiente del iris azul vivo
  const gradIris = ctx.createRadialGradient(cx, cy + 6, 8, cx, cy, 41);
  gradIris.addColorStop(0, '#60a5fa');
  gradIris.addColorStop(0.55, '#2563eb');
  gradIris.addColorStop(1, '#1d4ed8');
  ctx.beginPath();
  ctx.arc(cx, cy, 40, 0, Math.PI * 2);
  ctx.fillStyle = gradIris;
  ctx.fill();

  // Pupila profunda
  ctx.beginPath();
  ctx.arc(cx, cy, 20, 0, Math.PI * 2);
  ctx.fillStyle = '#070b14';
  ctx.fill();

  // Brillos especulares dobles
  ctx.beginPath();
  ctx.arc(cx - 13, cy - 15, 9, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx + 12, cy + 12, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fill();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function crearTexturaPiel() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f6c39b';
  ctx.fillRect(0, 0, 256, 128);
  // Rubor cálido sutil en las mejillas frontales (+Z queda hacia x ~ 102 y 154 tras rotar -PI/2)
  for (const x of [98, 158]) {
    const g = ctx.createRadialGradient(x, 74, 2, x, 74, 22);
    g.addColorStop(0, 'rgba(239, 108, 96, 0.34)');
    g.addColorStop(1, 'rgba(239, 108, 96, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 24, 50, 48, 48);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function obtenerMaterialesMascota(trajeId = 'clasico') {
  const traje = CATALOGO_TRAJES.find(t => t.id === trajeId) || CATALOGO_TRAJES[0];
  if (CACHE_MATS_MASCOTA.has(traje.id)) return CACHE_MATS_MASCOTA.get(traje.id);

  const matDenim = new THREE.MeshPhysicalMaterial({
    map: cargarTexRopa('ropa_denim', 'diff', true, 6, 6),
    normalMap: cargarTexRopa('ropa_denim', 'nor', false, 6, 6),
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: cargarTexRopa('ropa_denim', 'rough', false, 6, 6),
    roughness: 0.92,
    color: traje.denim,
    sheen: 0.55,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color('#93c5fd')
  });

  const matCamisa = new THREE.MeshPhysicalMaterial({
    map: cargarTexRopa('ropa_algodon', 'diff', true, 7, 7),
    normalMap: cargarTexRopa('ropa_algodon', 'nor', false, 7, 7),
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: cargarTexRopa('ropa_algodon', 'rough', false, 7, 7),
    roughness: 0.9,
    color: traje.camisa,
    sheen: 0.62,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color('#fca5a5')
  });

  const matGorra = matCamisa.clone();
  matGorra.color = new THREE.Color(traje.gorra);

  const matBufanda = new THREE.MeshPhysicalMaterial({
    map: cargarTexRopa('ropa_punto', 'diff', true, 5, 3),
    normalMap: cargarTexRopa('ropa_punto', 'nor', false, 5, 3),
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: cargarTexRopa('ropa_punto', 'rough', false, 5, 3),
    roughness: 0.95,
    color: traje.bufanda,
    sheen: 0.72,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color('#fde68a')
  });

  const matCuero = new THREE.MeshStandardMaterial({
    map: cargarTexRopa('ropa_cuero', 'diff', true, 3, 3),
    normalMap: cargarTexRopa('ropa_cuero', 'nor', false, 3, 3),
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: cargarTexRopa('ropa_cuero', 'rough', false, 3, 3),
    roughness: 0.62,
    metalness: 0.06,
    color: traje.cuero
  });

  const matCueroOscuro = new THREE.MeshStandardMaterial({
    map: cargarTexRopa('ropa_cuero', 'diff', true, 3, 3),
    normalMap: cargarTexRopa('ropa_cuero', 'nor', false, 3, 3),
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: cargarTexRopa('ropa_cuero', 'rough', false, 3, 3),
    roughness: 0.68,
    metalness: 0.05,
    color: '#7c4c2b'
  });

  const matGuante = new THREE.MeshPhysicalMaterial({
    map: cargarTexRopa('ropa_guante', 'diff', true, 2, 2),
    normalMap: cargarTexRopa('ropa_guante', 'nor', false, 2, 2),
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: cargarTexRopa('ropa_guante', 'rough', false, 2, 2),
    roughness: 0.74,
    color: '#f8fafc',
    sheen: 0.35,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color('#ffffff')
  });

  const matMetalOro = new THREE.MeshStandardMaterial({
    color: '#f5b935',
    roughness: 0.24,
    metalness: 0.84
  });

  const matPespunte = new THREE.MeshStandardMaterial({
    color: '#a8763e',
    roughness: 0.78
  });

  const matCordon = new THREE.MeshStandardMaterial({
    color: '#dfd0b8',
    roughness: 0.8
  });

  const matSuela = new THREE.MeshStandardMaterial({
    color: '#1f2937',
    roughness: 0.88,
    metalness: 0.06
  });

  const matPiel = new THREE.MeshStandardMaterial({
    map: crearTexturaPiel(),
    roughness: 0.62,
    metalness: 0.02
  });

  const matPielLisa = new THREE.MeshStandardMaterial({
    color: '#f6c39b',
    roughness: 0.62,
    metalness: 0.02
  });

  const matPelo = new THREE.MeshStandardMaterial({
    color: '#4a2c18',
    roughness: 0.8
  });

  const matOjo = new THREE.MeshStandardMaterial({
    map: crearTexturaOjo(),
    roughness: 0.14,
    metalness: 0.05
  });

  const pack = {
    traje,
    matDenim,
    matCamisa,
    matGorra,
    matBufanda,
    matCuero,
    matCueroOscuro,
    matGuante,
    matMetalOro,
    matPespunte,
    matCordon,
    matSuela,
    matPiel,
    matPielLisa,
    matPelo,
    matOjo
  };
  CACHE_MATS_MASCOTA.set(traje.id, pack);
  return pack;
}

function construirAccesorioCabeza(accesorio) {
  if (!accesorio) return null;
  const g = new THREE.Group();
  const matOro = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.22, metalness: 0.88 });
  if (accesorio === 'pluma') {
    const curva = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.24, 0.16, 0.04),
      new THREE.Vector3(0.31, 0.32, -0.04),
      new THREE.Vector3(0.28, 0.48, -0.18)
    ]);
    const tallo = new THREE.Mesh(new THREE.TubeGeometry(curva, 12, 0.012, 6, false), matOro);
    const hoja = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.30, 8),
      new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.55 })
    );
    hoja.scale.set(0.45, 1, 1.1);
    hoja.position.set(0.29, 0.34, -0.07);
    hoja.rotation.set(-0.42, 0, -0.22);
    g.add(tallo, hoja);
  } else if (accesorio === 'diadema') {
    const aro = new THREE.Mesh(new THREE.TorusGeometry(0.302, 0.018, 8, 24).rotateX(Math.PI / 2), matOro);
    aro.position.set(0, 0.145, 0.0);
    aro.rotation.x = -0.09;
    const gema = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.055, 0),
      new THREE.MeshStandardMaterial({ color: '#2dd4bf', emissive: '#0d9488', emissiveIntensity: 0.45, roughness: 0.18, metalness: 0.3 })
    );
    gema.position.set(0, 0.19, 0.30);
    g.add(aro, gema);
  } else if (accesorio === 'gafas') {
    const matMontura = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4, metalness: 0.4 });
    const matLente = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.45, roughness: 0.12, metalness: 0.7 });
    const cinta = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.018, 8, 24).rotateX(Math.PI / 2), matMontura);
    cinta.position.set(0, 0.19, 0);
    cinta.rotation.x = -0.14;
    g.add(cinta);
    for (const sx of [-1, 1]) {
      const marco = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.036, 16).rotateX(Math.PI / 2), matMontura);
      marco.position.set(sx * 0.095, 0.225, 0.285);
      marco.rotation.x = -0.22;
      const lente = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.04, 16).rotateX(Math.PI / 2), matLente);
      lente.position.copy(marco.position);
      lente.rotation.copy(marco.rotation);
      g.add(marco, lente);
    }
  } else if (accesorio === 'corona') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.10, 20), matOro);
    base.position.set(0, 0.40, -0.01);
    g.add(base);
    const matRubi = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#991b1b', emissiveIntensity: 0.4, roughness: 0.2 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pico = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.13, 6), matOro);
      pico.position.set(Math.sin(a) * 0.185, 0.50, -0.01 + Math.cos(a) * 0.185);
      const joya = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), matRubi);
      joya.position.set(Math.sin(a) * 0.198, 0.40, -0.01 + Math.cos(a) * 0.198);
      g.add(pico, joya);
    }
  }
  return g;
}

function formaRedondeada(ancho, alto, radio) {
  const s = new THREE.Shape();
  const hw = ancho * 0.5;
  const hh = alto * 0.5;
  const r = Math.min(radio, hw, hh);
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function geoSuelaBota() {
  const s = new THREE.Shape();
  // Contorno anatómico en plano XZ (Z positivo hacia la puntera)
  s.moveTo(-0.088, -0.10);
  s.quadraticCurveTo(-0.098, 0.02, -0.095, 0.11);
  s.quadraticCurveTo(-0.085, 0.215, 0, 0.22);
  s.quadraticCurveTo(0.085, 0.215, 0.095, 0.11);
  s.quadraticCurveTo(0.098, 0.02, 0.088, -0.10);
  s.quadraticCurveTo(0.065, -0.145, 0, -0.145);
  s.quadraticCurveTo(-0.065, -0.145, -0.088, -0.10);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2
  });
  g.rotateX(Math.PI / 2);
  g.computeBoundingBox();
  // Base exacta en y = 0 para apoyar limpio sobre el suelo
  g.translate(0, -g.boundingBox.min.y, 0);
  return g;
}

function construirMascota(trajeId = 'clasico') {
  const M = obtenerMaterialesMascota(trajeId);
  const raiz = new THREE.Group();
  const cuerpoPivote = new THREE.Group();
  raiz.add(cuerpoPivote);

  // 1. Torso en capas reales: camisa de algodón interior + peto vaquero encima
  const perfilCamisa = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.01),
    new THREE.Vector2(0.275, 0.11),
    new THREE.Vector2(0.265, 0.24),
    new THREE.Vector2(0.235, 0.34),
    new THREE.Vector2(0.14, 0.39),
    new THREE.Vector2(0.0, 0.40)
  ];
  const camisa = new THREE.Mesh(new THREE.LatheGeometry(perfilCamisa, 22), M.matCamisa);
  camisa.position.y = 0.63;
  cuerpoPivote.add(camisa);

  // Parte inferior del peto vaquero (cadera y cintura)
  const perfilCadera = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.21, 0.015),
    new THREE.Vector2(0.275, 0.10),
    new THREE.Vector2(0.285, 0.22),
    new THREE.Vector2(0.272, 0.295),
    new THREE.Vector2(0.0, 0.295)
  ];
  const cadera = new THREE.Mesh(new THREE.LatheGeometry(perfilCadera, 22), M.matDenim);
  cadera.position.y = 0.455;
  cuerpoPivote.add(cadera);

  // Cinturón/ribete cosido en la cintura del peto
  const pespunteCintura = new THREE.Mesh(
    new THREE.TorusGeometry(0.273, 0.012, 8, 26).rotateX(Math.PI / 2),
    M.matPespunte
  );
  pespunteCintura.position.y = 0.745;
  cuerpoPivote.add(pespunteCintura);

  // Pechera frontal del peto vaquero (extrusión biselada adaptada al pecho)
  const geoPechera = new THREE.ExtrudeGeometry(formaRedondeada(0.29, 0.22, 0.045), {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 2
  });
  const pechera = new THREE.Mesh(geoPechera, M.matDenim);
  pechera.position.set(0, 0.815, 0.185);
  pechera.rotation.x = -0.14;
  cuerpoPivote.add(pechera);

  // Espaldera trasera del peto
  const geoEspalda = new THREE.ExtrudeGeometry(formaRedondeada(0.26, 0.19, 0.04), {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2
  });
  const espaldera = new THREE.Mesh(geoEspalda, M.matDenim);
  espaldera.position.set(0, 0.80, -0.245);
  espaldera.rotation.x = 0.12;
  cuerpoPivote.add(espaldera);

  // Bolsillo delantero con pespunte dorado
  const bolsillo = new THREE.Mesh(
    new THREE.ExtrudeGeometry(formaRedondeada(0.145, 0.095, 0.02), {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2
    }),
    M.matDenim
  );
  bolsillo.position.set(0, 0.795, 0.258);
  bolsillo.rotation.x = -0.14;
  cuerpoPivote.add(bolsillo);

  const costuraBolsillo = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.01, 0.022), M.matPespunte);
  costuraBolsillo.position.set(0, 0.842, 0.262);
  costuraBolsillo.rotation.x = -0.14;
  cuerpoPivote.add(costuraBolsillo);

  // Dos tirantes curvados por encima de los hombros + 2 botones metálicos dorados
  for (const sx of [-1, 1]) {
    const curvaTirante = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.12, 0.90, 0.255),
      new THREE.Vector3(sx * 0.135, 0.995, 0.16),
      new THREE.Vector3(sx * 0.14, 1.035, 0.02),
      new THREE.Vector3(sx * 0.13, 0.985, -0.14),
      new THREE.Vector3(sx * 0.115, 0.86, -0.225)
    ]);
    const tirante = new THREE.Mesh(new THREE.TubeGeometry(curvaTirante, 18, 0.032, 8, false), M.matDenim);
    tirante.scale.set(1.25, 0.68, 1.0);
    cuerpoPivote.add(tirante);

    const boton = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.022, 16).rotateX(Math.PI / 2), M.matMetalOro);
    boton.position.set(sx * 0.122, 0.895, 0.278);
    boton.rotation.x = -0.14;
    cuerpoPivote.add(boton);
  }

  // 2. Mochila de cuero de explorador (esculpida y biselada, sin aristas de caja)
  const mochila = new THREE.Group();
  mochila.position.set(0, 0.78, -0.255);
  cuerpoPivote.add(mochila);

  const cuerpoMochila = new THREE.Mesh(
    new THREE.ExtrudeGeometry(formaRedondeada(0.28, 0.30, 0.075), {
      depth: 0.13,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 3
    }),
    M.matCuero
  );
  cuerpoMochila.position.set(0, 0, -0.14);
  mochila.add(cuerpoMochila);

  const solapaMochila = new THREE.Mesh(
    new THREE.ExtrudeGeometry(formaRedondeada(0.295, 0.14, 0.055), {
      depth: 0.155,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.02,
      bevelSegments: 2
    }),
    M.matCueroOscuro
  );
  solapaMochila.position.set(0, 0.085, -0.155);
  mochila.add(solapaMochila);

  for (const sx of [-1, 1]) {
    const correaMoch = new THREE.Mesh(
      new THREE.ExtrudeGeometry(formaRedondeada(0.036, 0.16, 0.01), {
        depth: 0.018,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 1
      }),
      M.matCueroOscuro
    );
    correaMoch.position.set(sx * 0.085, -0.02, -0.178);
    mochila.add(correaMoch);

    const hebilla = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 12), M.matMetalOro);
    hebilla.position.set(sx * 0.085, -0.04, -0.175);
    mochila.add(hebilla);
  }

  // 3. Bufanda de punto articulada en 3 segmentos + flecos
  const bufandaAro = new THREE.Mesh(
    new THREE.TorusGeometry(0.195, 0.062, 12, 24).rotateX(Math.PI / 2),
    M.matBufanda
  );
  bufandaAro.position.set(0, 1.005, 0.01);
  bufandaAro.scale.set(1.06, 0.92, 1.02);
  cuerpoPivote.add(bufandaAro);

  const bufandaAroSup = new THREE.Mesh(
    new THREE.TorusGeometry(0.178, 0.048, 10, 22).rotateX(Math.PI / 2),
    M.matBufanda
  );
  bufandaAroSup.position.set(0, 1.045, 0.02);
  cuerpoPivote.add(bufandaAroSup);

  const nudoBufanda = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), M.matBufanda);
  nudoBufanda.position.set(0.11, 1.01, -0.165);
  nudoBufanda.scale.set(1.1, 0.85, 1.05);
  cuerpoPivote.add(nudoBufanda);

  const bufandaSegs = [];
  let padreSeg = nudoBufanda;
  for (let i = 0; i < 3; i++) {
    const segGrupo = new THREE.Group();
    segGrupo.position.set(i === 0 ? 0.02 : 0, 0, i === 0 ? -0.045 : -0.155);
    const anchoS = 0.13 - i * 0.012;
    const largoS = 0.16;
    const cinta = new THREE.Mesh(
      new THREE.ExtrudeGeometry(formaRedondeada(anchoS, 0.036, 0.015), {
        depth: largoS,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 2
      }),
      M.matBufanda
    );
    cinta.position.z = -largoS;
    segGrupo.add(cinta);

    if (i === 2) {
      for (const fx of [-0.038, -0.012, 0.014, 0.04]) {
        const fleco = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.045, 4, 6).rotateX(Math.PI / 2), M.matBufanda);
        fleco.position.set(fx, 0, -largoS - 0.03);
        segGrupo.add(fleco);
      }
    }
    padreSeg.add(segGrupo);
    bufandaSegs.push(segGrupo);
    padreSeg = segGrupo;
  }

  // 4. Cabeza esculpida, rostro expresivo y gorra de tela
  const cabeza = new THREE.Group();
  cabeza.position.set(0, 1.28, 0.02);
  cuerpoPivote.add(cabeza);

  // Cráneo con forma orgánica suavemente ahusada hacia barbilla
  const perfilCabeza = [
    new THREE.Vector2(0.0, -0.26),
    new THREE.Vector2(0.14, -0.24),
    new THREE.Vector2(0.25, -0.16),
    new THREE.Vector2(0.295, -0.04),
    new THREE.Vector2(0.29, 0.09),
    new THREE.Vector2(0.23, 0.21),
    new THREE.Vector2(0.12, 0.275),
    new THREE.Vector2(0.0, 0.29)
  ];
  const craneo = new THREE.Mesh(new THREE.LatheGeometry(perfilCabeza, 24), M.matPiel);
  craneo.rotation.y = -Math.PI / 2;
  craneo.scale.set(0.98, 1.0, 1.02);
  cabeza.add(craneo);

  // Nariz estilizada redondeada
  const nariz = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 14), M.matPielLisa);
  nariz.scale.set(1.05, 0.88, 1.1);
  nariz.position.set(0, -0.04, 0.298);
  cabeza.add(nariz);

  // Orejas laterales
  for (const sx of [-1, 1]) {
    const oreja = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), M.matPielLisa);
    oreja.scale.set(0.48, 1.1, 0.78);
    oreja.position.set(sx * 0.285, -0.025, 0.01);
    oreja.rotation.z = sx * -0.18;
    cabeza.add(oreja);
  }

  // Cabello castaño en patillas y nuca bajo la gorra
  for (const sx of [-1, 1]) {
    const patilla = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.075, 6, 10), M.matPelo);
    patilla.position.set(sx * 0.245, 0.015, 0.125);
    patilla.rotation.z = sx * 0.18;
    patilla.rotation.x = 0.22;
    cabeza.add(patilla);
  }
  const nucaPelo = new THREE.Mesh(
    new THREE.SphereGeometry(0.285, 18, 12, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.35, Math.PI * 0.42),
    M.matPelo
  );
  nucaPelo.rotation.y = Math.PI;
  nucaPelo.position.set(0, -0.01, -0.02);
  cabeza.add(nucaPelo);

  // Bigote simpático curvado + cejas expresivas
  const curvaBigote = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.145, -0.088, 0.225),
    new THREE.Vector3(-0.07, -0.118, 0.285),
    new THREE.Vector3(0, -0.095, 0.298),
    new THREE.Vector3(0.07, -0.118, 0.285),
    new THREE.Vector3(0.145, -0.088, 0.225)
  ]);
  const bigote = new THREE.Mesh(new THREE.TubeGeometry(curvaBigote, 20, 0.027, 8, false), M.matPelo);
  bigote.scale.set(1.0, 0.85, 0.85);
  cabeza.add(bigote);

  // Ojos pintados en alta resolución + párpados superiores para parpadeo natural
  const parpados = [];
  const ojos = [];
  for (const sx of [-1, 1]) {
    const grupoOjo = new THREE.Group();
    grupoOjo.position.set(sx * 0.105, 0.032, 0.242);
    grupoOjo.rotation.y = sx * 0.16;

    const globo = new THREE.Mesh(new THREE.SphereGeometry(0.072, 18, 14), M.matOjo);
    // rotY(-PI/2) alinea u=0.5 (centro de la textura del iris) con +Z
    globo.rotation.y = -Math.PI / 2;
    globo.scale.set(0.68, 1.18, 0.92);
    grupoOjo.add(globo);
    ojos.push(globo);

    const parpado = new THREE.Mesh(
      new THREE.SphereGeometry(0.077, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
      M.matPielLisa
    );
    parpado.scale.set(0.95, 1.18, 0.72);
    parpado.rotation.x = -1.05; // Abierto en reposo
    grupoOjo.add(parpado);
    parpados.push(parpado);

    const ceja = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.072, 4, 8).rotateZ(Math.PI / 2), M.matPelo);
    ceja.position.set(0, 0.095, 0.035);
    ceja.rotation.z = sx * -0.16;
    grupoOjo.add(ceja);

    cabeza.add(grupoOjo);
  }

  // Gorra abullonada de tela (Lathe) + banda cosida + visera biselada + escudo dorado
  const perfilGorra = [
    new THREE.Vector2(0.285, 0.0),
    new THREE.Vector2(0.325, 0.055),
    new THREE.Vector2(0.33, 0.135),
    new THREE.Vector2(0.275, 0.215),
    new THREE.Vector2(0.155, 0.265),
    new THREE.Vector2(0.0, 0.275)
  ];
  const copaGorra = new THREE.Mesh(new THREE.LatheGeometry(perfilGorra, 24), M.matGorra);
  copaGorra.position.set(0, 0.11, -0.01);
  copaGorra.rotation.x = -0.09;
  cabeza.add(copaGorra);

  const bandaGorra = new THREE.Mesh(
    new THREE.TorusGeometry(0.292, 0.022, 8, 24).rotateX(Math.PI / 2),
    M.matGorra
  );
  bandaGorra.position.set(0, 0.117, -0.008);
  bandaGorra.rotation.x = -0.09;
  cabeza.add(bandaGorra);

  const formaVisera = new THREE.Shape();
  formaVisera.moveTo(-0.255, 0);
  formaVisera.quadraticCurveTo(-0.265, 0.16, 0, 0.205);
  formaVisera.quadraticCurveTo(0.265, 0.16, 0.255, 0);
  formaVisera.quadraticCurveTo(0, 0.055, -0.255, 0);
  const visera = new THREE.Mesh(
    new THREE.ExtrudeGeometry(formaVisera, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.008,
      bevelSegments: 2
    }),
    M.matGorra
  );
  visera.rotation.x = Math.PI / 2 - 0.12;
  visera.position.set(0, 0.133, 0.215);
  cabeza.add(visera);

  const parcheGorra = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.09, 0.022, 18).rotateX(Math.PI / 2),
    M.matGuante
  );
  parcheGorra.position.set(0, 0.245, 0.292);
  parcheGorra.rotation.x = -0.24;
  cabeza.add(parcheGorra);

  const emblema = new THREE.Mesh(
    new THREE.CylinderGeometry(0.054, 0.058, 0.026, 6).rotateX(Math.PI / 2),
    M.matMetalOro
  );
  emblema.position.set(0, 0.247, 0.302);
  emblema.rotation.x = -0.24;
  cabeza.add(emblema);

  const accCabeza = construirAccesorioCabeza(M.traje?.accesorio);
  if (accCabeza) cabeza.add(accCabeza);

  // 5. Brazos de algodón rojo con puño y guantes esculpidos
  const brazoIzq = new THREE.Group();
  brazoIzq.position.set(0.268, 0.925, 0.0);
  const brazoDer = new THREE.Group();
  brazoDer.position.set(-0.268, 0.925, 0.0);

  for (const [idx, b] of [brazoIzq, brazoDer].entries()) {
    const sx = idx === 0 ? 1 : -1;
    const hombro = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 12), M.matCamisa);
    b.add(hombro);

    const perfilManga = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.082, 0.0),
      new THREE.Vector2(0.088, -0.09),
      new THREE.Vector2(0.072, -0.19),
      new THREE.Vector2(0.084, -0.23),
      new THREE.Vector2(0.0, -0.23)
    ];
    const manga = new THREE.Mesh(new THREE.LatheGeometry(perfilManga, 14), M.matCamisa);
    manga.position.y = -0.02;
    b.add(manga);

    const punoGuante = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.072, 0.055, 14),
      M.matGuante
    );
    punoGuante.position.y = -0.265;
    b.add(punoGuante);

    const palma = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), M.matGuante);
    palma.scale.set(0.92, 1.12, 1.05);
    palma.position.set(0, -0.34, 0.015);
    b.add(palma);

    const pulgar = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.045, 6, 8), M.matGuante);
    pulgar.position.set(-sx * 0.068, -0.32, 0.058);
    pulgar.rotation.set(0.45, 0, sx * -0.55);
    b.add(pulgar);

    cuerpoPivote.add(b);
  }

  // 6. Piernas vaqueras con dobladillo y botas de cuero esculpidas (suelas exactas en y = 0)
  const piernaIzq = new THREE.Group();
  piernaIzq.position.set(0.135, 0.50, 0);
  const piernaDer = new THREE.Group();
  piernaDer.position.set(-0.135, 0.50, 0);

  const geoSuela = geoSuelaBota();
  for (const p of [piernaIzq, piernaDer]) {
    const caderaPierna = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), M.matDenim);
    p.add(caderaPierna);

    // Pernera vaquera con dobladillo en el tobillo
    const perfilPernera = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.105, 0.0),
      new THREE.Vector2(0.112, -0.10),
      new THREE.Vector2(0.102, -0.19),
      new THREE.Vector2(0.116, -0.22),
      new THREE.Vector2(0.108, -0.25),
      new THREE.Vector2(0.0, -0.25)
    ];
    const pernera = new THREE.Mesh(new THREE.LatheGeometry(perfilPernera, 16), M.matDenim);
    p.add(pernera);

    const costuraBajo = new THREE.Mesh(
      new THREE.TorusGeometry(0.111, 0.005, 6, 18).rotateX(Math.PI / 2),
      M.matPespunte
    );
    costuraBajo.position.y = -0.225;
    p.add(costuraBajo);

    // Grupo de bota con y = -0.50 exactamente en la base de la suela
    const bota = new THREE.Group();
    bota.position.set(0, -0.50, 0);
    p.add(bota);

    const suela = new THREE.Mesh(geoSuela, M.matSuela);
    bota.add(suela);

    const empeine = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.145, 8, 16).rotateX(Math.PI / 2), M.matCuero);
    empeine.scale.set(1.02, 0.78, 1.0);
    empeine.position.set(0, 0.095, 0.032);
    bota.add(empeine);

    const puntera = new THREE.Mesh(new THREE.SphereGeometry(0.092, 16, 12), M.matCuero);
    puntera.scale.set(1.02, 0.76, 1.15);
    puntera.position.set(0, 0.098, 0.118);
    bota.add(puntera);

    const canaBota = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.098, 0.16, 16), M.matCuero);
    canaBota.position.set(0, 0.185, -0.015);
    bota.add(canaBota);

    const cuelloBota = new THREE.Mesh(
      new THREE.TorusGeometry(0.094, 0.025, 10, 18).rotateX(Math.PI / 2),
      M.matCueroOscuro
    );
    cuelloBota.position.set(0, 0.258, -0.015);
    bota.add(cuelloBota);

    // Cordones delanteros sobre lengüeta
    for (const cy of [0.155, 0.195, 0.23]) {
      const cordon = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.068, 4, 6).rotateZ(Math.PI / 2), M.matCordon);
      cordon.position.set(0, cy, 0.082);
      bota.add(cordon);
    }

    cuerpoPivote.add(p);
  }

  raiz.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return {
    raiz,
    cuerpoPivote,
    cabeza,
    brazoIzq,
    brazoDer,
    piernaIzq,
    piernaDer,
    bufandaCola: bufandaSegs[0],
    bufandaSegs,
    ojos,
    parpados
  };
}

function construirAutomata(trajeId = 'clasico') {
  const traje = CATALOGO_TRAJES.find(t => t.id === trajeId) || CATALOGO_TRAJES[0];
  const raiz = new THREE.Group();
  const cuerpoPivote = new THREE.Group();
  raiz.add(cuerpoPivote);

  const colorAcento = traje.id === 'clasico' ? '#14b8a6' : traje.camisa;
  const matChasis = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.28, metalness: 0.72 });
  const matAcento = new THREE.MeshStandardMaterial({ color: colorAcento, roughness: 0.34, metalness: 0.58 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.22, metalness: 0.65 });
  const matOro = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.24, metalness: 0.85 });
  const matEnergia = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#06b6d4',
    emissiveIntensity: 1.35,
    roughness: 0.15
  });

  // Torso capsular redondeado + núcleo solar frontal + mochila propulsora doble
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.30, 10, 20), matChasis);
  torso.position.y = 0.74;
  cuerpoPivote.add(torso);

  const faja = new THREE.Mesh(new THREE.CylinderGeometry(0.272, 0.265, 0.14, 20), matAcento);
  faja.position.y = 0.68;
  cuerpoPivote.add(faja);

  const nucleo = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 18).rotateX(Math.PI / 2), matEnergia);
  nucleo.position.set(0, 0.80, 0.25);
  cuerpoPivote.add(nucleo);

  const aroNucleo = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.014, 8, 20), matOro);
  aroNucleo.position.set(0, 0.80, 0.258);
  cuerpoPivote.add(aroNucleo);

  const llamasPropulsor = [];
  for (const sx of [-1, 1]) {
    const tobera = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.28, 14), matOscuro);
    tobera.position.set(sx * 0.12, 0.77, -0.25);
    tobera.rotation.x = 0.14;
    cuerpoPivote.add(tobera);

    const llama = new THREE.Mesh(
      new THREE.ConeGeometry(0.068, 0.26, 12),
      new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.85 })
    );
    llama.rotation.x = Math.PI + 0.14;
    llama.position.set(sx * 0.12, 0.56, -0.28);
    llama.scale.setScalar(0.35);
    cuerpoPivote.add(llama);
    llamasPropulsor.push(llama);
  }

  // Cabeza redondeada con visor panorámico y antena solar
  const cabeza = new THREE.Group();
  cabeza.position.set(0, 1.24, 0.02);
  cuerpoPivote.add(cabeza);

  const casco = new THREE.Mesh(new THREE.SphereGeometry(0.285, 22, 18), matChasis);
  casco.scale.set(1.06, 0.94, 1.0);
  cabeza.add(casco);

  const franjaCasco = new THREE.Mesh(new THREE.TorusGeometry(0.278, 0.022, 8, 22).rotateY(Math.PI / 2), matAcento);
  cabeza.add(franjaCasco);

  const visor = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.22, 8, 16).rotateZ(Math.PI / 2), matOscuro);
  visor.scale.set(1, 1, 0.55);
  visor.position.set(0, 0.02, 0.225);
  cabeza.add(visor);

  const ojos = [];
  for (const sx of [-1, 1]) {
    const ojo = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.045, 6, 10), matEnergia);
    ojo.position.set(sx * 0.09, 0.025, 0.282);
    cabeza.add(ojo);
    ojos.push(ojo);
  }

  const mastilAntena = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.18, 8), matOro);
  mastilAntena.position.set(0, 0.34, -0.02);
  cabeza.add(mastilAntena);
  const puntaAntena = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), matEnergia);
  puntaAntena.position.set(0, 0.44, -0.02);
  cabeza.add(puntaAntena);

  const accCabeza = construirAccesorioCabeza(traje.accesorio);
  if (accCabeza) {
    accCabeza.position.y += 0.04;
    cabeza.add(accCabeza);
  }

  // Brazos y piernas articulados con base exacta en y = 0
  const brazoIzq = new THREE.Group();
  brazoIzq.position.set(0.31, 0.91, 0);
  const brazoDer = new THREE.Group();
  brazoDer.position.set(-0.31, 0.91, 0);
  for (const b of [brazoIzq, brazoDer]) {
    const hom = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), matOro);
    const ante = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.19, 8, 12), matChasis);
    ante.position.y = -0.15;
    const mano = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), matAcento);
    mano.position.y = -0.31;
    b.add(hom, ante, mano);
    cuerpoPivote.add(b);
  }

  const piernaIzq = new THREE.Group();
  piernaIzq.position.set(0.135, 0.48, 0);
  const piernaDer = new THREE.Group();
  piernaDer.position.set(-0.135, 0.48, 0);
  const geoSuela = geoSuelaBota();
  for (const p of [piernaIzq, piernaDer]) {
    const muslo = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.20, 8, 12), matOscuro);
    muslo.position.y = -0.16;
    const bota = new THREE.Group();
    bota.position.set(0, -0.48, 0);
    const suela = new THREE.Mesh(geoSuela, matEnergia);
    const empeine = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.14, 8, 14).rotateX(Math.PI / 2), matAcento);
    empeine.scale.set(1.04, 0.82, 1.0);
    empeine.position.set(0, 0.10, 0.03);
    bota.add(suela, empeine);
    p.add(muslo, bota);
    cuerpoPivote.add(p);
  }

  raiz.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return {
    raiz,
    cuerpoPivote,
    cabeza,
    brazoIzq,
    brazoDer,
    piernaIzq,
    piernaDer,
    ojos,
    puntaAntena,
    llamasPropulsor
  };
}

/**
 * Construye una silueta holográfica translúcida para el fantasma guía «Ver cómo cruzar» o fantasma de récord.
 */
export function construirMallaFantasma(opts = {}) {
  const {
    colorHolo = '#38bdf8',
    colorBrillo = '#fde047',
    opacityHolo = 0.48,
    opacityBrillo = 0.72
  } = opts || {};
  const grupo = new THREE.Group();
  const matHolo = new THREE.MeshBasicMaterial({
    color: colorHolo,
    transparent: true,
    opacity: opacityHolo,
    depthWrite: false
  });
  const matBrillo = new THREE.MeshBasicMaterial({
    color: colorBrillo,
    transparent: true,
    opacity: opacityBrillo,
    depthWrite: false
  });

  const cuerpo = new THREE.Group();
  grupo.add(cuerpo);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.36, 8, 16), matHolo);
  torso.position.y = 0.76;
  const cabeza = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 14), matHolo);
  cabeza.position.set(0, 1.28, 0.02);
  const visera = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.22), matBrillo);
  visera.position.set(0, 1.38, 0.16);
  cuerpo.add(torso, cabeza, visera);

  const brazoIzq = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.24, 6, 10), matHolo);
  brazoIzq.position.set(0.29, 0.82, 0);
  const brazoDer = brazoIzq.clone();
  brazoDer.position.x = -0.29;
  const piernaIzq = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.28, 6, 10), matHolo);
  piernaIzq.position.set(0.13, 0.28, 0);
  const piernaDer = piernaIzq.clone();
  piernaDer.position.x = -0.13;
  cuerpo.add(brazoIzq, brazoDer, piernaIzq, piernaDer);

  const aroPie = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.52, 24).rotateX(-Math.PI / 2),
    matBrillo
  );
  aroPie.position.y = 0.04;
  grupo.add(aroPie);

  grupo.renderOrder = 8;
  return { grupo, cuerpo, brazoIzq, brazoDer, piernaIzq, piernaDer, aroPie, matHolo, matBrillo };
}

export class GestorPersonaje {
  constructor(escena, opts = {}) {
    this.escena = escena;
    this.grupoRaiz = new THREE.Group();
    this.grupoRaiz.name = 'jugador';
    this.escena.add(this.grupoRaiz);

    this.grupoModelo = new THREE.Group();
    this.grupoModelo.name = 'jugador_modelo';
    this.grupoRaiz.add(this.grupoModelo);

    // Sombra proyectada circular bajo los pies para precisar cada aterrizaje
    const matSombra = new THREE.MeshBasicMaterial({
      map: crearTexturaSombra(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    this.sombra = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.35).rotateX(-Math.PI / 2), matSombra);
    this.sombra.renderOrder = 3;
    this.escena.add(this.sombra);

    // Anillo vertical de aterrizaje en el aire (celeste en suelo firme/plataforma; coral de aviso sobre agua/abismo)
    this.anilloAterrizaje = new THREE.Group();
    this.matAnilloExt = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4
    });
    this.matAnilloCentro = new THREE.MeshBasicMaterial({
      color: '#f8fafc',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4
    });
    const aroExt = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.64, 32).rotateX(-Math.PI / 2), this.matAnilloExt);
    const puntoCentro = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20).rotateX(-Math.PI / 2), this.matAnilloCentro);
    aroExt.renderOrder = 5;
    puntoCentro.renderOrder = 5;
    this.anilloAterrizaje.add(aroExt, puntoCentro);
    this.anilloAterrizaje.visible = false;
    this.escena.add(this.anilloAterrizaje);

    // Flecha guía discreta 3D apuntando hacia el siguiente tramo de la ruta / meta
    const shFlecha = new THREE.Shape();
    shFlecha.moveTo(0, 0.24);
    shFlecha.lineTo(0.22, -0.14);
    shFlecha.lineTo(0.08, -0.06);
    shFlecha.lineTo(0, -0.18);
    shFlecha.lineTo(-0.08, -0.06);
    shFlecha.lineTo(-0.22, -0.14);
    shFlecha.closePath();
    const geoFlecha = new THREE.ExtrudeGeometry(shFlecha, { depth: 0.04, bevelEnabled: false }).rotateX(-Math.PI / 2);
    this.matFlechaGuia = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    });
    this.flechaGuia = new THREE.Mesh(geoFlecha, this.matFlechaGuia);
    this.flechaGuia.renderOrder = 6;
    this.flechaGuia.visible = false;
    this.yawGuiaSuave = 0;
    this.escena.add(this.flechaGuia);

    // Aura visual para potenciadores activos y burbuja de escudo salvavidas
    this.burbujaEscudo = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 20, 14),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      })
    );
    this.burbujaEscudo.position.y = 0.88;
    this.burbujaEscudo.visible = false;
    this.grupoRaiz.add(this.burbujaEscudo);

    this.aroPoder = new THREE.Mesh(
      new THREE.RingGeometry(0.48, 0.72, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.aroPoder.position.y = 0.06;
    this.aroPoder.visible = false;
    this.grupoRaiz.add(this.aroPoder);

    // Halo cómico de estrellas giratorias al pincharse o salir lanzado por una trampa/enemigo
    this.haloMareo = new THREE.Group();
    this.haloMareo.position.y = 1.68;
    this.haloMareo.visible = false;
    const matEstMareo = new THREE.MeshBasicMaterial({ color: '#fde047' });
    const matChispaMareo = new THREE.MeshBasicMaterial({ color: '#fb7185' });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const estrella = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), i % 2 === 0 ? matEstMareo : matChispaMareo);
      estrella.position.set(Math.cos(a) * 0.44, (i % 2) * 0.06, Math.sin(a) * 0.44);
      this.haloMareo.add(estrella);
    }
    this.grupoRaiz.add(this.haloMareo);

    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.cacheGlb = new Map();

    this.personajeId = null;
    this.trajeId = opts.trajeInicial || 'clasico';
    this.activo = null;
    this.reloj = 0;
    this.fasePaso = 0;
    this.squashY = 1;
    this.enSueloPrev = true;
    this.temporizadorAterrizaje = 0;
    this.yawPrev = 0;
    this.alCambiarEstado = opts.alCambiarEstado || null;
  }

  async setTraje(trajeId) {
    const defT = CATALOGO_TRAJES.find(t => t.id === trajeId) || CATALOGO_TRAJES[0];
    if (this.trajeId === defT.id && this.activo) return defT;
    this.trajeId = defT.id;
    if (this.personajeId) {
      await this.seleccionar(this.personajeId, this.trajeId, true);
    }
    return defT;
  }

  async seleccionar(id, trajeOpcional = null, forzarReconstruir = false) {
    const def = CATALOGO_PERSONAJES.find(p => p.id === id) || CATALOGO_PERSONAJES[0];
    if (trajeOpcional) {
      const defT = CATALOGO_TRAJES.find(t => t.id === trajeOpcional);
      if (defT) this.trajeId = defT.id;
    }
    if (!forzarReconstruir && this.personajeId === def.id && this.activo) return def;

    if (def.tipo === 'mascota') {
      this._limpiarActivo();
      const m = construirMascota(this.trajeId);
      this.grupoModelo.add(m.raiz);
      this.activo = { tipo: 'mascota', partes: m };
      this.personajeId = def.id;
      this.alCambiarEstado && this.alCambiarEstado({ cargando: false, id: def.id, nombre: def.nombre, trajeId: this.trajeId });
      return def;
    }

    if (def.tipo === 'automata') {
      this._limpiarActivo();
      const m = construirAutomata(this.trajeId);
      this.grupoModelo.add(m.raiz);
      this.activo = { tipo: 'automata', partes: m };
      this.personajeId = def.id;
      this.alCambiarEstado && this.alCambiarEstado({ cargando: false, id: def.id, nombre: def.nombre, trajeId: this.trajeId });
      return def;
    }

    this.alCambiarEstado && this.alCambiarEstado({ cargando: true, id: def.id, nombre: def.nombre });
    try {
      let gltfPromise = this.cacheGlb.get(def.archivo);
      if (!gltfPromise) {
        gltfPromise = this.loader.loadAsync(def.archivo);
        this.cacheGlb.set(def.archivo, gltfPromise);
      }
      const gltf = await gltfPromise;

      this._limpiarActivo();
      const modelo = gltf.scene.clone(true);
      const trajeAct = CATALOGO_TRAJES.find(t => t.id === this.trajeId) || CATALOGO_TRAJES[0];
      modelo.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });

      const pivote = new THREE.Group();
      pivote.add(modelo);
      if (trajeAct.accesorio) {
        const acc = construirAccesorioCabeza(trajeAct.accesorio);
        if (acc) {
          acc.position.set(0, 1.38, 0.02);
          acc.scale.setScalar(0.88);
          pivote.add(acc);
        }
      }
      this.grupoModelo.add(pivote);

      const mixer = new THREE.AnimationMixer(modelo);
      const acciones = this._prepararAcciones(mixer, gltf.animations || []);
      const inicial = acciones.reposo || Object.values(acciones)[0];
      if (inicial) inicial.play();

      this.activo = {
        tipo: 'glb',
        pivote,
        modelo,
        mixer,
        acciones,
        accionActual: inicial || null,
        estadoAnim: 'reposo'
      };
      this.personajeId = def.id;
      this.alCambiarEstado && this.alCambiarEstado({ cargando: false, id: def.id, nombre: def.nombre, trajeId: this.trajeId });
      return def;
    } catch (err) {
      console.error('Error cargando personaje GLB:', err);
      this.alCambiarEstado && this.alCambiarEstado({ cargando: false, error: err.message, id: this.personajeId });
      if (!this.activo) return this.seleccionar('mascota');
      return def;
    }
  }

  _limpiarActivo() {
    while (this.grupoModelo.children.length) {
      this.grupoModelo.remove(this.grupoModelo.children[0]);
    }
    this.activo = null;
  }

  _prepararAcciones(mixer, anims) {
    const porNombre = {};
    for (const a of anims) porNombre[a.name] = a;

    const map = {};
    if (porNombre.idle) map.reposo = mixer.clipAction(porNombre.idle);
    if (porNombre.walk) map.andar = mixer.clipAction(porNombre.walk);
    if (porNombre.run) map.correr = mixer.clipAction(porNombre.run);
    if (porNombre.victory) map.victoria = mixer.clipAction(porNombre.victory);
    if (porNombre.swim) map.nadar = mixer.clipAction(porNombre.swim);

    if (porNombre.jump) {
      const clipSalto = porNombre.jump;
      const fps = 30;
      const fTotal = Math.max(12, Math.round(clipSalto.duration * fps));
      const f1 = Math.max(2, Math.round(fTotal * 0.28));
      const f2 = Math.max(f1 + 2, Math.round(fTotal * 0.66));

      const subSubida = THREE.AnimationUtils.subclip(clipSalto, 'salto_subida', 0, f1, fps);
      const subAire = THREE.AnimationUtils.subclip(clipSalto, 'salto_aire', f1, f2, fps);
      const subAter = THREE.AnimationUtils.subclip(clipSalto, 'salto_aterrizaje', f2, fTotal, fps);

      map.saltar = mixer.clipAction(subSubida);
      map.saltar.setLoop(THREE.LoopOnce, 1);
      map.saltar.clampWhenFinished = true;

      map.caer = mixer.clipAction(subAire);
      map.caer.setLoop(THREE.LoopPingPong, Infinity);

      map.aterrizaje = mixer.clipAction(subAter);
      map.aterrizaje.setLoop(THREE.LoopOnce, 1);
      map.aterrizaje.clampWhenFinished = true;
    }

    return map;
  }

  _cambiarAnimGlb(nombre, duracion = 0.14) {
    if (!this.activo || this.activo.tipo !== 'glb') return;
    if (this.activo.estadoAnim === nombre) return;
    const siguiente = this.activo.acciones[nombre] || this.activo.acciones.reposo;
    if (!siguiente) return;
    const anterior = this.activo.accionActual;
    siguiente.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (anterior && anterior !== siguiente) {
      anterior.crossFadeTo(siguiente, duracion, false);
    }
    this.activo.accionActual = siguiente;
    this.activo.estadoAnim = nombre;
  }

  actualizar(estado, dt, infoSombra, infoGuia = null) {
    const ySombra = typeof infoSombra === 'number' ? infoSombra : (infoSombra ? infoSombra.ySombra : estado.y);
    const sobrePeligro = !!(infoSombra && typeof infoSombra === 'object' && infoSombra.sobrePeligro);

    this.reloj += dt;
    this.grupoRaiz.position.set(estado.x, estado.y, estado.z);
    this.grupoRaiz.rotation.y = estado.yaw;

    // Squash & stretch expresivo al despegar, aterrizar o salir disparado en cañón
    if (!this.enSueloPrev && estado.enSuelo) {
      this.squashY = (estado.ultimoImpactoVel || 0) >= 13.5 ? 0.64 : 0.74;
      this.temporizadorAterrizaje = 0.18;
    } else if (this.enSueloPrev && !estado.enSuelo && estado.vy > 2) {
      this.squashY = 1.24;
    }
    if (estado.enCanon) {
      this.squashY = 1.22;
    }
    this.enSueloPrev = estado.enSuelo;
    this.squashY += (1 - this.squashY) * Math.min(1, dt * 13);
    this.temporizadorAterrizaje = Math.max(0, this.temporizadorAterrizaje - dt);

    const invXZ = 1 / Math.sqrt(Math.max(0.5, this.squashY));
    const velHoriz = Math.hypot(estado.vx, estado.vz);

    let dYaw = estado.yaw - this.yawPrev;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.yawPrev = estado.yaw;
    const inclinacionGiro = THREE.MathUtils.clamp(-dYaw * 2.2, -0.22, 0.22);

    // Sombra proyectada + anillo táctico vertical de aterrizaje en el aire
    const alturaSobreSuelo = Math.max(0, estado.y - ySombra);
    this.sombra.position.set(estado.x, ySombra + 0.04, estado.z);
    const escSombra = Math.max(0.45, 1 - alturaSobreSuelo * 0.075);
    this.sombra.scale.setScalar(escSombra);
    this.sombra.material.opacity = sobrePeligro ? 0.22 : Math.max(0.24, 0.9 - alturaSobreSuelo * 0.08);

    const mostrarAnillo = !estado.enSuelo && alturaSobreSuelo > 0.14 && !estado.metaAlcanzada;
    this.anilloAterrizaje.visible = mostrarAnillo;
    if (mostrarAnillo) {
      this.anilloAterrizaje.position.set(estado.x, ySombra + 0.05, estado.z);
      const escAnillo = THREE.MathUtils.clamp(1.04 - alturaSobreSuelo * 0.04, 0.62, 1.06);
      const pulso = sobrePeligro ? (1 + Math.sin(this.reloj * 14) * 0.08) : 1;
      this.anilloAterrizaje.scale.setScalar(escAnillo * pulso);
      this.matAnilloExt.color.set(sobrePeligro ? '#fb7185' : '#38bdf8');
      this.matAnilloCentro.color.set(sobrePeligro ? '#fdba74' : '#f8fafc');
      this.matAnilloExt.opacity = sobrePeligro ? 0.92 : THREE.MathUtils.clamp(0.45 + alturaSobreSuelo * 0.1, 0.5, 0.9);
      this.matAnilloCentro.opacity = sobrePeligro ? 0.78 : 0.72;
    }

    // Flecha guía discreta hacia la ruta / meta
    if (infoGuia && !estado.metaAlcanzada && !estado.tiempoAgotado) {
      this.flechaGuia.visible = true;
      let diffG = infoGuia.yawObjetivo - this.yawGuiaSuave;
      while (diffG > Math.PI) diffG -= Math.PI * 2;
      while (diffG < -Math.PI) diffG += Math.PI * 2;
      this.yawGuiaSuave += diffG * Math.min(1, dt * 10);
      const bob = infoGuia.desorientado ? Math.sin(this.reloj * 6.5) * 0.1 : 0;
      const distF = 1.12 + bob;
      this.flechaGuia.position.set(
        estado.x + Math.sin(this.yawGuiaSuave) * distF,
        estado.y + 0.11,
        estado.z + Math.cos(this.yawGuiaSuave) * distF
      );
      this.flechaGuia.rotation.y = this.yawGuiaSuave + Math.PI;
      const opObj = infoGuia.desorientado ? (0.72 + Math.sin(this.reloj * 6.5) * 0.14) : 0.28;
      this.matFlechaGuia.opacity += (opObj - this.matFlechaGuia.opacity) * Math.min(1, dt * 6);
      this.matFlechaGuia.color.set(infoGuia.desorientado ? '#fde047' : '#fbbf24');
    } else {
      this.flechaGuia.visible = false;
    }

    // Efectos de escudo, planeo suave, mareo cómico y potenciadores alrededor del personaje
    const pod = estado.poderes || {};
    this.burbujaEscudo.visible = !!pod.escudo;
    if (pod.escudo) {
      this.burbujaEscudo.scale.setScalar(1 + Math.sin(this.reloj * 4.5) * 0.04);
    }
    this.haloMareo.visible = !!estado.derrota;
    if (estado.derrota) {
      this.haloMareo.rotation.y = this.reloj * 9.5;
      this.haloMareo.rotation.z = Math.sin(this.reloj * 12) * 0.16;
    }
    const hayAura = (pod.turbo > 0) || (pod.supersalto > 0) || (pod.iman > 0)
      || (estado.tTurboPad > 0) || (estado.tImpulsoDash > 0) || !!estado.enPlaneo || !!estado.enPicado;
    this.aroPoder.visible = hayAura;
    if (hayAura) {
      const colAura = estado.enPicado
        ? '#e879f9'
        : (pod.turbo > 0 || estado.tTurboPad > 0 || estado.tImpulsoDash > 0)
          ? '#06b6d4'
          : pod.supersalto > 0
            ? '#22c55e'
            : estado.enPlaneo
              ? '#7dd3fc'
              : '#c084fc';
      this.aroPoder.material.color.set(colAura);
      this.aroPoder.position.y = estado.enPicado ? 0.65 : (estado.enPlaneo ? 0.92 : 0.06);
      this.aroPoder.scale.setScalar((estado.enPicado ? 1.35 : (estado.enPlaneo ? 1.25 : 1)) + Math.sin(this.reloj * 9) * 0.1);
    }

    if (!this.activo) return;

    if (this.activo.tipo === 'mascota' || this.activo.tipo === 'automata') {
      const m = this.activo.partes;
      const esAuto = this.activo.tipo === 'automata';
      m.cuerpoPivote.scale.set(invXZ, this.squashY, invXZ);
      m.cuerpoPivote.rotation.z += (inclinacionGiro - m.cuerpoPivote.rotation.z) * Math.min(1, dt * 10);

      if (!esAuto) {
        const cerrado = (this.reloj % 4.2) > 4.06;
        const rotParpado = cerrado ? 0.14 : -1.05;
        for (const pd of m.parpados || []) {
          pd.rotation.x += (rotParpado - pd.rotation.x) * Math.min(1, dt * 26);
        }
      } else {
        const propActivo = !estado.enSuelo || estado.tImpulsoDash > 0 || estado.enTobogan || velHoriz > 6.5;
        const escLlama = propActivo ? (0.85 + Math.sin(this.reloj * 28) * 0.25) : 0.22;
        for (const ll of m.llamasPropulsor || []) {
          ll.scale.set(0.8, escLlama, 0.8);
          ll.material.opacity = propActivo ? 0.88 : 0.28;
        }
        if (m.puntaAntena) {
          m.puntaAntena.scale.setScalar(1 + Math.sin(this.reloj * 6) * 0.12);
        }
      }

      let baseBufandaX = 0;
      let ampOndaBufanda = 0.08;
      let velOndaBufanda = 3.2;
      m.brazoIzq.rotation.z = 0;
      m.brazoDer.rotation.z = 0;

      if (estado.derrota) {
        if (estado.derrota.tipo === 'pinchazo') {
          // Bote cómico "¡AY!" encogiendo los pies y agitando brazos
          m.cuerpoPivote.position.y = 0.08;
          m.cuerpoPivote.rotation.x = -0.24;
          m.cuerpoPivote.rotation.z = Math.sin(this.reloj * 38) * 0.16;
          m.cabeza.rotation.x = -0.45;
          m.cabeza.rotation.y = Math.sin(this.reloj * 30) * 0.25;
          m.brazoIzq.rotation.x = -2.35;
          m.brazoDer.rotation.x = -2.35;
          m.brazoIzq.rotation.z = -0.85 + Math.sin(this.reloj * 40) * 0.25;
          m.brazoDer.rotation.z = 0.85 - Math.sin(this.reloj * 40) * 0.25;
          m.piernaIzq.rotation.x = -1.35 + Math.sin(this.reloj * 42) * 0.3;
          m.piernaDer.rotation.x = -1.35 - Math.sin(this.reloj * 42) * 0.3;
        } else {
          // Voltereta cómica en parábola al salir despedido fuera del camino
          m.cuerpoPivote.position.y = 0.15;
          m.cuerpoPivote.rotation.x = estado.derrota.t * 14.5;
          m.cuerpoPivote.rotation.z = Math.sin(estado.derrota.t * 12) * 0.55;
          m.cabeza.rotation.x = 0.25;
          m.brazoIzq.rotation.x = Math.sin(this.reloj * 28) * 1.4;
          m.brazoDer.rotation.x = -Math.sin(this.reloj * 28) * 1.4;
          m.brazoIzq.rotation.z = -1.1;
          m.brazoDer.rotation.z = 1.1;
          m.piernaIzq.rotation.x = -Math.sin(this.reloj * 28) * 1.1;
          m.piernaDer.rotation.x = Math.sin(this.reloj * 28) * 1.1;
        }
        baseBufandaX = 0.65;
        ampOndaBufanda = 0.38;
        velOndaBufanda = 24;
      } else if (estado.metaAlcanzada) {
        const saltoF = Math.abs(Math.sin(this.reloj * 7.5)) * 0.42;
        m.cuerpoPivote.position.y = saltoF;
        m.cuerpoPivote.rotation.x = Math.sin(this.reloj * 7.5) * 0.08;
        m.cuerpoPivote.rotation.z = Math.sin(this.reloj * 4.2) * 0.16;
        m.cabeza.rotation.x = -0.18 + Math.sin(this.reloj * 8.4) * 0.08;
        m.cabeza.rotation.y = Math.sin(this.reloj * 4.5) * 0.26;
        m.brazoIzq.rotation.x = -2.65 + Math.sin(this.reloj * 11) * 0.24;
        m.brazoDer.rotation.x = -2.65 - Math.sin(this.reloj * 11) * 0.24;
        m.brazoIzq.rotation.z = -0.35;
        m.brazoDer.rotation.z = 0.35;
        m.piernaIzq.rotation.x = 0.28 * Math.sin(this.reloj * 11);
        m.piernaDer.rotation.x = -0.28 * Math.sin(this.reloj * 11);
        baseBufandaX = 0.32;
        ampOndaBufanda = 0.28;
        velOndaBufanda = 14;
      } else if (estado.enCanon) {
        m.cuerpoPivote.position.y = 0.12;
        m.cuerpoPivote.rotation.x = this.reloj * 16;
        m.cabeza.rotation.x = 0.22;
        m.brazoIzq.rotation.x = -0.8;
        m.brazoDer.rotation.x = -0.8;
        m.piernaIzq.rotation.x = -0.9;
        m.piernaDer.rotation.x = -0.9;
        baseBufandaX = 0.72;
        ampOndaBufanda = 0.36;
        velOndaBufanda = 24;
      } else if (estado.enAgarre) {
        m.cuerpoPivote.position.y = 0.02;
        m.cuerpoPivote.rotation.x = 0.12;
        m.cabeza.rotation.x = -0.35;
        m.cabeza.rotation.y = Math.sin(this.reloj * 4) * 0.12;
        m.brazoIzq.rotation.x = -2.85;
        m.brazoDer.rotation.x = -2.85;
        m.piernaIzq.rotation.x = 0.25 + Math.sin(this.reloj * 6) * 0.12;
        m.piernaDer.rotation.x = 0.25 - Math.sin(this.reloj * 6) * 0.12;
        baseBufandaX = 0.15;
        ampOndaBufanda = 0.1;
        velOndaBufanda = 6;
      } else if (estado.enPicado) {
        m.cuerpoPivote.position.y = 0.18;
        m.cuerpoPivote.rotation.x = estado.fasePicado === 'giro'
          ? (estado.tPicado / 0.16) * Math.PI * 2
          : Math.PI;
        m.cabeza.rotation.x = 0.2;
        m.brazoIzq.rotation.x = -0.6;
        m.brazoDer.rotation.x = -0.6;
        m.piernaIzq.rotation.x = -0.8;
        m.piernaDer.rotation.x = -0.8;
        baseBufandaX = 0.72;
        ampOndaBufanda = 0.35;
        velOndaBufanda = 22;
      } else if (estado.enPared) {
        m.cuerpoPivote.position.y = 0;
        m.cuerpoPivote.rotation.x = -0.14;
        m.cuerpoPivote.rotation.z = 0.24;
        m.cabeza.rotation.x = -0.15;
        m.cabeza.rotation.y = 0.35;
        m.brazoIzq.rotation.x = -2.25;
        m.brazoDer.rotation.x = -0.85;
        m.piernaIzq.rotation.x = -0.4;
        m.piernaDer.rotation.x = 0.35;
        baseBufandaX = 0.25;
        ampOndaBufanda = 0.16;
        velOndaBufanda = 12;
      } else if (estado.tImpulsoDash > 0) {
        m.cuerpoPivote.position.y = 0.04;
        m.cuerpoPivote.rotation.x = 0.36;
        m.cabeza.rotation.x = -0.22;
        m.cabeza.rotation.y = inclinacionGiro * 0.4;
        m.brazoIzq.rotation.x = 0.9;
        m.brazoDer.rotation.x = 0.9;
        m.piernaIzq.rotation.x = 0.45;
        m.piernaDer.rotation.x = -0.35;
        baseBufandaX = 0.48;
        ampOndaBufanda = 0.3;
        velOndaBufanda = 20;
      } else if (!estado.enSuelo) {
        m.cuerpoPivote.position.y = 0;
        const subiendo = estado.vy > 0;
        if (estado.tGiroDobleSalto > 0) {
          const progGiro = 1 - estado.tGiroDobleSalto / 0.38;
          m.cuerpoPivote.rotation.x = progGiro * Math.PI * 2;
        } else if (estado.enPlaneo) {
          m.cuerpoPivote.rotation.x = 0.24;
        } else {
          m.cuerpoPivote.rotation.x = subiendo ? 0.08 : 0.18;
        }
        m.cabeza.rotation.x = subiendo ? -0.14 : (estado.enPlaneo ? -0.18 : 0.12);
        m.cabeza.rotation.y *= Math.max(0, 1 - dt * 10);
        if (estado.enPlaneo) {
          m.brazoIzq.rotation.x = -0.25;
          m.brazoDer.rotation.x = -0.25;
          m.brazoIzq.rotation.z = -1.25 + Math.sin(this.reloj * 10) * 0.08;
          m.brazoDer.rotation.z = 1.25 - Math.sin(this.reloj * 10) * 0.08;
        } else {
          m.brazoIzq.rotation.x = subiendo ? -2.3 : -1.3 + Math.sin(this.reloj * 16) * 0.25;
          m.brazoDer.rotation.x = subiendo ? -2.3 : -1.3 - Math.sin(this.reloj * 16) * 0.25;
        }
        m.piernaIzq.rotation.x = subiendo ? -0.65 : 0.35 + Math.sin(this.reloj * 16) * 0.25;
        m.piernaDer.rotation.x = subiendo ? 0.55 : -0.25 - Math.sin(this.reloj * 16) * 0.25;
        baseBufandaX = subiendo ? -0.38 : 0.55;
        ampOndaBufanda = 0.22;
        velOndaBufanda = 14;
      } else if (estado.enTobogan) {
        m.cuerpoPivote.position.y = 0.04;
        m.cuerpoPivote.rotation.x = -0.24;
        m.cabeza.rotation.x = 0.14;
        m.cabeza.rotation.y = inclinacionGiro * 0.5;
        if (estado.enToboganAgua) {
          m.cuerpoPivote.rotation.z = inclinacionGiro * 1.4;
          m.brazoIzq.rotation.x = -0.45;
          m.brazoDer.rotation.x = -0.45;
          m.brazoIzq.rotation.z = -1.15;
          m.brazoDer.rotation.z = 1.15;
        } else {
          m.brazoIzq.rotation.x = -1.35;
          m.brazoDer.rotation.x = -1.35;
        }
        m.piernaIzq.rotation.x = -0.55;
        m.piernaDer.rotation.x = -0.42;
        baseBufandaX = -0.35;
        ampOndaBufanda = estado.enToboganAgua ? 0.32 : 0.25;
        velOndaBufanda = estado.enToboganAgua ? 20 : 16;
      } else if (velHoriz > 0.45) {
        const t = velHoriz / 8.4;
        this.fasePaso += dt * (7 + t * 8.5);
        const s = Math.sin(this.fasePaso);
        m.cuerpoPivote.position.y = Math.abs(s) * 0.085 * t;
        m.cuerpoPivote.rotation.x = 0.13 * t;
        m.cabeza.rotation.x = -0.06 * t + Math.abs(s) * 0.04 * t;
        m.cabeza.rotation.y = inclinacionGiro * 0.45;
        m.piernaIzq.rotation.x = s * (0.65 + 0.3 * t);
        m.piernaDer.rotation.x = -s * (0.65 + 0.3 * t);
        m.brazoIzq.rotation.x = -s * (0.6 + 0.3 * t);
        m.brazoDer.rotation.x = s * (0.6 + 0.3 * t);
        baseBufandaX = 0.14 + 0.26 * t;
        ampOndaBufanda = 0.16 * t;
        velOndaBufanda = 13;
      } else {
        m.cuerpoPivote.position.y = Math.sin(this.reloj * 2.8) * 0.02;
        m.cuerpoPivote.rotation.x *= Math.max(0, 1 - dt * 10);
        m.cabeza.rotation.x = Math.sin(this.reloj * 2.1) * 0.035;
        m.cabeza.rotation.y = Math.sin(this.reloj * 1.1) * 0.06;
        m.piernaIzq.rotation.x *= Math.max(0, 1 - dt * 12);
        m.piernaDer.rotation.x *= Math.max(0, 1 - dt * 12);
        m.brazoIzq.rotation.x = Math.sin(this.reloj * 2.2) * 0.045;
        m.brazoDer.rotation.x = -Math.sin(this.reloj * 2.2) * 0.045;
        baseBufandaX = -0.18;
        ampOndaBufanda = 0.06;
        velOndaBufanda = 3.0;
      }

      if (!esAuto) {
        if (estado.enViento) {
          ampOndaBufanda = Math.max(ampOndaBufanda, 0.34);
          velOndaBufanda = Math.max(velOndaBufanda, 22);
        }
        const segs = m.bufandaSegs || [m.bufandaCola];
        segs.forEach((seg, i) => {
          if (!seg) return;
          const fase = this.reloj * velOndaBufanda - i * 1.1;
          seg.rotation.x = (i === 0 ? baseBufandaX : baseBufandaX * 0.35) + Math.sin(fase) * ampOndaBufanda * (1 + i * 0.35);
          seg.rotation.y = inclinacionGiro * (0.35 + i * 0.25) + Math.cos(fase * 0.7) * ampOndaBufanda * 0.45;
        });
      }
      return;
    }

    // Aldeano GLB
    const a = this.activo;
    a.pivote.scale.set(invXZ, this.squashY, invXZ);
    if (estado.derrota) {
      if (estado.derrota.tipo === 'pinchazo') {
        a.pivote.rotation.x = -0.2;
        a.pivote.rotation.z = Math.sin(this.reloj * 38) * 0.22;
        a.pivote.rotation.y = Math.sin(this.reloj * 24) * 0.35;
      } else {
        a.pivote.rotation.x = estado.derrota.t * 11.5;
        a.pivote.rotation.z = Math.sin(estado.derrota.t * 10) * 0.45;
        a.pivote.rotation.y = estado.derrota.t * 7.5;
      }
      this._cambiarAnimGlb('saltar', 0.06);
      a.mixer.update(dt);
      return;
    }
    a.pivote.rotation.x = 0;
    a.pivote.rotation.z += (inclinacionGiro * 0.65 - a.pivote.rotation.z) * Math.min(1, dt * 10);
    if (estado.enCanon) {
      a.pivote.rotation.x = this.reloj * 14;
      a.pivote.rotation.y = 0;
    } else if (estado.enPicado) {
      a.pivote.rotation.x = estado.fasePicado === 'giro' ? (estado.tPicado / 0.16) * Math.PI * 2 : Math.PI;
      a.pivote.rotation.y = 0;
    } else if (estado.tGiroDobleSalto > 0) {
      a.pivote.rotation.y = (1 - estado.tGiroDobleSalto / 0.38) * Math.PI * 2;
    } else if (estado.metaAlcanzada) {
      a.pivote.rotation.y = Math.sin(this.reloj * 4.5) * 0.28;
    } else {
      a.pivote.rotation.y = 0;
    }

    if (estado.metaAlcanzada) {
      this._cambiarAnimGlb('victoria', 0.18);
    } else if (!estado.enSuelo) {
      this._cambiarAnimGlb(estado.vy > 0.5 ? 'saltar' : 'caer', 0.1);
    } else if (this.temporizadorAterrizaje > 0 && velHoriz < 2.2 && a.acciones.aterrizaje) {
      this._cambiarAnimGlb('aterrizaje', 0.08);
    } else if (velHoriz > 4.2) {
      this._cambiarAnimGlb('correr', 0.14);
      if (a.accionActual === a.acciones.correr) {
        a.accionActual.setEffectiveTimeScale(THREE.MathUtils.clamp(velHoriz / 7.5, 0.75, 1.35));
      }
    } else if (velHoriz > 0.45) {
      this._cambiarAnimGlb('andar', 0.14);
      if (a.accionActual === a.acciones.andar) {
        a.accionActual.setEffectiveTimeScale(THREE.MathUtils.clamp(velHoriz / 3.4, 0.7, 1.4));
      }
    } else {
      this._cambiarAnimGlb('reposo', 0.18);
    }

    a.mixer.update(dt);
  }
}
