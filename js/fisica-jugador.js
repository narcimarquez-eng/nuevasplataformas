// Motor de física y colisiones para plataformas 3D (ESM puro, sin DOM ni Three.js).
// Calibrado a Escenario.SALTO ({ largo: 5, alto: 2.4 }) para garantizar que todo nivel
// validado por Mundos- sea cómodo, divertido y 100 % superable.

export const PARAMETROS_FISICA = {
  radio: 0.38,
  altura: 1.75,
  velMax: 8.4,
  acelSuelo: 44,
  frenoSuelo: 50,
  acelAire: 34,
  frenoAire: 8,
  vSalto: 11.7,       // Altura máx ≈ 2,85 m (> 2,4 m); alcance > 6,8 m (> 5 m)
  gSubida: 24,
  gCaida: 34,
  gCorteSalto: 56,    // Soltar salto pronto recorta la altura
  velCaidaMax: 32,
  coyoteTime: 0.14,
  jumpBuffer: 0.14,
  subidaPaso: 0.55,   // Escalón caminable sin saltar
  pendienteMax: 1.22  // ~50°: paredes/cortados bloquean subir andando
};

const DEG = Math.PI / 180;

function aLocalObb(wx, wz, obb) {
  const dx = wx - obb.x;
  const dz = wz - obb.z;
  return {
    lx: dx * obb.cos - dz * obb.sin,
    lz: dx * obb.sin + dz * obb.cos
  };
}

function aMundoObb(lx, lz, obb) {
  return {
    x: obb.x + lx * obb.cos + lz * obb.sin,
    z: obb.z - lx * obb.sin + lz * obb.cos
  };
}

function interpolarEjeRuta(eje, sBuscado) {
  if (!eje || !eje.length) return { x: 0, z: 0, tx: 0, tz: 1 };
  const sc = Math.max(0, Math.min(eje[eje.length - 1].s, sBuscado));
  for (let i = 0; i < eje.length - 1; i++) {
    const a = eje[i], b = eje[i + 1];
    if (sc <= b.s || i === eje.length - 2) {
      const f = b.s > a.s ? (sc - a.s) / (b.s - a.s) : 0;
      const tx = a.tx + (b.tx - a.tx) * f;
      const tz = a.tz + (b.tz - a.tz) * f;
      const n = Math.hypot(tx, tz) || 1;
      return {
        x: a.x + (b.x - a.x) * f,
        z: a.z + (b.z - a.z) * f,
        tx: tx / n,
        tz: tz / n
      };
    }
  }
  return eje[0];
}

/**
 * Precalcula colisionadores de plataformas, agua, monedas, checkpoints, inicio y meta.
 */
export function prepararColisionesNivel(esc, Escenario) {
  const plataformas = [];
  const aguas = [];
  const lagos = [];
  const monedas = [];
  const potenciadores = [];
  const obstaculos = [];
  const criaturas = [];
  const rocasRodantes = [];
  const trampasPinchos = [];
  const proyectilesEnemigos = [];
  const ondasEnemigas = [];
  const pendulos = [];
  const geiseres = [];
  const rastrillos = [];
  const mecanismos = [];
  let jefe = null;
  const arosTiempo = [];
  const estrellasAldea = [];
  const gemasSecretas = [];
  const medallonesEstrella = [];
  const corrientesTermicas = [];
  const tirolinas = [];
  const llavesCofre = [];
  const cofresTesoro = [];
  const zonasViento = [];
  const canones = [];
  const portalesAtajo = [];
  const puertasMonumentales = [];
  const checkpoints = [];
  const solidosCamara = [];
  let inicio = { x: 0, z: 0, y: Escenario.alturaEn(esc, 0, 0), rotY: 0 };
  let meta = null;

  for (const el of esc.elementos || []) {
    const sueloEl = Escenario.alturaEn(esc, el.x, el.z);
    const yBase = sueloEl + (el.y || 0);
    const rad = (el.rotY || 0) * DEG;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const p = el.props || {};

    if (el.tipo === 'plataforma') {
      const grosor = p.grosor || 1;
      const semiancho = (p.ancho || 4) * 0.5;
      const semifondo = (p.fondo || 4) * 0.5;
      const yTop = yBase + grosor;
      const esTableroFino = p.estilo === 'madera' || p.estilo === 'balcon'
        || p.estilo === 'pasarela_tejado' || p.estilo === 'toldo_rebote' || p.estilo === 'puente_urbano' || p.estilo === 'cornisa';
      const yBot = yBase + (esTableroFino ? Math.max(0, grosor - 0.42) : 0);
      const rebote = p.rebote || (p.estilo === 'trampolin' ? 16.5 : (p.estilo === 'toldo_rebote' ? 15.2 : 0));
      const fragil = !!(p.fragil || p.estilo === 'fragil');
      const movil = p.movil ? {
        ejeLocal: p.movil.ejeLocal || 'x',
        amp: Number(p.movil.amp) || 0,
        vel: Number(p.movil.vel) || 1.2,
        fase: Number(p.movil.fase) || 0
      } : null;
      const balancin = p.balancin ? {
        eje: p.balancin.eje || 'x',
        maxAng: Number(p.balancin.maxAng) || 0.28,
        vel: Number(p.balancin.vel) || 2.5,
        angActual: 0
      } : null;
      const volteo = p.volteo ? {
        periodo: Math.max(3.6, Number(p.volteo.periodo) || 5.4),
        duracionVuelta: Math.max(0.6, Number(p.volteo.duracionVuelta) || 1.0),
        fase: Number(p.volteo.fase) || 0,
        estadoVolteo: 'firme',
        anguloVolteo: 0
      } : null;
      const colgante = (p.colgante || p.estilo === 'puente_colgante') ? {
        eje: (p.colgante && p.colgante.eje) || 'x',
        maxAng: (p.colgante && Number(p.colgante.maxAng)) || 0.14,
        angActual: 0
      } : null;
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho,
        semifondo,
        grosor,
        yTop,
        yBot,
        baseYTop: yTop,
        baseYBot: yBot,
        prevYTop: yTop,
        estilo: p.estilo || 'color',
        esTurboSuelo: p.estilo === 'turbo_suelo',
        rebote,
        movil,
        balancin,
        volteo,
        colgante,
        fragil,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'casita') {
      const alto = p.alto || 4.8;
      const semiancho = (p.ancho || 7.6) * 0.44;
      const semifondo = (p.fondo || 6.6) * 0.44;
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho,
        semifondo,
        grosor: alto,
        yTop: yBase + alto,
        yBot: yBase,
        baseYTop: yBase + alto,
        baseYBot: yBase,
        prevYTop: yBase + alto,
        estilo: 'piedra',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'torre_campanario') {
      const alto = p.alto || 6.4;
      const semilado = (p.ancho || 3.8) * 0.5;
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho: semilado,
        semifondo: semilado,
        grosor: alto,
        yTop: yBase + alto,
        yBot: yBase,
        baseYTop: yBase + alto,
        baseYBot: yBase,
        prevYTop: yBase + alto,
        estilo: 'piedra',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'puerta_ciudad') {
      const vano = p.vano || 13.6;
      const altoArco = p.alto || 5.6;
      // Adarve superior caminable sin bloquear el paso bajo el arco (0 .. altoArco - 0.95 m libres)
      plataformas.push({
        id: el.id + '_adarve',
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho: (vano + 3.6) * 0.5,
        semifondo: 1.2,
        grosor: 0.9,
        yTop: yBase + altoArco,
        yBot: yBase + altoArco - 0.9,
        baseYTop: yBase + altoArco,
        baseYBot: yBase + altoArco - 0.9,
        prevYTop: yBase + altoArco,
        estilo: 'piedra',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
      for (const sx of [-1, 1]) {
        const tx = el.x + (sx * (vano * 0.5 + 1.85)) * cos;
        const tz = el.z - (sx * (vano * 0.5 + 1.85)) * sin;
        plataformas.push({
          id: el.id + (sx > 0 ? '_tDer' : '_tIzq'),
          x: tx,
          z: tz,
          baseX: tx,
          baseZ: tz,
          prevX: tx,
          prevZ: tz,
          rotY: el.rotY || 0,
          cos,
          sin,
          semiancho: 1.9,
          semifondo: 1.9,
          grosor: 7.5,
          yTop: yBase + 7.5,
          yBot: yBase,
          baseYTop: yBase + 7.5,
          baseYBot: yBase,
          prevYTop: yBase + 7.5,
          estilo: 'piedra',
          esTurboSuelo: false,
          rebote: 0,
          movil: null,
          fragil: false,
          estadoFragil: 'firme',
          tFragil: 0,
          duracionTemblor: 0.85,
          duracionRespawn: 2.8
        });
      }
    } else if (el.tipo === 'pieza_pueblo' && p.pieza === 'fuente') {
      const alto = 1.05 * (p.escala || 1);
      const radioF = 1.65 * (p.escala || 1);
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho: radioF,
        semifondo: radioF,
        grosor: alto,
        yTop: yBase + alto,
        yBot: yBase,
        baseYTop: yBase + alto,
        baseYBot: yBase,
        prevYTop: yBase + alto,
        estilo: 'piedra',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'puesto_mercado') {
      const escP = p.escala || 1;
      const alto = 1.25 * escP;
      plataformas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        baseX: el.x,
        baseZ: el.z,
        prevX: el.x,
        prevZ: el.z,
        rotY: el.rotY || 0,
        cos,
        sin,
        semiancho: 2.0 * escP,
        semifondo: 1.35 * escP,
        grosor: alto,
        yTop: yBase + alto,
        yBot: yBase,
        baseYTop: yBase + alto,
        baseYBot: yBase,
        prevYTop: yBase + alto,
        estilo: 'madera',
        esTurboSuelo: false,
        rebote: 0,
        movil: null,
        fragil: false,
        estadoFragil: 'firme',
        tFragil: 0,
        duracionTemblor: 0.85,
        duracionRespawn: 2.8
      });
    } else if (el.tipo === 'estrella_aldea') {
      estrellasAldea.push({
        id: el.id,
        aldeaId: p.aldeaId || 1,
        orden: p.orden || 1,
        x: el.x,
        y: yBase + 0.9,
        z: el.z,
        recogida: false
      });
    } else if (el.tipo === 'agua') {
      aguas.push({
        id: el.id,
        x: el.x,
        z: el.z,
        cos,
        sin,
        semiancho: (p.ancho || 10) * 0.5,
        semifondo: (p.largo || 10) * 0.5,
        yNivel: yBase
      });
    } else if (el.tipo === 'lago') {
      lagos.push({
        id: el.id,
        x: el.x,
        z: el.z,
        radio: p.radio || 20,
        yNivel: sueloEl + (p.nivel || 0)
      });
    } else if (el.tipo === 'moneda') {
      monedas.push({
        id: el.id,
        x: el.x,
        y: yBase + 1.0,
        z: el.z,
        radio: 1.05 * (p.tam || 1),
        recogida: false
      });
    } else if (el.tipo === 'potenciador') {
      potenciadores.push({
        id: el.id,
        x: el.x,
        y: yBase + 1.1,
        z: el.z,
        poder: p.poder || 'turbo',
        duracion: p.duracion || 9,
        recogida: false
      });
    } else if (el.tipo === 'obstaculo') {
      obstaculos.push({
        id: el.id,
        subtipo: p.subtipo || 'barra',
        x: el.x,
        y: yBase,
        z: el.z,
        rotYRad: rad,
        radio: p.radio || 4.1,
        vel: p.vel || 1.65,
        fase: p.fase || 0,
        alto: p.alto || 0.72
      });
    } else if (el.tipo === 'criatura_patrulla') {
      criaturas.push({
        id: el.id,
        especie: p.especie || 'setita',
        habilidad: p.habilidad || 'embestidor',
        baseX: el.x,
        baseY: yBase,
        baseZ: el.z,
        x: el.x,
        y: yBase,
        z: el.z,
        saltoY: 0,
        cos,
        sin,
        rotY: el.rotY || 0,
        yawVista: rad,
        radio: p.radio || 0.62,
        alto: p.alto || 1.05,
        amp: p.amp || 2.2,
        vel: p.vel || 1.5,
        fase: p.fase || 0,
        ejeLocal: p.ejeLocal || 'x',
        estado: 'activa',
        tEstado: 0,
        estadoHabilidad: 'patrulla',
        tHabilidad: 0,
        tEnfriaHab: 0.9,
        dirHabX: 0,
        dirHabZ: 1,
        puasActivas: false,
        escalaPuas: 0.18
      });
    } else if (el.tipo === 'roca_rodante') {
      rocasRodantes.push({
        id: el.id,
        sIni: p.sIni != null ? p.sIni : 20,
        sFin: p.sFin != null ? p.sFin : 4,
        lat: p.lat || 0,
        radio: p.radio || 0.96,
        vel: p.vel || 6.8,
        fase: p.fase || 0,
        x: el.x,
        y: yBase,
        z: el.z,
        hundimiento: 0,
        progPrev: 0,
        yaw: rad,
        rotRodadura: 0,
        escala: 1,
        activa: true
      });
    } else if (el.tipo === 'trampa_pinchos') {
      trampasPinchos.push({
        id: el.id,
        x: el.x,
        yBase,
        z: el.z,
        cos,
        sin,
        semiancho: (p.ancho || 2.4) * 0.5,
        semifondo: (p.fondo || 2.4) * 0.5,
        periodo: p.periodo || 3.4,
        fase: p.fase || 0,
        estadoPinchos: 'reposo',
        extension: 0.04
      });
    } else if (el.tipo === 'pendulo') {
      pendulos.push({
        id: el.id,
        x: el.x,
        yBase,
        z: el.z,
        cos,
        sin,
        altoPivote: p.altoPivote || 6.0,
        largoBrazo: p.largoBrazo || 5.05,
        radioMaza: p.radioMaza || 0.82,
        angMax: p.angMax || 0.68,
        vel: p.vel || 1.75,
        fase: p.fase || 0,
        anguloActual: 0,
        mazaX: el.x,
        mazaY: yBase + 0.95,
        mazaZ: el.z
      });
    } else if (el.tipo === 'geiser') {
      geiseres.push({
        id: el.id,
        x: el.x,
        yBase,
        z: el.z,
        radio: p.radio || 0.92,
        altoChorro: p.altoChorro || 3.5,
        periodo: p.periodo || 4.2,
        fase: p.fase || 0,
        estadoGeiser: 'calma',
        intensidad: 0.08
      });
    } else if (el.tipo === 'rastrillo_castillo') {
      rastrillos.push({
        id: el.id,
        x: el.x,
        yBase,
        z: el.z,
        cos,
        sin,
        semiancho: (p.ancho || 6.2) * 0.5,
        alto: p.alto || 5.8,
        periodo: p.periodo || 4.0,
        fase: p.fase || 0,
        alturaLibre: 3.35,
        estadoRastrillo: 'abierto'
      });
    } else if (el.tipo === 'mecanismo') {
      mecanismos.push({
        id: el.id,
        variante: p.variante || 'placa',
        efecto: p.efecto || 'abrir_rastrillo',
        x: el.x,
        y: yBase,
        z: el.z,
        radio: p.radio || 1.45,
        duracion: p.duracion || 9.0,
        radioEfecto: p.radioEfecto || 28,
        tActivo: 0
      });
    } else if (el.tipo === 'jefe_bioma') {
      jefe = {
        id: el.id,
        especie: p.especie || 'golem',
        nombre: el.nombre || p.nombre || 'Guardián de Bioma',
        baseX: el.x,
        baseY: yBase,
        baseZ: el.z,
        x: el.x,
        y: yBase,
        z: el.z,
        saltoY: 0,
        radio: 1.45,
        alto: 2.75,
        radioArena: p.radioArena || 8.5,
        vidaMax: p.vidaMax || 3,
        vida: p.vidaMax || 3,
        estado: 'dormido',
        tEstado: 0,
        despierto: false,
        ataqueIdx: 0,
        yawVista: rad,
        dirX: sin,
        dirZ: cos,
        invuln: 0
      };
    } else if (el.tipo === 'aro_tiempo') {
      arosTiempo.push({
        id: el.id,
        x: el.x,
        y: yBase,
        z: el.z,
        radio: p.radio || 2.3,
        segundos: p.segundos || 5,
        usado: false
      });
    } else if (el.tipo === 'gema_secreta') {
      gemasSecretas.push({
        id: el.id,
        x: el.x,
        y: yBase + 1.15,
        z: el.z,
        radio: 1.45 * (p.tam || 1),
        recogida: false
      });
    } else if (el.tipo === 'medallon_estrella') {
      medallonesEstrella.push({
        id: el.id,
        indice: Number(p.indice) || (medallonesEstrella.length + 1),
        x: el.x,
        y: yBase + 1.15,
        z: el.z,
        radio: 1.55 * (p.tam || 1),
        recogida: false
      });
    } else if (el.tipo === 'corriente_termica') {
      corrientesTermicas.push({
        id: el.id,
        x: el.x,
        yBase,
        z: el.z,
        radio: p.radio || 2.3,
        alto: p.alto || 8.5,
        fuerza: p.fuerza || 26
      });
    } else if (el.tipo === 'tirolina') {
      const dxT = p.dx || 0;
      const dyT = p.dy || -2;
      const dzT = p.dz || 18;
      const largo = Math.max(2, Math.hypot(dxT, dyT, dzT));
      tirolinas.push({
        id: el.id,
        x0: el.x,
        y0: yBase,
        z0: el.z,
        dx: dxT,
        dy: dyT,
        dz: dzT,
        x1: el.x + dxT,
        y1: yBase + dyT,
        z1: el.z + dzT,
        largo,
        vel: p.vel || 13.5,
        progActual: 0
      });
    } else if (el.tipo === 'llave_cofre') {
      llavesCofre.push({
        id: el.id,
        grupoId: p.grupoId || '1',
        x: el.x,
        y: yBase + 1.0,
        z: el.z,
        recogida: false
      });
    } else if (el.tipo === 'cofre_tesoro') {
      cofresTesoro.push({
        id: el.id,
        grupoId: p.grupoId || '1',
        monedas: p.monedas || 8,
        x: el.x,
        yBase,
        z: el.z,
        abierto: false
      });
    } else if (el.tipo === 'zona_viento') {
      const magD = Math.hypot(p.dirX || 0, p.dirZ || 0) || 1;
      zonasViento.push({
        id: el.id,
        x: el.x,
        yBase,
        z: el.z,
        cos,
        sin,
        semiancho: (p.ancho || 11) * 0.5,
        semifondo: (p.largo || 12) * 0.5,
        alto: p.alto || 7.5,
        dirX: (p.dirX != null ? p.dirX : 1) / magD,
        dirZ: (p.dirZ != null ? p.dirZ : 0) / magD,
        fuerza: p.fuerza || 7.4
      });
    } else if (el.tipo === 'canon_lanzador') {
      const dxC = p.dx || 0;
      const dyC = p.dy != null ? p.dy : 2;
      const dzC = p.dz != null ? p.dz : 20;
      canones.push({
        id: el.id,
        x0: el.x,
        y0: yBase,
        z0: el.z,
        dx: dxC,
        dy: dyC,
        dz: dzC,
        x1: el.x + dxC,
        y1: yBase + dyC,
        z1: el.z + dzC,
        duracion: Math.max(0.55, p.duracion || 1.45),
        alturaArco: p.alturaArco != null ? p.alturaArco : 7.2,
        enRutaPrincipal: !!p.enRutaPrincipal,
        esIslaSecreta: !!p.esIslaSecreta,
        esRetornoIsla: !!p.esRetornoIsla
      });
    } else if (el.tipo === 'portal_atajo' || (el.tipo === 'portal_magico' && (p.destZ != null || p.dz))) {
      const destX = p.destX != null ? p.destX : (el.x + (p.dx || 0));
      const destZ = p.destZ != null ? p.destZ : (el.z + (p.dz || 14));
      const destY = p.destY != null ? p.destY : (yBase + (p.dy || 2));
      portalesAtajo.push({
        id: el.id,
        x: el.x,
        y: yBase + 1.0,
        z: el.z,
        destX,
        destY,
        destZ
      });
    } else if (el.tipo === 'cofre_real') {
      cofresTesoro.push({
        id: el.id,
        grupoId: p.grupoId || 'artesanal',
        monedas: p.monedas || 10,
        sinLlave: p.sinLlave !== false,
        x: el.x,
        yBase,
        z: el.z,
        abierto: false
      });
    } else if (el.tipo === 'puerta_monumental') {
      puertasMonumentales.push({
        id: el.id,
        x: el.x,
        yBase,
        z: el.z,
        abierta: !!p.abierta
      });
    } else if (el.tipo === 'puente_colgante_real') {
      const largoP = Math.max(6, Math.min(120, p.largo || 24));
      const anchoP = Math.max(1.8, Math.min(12, p.ancho || 4.4));
      const estiloP = p.estilo || 'cuerda';
      const flechaEff = estiloP === 'piedra_enana'
        ? -Math.max(0.1, Math.min(Math.min(3.2, largoP * 0.12), Math.abs(p.flecha == null ? 1.2 : p.flecha))) * 0.55
        : Math.max(0.15, Math.min(Math.min(6.5, largoP * 0.22), Math.abs(p.flecha == null ? 1.8 : p.flecha)));
      const nSeg = 18;
      const halfL = largoP * 0.5;
      const stepZ = largoP / nSeg;
      const obbBase = { x: el.x, z: el.z, cos, sin };
      for (let i = 0; i < nSeg; i++) {
        const lz = -halfL + (i + 0.5) * stepZ;
        const u = Math.max(0, Math.min(1, (lz + halfL) / largoP));
        const yCurva = -4 * flechaEff * u * (1 - u);
        const wPos = aMundoObb(0, lz, obbBase);
        const yTopSeg = yBase + yCurva + 0.08;
        plataformas.push({
          id: `${el.id}_seg_${i}`,
          x: wPos.x,
          z: wPos.z,
          baseX: wPos.x,
          baseZ: wPos.z,
          prevX: wPos.x,
          prevZ: wPos.z,
          rotY: el.rotY || 0,
          cos,
          sin,
          semiancho: anchoP * 0.52,
          semifondo: stepZ * 0.68,
          grosor: 0.45,
          yTop: yTopSeg,
          yBot: yTopSeg - 0.45,
          baseYTop: yTopSeg,
          baseYBot: yTopSeg - 0.45,
          prevYTop: yTopSeg,
          estilo: 'madera',
          esTurboSuelo: false,
          rebote: 0,
          movil: null,
          fragil: false,
          estadoFragil: 'firme',
          tFragil: 0,
          duracionTemblor: 0.85,
          duracionRespawn: 2.8
        });
      }
    } else if (el.tipo === 'arco_roca' && p.transitableEncima) {
      const vanoA = Math.max(6, p.vano || 14);
      const altoA = Math.max(3, p.alto || 4.2);
      const grosorA = Math.max(1.8, p.grosor || 5.4);
      const espesorA = Math.max(1.0, p.espesor || 1.4);
      const halfSpan = Math.max(2.5, vanoA * 0.48);
      const halfOuter = Math.max(halfSpan + 1.8, vanoA * 0.68);
      const maxX = halfOuter * 0.90;
      const nSegA = 72;
      const stepX = (maxX * 2) / nSegA;
      const obbBase = { x: el.x, z: el.z, cos, sin };
      for (let i = 0; i < nSegA; i++) {
        const lx = -maxX + (i + 0.5) * stepX;
        const s = Math.min(1, Math.max(0, Math.abs(lx) / halfOuter));
        const yTopSeg = yBase + (altoA + espesorA) * Math.pow(Math.max(0, 1 - s * s), 0.72) + 0.04;
        const wPos = aMundoObb(lx, 0, obbBase);
        plataformas.push({
          id: `${el.id}_arco_${i}`,
          x: wPos.x,
          z: wPos.z,
          baseX: wPos.x,
          baseZ: wPos.z,
          prevX: wPos.x,
          prevZ: wPos.z,
          rotY: el.rotY || 0,
          cos,
          sin,
          semiancho: stepX * 0.72,
          semifondo: grosorA * 0.48,
          grosor: 0.85,
          yTop: yTopSeg,
          yBot: yTopSeg - 0.85,
          baseYTop: yTopSeg,
          baseYBot: yTopSeg - 0.85,
          prevYTop: yTopSeg,
          estilo: 'piedra',
          esTurboSuelo: false,
          rebote: 0,
          movil: null,
          fragil: false,
          estadoFragil: 'firme',
          tFragil: 0,
          duracionTemblor: 0.85,
          duracionRespawn: 2.8
        });
      }
    } else if (el.tipo === 'torre_castillo') {
      solidosCamara.push({
        tipo: 'cilindro',
        x: el.x,
        z: el.z,
        yBot: yBase - 0.5,
        yTop: yBase + (p.alto || 8.5) + (p.conTejado !== false ? 3.4 : 0.6),
        radio: (p.radio || 2.3) + 0.55
      });
    } else if (el.tipo === 'roca' || el.tipo === 'piedra') {
      const radR = p.radio || p.tam || (p.escala ? p.escala * 1.2 : 0);
      if (radR >= 1.0) {
        solidosCamara.push({
          tipo: 'cilindro',
          x: el.x,
          z: el.z,
          yBot: yBase - 0.4,
          yTop: yBase + (p.alto || radR * 1.5),
          radio: radR + 0.45
        });
      }
    } else if (el.tipo === 'checkpoint') {
      checkpoints.push({
        id: el.id,
        orden: p.orden || checkpoints.length + 1,
        x: el.x,
        y: yBase,
        z: el.z,
        cos,
        sin,
        semiancho: (p.ancho || 10) * 0.5,
        alto: p.alto || 5,
        rotY: el.rotY || 0,
        activado: false
      });
    } else if (el.tipo === 'inicio') {
      inicio = {
        x: el.x,
        y: yBase + 0.05,
        z: el.z,
        rotY: el.rotY || 0
      };
    } else if (el.tipo === 'meta') {
      meta = {
        id: el.id,
        x: el.x,
        y: yBase,
        z: el.z,
        cos,
        sin,
        semiancho: (p.ancho || 12) * 0.5,
        alto: p.alto || 6,
        rotY: el.rotY || 0
      };
    }
  }

  checkpoints.sort((a, b) => a.orden - b.orden);

  const eje = (esc.juego && esc.juego.eje) || null;
  const tramos = (esc.juego && esc.juego.tramos) || null;
  const toboganesPuntos = [];
  const cuevas = [];
  if (eje && tramos) {
    for (const tr of tramos) {
      if (tr.tipo === 'cueva') {
        cuevas.push({ s0: tr.s0, s1: tr.s1, h0: tr.h0, h1: tr.h1 });
      }
      if (tr.tipo === 'tobogan') {
        for (const q of eje) {
          if (q.s >= tr.s0 + 1 && q.s <= tr.s1 - 1) {
            toboganesPuntos.push({ x: q.x, z: q.z, tx: q.tx, tz: q.tz, esAgua: false });
          }
        }
      } else if (tr.tipo === 'tobogan_agua') {
        const sFinSlide = tr.s0 + Math.max(8, (tr.uRampa || 29) - 2.4);
        for (const q of eje) {
          if (q.s >= tr.s0 + 1 && q.s <= sFinSlide) {
            toboganesPuntos.push({ x: q.x, z: q.z, tx: q.tx, tz: q.tz, esAgua: true });
          }
        }
      }
    }
  }

  return {
    plataformas,
    aguas,
    lagos,
    monedas,
    potenciadores,
    obstaculos,
    criaturas,
    rocasRodantes,
    trampasPinchos,
    proyectilesEnemigos,
    ondasEnemigas,
    pendulos,
    geiseres,
    rastrillos,
    mecanismos,
    jefe,
    arosTiempo,
    estrellasAldea,
    gemasSecretas,
    medallonesEstrella,
    corrientesTermicas,
    tirolinas,
    llavesCofre,
    cofresTesoro,
    zonasViento,
    canones,
    portalesAtajo,
    puertasMonumentales,
    toboganesPuntos,
    cuevas,
    checkpoints,
    solidosCamara,
    inicio,
    meta,
    tiempoPlataformas: 0,
    eje,
    tramos
  };
}

