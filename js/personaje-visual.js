// Personajes jugables: mascota estilizada procedural y 4 aldeanos optimizados (.glb).
// Gestiona carga en caché, subclips de salto, transiciones de animación, squash & stretch y sombra proyectada.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const CATALOGO_PERSONAJES = [
  { id: 'mascota', nombre: 'Brincón · Mascota', etiqueta: 'Mascota Arcade', tipo: 'mascota', color: '#2563eb', descripcion: 'Ligero, expresivo y muy ágil' },
  { id: 'aldeano_sport', nombre: 'Sofía · Deporte', etiqueta: 'Aldeana · Fitness', tipo: 'glb', archivo: 'assets/personajes/aldeano_sport.glb', color: '#0ea5e9', descripcion: 'Conjunto deportivo azul y malla ágil' },
  { id: 'aldeano_streetwear', nombre: 'Álex · Urbano', etiqueta: 'Aldeano · Streetwear', tipo: 'glb', archivo: 'assets/personajes/aldeano_streetwear.glb', color: '#f97316', descripcion: 'Estilo urbano moderno y sudadera' },
  { id: 'aldeano_winter', nombre: 'Hugo · Invierno', etiqueta: 'Aldeano · Plumífero', tipo: 'glb', archivo: 'assets/personajes/aldeano_winter.glb', color: '#38bdf8', descripcion: 'Abrigo acolchado para alta montaña' },
  { id: 'aldeano_summer', nombre: 'Lucía · Verano', etiqueta: 'Aldeana · Verano', tipo: 'glb', archivo: 'assets/personajes/aldeano_summer.glb', color: '#eab308', descripcion: 'Ropa fresca de verano y sol' }
];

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
let CACHE_MATS_MASCOTA = null;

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

