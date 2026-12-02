// Cámara en tercera persona inteligente: seguimiento suave, control orbital (ratón/táctil/mando),
// inclinación ligera al saltar para ver los bordes y anticolisión con terreno, muros, torres y rocas.
import * as THREE from 'three';
import { calcularDistanciaSeguraCamara } from './fisica-jugador.js';

export class CamaraTercera {
  constructor(camera, opts = {}) {
    this.camera = camera;
    this.yaw = opts.yaw || 0;
    this.pitch = opts.pitch != null ? opts.pitch : 0.34;
    this.distBase = opts.distancia || 8.2;
    this.distActual = this.distBase;
    this.objetivo = new THREE.Vector3();
    this.posicionActual = new THREE.Vector3();
    this.iniciada = false;
    this.bloqueadaPorSolido = false;
    this.sacudidaInt = 0;
    this.sacudidaTiempo = 0;
    this.sacudidaDur = 0.2;
    this.relojSacudida = 0;
  }

  sacudir(intensidad = 0.22, duracion = 0.22) {
    if (intensidad > this.sacudidaInt * (this.sacudidaTiempo / Math.max(0.05, this.sacudidaDur))) {
      this.sacudidaInt = intensidad;
      this.sacudidaDur = Math.max(0.06, duracion);
      this.sacudidaTiempo = this.sacudidaDur;
    }
  }