/**
 * Crea el estado inicial del jugador sobre el punto de inicio.
 */
export function crearEstadoJugador(colisiones, opts = {}) {
  const ini = colisiones.inicio;
  const tiempoLimite = Number(opts.tiempoLimite) || 0;
  const modoAyuda = !!opts.modoAyuda;
  return {
    x: ini.x,
    y: ini.y,
    z: ini.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: (ini.rotY || 0) * DEG,
    enSuelo: true,
    enPlataforma: null,
    enImpulso: false,
    enPlaneo: false,
    enPared: false,
    tPared: 0,
    tCooldownPared: 0,
    paredNormalX: 0,
    paredNormalZ: 1,
    enAgarre: false,
    agarrePlat: null,
    agarrePlatPrevX: 0,
    agarrePlatPrevY: 0,
    agarrePlatPrevZ: 0,
    agarreX: 0,
    agarreTopY: 0,
    agarreZ: 0,
    agarreDentroX: 0,
    agarreDentroZ: 0,
    agarreNormalX: 0,
    agarreNormalZ: 1,
    tAgarre: 0,
    tCooldownAgarre: 0,
    enPicado: false,
    fasePicado: '',
    tPicado: 0,
    tPostPicado: 0,
    picadoPrevio: false,
    modoAyuda,
    dobleSaltoDisp: false,
    saltosAereosRestantes: 0,
    tGiroDobleSalto: 0,
    inerciaPlatX: 0,
    inerciaPlatZ: 0,
    enTobogan: false,
    enToboganAgua: false,
    enTirolina: null,
    progTirolina: 0,
    tCooldownTirolina: 0,
    enCanon: null,
    progCanon: 0,
    tCooldownCanon: 0,
    tCooldownPortal: 0,
    enViento: false,
    distanciaRecorrida: 0,
    llavesRecogidas: {},
    cofresAbiertos: 0,
    tAvisoCofre: 0,
    tSonidoTermica: 0,
    enCueva: false,
    tInvulnGolpe: 0,
    tTurboPad: 0,
    tImpulsoDash: 0,
    tRecargaImpulso: 0,
    impulsoPrevio: false,
    impulsoAereoUsado: false,
    dirImpulsoX: 0,
    dirImpulsoZ: 1,
    poderes: {
      turbo: 0,
      supersalto: 0,
      iman: 0,
      escudo: modoAyuda
    },
    superficie: 'tierra',
    tCoyote: modoAyuda ? 0.28 : PARAMETROS_FISICA.coyoteTime,
    tBufferSalto: 0,
    saltando: false,
    saltoPrevio: false,
    puntoControl: { x: ini.x, y: ini.y, z: ini.z, rotY: ini.rotY || 0, orden: 0 },
    ultimoSueloSeguro: { x: ini.x, y: ini.y, z: ini.z, yaw: (ini.rotY || 0) * DEG },
    ultimoSueloY: ini.y,
    ultimoImpactoVel: 0,
    maxAvanceS: 0,
    tSinAvanceRuta: 0,
    tiempoNivel: 0,
    modoContrarreloj: !!opts.contrarreloj,
    tiempoLimite,
    tiempoRestante: tiempoLimite,
    tiempoAgotado: false,
    comboMonedas: 0,
    tCombo: 0,
    monedasRecogidas: 0,
    gemasSecretas: 0,
    medallonesRecogidos: 0,
    criaturasAplastadas: 0,
    estrellasAldeaPorId: {},
    aldeasCompletadas: 0,
    caidasEnTramo: 0,
    sUltimaCaida: -999,
    derrota: null,
    metaAlcanzada: false,
    reapariciones: 0
  };
}

function soporteTerreno(esc, Escenario, x, z, yActual, R) {
  const hc = Escenario.alturaEn(esc, x, z);
  const d = R * 0.65;
  const muestras = [
    hc,
    Escenario.alturaEn(esc, x + d, z),
    Escenario.alturaEn(esc, x - d, z),
    Escenario.alturaEn(esc, x, z + d),
    Escenario.alturaEn(esc, x, z - d)
  ];
  let maxCaminable = hc;
  for (const h of muestras) {
    if (h <= yActual + PARAMETROS_FISICA.subidaPaso && h > maxCaminable) {
      maxCaminable = h;
    }
  }
  return maxCaminable;
}

function pendienteEn(esc, Escenario, x, z) {
  const eps = 0.6;
  const hx = (Escenario.alturaEn(esc, x + eps, z) - Escenario.alturaEn(esc, x - eps, z)) / (2 * eps);
  const hz = (Escenario.alturaEn(esc, x, z + eps) - Escenario.alturaEn(esc, x, z - eps)) / (2 * eps);
  return { gx: hx, gz: hz, mag: Math.hypot(hx, hz) };
}

function detectarSuperficie(esc, Escenario, estado) {
  if (estado.enPlataforma) {
    const est = estado.enPlataforma.estilo;
    if (est === 'hielo') return 'hielo';
    if (est === 'trampolin_agua') return 'agua';
    if (est === 'madera' || est === 'trampolin' || est === 'cornisa' || est === 'puente_levadizo') return 'madera';
    if (est === 'piedra' || est === 'turbo_suelo' || est === 'muralla_adarve') return 'piedra';
    if (est === 'balsa') {
      const b = esc.terreno.bioma;
      if (b === 'nevado') return 'nieve';
      if (b === 'volcanico') return 'roca';
      return 'madera';
    }
    if (est === 'fragil') {
      const b = esc.terreno.bioma;
      if (b === 'nevado') return 'nieve';
      if (b === 'desierto') return 'arena';
      if (b === 'volcanico') return 'roca';
      return 'madera';
    }
    if (est === 'islote') {
      const b = esc.terreno.bioma;
      if (b === 'desierto') return 'arena';
      if (b === 'nevado') return 'nieve';
      if (b === 'volcanico') return 'roca';
      return 'hierba';
    }
  }
  const g = Escenario.aRejilla(esc, estado.x, estado.z);
  const i = Math.max(0, Math.min(esc.terreno.res - 1, Math.round(g.gi)));
  const j = Math.max(0, Math.min(esc.terreno.res - 1, Math.round(g.gj)));
  const mat = Escenario.materialEn(esc, i, j);
  if (mat === 1 || mat === 2 || mat === 10) return 'hierba';
  if (mat === 5) return 'arena';
  if (mat === 6 || mat === 12) return 'nieve';
  if (mat === 4 || mat >= 14) return 'roca';
  return 'tierra';
}

function puntoEnAgua(esc, Escenario, colisiones, x, y, z) {
  for (const ag of colisiones.aguas) {
    if (y <= ag.yNivel + 0.15) {
      const { lx, lz } = aLocalObb(x, z, ag);
      if (Math.abs(lx) <= ag.semiancho && Math.abs(lz) <= ag.semifondo) {
        if (Escenario.alturaEn(esc, x, z) < ag.yNivel - 0.1) return ag.yNivel;
      }
    }
  }
  for (const lg of colisiones.lagos) {
    if (y <= lg.yNivel + 0.15 && Math.hypot(x - lg.x, z - lg.z) <= lg.radio * 1.05) {
      if (Escenario.alturaEn(esc, x, z) < lg.yNivel - 0.1) return lg.yNivel;
    }
  }
  if (esc.terreno.agua && esc.terreno.agua.activa && y <= esc.terreno.agua.nivel + 0.15) {
    return esc.terreno.agua.nivel;
  }
  return null;
}

function cotaMinimaSegura(estado, colisiones) {
  let ref = estado.ultimoSueloY;
  if (colisiones.eje && colisiones.tramos) {
    let mejorD2 = Infinity;
    let mejorS = 0;
    for (const q of colisiones.eje) {
      const d2 = (q.x - estado.x) ** 2 + (q.z - estado.z) ** 2;
      if (d2 < mejorD2) { mejorD2 = d2; mejorS = q.s; }
    }
    if (mejorD2 < 28 * 28) {
      for (const tr of colisiones.tramos) {
        if (mejorS >= tr.s0 - 2 && mejorS <= tr.s1 + 2) {
          ref = Math.min(ref, Math.min(tr.h0, tr.h1));
          break;
        }
      }
    }
  }
  return ref - 13.5;
}

function buscarToboganEn(colisiones, x, z) {
  const pts = colisiones.toboganesPuntos;
  if (!pts || !pts.length) return null;
  let mejor = null;
  let mejorD2 = 30.25; // radio 5.5 m
  for (const p of pts) {
    const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
    if (d2 < mejorD2) {
      mejorD2 = d2;
      mejor = p;
    }
  }
  return mejor;
}

function proyectarSEnEje(eje, x, z) {
  if (!eje || !eje.length) return 0;
  let mejorD2 = Infinity;
  let mejorS = 0;
  for (const q of eje) {
    const d2 = (q.x - x) ** 2 + (q.z - z) ** 2;
    if (d2 < mejorD2) {
      mejorD2 = d2;
      mejorS = q.s;
    }
  }
  return mejorS;
}

/**
 * Reaparece al jugador en su último punto de control (o inicio).
 */
export function reaparecerJugador(estado, colisiones = null) {
  const cp = estado.puntoControl;
  estado.x = cp.x;
  estado.y = cp.y + 0.05;
  estado.z = cp.z;
  estado.vx = 0;
  estado.vy = 0;
  estado.vz = 0;
  estado.yaw = (cp.rotY || 0) * DEG;
  estado.enSuelo = true;
  estado.enPlataforma = null;
  estado.enImpulso = false;
  estado.enPlaneo = false;
  estado.enPared = false;
  estado.tPared = 0;
  estado.tCooldownPared = 0;
  estado.enAgarre = false;
  estado.agarrePlat = null;
  estado.tAgarre = 0;
  estado.tCooldownAgarre = 0;
  estado.enPicado = false;
  estado.fasePicado = '';
  estado.tPicado = 0;
  estado.tPostPicado = 0;
  estado.dobleSaltoDisp = false;
  estado.saltosAereosRestantes = 0;
  estado.tGiroDobleSalto = 0;
  estado.inerciaPlatX = 0;
  estado.inerciaPlatZ = 0;
  estado.enTobogan = false;
  estado.enToboganAgua = false;
  estado.enTirolina = null;
  estado.progTirolina = 0;
  estado.tCooldownTirolina = 0;
  estado.enCanon = null;
  estado.progCanon = 0;
  estado.tCooldownCanon = 0;
  estado.tCooldownPortal = 0;
  estado.enViento = false;
  estado.tTurboPad = 0;
  estado.tImpulsoDash = 0;
  estado.impulsoAereoUsado = false;
  estado.tInvulnGolpe = 0.5;
  estado.tCoyote = estado.modoAyuda ? 0.28 : PARAMETROS_FISICA.coyoteTime;
  estado.tBufferSalto = 0;
  estado.saltando = false;
  estado.derrota = null;
  if (estado.modoAyuda && estado.poderes) {
    estado.poderes.escudo = true;
  }
  estado.ultimoSueloY = cp.y;
  estado.ultimoSueloSeguro = { x: cp.x, y: cp.y, z: cp.z, yaw: (cp.rotY || 0) * DEG };
  estado.reapariciones++;

  if (colisiones) {
    if (colisiones.plataformas) {
      for (const pl of colisiones.plataformas) {
        if (pl.fragil) {
          pl.estadoFragil = 'firme';
          pl.tFragil = 0;
        }
      }
    }
    if (colisiones.proyectilesEnemigos) colisiones.proyectilesEnemigos.length = 0;
    if (colisiones.ondasEnemigas) colisiones.ondasEnemigas.length = 0;
    for (const cr of colisiones.criaturas || []) {
      if (cr.estadoHabilidad === 'embistiendo' || cr.estadoHabilidad === 'aviso') {
        cr.estadoHabilidad = 'patrulla';
        cr.tEnfriaHab = 1.2;
      }
    }
    for (const m of colisiones.mecanismos || []) {
      m.tActivo = 0;
    }
    if (colisiones.jefe && colisiones.jefe.estado !== 'derrotado') {
      const jf = colisiones.jefe;
      jf.x = jf.baseX;
      jf.z = jf.baseZ;
      jf.y = jf.baseY;
      jf.saltoY = 0;
      jf.invuln = 0;
      jf.vida = jf.vidaMax;
      jf.estado = jf.despierto ? 'patrulla' : 'dormido';
      jf.tEstado = 0;
    }
  }
}

/**
 * Avanza la física del jugador un intervalo dt (segundos).
 * entrada = { moverX, moverZ, saltar } donde moverX/moverZ están en espacio mundo.
 */
function recogerMonedasEnRadio(estado, colisiones, eventos, radioExtra = 0, toleranciaY = 1.35) {
  for (const m of colisiones.monedas || []) {
    if (m.recogida) continue;
    const dx = estado.x - m.x;
    const dz = estado.z - m.z;
    const dy = (estado.y + PARAMETROS_FISICA.altura * 0.5) - m.y;
    const rad = m.radio + PARAMETROS_FISICA.radio + radioExtra;
    if (dx * dx + dz * dz <= rad * rad && Math.abs(dy) <= toleranciaY) {
      m.recogida = true;
      estado.monedasRecogidas++;
      estado.comboMonedas = (estado.comboMonedas || 0) + 1;
      estado.tCombo = 2.8;
      eventos.push({ tipo: 'moneda', id: m.id, combo: estado.comboMonedas });
    }
  }
}

