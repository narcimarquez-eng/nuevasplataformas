// Hierba, trigo, flores, hierba alta y bambú alrededor de la cámara, con los atlas de js/pradera-atlas.js.
// Qué crece en cada sitio lo decide Escenario.vegetacionEn (pintado a mano o automático sobre suelos de hierba).
// El suelo se reparte en teselas de 16 m; cada tesela se calcula una vez (cerca: matas cada ~0,9 m con la
// geometría de 3 planos; lejos: matas grandes cada ~2,2 m con la de 2 planos) y se guarda. Al moverse la cámara
// solo se juntan las teselas que tocan. Los bordes se funden con la distancia en el propio shader.
import * as THREE from 'three';

const E = window.Escenario;
const L = window.PraderaAtlasLib;
const TIPOS = ['hierba', 'trigo', 'flores', 'hierbaAlta', 'bambu'];
const TESELA = 16;
// Cuánto se inclina cada tipo (1 = lo normal)
const INCLINACION = { hierba: 1, flores: 0.8, hierbaAlta: 1.25, trigo: 0.3, bambu: 0.25 };

// Radios (m): cerca = matas detalladas, lejos = fin de la pradera
export const RADIOS_PRADERA = {
  baja: { cerca: 26, lejos: 85, paso: 1.15, pasoLejos: 3.0 },
  media: { cerca: 45, lejos: 140, paso: 0.9, pasoLejos: 2.6 },
  alta: { cerca: 65, lejos: 210, paso: 0.85, pasoLejos: 2.5 }
};
// Color según el suelo donde crece (hierba seca más amarilla, musgo más oscuro…)
const TINTE_SUELO = { 1: [1, 1, 1], 2: [1.18, 1.03, 0.6], 10: [0.78, 0.94, 0.74], 3: [1.05, 0.96, 0.78], 5: [1.12, 1.02, 0.72], 8: [0.86, 0.86, 0.7], 6: [1.05, 1.08, 1.1] };
const SOMBRA_TAM = { hierba: 1.18, flores: 1.08, trigo: 1.24, hierbaAlta: 1.40, bambu: 1.28 };
const SOMBRA_ALFA = { hierba: 0.38, flores: 0.33, trigo: 0.42, hierbaAlta: 0.46, bambu: 0.48 };

