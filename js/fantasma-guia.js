// Visualizador 3D del fantasma guía («Ver cómo cruzar»):
// Reproduce en bucle la trayectoria grabada por calcularRutaFantasma con silueta holográfica
// y deja balizas luminosas en el arco aéreo y en los puntos exactos donde saltar.
import * as THREE from 'three';
import { construirMallaFantasma } from './personaje-visual.js';

export class VisualizadorFantasma {
  constructor(escena) {
    this.escena = escena;
    this.personaje = construirMallaFantasma();
    this.personaje.grupo.visible = false;
    this.escena.add(this.personaje.grupo);

    this.grupoMigas = new THREE.Group();
    this.grupoMigas.name = 'fantasma_migas';
    this.grupoMigas.visible = false;
    this.escena.add(this.grupoMigas);

    this.geoMigaPaso = new THREE.SphereGeometry(0.11, 10, 8);
    this.geoMigaSalto = new THREE.TorusGeometry(0.42, 0.06, 8, 20).rotateX(Math.PI / 2);
    this.matMigaPaso = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });
    this.matMigaSalto = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });

    this.frames = [];
    this.duracion = 0;
    this.reloj = 0;
    this.pausaFin = 0;
    this.ciclosRestantes = 0;
    this.activo = false;
  }

  _reconstruirMigas(frames) {
    while (this.grupoMigas.children.length) {
      this.grupoMigas.remove(this.grupoMigas.children[0]);
    }
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (f.salto || f.dobleSalto) {
        const aro = new THREE.Mesh(this.geoMigaSalto, this.matMigaSalto);
        aro.position.set(f.x, f.y + (f.dobleSalto ? 0.25 : 0.08), f.z);
        if (f.dobleSalto) aro.scale.setScalar(0.82);
        aro.renderOrder = 7;
        this.grupoMigas.add(aro);
      } else if (i % 4 === 0) {
        const pto = new THREE.Mesh(this.geoMigaPaso, this.matMigaPaso);
        pto.position.set(f.x, f.y + 0.55, f.z);
        pto.renderOrder = 7;
        this.grupoMigas.add(pto);
      }
    }
  }

  iniciar(ruta, ciclos = 2) {
    if (!ruta || !ruta.ok || !Array.isArray(ruta.frames) || ruta.frames.length < 4) {
      return false;
    }
    this.frames = ruta.frames;
    this.duracion = Math.max(0.2, ruta.duracion || (ruta.frames.length / 30));
    this.reloj = 0;
    this.pausaFin = 0;
    this.ciclosRestantes = Math.max(1, ciclos);
    this.activo = true;
    this._reconstruirMigas(this.frames);
    this.personaje.grupo.visible = true;
    this.grupoMigas.visible = true;
    this.actualizar(0);
    return true;
  }

  detener() {
    this.activo = false;
    this.personaje.grupo.visible = false;
    this.grupoMigas.visible = false;
  }

  actualizar(dt) {
    if (!this.activo || !this.frames.length) return;

    const pulso = 0.44 + Math.sin(performance.now() * 0.006) * 0.10;
    this.personaje.matHolo.opacity = pulso;
    this.matMigaSalto.opacity = 0.68 + Math.sin(performance.now() * 0.008) * 0.18;

    if (this.pausaFin > 0) {
      this.pausaFin -= dt;
      if (this.pausaFin <= 0) {
        this.ciclosRestantes--;
        if (this.ciclosRestantes <= 0) {
          this.detener();
          return;
        }
        this.reloj = 0;
      }
      return;
    }

    this.reloj += dt;
    const posFrame = this.reloj * 30;
    const idx = Math.min(this.frames.length - 1, Math.floor(posFrame));
    const sig = Math.min(this.frames.length - 1, idx + 1);
    const frac = Math.max(0, Math.min(1, posFrame - idx));

    const a = this.frames[idx];
    const b = this.frames[sig];
    const x = a.x + (b.x - a.x) * frac;
    const y = a.y + (b.y - a.y) * frac;
    const z = a.z + (b.z - a.z) * frac;

    let dYaw = b.yaw - a.yaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const yaw = a.yaw + dYaw * frac;

    const g = this.personaje;
    g.grupo.position.set(x, y, z);
    g.grupo.rotation.y = yaw;
    g.aroPie.scale.setScalar(1 + Math.sin(this.reloj * 9) * 0.1);

    const velH = Math.hypot(a.vx || 0, a.vz || 0);
    if (!a.enSuelo) {
      const subiendo = (a.vy || 0) > 0;
      g.brazoIzq.rotation.x = subiendo ? -2.1 : -1.2;
      g.brazoDer.rotation.x = subiendo ? -2.1 : -1.2;
      g.piernaIzq.rotation.x = subiendo ? -0.55 : 0.3;
      g.piernaDer.rotation.x = subiendo ? 0.45 : -0.25;
    } else if (velH > 0.5) {
      const s = Math.sin(this.reloj * 14);
      g.piernaIzq.rotation.x = s * 0.7;
      g.piernaDer.rotation.x = -s * 0.7;
      g.brazoIzq.rotation.x = -s * 0.65;
      g.brazoDer.rotation.x = s * 0.65;
    } else {
      g.piernaIzq.rotation.x = 0;
      g.piernaDer.rotation.x = 0;
      g.brazoIzq.rotation.x = 0;
      g.brazoDer.rotation.x = 0;
    }

    if (idx >= this.frames.length - 1) {
      this.pausaFin = 0.65;
    }
  }
}

/**
 * Fantasma dorado del propio récord en Contrarreloj:
 * reproduce la mejor carrera guardada sincronizada en tiempo real con el reloj del nivel.
 */