export function actualizarJugador(estado, entradaRaw, dt, esc, colisiones, Escenario) {
  const eventos = [];
  if (dt <= 0) return eventos;
  const clampedDt = Math.min(dt, 0.05);
  const entrada = estado.derrota
    ? { moverX: 0, moverZ: 0, saltar: false, impulso: false }
    : (entradaRaw || {});

  if (estado.derrota) {
    const dtReal = Math.min(0.06, Number(entradaRaw && entradaRaw.dtReal) || clampedDt);
    estado.derrota.t += dtReal;
    if (estado.derrota.t >= estado.derrota.dur) {
      const sCaida = proyectarSEnEje(colisiones.eje, estado.x, estado.z);
      if (Math.abs(sCaida - (estado.sUltimaCaida ?? -999)) <= 36) {
        estado.caidasEnTramo = (estado.caidasEnTramo || 0) + 1;
      } else {
        estado.caidasEnTramo = 1;
      }
      estado.sUltimaCaida = sCaida;
      if (estado.caidasEnTramo >= 2) {
        eventos.push({ tipo: 'ofrecer_fantasma', caidas: estado.caidasEnTramo, sCaida });
      }
      estado.derrota = null;
      reaparecerJugador(estado, colisiones);
      eventos.push('reaparicion_derrota');
      return eventos;
    }
  }
  if (!estado.metaAlcanzada && !estado.tiempoAgotado) {
    estado.tiempoNivel += clampedDt;
    if (estado.modoContrarreloj) {
      estado.tiempoRestante = Math.max(0, estado.tiempoRestante - clampedDt);
      if (estado.tiempoRestante <= 0) {
        estado.tiempoAgotado = true;
        eventos.push('tiempo_agotado');
      }
    }
  }

  // Temporizadores de potenciadores, invulnerabilidad y combo
  if (estado.poderes) {
    estado.poderes.turbo = Math.max(0, estado.poderes.turbo - clampedDt);
    estado.poderes.supersalto = Math.max(0, estado.poderes.supersalto - clampedDt);
    estado.poderes.iman = Math.max(0, estado.poderes.iman - clampedDt);
  }
  estado.tInvulnGolpe = Math.max(0, (estado.tInvulnGolpe || 0) - clampedDt);
  estado.tTurboPad = Math.max(0, (estado.tTurboPad || 0) - clampedDt);
  estado.tImpulsoDash = Math.max(0, (estado.tImpulsoDash || 0) - clampedDt);
  estado.tRecargaImpulso = Math.max(0, (estado.tRecargaImpulso || 0) - clampedDt);
  estado.tGiroDobleSalto = Math.max(0, (estado.tGiroDobleSalto || 0) - clampedDt);
  estado.tPostPicado = Math.max(0, (estado.tPostPicado || 0) - clampedDt);
  estado.tCooldownPared = Math.max(0, (estado.tCooldownPared || 0) - clampedDt);
  estado.tCooldownAgarre = Math.max(0, (estado.tCooldownAgarre || 0) - clampedDt);
  estado.tCooldownTirolina = Math.max(0, (estado.tCooldownTirolina || 0) - clampedDt);
  estado.tCooldownCanon = Math.max(0, (estado.tCooldownCanon || 0) - clampedDt);
  estado.tCooldownPortal = Math.max(0, (estado.tCooldownPortal || 0) - clampedDt);
  estado.tAvisoCofre = Math.max(0, (estado.tAvisoCofre || 0) - clampedDt);
  estado.tSonidoTermica = Math.max(0, (estado.tSonidoTermica || 0) - clampedDt);
  estado.enViento = false;
  if (estado.tCombo > 0) {
    estado.tCombo = Math.max(0, estado.tCombo - clampedDt);
    if (estado.tCombo === 0) estado.comboMonedas = 0;
  }

  const pulsoSalto = !!entrada.saltar && !estado.saltoPrevio;
  estado.saltoPrevio = !!entrada.saltar;
  const pulsoPicado = !!entrada.picado && !estado.picadoPrevio;
  estado.picadoPrevio = !!entrada.picado;
  const bufferMax = estado.modoAyuda ? 0.24 : PARAMETROS_FISICA.jumpBuffer;
  if (pulsoSalto) estado.tBufferSalto = bufferMax;
  else estado.tBufferSalto = Math.max(0, estado.tBufferSalto - clampedDt);

  const magEntrada = Math.hypot(entrada.moverX || 0, entrada.moverZ || 0);
  const dirX = magEntrada > 0.01 ? (entrada.moverX || 0) / Math.max(1, magEntrada) : 0;
  const dirZ = magEntrada > 0.01 ? (entrada.moverZ || 0) / Math.max(1, magEntrada) : 0;
  const intensidad = Math.min(1, magEntrada);

  // Golpe en picado aéreo (C / botón PICADO)
  if (pulsoPicado && !estado.enSuelo && !estado.enAgarre && !estado.enPicado && !estado.derrota
    && !estado.metaAlcanzada && !estado.tiempoAgotado && !estado.esSimulacionBot) {
    estado.enPicado = true;
    estado.fasePicado = 'giro';
    estado.tPicado = 0;
    estado.enPared = false;
    estado.tPared = 0;
    estado.enPlaneo = false;
    estado.enImpulso = false;
    estado.tImpulsoDash = 0;
    estado.vx *= 0.28;
    estado.vz *= 0.28;
    estado.vy = Math.max(estado.vy, 2.8);
    eventos.push('inicio_picado');
  }

  // Impulso / Dash (1 aéreo máximo hasta volver a pisar suelo)
  const pulsoImpulso = !!entrada.impulso && !estado.impulsoPrevio;
  estado.impulsoPrevio = !!entrada.impulso;
  if (pulsoImpulso && estado.tRecargaImpulso <= 0 && !estado.metaAlcanzada && !estado.tiempoAgotado
    && !estado.enAgarre && !estado.enPicado && (estado.enSuelo || !estado.impulsoAereoUsado)) {
    const dxDash = magEntrada > 0.1 ? dirX : Math.sin(estado.yaw);
    const dzDash = magEntrada > 0.1 ? dirZ : Math.cos(estado.yaw);
    const nDash = Math.hypot(dxDash, dzDash) || 1;
    estado.dirImpulsoX = dxDash / nDash;
    estado.dirImpulsoZ = dzDash / nDash;
    estado.tImpulsoDash = 0.22;
    estado.tRecargaImpulso = 1.2;
    if (!estado.enSuelo) {
      estado.impulsoAereoUsado = true;
      estado.vy = Math.max(estado.vy, 2.5);
    }
    eventos.push('impulso_dash');
  }

  const P = PARAMETROS_FISICA;
  const pasos = Math.max(1, Math.ceil(clampedDt / (1 / 120)));
  const hDt = clampedDt / pasos;
  const halfMap = esc.terreno.tam * 0.5 - 2;

  for (let p = 0; p < pasos; p++) {
    const estabaEnSuelo = estado.enSuelo;

    // 0. Plataformas dinámicas (móviles y quebradizas)
    colisiones.tiempoPlataformas = (colisiones.tiempoPlataformas || 0) + hDt;
    const tPlat = colisiones.tiempoPlataformas;
    for (const pl of colisiones.plataformas) {
      if (pl.movil) {
        pl.prevX = pl.x;
        pl.prevZ = pl.z;
        pl.prevYTop = pl.yTop;
        const m = pl.movil;
        const sRaw = Math.sin(tPlat * m.vel + m.fase);
        // Parada suave en los extremos (±1) conservando la amplitud exacta
        const sSuave = Math.max(-1, Math.min(1, sRaw * (1.12 - 0.12 * sRaw * sRaw)));
        const off = sSuave * m.amp;
        if (m.ejeLocal === 'x') {
          pl.x = pl.baseX + off * pl.cos;
          pl.z = pl.baseZ - off * pl.sin;
        } else if (m.ejeLocal === 'z') {
          pl.x = pl.baseX + off * pl.sin;
          pl.z = pl.baseZ + off * pl.cos;
        } else if (m.ejeLocal === 'y') {
          pl.yTop = pl.baseYTop + off;
          pl.yBot = pl.baseYBot + off;
        } else if (m.ejeLocal === 'circular') {
          const off2 = Math.cos(tPlat * m.vel + m.fase) * (m.amp2 || m.amp * 0.65);
          pl.x = pl.baseX + off * pl.cos + off2 * pl.sin;
          pl.z = pl.baseZ - off * pl.sin + off2 * pl.cos;
        }
        pl.vx = (pl.x - pl.prevX) / hDt;
        pl.vy = (pl.yTop - pl.prevYTop) / hDt;
        pl.vz = (pl.z - pl.prevZ) / hDt;
      }
      if (pl.fragil) {
        if (pl.estadoFragil === 'temblando') {
          pl.tFragil += hDt;
          if (pl.tFragil >= pl.duracionTemblor) {
            pl.estadoFragil = 'caida';
            pl.tFragil = 0;
            eventos.push({ tipo: 'fragil_cae', id: pl.id });
            if (estado.enPlataforma === pl) {
              estado.enSuelo = false;
              estado.enPlataforma = null;
            }
          }
        } else if (pl.estadoFragil === 'caida') {
          pl.tFragil += hDt;
          if (pl.tFragil >= pl.duracionRespawn) {
            pl.estadoFragil = 'firme';
            pl.tFragil = 0;
          }
        }
      }
      if (pl.balancin) {
        const sobreEsta = !!(estado.enSuelo && estado.enPlataforma === pl);
        let angObj = 0;
        if (sobreEsta) {
          const { lx, lz } = aLocalObb(estado.x, estado.z, pl);
          const brazo = pl.balancin.eje === 'z'
            ? Math.max(-1, Math.min(1, lz / Math.max(0.45, pl.semifondo)))
            : Math.max(-1, Math.min(1, lx / Math.max(0.45, pl.semiancho)));
          angObj = brazo * pl.balancin.maxAng;
        }
        const tasaB = sobreEsta ? pl.balancin.vel : 3.2;
        pl.balancin.angActual += (angObj - pl.balancin.angActual) * Math.min(1, hDt * tasaB);
      }
      if (pl.volteo) {
        if (estado.modoAyuda) {
          pl.volteo.estadoVolteo = 'firme';
          pl.volteo.anguloVolteo += (0 - pl.volteo.anguloVolteo) * Math.min(1, hDt * 12);
        } else {
          const v = pl.volteo;
          const u = ((((tPlat + v.fase) % v.periodo) + v.periodo) % v.periodo) / v.periodo;
          if (u < 0.68) {
            v.estadoVolteo = 'firme';
            v.anguloVolteo += (0 - v.anguloVolteo) * Math.min(1, hDt * 14);
          } else if (u < 0.80) {
            v.estadoVolteo = 'aviso';
            v.anguloVolteo = Math.sin(tPlat * 36) * 0.09;
          } else {
            v.estadoVolteo = 'volteada';
            v.anguloVolteo += (Math.PI - v.anguloVolteo) * Math.min(1, hDt * 16);
            if (estado.enPlataforma === pl) {
              estado.enSuelo = false;
              estado.enPlataforma = null;
            }
          }
        }
      }
      if (pl.colgante) {
        const sobreEstaC = !!(estado.enSuelo && estado.enPlataforma === pl);
        let angObjC = Math.sin(tPlat * 2.2 + pl.x * 0.3) * 0.035;
        if (sobreEstaC) {
          const { lx } = aLocalObb(estado.x, estado.z, pl);
          const brazo = Math.max(-1, Math.min(1, lx / Math.max(0.45, pl.semiancho)));
          angObjC += brazo * pl.colgante.maxAng;
        }
        pl.colgante.angActual += (angObjC - pl.colgante.angActual) * Math.min(1, hDt * (sobreEstaC ? 5.5 : 3.0));
      }
    }

    // Arrastre sólido y exacto cuando el jugador está subido a una plataforma móvil
    if (estado.enSuelo && estado.enPlataforma && estado.enPlataforma.movil && estado.enPlataforma.estadoFragil !== 'caida') {
      const pm = estado.enPlataforma;
      estado.x += pm.x - pm.prevX;
      estado.y += pm.yTop - pm.prevYTop;
      estado.z += pm.z - pm.prevZ;
      estado.ultimoSueloY = estado.y;
    }

    // Deslizamiento leve cuando la plataforma balancín se inclina bajo el jugador
    if (!estado.esSimulacionBot && estado.enSuelo && estado.enPlataforma && estado.enPlataforma.balancin) {
      const pb = estado.enPlataforma;
      const angB = pb.balancin.angActual;
      if (Math.abs(angB) > 0.04) {
        const emp = 3.2 * Math.sin(angB) * hDt;
        if (pb.balancin.eje === 'z') {
          estado.vx += pb.sin * emp;
          estado.vz += pb.cos * emp;
        } else {
          estado.vx += pb.cos * emp;
          estado.vz -= pb.sin * emp;
        }
      }
    }

    if (!estado.enSuelo && (estado.inerciaPlatX || estado.inerciaPlatZ)) {
      const amort = Math.max(0, 1 - 1.7 * hDt);
      estado.inerciaPlatX *= amort;
      estado.inerciaPlatZ *= amort;
    }

    // 0b. Tirolinas aéreas: enganche al cable cerca del inicio y deslizamiento guiado
    if (!estado.enTirolina && !estado.derrota && !estado.esSimulacionBot && (estado.tCooldownTirolina || 0) <= 0) {
      for (const tir of colisiones.tirolinas || []) {
        const dTir = Math.hypot(estado.x - tir.x0, estado.y - (tir.y0 + 1.0), estado.z - tir.z0);
        if (dTir <= 1.45 && estado.y >= tir.y0 - 0.6 && estado.y <= tir.y0 + 3.2) {
          estado.enTirolina = tir;
          estado.progTirolina = 0;
          estado.enAgarre = false;
          estado.enPicado = false;
          estado.enSuelo = false;
          estado.enPlataforma = null;
          estado.yaw = Math.atan2(tir.dx, tir.dz);
          tir.progActual = 0;
          eventos.push({ tipo: 'tirolina_inicio', id: tir.id });
          break;
        }
      }
    }
    if (estado.enTirolina) {
      const tir = estado.enTirolina;
      estado.progTirolina = Math.min(1, estado.progTirolina + (tir.vel / tir.largo) * hDt);
      tir.progActual = estado.progTirolina;
      estado.x = tir.x0 + tir.dx * estado.progTirolina;
      estado.y = tir.y0 + 0.55 + tir.dy * estado.progTirolina;
      estado.z = tir.z0 + tir.dz * estado.progTirolina;
      estado.vx = (tir.dx / tir.largo) * tir.vel;
      estado.vy = (tir.dy / tir.largo) * tir.vel;
      estado.vz = (tir.dz / tir.largo) * tir.vel;
      estado.yaw = Math.atan2(tir.dx, tir.dz);
      if (pulsoSalto || estado.progTirolina >= 1) {
        estado.enTirolina = null;
        estado.tCooldownTirolina = 0.65;
        estado.vy = pulsoSalto ? 10.2 : 4.2;
        estado.dobleSaltoDisp = true;
        estado.saltosAereosRestantes = 1;
        eventos.push({ tipo: 'tirolina_fin', id: tir.id, salto: !!pulsoSalto });
      }
      continue;
    }

    // 0c. Cañones lanzadores parabólicos
    if (!estado.enCanon && !estado.derrota && (estado.tCooldownCanon || 0) <= 0) {
      for (const can of colisiones.canones || []) {
        if (estado.esSimulacionBot && !can.enRutaPrincipal) continue;
        const dCan = Math.hypot(estado.x - can.x0, estado.y - can.y0, estado.z - can.z0);
        if (dCan <= 1.65) {
          estado.enCanon = can;
          estado.progCanon = 0;
          estado.enAgarre = false;
          estado.enPicado = false;
          estado.enSuelo = false;
          estado.enPlataforma = null;
          estado.yaw = Math.atan2(can.dx, can.dz);
          eventos.push({
            tipo: 'canon_disparo',
            id: can.id,
            x: can.x0,
            y: can.y0 + 1.0,
            z: can.z0,
            enRutaPrincipal: !!can.enRutaPrincipal,
            esIslaSecreta: !!can.esIslaSecreta,
            esRetornoIsla: !!can.esRetornoIsla
          });
          break;
        }
      }
    }
    if (estado.enCanon) {
      const can = estado.enCanon;
      estado.progCanon = Math.min(1, estado.progCanon + hDt / can.duracion);
      const tC = estado.progCanon;
      const arcY = Math.sin(tC * Math.PI) * can.alturaArco;
      const prevCX = estado.x;
      const prevCZ = estado.z;
      const newX = can.x0 + can.dx * tC;
      const newY = can.y0 + 0.8 + can.dy * tC + arcY;
      const newZ = can.z0 + can.dz * tC;
      estado.distanciaRecorrida = (estado.distanciaRecorrida || 0) + Math.hypot(newX - prevCX, newZ - prevCZ);
      estado.vx = can.dx / can.duracion;
      estado.vy = (can.dy + Math.cos(tC * Math.PI) * Math.PI * can.alturaArco) / can.duracion;
      estado.vz = can.dz / can.duracion;
      estado.x = newX;
      estado.y = newY;
      estado.z = newZ;
      estado.yaw = Math.atan2(can.dx, can.dz);
      recogerMonedasEnRadio(estado, colisiones, eventos, 1.5, 2.5);
      for (const med of colisiones.medallonesEstrella || []) {
        if (med.recogida) continue;
        const dM = Math.hypot(estado.x - med.x, (estado.y + 0.9) - med.y, estado.z - med.z);
        if (dM <= med.radio + 0.75) {
          med.recogida = true;
          estado.medallonesRecogidos = (estado.medallonesRecogidos || 0) + 1;
          estado.monedasRecogidas += 5;
          if (estado.modoContrarreloj) estado.tiempoRestante += 4;
          eventos.push({
            tipo: 'medallon_estrella',
            id: med.id,
            indice: med.indice,
            totalRecogidos: estado.medallonesRecogidos,
            x: med.x,
            y: med.y,
            z: med.z
          });
        }
      }
      if (estado.modoContrarreloj) {
        for (const aro of colisiones.arosTiempo || []) {
          if (aro.usado) continue;
          const dA = Math.hypot(estado.x - aro.x, (estado.y + 0.85) - aro.y, estado.z - aro.z);
          if (dA <= aro.radio + 0.8) {
            aro.usado = true;
            estado.tiempoRestante += aro.segundos;
            eventos.push({ tipo: 'aro_tiempo', id: aro.id, segundos: aro.segundos });
          }
        }
      }
      if (estado.progCanon >= 1) {
        estado.enCanon = null;
        estado.tCooldownCanon = 1.1;
        estado.vx *= 0.22;
        estado.vz *= 0.22;
        estado.vy = 1.6;
        estado.dobleSaltoDisp = true;
        estado.saltosAereosRestantes = (estado.poderes?.supersalto || 0) > 0 ? 2 : 1;
        eventos.push({ tipo: 'canon_fin', id: can.id, x: can.x1, y: can.y1, z: can.z1 });
      }
      continue;
    }

    // Detección de tobogán (normal y de agua) y de túnel de cueva
    const tob = estado.enSuelo && !estado.enPlataforma ? buscarToboganEn(colisiones, estado.x, estado.z) : null;
    estado.enTobogan = !!tob;
    estado.enToboganAgua = !!(tob && tob.esAgua);
    if (colisiones.cuevas && colisiones.cuevas.length && colisiones.eje) {
      const sCuevaAct = proyectarSEnEje(colisiones.eje, estado.x, estado.z);
      estado.enCueva = colisiones.cuevas.some(c => sCuevaAct >= c.s0 - 1.2 && sCuevaAct <= c.s1 + 1.2);
    } else {
      estado.enCueva = false;
    }

    // 1. Aceleración horizontal (con turbo / pad / tobogán / hielo deslizante / inercia de plataforma móvil)
    const multTurbo = estado.poderes?.turbo > 0 ? 1.48 : 1;
    const multPad = estado.tTurboPad > 0 ? 1.65 : 1;
    const enHielo = estado.enSuelo && estado.superficie === 'hielo';
    const velMaxEf = P.velMax * Math.max(multTurbo, multPad) * (enHielo ? 1.14 : 1);
    let objetivoVx = dirX * velMaxEf * intensidad + (!estado.enSuelo ? (estado.inerciaPlatX || 0) : 0);
    let objetivoVz = dirZ * velMaxEf * intensidad + (!estado.enSuelo ? (estado.inerciaPlatZ || 0) : 0);

    if (tob) {
      const velTob = (tob.esAgua ? 15.2 : 14.2) * (estado.poderes?.turbo > 0 ? 1.15 : 1);
      objetivoVx = tob.tx * velTob + dirX * 4.5 * intensidad;
      objetivoVz = tob.tz * velTob + dirZ * 4.5 * intensidad;
    } else if (estado.tImpulsoDash > 0) {
      const velDash = 13.8;
      objetivoVx = estado.dirImpulsoX * velDash;
      objetivoVz = estado.dirImpulsoZ * velDash;
    }

    const acelAireEf = estado.modoAyuda ? P.acelAire * 1.24 : P.acelAire;
    const acelSueloEf = enHielo ? P.acelSuelo * 0.34 : P.acelSuelo * Math.max(1, multTurbo * 0.9);
    const frenoSueloEf = enHielo ? P.frenoSuelo * 0.16 : (estado.tTurboPad > 0 ? 14 : P.frenoSuelo);
    const acel = estado.tImpulsoDash > 0
      ? 85
      : tob
        ? (tob.esAgua ? 30 : 26)
        : (estado.enSuelo
          ? (intensidad > 0.05 ? acelSueloEf : frenoSueloEf)
          : (intensidad > 0.05 ? acelAireEf : P.frenoAire));

    const dvx = objetivoVx - estado.vx;
    const dvz = objetivoVz - estado.vz;
    const dv = Math.hypot(dvx, dvz);
    const maxDv = acel * hDt;
    if (dv <= maxDv) {
      estado.vx = objetivoVx;
      estado.vz = objetivoVz;
    } else if (dv > 0) {
      estado.vx += (dvx / dv) * maxDv;
      estado.vz += (dvz / dv) * maxDv;
    }

    // Orientación suave hacia la dirección de movimiento (o tobogán)
    if (tob && Math.hypot(estado.vx, estado.vz) > 1.2) {
      const yawObj = Math.atan2(estado.vx, estado.vz);
      let diff = yawObj - estado.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      estado.yaw += diff * Math.min(1, hDt * 12);
    } else if (intensidad > 0.12) {
      const yawObj = Math.atan2(dirX, dirZ);
      let diff = yawObj - estado.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      estado.yaw += diff * Math.min(1, hDt * 14);
    }

    // 2. Coyote time (ampliado en Modo ayuda), buffer de salto, salto en pared y doble salto nativo
    const maxSaltosAire = (estado.poderes?.supersalto || 0) > 0 ? 2 : 1;
    const coyoteMax = estado.modoAyuda ? 0.28 : P.coyoteTime;
    if (estado.enSuelo) {
      estado.tCoyote = coyoteMax;
      estado.enPlaneo = false;
      estado.enPared = false;
      estado.tPared = 0;
      estado.saltosAereosRestantes = maxSaltosAire;
      estado.dobleSaltoDisp = true;
      estado.impulsoAereoUsado = false;
      estado.inerciaPlatX = 0;
      estado.inerciaPlatZ = 0;
    } else {
      estado.tCoyote = Math.max(0, estado.tCoyote - hDt);
      estado.tPared = Math.max(0, (estado.tPared || 0) - hDt);
      estado.enPared = estado.tPared > 0.01 && estado.vy <= 1.2 && !estado.enAgarre && !estado.enPicado;
    }

    const vSaltoEf = (estado.poderes?.supersalto || 0) > 0 ? 14.2 : P.vSalto;
    if (estado.enAgarre) {
      estado.tAgarre += hDt;
      if (estado.agarrePlat) {
        if (estado.agarrePlat.estadoFragil === 'caida') {
          estado.enAgarre = false;
          estado.agarrePlat = null;
          estado.tCooldownAgarre = 0.35;
        } else {
          const dpx = estado.agarrePlat.x - estado.agarrePlatPrevX;
          const dpy = estado.agarrePlat.yTop - estado.agarrePlatPrevY;
          const dpz = estado.agarrePlat.z - estado.agarrePlatPrevZ;
          estado.x += dpx; estado.y += dpy; estado.z += dpz;
          estado.agarreX += dpx; estado.agarreTopY += dpy; estado.agarreZ += dpz;
          estado.agarreDentroX += dpx; estado.agarreDentroZ += dpz;
          estado.agarrePlatPrevX = estado.agarrePlat.x;
          estado.agarrePlatPrevY = estado.agarrePlat.yTop;
          estado.agarrePlatPrevZ = estado.agarrePlat.z;
        }
      }
      let saltoConsumidoAgarre = false;
      if (estado.enAgarre) {
        const dotIn = dirX * (-estado.agarreNormalX) + dirZ * (-estado.agarreNormalZ);
        if (estado.tBufferSalto > 0 || (dotIn > 0.35 && estado.tAgarre > 0.14)) {
          estado.x = estado.agarreDentroX;
          estado.z = estado.agarreDentroZ;
          estado.y = estado.agarreTopY + 0.04;
          estado.vx = (-estado.agarreNormalX) * 2.2;
          estado.vz = (-estado.agarreNormalZ) * 2.2;
          estado.vy = 0;
          estado.enAgarre = false;
          estado.enPlataforma = estado.agarrePlat || null;
          estado.agarrePlat = null;
          estado.enSuelo = true;
          estado.saltando = false;
          estado.tCoyote = coyoteMax;
          estado.tBufferSalto = 0;
          estado.tCooldownAgarre = 0.28;
          estado.saltosAereosRestantes = maxSaltosAire;
          estado.dobleSaltoDisp = true;
          saltoConsumidoAgarre = true;
          eventos.push('subir_cornisa');
        } else if (pulsoPicado || (dotIn < -0.45 && estado.tAgarre > 0.18) || estado.tAgarre > 2.4) {
          estado.enAgarre = false;
          estado.agarrePlat = null;
          estado.tCooldownAgarre = 0.42;
          estado.vy = -1.5;
        } else {
          estado.vx = 0;
          estado.vy = 0;
          estado.vz = 0;
          estado.yaw = Math.atan2(-estado.agarreNormalX, -estado.agarreNormalZ);
          continue;
        }
      }
      if (saltoConsumidoAgarre) continue;
    }

    if (estado.tBufferSalto > 0 && estado.tCoyote > 0) {
      const pm = estado.enPlataforma;
      let impAscensor = 0;
      if (pm && pm.movil) {
        estado.inerciaPlatX = (pm.vx || 0) * 0.6;
        estado.inerciaPlatZ = (pm.vz || 0) * 0.6;
        impAscensor = Math.max(0, Math.min(3.2, (pm.vy || 0) * 0.35));
        estado.vx += estado.inerciaPlatX * 0.5;
        estado.vz += estado.inerciaPlatZ * 0.5;
      }
      estado.vy = vSaltoEf + impAscensor;
      estado.enSuelo = false;
      estado.enPlataforma = null;
      estado.enImpulso = false;
      estado.enPlaneo = false;
      estado.enTobogan = false;
      estado.tCoyote = 0;
      estado.tBufferSalto = 0;
      estado.saltando = true;
      estado.saltosAereosRestantes = maxSaltosAire;
      estado.dobleSaltoDisp = true;
      eventos.push('salto');
    } else if (estado.tBufferSalto > 0 && !estado.enSuelo && estado.tPared > 0 && estado.tCooldownPared <= 0 && !estado.enPicado) {
      const nxp = estado.paredNormalX || 0;
      const nzp = estado.paredNormalZ || 1;
      estado.vx = nxp * 8.6;
      estado.vz = nzp * 8.6;
      estado.vy = Math.max(12.2, vSaltoEf * 0.98);
      estado.yaw = Math.atan2(nxp, nzp);
      estado.enSuelo = false;
      estado.enPlataforma = null;
      estado.enPared = false;
      estado.tPared = 0;
      estado.tCooldownPared = 0.18;
      estado.tBufferSalto = 0;
      estado.tGiroDobleSalto = 0.24;
      estado.saltando = true;
      estado.saltosAereosRestantes = maxSaltosAire;
      estado.dobleSaltoDisp = true;
      eventos.push('salto_pared');
    } else if (pulsoSalto && p === 0 && estado.tCoyote <= 0 && !estado.enPicado && (estado.saltosAereosRestantes || 0) > 0) {
      estado.vy = (estado.poderes?.supersalto || 0) > 0 ? 12.6 : 10.9;
      estado.saltosAereosRestantes--;
      estado.dobleSaltoDisp = estado.saltosAereosRestantes > 0;
      estado.enImpulso = false;
      estado.enPlaneo = false;
      estado.tBufferSalto = 0;
      estado.saltando = true;
      estado.tGiroDobleSalto = 0.38;
      if (intensidad > 0.1) {
        estado.vx = estado.vx * 0.45 + dirX * velMaxEf * 0.65;
        estado.vz = estado.vz * 0.45 + dirZ * velMaxEf * 0.65;
      }
      eventos.push('doble_salto');
    }

    // 3. Gravedad (picado rápido, planeo suave en Modo ayuda o salto variable)
    const planeando = !!(estado.modoAyuda && !estado.enSuelo && !estado.enPicado && estado.vy <= 0 && entrada.saltar && !estado.metaAlcanzada);
    estado.enPlaneo = planeando;
    if (estado.enPicado) {
      estado.tPicado += hDt;
      estado.vx *= Math.max(0, 1 - 10 * hDt);
      estado.vz *= Math.max(0, 1 - 10 * hDt);
      if (estado.tPicado < 0.16) {
        estado.fasePicado = 'giro';
        estado.vy = Math.max(-1.0, estado.vy - 18 * hDt);
      } else {
        estado.fasePicado = 'caida';
        estado.vy = -24.5;
      }
    } else if (planeando) {
      estado.enImpulso = false;
      const gPlan = P.gCaida * 0.38;
      estado.vy = Math.max(-4.5, estado.vy - gPlan * hDt);
    } else {
      let grav = P.gCaida;
      if (estado.vy > 0) {
        grav = (entrada.saltar || estado.enImpulso) ? P.gSubida : P.gCorteSalto;
      } else {
        estado.enImpulso = false;
      }
      estado.vy = Math.max(-P.velCaidaMax, estado.vy - grav * hDt);
      if (estado.enPared && estado.vy < -3.4) {
        estado.vy = -3.4;
      }
    }

    // 3b. Corrientes térmicas ascendentes y zonas de viento lateral
    if (!estado.derrota) {
      for (const term of colisiones.corrientesTermicas || []) {
        const dH = Math.hypot(estado.x - term.x, estado.z - term.z);
        if (dH <= term.radio && estado.y >= term.yBase - 0.5 && estado.y <= term.yBase + term.alto) {
          estado.vy = Math.min(10.5, Math.max(estado.vy + term.fuerza * hDt, 6.2));
          estado.enSuelo = false;
          estado.enPlataforma = null;
          estado.dobleSaltoDisp = true;
          estado.saltosAereosRestantes = Math.max(estado.saltosAereosRestantes || 0, 1);
          if ((estado.tSonidoTermica || 0) <= 0) {
            estado.tSonidoTermica = 0.9;
            eventos.push({ tipo: 'corriente_termica', id: term.id, x: term.x, y: estado.y, z: term.z });
          }
          break;
        }
      }
      if (!estado.esSimulacionBot) {
        for (const zv of colisiones.zonasViento || []) {
          const { lx, lz } = aLocalObb(estado.x, estado.z, zv);
          if (Math.abs(lx) <= zv.semiancho && Math.abs(lz) <= zv.semifondo
            && estado.y >= zv.yBase - 0.6 && estado.y <= zv.yBase + zv.alto) {
            const multV = estado.modoAyuda ? 0.45 : 1.0;
            const acelV = zv.fuerza * 1.65 * multV * hDt;
            estado.vx += zv.dirX * acelV;
            estado.vz += zv.dirZ * acelV;
            estado.enViento = true;
            break;
          }
        }
      }
    }

    // 4. Desplazamiento horizontal + bloqueo en paredes escarpadas del terreno
    const prevX = estado.x;
    const prevZ = estado.z;
    let nx = Math.max(-halfMap, Math.min(halfMap, estado.x + estado.vx * hDt));
    let nz = Math.max(-halfMap, Math.min(halfMap, estado.z + estado.vz * hDt));

    const distPaso = Math.hypot(nx - prevX, nz - prevZ);
    const hDestino = Escenario.alturaEn(esc, nx, nz);
    const pend = pendienteEn(esc, Escenario, nx, nz);
    const subidaPaso = hDestino - estado.y;
    const pendientePaso = distPaso > 0.005 ? subidaPaso / distPaso : 0;

    if (subidaPaso > 0.04 && (pendientePaso > P.pendienteMax || (subidaPaso > 0.25 && pend.mag > P.pendienteMax))) {
      // Contacto con pared escarpada del terreno: permitir wall-jump o agarre de cornisa
      const nLen = pend.mag || 1;
      const nrmX = pend.gx / nLen;
      const nrmZ = pend.gz / nLen;
      if (!estado.enSuelo && !estado.enAgarre && !estado.enPicado && !estado.esSimulacionBot && subidaPaso > 0.55) {
        const axDentro = Math.max(-halfMap, Math.min(halfMap, nx + nrmX * 0.65));
        const azDentro = Math.max(-halfMap, Math.min(halfMap, nz + nrmZ * 0.65));
        const hArriba = Escenario.alturaEn(esc, axDentro, azDentro);
        const pendArriba = pendienteEn(esc, Escenario, axDentro, azDentro);
        const diffCornisa = hArriba - estado.y;
        if (estado.tCooldownAgarre <= 0 && estado.vy <= 2.4 && diffCornisa >= 0.65 && diffCornisa <= 1.55 && pendArriba.mag <= P.pendienteMax) {
          estado.enAgarre = true;
          estado.agarrePlat = null;
          estado.agarreX = prevX;
          estado.agarreTopY = hArriba;
          estado.agarreZ = prevZ;
          estado.agarreDentroX = axDentro;
          estado.agarreDentroZ = azDentro;
          estado.agarreNormalX = -nrmX;
          estado.agarreNormalZ = -nrmZ;
          estado.tAgarre = 0;
          estado.vx = 0; estado.vy = 0; estado.vz = 0;
          estado.impulsoAereoUsado = false;
          eventos.push('agarre_cornisa');
        } else if (estado.tCooldownPared <= 0) {
          estado.tPared = 0.18;
          estado.paredNormalX = -nrmX;
          estado.paredNormalZ = -nrmZ;
        }
      }
      // Bloquear avance contra pared/cortado y permitir deslizar por la tangente
      const dot = estado.vx * nrmX + estado.vz * nrmZ;
      if (dot > 0) {
        estado.vx -= nrmX * dot;
        estado.vz -= nrmZ * dot;
      }
      nx = Math.max(-halfMap, Math.min(halfMap, prevX + estado.vx * hDt));
      nz = Math.max(-halfMap, Math.min(halfMap, prevZ + estado.vz * hDt));
      const h2 = Escenario.alturaEn(esc, nx, nz);
      const d2 = Math.hypot(nx - prevX, nz - prevZ);
      const s2 = h2 - estado.y;
      if (s2 > 0.04 && ((d2 > 0.005 && s2 / d2 > P.pendienteMax) || pendienteEn(esc, Escenario, nx, nz).mag > P.pendienteMax)) {
        nx = prevX;
        nz = prevZ;
      }
    }
    estado.x = nx;
    estado.z = nz;
    estado.distanciaRecorrida = (estado.distanciaRecorrida || 0) + Math.hypot(nx - prevX, nz - prevZ);

    // 5. Desplazamiento vertical y colisión con plataformas (OBB)
    const prevY = estado.y;
    let ny = estado.y + estado.vy * hDt;
    let platApoyo = null;
    let maxPlatY = -Infinity;

    for (const pl of colisiones.plataformas) {
      if (pl.estadoFragil === 'caida' || (pl.volteo && pl.volteo.estadoVolteo === 'volteada')) continue;
      const { lx, lz } = aLocalObb(estado.x, estado.z, pl);
      const ax = Math.abs(lx);
      const az = Math.abs(lz);
      const tolTope = pl.rebote > 0 ? P.subidaPaso + 0.02 : (pl.esTurboSuelo ? P.subidaPaso : 0.38);

      // ¿Colisión lateral contra el cuerpo de la plataforma?
      if (ny + 0.15 < pl.yTop && ny + P.altura - 0.1 > pl.yBot) {
        const limX = pl.semiancho + P.radio;
        const limZ = pl.semifondo + P.radio;
        if (ax < limX && az < limZ) {
          // Si estaba justo por encima y va bajando, apoyarse encima en lugar de empujar lateral
          if (prevY >= pl.yTop - tolTope && estado.vy <= 0) {
            if (pl.yTop > maxPlatY) {
              maxPlatY = pl.yTop;
              platApoyo = pl;
            }
          } else {
            const penX = limX - ax;
            const penZ = limZ - az;
            let normOutX = 0, normOutZ = 1, wDentro = null;
            if (penX < penZ) {
              const sgL = lx >= 0 ? 1 : -1;
              const nlx = sgL * limX;
              const w = aMundoObb(nlx, lz, pl);
              estado.x = w.x;
              estado.z = w.z;
              normOutX = sgL * pl.cos;
              normOutZ = -sgL * pl.sin;
              wDentro = aMundoObb(sgL * Math.max(0, pl.semiancho - 0.42), lz, pl);
            } else {
              const sgL = lz >= 0 ? 1 : -1;
              const nlz = sgL * limZ;
              const w = aMundoObb(lx, nlz, pl);
              estado.x = w.x;
              estado.z = w.z;
              normOutX = sgL * pl.sin;
              normOutZ = sgL * pl.cos;
              wDentro = aMundoObb(lx, sgL * Math.max(0, pl.semifondo - 0.42), pl);
            }
            const diffTope = pl.yTop - ny;
            if (!estado.enSuelo && !estado.enAgarre && !estado.enPicado && !estado.esSimulacionBot) {
              if (estado.tCooldownAgarre <= 0 && estado.vy <= 2.6 && pl.rebote <= 0
                && diffTope >= 0.55 && diffTope <= 1.48 && wDentro) {
                estado.enAgarre = true;
                estado.agarrePlat = pl;
                estado.agarrePlatPrevX = pl.x;
                estado.agarrePlatPrevY = pl.yTop;
                estado.agarrePlatPrevZ = pl.z;
                estado.agarreX = estado.x;
                estado.agarreTopY = pl.yTop;
                estado.agarreZ = estado.z;
                estado.agarreDentroX = wDentro.x;
                estado.agarreDentroZ = wDentro.z;
                estado.agarreNormalX = normOutX;
                estado.agarreNormalZ = normOutZ;
                estado.tAgarre = 0;
                estado.vx = 0; estado.vy = 0; estado.vz = 0;
                estado.impulsoAereoUsado = false;
                eventos.push('agarre_cornisa');
              } else if (diffTope > 0.65 && estado.tCooldownPared <= 0) {
                estado.tPared = 0.18;
                estado.paredNormalX = normOutX;
                estado.paredNormalZ = normOutZ;
              }
            }
          }
        }
      }

      // Apoyo en cara superior con barrido anti-túnel para ascensores rápidos
      const margenPie = 0.18;
      const minTopPrev = Math.min(pl.prevYTop ?? pl.yTop, pl.yTop);
      if (ax <= pl.semiancho + margenPie && az <= pl.semifondo + margenPie) {
        if (estado.vy <= (pl.vy || 0) + 0.5 && prevY >= minTopPrev - tolTope && ny <= pl.yTop + 0.06) {
          if (pl.yTop > maxPlatY) {
            maxPlatY = pl.yTop;
            platApoyo = pl;
          }
        } else if (estado.vy > 0 && prevY + P.altura <= pl.yBot + 0.2 && ny + P.altura > pl.yBot) {
          // Golpe con la cara inferior de una repisa/plataforma
          ny = pl.yBot - P.altura;
          estado.vy = 0;
        }
      }
    }

    // 6. Colisión vertical con el terreno
    const hcTerreno = Escenario.alturaEn(esc, estado.x, estado.z);
    const hTerreno = estado.vy > 0.5 ? hcTerreno : soporteTerreno(esc, Escenario, estado.x, estado.z, prevY, P.radio);
    const pendSuelo = pendienteEn(esc, Escenario, estado.x, estado.z);
    const terrenoEscalable = hTerreno <= prevY + 0.24 || pendSuelo.mag <= P.pendienteMax;
    let apoyaTerreno = false;
    let sueloY = -Infinity;

    if (maxPlatY > -Infinity && maxPlatY >= hTerreno - 0.05) {
      sueloY = maxPlatY;
    } else if (estado.vy <= 0 && ny <= hTerreno + 0.06 && prevY >= hTerreno - 0.65 && terrenoEscalable) {
      sueloY = hTerreno;
      apoyaTerreno = true;
      platApoyo = null;
    } else if (ny < hcTerreno && terrenoEscalable) {
      sueloY = hcTerreno;
      apoyaTerreno = true;
      platApoyo = null;
    }

    if (sueloY > -Infinity) {
      const impactoConPicado = !!estado.enPicado && !(apoyaTerreno && estado.vy > 1.5);
      if (impactoConPicado) {
        estado.enPicado = false;
        estado.fasePicado = '';
        estado.tPostPicado = 0.16;
        eventos.push({ tipo: 'impacto_picado', x: estado.x, y: sueloY, z: estado.z });
        for (const cr of colisiones.criaturas || []) {
          if (cr.estado !== 'activa') continue;
          if (Math.hypot(estado.x - cr.x, estado.z - cr.z) <= 3.4 && Math.abs(sueloY - cr.y) <= 1.8) {
            cr.estado = 'aplastada';
            cr.tEstado = 0;
            estado.criaturasAplastadas = (estado.criaturasAplastadas || 0) + 1;
            eventos.push({ tipo: 'pisoton_criatura', id: cr.id, especie: cr.especie, x: cr.x, y: cr.y + 0.5, z: cr.z, porPicado: true });
          }
        }
        for (const mec of colisiones.mecanismos || []) {
          if (Math.hypot(estado.x - mec.x, estado.z - mec.z) <= mec.radio + 2.2 && Math.abs(sueloY - mec.y) <= 2.0) {
            mec.tActivo = Math.max(mec.tActivo, mec.duracion + 3.0);
            eventos.push({ tipo: 'mecanismo_activado', id: mec.id, efecto: mec.efecto, duracion: mec.tActivo, x: mec.x, y: mec.y, z: mec.z });
          }
        }
        if (colisiones.jefe && colisiones.jefe.estado !== 'derrotado' && colisiones.jefe.invuln <= 0) {
          const jf = colisiones.jefe;
          if ((jf.estado === 'aturdido' || jf.estado === 'patrulla') && Math.hypot(estado.x - jf.x, estado.z - jf.z) <= 3.8 && Math.abs(sueloY - jf.y) <= 2.2) {
            jf.vida = Math.max(0, jf.vida - 1);
            jf.invuln = 1.1;
            jf.saltoY = 0;
            if (jf.vida <= 0) {
              jf.estado = 'derrotado';
              eventos.push({ tipo: 'jefe_derrotado', id: jf.id, nombre: jf.nombre, x: jf.x, y: jf.y + 1.4, z: jf.z });
            } else {
              jf.estado = 'patrulla';
              jf.tEstado = 0.8;
              eventos.push({ tipo: 'jefe_golpeado', id: jf.id, vida: jf.vida, vidaMax: jf.vidaMax, x: jf.x, y: jf.y + jf.alto, z: jf.z });
            }
          }
        }
      }

      if (platApoyo && platApoyo.rebote > 0) {
        ny = platApoyo.yTop + 0.05;
        estado.vy = platApoyo.rebote * (impactoConPicado ? 1.18 : 1.0);
        estado.enImpulso = true;
        estado.enSuelo = false;
        estado.enPlataforma = null;
        estado.saltando = true;
        estado.tCoyote = 0;
        estado.tBufferSalto = 0;
        estado.saltosAereosRestantes = maxSaltosAire;
        estado.dobleSaltoDisp = true;
        estado.ultimoSueloY = platApoyo.yTop;
        eventos.push({ tipo: 'trampolin', id: platApoyo.id });
      } else {
        const saltandoHaciaArriba = apoyaTerreno && estado.vy > 1.5;
        ny = sueloY;
        if (!saltandoHaciaArriba) {
          if (!estabaEnSuelo) estado.ultimoImpactoVel = Math.max(0, -estado.vy);
          estado.vy = 0;
          estado.enSuelo = true;
          estado.enPlataforma = platApoyo;
          estado.enImpulso = false;
          estado.saltando = false;
        }

        if (platApoyo && platApoyo.esTurboSuelo && estado.tTurboPad <= 0.1) {
          estado.tTurboPad = 1.4;
          estado.vx = platApoyo.sin * 14.5;
          estado.vz = platApoyo.cos * 14.5;
          eventos.push('turbo_suelo');
        }

        if (platApoyo && platApoyo.fragil && platApoyo.estadoFragil === 'firme') {
          platApoyo.estadoFragil = 'temblando';
          platApoyo.tFragil = impactoConPicado ? Math.max(0, platApoyo.duracionTemblor - 0.05) : 0;
          eventos.push({ tipo: 'fragil_cruje', id: platApoyo.id });
        }

        // Si el terreno bajo los pies es un cortado muy empinado, resbalar ligeramente hacia abajo
        if (apoyaTerreno) {
          const pend = pendienteEn(esc, Escenario, estado.x, estado.z);
          if (pend.mag <= P.pendienteMax) {
            estado.ultimoSueloY = ny;
            if (!saltandoHaciaArriba) {
              estado.ultimoSueloSeguro = { x: estado.x, y: ny, z: estado.z, yaw: estado.yaw };
            }
          } else {
            const nLen = pend.mag || 1;
            estado.vx -= (pend.gx / nLen) * 5.5 * hDt;
            estado.vz -= (pend.gz / nLen) * 5.5 * hDt;
          }
        } else {
          estado.ultimoSueloY = ny;
          if (platApoyo && !platApoyo.fragil && !platApoyo.movil) {
            estado.ultimoSueloSeguro = { x: estado.x, y: ny, z: estado.z, yaw: estado.yaw };
          }
        }

        if (!estabaEnSuelo && !saltandoHaciaArriba) eventos.push('aterrizaje');
      }
    } else {
      estado.enSuelo = false;
      estado.enPlataforma = null;
    }

    estado.y = ny;

    // 7. Monedas (con atracción de imán y racha de combo)
    const conIman = (estado.poderes?.iman || 0) > 0;
    for (const m of colisiones.monedas) {
      if (m.recogida) continue;
      if (conIman) {
        const dxI = estado.x - m.x;
        const dyI = (estado.y + 0.9) - m.y;
        const dzI = estado.z - m.z;
        const distI = Math.hypot(dxI, dyI, dzI);
        if (distI > 0.05 && distI <= 10.5) {
          const pasoI = Math.min(distI, 16 * hDt);
          m.x += (dxI / distI) * pasoI;
          m.y += (dyI / distI) * pasoI;
          m.z += (dzI / distI) * pasoI;
        }
      }
      const dx = estado.x - m.x;
      const dz = estado.z - m.z;
      const dy = (estado.y + P.altura * 0.5) - m.y;
      if (dx * dx + dz * dz <= (m.radio + P.radio) ** 2 && Math.abs(dy) <= 1.35) {
        m.recogida = true;
        estado.monedasRecogidas++;
        estado.comboMonedas = (estado.comboMonedas || 0) + 1;
        estado.tCombo = 2.8;
        eventos.push({ tipo: 'moneda', id: m.id, combo: estado.comboMonedas });
      }
    }

    // 7b. Potenciadores
    for (const pot of colisiones.potenciadores || []) {
      if (pot.recogida) continue;
      const d = Math.hypot(estado.x - pot.x, (estado.y + 0.85) - pot.y, estado.z - pot.z);
      if (d <= 1.5) {
        pot.recogida = true;
        if (pot.poder === 'turbo') estado.poderes.turbo = Math.max(estado.poderes.turbo, pot.duracion);
        else if (pot.poder === 'supersalto') {
          estado.poderes.supersalto = Math.max(estado.poderes.supersalto, pot.duracion);
          estado.saltosAereosRestantes = Math.max(estado.saltosAereosRestantes || 0, 2);
          estado.dobleSaltoDisp = true;
        } else if (pot.poder === 'iman') estado.poderes.iman = Math.max(estado.poderes.iman, pot.duracion);
        else if (pot.poder === 'escudo') estado.poderes.escudo = true;
        eventos.push({ tipo: 'potenciador', id: pot.id, poder: pot.poder, duracion: pot.duracion });
      }
    }

    // 7c. Estrellas de la Aldea (3 por plaza -> escudo + turbo + +6 s en Contrarreloj)
    for (const est of colisiones.estrellasAldea || []) {
      if (est.recogida) continue;
      const d = Math.hypot(estado.x - est.x, (estado.y + 0.85) - est.y, estado.z - est.z);
      if (d <= 1.55) {
        est.recogida = true;
        const idA = est.aldeaId || 1;
        const cuenta = (estado.estrellasAldeaPorId[idA] || 0) + 1;
        estado.estrellasAldeaPorId[idA] = cuenta;
        const completada = cuenta === 3;
        if (completada) {
          estado.aldeasCompletadas = (estado.aldeasCompletadas || 0) + 1;
          estado.poderes.escudo = true;
          estado.poderes.turbo = Math.max(estado.poderes.turbo, 8);
          if (estado.modoContrarreloj) estado.tiempoRestante += 6;
        }
        eventos.push({ tipo: 'estrella_aldea', id: est.id, aldeaId: idA, cuenta, total: 3, completada });
      }
    }

    // 7c-bis. Gemas secretas de ruta alta (+5 monedas, +4 s en Contrarreloj y Turbo 6 s)
    for (const gema of colisiones.gemasSecretas || []) {
      if (gema.recogida) continue;
      const d = Math.hypot(estado.x - gema.x, (estado.y + 0.9) - gema.y, estado.z - gema.z);
      if (d <= gema.radio) {
        gema.recogida = true;
        estado.gemasSecretas = (estado.gemasSecretas || 0) + 1;
        estado.monedasRecogidas += 5;
        estado.poderes.turbo = Math.max(estado.poderes.turbo || 0, 6.0);
        if (estado.modoContrarreloj) estado.tiempoRestante += 4;
        eventos.push({ tipo: 'gema_secreta', id: gema.id, x: gema.x, y: gema.y, z: gema.z });
      }
    }

    // 7c-quater. Medallones Estrella (3 por fase -> +5 monedas y +4 s en Contrarreloj)
    for (const med of colisiones.medallonesEstrella || []) {
      if (med.recogida) continue;
      const d = Math.hypot(estado.x - med.x, (estado.y + 0.9) - med.y, estado.z - med.z);
      if (d <= med.radio) {
        med.recogida = true;
        estado.medallonesRecogidos = (estado.medallonesRecogidos || 0) + 1;
        estado.monedasRecogidas += 5;
        if (estado.modoContrarreloj) estado.tiempoRestante += 4;
        eventos.push({
          tipo: 'medallon_estrella',
          id: med.id,
          indice: med.indice,
          totalRecogidos: estado.medallonesRecogidos,
          x: med.x,
          y: med.y,
          z: med.z
        });
      }
    }

    // 7c-ter. Llaves y cofres del tesoro
    for (const ll of colisiones.llavesCofre || []) {
      if (ll.recogida) continue;
      const d = Math.hypot(estado.x - ll.x, (estado.y + 0.9) - ll.y, estado.z - ll.z);
      if (d <= 1.55) {
        ll.recogida = true;
        if (!estado.llavesRecogidas) estado.llavesRecogidas = {};
        estado.llavesRecogidas[ll.grupoId] = true;
        eventos.push({ tipo: 'llave_cofre', id: ll.id, grupoId: ll.grupoId, x: ll.x, y: ll.y, z: ll.z });
      }
    }
    for (const cof of colisiones.cofresTesoro || []) {
      if (cof.abierto) continue;
      const d = Math.hypot(estado.x - cof.x, estado.y - cof.yBase, estado.z - cof.z);
      if (d <= 1.95) {
        if (cof.sinLlave || (estado.llavesRecogidas && estado.llavesRecogidas[cof.grupoId])) {
          cof.abierto = true;
          estado.cofresAbiertos = (estado.cofresAbiertos || 0) + 1;
          estado.monedasRecogidas += cof.monedas || 8;
          estado.poderes.escudo = true;
          if (estado.modoContrarreloj) estado.tiempoRestante += 5;
          eventos.push({ tipo: 'cofre_abierto', id: cof.id, monedas: cof.monedas || 8, x: cof.x, y: cof.yBase + 0.8, z: cof.z });
        } else if ((estado.tAvisoCofre || 0) <= 0) {
          estado.tAvisoCofre = 2.6;
          eventos.push({ tipo: 'cofre_cerrado', id: cof.id, grupoId: cof.grupoId });
        }
      }
    }

    // 7c-quater. Portales de atajo secreto
    if (!estado.esSimulacionBot && !estado.derrota && (estado.tCooldownPortal || 0) <= 0) {
      for (const pt of colisiones.portalesAtajo || []) {
        const dP = Math.hypot(estado.x - pt.x, (estado.y + 0.8) - pt.y, estado.z - pt.z);
        if (dP <= 1.55) {
          estado.tCooldownPortal = 1.8;
          estado.x = pt.destX;
          estado.y = pt.destY + 0.25;
          estado.z = pt.destZ;
          estado.vx = 0;
          estado.vz = 0;
          estado.vy = 4.2;
          estado.enSuelo = false;
          estado.enPlataforma = null;
          estado.dobleSaltoDisp = true;
          estado.saltosAereosRestantes = maxSaltosAire;
          estado.monedasRecogidas += 3;
          eventos.push({ tipo: 'portal_atajo', id: pt.id, x0: pt.x, y0: pt.y, z0: pt.z, x1: pt.destX, y1: pt.destY, z1: pt.destZ });
          break;
        }
      }
    }

    // 7d. Aros de tiempo extra (solo en Contrarreloj)
    if (estado.modoContrarreloj) {
      for (const aro of colisiones.arosTiempo || []) {
        if (aro.usado) continue;
        const d = Math.hypot(estado.x - aro.x, (estado.y + 0.85) - aro.y, estado.z - aro.z);
        if (d <= aro.radio + 0.65) {
          aro.usado = true;
          estado.tiempoRestante += aro.segundos;
          eventos.push({ tipo: 'aro_tiempo', id: aro.id, segundos: aro.segundos });
        }
      }
    }

    // 7d. Obstáculos giratorios, enemigos con skills (pisotón, embestida, púas, proyectil, onda) y trampas del camino
    const aplicarEmpujePeligro = (dxEmp, dzEmp, eventoNombre, vyEmp = 8.8, modoDerrota = 'lanzado', focoX = null, focoZ = null) => {
      if (estado.esSimulacionBot) return;
      if (estado.poderes.escudo) {
        estado.poderes.escudo = false;
        estado.tInvulnGolpe = 1.15;
        estado.vy = Math.max(estado.vy, 6.2);
        estado.enSuelo = false;
        estado.enPlataforma = null;
        eventos.push('escudo_salva');
        return;
      }
      const magE = Math.hypot(dxEmp, dzEmp);
      const nxE = magE > 0.01 ? dxEmp / magE : -Math.sin(estado.yaw);
      const nzE = magE > 0.01 ? dzEmp / magE : -Math.cos(estado.yaw);
      if (modoDerrota === 'pinchazo') {
        estado.vx = nxE * 2.6;
        estado.vz = nzE * 2.6;
        estado.vy = Math.max(vyEmp, 9.6);
      } else {
        estado.vx = nxE * 8.4;
        estado.vz = nzE * 8.4;
        estado.vy = Math.max(vyEmp, 8.8);
      }
      estado.enSuelo = false;
      estado.enPlataforma = null;
      estado.enPlaneo = false;
      estado.tInvulnGolpe = 1.15;
      estado.derrota = {
        tipo: modoDerrota,
        causa: eventoNombre,
        t: 0,
        dur: 0.68,
        focoX: focoX != null ? focoX : (estado.x - nxE * 1.5),
        focoZ: focoZ != null ? focoZ : (estado.z - nzE * 1.5)
      };
      eventos.push(eventoNombre);
      eventos.push({ tipo: 'derrota_dramatica', modo: modoDerrota, causa: eventoNombre });
    };

    // Actualizar posiciones y habilidades activas de criaturas, proyectiles, ondas, cuevas de roca, pinchos, péndulos y géiseres
    for (const cr of colisiones.criaturas || []) {
      if (cr.estado === 'aplastada') {
        cr.tEstado += hDt;
        cr.saltoY = 0;
        if (cr.tEstado >= 0.48) { cr.estado = 'oculta'; cr.tEstado = 0; }
        continue;
      }
      if (cr.estado === 'oculta') {
        cr.tEstado += hDt;
        if (cr.tEstado >= 4.5) {
          cr.estado = 'activa';
          cr.tEstado = 0;
          cr.estadoHabilidad = 'patrulla';
          cr.tEnfriaHab = 1.0;
          cr.x = cr.baseX;
          cr.z = cr.baseZ;
        }
        continue;
      }

      cr.tEnfriaHab = Math.max(0, (cr.tEnfriaHab || 0) - hDt);
      const hab = cr.habilidad || 'embestidor';
      const dxJug = estado.x - cr.x;
      const dzJug = estado.z - cr.z;
      const distJug = Math.hypot(dxJug, dzJug);
      const dyJug = Math.abs(estado.y - cr.y);
      const puedeActivarHab = !estado.esSimulacionBot && !estado.derrota && !estado.metaAlcanzada && cr.tEnfriaHab <= 0;

      // 1) Pinchudo cíclico: despliega y pliega púas dorsales con fase de aviso
      if (hab === 'pinchudo') {
        const perP = 3.8;
        const uP = ((((tPlat + cr.fase) % perP) + perP) % perP) / perP;
        if (uP < 0.54) {
          cr.estadoHabilidad = 'patrulla';
          cr.puasActivas = false;
          cr.escalaPuas = 0.18;
        } else if (uP < 0.70) {
          cr.estadoHabilidad = 'aviso';
          cr.puasActivas = false;
          cr.escalaPuas = 0.46 + Math.sin(tPlat * 34) * 0.08;
        } else {
          cr.estadoHabilidad = 'puas';
          cr.puasActivas = true;
          cr.escalaPuas = 1.15;
        }
      } else {
        cr.puasActivas = false;
        cr.escalaPuas = 0.18;
      }

      // 2) Embestidor: aviso rascando suelo -> carga rápida -> queda mareado con estrellas (fácil de aplastar)
      if (hab === 'embestidor' && cr.estadoHabilidad !== 'patrulla') {
        cr.tHabilidad -= hDt;
        if (cr.estadoHabilidad === 'aviso') {
          cr.saltoY = Math.abs(Math.sin(tPlat * 32)) * 0.12;
          if (cr.tHabilidad <= 0) {
            cr.estadoHabilidad = 'embistiendo';
            cr.tHabilidad = 0.52;
            cr.saltoY = 0;
            eventos.push({ tipo: 'enemigo_embiste', id: cr.id, x: cr.x, y: cr.y, z: cr.z });
          }
        } else if (cr.estadoHabilidad === 'embistiendo') {
          const nxC = cr.x + cr.dirHabX * 11.6 * hDt;
          const nzC = cr.z + cr.dirHabZ * 11.6 * hDt;
          if (Math.hypot(nxC - cr.baseX, nzC - cr.baseZ) <= Math.max(5.6, cr.amp + 3.2)) {
            cr.x = nxC;
            cr.z = nzC;
          } else {
            cr.tHabilidad = 0;
          }
          cr.y = Math.max(cr.baseY - 0.8, Escenario.alturaEn(esc, cr.x, cr.z));
          if (cr.tHabilidad <= 0) {
            cr.estadoHabilidad = 'aturdida';
            cr.tHabilidad = 1.25;
          }
        } else if (cr.estadoHabilidad === 'aturdida') {
          cr.saltoY = 0;
          if (cr.tHabilidad <= 0) {
            cr.estadoHabilidad = 'patrulla';
            cr.tEnfriaHab = 2.4;
          }
        }
        continue;
      }

      // 3) Saltador sísmico (Yeti): agacharse -> gran salto -> onda expansiva circular al aterrizar
      if (hab === 'saltador' && cr.estadoHabilidad !== 'patrulla') {
        cr.tHabilidad -= hDt;
        if (cr.estadoHabilidad === 'aviso') {
          cr.saltoY = -0.06;
          if (cr.tHabilidad <= 0) {
            cr.estadoHabilidad = 'saltando';
            cr.tHabilidad = 0.56;
          }
        } else if (cr.estadoHabilidad === 'saltando') {
          const progS = Math.max(0, Math.min(1, 1 - cr.tHabilidad / 0.56));
          cr.saltoY = Math.sin(progS * Math.PI) * 1.75;
          if (cr.tHabilidad <= 0) {
            cr.saltoY = 0;
            cr.estadoHabilidad = 'patrulla';
            cr.tEnfriaHab = 3.0;
            colisiones.ondasEnemigas.push({
              x: cr.x,
              y: cr.y + 0.12,
              z: cr.z,
              radio: 0.55,
              radioMax: 4.1,
              vel: 6.2
            });
            eventos.push({ tipo: 'enemigo_onda', id: cr.id, x: cr.x, y: cr.y, z: cr.z });
          }
        }
        continue;
      }

      // 4) Artillero (Magma / Setita morada): se hincha y escupe bola rebotadora hacia el jugador
      if (hab === 'artillero' && cr.estadoHabilidad === 'aviso') {
        cr.tHabilidad -= hDt;
        cr.saltoY = Math.sin(tPlat * 26) * 0.08;
        if (cr.tHabilidad <= 0) {
          cr.saltoY = 0;
          cr.estadoHabilidad = 'patrulla';
          cr.tEnfriaHab = 2.8;
          colisiones.proyectilesEnemigos.push({
            x: cr.x + cr.dirHabX * 0.65,
            y: cr.y + 0.68,
            z: cr.z + cr.dirHabZ * 0.65,
            vx: cr.dirHabX * 7.6,
            vy: 5.2,
            vz: cr.dirHabZ * 7.6,
            radio: 0.34,
            esFuego: cr.especie === 'magma',
            vida: 1.65
          });
          eventos.push({ tipo: 'enemigo_dispara', id: cr.id, x: cr.x, y: cr.y + 0.6, z: cr.z });
        }
        continue;
      }

      // Movimiento base de patrulla + disparo de habilidades cuando el jugador entra en alcance
      cr.saltoY = 0;
      const sR = Math.sin(tPlat * cr.vel + cr.fase);
      const cR = Math.cos(tPlat * cr.vel + cr.fase);
      const off = sR * cr.amp;
      let vxC = 0, vzC = 0;
      if (cr.ejeLocal === 'z') {
        cr.x = cr.baseX + off * cr.sin;
        cr.z = cr.baseZ + off * cr.cos;
        vxC = cR * cr.amp * cr.vel * cr.sin;
        vzC = cR * cr.amp * cr.vel * cr.cos;
      } else {
        cr.x = cr.baseX + off * cr.cos;
        cr.z = cr.baseZ - off * cr.sin;
        vxC = cR * cr.amp * cr.vel * cr.cos;
        vzC = -cR * cr.amp * cr.vel * cr.sin;
      }
      cr.y = Math.max(cr.baseY - 0.8, Escenario.alturaEn(esc, cr.x, cr.z));
      if (Math.hypot(vxC, vzC) > 0.06) cr.yawVista = Math.atan2(vxC, vzC);

      if (puedeActivarHab && distJug > 1.4) {
        const nxJ = dxJug / distJug;
        const nzJ = dzJug / distJug;
        if (hab === 'embestidor' && distJug <= 7.8 && dyJug < 1.6) {
          cr.estadoHabilidad = 'aviso';
          cr.tHabilidad = 0.40;
          cr.dirHabX = nxJ;
          cr.dirHabZ = nzJ;
          cr.yawVista = Math.atan2(nxJ, nzJ);
        } else if (hab === 'saltador' && distJug <= 8.8 && dyJug < 2.2) {
          cr.estadoHabilidad = 'aviso';
          cr.tHabilidad = 0.34;
          cr.yawVista = Math.atan2(nxJ, nzJ);
        } else if (hab === 'artillero' && distJug <= 12.0 && dyJug < 3.2) {
          cr.estadoHabilidad = 'aviso';
          cr.tHabilidad = 0.38;
          cr.dirHabX = nxJ;
          cr.dirHabZ = nzJ;
          cr.yawVista = Math.atan2(nxJ, nzJ);
        }
      }
    }

    // Proyectiles rebotadores y ondas sísmicas de enemigos
    for (let i = colisiones.proyectilesEnemigos.length - 1; i >= 0; i--) {
      const pr = colisiones.proyectilesEnemigos[i];
      pr.vida -= hDt;
      if (pr.vida <= 0) {
        colisiones.proyectilesEnemigos.splice(i, 1);
        continue;
      }
      pr.vy -= 18 * hDt;
      pr.x += pr.vx * hDt;
      pr.z += pr.vz * hDt;
      pr.y += pr.vy * hDt;
      const hS = Escenario.alturaEn(esc, pr.x, pr.z) + pr.radio;
      if (pr.y <= hS) {
        pr.y = hS;
        pr.vy = 5.4;
      }
    }

    for (let i = colisiones.ondasEnemigas.length - 1; i >= 0; i--) {
      const on = colisiones.ondasEnemigas[i];
      on.radio += on.vel * hDt;
      if (on.radio >= on.radioMax) {
        colisiones.ondasEnemigas.splice(i, 1);
      }
    }

    // Rocas rodantes: nacen a tamaño real dentro de la cueva superior y se hunden en el sumidero inferior
    for (const rr of colisiones.rocasRodantes || []) {
      const sgDir = rr.sFin < rr.sIni ? -1 : 1;
      const sOrigenCueva = rr.sIni - sgDir * 0.9;
      const distT = Math.max(4, Math.abs(sOrigenCueva - rr.sFin));
      const durRodar = distT / rr.vel;
      const durPausa = 0.95;
      const ciclo = durRodar + durPausa;
      const tCiclo = (((tPlat + rr.fase * ciclo) % ciclo) + ciclo) % ciclo;
      if (tCiclo > durRodar) {
        rr.activa = false;
        rr.escala = 0;
        rr.progPrev = 0;
      } else {
        const prog = tCiclo / durRodar;
        const sAct = sOrigenCueva + (rr.sFin - sOrigenCueva) * prog;
        const q = interpolarEjeRuta(colisiones.eje, sAct);
        rr.x = q.x - q.tz * rr.lat;
        rr.z = q.z + q.tx * rr.lat;
        const fHundir = prog > 0.91 ? (prog - 0.91) / 0.09 : 0;
        rr.hundimiento = fHundir * 1.45;
        rr.y = Escenario.alturaEn(esc, rr.x, rr.z) - rr.hundimiento;
        rr.yaw = Math.atan2(q.tx * sgDir, q.tz * sgDir);
        rr.rotRodadura = (prog * distT) / rr.radio;
        rr.escala = prog > 0.93 ? Math.max(0.25, 1 - ((prog - 0.93) / 0.07) * 0.75) : 1;
        rr.activa = prog >= 0.03 && prog <= 0.95;
        if (rr.progPrev < 0.05 && prog >= 0.05) {
          eventos.push({ tipo: 'roca_sale_cueva', x: rr.x, y: rr.y + 0.5, z: rr.z });
        }
        rr.progPrev = prog;
      }
    }

    // Mecanismos interactivos (placas de presión y palancas)
    for (const m of colisiones.mecanismos || []) {
      m.tActivo = Math.max(0, (m.tActivo || 0) - hDt);
      if (!estado.esSimulacionBot && !estado.derrota) {
        const distM = Math.hypot(estado.x - m.x, estado.z - m.z);
        if (distM <= m.radio + P.radio && Math.abs(estado.y - m.y) <= 1.65 && m.tActivo <= 0.35) {
          m.tActivo = m.duracion;
          eventos.push({ tipo: 'mecanismo_activado', id: m.id, efecto: m.efecto, duracion: m.duracion, x: m.x, y: m.y, z: m.z });
        }
      }
    }

    // Trampas de pinchos retráctiles (pueden desactivarse temporalmente con una placa cercana)
    for (const trp of colisiones.trampasPinchos || []) {
      const bloqueado = (colisiones.mecanismos || []).some(m =>
        m.tActivo > 0 && m.efecto === 'desactivar_pinchos'
        && Math.hypot(m.x - trp.x, m.z - trp.z) <= m.radioEfecto
      );
      if (bloqueado) {
        trp.estadoPinchos = 'reposo';
        trp.extension = 0.03;
        continue;
      }
      const u = ((((tPlat + trp.fase) % trp.periodo) + trp.periodo) % trp.periodo) / trp.periodo;
      if (u < 0.50) {
        trp.estadoPinchos = 'reposo';
        trp.extension = 0.04;
      } else if (u < 0.68) {
        trp.estadoPinchos = 'aviso';
        trp.extension = 0.24 + Math.sin(tPlat * 38) * 0.04;
      } else {
        trp.estadoPinchos = 'activo';
        trp.extension = 1.0;
      }
    }

    for (const pd of colisiones.pendulos || []) {
      const ang = Math.sin(tPlat * pd.vel + pd.fase) * pd.angMax;
      pd.anguloActual = ang;
      const lx = Math.sin(ang) * pd.largoBrazo;
      const ly = pd.altoPivote - Math.cos(ang) * pd.largoBrazo;
      pd.mazaX = pd.x + lx * pd.cos;
      pd.mazaZ = pd.z - lx * pd.sin;
      pd.mazaY = pd.yBase + ly;
    }

    for (const gs of colisiones.geiseres || []) {
      const u = ((((tPlat + gs.fase) % gs.periodo) + gs.periodo) % gs.periodo) / gs.periodo;
      if (u < 0.52) {
        gs.estadoGeiser = 'calma';
        gs.intensidad = 0.08 + Math.sin(tPlat * 4) * 0.02;
      } else if (u < 0.72) {
        gs.estadoGeiser = 'aviso';
        gs.intensidad = 0.22 + Math.sin(tPlat * 24) * 0.07;
      } else {
        gs.estadoGeiser = 'activo';
        const fE = (u - 0.72) / 0.28;
        gs.intensidad = Math.min(1, Math.sin(fE * Math.PI) * 1.35);
      }
    }

    for (const r of colisiones.rastrillos || []) {
      const mantenidoAbierto = (colisiones.mecanismos || []).some(m =>
        m.tActivo > 0 && m.efecto === 'abrir_rastrillo'
        && Math.hypot(m.x - r.x, m.z - r.z) <= m.radioEfecto
      );
      if (mantenidoAbierto) {
        r.estadoRastrillo = 'abierto';
        r.alturaLibre = 3.45;
        continue;
      }
      const c = ((((tPlat + r.fase) % r.periodo) + r.periodo) % r.periodo) / r.periodo;
      if (c < 0.48) {
        r.estadoRastrillo = 'abierto';
        r.alturaLibre = 3.35;
      } else if (c < 0.62) {
        r.estadoRastrillo = 'aviso';
        r.alturaLibre = 3.15;
      } else if (c < 0.72) {
        r.estadoRastrillo = 'cerrado';
        const f = (c - 0.62) / 0.10;
        r.alturaLibre = 3.15 + (0.08 - 3.15) * f;
      } else if (c < 0.88) {
        r.estadoRastrillo = 'cerrado';
        r.alturaLibre = 0.08;
      } else {
        r.estadoRastrillo = 'abierto';
        const f = (c - 0.88) / 0.12;
        r.alturaLibre = 0.08 + (3.35 - 0.08) * f;
      }
    }

    // Guardián final de bioma en desafíos (X-5): 3 fases con embestida, salto sísmico y disparos
    if (colisiones.jefe && colisiones.jefe.estado !== 'derrotado') {
      const jf = colisiones.jefe;
      jf.invuln = Math.max(0, (jf.invuln || 0) - hDt);
      const dxJ = estado.x - jf.x;
      const dzJ = estado.z - jf.z;
      const distJ = Math.hypot(dxJ, dzJ);
      const dyJ = Math.abs(estado.y - jf.baseY);

      if (jf.estado === 'dormido') {
        if (!estado.esSimulacionBot && distJ <= 22 && dyJ <= 5.5) {
          jf.despierto = true;
          jf.estado = 'patrulla';
          jf.tEstado = 1.6;
          eventos.push({ tipo: 'jefe_despierta', id: jf.id, nombre: jf.nombre });
        }
      } else if (!estado.esSimulacionBot && !estado.derrota) {
        jf.tEstado -= hDt;
        const nivelFuria = jf.vidaMax - jf.vida; // 0, 1 o 2 según fases
        if (jf.estado === 'patrulla') {
          if (distJ > 0.25) {
            jf.dirX = dxJ / distJ;
            jf.dirZ = dzJ / distJ;
            jf.yawVista = Math.atan2(jf.dirX, jf.dirZ);
            const vPat = 2.1 + nivelFuria * 0.55;
            const nxJ = jf.x + jf.dirX * vPat * hDt;
            const nzJ = jf.z + jf.dirZ * vPat * hDt;
            if (Math.hypot(nxJ - jf.baseX, nzJ - jf.baseZ) <= jf.radioArena) {
              jf.x = nxJ;
              jf.z = nzJ;
            }
          }
          jf.y = Math.max(jf.baseY - 0.6, Escenario.alturaEn(esc, jf.x, jf.z));
          jf.saltoY = 0;
          if (jf.tEstado <= 0) {
            jf.estado = 'aviso';
            jf.tEstado = Math.max(0.45, 0.72 - nivelFuria * 0.12);
            jf.ataqueIdx = (jf.ataqueIdx + 1) % 3;
          }
        } else if (jf.estado === 'aviso') {
          if (distJ > 0.2) {
            jf.dirX = dxJ / distJ;
            jf.dirZ = dzJ / distJ;
            jf.yawVista = Math.atan2(jf.dirX, jf.dirZ);
          }
          jf.saltoY = Math.abs(Math.sin(tPlat * 26)) * 0.14;
          if (jf.tEstado <= 0) {
            jf.saltoY = 0;
            if (jf.ataqueIdx === 0) {
              jf.estado = 'ataque_embestida';
              jf.tEstado = 0.72;
              eventos.push({ tipo: 'jefe_ataque', id: jf.id, modo: 'embestida' });
            } else if (jf.ataqueIdx === 1) {
              jf.estado = 'ataque_salto';
              jf.tEstado = 0.78;
              eventos.push({ tipo: 'jefe_ataque', id: jf.id, modo: 'salto' });
            } else {
              jf.estado = 'aturdido';
              jf.tEstado = 2.3;
              for (const offA of [-0.35, 0, 0.35]) {
                const angP = jf.yawVista + offA;
                colisiones.proyectilesEnemigos.push({
                  x: jf.x + Math.sin(angP) * 1.4,
                  y: jf.y + 1.45,
                  z: jf.z + Math.cos(angP) * 1.4,
                  vx: Math.sin(angP) * (7.2 + nivelFuria * 0.8),
                  vy: 4.8,
                  vz: Math.cos(angP) * (7.2 + nivelFuria * 0.8),
                  radio: 0.42,
                  esFuego: jf.especie === 'titan_magma',
                  vida: 2.1
                });
              }
              eventos.push({ tipo: 'jefe_ataque', id: jf.id, modo: 'disparo' });
            }
          }
        } else if (jf.estado === 'ataque_embestida') {
          const vEmb = 10.6 + nivelFuria * 1.4;
          const nxJ = jf.x + jf.dirX * vEmb * hDt;
          const nzJ = jf.z + jf.dirZ * vEmb * hDt;
          if (Math.hypot(nxJ - jf.baseX, nzJ - jf.baseZ) <= jf.radioArena + 1.2) {
            jf.x = nxJ;
            jf.z = nzJ;
            jf.y = Math.max(jf.baseY - 0.6, Escenario.alturaEn(esc, jf.x, jf.z));
          } else {
            jf.tEstado = 0;
          }
          if (jf.tEstado <= 0) {
            jf.estado = 'aturdido';
            jf.tEstado = 2.5;
          }
        } else if (jf.estado === 'ataque_salto') {
          const prog = Math.max(0, Math.min(1, 1 - jf.tEstado / 0.78));
          jf.saltoY = Math.sin(prog * Math.PI) * 3.1;
          if (jf.tEstado <= 0) {
            jf.saltoY = 0;
            jf.estado = 'aturdido';
            jf.tEstado = 2.5;
            colisiones.ondasEnemigas.push({
              x: jf.x,
              y: jf.y + 0.14,
              z: jf.z,
              radio: 0.9,
              radioMax: 6.4,
              vel: 7.4
            });
            eventos.push({ tipo: 'enemigo_onda', id: jf.id, x: jf.x, y: jf.y, z: jf.z });
          }
        } else if (jf.estado === 'aturdido') {
          jf.saltoY = 0;
          if (jf.tEstado <= 0) {
            jf.estado = 'patrulla';
            jf.tEstado = Math.max(1.2, 2.0 - nivelFuria * 0.25);
          }
        }

        // Colisión jugador <-> guardián de bioma
        const yRealJ = jf.y + (jf.saltoY || 0);
        const distRealJ = Math.hypot(estado.x - jf.x, estado.z - jf.z);
        if (distRealJ <= P.radio + jf.radio + 0.25) {
          const desdeArribaJ = estado.vy <= 1.5 && estado.y >= yRealJ + jf.alto * 0.54 && estado.y <= yRealJ + jf.alto + 0.85;
          if (desdeArribaJ && jf.invuln <= 0 && (jf.estado === 'aturdido' || jf.estado === 'patrulla')) {
            jf.vida = Math.max(0, jf.vida - 1);
            jf.invuln = 1.1;
            jf.saltoY = 0;
            estado.y = yRealJ + jf.alto + 0.15;
            estado.vy = 13.8;
            estado.enSuelo = false;
            estado.enPlataforma = null;
            estado.enImpulso = true;
            estado.tInvulnGolpe = 0.95;
            estado.saltosAereosRestantes = (estado.poderes?.supersalto || 0) > 0 ? 2 : 1;
            estado.dobleSaltoDisp = true;
            if (jf.vida <= 0) {
              jf.estado = 'derrotado';
              eventos.push({ tipo: 'jefe_derrotado', id: jf.id, nombre: jf.nombre, x: jf.x, y: yRealJ + 1.4, z: jf.z });
            } else {
              jf.estado = 'patrulla';
              jf.tEstado = 1.0;
              eventos.push({ tipo: 'jefe_golpeado', id: jf.id, vida: jf.vida, vidaMax: jf.vidaMax, x: jf.x, y: yRealJ + jf.alto, z: jf.z });
            }
          } else if (estado.tInvulnGolpe <= 0 && jf.estado !== 'aturdido'
            && estado.y < yRealJ + jf.alto * 0.62 && estado.y + P.altura > yRealJ + 0.1) {
            aplicarEmpujePeligro(estado.x - jf.x, estado.z - jf.z, 'golpe_jefe', 9.6, 'lanzado', jf.x, jf.z);
          }
        }
      }
    }

    // Interacción con criaturas: pisotón (salvo que tenga púas desplegadas), embestida con impulso o K.O. cómico
    if (!estado.esSimulacionBot && !estado.derrota) {
      for (const cr of colisiones.criaturas || []) {
        if (cr.estado !== 'activa') continue;
        const yRealCr = cr.y + (cr.saltoY || 0);
        const distH = Math.hypot(estado.x - cr.x, estado.z - cr.z);
        if (distH > P.radio + cr.radio + 0.18) continue;

        if (estado.tImpulsoDash > 0 && distH <= P.radio + cr.radio + 0.12 && Math.abs((estado.y + 0.6) - (yRealCr + 0.5)) < 0.95) {
          cr.estado = 'aplastada';
          cr.tEstado = 0;
          estado.criaturasAplastadas = (estado.criaturasAplastadas || 0) + 1;
          eventos.push({ tipo: 'pisoton_criatura', id: cr.id, especie: cr.especie, x: cr.x, y: yRealCr + 0.5, z: cr.z, porImpulso: true });
          continue;
        }

        const desdeArriba = estado.vy <= 1.2 && estado.y >= yRealCr + cr.alto * 0.45 && estado.y <= yRealCr + cr.alto + 0.55;
        if (desdeArriba) {
          if (cr.puasActivas) {
            if (estado.tInvulnGolpe <= 0) {
              aplicarEmpujePeligro(estado.x - cr.x, estado.z - cr.z, 'golpe_puas_criatura', 9.8, 'pinchazo', cr.x, cr.z);
              break;
            }
            continue;
          }
          cr.estado = 'aplastada';
          cr.tEstado = 0;
          estado.y = yRealCr + cr.alto + 0.05;
          const bonusMareo = cr.estadoHabilidad === 'aturdida' ? 1.4 : 0;
          estado.vy = (entrada.saltar ? 14.8 : 12.2) + bonusMareo;
          estado.enSuelo = false;
          estado.enPlataforma = null;
          estado.enImpulso = true;
          estado.saltosAereosRestantes = (estado.poderes?.supersalto || 0) > 0 ? 2 : 1;
          estado.dobleSaltoDisp = true;
          estado.criaturasAplastadas = (estado.criaturasAplastadas || 0) + 1;
          eventos.push({ tipo: 'pisoton_criatura', id: cr.id, especie: cr.especie, x: cr.x, y: yRealCr + 0.5, z: cr.z });
          continue;
        }

        if (estado.tInvulnGolpe <= 0 && distH <= P.radio + cr.radio - 0.04
          && estado.y < yRealCr + cr.alto * 0.52 && estado.y + P.altura > yRealCr + 0.1) {
          const modoCr = cr.puasActivas ? 'pinchazo' : 'lanzado';
          aplicarEmpujePeligro(estado.x - cr.x, estado.z - cr.z, 'golpe_criatura', 8.8, modoCr, cr.x, cr.z);
          break;
        }
      }
    }

    if (!estado.esSimulacionBot && !estado.derrota && estado.tInvulnGolpe <= 0) {
      for (const pr of colisiones.proyectilesEnemigos || []) {
        const dP = Math.hypot(estado.x - pr.x, (estado.y + 0.75) - pr.y, estado.z - pr.z);
        if (dP <= P.radio + pr.radio) {
          aplicarEmpujePeligro(pr.vx, pr.vz, 'golpe_proyectil', 8.8, 'lanzado', pr.x, pr.z);
          break;
        }
      }
    }

    if (!estado.esSimulacionBot && !estado.derrota && estado.tInvulnGolpe <= 0) {
      for (const on of colisiones.ondasEnemigas || []) {
        const dO = Math.hypot(estado.x - on.x, estado.z - on.z);
        if (Math.abs(dO - on.radio) <= 0.48 && estado.y <= on.y + 0.65 && estado.y + P.altura >= on.y - 0.3) {
          aplicarEmpujePeligro(estado.x - on.x, estado.z - on.z, 'golpe_onda', 9.0, 'lanzado', on.x, on.z);
          break;
        }
      }
    }

    if (!estado.esSimulacionBot && !estado.derrota && estado.tInvulnGolpe <= 0) {
      for (const trp of colisiones.trampasPinchos || []) {
        if (trp.estadoPinchos !== 'activo') continue;
        const { lx, lz } = aLocalObb(estado.x, estado.z, trp);
        if (Math.abs(lx) <= trp.semiancho * 0.86 + P.radio * 0.5
          && Math.abs(lz) <= trp.semifondo * 0.86 + P.radio * 0.5
          && estado.y <= trp.yBase + 0.88
          && estado.y + P.altura >= trp.yBase) {
          aplicarEmpujePeligro(estado.x - trp.x, estado.z - trp.z, 'golpe_pinchos', 9.8, 'pinchazo', trp.x, trp.z);
          break;
        }
      }
    }

    if (!estado.esSimulacionBot && !estado.derrota && estado.tInvulnGolpe <= 0) {
      for (const ob of colisiones.obstaculos || []) {
        const yBarra = ob.y + ob.alto;
        if (estado.y > yBarra + 0.28 || estado.y + P.altura < yBarra - 0.24) continue;
        const ang = (ob.rotYRad || 0) + tPlat * ob.vel + ob.fase;
        const dxB = Math.cos(ang);
        const dzB = -Math.sin(ang);
        const ux = estado.x - ob.x;
        const uz = estado.z - ob.z;
        const proj = Math.max(-ob.radio, Math.min(ob.radio, ux * dxB + uz * dzB));
        const cx = ob.x + dxB * proj;
        const cz = ob.z + dzB * proj;
        const distH = Math.hypot(estado.x - cx, estado.z - cz);
        if (distH <= P.radio + 0.28) {
          const sgVel = (ob.vel >= 0 ? 1 : -1) * (proj >= 0 ? 1 : -1);
          aplicarEmpujePeligro(-dzB * sgVel, dxB * sgVel, 'golpe_obstaculo', 8.8, 'lanzado', cx, cz);
          break;
        }
      }
    }

    if (!estado.esSimulacionBot && !estado.derrota && estado.tInvulnGolpe <= 0) {
      for (const rr of colisiones.rocasRodantes || []) {
        if (!rr.activa) continue;
        const dist3 = Math.hypot(estado.x - rr.x, (estado.y + 0.85) - (rr.y + rr.radio), estado.z - rr.z);
        if (dist3 <= P.radio + rr.radio - 0.06) {
          aplicarEmpujePeligro(estado.x - rr.x, estado.z - rr.z, 'golpe_roca', 9.2, 'lanzado', rr.x, rr.z);
          break;
        }
      }
    }

    if (!estado.esSimulacionBot && !estado.derrota && estado.tInvulnGolpe <= 0) {
      for (const pd of colisiones.pendulos || []) {
        const yCercano = Math.max(estado.y + 0.2, Math.min(estado.y + P.altura - 0.15, pd.mazaY));
        const distP = Math.hypot(estado.x - pd.mazaX, yCercano - pd.mazaY, estado.z - pd.mazaZ);
        if (distP <= P.radio + pd.radioMaza - 0.06) {
          aplicarEmpujePeligro(estado.x - pd.mazaX, estado.z - pd.mazaZ, 'golpe_pendulo', 9.4, 'lanzado', pd.mazaX, pd.mazaZ);
          break;
        }
      }
    }

    if (!estado.esSimulacionBot && !estado.derrota && estado.tInvulnGolpe <= 0) {
      for (const gs of colisiones.geiseres || []) {
        if (gs.estadoGeiser !== 'activo' || gs.intensidad <= 0.45) continue;
        const distG = Math.hypot(estado.x - gs.x, estado.z - gs.z);
        if (distG <= P.radio + gs.radio * 0.78
          && estado.y <= gs.yBase + gs.altoChorro * gs.intensidad
          && estado.y + P.altura >= gs.yBase + 0.2) {
          aplicarEmpujePeligro(estado.x - gs.x, estado.z - gs.z, 'golpe_geiser', 11.2, 'lanzado', gs.x, gs.z);
          break;
        }
      }
    }

    if (!estado.esSimulacionBot && !estado.derrota && estado.tInvulnGolpe <= 0) {
      for (const r of colisiones.rastrillos || []) {
        if (r.estadoRastrillo !== 'cerrado') continue;
        const { lx, lz } = aLocalObb(estado.x, estado.z, r);
        if (Math.abs(lx) <= r.semiancho + 0.15
          && Math.abs(lz) <= 0.58
          && estado.y < r.yBase + r.alto
          && estado.y + P.altura > r.yBase + r.alturaLibre) {
          const dirZ = lz >= 0 ? 1 : -1;
          aplicarEmpujePeligro(r.sin * dirZ, r.cos * dirZ, 'golpe_rastrillo', 7.8, 'pinchazo', r.x, r.z);
          break;
        }
      }
    }

    // 8. Checkpoints
    for (const cp of colisiones.checkpoints) {
      if (cp.activado) continue;
      const { lx, lz } = aLocalObb(estado.x, estado.z, cp);
      if (Math.abs(lx) <= cp.semiancho + 1.0 && Math.abs(lz) <= 2.4 && Math.abs(estado.y - cp.y) <= cp.alto + 1.5) {
        cp.activado = true;
        if (cp.orden >= estado.puntoControl.orden) {
          estado.puntoControl = { x: cp.x, y: cp.y + 0.05, z: cp.z, rotY: cp.rotY, orden: cp.orden };
          estado.caidasEnTramo = 0;
        }
        eventos.push({ tipo: 'checkpoint', id: cp.id, orden: cp.orden });
      }
    }

    // 9. Meta (bloqueada mientras siga vivo el guardián de bioma en un desafío X-5)
    if (!estado.metaAlcanzada && !estado.tiempoAgotado && colisiones.meta) {
      const mt = colisiones.meta;
      const { lx, lz } = aLocalObb(estado.x, estado.z, mt);
      if (Math.abs(lx) <= mt.semiancho + 0.8 && Math.abs(lz) <= 2.2 && Math.abs(estado.y - mt.y) <= mt.alto + 1.5) {
        if (!estado.esSimulacionBot && colisiones.jefe && colisiones.jefe.estado !== 'derrotado') {
          const dirFuera = lz >= 0 ? 1 : -1;
          estado.vx = mt.sin * dirFuera * 6.5;
          estado.vz = mt.cos * dirFuera * 6.5;
          estado.vy = Math.max(estado.vy, 3.6);
          estado.x += mt.sin * dirFuera * 0.4;
          estado.z += mt.cos * dirFuera * 0.4;
          eventos.push('meta_bloqueada_jefe');
        } else {
          estado.metaAlcanzada = true;
          eventos.push('meta');
        }
      }
    }

    // 10. Agua o caída al vacío -> escudo salvavidas o volver al último punto de control
    const registrarCaidaTramo = () => {
      const sCaida = proyectarSEnEje(colisiones.eje, estado.x, estado.z);
      if (Math.abs(sCaida - (estado.sUltimaCaida ?? -999)) <= 36) {
        estado.caidasEnTramo = (estado.caidasEnTramo || 0) + 1;
      } else {
        estado.caidasEnTramo = 1;
      }
      estado.sUltimaCaida = sCaida;
      if (estado.caidasEnTramo >= 2) {
        eventos.push({ tipo: 'ofrecer_fantasma', caidas: estado.caidasEnTramo, sCaida });
      }
    };

    const rescueConEscudo = () => {
      estado.poderes.escudo = false;
      estado.tInvulnGolpe = 1.2;
      const seg = estado.ultimoSueloSeguro || estado.puntoControl;
      estado.x = seg.x;
      estado.y = seg.y + 0.15;
      estado.z = seg.z;
      estado.vx = 0;
      estado.vz = 0;
      estado.vy = 8.5;
      estado.enImpulso = true;
      estado.enPlaneo = false;
      estado.enSuelo = false;
      estado.enPlataforma = null;
      estado.tCoyote = 0;
      eventos.push('escudo_salva');
    };

    if (!estado.derrota && !estado.enPlataforma) {
      const yAgua = puntoEnAgua(esc, Escenario, colisiones, estado.x, estado.y, estado.z);
      if (yAgua !== null) {
        if (estado.poderes?.escudo) {
          rescueConEscudo();
        } else {
          registrarCaidaTramo();
          eventos.push('agua');
          reaparecerJugador(estado, colisiones);
        }
        break;
      }
    }
    if (!estado.derrota && estado.y < cotaMinimaSegura(estado, colisiones)) {
      if (estado.poderes?.escudo) {
        rescueConEscudo();
      } else {
        registrarCaidaTramo();
        eventos.push('vacio');
        reaparecerJugador(estado, colisiones);
      }
      break;
    }
  }

  estado.superficie = detectarSuperficie(esc, Escenario, estado);
  return eventos;
}

