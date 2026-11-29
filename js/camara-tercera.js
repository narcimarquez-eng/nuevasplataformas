// Cámara en tercera persona inteligente: seguimiento suave, control orbital (ratón/táctil/mando),
// inclinación ligera al saltar para ver los bordes y anticolisión con el terreno y las plataformas.
import * as THREE from 'three';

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

    // En el aire sube un poco el pitch efectivo para ver mejor el punto de aterrizaje
    const pitchEf = THREE.MathUtils.clamp(this.pitch + (estado.enSuelo ? 0 : 0.11), 0.14, 1.12);
    const cosP = Math.cos(pitchEf);
    const sinP = Math.sin(pitchEf);
    const dirAtrasX = -Math.sin(this.yaw) * cosP;
    const dirAtrasY = sinP;
    const dirAtrasZ = -Math.cos(this.yaw) * cosP;

    // Anticolisión: caminar por el rayo desde el objetivo hacia la cámara contra el terreno
    let distSegura = this.distBase;
    const pasos = 14;
    for (let i = 1; i <= pasos; i++) {
      const d = (this.distBase * i) / pasos;
      const px = this.objetivo.x + dirAtrasX * d;
      const py = this.objetivo.y + dirAtrasY * d;
      const pz = this.objetivo.z + dirAtrasZ * d;
      const hSuelo = Escenario.alturaEn(esc, px, pz) + 0.75;
      if (py < hSuelo) {
        distSegura = Math.max(2.2, (this.distBase * (i - 0.5)) / pasos);
        break;
      }
    }

    if (distSegura < this.distActual) {
      this.distActual += (distSegura - this.distActual) * Math.min(1, dt * 20);
    } else {
      this.distActual += (distSegura - this.distActual) * Math.min(1, dt * 7);
    }

    const posX = this.objetivo.x + dirAtrasX * this.distActual;
    const posZ = this.objetivo.z + dirAtrasZ * this.distActual;
    const minY = Escenario.alturaEn(esc, posX, posZ) + 0.65;
    const posY = Math.max(minY, this.objetivo.y + dirAtrasY * this.distActual);

    this.posicionActual.set(posX, posY, posZ);
    this.camera.position.copy(this.posicionActual);
    this.camera.lookAt(this.objetivo.x, this.objetivo.y + 0.15, this.objetivo.z);

    // Sensación de velocidad suavizando el FOV en tobogán, turbo o impulso
    const rapido = !!(estado.enTobogan || estado.tTurboPad > 0 || estado.tImpulsoDash > 0 || (estado.poderes && estado.poderes.turbo > 0));
    const fovObj = rapido ? 68 : 60;
    const nuevoFov = this.camera.fov + (fovObj - this.camera.fov) * Math.min(1, dt * 6);
    if (Math.abs(nuevoFov - this.camera.fov) > 0.05) {
      this.camera.fov = nuevoFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
