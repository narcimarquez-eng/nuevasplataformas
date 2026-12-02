// Controles unificados: teclado (WASD/Flechas + Espacio), mando (Gamepad API)
// y móvil horizontal (joystick virtual izquierdo, botón grande de salto y arrastre de cámara).

export class GestorControles {
  constructor(opts = {}) {
    this.lienzo = opts.lienzo;
    this.elJoystick = opts.elJoystick;
    this.elPalanca = opts.elPalanca;
    this.elBotonSalto = opts.elBotonSalto;
    this.elBotonImpulso = opts.elBotonImpulso;
    this.elBotonPicado = opts.elBotonPicado;
    this.alPausar = opts.alPausar || (() => {});
    this.alReiniciar = opts.alReiniciar || (() => {});
    this.alMoverCamara = opts.alMoverCamara || (() => {});

    this.teclas = new Set();
    this.esTactil = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

    this.joy = { id: null, cx: 0, cy: 0, dx: 0, dy: 0, radio: 54 };
    this.saltoTactil = false;
    this.saltoTouchIds = new Set();
    this.impulsoTactil = false;
    this.impulsoTouchIds = new Set();
    this.picadoTactil = false;
    this.picadoTouchIds = new Set();
    this.camTouch = { id: null, x: 0, y: 0 };
    this.arrastreRaton = false;
    this.deltaRatonX = 0;
    this.deltaRatonY = 0;
    this.deltaRueda = 0;
    this._mandoMenuCd = 0;
    this._mandoBtnsPrev = { a: false, b: false, start: false };

    this._instalarTeclado();
    this._instalarRaton();
    this._instalarTactil();
  }