/**
 * Calcula la altura e información táctica del punto de aterrizaje directamente bajo los pies:
 * distingue suelo firme/plataforma frente a agua, lava o caída al vacío.
 */
export function infoSombraBajoJugador(estado, esc, colisiones, Escenario) {
  const hTerreno = Escenario.alturaEn(esc, estado.x, estado.z);
  let hPlat = -Infinity;
  for (const pl of colisiones.plataformas) {
    if (pl.estadoFragil === 'caida' || (pl.volteo && pl.volteo.estadoVolteo === 'volteada')) continue;
    if (pl.yTop <= estado.y + 0.2 && pl.yTop > hPlat) {
      const { lx, lz } = aLocalObb(estado.x, estado.z, pl);
      if (Math.abs(lx) <= pl.semiancho + 0.08 && Math.abs(lz) <= pl.semifondo + 0.08) {
        hPlat = pl.yTop;
      }
    }
  }
  if (hPlat > hTerreno - 0.05 && hPlat > -Infinity) {
    return { ySombra: hPlat, sobrePlataforma: true, sobrePeligro: false };
  }
  const yAgua = puntoEnAgua(esc, Escenario, colisiones, estado.x, hTerreno, estado.z);
  if (yAgua !== null) {
    return { ySombra: yAgua, sobrePlataforma: false, sobrePeligro: true };
  }
  const sobreAbismo = hTerreno < cotaMinimaSegura(estado, colisiones) + 1.8;
  return {
    ySombra: hTerreno,
    sobrePlataforma: false,
    sobrePeligro: sobreAbismo
  };
}

