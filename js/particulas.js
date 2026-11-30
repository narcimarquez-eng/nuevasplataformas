// Pool ligero de partículas 3D (polvo al correr/aterrizar, onda de impacto, onda de doble salto, destellos y salpicaduras).
import * as THREE from 'three';

const MAX_PARTICULAS = 96;

export class SistemaParticulas {
  constructor(scene) {
    this.grupo = new THREE.Group();
    this.grupo.name = 'particulas';
    scene.add(this.grupo);

    const geo = new THREE.SphereGeometry(0.11, 6, 5);
    this.pool = [];
    for (let i = 0; i < MAX_PARTICULAS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 });
      const malla = new THREE.Mesh(geo, mat);
      malla.visible = false;
      this.grupo.add(malla);
      this.pool.push({
        malla,
        activa: false,
        vx: 0, vy: 0, vz: 0,
        grav: 9.8,
        vida: 0,
        vidaMax: 0.5,
        tamIni: 1
      });
    }
    this.cursor = 0;
  }

  _emitirUna(x, y, z, vx, vy, vz, color, tam = 1, vidaMax = 0.45, grav = 9.8) {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICULAS;
    p.activa = true;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.grav = grav;
    p.vida = vidaMax;
    p.vidaMax = vidaMax;
    p.tamIni = tam;
    p.malla.position.set(x, y, z);
    p.malla.scale.setScalar(tam);
    p.malla.material.color.set(color);
    p.malla.material.opacity = 0.9;
    p.malla.visible = true;
  }

  polvo(x, y, z, cantidad = 4, color = '#d6c3a5') {
    for (let i = 0; i < cantidad; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.6 + Math.random() * 1.4;
      this._emitirUna(
        x + (Math.random() - 0.5) * 0.35,
        y + 0.08,
        z + (Math.random() - 0.5) * 0.35,
        Math.cos(a) * v,
        0.8 + Math.random() * 1.2,
        Math.sin(a) * v,
        color,
        0.8 + Math.random() * 0.5,
        0.38,
        4.5
      );
    }
  }

  // Anillo radial de polvo al caer desde gran altura
  anilloPolvo(x, y, z, color = '#d6c3a5', cantidad = 14) {
    for (let i = 0; i < cantidad; i++) {
      const a = (i / cantidad) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
      const v = 2.4 + Math.random() * 1.3;
      this._emitirUna(
        x + Math.cos(a) * 0.25,
        y + 0.1,
        z + Math.sin(a) * 0.25,
        Math.cos(a) * v,
        0.65 + Math.random() * 0.7,
        Math.sin(a) * v,
        color,
        1.15 + Math.random() * 0.35,
        0.46,
        3.2
      );
    }
  }

  // Onda horizontal luminosa bajo las botas al ejecutar el doble salto en el aire
  ondaAerea(x, y, z, color = '#7dd3fc') {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const v = 2.8;
      this._emitirUna(
        x + Math.cos(a) * 0.22,
        y,
        z + Math.sin(a) * 0.22,
        Math.cos(a) * v,
        0.15,
        Math.sin(a) * v,
        i % 2 === 0 ? color : '#f8fafc',
        0.92,
        0.32,
        0.6
      );
    }
  }

  destello(x, y, z, color = '#fde047', cantidad = 10) {
    for (let i = 0; i < cantidad; i++) {
      const a = (i / cantidad) * Math.PI * 2 + Math.random() * 0.4;
      const v = 1.6 + Math.random() * 2.2;
      this._emitirUna(
        x, y + 0.8, z,
        Math.cos(a) * v,
        2.0 + Math.random() * 2.5,
        Math.sin(a) * v,
        color,
        0.95,
        0.55,
        7.5
      );
    }
  }

  salpicadura(x, y, z, esLava = false) {
    const col = esLava ? '#ff6a1a' : '#7dd3fc';
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 1.2 + Math.random() * 2.6;
      this._emitirUna(
        x, y + 0.15, z,
        Math.cos(a) * v,
        3.2 + Math.random() * 3.4,
        Math.sin(a) * v,
        col,
        1.1,
        0.6,
        14
      );
    }
  }

  actualizar(dt) {
    for (const p of this.pool) {
      if (!p.activa) continue;
      p.vida -= dt;
      if (p.vida <= 0) {
        p.activa = false;
        p.malla.visible = false;
        continue;
      }
      p.vy -= p.grav * dt;
      p.malla.position.x += p.vx * dt;
      p.malla.position.y += p.vy * dt;
      p.malla.position.z += p.vz * dt;
      const f = p.vida / p.vidaMax;
      p.malla.scale.setScalar(p.tamIni * (0.3 + 0.7 * f));
      p.malla.material.opacity = f * 0.9;
    }
  }
}
