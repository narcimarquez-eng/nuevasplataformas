// Sube la rama local `main` a https://github.com/narcimarquez-eng/nuevasplataformas.git usando isomorphic-git.
// No guarda ni imprime el token; lo lee de la variable de entorno GITHUB_TOKEN o GH_TOKEN.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

function cargarIsomorphicGit() {
  const candidatos = [
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../_herramientas/node_modules/isomorphic-git'),
    'isomorphic-git'
  ];
  for (const ruta of candidatos) {
    try {
      const git = require(ruta);
      const http = require(`${ruta}/http/node`);
      return { git, http };
    } catch {}
  }
  throw new Error('No se encontró el paquete isomorphic-git.');
}

async function main() {
  const token = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  if (!token) {
    console.error([
      'Falta el token de GitHub en la variable de entorno GITHUB_TOKEN o GH_TOKEN.',
      '',
      'Cómo subirlo en 2 pasos:',
      '1) Crea un Fine-grained Personal Access Token en GitHub (Settings -> Developer settings -> Personal access tokens)',
      '   con permiso "Contents: Read and write" sobre el repositorio narcimarquez-eng/nuevasplataformas.',
      '2) Ejecuta en PowerShell:',
      '   $env:GITHUB_TOKEN = "TU_TOKEN"',
      '   node scripts/subir-github.mjs'
    ].join('\n'));
    process.exit(1);
  }

  const { git, http } = cargarIsomorphicGit();
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  console.log('Subiendo rama main a origin (narcimarquez-eng/nuevasplataformas)...');
  const resultado = await git.push({
    fs,
    http,
    dir,
    remote: 'origin',
    ref: 'main',
    remoteRef: 'refs/heads/main',
    onAuth: () => ({ username: token })
  });

  if (!resultado.ok) {
    throw new Error(`Push rechazado: ${JSON.stringify(resultado)}`);
  }
  console.log('✔ Subida completada correctamente a https://github.com/narcimarquez-eng/nuevasplataformas');
}

main().catch(err => {
  console.error('Error al subir a GitHub:', err.message || err);
  process.exit(1);
});
