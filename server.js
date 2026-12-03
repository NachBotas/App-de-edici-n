#!/usr/bin/env node
'use strict';
// Servidor local del panel de edición. Sin dependencias: solo hace falta Node.js.
//   node server.js      -> abre http://localhost:4321

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const store = require('./lib/store');
const claude = require('./lib/claude');

const PORT = Number(process.env.PORT) || 4321;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
};

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req, limit = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Pedido demasiado grande'), { status: 413 })); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('JSON inválido'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

// Devuelve la ruta dentro de `base` o null si intenta salir de ahí.
function safeJoin(base, rel) {
  const full = path.resolve(base, '.' + path.posix.normalize('/' + rel));
  return full === base || full.startsWith(base + path.sep) ? full : null;
}

function serveFile(req, res, file, cache = 'no-cache') {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('No encontrado'); }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      let start = m && m[1] ? parseInt(m[1], 10) : 0;
      let end = m && m[2] ? parseInt(m[2], 10) : st.size - 1;
      if (m && !m[1] && m[2]) { start = Math.max(0, st.size - parseInt(m[2], 10)); end = st.size - 1; }
      if (start >= st.size || end >= st.size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }
      res.writeHead(206, {
        'Content-Type': type,
        'Content-Length': end - start + 1,
        'Content-Range': `bytes ${start}-${end}/${st.size}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': cache,
      });
      fs.createReadStream(file, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': cache });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    }
  });
}

function loadSynced() {
  const db = store.load();
  if (store.sync(db)) store.save(db);
  return db;
}

function httpError(status, message) { return Object.assign(new Error(message), { status }); }

function getVersion(db, id, n) {
  const { video, version } = store.find(db, id, n);
  if (!video || !version) throw httpError(404, 'Video o versión no encontrada');
  return { video, version };
}

function saveImage(dataUrl, cid) {
  const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(dataUrl || '');
  if (!m) return null;
  const ext = m[1] === 'png' ? 'png' : 'jpg';
  const name = `${cid}.${ext}`;
  fs.writeFileSync(path.join(store.ANOTACIONES, name), Buffer.from(m[2], 'base64'));
  return 'anotaciones/' + name;
}

function removeImage(rel) {
  if (!rel) return;
  const full = safeJoin(store.DATA, rel);
  if (full) fs.rm(full, { force: true }, () => {});
}

function cleanNumber(x) {
  const n = Number(x);
  return x === null || x === undefined || x === '' || !Number.isFinite(n) ? null : Math.round(n * 1000) / 1000;
}


// ── explorador de carpetas (solo local) ──
function isInside(base, file) {
  const b = path.resolve(base);
  const f = path.resolve(file);
  return f === b || f.startsWith(b.endsWith(path.sep) ? b : b + path.sep);
}

function listDir(p) {
  const dir = path.resolve(p || os.homedir());
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch (e) { throw httpError(e.code === 'ENOENT' ? 404 : 403, 'No puedo abrir esa carpeta: ' + dir); }
  const dirs = [];
  const videos = [];
  const imagenes = [];
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) dirs.push(e.name);
    else if (store.VIDEO_EXT.test(e.name)) {
      let size = 0;
      try { size = fs.statSync(path.join(dir, e.name)).size; } catch {}
      videos.push({ nombre: e.name, ruta: path.join(dir, e.name), size });
    } else if (store.IMAGE_EXT.test(e.name)) imagenes.push({ nombre: e.name, ruta: path.join(dir, e.name) });
  }
  const byName = (a, b) => (a.nombre || a).localeCompare(b.nombre || b, 'es', { numeric: true });
  dirs.sort(byName); videos.sort(byName); imagenes.sort(byName);
  const parent = path.dirname(dir) !== dir ? path.dirname(dir) : null;
  const home = os.homedir();
  const atajos = [
    ['Inicio', home],
    ['Escritorio', path.join(home, 'Desktop')],
    ['Descargas', path.join(home, 'Downloads')],
    ['Películas', path.join(home, 'Movies')],
    ['Videos', path.join(home, 'Videos')],
    ['Crudos del panel', store.DIRS.crudos],
  ].filter(([, d]) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } })
    .map(([nombre, ruta]) => ({ nombre, ruta }));
  return { path: dir, parent, dirs, videos, imagenes, atajos };
}

function isDir(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }

function allowedFile(db, file) {
  const roots = [...db.estilos.map((e) => e.carpeta), ...db.pedidos.map((p) => p.carpeta)];
  return roots.some((r) => r && isInside(r, file));
}

async function apiExtra(req, res, parts, url) {
  const method = req.method;

  // GET /api/fs?path=...
  if (parts[0] === 'fs' && parts.length === 1 && method === 'GET') {
    return json(res, 200, listDir(url.searchParams.get('path')));
  }
  // GET /api/fs/file?path=...  (solo archivos dentro de carpetas de estilos o pedidos)
  if (parts[0] === 'fs' && parts[1] === 'file' && method === 'GET') {
    const file = path.resolve(url.searchParams.get('path') || '');
    if (!allowedFile(store.load(), file)) throw httpError(403, 'Archivo fuera de las carpetas elegidas');
    serveFile(req, res, file, 'max-age=300');
    return true;
  }

  // Estilos (carpetas de referencias)
  if (parts[0] === 'estilos') {
    const db = store.load();
    if (parts.length === 1 && method === 'POST') {
      const body = await readBody(req);
      const nombre = String(body.nombre || '').trim();
      const carpeta = body.carpeta ? path.resolve(String(body.carpeta)) : '';
      if (!nombre) throw httpError(400, 'Ponele un nombre al estilo');
      if (!carpeta || !isDir(carpeta)) throw httpError(400, 'Elegí una carpeta de referencias que exista');
      const e = { id: store.newId(), nombre, carpeta, descripcion: String(body.descripcion || '').trim(), creado: new Date().toISOString() };
      db.estilos.push(e);
      store.save(db);
      return json(res, 201, e);
    }
    const e = db.estilos.find((x) => x.id === parts[1]);
    if (!e) throw httpError(404, 'Estilo no encontrado');
    if (method === 'PATCH') {
      const body = await readBody(req);
      if (typeof body.nombre === 'string' && body.nombre.trim()) e.nombre = body.nombre.trim();
      if (typeof body.descripcion === 'string') e.descripcion = body.descripcion.trim();
      if (typeof body.carpeta === 'string') {
        const c = path.resolve(body.carpeta);
        if (!isDir(c)) throw httpError(400, 'Esa carpeta no existe');
        e.carpeta = c;
      }
      store.save(db);
      return json(res, 200, e);
    }
    if (method === 'DELETE') {
      db.estilos = db.estilos.filter((x) => x !== e);
      store.save(db);
      return json(res, 200, { ok: true });
    }
  }

  // Pedidos de edición
  if (parts[0] === 'pedidos') {
    const db = store.load();
    if (parts.length === 1 && method === 'POST') {
      const body = await readBody(req);
      const carpeta = body.carpeta ? path.resolve(String(body.carpeta)) : '';
      if (!carpeta || !isDir(carpeta)) throw httpError(400, 'Elegí la carpeta donde están los videos');
      const disponibles = listDir(carpeta).videos.map((v) => v.nombre);
      const archivos = Array.isArray(body.archivos) ? body.archivos.filter((a) => disponibles.includes(a)) : [];
      if (!archivos.length) throw httpError(400, 'Elegí al menos un video');
      const estilo = body.estiloId ? db.estilos.find((x) => x.id === body.estiloId) : null;
      if (body.estiloId && !estilo) throw httpError(400, 'Ese estilo ya no existe');
      const proyecto = store.slugify(body.proyecto || path.basename(carpeta));
      const p = {
        id: store.newId(),
        creado: new Date().toISOString(),
        carpeta,
        archivos,
        modo: archivos.length === disponibles.length && archivos.length > 1 ? 'lote' : 'individual',
        estiloId: estilo ? estilo.id : null,
        proyecto,
        instrucciones: String(body.instrucciones || '').trim(),
        estado: 'pendiente',
      };
      db.pedidos.push(p);
      store.save(db);
      return json(res, 201, p);
    }
    const p = db.pedidos.find((x) => x.id === parts[1]);
    if (!p) throw httpError(404, 'Pedido no encontrado');
    if (method === 'PATCH') {
      const body = await readBody(req);
      if (['pendiente', 'en_proceso', 'hecho'].includes(body.estado)) { p.estado = body.estado; p.actualizado = new Date().toISOString(); }
      store.save(db);
      return json(res, 200, p);
    }
    if (method === 'DELETE') {
      db.pedidos = db.pedidos.filter((x) => x !== p);
      store.save(db);
      return json(res, 200, { ok: true });
    }
  }
  return false;
}

async function apiClaude(req, res, parts) {
  // GET /api/claude  -> ¿está instalado?, sesiones y trabajo actual
  if (parts.length === 1 && req.method === 'GET') {
    const det = await claude.detectar();
    const db = store.load();
    return json(res, 200, { ...det, sesiones: det.disponible ? claude.listarSesiones(db) : [], trabajo: claude.estadoTrabajo() });
  }
  // POST /api/claude/correr  { tarea, sesion, nombre, mensaje }
  if (parts[1] === 'correr' && req.method === 'POST') {
    const body = await readBody(req);
    if (!['pedidos', 'correcciones', 'todo'].includes(body.tarea)) throw httpError(400, 'Tarea inválida');
    return json(res, 202, await claude.correr(body));
  }
  // POST /api/claude/frenar
  if (parts[1] === 'frenar' && req.method === 'POST') return json(res, 200, claude.frenar());
  throw httpError(404, 'Ruta no encontrada');
}

async function api(req, res, parts, url) {
  if (parts[0] === 'claude') return apiClaude(req, res, parts);
  // POST /api/apagar  -> apaga el panel (botón "Apagar")
  if (parts[0] === 'apagar' && req.method === 'POST') {
    claude.frenar();
    json(res, 200, { ok: true });
    setTimeout(() => process.exit(0), 300);
    return;
  }
  if (['fs', 'estilos', 'pedidos'].includes(parts[0])) {
    const handled = await apiExtra(req, res, parts, url);
    if (handled !== false) return;
    throw httpError(404, 'Ruta no encontrada');
  }

  // parts: ['videos', id, 'versiones', n, ...]
  const method = req.method;

  if (parts.length === 1 && parts[0] === 'videos' && method === 'GET') {
    return json(res, 200, loadSynced());
  }

  if (parts[0] !== 'videos' || parts[2] !== 'versiones' || !parts[1] || !parts[3]) throw httpError(404, 'Ruta no encontrada');
  const id = decodeURIComponent(parts[1]);
  const n = Number(parts[3]);

  // POST /api/videos/:id/versiones/:n/estado  { estado, nota? }
  if (parts[4] === 'estado' && parts.length === 5 && method === 'POST') {
    const body = await readBody(req);
    if (!store.ESTADOS.includes(body.estado)) throw httpError(400, 'Estado inválido');
    const db = loadSynced();
    const { version } = getVersion(db, id, n);
    version.estado = body.estado;
    version.estadoCambiado = new Date().toISOString();
    const nota = typeof body.nota === 'string' ? body.nota.trim() : '';
    if (nota) {
      version.comentarios.push({
        id: store.newId(), t: null, tFin: null, texto: nota, veredicto: body.estado === 'rehacer' ? 'mal' : null,
        dibujo: [], imagen: null, resuelto: false, autor: 'Vos', creado: new Date().toISOString(),
      });
    }
    const src = path.join(store.VIDEOS, version.archivo);
    const dest = store.aprobadoPath(version);
    if (body.estado === 'aprobado') {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      try { fs.copyFileSync(src, dest); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    } else {
      fs.rmSync(dest, { force: true });
    }
    store.save(db);
    return json(res, 200, version);
  }

  // POST /api/videos/:id/versiones/:n/comentarios
  if (parts[4] === 'comentarios' && parts.length === 5 && method === 'POST') {
    const body = await readBody(req);
    const db = loadSynced();
    const { version } = getVersion(db, id, n);
    const cid = store.newId();
    let t = cleanNumber(body.t);
    let tFin = cleanNumber(body.tFin);
    if (t != null && tFin != null && tFin < t) [t, tFin] = [tFin, t];
    if (tFin != null && t != null && tFin === t) tFin = null;
    const c = {
      id: cid,
      t,
      tFin,
      texto: String(body.texto || '').trim(),
      veredicto: ['bien', 'mal'].includes(body.veredicto) ? body.veredicto : null,
      dibujo: Array.isArray(body.dibujo) ? body.dibujo.slice(0, 200) : [],
      imagen: saveImage(body.imagen, cid),
      resuelto: false,
      autor: 'Vos',
      creado: new Date().toISOString(),
    };
    if (!c.texto && !c.dibujo.length && !c.veredicto) throw httpError(400, 'El comentario está vacío');
    version.comentarios.push(c);
    store.save(db);
    return json(res, 201, c);
  }

  // PATCH / DELETE /api/videos/:id/versiones/:n/comentarios/:cid
  if (parts[4] === 'comentarios' && parts[5] && parts.length === 6) {
    const db = loadSynced();
    const { version } = getVersion(db, id, n);
    const idx = version.comentarios.findIndex((c) => c.id === parts[5]);
    if (idx < 0) throw httpError(404, 'Comentario no encontrado');
    const c = version.comentarios[idx];
    if (method === 'DELETE') {
      version.comentarios.splice(idx, 1);
      removeImage(c.imagen);
      store.save(db);
      return json(res, 200, { ok: true });
    }
    if (method === 'PATCH') {
      const body = await readBody(req);
      if (typeof body.texto === 'string') c.texto = body.texto.trim();
      if (typeof body.resuelto === 'boolean') c.resuelto = body.resuelto;
      if (body.veredicto === null || ['bien', 'mal'].includes(body.veredicto)) c.veredicto = body.veredicto;
      store.save(db);
      return json(res, 200, c);
    }
  }

  throw httpError(404, 'Ruta no encontrada');
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith('/api/')) {
      const parts = url.pathname.slice(5).split('/').filter(Boolean);
      return await api(req, res, parts, url);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }

    if (pathname.startsWith('/media/')) {
      const file = safeJoin(store.VIDEOS, pathname.slice('/media/'.length));
      if (!file) { res.writeHead(403); return res.end(); }
      return serveFile(req, res, file);
    }
    if (pathname.startsWith('/anotaciones/')) {
      const file = safeJoin(store.ANOTACIONES, pathname.slice('/anotaciones/'.length));
      if (!file) { res.writeHead(403); return res.end(); }
      return serveFile(req, res, file, 'max-age=86400');
    }
    const file = safeJoin(PUBLIC, pathname === '/' ? 'index.html' : pathname);
    if (!file) { res.writeHead(403); return res.end(); }
    return serveFile(req, res, file);
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    if (!res.headersSent) json(res, status, { error: err instanceof SyntaxError ? 'data/db.json tiene un error de formato: ' + err.message : err.message });
    else res.end();
  }
});

// Con --abrir (lo usan los archivos "ABRIR PANEL") se abre el navegador solo.
const ABRIR = process.argv.includes('--abrir');
const URL_PANEL = `http://localhost:${PORT}`;
function abrirNavegador() {
  const cmd = process.platform === 'darwin' ? `open "${URL_PANEL}"`
    : process.platform === 'win32' ? `start "" "${URL_PANEL}"`
      : `xdg-open "${URL_PANEL}"`;
  require('child_process').exec(cmd, () => {});
}

server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`\n  El panel ya estaba abierto en otra ventana → ${URL_PANEL}\n`);
  if (ABRIR) abrirNavegador();
  setTimeout(() => process.exit(0), 800);
});

store.ensureDirs();
server.listen(PORT, HOST, () => {
  const where = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log(`\n  Panel de edición listo → http://${where === '127.0.0.1' ? 'localhost' : where}:${PORT}\n`);
  console.log(`  Videos para revisar:  ${path.relative(process.cwd(), store.DIRS.revision) || '.'}`);
  console.log(`  Aprobados se copian a: ${path.relative(process.cwd(), store.DIRS.aprobados) || '.'}\n`);
  if (ABRIR) {
    console.log('  No cierres esta ventana mientras uses el panel.\n');
    abrirNavegador();
  }
});
