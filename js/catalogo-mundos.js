// Catálogo oficial de los 5 mundos y sus 25 fases (4 de campaña + 1 desafío final por mundo).
// Cada fase usa una semilla fija comprobada del generador de Mundos-.

export const MUNDOS = [
  {
    id: 'prado',
    numero: 1,
    nombre: 'Valle Verde',
    bioma: 'templado',
    descripcion: 'Praderas luminosas, bosques frondosos, arroyos y pueblos blancos.',
    colorTema: '#22c55e',
    colorFondo: 'linear-gradient(135deg, #14532d, #166534 55%, #0f172a)',
    hora: 16.05,
    niebla: 0.17,
    fases: [
      { id: '1-1', numero: 1, nombre: 'Pradera del Inicio', semilla: 4242, dificultad: 0.28, ancho: 10.5, factorSalto: 0.78, metaTiempo: 86, tiempoContra: 62,
        intro: 'clasico', bloques: ['aldea', 'tobogan', 'lago_salto'], final: 'trampolines',
        resumen: 'Villa del canal · Tobogán · Lago' },
      { id: '1-2', numero: 2, nombre: 'Sendero del Mirador', semilla: 101, dificultad: 0.36, ancho: 10.0, factorSalto: 0.82, metaTiempo: 90, tiempoContra: 62,
        intro: 'pasarela', bloques: ['molinos', 'bifurcacion', 'moviles'], final: 'pasarela',
        resumen: 'Molinos · Ruta doble · Móviles' },
      { id: '1-3', numero: 3, nombre: 'Garganta de la Cascada', semilla: 1111, dificultad: 0.44, ancho: 9.5, factorSalto: 0.85, metaTiempo: 95, tiempoContra: 66,
        intro: 'descenso', bloques: ['cascada', 'tobogan_agua', 'fragiles'], final: 'abismo',
        resumen: 'Cascada · Tobogán de agua · Quebradizas' },
      { id: '1-4', numero: 4, nombre: 'Cumbre de Valdehondo', semilla: 1414, dificultad: 0.52, ancho: 9.2, factorSalto: 0.88, metaTiempo: 112, tiempoContra: 78,
        intro: 'trampolin', bloques: ['aldea', 'muralla', 'cueva'], final: 'moviles',
        resumen: 'Pueblo escalonado · Muralla · Cueva' },
      { id: '1-5', numero: 5, nombre: 'Gran Ascenso Esmeralda', semilla: 1515, dificultad: 0.62, ancho: 8.8, factorSalto: 0.90, metaTiempo: 124, tiempoContra: 84,
        esDesafio: true, tipoDesafio: 'escalada', estrellasRequeridas: 8, entorno: 'cumbre', trazado: 'espiral',
        intro: 'trampolin', bloques: ['trampolines_escalada', 'cornisa', 'muro', 'moviles'], final: 'trampolines',
        resumen: '🏆 Desafío de mundo · Escalada y cornisas (+40 m)' }
    ]
  },
  {
    id: 'otono',
    numero: 2,
    nombre: 'Bosques de Otoño',
    bioma: 'otono',
    descripcion: 'Atardeceres dorados entre liquidámbares rojizos y barrancos profundos.',
    colorTema: '#f59e0b',
    colorFondo: 'linear-gradient(135deg, #7c2d12, #b45309 55%, #1e1b4b)',
    hora: 16.45,
    niebla: 0.21,
    fases: [
      { id: '2-1', numero: 1, nombre: 'Salto Otoñal', semilla: 202, dificultad: 0.48, ancho: 9.5, factorSalto: 0.84, metaTiempo: 95, tiempoContra: 64,
        intro: 'fragiles', bloques: ['cascada', 'cornisa', 'trampolines_canon'], final: 'abismo',
        resumen: 'Cascada otoñal · Cornisas · Muelles' },
      { id: '2-2', numero: 2, nombre: 'Castillo de Ámbar', semilla: 303, dificultad: 0.56, ancho: 9.0, factorSalto: 0.87, metaTiempo: 115, tiempoContra: 75,
        intro: 'clasico', bloques: ['cueva', 'castillo', 'molinos'], final: 'fragiles',
        resumen: 'Cueva · Castillo otoñal · Molinos' },
      { id: '2-3', numero: 3, nombre: 'Salto del Hayedo', semilla: 2222, dificultad: 0.62, ancho: 8.8, factorSalto: 0.90, metaTiempo: 116, tiempoContra: 78,
        intro: 'pilares', bloques: ['aldea', 'bifurcacion', 'muro'], final: 'pasarela',
        resumen: 'Burgo de tejados · Ruta doble · Muro' },
      { id: '2-4', numero: 4, nombre: 'Muralla del Ocaso', semilla: 2424, dificultad: 0.68, ancho: 8.5, factorSalto: 0.92, metaTiempo: 118, tiempoContra: 76,
        intro: 'descenso', bloques: ['muralla', 'salto_canon', 'lago_salto'], final: 'trampolines',
        resumen: 'Muralla · Cañón lejano · Lago' },
      { id: '2-5', numero: 5, nombre: 'Reloj de Hojarasca', semilla: 2525, dificultad: 0.72, ancho: 8.4, factorSalto: 0.92, metaTiempo: 118, tiempoContra: 78,
        esDesafio: true, tipoDesafio: 'reloj', forzarContrarreloj: true, estrellasRequeridas: 8, entorno: 'canon', trazado: 'ese',
        intro: 'descenso', bloques: ['tobogan_agua', 'cueva', 'molinos', 'cascada'], final: 'pasarela',
        resumen: '🏆 Desafío contrarreloj · Tobogán de agua y cascada' }
    ]
  },
  {
    id: 'desierto',
    numero: 3,
    nombre: 'Cañones del Desierto',
    bioma: 'desierto',
    descripcion: 'Arenisca roja, palmeras solitarias, oasis y saltos sobre abismos secos.',
    colorTema: '#ea580c',
    colorFondo: 'linear-gradient(135deg, #9a3412, #c2410c 55%, #451a03)',
    hora: 16.20,
    niebla: 0.19,
    fases: [
      { id: '3-1', numero: 1, nombre: 'Dunas Rojas', semilla: 404, dificultad: 0.60, ancho: 8.8, factorSalto: 0.88, metaTiempo: 112, tiempoContra: 74,
        intro: 'trampolin', bloques: ['aldea', 'molinos', 'fragiles'], final: 'fragiles',
        resumen: 'Kasbah escalonada · Molinos · Frágiles' },
      { id: '3-2', numero: 2, nombre: 'Alcázar del Oasis', semilla: 505, dificultad: 0.68, ancho: 8.5, factorSalto: 0.90, metaTiempo: 120, tiempoContra: 76,
        intro: 'pasarela', bloques: ['tobogan_agua', 'castillo', 'moviles'], final: 'moviles',
        resumen: 'Tobogán de agua · Alcázar · Móviles' },
      { id: '3-3', numero: 3, nombre: 'Gruta de Arenisca', semilla: 3333, dificultad: 0.74, ancho: 8.2, factorSalto: 0.93, metaTiempo: 115, tiempoContra: 74,
        intro: 'descenso', bloques: ['cueva', 'cornisa', 'muro'], final: 'trampolines',
        resumen: 'Gruta roja · Cornisas · Muro' },
      { id: '3-4', numero: 4, nombre: 'Muralla del Desfiladero', semilla: 3535, dificultad: 0.78, ancho: 8.0, factorSalto: 0.94, metaTiempo: 122, tiempoContra: 80,
        intro: 'fragiles', bloques: ['muralla', 'salto_canon', 'rio'], final: 'muro',
        resumen: 'Muralla · Cañón lejano · Río' },
      { id: '3-5', numero: 5, nombre: 'Aguja del Espejismo', semilla: 3636, dificultad: 0.82, ancho: 8.0, factorSalto: 0.94, metaTiempo: 128, tiempoContra: 86,
        esDesafio: true, tipoDesafio: 'escalada', estrellasRequeridas: 8, entorno: 'canon', trazado: 'zigzag',
        intro: 'pilares', bloques: ['cueva', 'muro', 'trampolines_escalada', 'cornisa'], final: 'trampolines',
        resumen: '🏆 Desafío de mundo · Gruta y escalada (+36 m)' }
    ]
  },
  {
    id: 'nieve',
    numero: 4,
    nombre: 'Cumbres Nevadas',
    bioma: 'nevado',
    descripcion: 'Laderas heladas, lagos alpinos cristalinos y pinsapos bajo la nieve.',
    colorTema: '#38bdf8',
    colorFondo: 'linear-gradient(135deg, #0c4a6e, #0284c7 55%, #0f172a)',
    hora: 8.75,
    niebla: 0.21,
    fases: [
      { id: '4-1', numero: 1, nombre: 'Caverna Helada', semilla: 606, dificultad: 0.72, ancho: 8.4, factorSalto: 0.91, metaTiempo: 110, tiempoContra: 70,
        intro: 'clasico', bloques: ['cueva', 'fragiles', 'lago_salto'], final: 'pasarela',
        resumen: 'Cueva helada · Frágiles · Témpanos' },
      { id: '4-2', numero: 2, nombre: 'Muralla del Glaciar', semilla: 707, dificultad: 0.78, ancho: 8.0, factorSalto: 0.93, metaTiempo: 126, tiempoContra: 82,
        intro: 'pilares', bloques: ['aldea', 'muralla', 'moviles'], final: 'moviles',
        resumen: 'Puerto glaciar · Muralla · Móviles' },
      { id: '4-3', numero: 3, nombre: 'Cascada de Escarcha', semilla: 4444, dificultad: 0.84, ancho: 7.8, factorSalto: 0.95, metaTiempo: 120, tiempoContra: 78,
        intro: 'trampolin', bloques: ['cascada', 'salto_canon', 'cornisa'], final: 'fragiles',
        resumen: 'Cascada glaciar · Cañón lejano · Cornisas' },
      { id: '4-4', numero: 4, nombre: 'Ciudadela Boreal', semilla: 4646, dificultad: 0.88, ancho: 7.6, factorSalto: 0.96, metaTiempo: 132, tiempoContra: 86,
        intro: 'fragiles', bloques: ['castillo', 'cornisa', 'trampolines_escalada'], final: 'trampolines',
        resumen: 'Ciudadela helada · Cornisas · Cima' },
      { id: '4-5', numero: 5, nombre: 'Avalancha Contrarreloj', semilla: 4848, dificultad: 0.90, ancho: 7.8, factorSalto: 0.95, metaTiempo: 122, tiempoContra: 82,
        esDesafio: true, tipoDesafio: 'reloj', forzarContrarreloj: true, estrellasRequeridas: 8, entorno: 'descenso', trazado: 'ese',
        intro: 'clasico', bloques: ['tobogan_agua', 'cueva', 'cascada', 'fragiles'], final: 'trampolines',
        resumen: '🏆 Desafío contrarreloj · Tobogán helado y cascada' }
    ]
  },
  {
    id: 'volcan',
    numero: 5,
    nombre: 'Caldera Volcánica',
    bioma: 'volcanico',
    descripcion: 'Ceniza oscura, pizarra y ríos incandescentes de magma en la cima final.',
    colorTema: '#ef4444',
    colorFondo: 'linear-gradient(135deg, #7f1d1d, #b91c1c 50%, #111827)',
    hora: 15.85,
    niebla: 0.20,
    fases: [
      { id: '5-1', numero: 1, nombre: 'Gruta de Magma', semilla: 808, dificultad: 0.82, ancho: 8.0, factorSalto: 0.93, metaTiempo: 115, tiempoContra: 74,
        intro: 'descenso', bloques: ['cueva', 'cascada', 'molinos'], final: 'fragiles',
        resumen: 'Gruta volcánica · Cascada de lava · Molinos' },
      { id: '5-2', numero: 2, nombre: 'Murallas de Magma', semilla: 909, dificultad: 0.88, ancho: 7.6, factorSalto: 0.95, metaTiempo: 128, tiempoContra: 82,
        intro: 'pasarela', bloques: ['lago_salto', 'muralla', 'cornisa'], final: 'pasarela',
        resumen: 'Lago lava · Muralla · Cornisas' },
      { id: '5-3', numero: 3, nombre: 'Acantilado de Basalto', semilla: 5555, dificultad: 0.92, ancho: 7.4, factorSalto: 0.97, metaTiempo: 136, tiempoContra: 90,
        intro: 'trampolin', bloques: ['aldea', 'salto_canon', 'fragiles'], final: 'molinos',
        resumen: 'Ciudadela · Cañón lejano · Frágiles' },
      { id: '5-4', numero: 4, nombre: 'Fortaleza Suprema', semilla: 5757, dificultad: 0.96, ancho: 7.2, factorSalto: 0.98, metaTiempo: 152, tiempoContra: 96,
        intro: 'fragiles', bloques: ['castillo', 'cueva', 'cornisa', 'trampolines_canon'], final: 'trampolines',
        resumen: 'Fortaleza de lava · Gruta · Cornisas' },
      { id: '5-5', numero: 5, nombre: 'Corona del Magma', semilla: 5959, dificultad: 0.98, ancho: 7.4, factorSalto: 0.98, metaTiempo: 160, tiempoContra: 102,
        esDesafio: true, tipoDesafio: 'escalada', estrellasRequeridas: 9, entorno: 'islas', trazado: 'herradura',
        intro: 'pasarela', bloques: ['cascada', 'muralla', 'castillo', 'trampolines_escalada'], final: 'trampolines',
        resumen: '👑 Gran Desafío Final · Fortaleza del Magma' }
    ]
  }
];

export function todasLasFases() {
  const lista = [];
  for (const m of MUNDOS) {
    for (const f of m.fases) {
      lista.push({ mundo: m, fase: f });
    }
  }
  return lista;
}

export function obtenerMundo(mundoId) {
  return MUNDOS.find(m => m.id === mundoId) || MUNDOS[0];
}

export function obtenerFase(faseId) {
  for (const m of MUNDOS) {
    const f = m.fases.find(x => x.id === faseId);
    if (f) return { mundo: m, fase: f };
  }
  return { mundo: MUNDOS[0], fase: MUNDOS[0].fases[0] };
}

/**
 * Siguiente fase principal de campaña (salta los desafíos opcionales N-5 para no bloquear el avance entre mundos).
 */
export function siguienteFase(faseId) {
  const todas = todasLasFases();
  const idx = todas.findIndex(item => item.fase.id === faseId);
  if (idx < 0) return null;
  for (let k = idx + 1; k < todas.length; k++) {
    if (!todas[k].fase.esDesafio) return todas[k];
  }
  return null;
}