/**
 * Calcula la altura exacta donde proyectar la sombra circular bajo el jugador.
 */
export function alturaSombraBajoJugador(estado, esc, colisiones, Escenario) {
  return infoSombraBajoJugador(estado, esc, colisiones, Escenario).ySombra;
}

/**
 * Calcula el rumbo hacia el siguiente tramo real del recorrido (siguiendo curvas, islas y pasos de pueblo)
 * e indica si el jugador lleva unos segundos desorientado o mirando en sentido contrario.
 */
export function calcularRumboGuia(estado, colisiones, dt = 0) {
  const eje = colisiones && colisiones.eje;
  if (!eje || eje.length < 2) {
    if (colisiones && colisiones.meta) {
      return {
        yawObjetivo: Math.atan2(colisiones.meta.x - estado.x, colisiones.meta.z - estado.z),
        desorientado: false
      };
    }
    return { yawObjetivo: estado.yaw, desorientado: false };
  }

  let mejorIdx = 0;
  let mejorD2 = Infinity;
  for (let i = 0; i < eje.length; i++) {
    const d2 = (eje[i].x - estado.x) ** 2 + (eje[i].z - estado.z) ** 2;
    if (d2 < mejorD2) {
      mejorD2 = d2;
      mejorIdx = i;
    }
  }
  const sActual = eje[mejorIdx].s;
  if (dt > 0 && !estado.metaAlcanzada) {
    if (sActual > (estado.maxAvanceS || 0) + 0.9) {
      estado.maxAvanceS = sActual;
      estado.tSinAvanceRuta = 0;
    } else {
      estado.tSinAvanceRuta = (estado.tSinAvanceRuta || 0) + dt;
    }
  }

  // Si estamos dentro de un pueblo antes de cruzar su canal/terrazas/foso, apuntar al siguiente hito urbano
  let txObj = null;
  let tzObj = null;
  if (colisiones.tramos) {
    const trAld = colisiones.tramos.find(t => t.tipo === 'aldea' && sActual >= t.s0 - 2 && sActual <= t.s1 - 8);
    if (trAld && Array.isArray(trAld.rutaPrincipal)) {
      const sigWp = trAld.rutaPrincipal.find(w => w.s > sActual + 1.5);
      if (sigWp) {
        const plWp = sigWp.id ? colisiones.plataformas.find(p => p.id === sigWp.id) : null;
        if (plWp) {
          txObj = plWp.x;
          tzObj = plWp.z;
        }
      }
    }
  }

  if (txObj === null) {
    const sMaxEje = eje[eje.length - 1].s;
    if (colisiones.meta && sActual >= sMaxEje - 28) {
      txObj = colisiones.meta.x;
      tzObj = colisiones.meta.z;
    } else {
      const sAdelante = Math.min(sMaxEje, sActual + 18);
      let qObj = eje[eje.length - 1];
      for (let i = mejorIdx; i < eje.length; i++) {
        if (eje[i].s >= sAdelante) { qObj = eje[i]; break; }
      }
      txObj = qObj.x;
      tzObj = qObj.z;
    }
  }

  const yawObjetivo = Math.atan2(txObj - estado.x, tzObj - estado.z);
  let diffMirada = yawObjetivo - estado.yaw;
  while (diffMirada > Math.PI) diffMirada -= Math.PI * 2;
  while (diffMirada < -Math.PI) diffMirada += Math.PI * 2;
  const desorientado = (estado.tSinAvanceRuta || 0) > 2.4 || Math.abs(diffMirada) > 1.75 || mejorD2 > 18 * 18;

  return { yawObjetivo, desorientado };
}