function hash(ix, iz, k) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(k + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Pradera {
  // opts: { renderer, calidad }
  constructor(opts) {
    this.o = opts;
    this.r = RADIOS_PRADERA[opts.calidad] || RADIOS_PRADERA.media;
    this.grupo = new THREE.Group(); this.grupo.name = 'pradera';
    this.u = {
      uTime: { value: 0 },
      uHeroXZ: { value: new THREE.Vector2() },
      uDirSol: { value: new THREE.Vector3(0.45, 0.55, 0.55).normalize() },
      uFuerzaSol: { value: 0.9 },
      uSombraFadeStart: { value: this.r.cerca * 0.68 },
      uSombraFadeEnd: { value: this.r.cerca * 0.95 }
    };
    this.cache = new Map();     // 'tx,tz,nivel' → { tipo: { m: Float32Array, c: Float32Array, col: Float32Array, n } }
    this.capas = null;
    this.sombraContacto = null;
    this.centro = null;
    this.visible = true;
  }
  _crearSombraContacto(capCerca) {
    const geoS = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const attrAlfa = new THREE.InstancedBufferAttribute(new Float32Array(capCerca), 1);
    attrAlfa.setUsage(THREE.DynamicDrawUsage);
    geoS.setAttribute('aAlpha', attrAlfa);
    const matS = new THREE.ShaderMaterial({
      uniforms: {
        uHeroXZ: this.u.uHeroXZ,
        uDirSol: this.u.uDirSol,
        uFuerzaSol: this.u.uFuerzaSol,
        uSombraFadeStart: this.u.uSombraFadeStart,
        uSombraFadeEnd: this.u.uSombraFadeEnd
      },
      vertexShader: [
        'uniform vec2 uHeroXZ;',
        'uniform vec3 uDirSol;',
        'uniform float uFuerzaSol;',
        'uniform float uSombraFadeStart;',
        'uniform float uSombraFadeEnd;',
        'attribute float aAlpha;',
        'varying vec2 vUvS;',
        'varying float vFade;',
        'void main() {',
        '  vUvS = uv;',
        '  vec4 baseW = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
        '  float dH = length(baseW.xz - uHeroXZ);',
        '  float fDist = 1.0 - smoothstep(uSombraFadeStart, uSombraFadeEnd, dH);',
        '  vFade = aAlpha * fDist * (0.58 + 0.42 * uFuerzaSol);',
        '  vec3 localPos = position * fDist;',
        '  vec4 wPos = instanceMatrix * vec4(localPos, 1.0);',
        '  vec3 terrN = normalize(mat3(instanceMatrix) * vec3(0.0, 1.0, 0.0));',
        '  vec3 sunHoriz = vec3(-uDirSol.x, 0.0, -uDirSol.z);',
        '  float shLen = length(sunHoriz);',
        '  vec3 sunAway = shLen > 0.001 ? (sunHoriz / shLen) : vec3(-0.6, 0.0, -0.8);',
        '  vec3 tangentDir = sunAway - terrN * dot(sunAway, terrN);',
        '  float tdLen = length(tangentDir);',
        '  if (tdLen > 0.001) tangentDir /= tdLen;',
        '  float elev = clamp(uDirSol.y, 0.25, 0.96);',
        '  float tramo = clamp((0.78 - elev) * 0.55, 0.06, 0.28) * uFuerzaSol;',
        '  float tamInst = length(vec3(instanceMatrix[0].xyz));',
        '  float proy = dot(wPos.xz - baseW.xz, sunAway.xz);',
        '  float estiro = max(0.0, proy) * tramo * 1.15;',
        '  wPos.xyz += tangentDir * (tamInst * tramo * 0.42 * fDist + estiro * fDist);',
        '  gl_Position = projectionMatrix * viewMatrix * modelMatrix * wPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec2 vUvS;',
        'varying float vFade;',
        'void main() {',
        '  if (vFade <= 0.004) discard;',
        '  vec2 p = vUvS * 2.0 - 1.0;',
        '  float r2 = dot(p, p);',
        '  if (r2 >= 1.0) discard;',
        '  float rad = pow(1.0 - r2, 1.85);',
        '  float alfa = rad * vFade;',
        '  if (alfa <= 0.004) discard;',
        '  gl_FragColor = vec4(0.05, 0.09, 0.05, alfa);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.FrontSide
    });
    const sc = new THREE.InstancedMesh(geoS, matS, capCerca);
    sc.name = 'PraderaSombrasContacto';
    sc.frustumCulled = false;
    sc.castShadow = false;
    sc.receiveShadow = false;
    sc.renderOrder = 1;
    sc.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    sc.count = 0;
    sc.visible = false;
    this.grupo.add(sc);
    return sc;
  }
  _destruirCapas() {
    if (this.capas) {
      for (const tipo of TIPOS) {
        const par = this.capas[tipo];
        if (!par) continue;
        for (const m of [par.cerca, par.lejos]) {
          if (!m) continue;
          this.grupo.remove(m);
          if (m.geometry) m.geometry.dispose();
          if (m.customDepthMaterial) m.customDepthMaterial.dispose();
          if (m.material) {
            if (m.material.map && m === par.cerca) m.material.map.dispose();
            m.material.dispose();
          }
        }
      }
      this.capas = null;
    }
    if (this.sombraContacto) {
      this.grupo.remove(this.sombraContacto);
      if (this.sombraContacto.geometry) this.sombraContacto.geometry.dispose();
      if (this.sombraContacto.material) this.sombraContacto.material.dispose();
      this.sombraContacto = null;
    }
  }
  _crearCapas() {
    if (!L) { console.warn('Falta PraderaAtlasLib (js/pradera-atlas.js)'); return; }
    const r = this.r, rend = this.o.renderer;
    const capCerca = Math.ceil(Math.PI * (r.cerca + TESELA * 1.5) ** 2 / (r.paso * r.paso));
    const capLejos = Math.ceil(Math.PI * (r.lejos + TESELA * 1.5) ** 2 / (r.pasoLejos * r.pasoLejos));
    const esAlta = this.o.calidad === 'alta';
    this.capas = {};
    for (const tipo of TIPOS) {
      const proyecta = esAlta && (tipo === 'hierbaAlta' || tipo === 'bambu');
      const cerca = L.crearCapaPradera(THREE, tipo, capCerca, this.u, rend, {
        fadeStart: r.cerca - 9,
        fadeEnd: r.cerca,
        castShadow: proyecta
      });
      const lejos = L.crearCapaPradera(THREE, tipo, capLejos, this.u, rend, { esLejana: true, texCompartida: cerca.userData.atlasTex, fadeInStart: r.cerca - 9, fadeInEnd: r.cerca - 1, fadeStart: r.lejos - 30, fadeEnd: r.lejos });
      for (const m of [cerca, lejos]) { m.visible = true; m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.grupo.add(m); }
      this.capas[tipo] = { cerca, lejos };
    }
    this.sombraContacto = this._crearSombraContacto(capCerca);
  }
  setSol(dirSol, fuerzaDia = 1) {
    if (dirSol) this.u.uDirSol.value.copy(dirSol).normalize();
    this.u.uFuerzaSol.value = Math.max(0.15, Math.min(1, fuerzaDia == null ? 1 : fuerzaDia));
  }
  setCalidad(calidad) {
    this.o.calidad = calidad || 'media';
    this.r = RADIOS_PRADERA[this.o.calidad] || RADIOS_PRADERA.media;
    this.u.uSombraFadeStart.value = this.r.cerca * 0.68;
    this.u.uSombraFadeEnd.value = this.r.cerca * 0.95;
    const esAlta = this.o.calidad === 'alta';
    if (this.capas) {
      const capNecesaria = Math.ceil(Math.PI * (this.r.cerca + TESELA * 1.5) ** 2 / (this.r.paso * this.r.paso));
      if (this.sombraContacto && capNecesaria > this.sombraContacto.instanceMatrix.count) {
        this._destruirCapas();
      } else {
        for (const tipo of TIPOS) {
          const c = this.capas[tipo] && this.capas[tipo].cerca;
          if (!c) continue;
          const proyecta = esAlta && (tipo === 'hierbaAlta' || tipo === 'bambu');
          c.castShadow = proyecta;
          if (c.userData) c.userData.sinSombra = !proyecta;
        }
      }
    }
    this.invalidar();
  }

  // Escenario y escena (para la altura, los caminos y las áreas que no llevan hierba)
  usar(esc, escena) { this.esc = esc; this.escena = escena; this.invalidar(); }
  // Vuelve a calcular todo, o solo las teselas de una región de la rejilla del terreno
  invalidar(reg) {
    if (!reg || !this.esc) { this.cache.clear(); this.centro = null; return; }
    const p = E.paso(this.esc), m = this.esc.terreno.tam / 2;
    const x0 = Math.floor((-m + reg.i0 * p) / TESELA) - 1, x1 = Math.floor((-m + reg.i1 * p) / TESELA) + 1;
    const z0 = Math.floor((-m + reg.j0 * p) / TESELA) - 1, z1 = Math.floor((-m + reg.j1 * p) / TESELA) + 1;
    for (const k of Array.from(this.cache.keys())) { const [tx, tz] = k.split(',').map(Number); if (tx >= x0 && tx <= x1 && tz >= z0 && tz <= z1) this.cache.delete(k); }
    this.centro = null;
  }
  setVisible(v) { this.visible = v; this.grupo.visible = v; }

  // ¿Hay algo encima que impida la hierba? Caminos y plazas de los pueblos.
  _libre(x, z) {
    if (this.escena && this.escena.muestrasCaminos().some(c => c.cerca(x, z))) return false;
    for (const a of this._areas) if (Math.hypot(a.x - x, a.z - z) < a.r) return false;
    return true;
  }

  // Bosque (con su sotobosque) en (x, z): { el, t (0 centro … 1 borde), dentro (0–1, para la sombra) }
  _bosqueEn(x, z) {
    for (const b of this._bosques) {
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < b.r * 1.08) return { el: b.el, t: d / b.r, dentro: Math.max(0, Math.min(1, (1.0 - d / b.r) / 0.25)) };
    }
    return null;
  }
  // Qué crece bajo los árboles según el sotobosque del bosque
  _sotobosque(bq, veg, x, z, ix, iz) {
    const p = bq.el.props, modo = p.sotobosque || 'natural', dens = p.densidadSoto == null ? 0.6 : p.densidadSoto;
    if (modo === 'prado') return veg;
    if (modo === 'nada') return bq.t > 0.95 ? veg : null;
    const agua = (this.esc.terreno.agua && this.esc.terreno.agua.activa) ? this.esc.terreno.agua.nivel : -Infinity;
    if (!veg && E.alturaEn(this.esc, x, z) < agua + 0.4) return null;
    const suelo = veg ? veg.suelo : 1;
    if (bq.t > 1) return veg; // fuera, pero cerca: el prado sigue
    if (modo === 'natural') {
      // orla de hierba alta en el borde; dentro, hierba de sombra con alguna flor suelta
      if (bq.t > 0.78) return { tipo: hash(ix, iz, 9) < 0.55 ? 'hierbaAlta' : 'hierba', d: Math.min(1, dens * 1.2), suelo };
      return { tipo: hash(ix, iz, 9) < 0.04 ? 'flores' : 'hierba', d: dens * (0.55 + 0.45 * bq.t), suelo };
    }
    return { tipo: modo, d: dens, suelo };
  }
  // Distancia (m) al borde del camino más cercano (o mucho si no hay ninguno cerca)
  _bordeCamino(x, z) {
    if (!this.escena || !this.escena.muestrasCaminos) return 99;
    let d = 99;
    for (const c of this.escena.muestrasCaminos()) if (c.borde) d = Math.min(d, c.borde(x, z));
    return d;
  }
  // 0–1: cerca de lagos y del nivel del mar/río, la hierba crece más
  _humedad(x, z, y) {
    let h = 0;
    for (const l of this._lagos) { const d = Math.hypot(x - l.x, z - l.z) / l.r; if (d < 1.6) h = Math.max(h, Math.min(1, (1.6 - d) / 0.6)); }
    const agua = (this.esc.terreno.agua && this.esc.terreno.agua.activa) ? this.esc.terreno.agua.nivel : null;
    if (agua != null && y - agua < 3) h = Math.max(h, 1 - Math.max(0, y - agua) / 3);
    return h;
  }

  _tesela(tx, tz, lejos) {
    const clave = tx + ',' + tz + ',' + (lejos ? 1 : 0);
    let t = this.cache.get(clave);
    if (t) return t;
    // Presupuesto por fotograma: lo que no da tiempo se calcula en los siguientes (primero lo más cercano)
    if (performance.now() > this._limite) { this._pendiente = true; return null; }
    const esc = this.esc, pasoC = lejos ? this.r.pasoLejos : this.r.paso;
    const n = Math.ceil(TESELA / pasoC), pasoR = TESELA / n;
    const listas = {};
    const sombras = lejos ? null : { m: [], a: [] };
    const q = new THREE.Quaternion(), qi = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), m4 = new THREE.Matrix4(), eje = new THREE.Vector3(0, 1, 0);
    const nTerr = new THREE.Vector3(), qS = new THREE.Quaternion(), vS = new THREE.Vector3(), sS = new THREE.Vector3(), mS = new THREE.Matrix4();
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const ix = tx * n + a, iz = tz * n + b;
      const r1 = hash(ix, iz, lejos ? 7 : 1), r2 = hash(ix, iz, 2), r3 = hash(ix, iz, 3), r4 = hash(ix, iz, 4);
      const x = (ix + r1) * pasoR, z = (iz + hash(ix, iz, 5)) * pasoR;
      let veg = E.vegetacionEn(esc, x, z);
      // Bosques: el sotobosque manda sobre la hierba automática (lo pintado a mano se respeta)
      let sombra = 0;
      const bq = (!veg || !veg.pintado) && this._bosqueEn(x, z);
      if (bq) {
        veg = this._sotobosque(bq, veg, x, z, ix, iz);
        sombra = bq.dentro;
      }
      if (!veg) continue;
      // corros: la densidad varía en manchas de unos 5 m (matas juntas y claros con tierra a la vista)
      const corro = this._N ? this._N.ruido(x / 5.5 + 11, z / 5.5 - 7) * 0.5 + 0.5 : 0.5;
      if (r2 > veg.d * (0.55 + corro * 0.9)) continue;
      if (!this._libre(x, z)) continue;
      // las flores y el trigo llevan algo de hierba entre medias; la hierba, alguna flor suelta
      let tipo = veg.tipo;
      if (tipo === 'flores' && r3 < 0.4) tipo = 'hierba';
      else if (tipo === 'hierba' && r3 < 0.03) tipo = 'flores';
      else if (tipo === 'trigo' && r3 < 0.08) tipo = 'hierba';
      const y = E.alturaEn(esc, x, z) - 0.03;
      // Tamaño por zonas (corros de hierba alta y claros de hierba corta) + algo de cada mata
      const N = this._N, zona = N ? N.fbm(x / 16, z / 16, 2) : 0;
      let tam = Math.max(0.45, 1 + zona * 0.6) * (0.86 + r4 * 0.28);
      const borde = this._bordeCamino(x, z);             // junto a los caminos, hierba corta y pisada
      if (borde < 4) tam *= 0.55 + 0.45 * Math.max(0, borde) / 4;
      tam *= 1 + this._humedad(x, z, y) * 0.3;            // junto al agua, más alta
      if (tipo === 'flores') tam *= r1 > 0.93 ? 1.55 : 0.7 + r4 * 0.55; // matas sueltas pequeñas y alguna grande
      if (sombra > 0 && tipo === 'hierba') tam *= 1 + sombra * 0.15;   // en la sombra, más larga
      const alto = tam * (0.85 + r2 * 0.3) * (tipo === 'trigo' ? 1 : 1 + zona * 0.12);
      // Inclinación: 5–15° al azar, más la ladera (hacia abajo) y el viento dominante; el trigo y el bambú casi rectos
      const incl = INCLINACION[tipo] != null ? INCLINACION[tipo] : 1;
      const hx = E.alturaEn(esc, x + 0.8, z) - E.alturaEn(esc, x - 0.8, z), hz = E.alturaEn(esc, x, z + 0.8) - E.alturaEn(esc, x, z - 0.8);
      const aAzar = r3 * 7.7 + r4 * 3.1, gAzar = (5 + hash(ix, iz, 8) * 10) * Math.PI / 180;
      let lx = Math.cos(aAzar) * gAzar - hx * 0.18 + this._viento.x * 0.07;
      let lz = Math.sin(aAzar) * gAzar - hz * 0.18 + this._viento.z * 0.07;
      let g = Math.hypot(lx, lz) * incl;
      const gMax = 0.3; // nunca más de ~17°: tumbadas se ve que son tarjetas planas
      if (g > gMax) g = gMax;
      q.setFromAxisAngle(eje, r3 * Math.PI * 2 + r1 * 3);
      if (g > 0.001) { const l = Math.hypot(lx, lz); qi.setFromAxisAngle(v.set(lz / l, 0, -lx / l), g); q.premultiply(qi); }
      m4.compose(v.set(x, y, z), q, s.set(tam, alto, tam));
      const l = listas[tipo] || (listas[tipo] = { m: [], c: [], col: [] });
      for (const e of m4.elements) l.m.push(e);
      const celda = Math.floor(hash(ix, iz, 6) * 4);
      l.c.push(celda & 1, celda < 2 ? 1 : 0);
      const ti = (tipo === 'hierba' || tipo === 'hierbaAlta') ? (TINTE_SUELO[veg.suelo] || TINTE_SUELO[1]) : [1, 1, 1];
      const bri = (0.9 + r1 * 0.2) * (1 - sombra * 0.28) * (1 + zona * 0.06);
      l.col.push(ti[0] * bri, ti[1] * bri, ti[2] * bri * (1 + sombra * 0.05));
      if (sombras) {
        nTerr.set(-hx, 1.6, -hz).normalize();
        qS.setFromUnitVectors(eje, nTerr);
        const tamS = (SOMBRA_TAM[tipo] || 1.15) * tam;
        const alfaS = (SOMBRA_ALFA[tipo] || 0.36) * (1 - sombra * 0.25);
        mS.compose(vS.set(x, y + 0.062, z), qS, sS.set(tamS, 1, tamS));
        for (const e of mS.elements) sombras.m.push(e);
        sombras.a.push(alfaS);
      }
    }
    t = {};
    for (const [tipo, l] of Object.entries(listas)) t[tipo] = { m: new Float32Array(l.m), c: new Float32Array(l.c), col: new Float32Array(l.col), n: l.c.length / 2 };
    if (sombras && sombras.a.length > 0) t._sombras = { m: new Float32Array(sombras.m), a: new Float32Array(sombras.a), n: sombras.a.length };
    this.cache.set(clave, t);
    if (this.cache.size > 1500) { const k = this.cache.keys().next().value; this.cache.delete(k); }
    return t;
  }

  _juntar(cx, cz) {
    if (!this.capas) this._crearCapas();
    if (!this.capas) return;
    // bosques con su sotobosque y lagos (humedad); si cambian, se rehace todo lo calculado
    this._bosques = this.esc.elementos.filter(e => e.tipo === 'bosque').map(e => ({ el: e, x: e.x, z: e.z, r: e.props.radio }));
    this._lagos = this.esc.elementos.filter(e => e.tipo === 'lago').map(e => ({ x: e.x, z: e.z, r: e.props.radio }));
    const firma = this._bosques.map(b => [b.x, b.z, b.r, b.el.props.sotobosque, b.el.props.densidadSoto].join()).join('|') + '#' + this._lagos.map(l => [l.x, l.z, l.r].join()).join('|');
    if (firma !== this._firma) { this._firma = firma; this.cache.clear(); }
    const sem = (this.esc.terreno.gen && this.esc.terreno.gen.semilla) || 1;
    if (!this._N || this._N.sem !== sem) { this._N = E.crearRuido(sem * 7 + 101); this._N.sem = sem; const a = this._N.ruido(3.3, 7.7) * Math.PI * 2; this._viento = { x: Math.cos(a), z: Math.sin(a) }; }
    this._areas = this.esc.elementos.filter(e => e.tipo === 'pueblo').map(e => ({ x: e.x, z: e.z, r: e.props.radio * 0.3 }))
      .concat(this.esc.elementos.filter(e => e.tipo === 'lago').map(e => ({ x: e.x, z: e.z, r: e.props.radio * 0.85 })));
    const cuenta = {};
    for (const tipo of TIPOS) cuenta[tipo] = { cerca: 0, lejos: 0 };
    let cuentaSombras = 0;
    const r = this.r, tMax = Math.ceil(r.lejos / TESELA) + 1;
    const tcx = Math.floor(cx / TESELA), tcz = Math.floor(cz / TESELA);
    const m = this.esc.terreno.tam / 2;
    this._limite = performance.now() + 4;
    this._pendiente = false;
    const orden = [];
    for (let a = -tMax; a <= tMax; a++) for (let b = -tMax; b <= tMax; b++) orden.push([a, b, a * a + b * b]);
    orden.sort((p, q) => p[2] - q[2]);
    for (const [a, b] of orden) {
      const tx = tcx + a, tz = tcz + b;
      const x0 = tx * TESELA, z0 = tz * TESELA;
      if (x0 > m || z0 > m || x0 + TESELA < -m || z0 + TESELA < -m) continue;
      // distancia mínima y máxima de la tesela a la cámara
      const dx = Math.max(x0 - cx, 0, cx - x0 - TESELA), dz = Math.max(z0 - cz, 0, cz - z0 - TESELA);
      const dMin = Math.hypot(dx, dz);
      const dMax = Math.hypot(Math.max(Math.abs(x0 - cx), Math.abs(x0 + TESELA - cx)), Math.max(Math.abs(z0 - cz), Math.abs(z0 + TESELA - cz)));
      if (dMin > r.lejos) continue;
      const niveles = [];
      if (dMin < r.cerca) niveles.push(false);
      if (dMax > r.cerca - 9) niveles.push(true);
      for (const lejos of niveles) {
        const t = this._tesela(tx, tz, lejos);
        if (!t) continue;
        for (const [tipo, d] of Object.entries(t)) {
          if (tipo === '_sombras') {
            if (this.sombraContacto) {
              const libreS = this.sombraContacto.instanceMatrix.count - cuentaSombras;
              const nnS = Math.min(d.n, libreS);
              if (nnS > 0) {
                this.sombraContacto.instanceMatrix.array.set(nnS === d.n ? d.m : d.m.subarray(0, nnS * 16), cuentaSombras * 16);
                this.sombraContacto.geometry.attributes.aAlpha.array.set(nnS === d.n ? d.a : d.a.subarray(0, nnS), cuentaSombras);
                cuentaSombras += nnS;
              }
            }
            continue;
          }
          const capa = this.capas[tipo][lejos ? 'lejos' : 'cerca'], k = lejos ? 'lejos' : 'cerca';
          const i0 = cuenta[tipo][k], libre = capa.instanceMatrix.count - i0;
          const nn = Math.min(d.n, libre);
          if (nn <= 0) continue;
          capa.instanceMatrix.array.set(nn === d.n ? d.m : d.m.subarray(0, nn * 16), i0 * 16);
          capa.instanceColor.array.set(nn === d.n ? d.col : d.col.subarray(0, nn * 3), i0 * 3);
          capa.geometry.attributes.aCell.array.set(nn === d.n ? d.c : d.c.subarray(0, nn * 2), i0 * 2);
          cuenta[tipo][k] += nn;
        }
      }
    }
    for (const tipo of TIPOS) for (const k of ['cerca', 'lejos']) {
      const capa = this.capas[tipo][k];
      const n = capa.count = cuenta[tipo][k];
      // solo se sube a la GPU la parte usada de cada búfer
      for (const [a, ancho] of [[capa.instanceMatrix, 16], [capa.instanceColor, 3], [capa.geometry.attributes.aCell, 2]]) {
        a.clearUpdateRanges(); if (n) a.addUpdateRange(0, n * ancho); a.needsUpdate = n > 0;
      }
    }
    if (this.sombraContacto) {
      const sc = this.sombraContacto;
      sc.count = cuentaSombras;
      sc.visible = cuentaSombras > 0;
      for (const [a, ancho] of [[sc.instanceMatrix, 16], [sc.geometry.attributes.aAlpha, 1]]) {
        a.clearUpdateRanges(); if (cuentaSombras) a.addUpdateRange(0, cuentaSombras * ancho); a.needsUpdate = cuentaSombras > 0;
      }
    }
    this.cuenta = cuenta;
  }

  actualizar(camara, dt) {
    this.u.uTime.value += dt;
    if (!this.esc || !this.visible) return;
    const cx = camara.position.x, cz = camara.position.z;
    this.u.uHeroXZ.value.set(cx, cz);
    // Muy alta sobre el suelo, la hierba no se distingue: no se dibuja
    const alto = camara.position.y - E.sueloEn(this.esc, cx, cz);
    const lejos = alto > this.r.lejos * 0.9;
    this.grupo.visible = !lejos;
    if (lejos) return;
    if (!this.centro || this._pendiente || Math.hypot(cx - this.centro.x, cz - this.centro.z) > 4) {
      this.centro = { x: cx, z: cz };
      this._juntar(cx, cz);
    }
  }

  resumen() {
    const r = {};
    for (const [t, c] of Object.entries(this.cuenta || {})) r[t] = c.cerca + '+' + c.lejos;
    return r;
  }
}
