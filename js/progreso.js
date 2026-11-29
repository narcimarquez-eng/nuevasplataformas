// Guardado local de progreso, estrellas, mejores marcas, desbloqueo y preferencias.
import { MUNDOS, todasLasFases, siguienteFase } from './catalogo-mundos.js';

const CLAVE_STORAGE = 'nuevasPlataformas.progreso.v1';

function crearEstadoInicial() {
  return {
    desbloqueadas: { '1-1': true },
    resultados: {}, // faseId -> { estrellas, mejorTiempo, mejorMonedas, totalMonedas }
    modoLibre: false,
    personajeId: 'mascota',
    calidadId: null,
    sonidoActivo: true
  };
}

export function evaluarVictoria(fase, tiempo, monedas, totalMonedas) {
  const reqMonedas = totalMonedas > 0 ? Math.ceil(totalMonedas * 0.75) : 0;
  const estrellaMeta = true;
  const estrellaMonedas = monedas >= reqMonedas;
  const estrellaTiempo = tiempo <= fase.metaTiempo;
  const estrellas = (estrellaMeta ? 1 : 0) + (estrellaMonedas ? 1 : 0) + (estrellaTiempo ? 1 : 0);
  return {
    estrellas,
    estrellaMeta,
    estrellaMonedas,
    estrellaTiempo,
    reqMonedas
  };
}

export class GestorProgreso {
  constructor() {
    this.datos = this._cargar();
  }

  _cargar() {
    try {
      const bruto = typeof localStorage !== 'undefined' ? localStorage.getItem(CLAVE_STORAGE) : null;
      if (!bruto) return crearEstadoInicial();
      const parsed = JSON.parse(bruto);
      const base = crearEstadoInicial();
      return {
        desbloqueadas: Object.assign(base.desbloqueadas, parsed.desbloqueadas || {}),
        resultados: parsed.resultados || {},
        modoLibre: !!parsed.modoLibre,
        personajeId: parsed.personajeId || 'mascota',
        calidadId: parsed.calidadId || null,
        sonidoActivo: parsed.sonidoActivo !== false
      };
    } catch {
      return crearEstadoInicial();
    }
  }

  _guardar() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CLAVE_STORAGE, JSON.stringify(this.datos));
      }
    } catch {
      // Ignorar si el almacenamiento está restringido
    }
  }

  estaDesbloqueada(faseId) {
    return !!this.datos.modoLibre || !!this.datos.desbloqueadas[faseId];
  }

  mundoDesbloqueado(mundoId) {
    if (this.datos.modoLibre) return true;
    const mundo = MUNDOS.find(m => m.id === mundoId);
    return mundo ? mundo.fases.some(f => this.estaDesbloqueada(f.id)) : false;
  }

  setModoLibre(v) {
    this.datos.modoLibre = !!v;
    this._guardar();
  }

  setPreferencias(parcial) {
    Object.assign(this.datos, parcial);
    this._guardar();
  }

  resultadoFase(faseId) {
    return this.datos.resultados[faseId] || null;
  }

  estrellasMundo(mundoId) {
    const mundo = MUNDOS.find(m => m.id === mundoId);
    if (!mundo) return { conseguidas: 0, posibles: 12 };
    let conseguidas = 0;
    for (const f of mundo.fases) {
      conseguidas += (this.datos.resultados[f.id]?.estrellas || 0);
    }
    return { conseguidas, posibles: mundo.fases.length * 3 };
  }

  estrellasTotales() {
    const todas = todasLasFases();
    let conseguidas = 0;
    for (const { fase } of todas) {
      conseguidas += (this.datos.resultados[fase.id]?.estrellas || 0);
    }
    return { conseguidas, posibles: todas.length * 3 };
  }

  primeraFasePendiente() {
    const todas = todasLasFases();
    for (const item of todas) {
      if (this.estaDesbloqueada(item.fase.id) && !this.datos.resultados[item.fase.id]) {
        return item;
      }
    }
    return todas[0];
  }

  /**
   * Calcula las estrellas de la partida y guarda si mejora marcas o desbloquea la siguiente fase.
   */
  registrarVictoria(fase, tiempo, monedas, totalMonedas) {
    const evalRes = evaluarVictoria(fase, tiempo, monedas, totalMonedas);
    const { estrellas, estrellaMeta, estrellaMonedas, estrellaTiempo, reqMonedas } = evalRes;

    const previo = this.datos.resultados[fase.id];
    const nuevoRecordTiempo = !previo || tiempo < previo.mejorTiempo;
    this.datos.resultados[fase.id] = {
      estrellas: Math.max(estrellas, previo?.estrellas || 0),
      mejorTiempo: previo ? Math.min(tiempo, previo.mejorTiempo) : tiempo,
      mejorMonedas: previo ? Math.max(monedas, previo.mejorMonedas) : monedas,
      totalMonedas
    };

    const sig = siguienteFase(fase.id);
    let desbloqueoNueva = null;
    if (sig && !this.datos.desbloqueadas[sig.fase.id]) {
      this.datos.desbloqueadas[sig.fase.id] = true;
      desbloqueoNueva = sig;
    }

    this._guardar();
    return {
      estrellas,
      estrellaMeta,
      estrellaMonedas,
      estrellaTiempo,
      reqMonedas,
      nuevoRecordTiempo,
      desbloqueoNueva
    };
  }

  registrarVictoriaContrarreloj(fase, tiempoUsado, tiempoSobrante) {
    const previo = this.datos.resultados[fase.id] || {
      estrellas: 1,
      mejorTiempo: tiempoUsado,
      mejorMonedas: 0,
      totalMonedas: 0
    };
    const limite = fase.tiempoContra || Math.round(fase.metaTiempo * 0.72);
    let medalla = 'bronce';
    if (tiempoSobrante >= limite * 0.25) medalla = 'oro';
    else if (tiempoSobrante >= limite * 0.1) medalla = 'plata';

    const mejorContra = previo.mejorContrarreloj != null
      ? Math.min(previo.mejorContrarreloj, tiempoUsado)
      : tiempoUsado;
    const rango = { bronce: 1, plata: 2, oro: 3 };
    const mejorMedalla = (!previo.medallaContra || rango[medalla] > rango[previo.medallaContra])
      ? medalla
      : previo.medallaContra;

    this.datos.resultados[fase.id] = Object.assign({}, previo, {
      mejorContrarreloj: mejorContra,
      medallaContra: mejorMedalla
    });
    this._guardar();
    return {
      medalla,
      mejorMedalla,
      nuevoRecordContra: previo.mejorContrarreloj == null || tiempoUsado < previo.mejorContrarreloj
    };
  }
}
