'use strict';
// Lanza Claude Code desde el panel (modo automático, sin API: usa el plan de Claude del usuario)
// y lista las sesiones de Claude Code de esta carpeta para poder continuar una.

const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const store = require('./store');

const IS_WIN = process.platform === 'win32';
const BIN = process.env.CLAUDE_BIN || 'claude';
const PERMISOS_FILE = path.join(store.ROOT, 'config', 'permisos-claude.json');
const PERMISOS_DEFAULT = [
  'Read', 'Write', 'Edit', 'Glob', 'Grep',
  'Bash(ffmpeg:*)', 'Bash(ffprobe:*)', 'Bash(mkdir:*)', 'Bash(ls:*)',
  'Bash(npm run pendientes:*)', 'Bash(npm run pedido:*)',
];

// ── ¿Está instalado Claude Code? ──
let deteccion = { t: 0, val: null };
function quoteWin(a) {
  return /[\s"()&|<>^,*]/.test(a) ? `"${String(a).replace(/"/g, '""')}"` : a;
}
function detectar() {
  const vigencia = deteccion.val && deteccion.val.disponible ? 120000 : 15000;
  if (deteccion.val && Date.now() - deteccion.t < vigencia) return Promise.resolve(deteccion.val);
  return new Promise((resolve) => {
    const cb = (err, stdout) => {
      const val = err
        ? { disponible: false, version: null }
        : { disponible: true, version: String(stdout).trim().split('\n')[0] };
      deteccion = { t: Date.now(), val };
      resolve(val);
    };
    const opts = { timeout: 20000, windowsHide: true };
    if (IS_WIN) require('child_process').exec(`${quoteWin(BIN)} --version`, opts, cb);
    else execFile(BIN, ['--version'], opts, cb);
  });
}

// ── Sesiones de Claude Code de esta carpeta ──
function carpetaSesiones() {
  const base = path.join(os.homedir(), '.claude', 'projects');
  const enc = store.ROOT.replace(/[^a-zA-Z0-9]/g, '-');
  const directo = path.join(base, enc);
  if (fs.existsSync(directo)) return directo;
  try {
    const hit = fs.readdirSync(base).find((d) => d.toLowerCase() === enc.toLowerCase());
    return hit ? path.join(base, hit) : null;
  } catch { return null; }
}

function leerInicio(file, bytes = 262144) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n).toString('utf8');
  } finally { fs.closeSync(fd); }
}

function tituloDeSesion(file) {
  let titulo = '';
  let titulado = '';
  for (const line of leerInicio(file).split('\n')) {
    if (!line.startsWith('{')) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    if ((d.type === 'custom-title' || d.type === 'summary') && (d.customTitle || d.title || d.summary)) {
      titulado = d.customTitle || d.title || d.summary;
    }
    if (!titulo && d.type === 'user' && d.message && typeof d.message.content === 'string') {
      const c = d.message.content.trim();
      if (c && !c.startsWith('<')) titulo = c;
    }
  }
  const t = (titulado || titulo).replace(/\s+/g, ' ');
  return t.length > 70 ? t.slice(0, 68) + '…' : t;
}

let cacheSesiones = { t: 0, val: [] };
function listarSesiones(db) {
  if (Date.now() - cacheSesiones.t > 8000) {
    const dir = carpetaSesiones();
    const out = [];
    if (dir) {
      let files = [];
      try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')); } catch {}
      for (const f of files) {
        try {
          const full = path.join(dir, f);
          const st = fs.statSync(full);
          if (st.size < 200) continue;
          out.push({ id: f.replace(/\.jsonl$/, ''), file: full, actualizado: st.mtime.toISOString() });
        } catch {}
      }
    }
    out.sort((a, b) => b.actualizado.localeCompare(a.actualizado));
    cacheSesiones = { t: Date.now(), val: out.slice(0, 40) };
  }
  const propias = new Map((db.sesiones || []).map((s) => [s.id, s]));
  const lista = cacheSesiones.val.map((s) => {
    const p = propias.get(s.id);
    let nombre = p && p.nombre;
    if (!nombre) { try { nombre = tituloDeSesion(s.file); } catch {} }
    return { id: s.id, nombre: nombre || 'Sesión sin título', actualizado: s.actualizado, delPanel: !!p };
  });
  // Sesiones del panel que todavía no aparecen en disco (recién creadas)
  for (const p of propias.values()) {
    if (!lista.some((s) => s.id === p.id)) lista.unshift({ id: p.id, nombre: p.nombre, actualizado: p.usado || p.creado, delPanel: true });
  }
  return lista;
}

// ── Correr Claude ──
const PROMPTS = {
  pedidos: 'Hacé los pedidos pendientes del panel (corré `npm run pendientes`). Solo los pedidos nuevos: las correcciones NO, esas te las mando aparte.',
  correcciones: 'Corregí los videos que marqué con "Hacer de nuevo" en el panel (corré `npm run pendientes`). Solo las correcciones: los pedidos nuevos NO, esos te los mando aparte.',
  todo: 'Hacé los pedidos pendientes y las correcciones del panel (corré `npm run pendientes`).',
};

function armarPrompt(tarea, mensaje) {
  return [
    PROMPTS[tarea] || PROMPTS.todo,
    mensaje ? `Además, tené en cuenta esto: ${mensaje}` : '',
    'Te estoy hablando desde el panel de edición en modo automático: no puedo contestarte preguntas mientras trabajás.',
    'Seguí las instrucciones de CLAUDE.md. Si algo es ambiguo, elegí lo más razonable y explicalo en las "notas" del .json del video.',
    'Al final, resumime en dos o tres líneas qué hiciste.',
  ].filter(Boolean).join('\n\n');
}

function permisos() {
  try {
    const p = JSON.parse(fs.readFileSync(PERMISOS_FILE, 'utf8'));
    if (Array.isArray(p.permitidos) && p.permitidos.length) return p.permitidos.map(String);
  } catch {}
  return PERMISOS_DEFAULT;
}

function carpetasExtra(db) {
  const dirs = new Set();
  for (const e of db.estilos || []) dirs.add(e.carpeta);
  for (const p of db.pedidos || []) if (p.estado !== 'hecho') dirs.add(p.carpeta);
  return [...dirs].filter((d) => {
    if (!d || d === store.ROOT || d.startsWith(store.ROOT + path.sep)) return false;
    try { return fs.statSync(d).isDirectory(); } catch { return false; }
  });
}

function base(p) { return p ? path.basename(String(p)) : ''; }
function corto(s, n = 110) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

function describir(b) {
  const i = b.input || {};
  switch (b.name) {
    case 'Bash': return i.description ? corto(i.description) : 'Ejecutando: ' + corto(i.command, 90);
    case 'Read': return 'Mirando ' + base(i.file_path);
    case 'Write': return 'Guardando ' + base(i.file_path);
    case 'Edit': case 'MultiEdit': return 'Editando ' + base(i.file_path);
    case 'Glob': case 'Grep': return 'Buscando archivos';
    case 'TodoWrite': case 'TaskCreate': case 'TaskUpdate': return null;
    default: return 'Usando ' + b.name;
  }
}

let trabajo = null;
let proceso = null;

function log(tipo, texto) {
  if (!trabajo || !texto) return;
  trabajo.log.push({ t: new Date().toISOString(), tipo, texto: corto(texto, 600) });
  if (trabajo.log.length > 300) trabajo.log.splice(0, trabajo.log.length - 300);
}

function registrarSesion(id, nombre) {
  const db = store.load();
  db.sesiones = db.sesiones || [];
  const ahora = new Date().toISOString();
  const s = db.sesiones.find((x) => x.id === id);
  if (s) s.usado = ahora;
  else db.sesiones.push({ id, nombre, creado: ahora, usado: ahora });
  store.save(db);
  cacheSesiones.t = 0;
}

function procesarEvento(d, nombreSesion) {
  if (d.type === 'system' && d.subtype === 'init' && d.session_id) {
    if (trabajo.sesionId !== d.session_id) {
      trabajo.sesionId = d.session_id;
      try { registrarSesion(d.session_id, nombreSesion); } catch {}
    }
  } else if (d.type === 'assistant' && d.message && Array.isArray(d.message.content)) {
    for (const b of d.message.content) {
      if (b.type === 'text' && b.text && b.text.trim()) log('texto', b.text.trim());
      else if (b.type === 'tool_use') log('accion', describir(b));
    }
  } else if (d.type === 'user' && d.message && Array.isArray(d.message.content)) {
    for (const b of d.message.content) {
      if (b.type === 'tool_result' && b.is_error) {
        const txt = typeof b.content === 'string' ? b.content : JSON.stringify(b.content);
        if (/permission|permiso|not allowed|haven't granted/i.test(txt)) log('aviso', 'Claude quiso hacer algo que no tiene permitido y lo salteó.');
      }
    }
  } else if (d.type === 'result') {
    trabajo.resultado = d.result || '';
    // El resumen final ya viene como último mensaje: no mostrarlo dos veces.
    const ult = trabajo.log[trabajo.log.length - 1];
    if (ult && ult.tipo === 'texto' && trabajo.resultado.replace(/\s+/g, ' ').startsWith(ult.texto.replace(/…$/, '').slice(0, 80))) trabajo.log.pop();
    if (d.is_error || (d.subtype && d.subtype !== 'success')) trabajo.error = corto(d.result || d.subtype, 400);
  }
}

async function correr({ tarea, sesion, nombre, mensaje }) {
  if (trabajo && trabajo.estado === 'corriendo') throw Object.assign(new Error('Claude ya está trabajando. Esperá a que termine o frenalo.'), { status: 409 });
  const det = await detectar();
  if (!det.disponible) throw Object.assign(new Error('No encuentro Claude Code en esta compu. Instalalo y volvé a intentar.'), { status: 400 });

  const db = store.load();
  const reanudar = sesion && sesion !== 'nueva' ? String(sesion) : null;
  if (reanudar && !/^[a-zA-Z0-9-]+$/.test(reanudar)) throw Object.assign(new Error('Sesión inválida'), { status: 400 });
  const fecha = new Date().toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const etiqueta = { pedidos: 'pedidos', correcciones: 'correcciones', todo: 'pedidos y correcciones' }[tarea] || 'panel';
  const nombreSesion = String(nombre || '').trim().slice(0, 80) || `Panel · ${etiqueta} · ${fecha}`;

  const args = [
    '-p', '--output-format', 'stream-json', '--verbose',
    '--permission-mode', 'acceptEdits',
    '--allowedTools', permisos().join(','),
  ];
  for (const d of carpetasExtra(db)) args.push('--add-dir', d);
  if (reanudar) args.push('--resume', reanudar);
  else args.push('--name', nombreSesion);

  trabajo = {
    id: store.newId(), tarea, estado: 'corriendo', inicio: new Date().toISOString(), fin: null,
    sesionId: reanudar, sesionNombre: reanudar ? (db.sesiones || []).find((s) => s.id === reanudar)?.nombre || null : nombreSesion,
    log: [], resultado: null, error: null,
  };
  log('accion', reanudar ? 'Retomando la sesión elegida…' : 'Abriendo una sesión nueva de Claude…');

  const opts = { cwd: store.ROOT, windowsHide: true, env: process.env };
  // En Windows "claude" suele ser un .cmd: hay que pasar por la consola con los argumentos entre comillas.
  const child = IS_WIN
    ? spawn([BIN, ...args].map(quoteWin).join(' '), { ...opts, shell: true })
    : spawn(BIN, args, opts);
  proceso = child;
  const job = trabajo;
  let buf = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('{')) continue;
      try { if (trabajo === job) procesarEvento(JSON.parse(line), nombreSesion); } catch {}
    }
  });
  child.stderr.on('data', (c) => { stderr = (stderr + c.toString('utf8')).slice(-3000); });
  child.on('error', (e) => {
    job.estado = 'error';
    job.error = e.code === 'ENOENT' ? 'No encuentro Claude Code en esta compu.' : e.message;
    job.fin = new Date().toISOString();
    deteccion.t = 0;
  });
  child.on('close', (code) => {
    if (proceso === child) proceso = null;
    if (job.estado !== 'corriendo') return;
    job.fin = new Date().toISOString();
    if (code === 0 && !job.error) job.estado = 'terminado';
    else {
      job.estado = 'error';
      if (!job.error) job.error = corto(stderr.trim().split('\n').slice(-3).join(' ') || `Claude terminó con un error (código ${code}).`, 400);
    }
  });
  child.stdin.on('error', () => {});
  child.stdin.end(armarPrompt(tarea, String(mensaje || '').trim()));
  return trabajo;
}

function frenar() {
  if (!trabajo || trabajo.estado !== 'corriendo' || !proceso) return trabajo;
  const pid = proceso.pid;
  if (IS_WIN) execFile('taskkill', ['/pid', String(pid), '/T', '/F'], () => {});
  else proceso.kill('SIGTERM');
  trabajo.estado = 'frenado';
  trabajo.fin = new Date().toISOString();
  log('aviso', 'Lo frenaste. Lo que ya estaba exportado queda en Revisión.');
  return trabajo;
}

function estadoTrabajo() { return trabajo; }

module.exports = { detectar, listarSesiones, correr, frenar, estadoTrabajo };
