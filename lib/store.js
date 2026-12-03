'use strict';
// Almacenamiento del panel: un archivo JSON (data/db.json) + las carpetas de videos.
// Lo usan el servidor (server.js) y las herramientas de la terminal (tools/*.js).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const VIDEOS = path.join(ROOT, 'videos');
const DIRS = {
  crudos: path.join(VIDEOS, 'crudos'),
  revision: path.join(VIDEOS, 'revision'),
  aprobados: path.join(VIDEOS, 'aprobados'),
};
const DATA = path.join(ROOT, 'data');
const ANOTACIONES = path.join(DATA, 'anotaciones');
const DB_FILE = path.join(DATA, 'db.json');
const VIDEO_EXT = /\.(mp4|mov|m4v|webm)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
const ESTADOS = ['para_revisar', 'rehacer', 'aprobado'];

function ensureDirs() {
  for (const d of [...Object.values(DIRS), DATA, ANOTACIONES]) fs.mkdirSync(d, { recursive: true });
}

function load() {
  let raw;
  try {
    raw = fs.readFileSync(DB_FILE, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return { videos: [], estilos: [], pedidos: [], sesiones: [] };
    throw e;
  }
  const db = JSON.parse(raw);
  if (!Array.isArray(db.videos)) db.videos = [];
  if (!Array.isArray(db.estilos)) db.estilos = [];
  if (!Array.isArray(db.pedidos)) db.pedidos = [];
  if (!Array.isArray(db.sesiones)) db.sesiones = [];
  return db;
}

function save(db) {
  ensureDirs();
  const tmp = DB_FILE + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function slugify(s) {
  return String(s)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'video';
}

function humanize(base) {
  const s = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// "hook-precio_v2" -> { base: "hook-precio", n: 2 }.  Sin "_vN" es la versión 1.
function parseName(stem) {
  const m = /^(.*?)(?:[_\- ]v(\d+))?$/i.exec(stem);
  return { base: m[1] || stem, n: m[2] ? parseInt(m[2], 10) : 1 };
}

function walk(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (VIDEO_EXT.test(e.name)) out.push(full);
  }
  return out;
}

function toPosix(p) { return p.split(path.sep).join('/'); }

function readSidecar(file) {
  const json = file.replace(VIDEO_EXT, '.json');
  try { return JSON.parse(fs.readFileSync(json, 'utf8')); } catch { return null; }
}

// Revisa videos/revision y agrega al panel los videos o versiones nuevas.
// Devuelve true si cambió algo.
function sync(db) {
  let changed = false;
  const seen = new Set();
  const files = walk(DIRS.revision).sort();

  for (const full of files) {
    const relRev = toPosix(path.relative(DIRS.revision, full));
    const rel = 'revision/' + relRev;
    const dir = path.posix.dirname(relRev) === '.' ? '' : path.posix.dirname(relRev);
    const stem = path.basename(full).replace(VIDEO_EXT, '');
    const { base, n } = parseName(stem);
    const id = slugify((dir ? dir.replace(/\//g, '__') + '__' : '') + base);
    const proyecto = dir ? dir.split('/')[0] : '';

    let video = db.videos.find((v) => v.id === id);
    if (!video) {
      video = { id, titulo: humanize(base), proyecto, creado: new Date().toISOString(), versiones: [] };
      db.videos.push(video);
      changed = true;
    }
    let ver = video.versiones.find((x) => x.n === n);
    if (!ver) {
      let mtime = new Date();
      try { mtime = fs.statSync(full).mtime; } catch {}
      ver = { n, archivo: rel, creado: mtime.toISOString(), estado: 'para_revisar', comentarios: [] };
      video.versiones.push(ver);
      video.versiones.sort((a, b) => a.n - b.n);
      changed = true;
    } else if (ver.archivo !== rel) {
      ver.archivo = rel;
      changed = true;
    }

    const side = readSidecar(full);
    if (side) {
      if (side.titulo && side.titulo !== video.titulo) { video.titulo = side.titulo; changed = true; }
      if (side.notas !== undefined && side.notas !== ver.notas) { ver.notas = side.notas; changed = true; }
      if (side.pedido && side.pedido !== video.pedido) { video.pedido = side.pedido; changed = true; }
    }
    seen.add(id + '@' + n);
  }

  for (const v of db.videos) {
    for (const ver of v.versiones) {
      const falta = !seen.has(v.id + '@' + ver.n);
      if (!!ver.falta !== falta) {
        if (falta) ver.falta = true; else delete ver.falta;
        changed = true;
      }
    }
  }
  return changed;
}

function latest(video) { return video.versiones[video.versiones.length - 1]; }

function find(db, id, n) {
  const video = db.videos.find((v) => v.id === id);
  if (!video) return {};
  const version = n == null ? latest(video) : video.versiones.find((x) => x.n === Number(n));
  return { video, version };
}

function newId() { return crypto.randomBytes(5).toString('hex'); }

function aprobadoPath(version) {
  return path.join(DIRS.aprobados, version.archivo.replace(/^revision\//, ''));
}

module.exports = {
  ROOT, VIDEOS, DIRS, VIDEO_EXT, IMAGE_EXT, DATA, ANOTACIONES, DB_FILE, ESTADOS,
  ensureDirs, load, save, sync, latest, find, newId, parseName, slugify, aprobadoPath,
};
