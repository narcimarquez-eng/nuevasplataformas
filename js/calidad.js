// Perfiles de rendimiento para móvil y ordenador: ajusta sombras, DPR, hierba y vegetación.

export const PERFILES_CALIDAD = {
  baja: {
    id: 'baja',
    nombre: 'Móvil / Ligera',
    calidadEscena: 'baja',
    dprMax: 1.35,
    sombras: false,
    pradera: true,
    pueblosReales: false
  },
  media: {
    id: 'media',
    nombre: 'Equilibrada',
    calidadEscena: 'media',
    dprMax: 1.75,
    sombras: true,
    pradera: true,
    pueblosReales: true
  },
  alta: {
    id: 'alta',
    nombre: 'Alta',
    calidadEscena: 'alta',
    dprMax: 2.0,
    sombras: true,
    pradera: true,
    pueblosReales: true
  }
};

export function calidadPorDefecto() {
  const esMovil = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
    || (typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));
  return esMovil ? 'baja' : 'media';
}

export function aplicarCalidad(calidadId, renderer, escena3d) {
  const perfil = PERFILES_CALIDAD[calidadId] || PERFILES_CALIDAD.media;
  const dpr = Math.min(window.devicePixelRatio || 1, perfil.dprMax);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = perfil.sombras;
  if (escena3d) {
    escena3d.setCalidad(perfil.calidadEscena);
    escena3d.setPueblosReales(perfil.pueblosReales);
    if (escena3d.pradera) escena3d.pradera.setVisible(perfil.pradera);
  }
  return perfil;
}
