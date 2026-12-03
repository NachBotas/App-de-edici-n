#!/usr/bin/env node
'use strict';
// Cambia el estado de un pedido:  npm run pedido -- <id> en_proceso|hecho|pendiente
const store = require('../lib/store');

const [id, estado] = process.argv.slice(2);
const validos = ['pendiente', 'en_proceso', 'hecho'];
if (!id || !validos.includes(estado)) {
  console.error('Uso: npm run pedido -- <id> ' + validos.join('|'));
  process.exit(1);
}
const db = store.load();
const p = db.pedidos.find((x) => x.id === id);
if (!p) { console.error('No existe el pedido ' + id); process.exit(1); }
p.estado = estado;
p.actualizado = new Date().toISOString();
store.save(db);
console.log(`Pedido ${id} → ${estado}`);
