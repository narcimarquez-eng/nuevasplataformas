# Nuevas Plataformas 3D

Juego de plataformas en 3D en español para **ordenador y móvil (en horizontal)**, construido con **Three.js 0.186.1** (ESM puro sin compilación) sobre el generador de niveles y escenarios de [Mundos-](https://github.com/narcimarquez-eng/Mundos-) (`vendor/mundos/`).

## Características principales

- **5 mundos y 20 fases variadas** con dificultad gradual y semillas fijas verificadas:
  1. **Valle Verde** (Prado)
  2. **Bosques de Otoño**
  3. **Cañones del Desierto**
  4. **Cumbres Nevadas**
  5. **Caldera Volcánica**
- **Pruebas y obstáculos variados**: escalones, grietas, pilares de roca, muros con repisas, abismos, ríos de cañón, pozas, **pasarelas rotas**, **trampolines/muelles**, **plataformas móviles** (laterales y ascensores), **plataformas quebradizas**, **rutas bifurcadas** (vía segura y vía bonus) y **descensos escalonados**.
- **Física calibrada** a `Escenario.SALTO`: carrera con inercia, salto de altura variable, *coyote time*, *jump buffer*, cámara orbital anticolisión y reaparición automática en puntos de control.
- **5 personajes elegibles**:
  - **Brincón · Mascota** (diseño procedural estilizado con tejidos y cuero PBR CC0 de Poly Haven y bufanda articulada).
  - **4 aldeanos optimizados (`.glb`)** procedentes de [Armaduras-glb](https://github.com/narcimarquez-eng/Armaduras-glb): Sofía (Deporte), Álex (Urbano), Hugo (Invierno) y Lucía (Verano).
- **Progreso, medallas y sonido**: monedas, cronómetro, sistema de 3 estrellas guardado en `localStorage`, modo libre opcional, audio procedural Web Audio API y ajuste de calidad gráfica.
- **Publicable directamente en GitHub Pages**: basta activar **Pages → Deploy from a branch (`main` / `/ (root)`)**, sin paso de compilación.

## Controles

- **Ordenador**: `WASD` o flechas para moverse, `Espacio` para saltar, ratón o `Q`/`E` para girar la cámara, `1–5` para cambiar de personaje, `R` para volver al último control, `Esc`/`P` para pausar. Compatible también con mando (`Gamepad`).
- **Móvil (horizontal)**: joystick táctil izquierdo, botón grande de salto a la derecha y arrastre en pantalla para rotar la cámara.

## Cómo ejecutarlo en local

### Opción rápida en Windows
Haz doble clic en `abrir-juego.bat`.

### Desde terminal con Node.js
```bash
node scripts/servidor.mjs
```
Después abre `http://127.0.0.1:4173/` en tu navegador.

## Pruebas automáticas

```bash
node --test test/fisica-plataformas.test.mjs
```

Las pruebas comprueban que las 20 fases oficiales son jugables y variadas, validan todas las mecánicas de salto/trampolines/móviles/frágiles y simulan físicamente la superación de obstáculos a 60 Hz.
