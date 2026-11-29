// Agua: riachuelos, mar y lagos. Lo que la hace parecer agua y no una lámina:
//   - refleja el cielo (mapa de entorno sacado del propio cielo, con Fresnel: más reflejo cuanto más rasante se mira)
//   - color según la hondura: clara y transparente en la orilla, oscura en el centro (atributo aProf por vértice)
//   - espuma en la orilla y ondas de dos capas de normales que se mueven a distinta velocidad (y río abajo)
//   - brillos del sol (rugosidad muy baja)
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

const E = window.Escenario;
let normales = null;
function texNormales() {
  if (!normales) {
    normales = new THREE.TextureLoader().load((globalThis.MUNDOS_ASSETS || 'vendor/mundos/') + 'assets/agua/waternormals.jpg');
    normales.wrapS = normales.wrapT = THREE.RepeatWrapping;
  }
  return normales;
}

const MAPA_N = THREE.ShaderChunk.normal_fragment_maps.replace(
  'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
  `vec3 n1 = texture2D( normalMap, vNormalMapUv + uFlujo * uTiempoAgua * 0.11 ).xyz * 2.0 - 1.0;
   vec3 n2 = texture2D( normalMap, vNormalMapUv * 2.6 + vec2(0.37, 0.11) + uFlujo.yx * uTiempoAgua * 0.06 + uFlujo * uTiempoAgua * 0.20 ).xyz * 2.0 - 1.0;
   vec3 n3 = texture2D( normalMap, vNormalMapUv * 0.62 - uFlujo * uTiempoAgua * 0.045 ).xyz * 2.0 - 1.0;
   vec3 mapN = normalize( vec3( n1.xy + n2.xy * 0.55 + n3.xy * 0.35, n1.z * n2.z ) );`);

