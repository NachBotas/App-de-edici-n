#!/usr/bin/env node
'use strict';
// Revisa que esté todo instalado:  npm run verificar
const { execFile, exec } = require('child_process');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';

function probar(cmd, args) {
  return new Promise((resolve) => {
    const cb = (err, stdout, stderr) => resolve(err ? null : String(stdout || stderr).trim().split('\n')[0]);
    const opts = { timeout: 30000, windowsHide: true };
    if (IS_WIN) exec([cmd, ...args].join(' '), opts, cb);
    else execFile(cmd, args, opts, cb);
  });
}

const COMO = {
  ffmpeg: IS_MAC ? 'brew install ffmpeg' : IS_WIN ? 'winget install ffmpeg' : 'sudo apt install ffmpeg',
  claude: 'Instalá Claude Code: https://claude.com/claude-code (y después escribí "claude" una vez para iniciar sesión)',
  whisper: IS_MAC ? 'brew install openai-whisper' : 'pip install -U openai-whisper   (antes instalá Python desde python.org, tildando "Add python.exe to PATH")',
};

(async () => {
  const node = process.versions.node;
  const okNode = Number(node.split('.')[0]) >= 18;
  const checks = [
    ['Node.js', okNode ? node : null, 'Instalá Node.js 18 o más nuevo desde https://nodejs.org', true],
    ['ffmpeg', await probar('ffmpeg', ['-version']), COMO.ffmpeg, true],
    ['Claude Code', await probar('claude', ['--version']), COMO.claude, true],
    ['Whisper (subtítulos)', await probar('whisper', ['--help']) ? 'instalado' : null, COMO.whisper, false],
  ];
  console.log('\nRevisando la instalación del panel…\n');
  let falta = false;
  for (const [nombre, version, arreglo, obligatorio] of checks) {
    if (version) console.log(`  ✓ ${nombre}  ${version.slice(0, 60)}`);
    else {
      if (obligatorio) falta = true;
      console.log(`  ✗ ${nombre}${obligatorio ? '' : '  (opcional, solo para transcribir y hacer subtítulos)'}`);
      console.log(`      Cómo instalarlo: ${arreglo}`);
    }
  }
  console.log(falta ? '\nFalta algo obligatorio: instalalo y volvé a correr npm run verificar.\n' : '\nTodo listo. Prendé el panel con: npm start\n');
  process.exitCode = falta ? 1 : 0;
})();
