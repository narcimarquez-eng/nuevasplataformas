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
      { id: '1-3', numero: 3, nombre: 'Garganta del Río', semilla: 1111, dificultad: 0.44, ancho: 9.5, factorSalto: 0.85, metaTiempo: 95, tiempoContra: 66,
        intro: 'descenso', bloques: ['lago_salto', 'rio', 'fragiles'], final: 'abismo',
        resumen: 'Lago abierto · Río · Quebradizas' },
      { id: '1-4', numero: 4, nombre: 'Cumbre de Valdehondo', semilla: 1414, dificultad: 0.52, ancho: 9.2, factorSalto: 0.88, metaTiempo: 112, tiempoContra: 78,
        intro: 'trampolin', bloques: ['aldea', 'tobogan', 'muro'], final: 'moviles',
        resumen: 'Pueblo escalonado · Tobogán · Muro' },
      { id: '1-5', numero: 5, nombre: 'Gran Ascenso Esmeralda', semilla: 1515, dificultad: 0.62, ancho: 8.8, factorSalto: 0.90, metaTiempo: 124, tiempoContra: 84,
        esDesafio: true, tipoDesafio: 'escalada', estrellasRequeridas: 8, entorno: 'cumbre', trazado: 'espiral',
        intro: 'trampolin', bloques: ['trampolines_escalada', 'muro', 'pasarela', 'moviles'], final: 'trampolines',
        resumen: '🏆 Desafío de mundo · Escalada en espiral (+40 m)' }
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
      { id: '2-1', numero: 1, nombre: 'Hojas Doradas', semilla: 202, dificultad: 0.48, ancho: 9.5, factorSalto: 0.84, metaTiempo: 95, tiempoContra: 64,
        intro: 'fragiles', bloques: ['lago_salto', 'pasarela', 'trampolines_canon'], final: 'abismo',
        resumen: 'Lago otoñal · Pasarela · Muelles' },
      { id: '2-2', numero: 2, nombre: 'Barranco Ámbar', semilla: 303, dificultad: 0.56, ancho: 9.0, factorSalto: 0.87, metaTiempo: 105, tiempoContra: 68,
        intro: 'clasico', bloques: ['moviles', 'tobogan', 'molinos'], final: 'fragiles',
        resumen: 'Móviles · Tobogán · Molinos' },
      { id: '2-3', numero: 3, nombre: 'Salto del Hayedo', semilla: 2222, dificultad: 0.62, ancho: 8.8, factorSalto: 0.90, metaTiempo: 116, tiempoContra: 78,
        intro: 'pilares', bloques: ['aldea', 'bifurcacion', 'muro'], final: 'pasarela',
        resumen: 'Burgo de tejados · Ruta doble · Muro' },
      { id: '2-4', numero: 4, nombre: 'Cresta del Ocaso', semilla: 2424, dificultad: 0.68, ancho: 8.5, factorSalto: 0.92, metaTiempo: 115, tiempoContra: 74,
        intro: 'descenso', bloques: ['tobogan', 'fragiles', 'lago_salto'], final: 'trampolines',
        resumen: 'Tobogán · Lago · Salto final' },
      { id: '2-5', numero: 5, nombre: 'Reloj de Hojarasca', semilla: 2525, dificultad: 0.72, ancho: 8.4, factorSalto: 0.92, metaTiempo: 118, tiempoContra: 78,
        esDesafio: true, tipoDesafio: 'reloj', forzarContrarreloj: true, estrellasRequeridas: 8, entorno: 'canon', trazado: 'ese',
        intro: 'descenso', bloques: ['tobogan', 'fragiles', 'molinos', 'lago_salto'], final: 'pasarela',
        resumen: '🏆 Desafío contrarreloj · Sprint por el cañón' }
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
      { id: '3-2', numero: 2, nombre: 'Oasis Escondido', semilla: 505, dificultad: 0.68, ancho: 8.5, factorSalto: 0.90, metaTiempo: 110, tiempoContra: 70,
        intro: 'pasarela', bloques: ['lago_salto', 'bifurcacion', 'moviles'], final: 'moviles',
        resumen: 'Oasis abierto · Balsas · Móviles' },
      { id: '3-3', numero: 3, nombre: 'Meseta de Arenisca', semilla: 3333, dificultad: 0.74, ancho: 8.2, factorSalto: 0.93, metaTiempo: 115, tiempoContra: 74,
        intro: 'descenso', bloques: ['tobogan', 'trampolines_canon', 'muro'], final: 'trampolines',
        resumen: 'Tobogán · Muelles · Muro' },
      { id: '3-4', numero: 4, nombre: 'Gran Desfiladero', semilla: 3535, dificultad: 0.78, ancho: 8.0, factorSalto: 0.94, metaTiempo: 120, tiempoContra: 78,
        intro: 'fragiles', bloques: ['moviles', 'molinos', 'rio'], final: 'muro',
        resumen: 'Móviles · Molinos · Cañón' },
      { id: '3-5', numero: 5, nombre: 'Aguja del Espejismo', semilla: 3636, dificultad: 0.82, ancho: 8.0, factorSalto: 0.94, metaTiempo: 128, tiempoContra: 86,
        esDesafio: true, tipoDesafio: 'escalada', estrellasRequeridas: 8, entorno: 'canon', trazado: 'zigzag',
        intro: 'pilares', bloques: ['muro', 'trampolines_escalada', 'moviles', 'fragiles'], final: 'trampolines',
        resumen: '🏆 Desafío de mundo · Escalada del desfiladero (+36 m)' }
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
      { id: '4-1', numero: 1, nombre: 'Paso Helado', semilla: 606, dificultad: 0.72, ancho: 8.4, factorSalto: 0.91, metaTiempo: 110, tiempoContra: 70,
        intro: 'clasico', bloques: ['tobogan', 'fragiles', 'lago_salto'], final: 'pasarela',
        resumen: 'Tobogán helado · Témpanos · Frágiles' },
      { id: '4-2', numero: 2, nombre: 'Lago del Glaciar', semilla: 707, dificultad: 0.78, ancho: 8.0, factorSalto: 0.93, metaTiempo: 122, tiempoContra: 80,
        intro: 'pilares', bloques: ['aldea', 'trampolines_canon', 'moviles'], final: 'moviles',
        resumen: 'Puerto glaciar · Muelles · Ascensores' },
      { id: '4-3', numero: 3, nombre: 'Muro de Escarcha', semilla: 4444, dificultad: 0.84, ancho: 7.8, factorSalto: 0.95, metaTiempo: 120, tiempoContra: 78,
        intro: 'trampolin', bloques: ['molinos', 'muro', 'bifurcacion'], final: 'fragiles',
        resumen: 'Molinos · Muro · Doble vía' },
      { id: '4-4', numero: 4, nombre: 'Pico Boreal', semilla: 4646, dificultad: 0.88, ancho: 7.6, factorSalto: 0.96, metaTiempo: 125, tiempoContra: 82,
        intro: 'fragiles', bloques: ['lago_salto', 'tobogan', 'trampolines_escalada'], final: 'trampolines',
        resumen: 'Lago glaciar · Tobogán · Cima' },
      { id: '4-5', numero: 5, nombre: 'Avalancha Contrarreloj', semilla: 4848, dificultad: 0.90, ancho: 7.8, factorSalto: 0.95, metaTiempo: 122, tiempoContra: 82,
        esDesafio: true, tipoDesafio: 'reloj', forzarContrarreloj: true, estrellasRequeridas: 8, entorno: 'descenso', trazado: 'ese',
        intro: 'clasico', bloques: ['tobogan', 'lago_salto', 'fragiles', 'tobogan'], final: 'trampolines',
        resumen: '🏆 Desafío contrarreloj · Descenso glaciar' }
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
      { id: '5-1', numero: 1, nombre: 'Ceniza Ardiente', semilla: 808, dificultad: 0.82, ancho: 8.0, factorSalto: 0.93, metaTiempo: 115, tiempoContra: 74,
        intro: 'descenso', bloques: ['tobogan', 'rio', 'molinos'], final: 'fragiles',
        resumen: 'Tobogán ceniza · Magma · Molinos' },
      { id: '5-2', numero: 2, nombre: 'Puentes de Magma', semilla: 909, dificultad: 0.88, ancho: 7.6, factorSalto: 0.95, metaTiempo: 125, tiempoContra: 80,
        intro: 'pasarela', bloques: ['lago_salto', 'moviles', 'bifurcacion'], final: 'pasarela',
        resumen: 'Lago lava · Móviles · Ruta doble' },
      { id: '5-3', numero: 3, nombre: 'Acantilado de Basalto', semilla: 5555, dificultad: 0.92, ancho: 7.4, factorSalto: 0.97, metaTiempo: 136, tiempoContra: 90,
        intro: 'trampolin', bloques: ['aldea', 'muro', 'fragiles'], final: 'molinos',
        resumen: 'Ciudadela de tejados · Muro · Molinos' },
      { id: '5-4', numero: 4, nombre: 'Cráter Supremo', semilla: 5757, dificultad: 0.96, ancho: 7.2, factorSalto: 0.98, metaTiempo: 145, tiempoContra: 92,
        intro: 'fragiles', bloques: ['tobogan', 'molinos', 'lago_salto', 'trampolines_canon'], final: 'trampolines',
        resumen: 'Cráter supremo · Prueba total' },
      { id: '5-5', numero: 5, nombre: 'Corona del Magma', semilla: 5959, dificultad: 0.98, ancho: 7.4, factorSalto: 0.98, metaTiempo: 152, tiempoContra: 98,
        esDesafio: true, tipoDesafio: 'escalada', estrellasRequeridas: 9, entorno: 'islas', trazado: 'herradura',
        intro: 'pasarela', bloques: ['lago_salto', 'muro', 'molinos', 'moviles', 'trampolines_escalada'], final: 'trampolines',
        resumen: '👑 Gran Desafío Final · Islas y escalada de lava' }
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