function obtenerMaterialesMascota() {
  if (CACHE_MATS_MASCOTA) return CACHE_MATS_MASCOTA;

  const matDenim = new THREE.MeshPhysicalMaterial({
    map: cargarTexRopa('ropa_denim', 'diff', true, 6, 6),
    normalMap: cargarTexRopa('ropa_denim', 'nor', false, 6, 6),
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: cargarTexRopa('ropa_denim', 'rough', false, 6, 6),
    roughness: 0.92,
    color: '#3e6ec4',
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
    color: '#dc2626',
    sheen: 0.62,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color('#fca5a5')
  });

  const matGorra = matCamisa.clone();
  matGorra.color = new THREE.Color('#e11d2a');

  const matBufanda = new THREE.MeshPhysicalMaterial({
    map: cargarTexRopa('ropa_punto', 'diff', true, 5, 3),
    normalMap: cargarTexRopa('ropa_punto', 'nor', false, 5, 3),
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: cargarTexRopa('ropa_punto', 'rough', false, 5, 3),
    roughness: 0.95,
    color: '#f59e0b',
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
    color: '#be7d4e'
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

  CACHE_MATS_MASCOTA = {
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
  return CACHE_MATS_MASCOTA;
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

function construirMascota() {
  const M = obtenerMaterialesMascota();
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

export class GestorPersonaje {
  constructor(escena, opts = {}) {
    this.escena = escena;
    this.grupoRaiz = new THREE.Group();
    this.grupoRaiz.name = 'jugador';
    this.escena.add(this.grupoRaiz);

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

    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.cacheGlb = new Map();

    this.personajeId = null;
    this.activo = null;
    this.reloj = 0;
    this.fasePaso = 0;
    this.squashY = 1;
    this.enSueloPrev = true;
    this.temporizadorAterrizaje = 0;
    this.yawPrev = 0;
    this.alCambiarEstado = opts.alCambiarEstado || null;
  }

  async seleccionar(id) {
    const def = CATALOGO_PERSONAJES.find(p => p.id === id) || CATALOGO_PERSONAJES[0];
    if (this.personajeId === def.id && this.activo) return def;

    if (def.tipo === 'mascota') {
      this._limpiarActivo();
      const m = construirMascota();
      this.grupoRaiz.add(m.raiz);
      this.activo = { tipo: 'mascota', partes: m };
      this.personajeId = def.id;
      this.alCambiarEstado && this.alCambiarEstado({ cargando: false, id: def.id, nombre: def.nombre });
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
      modelo.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });

      const pivote = new THREE.Group();
      pivote.add(modelo);
      this.grupoRaiz.add(pivote);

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
      this.alCambiarEstado && this.alCambiarEstado({ cargando: false, id: def.id, nombre: def.nombre });
      return def;
    } catch (err) {
      console.error('Error cargando personaje GLB:', err);
      this.alCambiarEstado && this.alCambiarEstado({ cargando: false, error: err.message, id: this.personajeId });
      if (!this.activo) return this.seleccionar('mascota');
      return def;
    }
  }

  _limpiarActivo() {
    while (this.grupoRaiz.children.length) {
      this.grupoRaiz.remove(this.grupoRaiz.children[0]);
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

  actualizar(estado, dt, ySombra) {
    this.reloj += dt;
    this.grupoRaiz.position.set(estado.x, estado.y, estado.z);
    this.grupoRaiz.rotation.y = estado.yaw;

    // Squash & stretch al despegar y aterrizar
    if (!this.enSueloPrev && estado.enSuelo) {
      this.squashY = 0.78;
      this.temporizadorAterrizaje = 0.16;
    } else if (this.enSueloPrev && !estado.enSuelo && estado.vy > 2) {
      this.squashY = 1.18;
    }
    this.enSueloPrev = estado.enSuelo;
    this.squashY += (1 - this.squashY) * Math.min(1, dt * 14);
    this.temporizadorAterrizaje = Math.max(0, this.temporizadorAterrizaje - dt);

    const invXZ = 1 / Math.sqrt(Math.max(0.5, this.squashY));
    const velHoriz = Math.hypot(estado.vx, estado.vz);

    let dYaw = estado.yaw - this.yawPrev;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.yawPrev = estado.yaw;
    const inclinacionGiro = THREE.MathUtils.clamp(-dYaw * 2.2, -0.22, 0.22);

    // Sombra proyectada bajo el jugador
    const alturaSobreSuelo = Math.max(0, estado.y - ySombra);
    this.sombra.position.set(estado.x, ySombra + 0.04, estado.z);
    const escSombra = Math.max(0.42, 1 - alturaSobreSuelo * 0.085);
    this.sombra.scale.setScalar(escSombra);
    this.sombra.material.opacity = Math.max(0.18, 0.9 - alturaSobreSuelo * 0.09);

    // Efectos de escudo y potenciadores alrededor del personaje
    const pod = estado.poderes || {};
    this.burbujaEscudo.visible = !!pod.escudo;
    if (pod.escudo) {
      this.burbujaEscudo.scale.setScalar(1 + Math.sin(this.reloj * 4.5) * 0.04);
    }
    const hayAura = (pod.turbo > 0) || (pod.supersalto > 0) || (pod.iman > 0) || (estado.tTurboPad > 0) || (estado.tImpulsoDash > 0);
    this.aroPoder.visible = hayAura;
    if (hayAura) {
      const colAura = (pod.turbo > 0 || estado.tTurboPad > 0 || estado.tImpulsoDash > 0)
        ? '#06b6d4'
        : pod.supersalto > 0
          ? '#22c55e'
          : '#c084fc';
      this.aroPoder.material.color.set(colAura);
      this.aroPoder.scale.setScalar(1 + Math.sin(this.reloj * 9) * 0.1);
    }

    if (!this.activo) return;

    if (this.activo.tipo === 'mascota') {
      const m = this.activo.partes;
      m.cuerpoPivote.scale.set(invXZ, this.squashY, invXZ);
      m.cuerpoPivote.rotation.z += (inclinacionGiro - m.cuerpoPivote.rotation.z) * Math.min(1, dt * 10);

      // Parpadeo natural con párpados superiores
      const cerrado = (this.reloj % 4.2) > 4.06;
      const rotParpado = cerrado ? 0.14 : -1.05;
      for (const pd of m.parpados || []) {
        pd.rotation.x += (rotParpado - pd.rotation.x) * Math.min(1, dt * 26);
      }

      let baseBufandaX = 0;
      let ampOndaBufanda = 0.08;
      let velOndaBufanda = 3.2;

      if (estado.metaAlcanzada) {
        const saltoF = Math.abs(Math.sin(this.reloj * 7)) * 0.35;
        m.cuerpoPivote.position.y = saltoF;
        m.cuerpoPivote.rotation.x = 0;
        m.cabeza.rotation.x = -0.15;
        m.cabeza.rotation.y = Math.sin(this.reloj * 4) * 0.18;
        m.brazoIzq.rotation.x = -2.6;
        m.brazoDer.rotation.x = -2.6;
        m.piernaIzq.rotation.x = 0.15 * Math.sin(this.reloj * 10);
        m.piernaDer.rotation.x = -0.15 * Math.sin(this.reloj * 10);
        baseBufandaX = 0.28;
        ampOndaBufanda = 0.24;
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
        } else {
          m.cuerpoPivote.rotation.x = subiendo ? 0.08 : 0.18;
        }
        m.cabeza.rotation.x = subiendo ? -0.14 : 0.12;
        m.cabeza.rotation.y *= Math.max(0, 1 - dt * 10);
        m.brazoIzq.rotation.x = subiendo ? -2.3 : -1.3 + Math.sin(this.reloj * 16) * 0.25;
        m.brazoDer.rotation.x = subiendo ? -2.3 : -1.3 - Math.sin(this.reloj * 16) * 0.25;
        m.piernaIzq.rotation.x = subiendo ? -0.65 : 0.35 + Math.sin(this.reloj * 16) * 0.25;
        m.piernaDer.rotation.x = subiendo ? 0.55 : -0.25 - Math.sin(this.reloj * 16) * 0.25;
        baseBufandaX = subiendo ? -0.38 : 0.55;
        ampOndaBufanda = 0.22;
        velOndaBufanda = 14;
      } else if (estado.enTobogan) {
        m.cuerpoPivote.position.y = 0.04;
        m.cuerpoPivote.rotation.x = -0.22;
        m.cabeza.rotation.x = 0.14;
        m.cabeza.rotation.y = inclinacionGiro * 0.5;
        m.brazoIzq.rotation.x = -1.35;
        m.brazoDer.rotation.x = -1.35;
        m.piernaIzq.rotation.x = -0.55;
        m.piernaDer.rotation.x = -0.42;
        baseBufandaX = -0.35;
        ampOndaBufanda = 0.25;
        velOndaBufanda = 16;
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

      // Onda encadenada en los 3 segmentos de la bufanda de punto
      const segs = m.bufandaSegs || [m.bufandaCola];
      segs.forEach((seg, i) => {
        if (!seg) return;
        const fase = this.reloj * velOndaBufanda - i * 1.1;
        seg.rotation.x = (i === 0 ? baseBufandaX : baseBufandaX * 0.35) + Math.sin(fase) * ampOndaBufanda * (1 + i * 0.35);
        seg.rotation.y = inclinacionGiro * (0.35 + i * 0.25) + Math.cos(fase * 0.7) * ampOndaBufanda * 0.45;
      });
      return;
    }

    // Aldeano GLB
    const a = this.activo;
    a.pivote.scale.set(invXZ, this.squashY, invXZ);
    a.pivote.rotation.z += (inclinacionGiro * 0.65 - a.pivote.rotation.z) * Math.min(1, dt * 10);
    if (estado.tGiroDobleSalto > 0) {
      a.pivote.rotation.y = (1 - estado.tGiroDobleSalto / 0.38) * Math.PI * 2;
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