  _instalarTeclado() {
    window.addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (e.code === 'Escape' || e.code === 'KeyP') this.alPausar();
        if (e.code === 'KeyR') this.alReiniciar();
      }
      this.teclas.add(e.code);
    });
    window.addEventListener('keyup', e => {
      this.teclas.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.teclas.clear();
      this.saltoTactil = false;
      this.saltoTouchIds.clear();
      this.impulsoTactil = false;
      this.impulsoTouchIds.clear();
      this.picadoTactil = false;
      this.picadoTouchIds.clear();
      this._resetJoystick();
    });
  }

  _instalarRaton() {
    if (!this.lienzo) return;
    this.lienzo.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') return;
      if (e.button === 0 || e.button === 2) {
        this.arrastreRaton = true;
      }
    });
    window.addEventListener('pointermove', e => {
      if (!this.arrastreRaton || e.pointerType !== 'mouse') return;
      this.deltaRatonX += e.movementX || 0;
      this.deltaRatonY += e.movementY || 0;
    });
    window.addEventListener('pointerup', e => {
      if (e.pointerType === 'mouse') this.arrastreRaton = false;
    });
    this.lienzo.addEventListener('wheel', e => {
      this.deltaRueda += Math.sign(e.deltaY) * 0.65;
    }, { passive: true });
    this.lienzo.addEventListener('contextmenu', e => e.preventDefault());
  }

  _resetJoystick() {
    this.joy.id = null;
    this.joy.dx = 0;
    this.joy.dy = 0;
    if (this.elPalanca) this.elPalanca.style.transform = 'translate(0px, 0px)';
  }

  _actualizarPalanca(clientX, clientY) {
    const r = this.joy.radio;
    let dx = clientX - this.joy.cx;
    let dy = clientY - this.joy.cy;
    const dist = Math.hypot(dx, dy);
    if (dist > r) {
      dx = (dx / dist) * r;
      dy = (dy / dist) * r;
    }
    this.joy.dx = dx / r;
    this.joy.dy = dy / r;
    if (this.elPalanca) {
      this.elPalanca.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    }
  }

  _instalarTactil() {
    if (this.elJoystick) {
      this.elJoystick.addEventListener('touchstart', e => {
        e.preventDefault();
        if (this.joy.id !== null) return;
        const t = e.changedTouches[0];
        const rect = this.elJoystick.getBoundingClientRect();
        this.joy.id = t.identifier;
        this.joy.cx = rect.left + rect.width / 2;
        this.joy.cy = rect.top + rect.height / 2;
        this.joy.radio = Math.max(36, rect.width * 0.42);
        this._actualizarPalanca(t.clientX, t.clientY);
      }, { passive: false });
    }

    if (this.elBotonSalto) {
      this.elBotonSalto.addEventListener('touchstart', e => {
        e.preventDefault();
        for (const t of e.changedTouches) this.saltoTouchIds.add(t.identifier);
        this.saltoTactil = true;
        this.elBotonSalto.classList.add('pulsado');
      }, { passive: false });
      const soltarSalto = e => {
        for (const t of e.changedTouches) this.saltoTouchIds.delete(t.identifier);
        if (this.saltoTouchIds.size === 0) {
          this.saltoTactil = false;
          this.elBotonSalto.classList.remove('pulsado');
        }
      };
      this.elBotonSalto.addEventListener('touchend', soltarSalto);
      this.elBotonSalto.addEventListener('touchcancel', soltarSalto);
    }

    if (this.elBotonImpulso) {
      this.elBotonImpulso.addEventListener('touchstart', e => {
        e.preventDefault();
        for (const t of e.changedTouches) this.impulsoTouchIds.add(t.identifier);
        this.impulsoTactil = true;
        this.elBotonImpulso.classList.add('pulsado');
      }, { passive: false });
      const soltarImpulso = e => {
        for (const t of e.changedTouches) this.impulsoTouchIds.delete(t.identifier);
        if (this.impulsoTouchIds.size === 0) {
          this.impulsoTactil = false;
          this.elBotonImpulso.classList.remove('pulsado');
        }
      };
      this.elBotonImpulso.addEventListener('touchend', soltarImpulso);
      this.elBotonImpulso.addEventListener('touchcancel', soltarImpulso);
    }

    if (this.elBotonPicado) {
      this.elBotonPicado.addEventListener('touchstart', e => {
        e.preventDefault();
        for (const t of e.changedTouches) this.picadoTouchIds.add(t.identifier);
        this.picadoTactil = true;
        this.elBotonPicado.classList.add('pulsado');
      }, { passive: false });
      const soltarPicado = e => {
        for (const t of e.changedTouches) this.picadoTouchIds.delete(t.identifier);
        if (this.picadoTouchIds.size === 0) {
          this.picadoTactil = false;
          this.elBotonPicado.classList.remove('pulsado');
        }
      };
      this.elBotonPicado.addEventListener('touchend', soltarPicado);
      this.elBotonPicado.addEventListener('touchcancel', soltarPicado);
    }

    if (this.lienzo) {
      this.lienzo.addEventListener('touchstart', e => {
        for (const t of e.changedTouches) {
          if (this.camTouch.id === null && t.identifier !== this.joy.id
            && !this.saltoTouchIds.has(t.identifier) && !this.impulsoTouchIds.has(t.identifier)
            && !this.picadoTouchIds.has(t.identifier)) {
            this.camTouch.id = t.identifier;
            this.camTouch.x = t.clientX;
            this.camTouch.y = t.clientY;
          }
        }
      }, { passive: true });
    }

    window.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          e.preventDefault();
          this._actualizarPalanca(t.clientX, t.clientY);
        } else if (t.identifier === this.camTouch.id) {
          const dx = t.clientX - this.camTouch.x;
          const dy = t.clientY - this.camTouch.y;
          this.camTouch.x = t.clientX;
          this.camTouch.y = t.clientY;
          this.alMoverCamara(-dx * 0.0065, dy * 0.005);
        }
      }
    }, { passive: false });

    const finToque = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) this._resetJoystick();
        if (t.identifier === this.camTouch.id) this.camTouch.id = null;
      }
    };
    window.addEventListener('touchend', finToque);
    window.addEventListener('touchcancel', finToque);
  }

  _leerMando() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const zonaMuerta = v => (Math.abs(v) < 0.16 ? 0 : v);
      const ax0 = zonaMuerta(gp.axes[0] || 0);
      const ax1 = zonaMuerta(gp.axes[1] || 0);
      const ax2 = zonaMuerta(gp.axes[2] || 0);
      const ax3 = zonaMuerta(gp.axes[3] || 0);
      const dpadX = (gp.buttons[15]?.pressed ? 1 : 0) - (gp.buttons[14]?.pressed ? 1 : 0);
      const dpadY = (gp.buttons[13]?.pressed ? 1 : 0) - (gp.buttons[12]?.pressed ? 1 : 0);
      return {
        der: Math.abs(ax0) > Math.abs(dpadX) ? ax0 : dpadX,
        ade: -(Math.abs(ax1) > Math.abs(dpadY) ? ax1 : dpadY),
        camYaw: ax2,
        camPitch: ax3,
        saltar: !!(gp.buttons[0]?.pressed || gp.buttons[2]?.pressed),
        impulso: !!(gp.buttons[1]?.pressed || gp.buttons[5]?.pressed),
        picado: !!(gp.buttons[3]?.pressed || gp.buttons[4]?.pressed || gp.buttons[6]?.pressed)
      };
    }
    return null;
  }

  leer() {
    const t = this.teclas;
    let der = (t.has('KeyD') || t.has('ArrowRight') ? 1 : 0) - (t.has('KeyA') || t.has('ArrowLeft') ? 1 : 0);
    let ade = (t.has('KeyW') || t.has('ArrowUp') ? 1 : 0) - (t.has('KeyS') || t.has('ArrowDown') ? 1 : 0);
    let saltar = t.has('Space') || this.saltoTactil;
    let impulso = t.has('ShiftLeft') || t.has('ShiftRight') || t.has('ControlLeft') || t.has('KeyK') || this.impulsoTactil;
    let picado = t.has('KeyC') || t.has('KeyX') || t.has('ControlRight') || this.picadoTactil;
    let girarYaw = (t.has('KeyE') ? 1 : 0) - (t.has('KeyQ') ? 1 : 0);
    let girarPitch = 0;

    if (Math.abs(this.joy.dx) > 0.05 || Math.abs(this.joy.dy) > 0.05) {
      der += this.joy.dx;
      ade -= this.joy.dy;
    }

    const mando = this._leerMando();
    if (mando) {
      der += mando.der;
      ade += mando.ade;
      girarYaw += mando.camYaw * 1.1;
      girarPitch += mando.camPitch * 0.85;
      saltar = saltar || mando.saltar;
      impulso = impulso || mando.impulso;
      picado = picado || mando.picado;
    }

    // Aplicar giro de ratón acumulado
    if (this.deltaRatonX || this.deltaRatonY) {
      this.alMoverCamara(-this.deltaRatonX * 0.0055, this.deltaRatonY * 0.0045);
      this.deltaRatonX = 0;
      this.deltaRatonY = 0;
    }
    const zoom = this.deltaRueda;
    this.deltaRueda = 0;

    const mag = Math.hypot(der, ade);
    if (mag > 1) {
      der /= mag;
      ade /= mag;
    }

    return {
      derecha: der,
      adelante: ade,
      saltar,
      impulso,
      picado,
      girarYaw,
      girarPitch,
      zoom,
      rotandoManual: this.arrastreRaton || this.camTouch.id !== null || Math.abs(girarYaw) > 0.05
    };
  }

  /**
   * Lectura discreta del mando para navegar botones y modales de menú.
   */
  leerNavegacionMenu(dt = 0.016) {
    this._mandoMenuCd = Math.max(0, this._mandoMenuCd - dt);
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return { dirX: 0, dirY: 0, confirmar: false, volver: false, pausa: false };
    }
    const pads = navigator.getGamepads();
    let gp = null;
    for (const p of pads) {
      if (p && p.connected) { gp = p; break; }
    }
    if (!gp) {
      this._mandoBtnsPrev = { a: false, b: false, start: false };
      return { dirX: 0, dirY: 0, confirmar: false, volver: false, pausa: false };
    }

    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    const rawX = (gp.buttons[15]?.pressed ? 1 : 0) - (gp.buttons[14]?.pressed ? 1 : 0) || (Math.abs(ax) > 0.55 ? Math.sign(ax) : 0);
    const rawY = (gp.buttons[13]?.pressed ? 1 : 0) - (gp.buttons[12]?.pressed ? 1 : 0) || (Math.abs(ay) > 0.55 ? Math.sign(ay) : 0);

    let dirX = 0;
    let dirY = 0;
    if ((rawX !== 0 || rawY !== 0) && this._mandoMenuCd <= 0) {
      dirX = rawX;
      dirY = rawY;
      this._mandoMenuCd = 0.22;
    }

    const a = !!gp.buttons[0]?.pressed;
    const b = !!gp.buttons[1]?.pressed;
    const start = !!gp.buttons[9]?.pressed;
    const res = {
      dirX,
      dirY,
      confirmar: a && !this._mandoBtnsPrev.a,
      volver: b && !this._mandoBtnsPrev.b,
      pausa: start && !this._mandoBtnsPrev.start
    };
    this._mandoBtnsPrev = { a, b, start };
    return res;
  }
}