function calcularSMeta(eje, tramos) {
  const ultTramo = tramos && tramos[tramos.length - 1];
  return Math.max(1, ultTramo ? (ultTramo.s0 + (ultTramo.s1 - ultTramo.s0) * 0.6) : eje[eje.length - 1].s);
}

function proyectarProgresoS(eje, sMeta, x, z) {
  let mejorD2 = Infinity;
  let mejorS = 0;
  for (const q of eje) {
    const d2 = (q.x - x) ** 2 + (q.z - z) ** 2;
    if (d2 < mejorD2) {
      mejorD2 = d2;
      mejorS = q.s;
    }
  }
  return Math.max(0, Math.min(1, mejorS / sMeta));
}

/**
 * Calcula el porcentaje aproximado [0..1] de avance del jugador sobre el eje hasta la meta.
 */
export function calcularProgresoRuta(estado, colisiones) {
  const eje = colisiones && colisiones.eje;
  if (!eje || eje.length < 2) return 0;
  if (estado.metaAlcanzada) return 1;
  const sMeta = calcularSMeta(eje, colisiones.tramos);
  return proyectarProgresoS(eje, sMeta, estado.x, estado.z);
}

/**
 * Calcula la distancia segura de la cámara evitando terreno, plataformas gruesas, torres y rocas grandes.
 */