  ajustarAngulo(dYaw, dPitch = 0) {
    this.yaw += dYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, 0.12, 1.05);
  }

  reiniciarA(estado) {
    this.yaw = estado.yaw;
    this.pitch = 0.36;
    this.iniciada = false;
  }

  /**
   * Convierte una entrada relativa a la cámara (derecha [-1..1], adelante [-1..1])
   * a vector de movimiento en espacio mundo (moverX, moverZ).
   */
  entradaAMundo(derecha, adelante) {
    // La cámara mira desde (sin(yaw), cos(yaw)) atrás hacia (-sin(yaw), -cos(yaw)) delante?
    // Convenio: posCam = target - dirAdelante * dist, con dirAdelante = (sin(yaw), cos(yaw))
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // Vector hacia delante en XZ = (sinY, cosY); vector hacia la derecha = (-cosY, sinY)
    return {
      moverX: sinY * adelante - cosY * derecha,
      moverZ: cosY * adelante + sinY * derecha
    };
  }

  actualizar(estado, entradaCam, dt, esc, colisiones, Escenario) {
    // Rotación manual (teclas Q/E, ratón, arrastre táctil o stick derecho)
    if (entradaCam.girarYaw) this.yaw -= entradaCam.girarYaw * dt * 2.2;
    if (entradaCam.girarPitch) {
      this.pitch = THREE.MathUtils.clamp(this.pitch + entradaCam.girarPitch * dt * 1.5, 0.12, 1.05);
    }
    if (entradaCam.zoom) {
      this.distBase = THREE.MathUtils.clamp(this.distBase + entradaCam.zoom, 5.2, 13.5);
    }

    // Seguimiento suave detrás al avanzar y alineación ligera con curvas del recorrido (herradura, espiral, zigzag)
    const velH = Math.hypot(estado.vx, estado.vz);
    if (!entradaCam.rotandoManual && velH > 1.8) {
      const dirCamX = Math.sin(this.yaw);
      const dirCamZ = Math.cos(this.yaw);
      const lado = (-dirCamZ * estado.vx + dirCamX * estado.vz) / velH;
      this.yaw -= lado * dt * 0.52;
      if (colisiones && colisiones.eje && colisiones.eje.length > 2) {
        let mejorD2 = Infinity;
        let mejorQ = null;
        for (const q of colisiones.eje) {
          const d2 = (q.x - estado.x) ** 2 + (q.z - estado.z) ** 2;
          if (d2 < mejorD2) { mejorD2 = d2; mejorQ = q; }
        }
        if (mejorQ && mejorD2 < 24 * 24) {
          const dotRuta = (estado.vx * mejorQ.tx + estado.vz * mejorQ.tz) / velH;
          if (dotRuta > 0.55) {
            const yawRuta = Math.atan2(mejorQ.tx, mejorQ.tz);
            let diff = yawRuta - this.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) < 1.15) this.yaw += diff * dt * 0.85;
          }
        }
      }
    }

    const alturaObjetivo = estado.y + 1.45;
    if (!this.iniciada) {
      this.objetivo.set(estado.x, alturaObjetivo, estado.z);
      this.iniciada = true;
    } else {
      const kXZ = Math.min(1, dt * 14);
      const kY = Math.min(1, dt * (estado.enSuelo ? 10 : 5.5));
      this.objetivo.x += (estado.x - this.objetivo.x) * kXZ;
      this.objetivo.z += (estado.z - this.objetivo.z) * kXZ;
      this.objetivo.y += (alturaObjetivo - this.objetivo.y) * kY;
    }

    // En K.O. cómico (pinchazo o lanzamiento) hacer acercamiento dramático (zoom corto) hacia la acción
    const enDerrota = !!estado.derrota;
    if (enDerrota && estado.derrota.focoX != null) {
      const yawImpacto = Math.atan2(estado.x - estado.derrota.focoX, estado.z - estado.derrota.focoZ) + 0.55;
      let dY = yawImpacto - this.yaw;
      while (dY > Math.PI) dY -= Math.PI * 2;
      while (dY < -Math.PI) dY += Math.PI * 2;
      this.yaw += dY * Math.min(1, dt * 4.5);
    } else if (estado.enCanon && !entradaCam.rotandoManual) {
      let dY = estado.yaw - this.yaw;
      while (dY > Math.PI) dY -= Math.PI * 2;
      while (dY < -Math.PI) dY += Math.PI * 2;
      this.yaw += dY * Math.min(1, dt * 3.8);
    }

    const pitchBaseEf = THREE.MathUtils.clamp(
      this.pitch + (enDerrota ? 0.06 : (estado.enCanon ? 0.14 : (estado.enSuelo ? 0 : 0.11))),
      0.14,
      1.12
    );
    const pitchEf = (estado.enCueva && !enDerrota) ? Math.min(pitchBaseEf, 0.22) : pitchBaseEf;
    const cosP = Math.cos(pitchEf);
    const sinP = Math.sin(pitchEf);
    const dirAtrasX = -Math.sin(this.yaw) * cosP;
    const dirAtrasY = sinP;
    const dirAtrasZ = -Math.cos(this.yaw) * cosP;

    const distDeseada = enDerrota ? 4.15 : (estado.enCanon ? (this.distBase + 2.6) : (estado.enCueva ? Math.min(this.distBase, 5.8) : this.distBase));
    // Anticolisión: caminar por el rayo desde el objetivo hacia la cámara contra terreno, muros, torres y rocas
    const distSegura = calcularDistanciaSeguraCamara(
      this.objetivo.x,
      this.objetivo.y,
      this.objetivo.z,
      dirAtrasX,
      dirAtrasY,
      dirAtrasZ,
      distDeseada,
      esc,
      colisiones,
      Escenario
    );
    this.bloqueadaPorSolido = distSegura < distDeseada - 0.15;

    if (distSegura < this.distActual) {
      this.distActual += (distSegura - this.distActual) * Math.min(1, dt * (enDerrota ? 16 : 20));
    } else {
      this.distActual += (distSegura - this.distActual) * Math.min(1, dt * 7);
    }

    const posX = this.objetivo.x + dirAtrasX * this.distActual;
    const posZ = this.objetivo.z + dirAtrasZ * this.distActual;
    const minY = Escenario.alturaEn(esc, posX, posZ) + 0.65;
    const posY = Math.max(minY, this.objetivo.y + dirAtrasY * this.distActual);

    this.posicionActual.set(posX, posY, posZ);
    let offX = 0, offY = 0, offZ = 0;
    if (this.sacudidaTiempo > 0) {
      this.sacudidaTiempo = Math.max(0, this.sacudidaTiempo - dt);
      this.relojSacudida += dt * 46;
      const env = (this.sacudidaTiempo / this.sacudidaDur) ** 1.5;
      const amp = this.sacudidaInt * env;
      offX = Math.sin(this.relojSacudida * 1.13) * amp * 0.75;
      offY = Math.cos(this.relojSacudida * 1.71) * amp;
      offZ = Math.sin(this.relojSacudida * 0.89 + 1.2) * amp * 0.65;
    }
    this.camera.position.set(posX + offX, posY + offY, posZ + offZ);
    this.camera.lookAt(this.objetivo.x + offX * 0.35, this.objetivo.y + 0.15 + offY * 0.45, this.objetivo.z + offZ * 0.35);

    // Zoom de lente en K.O. cómico (FOV 46°), cañón (FOV 72°) o sensación de velocidad progresiva
    const extraVel = Math.max(0, Math.min(1, (velH - 8.6) / 6.5));
    const rapido = !!(estado.enTobogan || estado.tTurboPad > 0 || estado.tImpulsoDash > 0 || (estado.poderes && estado.poderes.turbo > 0));
    const fovObj = enDerrota ? 46 : (estado.enCanon ? 72 : (rapido ? (66 + extraVel * 3.5) : (60 + extraVel * 2.0)));
    const nuevoFov = this.camera.fov + (fovObj - this.camera.fov) * Math.min(1, dt * (enDerrota ? 14 : 6.5));
    if (Math.abs(nuevoFov - this.camera.fov) > 0.05) {
      this.camera.fov = nuevoFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Órbita libre alrededor del jugador cuando la partida está en Modo Foto.
   */
  actualizarFoto(estado, entradaCam, dt, esc, Escenario) {
    if (entradaCam.girarYaw) this.yaw -= entradaCam.girarYaw * dt * 2.4;
    if (entradaCam.girarPitch) {
      this.pitch = THREE.MathUtils.clamp(this.pitch + entradaCam.girarPitch * dt * 1.7, -0.14, 1.15);
    }
    if (entradaCam.zoom) {
      this.distBase = THREE.MathUtils.clamp(this.distBase + entradaCam.zoom, 3.2, 15.5);
    }

    const objX = estado.x;
    const objY = estado.y + 1.35;
    const objZ = estado.z;
    this.objetivo.set(objX, objY, objZ);

    const cosP = Math.cos(this.pitch);
    const dirAtrasX = -Math.sin(this.yaw) * cosP;
    const dirAtrasZ = -Math.cos(this.yaw) * cosP;
    const dirAtrasY = Math.sin(this.pitch);

    const posX = objX + dirAtrasX * this.distBase;
    const posZ = objZ + dirAtrasZ * this.distBase;
    const minY = Escenario.alturaEn(esc, posX, posZ) + 0.55;
    const posY = Math.max(minY, objY + dirAtrasY * this.distBase);

    this.camera.position.set(posX, posY, posZ);
    this.camera.lookAt(objX, objY + 0.1, objZ);

    if (Math.abs(this.camera.fov - 52) > 0.05) {
      this.camera.fov += (52 - this.camera.fov) * Math.min(1, dt * 10);
      this.camera.updateProjectionMatrix();
    }
  }
}