// opts: { colorSomero, colorHondo, flujo: [x, y], esLava, dirSol, colorSol, colorCieloRef }
export function materialAgua(opts) {
  opts = opts || {};
  const esLava = !!opts.esLava;
  const m = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: esLava ? 0.28 : 0.025,
    metalness: esLava ? 0.05 : 0.08,
    transparent: true,
    depthWrite: false,
    normalMap: texNormales(),
    normalScale: new THREE.Vector2(0.52, 0.52),
    envMapIntensity: esLava ? 0.22 : 1.15
  });
  const u = {
    uTiempoAgua: opts.tiempo || { value: 0 },
    uFlujo: { value: new THREE.Vector2(...(opts.flujo || [0.6, -0.8])) },
    uSomero: { value: new THREE.Color(opts.colorSomero || '#6fa7a0') },
    uHondo: { value: new THREE.Color(opts.colorHondo || '#123c4a') },
    uHondura: { value: opts.hondura || 2.0 },
    uEsLava: { value: esLava ? 1.0 : 0.0 },
    uDirSol: opts.dirSol || { value: new THREE.Vector3(0.45, 0.38, 0.55).normalize() },
    uColorSol: opts.colorSol || { value: new THREE.Color('#ffd394') },
    uColorCieloRef: opts.colorCieloRef || { value: new THREE.Color('#ffdcb8') }
  };
  m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute float aProf;\nvarying float vProf;\nvarying vec3 vPosAgua;\nvarying vec3 vDirVistaMundo;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vProf = aProf;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n { vec3 wpA = (modelMatrix * vec4(transformed, 1.0)).xyz; vPosAgua = wpA; vDirVistaMundo = cameraPosition - wpA; }');
    sh.fragmentShader = `uniform float uTiempoAgua; uniform vec2 uFlujo; uniform vec3 uSomero; uniform vec3 uHondo; uniform float uHondura;
      uniform float uEsLava; uniform vec3 uDirSol; uniform vec3 uColorSol; uniform vec3 uColorCieloRef;
      varying float vProf; varying vec3 vPosAgua; varying vec3 vDirVistaMundo;
      float ruidoAgua(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453), b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
        float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453), d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
    ` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fresnelAgua = 0.0;
        vec3 nAguaMundo = vec3(0.0, 1.0, 0.0);
        {
          float h = max(vProf, 0.0);
          float fondo = smoothstep(0.0, uHondura, h);
          diffuseColor.rgb = mix(uSomero, uHondo, fondo);
          diffuseColor.a = mix(0.52, 0.94, smoothstep(0.0, uHondura * 0.48, h));

          vec2 pOnda = vPosAgua.xz * 0.85 + uFlujo * uTiempoAgua * 0.75;
          float ox = cos(pOnda.x * 1.7 + pOnda.y * 0.9) * 0.14 + (ruidoAgua(pOnda * 1.8) - 0.5) * 0.22;
          float oz = sin(pOnda.y * 1.9 - pOnda.x * 0.7) * 0.14 + (ruidoAgua(pOnda * 1.8 + 9.4) - 0.5) * 0.22;
          nAguaMundo = normalize(vec3(ox, 1.0, oz));
          vec3 Vw = normalize(vDirVistaMundo);
          fresnelAgua = pow(1.0 - clamp(dot(nAguaMundo, Vw), 0.0, 1.0), 3.4);

          if (uEsLava < 0.5) {
            float r = ruidoAgua(vPosAgua.xz * 1.55 + uFlujo * uTiempoAgua * 0.55);
            float esp1 = (1.0 - smoothstep(0.0, 0.14 + r * 0.10, h)) * smoothstep(0.42, 0.82, r);
            float esp2 = (1.0 - smoothstep(0.18, 0.42, h)) * smoothstep(0.66, 0.88, sin(h * 18.0 - uTiempoAgua * 2.6) * 0.5 + 0.5) * 0.45;
            float esp = clamp(esp1 + esp2, 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.96, 0.98), esp * 0.72);
            diffuseColor.a = max(diffuseColor.a, esp * 0.82);
            diffuseColor.a = mix(diffuseColor.a, 0.97, fresnelAgua * 0.72);
          } else {
            float veta = ruidoAgua(vPosAgua.xz * 0.42 + uFlujo * uTiempoAgua * 0.22);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.86, 0.32), smoothstep(0.62, 0.88, veta) * 0.55);
            diffuseColor.a = 0.98;
          }
          diffuseColor.a *= smoothstep(-0.3, 0.02, vProf);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uEsLava < 0.5) {
          vec3 Vw2 = normalize(vDirVistaMundo);
          vec3 Rw = reflect(-Vw2, nAguaMundo);
          vec3 dirS = normalize(uDirSol);
          // Reflejo Fresnel del cielo dorado y silueta de horizonte montañoso
          vec3 refHorizonte = mix(uHondo * 0.85 + uColorCieloRef * 0.28, uColorCieloRef, smoothstep(0.01, 0.26, max(Rw.y, 0.0)));
          totalEmissiveRadiance += refHorizonte * fresnelAgua * 0.58;
          // Estela especular de sol dorado bailando sobre las olas
          float cosSpec = max(dot(Rw, dirS), 0.0);
          float destelloSol = pow(cosSpec, 110.0) * 1.9 + pow(cosSpec, 22.0) * 0.26;
          totalEmissiveRadiance += uColorSol * destelloSol * (0.35 + 0.65 * fresnelAgua);
        }
      `)
      .replace('#include <normal_fragment_maps>', MAPA_N);
  };
  m.customProgramCacheKey = () => 'agua-v4-reflejos-' + (esLava ? 'lava' : 'agua');
  return m;
}

// Atributo aProf (hondura en m) para una geometría de agua ya colocada: nivel del agua − terreno, por vértice.
// aMundo(x, z) convierte las coordenadas del vértice al mundo (por defecto, las mismas).
export function ponerHondura(geo, esc, nivel, aMundo) {
  const p = geo.attributes.position, prof = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const w = aMundo ? aMundo(p.getX(i), p.getZ(i)) : { x: p.getX(i), z: p.getZ(i) };
    const n = typeof nivel === 'function' ? nivel(i) : nivel;
    prof[i] = E.dentro(esc, w.x, w.z) ? n - E.alturaEn(esc, w.x, w.z) : 30;
  }
  geo.setAttribute('aProf', new THREE.BufferAttribute(prof, 1));
  return geo;
}

// Reflejo del cielo: una copia del cielo convertida en mapa de entorno (se rehace al cambiar la hora)
export class EntornoAgua {
  constructor(renderer) {
    this.r = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.escena = new THREE.Scene();
    this.cielo = new Sky(); this.cielo.scale.setScalar(50);
    this.escena.add(this.cielo);
    this.textura = null;
    this.ultima = null;
  }
  // cieloEscena: el Sky de la escena (se copian sus valores); fondo: color si es de noche
  // cieloFoto (opcional): el cielo de fotos 360° (CieloFoto); si se da, el reflejo es el de las fotos
  actualizar(cieloEscena, fondo, forzar, cieloFoto) {
    const u = this.cielo.material.uniforms, v = cieloEscena.material.uniforms;
    const firma = v.sunPosition.value.toArray().map(x => x.toFixed(2)).join() + (cieloEscena.visible ? 1 : 0)
      + (cieloFoto ? 'f' + cieloFoto.firma + cieloFoto.uniforms.uPesos.value.toArray().map(x => x.toFixed(2)).join() : '');
    if (!forzar && firma === this.ultima) return this.textura;
    this.ultima = firma;
    for (const k of Object.keys(u)) if (v[k] && v[k].value != null) { if (v[k].value.copy) u[k].value.copy(v[k].value); else u[k].value = v[k].value; }
    if (cieloFoto && !this.domo) { this.domo = cieloFoto.copia(); this.escena.add(this.domo); }
    if (this.domo) this.domo.visible = !!cieloFoto;
    this.cielo.visible = !cieloFoto && cieloEscena.visible;
    this.escena.background = fondo ? fondo.clone() : null;
    const rt = this.pmrem.fromScene(this.escena, 0, 0.1, 1000);
    if (this.rtViejo) this.rtViejo.dispose();
    this.rtViejo = rt;
    this.textura = rt.texture;
    return this.textura;
  }
}