export class VisualizadorFantasmaRecord {
  constructor(escena) {
    this.escena = escena;
    this.personaje = construirMallaFantasma({
      colorHolo: '#f59e0b',
      colorBrillo: '#fef08a',
      opacityHolo: 0.56,
      opacityBrillo: 0.88
    });
    this.personaje.grupo.name = 'fantasma_record';

    // Corona luminosa flotante sobre la cabeza para distinguirlo del fantasma cian de ayuda
    const corona = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.036, 8, 18).rotateX(Math.PI / 2),
      this.personaje.matBrillo
    );
    corona.position.set(0, 1.68, 0);
    this.corona = corona;
    this.personaje.grupo.add(corona);

    this.personaje.grupo.visible = false;
    this.escena.add(this.personaje.grupo);

    this.muestras = [];
    this.tiempoRecord = 0;
    this.activo = false;
    this.estilo = 'record';
    this.etiqueta = 'Tu récord';
  }

  iniciar(registro, opts = {}) {
    if (!registro || !Array.isArray(registro.muestras) || registro.muestras.length < 2) {
      return false;
    }
    const estilo = opts.estilo || (registro.esRival ? 'plata' : 'record');
    this.estilo = estilo;
    this.etiqueta = opts.etiqueta || (estilo === 'oro' ? 'Rival Oro' : (estilo === 'plata' ? 'Rival Plata' : 'Tu récord'));
    const pal = estilo === 'plata'
      ? { holo: '#38bdf8', brillo: '#e0f2fe' }
      : estilo === 'oro'
        ? { holo: '#eab308', brillo: '#fef08a' }
        : { holo: '#f59e0b', brillo: '#fef08a' };
    this.personaje.matHolo.color.set(pal.holo);
    this.personaje.matBrillo.color.set(pal.brillo);

    this.muestras = registro.muestras;
    const ult = this.muestras[this.muestras.length - 1];
    this.tiempoRecord = Number.isFinite(registro.tiempo) ? registro.tiempo : (ult[0] || 0);
    this.activo = true;
    this.personaje.grupo.visible = true;
    this.actualizar(0);
    return true;
  }

  detener() {
    this.activo = false;
    this.personaje.grupo.visible = false;
  }

  get duracion() {
    return this.tiempoRecord || 0;
  }

  _interpolarMuestra(tiempoNivel = 0) {
    if (!this.activo || this.muestras.length < 2) return null;
    const ms = this.muestras;
    const tClamp = Math.max(0, Math.min(tiempoNivel, ms[ms.length - 1][0]));
    let lo = 0;
    let hi = ms.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (ms[mid][0] <= tClamp) lo = mid;
      else hi = mid;
    }
    const a = ms[lo];
    const b = ms[hi];
    const dtM = Math.max(0.0001, b[0] - a[0]);
    const frac = Math.max(0, Math.min(1, (tClamp - a[0]) / dtM));
    let dYaw = b[4] - a[4];
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    return {
      x: a[1] + (b[1] - a[1]) * frac,
      y: a[2] + (b[2] - a[2]) * frac,
      z: a[3] + (b[3] - a[3]) * frac,
      yaw: a[4] + dYaw * frac,
      vx: (b[1] - a[1]) / dtM,
      vy: (b[2] - a[2]) / dtM,
      vz: (b[3] - a[3]) / dtM
    };
  }

  muestraEn(tiempoNivel = 0) {
    return this._interpolarMuestra(tiempoNivel);
  }

  actualizar(tiempoNivel = 0) {
    const m = this._interpolarMuestra(tiempoNivel);
    if (!m) return;

    const g = this.personaje;
    g.grupo.position.set(m.x, m.y, m.z);
    g.grupo.rotation.y = m.yaw;
    g.aroPie.scale.setScalar(1 + Math.sin(tiempoNivel * 8) * 0.12);
    this.corona.position.y = 1.66 + Math.sin(tiempoNivel * 4.5) * 0.04;
    this.corona.rotation.y = tiempoNivel * 1.6;
    this.corona.rotation.x = Math.sin(tiempoNivel * 3.0) * 0.12;

    const terminado = tiempoNivel > this.tiempoRecord;
    g.matHolo.opacity = (terminado ? 0.30 : 0.54) + Math.sin(tiempoNivel * 6) * 0.08;
    g.matBrillo.opacity = terminado ? 0.45 : 0.88;

    const { vx, vy, vz } = m;
    const velH = Math.hypot(vx, vz);

    if (terminado) {
      g.piernaIzq.rotation.x = 0;
      g.piernaDer.rotation.x = 0;
      g.brazoIzq.rotation.x = -0.35;
      g.brazoDer.rotation.x = -0.35;
    } else if (Math.abs(vy) > 1.6) {
      const subiendo = vy > 0;
      g.brazoIzq.rotation.x = subiendo ? -2.0 : -1.15;
      g.brazoDer.rotation.x = subiendo ? -2.0 : -1.15;
      g.piernaIzq.rotation.x = subiendo ? -0.5 : 0.25;
      g.piernaDer.rotation.x = subiendo ? 0.4 : -0.25;
    } else if (velH > 0.5) {
      const s = Math.sin(tiempoNivel * 14);
      g.piernaIzq.rotation.x = s * 0.7;
      g.piernaDer.rotation.x = -s * 0.7;
      g.brazoIzq.rotation.x = -s * 0.65;
      g.brazoDer.rotation.x = s * 0.65;
    } else {
      g.piernaIzq.rotation.x = 0;
      g.piernaDer.rotation.x = 0;
      g.brazoIzq.rotation.x = 0;
      g.brazoDer.rotation.x = 0;
    }
  }
}