export function calcularDistanciaSeguraCamara(ox, oy, oz, dx, dy, dz, distDeseada, esc, colisiones, Escenario) {
  const pasos = 20;
  const plataformas = (colisiones && colisiones.plataformas) || [];
  const solidos = (colisiones && colisiones.solidosCamara) || [];
  for (let i = 1; i <= pasos; i++) {
    const d = (distDeseada * i) / pasos;
    const px = ox + dx * d;
    const py = oy + dy * d;
    const pz = oz + dz * d;

    if (py < Escenario.alturaEn(esc, px, pz) + 0.75) {
      return Math.max(2.0, (distDeseada * (i - 0.65)) / pasos);
    }

    for (const pl of plataformas) {
      if (pl.estadoFragil === 'caida' || (pl.grosor || 0) < 1.35) continue;
      if (py < pl.yBot - 0.32 || py > pl.yTop + 0.32) continue;
      const { lx, lz } = aLocalObb(px, pz, pl);
      if (Math.abs(lx) <= pl.semiancho + 0.42 && Math.abs(lz) <= pl.semifondo + 0.42) {
        return Math.max(2.0, (distDeseada * (i - 0.65)) / pasos);
      }
    }

    for (const s of solidos) {
      if (py < s.yBot || py > s.yTop) continue;
      const r2 = s.radio * s.radio;
      if ((px - s.x) ** 2 + (pz - s.z) ** 2 <= r2) {
        return Math.max(2.0, (distDeseada * (i - 0.65)) / pasos);
      }
    }
  }
  return distDeseada;
}

/**
 * Devuelve hitos clave del nivel (checkpoints, tramos icónicos, gemas secretas y jefe) en [0..1] para la barra HUD.
 */
export function calcularHitosBarraAvance(colisiones) {
  const eje = colisiones && colisiones.eje;
  if (!eje || eje.length < 2) return [];
  const sMeta = calcularSMeta(eje, colisiones.tramos);
  const clampPct = v => Math.max(0.04, Math.min(0.96, v));
  const hitos = [];

  for (const cp of colisiones.checkpoints || []) {
    hitos.push({
      id: cp.id,
      tipo: 'checkpoint',
      subtipo: 'checkpoint',
      pct: clampPct(proyectarProgresoS(eje, sMeta, cp.x, cp.z)),
      etiqueta: `Control ${cp.orden}`,
      completado: !!cp.activado
    });
  }

  const nombresTramo = {
    castillo: 'Castillo',
    aldea: 'Aldea',
    muralla: 'Muralla',
    cueva: 'Cueva',
    tobogan_agua: 'Tobogán de agua',
    salto_canon: 'Cañón lejano'
  };
  (colisiones.tramos || []).forEach((tr, idx) => {
    const etiq = nombresTramo[tr.tipo];
    if (!etiq) return;
    const pctRaw = ((tr.s0 + tr.s1) * 0.5) / sMeta;
    hitos.push({
      id: `tramo_${idx}`,
      tipo: 'tramo',
      subtipo: tr.tipo,
      pct: Math.max(0.06, Math.min(0.92, pctRaw)),
      etiqueta: etiq,
      completado: false
    });
  });

  for (const g of colisiones.gemasSecretas || []) {
    hitos.push({
      id: g.id,
      tipo: 'gema',
      subtipo: 'gema',
      pct: clampPct(proyectarProgresoS(eje, sMeta, g.x, g.z)),
      etiqueta: 'Gema secreta',
      completado: !!g.recogida
    });
  }

  if (colisiones.jefe) {
    hitos.push({
      id: colisiones.jefe.id,
      tipo: 'jefe',
      subtipo: 'jefe',
      pct: 0.94,
      etiqueta: colisiones.jefe.nombre || 'Guardián',
      completado: colisiones.jefe.estado === 'derrotado'
    });
  }

  hitos.sort((a, b) => a.pct - b.pct);
  return hitos;
}

function aMundoRuta(eje, s, lat = 0) {
  const q = interpolarEjeRuta(eje, s);
  return { x: q.x - q.tz * lat, z: q.z + q.tx * lat };
}

function haySoporteBot(esc, colSim, Escenario, x, z, yRef) {
  if (Escenario.alturaEn(esc, x, z) >= yRef - 0.6) return true;
  for (const pl of colSim.plataformas) {
    if (pl.estadoFragil === 'caida') continue;
    if (pl.yTop < yRef - 0.6) continue;
    const { lx, lz } = aLocalObb(x, z, pl);
    if (Math.abs(lx) <= pl.semiancho + 0.1 && Math.abs(lz) <= pl.semifondo + 0.1) return true;
  }
  return false;
}

function buscarPlatSim(colSim, eje, sAbs, lat) {
  const q = aMundoRuta(eje, sAbs, lat);
  let mejor = null;
  let dMin = Infinity;
  for (const pl of colSim.plataformas) {
    const d = Math.hypot((pl.baseX ?? pl.x) - q.x, (pl.baseZ ?? pl.z) - q.z);
    if (d < dMin) {
      dMin = d;
      mejor = pl;
    }
  }
  return mejor;
}

function avanzarBotHacia(est, esc, colSim, Escenario, destino, opts, grabar) {
  const dt = 1 / 60;
  const maxPasos = opts.maxPasos || 280;
  const reapsIni = est.reapariciones;
  let enAireSaltando = false;

  for (let i = 0; i < maxPasos; i++) {
    const objX = destino.pl ? destino.pl.x : destino.x;
    const objZ = destino.pl ? destino.pl.z : destino.z;
    const yMin = destino.pl ? (destino.pl.yTop - 0.35) : (destino.yMin ?? -999);
    const yMax = opts.yMax ?? Infinity;
    const dx = objX - est.x;
    const dz = objZ - est.z;
    const dist = Math.hypot(dx, dz);

    if (opts.aceptarCanon && est.enCanon) return true;
    if (dist <= (opts.tolerancia || 1.2) && est.y >= yMin && est.y <= yMax
      && (!opts.exigirSuelo || est.enSuelo || (opts.aceptarImpulso && est.enImpulso))) {
      return true;
    }

    const dirX = dist > 0.01 ? dx / dist : 0;
    const dirZ = dist > 0.01 ? dz / dist : 0;
    let debeSaltar = false;

    if (opts.saltarInmediato && i < 34) {
      debeSaltar = true;
    } else if (opts.saltarEnBorde && est.enSuelo) {
      const px = est.x + dirX * 0.58;
      const pz = est.z + dirZ * 0.58;
      const hDelante = Escenario.alturaEn(esc, px, pz);
      const sinSoporte = !haySoporteBot(esc, colSim, Escenario, px, pz, est.y);
      if (sinSoporte || hDelante > est.y + 0.65 || (opts.saltarSiCerca && dist <= opts.saltarSiCerca)) {
        debeSaltar = true;
      }
    } else if (opts.saltarSiCerca && est.enSuelo && dist < opts.saltarSiCerca) {
      debeSaltar = true;
    }

    // Si en el aire va quedando corto hacia una plataforma elevada, aprovechar el doble salto
    let pulsoDoble = false;
    if (!est.enSuelo && est.tCoyote <= 0 && (est.saltosAereosRestantes || 0) > 0
      && est.vy < -1.2 && dist > 1.2 && est.y < yMin + 0.35) {
      pulsoDoble = true;
      est.saltoPrevio = false;
    }

    if (debeSaltar || pulsoDoble) enAireSaltando = true;
    if (est.enSuelo && !debeSaltar && i > 3) enAireSaltando = false;

    est.tInvulnGolpe = 999;
    const evs = actualizarJugador(est, {
      moverX: dist > 0.25 ? dirX : 0,
      moverZ: dist > 0.25 ? dirZ : 0,
      saltar: debeSaltar || pulsoDoble || (enAireSaltando && !est.enSuelo && est.vy > 0)
    }, dt, esc, colSim, Escenario);

    grabar(est, evs);
    if (est.reapariciones > reapsIni) return false;
  }
  return false;
}

