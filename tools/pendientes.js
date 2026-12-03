#!/usr/bin/env node
'use strict';
// Lista lo que Claude tiene que hacer: pedidos nuevos y videos marcados "Hacer de nuevo".
//   npm run pendientes            -> resumen legible
//   npm run pendientes -- --json  -> lo mismo en JSON

const fs = require('fs');
const path = require('path');
const store = require('../lib/store');

const db = store.load();
if (store.sync(db)) store.save(db);

function fmt(t) {
  if (t == null) return 'General';
  const m = Math.floor(t / 60);
  return `${String(m).padStart(2, '0')}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
}

function contar(dir) {
  try {
    const files = fs.readdirSync(dir);
    return { videos: files.filter((f) => store.VIDEO_EXT.test(f)).length, imagenes: files.filter((f) => store.IMAGE_EXT.test(f)).length };
  } catch { return null; }
}

function infoEstilo(id) {
  const e = db.estilos.find((x) => x.id === id);
  if (!e) return null;
  const analisis = path.join(store.DATA, 'estilos', e.id + '.md');
  return { ...e, contenido: contar(e.carpeta), analisis, analisisExiste: fs.existsSync(analisis) };
}

const pedidos = db.pedidos
  .filter((p) => p.estado !== 'hecho')
  .sort((a, b) => a.creado.localeCompare(b.creado))
  .map((p) => ({
    ...p,
    rutas: p.archivos.map((a) => path.join(p.carpeta, a)),
    estilo: infoEstilo(p.estiloId),
    salida: path.join(store.DIRS.revision, p.proyecto),
  }));

const correcciones = db.videos
  .filter((v) => v.versiones.length && store.latest(v).estado === 'rehacer')
  .map((v) => {
    const ver = store.latest(v);
    const ext = path.extname(ver.archivo);
    const dir = path.posix.dirname(ver.archivo);
    const base = path.basename(ver.archivo, ext).replace(/[_\- ]v\d+$/i, '');
    const pedido = db.pedidos.find((p) => p.id === v.pedido);
    return {
      id: v.id,
      titulo: v.titulo,
      version: ver.n,
      archivo: path.join(store.VIDEOS, ver.archivo),
      entregarComo: path.join(store.VIDEOS, dir, `${base}_v${ver.n + 1}${ext || '.mp4'}`),
      estilo: pedido ? infoEstilo(pedido.estiloId) : null,
      comentarios: ver.comentarios
        .filter((c) => !c.resuelto)
        .sort((a, b) => (a.t ?? -1) - (b.t ?? -1))
        .map((c) => ({
          desde: c.t, hasta: c.tFin, veredicto: c.veredicto, texto: c.texto,
          dibujo: (c.dibujo || []).map((d) => d.type),
          captura: c.imagen ? path.join(store.DATA, c.imagen) : null,
        })),
    };
  });

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ pedidos, correcciones }, null, 2));
  process.exit(0);
}

const L = (s = '') => console.log(s);
if (!pedidos.length && !correcciones.length) {
  L('No hay nada pendiente. Todo al día.');
  process.exit(0);
}

if (pedidos.length) {
  L(`══ PEDIDOS NUEVOS (${pedidos.length}) ══`);
  for (const p of pedidos) {
    L();
    L(`▸ Pedido ${p.id} · proyecto "${p.proyecto}" · ${p.modo === 'lote' ? 'lote de ' : ''}${p.archivos.length} video(s) · estado: ${p.estado}`);
    L(`  Videos en crudo:`);
    p.rutas.forEach((r) => L(`    - ${r}`));
    if (p.estilo) {
      const c = p.estilo.contenido;
      L(`  Estilo: "${p.estilo.nombre}"`);
      L(`    Referencias: ${p.estilo.carpeta}${c ? ` (${c.videos} videos, ${c.imagenes} imágenes)` : ' (NO ENCUENTRO LA CARPETA)'}`);
      if (p.estilo.descripcion) L(`    Descripción del usuario: ${p.estilo.descripcion}`);
      L(`    Análisis del estilo: ${p.estilo.analisis} ${p.estilo.analisisExiste ? '(ya existe, leelo)' : '(todavía no existe: crealo)'}`);
    } else {
      L(`  Estilo: sin referencia`);
    }
    L(`  Indicaciones: ${p.instrucciones || '(ninguna)'}`);
    L(`  Entregar en: ${p.salida}/<nombre>_v1.mp4  (+ <nombre>_v1.json con {"pedido": "${p.id}", "notas": "..."})`);
    L(`  Al empezar:  npm run pedido -- ${p.id} en_proceso`);
    L(`  Al terminar: npm run pedido -- ${p.id} hecho`);
  }
  L();
}

if (correcciones.length) {
  L(`══ CORRECCIONES (${correcciones.length}) ══`);
  for (const c of correcciones) {
    L();
    L(`▸ ${c.titulo}  [${c.id}]  v${c.version}`);
    L(`  Archivo actual: ${c.archivo}`);
    L(`  Entregar como:  ${c.entregarComo}`);
    if (c.estilo) L(`  Estilo: "${c.estilo.nombre}" — referencias en ${c.estilo.carpeta}`);
    if (!c.comentarios.length) L('  (sin comentarios: preguntale al usuario qué cambiar)');
    for (const k of c.comentarios) {
      const t = k.desde == null ? 'General' : k.hasta != null ? `${fmt(k.desde)} → ${fmt(k.hasta)}` : fmt(k.desde);
      const v = k.veredicto ? `[${k.veredicto.toUpperCase()}] ` : '';
      const d = k.dibujo.length ? ` (dibujó: ${k.dibujo.join(', ')})` : '';
      L(`  - ${t}  ${v}${k.texto || '(solo dibujo)'}${d}`);
      if (k.captura) L(`      captura: ${k.captura}`);
    }
  }
  L();
}
