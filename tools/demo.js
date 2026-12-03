#!/usr/bin/env node
'use strict';
// Genera videos de prueba (necesita ffmpeg) para ver el panel funcionando.
//   npm run demo
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const store = require('../lib/store');

try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); }
catch { console.error('No encuentro ffmpeg. Instalalo primero (mirá el README).'); process.exit(1); }

store.ensureDirs();
const revision = path.join(store.DIRS.revision, 'demo');
const crudos = path.join(store.DIRS.crudos, 'demo');
fs.mkdirSync(revision, { recursive: true });
fs.mkdirSync(crudos, { recursive: true });

function clip(file, hue, freq, seconds = 8) {
  if (fs.existsSync(file)) return;
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `testsrc2=size=540x960:rate=30:duration=${seconds}`,
    '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=${seconds}`,
    '-vf', `hue=h=${hue}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file,
  ]);
  console.log('  creado', path.relative(store.ROOT, file));
}

console.log('Generando videos de prueba…');
clip(path.join(revision, 'hook-precio_v1.mp4'), 0, 440);
clip(path.join(revision, 'hook-pregunta_v1.mp4'), 120, 520);
clip(path.join(revision, 'hook-pregunta_v2.mp4'), 200, 520);
fs.writeFileSync(path.join(revision, 'hook-pregunta_v2.json'), JSON.stringify({
  notas: 'Acorté el hook a 2 s, subí el volumen de la voz y cambié los subtítulos a amarillo.',
}, null, 2));
clip(path.join(revision, 'testimonio-cliente_v1.mp4'), 280, 330, 10);
clip(path.join(crudos, 'crudo-01.mp4'), 60, 300, 12);
clip(path.join(crudos, 'crudo-02.mp4'), 160, 350, 12);
console.log('\nListo. Abrí el panel (npm start) y vas a ver los videos en "Para revisar".');