/**
 * Simula con el motor físico real un bot guía cruzando el tramo actual o siguiente al jugador.
 * No muta el estado ni las colisiones de la partida en curso.
 */
export function calcularRutaFantasma(esc, estadoJugador, colisionesLive, Escenario, opts = {}) {
  const eje = esc && esc.juego && esc.juego.eje;
  const tramos = esc && esc.juego && esc.juego.tramos;
  if (!eje || !tramos || !tramos.length) return { ok: false, frames: [] };

  const sJugador = estadoJugador ? proyectarSEnEje(eje, estadoJugador.x, estadoJugador.z) : 0;
  const sCaida = (estadoJugador && estadoJugador.sUltimaCaida > 0 && Math.abs(estadoJugador.sUltimaCaida - sJugador) <= 48)
    ? estadoJugador.sUltimaCaida
    : -1;

  let tr = opts.tramoForzado || null;
  if (!tr && sCaida >= 0) {
    tr = tramos.find(t => t.tipo !== 'llano' && sCaida >= t.s0 - 4 && sCaida <= t.s1 + 4) || null;
  }
  if (!tr) {
    tr = tramos.find(t => t.tipo !== 'llano' && t.s1 > sJugador + 2.5)
      || tramos.find(t => t.s1 > sJugador + 1.5)
      || tramos[tramos.length - 1];
  }

  for (let intentoFase = 0; intentoFase < 3; intentoFase++) {
    const colSim = prepararColisionesNivel(esc, Escenario);
    colSim.tiempoPlataformas = ((colisionesLive && colisionesLive.tiempoPlataformas) || 0) + intentoFase * 1.1;
    const est = crearEstadoJugador(colSim);
    est.esSimulacionBot = true;
    est.tInvulnGolpe = 999;

    const frames = [];
    let tick = 0;
    let flagSalto = false;
    let flagDoble = false;
    const grabar = (e, evs) => {
      if (evs.includes('salto') || evs.some(x => x && x.tipo === 'trampolin')) flagSalto = true;
      if (evs.includes('doble_salto')) flagDoble = true;
      if (tick % 2 === 0) {
        frames.push({
          t: frames.length / 30,
          x: e.x,
          y: e.y,
          z: e.z,
          vx: e.vx,
          vy: e.vy,
          vz: e.vz,
          yaw: e.yaw,
          enSuelo: e.enSuelo,
          enTobogan: e.enTobogan,
          salto: flagSalto,
          dobleSalto: flagDoble
        });
        flagSalto = false;
        flagDoble = false;
      }
      tick++;
    };

    const colocarInicio = (sIni, latIni = 0, yForzado = null) => {
      const p0 = aMundoRuta(eje, Math.max(1.5, sIni), latIni);
      est.x = p0.x;
      est.z = p0.z;
      est.y = yForzado != null ? yForzado : Escenario.alturaEn(esc, p0.x, p0.z);
      est.ultimoSueloY = est.y;
      const pMira = aMundoRuta(eje, Math.max(2.5, sIni + 3), latIni);
      est.yaw = Math.atan2(pMira.x - p0.x, pMira.z - p0.z);
      grabar(est, []);
    };

    let ok = true;
    if (tr.tipo === 'muro' && tr.repisas && tr.repisas.length) {
      colocarInicio(tr.s1 - 5.5, tr.repisas[0].lat, tr.h0);
      for (let idx = 0; idx < tr.repisas.length && ok; idx++) {
        const rep = tr.repisas[idx];
        const obj = aMundoRuta(eje, rep.s, rep.lat);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: obj.x, z: obj.z, yMin: rep.h - 0.25 }, {
          saltarInmediato: idx > 0,
          saltarSiCerca: idx === 0 ? 3.4 : undefined,
          tolerancia: rep.tam * 0.44,
          exigirSuelo: true,
          maxPasos: 220
        }, grabar);
      }
      if (ok) {
        const ultRep = tr.repisas[tr.repisas.length - 1];
        const pFin = aMundoRuta(eje, tr.s1 + 2.2, ultRep.lat);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarInmediato: true, tolerancia: 1.5, exigirSuelo: true, maxPasos: 200
        }, grabar);
      }
    } else if (tr.tipo === 'aldea') {
      colocarInicio(tr.s0 - 1.5, 0);
      const pEnt = aMundoRuta(eje, tr.s0 + 12.5, 0);
      ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pEnt.x, z: pEnt.z, yMin: tr.h0 - 0.4 }, {
        saltarEnBorde: false, tolerancia: 1.5, exigirSuelo: true, maxPasos: 180
      }, grabar);
      const wps = tr.rutaPrincipal || [];
      for (let idxW = 0; idxW < wps.length && ok; idxW++) {
        const wp = wps[idxW];
        if (tr.modoAldea === 'alcazaba' && idxW === 2) {
          const ladoA = tr.ladoAldea || 1;
          const pRod = aMundoRuta(eje, tr.s0 + 30.8, -4.2 * ladoA);
          ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pRod.x, z: pRod.z, yMin: tr.h0 + 1.8 }, {
            saltarEnBorde: false, tolerancia: 1.5, exigirSuelo: true, maxPasos: 220
          }, grabar);
          if (!ok) break;
        }
        const dest = wp.movil
          ? { pl: colSim.plataformas.find(p => p.id === wp.id) }
          : Object.assign(aMundoRuta(eje, wp.s, wp.lat), { yMin: wp.h - 0.35 });
        ok = avanzarBotHacia(est, esc, colSim, Escenario, dest, {
          saltarEnBorde: true,
          saltarSiCerca: 3.6,
          tolerancia: Math.min(wp.ancho || 3.8, wp.largoS || 3.8) * 0.42,
          exigirSuelo: true,
          maxPasos: 260
        }, grabar);
      }
      if (ok) {
        const pSal = aMundoRuta(eje, tr.s1 + 1.8, 0);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pSal.x, z: pSal.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.8, exigirSuelo: true, maxPasos: 280
        }, grabar);
      }
    } else if ((tr.tipo === 'abismo' || tr.tipo === 'pasarela' || tr.tipo === 'fragiles' || tr.tipo === 'bifurcacion' || tr.tipo === 'cornisa' || tr.tipo === 'muralla') && tr.pl) {
      const latE = tr.tipo === 'bifurcacion' ? -2.4 : 0;
      colocarInicio(tr.s0 - 2.0, latE);
      const lista = tr.tipo === 'bifurcacion' ? tr.pl.filter(q => q.ruta !== 'bonus') : tr.pl;
      for (const pl of lista) {
        if (!ok) break;
        const obj = aMundoRuta(eje, tr.s0 + pl.s, pl.lat);
        const tol = Math.min(pl.ancho || pl.tam, pl.largoS || pl.tam) * 0.42;
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: obj.x, z: obj.z, yMin: tr.h0 + pl.y - 0.35 }, {
          saltarEnBorde: true, tolerancia: tol, exigirSuelo: true, maxPasos: 220
        }, grabar);
      }
      if (ok) {
        const pFin = aMundoRuta(eje, tr.s1 + 2.2, latE);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.5, exigirSuelo: true, maxPasos: 220
        }, grabar);
      }
    } else if (tr.tipo === 'moviles' && tr.pl) {
      colocarInicio(tr.s0 - 2.0, 0);
      for (const pl of tr.pl) {
        if (!ok) break;
        const colPl = buscarPlatSim(colSim, eje, tr.s0 + pl.s, pl.lat);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { pl: colPl }, {
          saltarEnBorde: true, tolerancia: pl.tam * 0.44, exigirSuelo: true, maxPasos: 280
        }, grabar);
      }
      if (ok) {
        const pFin = aMundoRuta(eje, tr.s1 + 2.2, 0);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 260
        }, grabar);
      }
    } else if (tr.tipo === 'trampolines' && tr.pl) {
      if (tr.modo === 'escalada' && tr.cortes) {
        let yBase = tr.h0;
        colocarInicio(tr.s0 + 1.5, tr.pl[0].lat, tr.h0);
        for (let k = 0; k < tr.cortes.length && ok; k++) {
          const pl = tr.pl[k];
          const c = tr.cortes[k];
          const pPad = aMundoRuta(eje, tr.s0 + pl.s, pl.lat);
          ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pPad.x, z: pPad.z, yMin: tr.h0 + pl.y - 0.5 }, {
            saltarEnBorde: false, tolerancia: 1.4, exigirSuelo: true, aceptarImpulso: true, maxPasos: 180
          }, grabar);
          if (!ok) break;
          yBase += c.alto;
          const pArr = aMundoRuta(eje, tr.s0 + c.sWall + 3.0, pl.lat);
          ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pArr.x, z: pArr.z, yMin: yBase - 0.5 }, {
            saltarEnBorde: false, tolerancia: 1.8, exigirSuelo: true, maxPasos: 220
          }, grabar);
        }
      } else {
        colocarInicio(tr.s0 - 2.0, 0);
        for (const pl of tr.pl) {
          if (!ok) break;
          const obj = aMundoRuta(eje, tr.s0 + pl.s, pl.lat);
          ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: obj.x, z: obj.z, yMin: tr.h0 + pl.y - 0.35 }, {
            saltarEnBorde: true, tolerancia: pl.tam * 0.45, yMax: tr.h0 + pl.y + 1.5, exigirSuelo: true, aceptarImpulso: true, maxPasos: 220
          }, grabar);
        }
        if (ok) {
          const pFin = aMundoRuta(eje, tr.s1 + 2.4, 0);
          ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
            saltarEnBorde: false, tolerancia: 1.7, exigirSuelo: true, maxPasos: 240
          }, grabar);
        }
      }
    } else if ((tr.tipo === 'pilares' || tr.tipo === 'rio') && tr.pi) {
      colocarInicio(tr.s0 - 1.8, 0);
      for (const pi of tr.pi) {
        if (!ok) break;
        const obj = aMundoRuta(eje, tr.s0 + pi.s, pi.lat);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: obj.x, z: obj.z, yMin: tr.h0 + pi.y - 0.4 }, {
          saltarEnBorde: true, tolerancia: pi.r * 0.75, exigirSuelo: true, maxPasos: 220
        }, grabar);
      }
      if (ok) {
        const pFin = aMundoRuta(eje, tr.s1 + 2.0, 0);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.5, exigirSuelo: true, maxPasos: 220
        }, grabar);
      }
    } else if (tr.tipo === 'lago' && tr.pd) {
      colocarInicio(tr.s0 - 1.5, 0);
      for (const pd of tr.pd) {
        if (!ok) break;
        const obj = aMundoRuta(eje, tr.s0 + pd.s, pd.lat);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: obj.x, z: obj.z, yMin: tr.h0 + pd.y - 0.3 }, {
          saltarEnBorde: true, tolerancia: pd.tam * 0.42, exigirSuelo: true, maxPasos: 200
        }, grabar);
      }
      if (ok) {
        const pFin = aMundoRuta(eje, tr.s1 + 1.8, 0);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.4, exigirSuelo: true, maxPasos: 200
        }, grabar);
      }
    } else if ((tr.tipo === 'lago_salto' || tr.tipo === 'cascada') && tr.pl) {
      colocarInicio(tr.s0 - 1.5, 0);
      for (const pl of tr.pl) {
        if (!ok) break;
        const esTramp = (pl.rebote || 0) > 0;
        const dest = pl.movil
          ? { pl: buscarPlatSim(colSim, eje, tr.s0 + pl.s, pl.lat) }
          : Object.assign(aMundoRuta(eje, tr.s0 + pl.s, pl.lat), { yMin: tr.h0 + pl.y - 0.35 });
        ok = avanzarBotHacia(est, esc, colSim, Escenario, dest, {
          saltarEnBorde: true,
          tolerancia: Math.min(pl.ancho || pl.tam, pl.largoS || pl.tam) * 0.45,
          yMax: esTramp ? (tr.h0 + pl.y + 1.5) : Infinity,
          exigirSuelo: true,
          aceptarImpulso: esTramp,
          maxPasos: 260
        }, grabar);
      }
      if (ok) {
        const pFin = aMundoRuta(eje, tr.s1 + 2.2, 0);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 240
        }, grabar);
      }
    } else if (tr.tipo === 'tobogan_agua' && tr.pl) {
      colocarInicio(tr.s0 - 1.5, 0);
      for (let idxW = 0; idxW < tr.pl.length && ok; idxW++) {
        const pl = tr.pl[idxW];
        const esTramp = (pl.rebote || 0) > 0;
        const obj = aMundoRuta(eje, tr.s0 + pl.s, pl.lat);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: obj.x, z: obj.z, yMin: tr.h0 + pl.y - 0.45 }, {
          saltarEnBorde: !esTramp && idxW > 0,
          tolerancia: Math.min(pl.ancho || pl.tam, pl.largoS || pl.tam) * 0.48,
          yMax: esTramp ? (tr.h0 + pl.y + 1.6) : Infinity,
          exigirSuelo: true,
          aceptarImpulso: esTramp,
          maxPasos: 280
        }, grabar);
      }
      if (ok) {
        const pFin = aMundoRuta(eje, tr.s1 + 2.2, 0);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 240
        }, grabar);
      }
    } else if (tr.tipo === 'castillo' && tr.pl) {
      colocarInicio(tr.s0 - 1.5, 0);
      for (const pl of tr.pl) {
        if (!ok) break;
        const obj = aMundoRuta(eje, tr.s0 + pl.s, pl.lat);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: obj.x, z: obj.z, yMin: tr.h0 + pl.y - 0.35 }, {
          saltarEnBorde: true,
          tolerancia: Math.min(pl.ancho || pl.tam, pl.largoS || pl.tam) * 0.44,
          exigirSuelo: true,
          maxPasos: 220
        }, grabar);
      }
      if (ok) {
        const pPatio = aMundoRuta(eje, tr.s0 + 26.5, -4.2);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pPatio.x, z: pPatio.z, yMin: tr.h0 - 0.4 }, {
          saltarEnBorde: false, tolerancia: 1.6, exigirSuelo: true, maxPasos: 260
        }, grabar);
      }
      if (ok) {
        const pEsc1 = aMundoRuta(eje, tr.s0 + 39.0, 0);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pEsc1.x, z: pEsc1.z, yMin: tr.h0 + 0.9 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 240
        }, grabar);
      }
      if (ok) {
        const pFin = aMundoRuta(eje, tr.s1 + 2.0, 0);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: true, tolerancia: 1.6, exigirSuelo: true, maxPasos: 220
        }, grabar);
      }
    } else if (tr.tipo === 'salto_canon') {
      colocarInicio(tr.s0 - 1.5, 0);
      const pCan = aMundoRuta(eje, tr.s0 + 2.5, 0);
      ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pCan.x, z: pCan.z, yMin: tr.h0 - 0.5 }, {
        saltarEnBorde: false, aceptarCanon: true, tolerancia: 1.5, exigirSuelo: false, maxPasos: 120
      }, grabar);
      if (ok) {
        const pFin = aMundoRuta(eje, tr.s1 + 2.0, 0);
        ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: pFin.x, z: pFin.z, yMin: tr.h1 - 0.5 }, {
          saltarEnBorde: false, tolerancia: 1.8, exigirSuelo: true, maxPasos: 280
        }, grabar);
      }
    } else if (tr.tipo === 'molinos') {
      colocarInicio(tr.s0 - 1.5, 4.4);
      const p1 = aMundoRuta(eje, tr.s1 + 1.5, 4.4);
      ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: p1.x, z: p1.z, yMin: tr.h1 - 0.5 }, {
        saltarEnBorde: false, tolerancia: 1.8, exigirSuelo: true, maxPasos: 340
      }, grabar);
    } else {
      const esSuave = tr.tipo === 'descenso' || tr.tipo === 'tobogan' || tr.tipo === 'rampa' || tr.tipo === 'llano' || tr.tipo === 'cueva';
      colocarInicio(tr.s0 - 2.0, 0);
      const p1 = aMundoRuta(eje, tr.s1 + 2.2, 0);
      ok = avanzarBotHacia(est, esc, colSim, Escenario, { x: p1.x, z: p1.z, yMin: tr.h1 - 0.6 }, {
        saltarEnBorde: !esSuave, tolerancia: 1.6, exigirSuelo: true, maxPasos: 280
      }, grabar);
    }

    if (ok && frames.length >= 8) {
      return {
        ok: true,
        tramoTipo: tr.tipo,
        s0: tr.s0,
        s1: tr.s1,
        duracion: frames[frames.length - 1].t,
        frames
      };
    }
  }

  return { ok: false, tramoTipo: tr.tipo, frames: [] };
}

/**
 * Genera una trayectoria fantasma IA precalculada a lo largo del eje del nivel para competir en Contrarreloj.
 */
export function generarRutaRivalContrarreloj(esc, colisiones, Escenario, tiempoObjetivo = 46) {
  const eje = esc?.juego?.eje;
  if (!eje || eje.length < 2 || !colisiones) return null;

  const sMaxEje = eje[eje.length - 1].s || 100;
  const sMeta = colisiones.meta
    ? Math.max(24, proyectarSEnEje(eje, colisiones.meta.x, colisiones.meta.z))
    : sMaxEje;
  const inicio = colisiones.inicio || { x: eje[0].x, z: eje[0].z, y: 0 };
  const sInicio = Math.max(0, Math.min(sMeta * 0.25, proyectarSEnEje(eje, inicio.x, inicio.z)));
  const duracion = Math.max(16, Number(tiempoObjetivo) || 46);
  const pasos = Math.max(60, Math.min(480, Math.round(duracion / 0.14)));

  const canones = (colisiones.canones || []).filter(c => c.enRutaPrincipal).map(c => ({
    s0: proyectarSEnEje(eje, c.x0, c.z0),
    s1: proyectarSEnEje(eje, c.x1, c.z1),
    c
  })).filter(it => it.s1 > it.s0 + 3);

  const muestras = [];
  for (let i = 0; i <= pasos; i++) {
    const f = i / pasos;
    const t = Math.round(f * duracion * 100) / 100;
    const fSuave = Math.min(1, Math.max(0, f * 0.96 + (0.5 - 0.5 * Math.cos(f * Math.PI)) * 0.04));
    const s = sInicio + (sMeta - sInicio) * fSuave;

    let x, y, z, yaw;
    const enCan = canones.find(it => s >= it.s0 && s <= it.s1);
    if (enCan) {
      const u = Math.max(0, Math.min(1, (s - enCan.s0) / (enCan.s1 - enCan.s0)));
      const c = enCan.c;
      x = c.x0 + c.dx * u;
      z = c.z0 + c.dz * u;
      y = c.y0 + 0.5 + c.dy * u + Math.sin(u * Math.PI) * (c.alturaArco || 7);
      yaw = Math.atan2(c.dx, c.dz);
    } else {
      const q = interpolarEjeRuta(eje, s);
      const zig = Math.sin(f * Math.PI * 5) * 0.85 * (1 - Math.abs(2 * f - 1) * 0.5);
      x = q.x - q.tz * zig;
      z = q.z + q.tx * zig;
      let h = Escenario.alturaEn(esc, x, z);
      for (const pl of colisiones.plataformas || []) {
        const { lx, lz } = aLocalObb(x, z, pl);
        if (Math.abs(lx) <= pl.semiancho + 0.3 && Math.abs(lz) <= pl.semifondo + 0.3 && pl.yTop > h) {
          h = pl.yTop;
        }
      }
      y = h + Math.abs(Math.sin(f * Math.PI * 16)) * 0.25;
      yaw = Math.atan2(q.tx, q.tz);
    }
    muestras.push([
      t,
      Math.round(x * 100) / 100,
      Math.round(y * 100) / 100,
      Math.round(z * 100) / 100,
      Math.round(yaw * 1000) / 1000
    ]);
  }
  return { tiempo: Math.round(duracion * 100) / 100, muestras };
}
