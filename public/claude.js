'use strict';
/* Lanzar Claude Code desde el panel: elegir sesión, ver el progreso en vivo y frenarlo.
   Usa utilidades de app.js ($, $$, esc, api, toast, refresh). */

let CL = { disponible: null, version: null, sesiones: [], trabajo: null };
let clKey = '';
const sesionElegida = { valor: 'nueva', nombre: '' };
let dockAbierto = true;

const corriendo = () => !!(CL.trabajo && CL.trabajo.estado === 'corriendo');
const FRASES = {
  pedidos: 'Hacé los pedidos pendientes del panel',
  correcciones: 'Corregí lo que marqué en el panel',
  todo: 'Hacé los pedidos pendientes y las correcciones del panel',
};

async function refreshClaude() {
  try {
    const d = await api('GET', '/api/claude');
    const antes = CL.trabajo && CL.trabajo.estado;
    CL = d;
    if (antes === 'corriendo' && d.trabajo && d.trabajo.estado !== 'corriendo') {
      refresh(true);
      if (d.trabajo.estado === 'terminado') toast('Claude terminó. Fijate en Revisión.', 'ok');
    }
    if (corriendo()) refresh();
    const key = JSON.stringify([d.disponible, corriendo(), d.sesiones.map((s) => s.id + s.nombre)]);
    if (key !== clKey) {
      clKey = key;
      $$('[data-lanzador]').forEach(pintarLanzador);
      if (mounted === 'pedido') updatePedido();
    }
    pintarDock();
  } catch { /* el servidor puede estar reiniciando */ }
  setTimeout(refreshClaude, corriendo() ? 1500 : 6000);
}

const fechaCorta = (iso) => new Date(iso).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// ── selector de sesión + botón ──
// <div data-lanzador="pedidos|correcciones|todo" data-boton="texto" data-sin-boton></div>
function pintarLanzador(el) {
  const tarea = el.dataset.lanzador;
  if (CL.disponible === null) { el.innerHTML = '<span class="muted small">Buscando Claude Code…</span>'; return; }
  if (!CL.disponible) {
    el.innerHTML = `
      <div class="cl-off">
        <b>No encuentro Claude Code en esta compu.</b> Instalalo (mirá el README) para que arranque solo.
        Mientras tanto, abrí Claude Code en esta carpeta y decile:
        <div class="copy-row"><code>${esc(FRASES[tarea])}</code><button class="btn ghost sm" data-copiar>Copiar</button></div>
      </div>`;
    $('[data-copiar]', el).onclick = () => navigator.clipboard.writeText(FRASES[tarea]).then(() => toast('Copiado'));
    return;
  }
  const opts = CL.sesiones.map((s) => `<option value="${esc(s.id)}" ${sesionElegida.valor === s.id ? 'selected' : ''}>${esc(s.nombre)} · ${fechaCorta(s.actualizado)}</option>`).join('');
  if (sesionElegida.valor !== 'nueva' && !CL.sesiones.some((s) => s.id === sesionElegida.valor)) sesionElegida.valor = 'nueva';
  el.innerHTML = `
    <div class="cl-launch">
      <label class="lbl">Sesión de Claude</label>
      <select class="ses-select" aria-label="Sesión de Claude">
        <option value="nueva" ${sesionElegida.valor === 'nueva' ? 'selected' : ''}>+ Sesión nueva</option>
        ${opts ? `<optgroup label="Continuar una sesión">${opts}</optgroup>` : ''}
      </select>
      <input class="input ses-nombre" placeholder="Nombre de la sesión (opcional). Ej: Cliente perfumes" ${sesionElegida.valor !== 'nueva' ? 'hidden' : ''}>
      ${el.hasAttribute('data-sin-boton') ? '' : `<button class="btn dark block" data-correr ${corriendo() ? 'disabled' : ''}>${corriendo() ? 'Claude ya está trabajando…' : esc(el.dataset.boton || 'Mandar a Claude')}</button>`}
    </div>`;
  const sel = $('.ses-select', el);
  const nom = $('.ses-nombre', el);
  nom.value = sesionElegida.nombre;
  sel.onchange = () => {
    sesionElegida.valor = sel.value;
    $$('[data-lanzador]').forEach((x) => { if (x !== el) pintarLanzador(x); });
    nom.hidden = sel.value !== 'nueva';
  };
  nom.oninput = () => { sesionElegida.nombre = nom.value; };
  const btn = $('[data-correr]', el);
  if (btn) btn.onclick = () => lanzarClaude(tarea);
}

async function lanzarClaude(tarea, mensaje = '') {
  if (!CL.disponible) { toast('No encuentro Claude Code en esta compu', 'err'); return false; }
  try {
    const t = await api('POST', '/api/claude/correr', {
      tarea, sesion: sesionElegida.valor, nombre: sesionElegida.nombre, mensaje,
    });
    CL.trabajo = t;
    sesionElegida.nombre = '';
    dockAbierto = true;
    clKey = '';
    toast('Claude arrancó a editar');
    pintarDock();
    $$('[data-lanzador]').forEach(pintarLanzador);
    return true;
  } catch (e) { toast(e.message, 'err'); return false; }
}

// ── cuadro de progreso ──
function pintarDock() {
  let dock = $('#claude-dock');
  const t = CL.trabajo;
  let cerrado = '';
  try { cerrado = localStorage.getItem('dock-cerrado') || ''; } catch {}
  if (!t || (t.estado !== 'corriendo' && cerrado === t.id)) { if (dock) dock.remove(); return; }
  if (!dock) {
    dock = document.createElement('aside');
    dock.id = 'claude-dock';
    dock.setAttribute('aria-live', 'polite');
    document.body.appendChild(dock);
  }
  const titulo = {
    corriendo: 'Claude está editando…',
    terminado: 'Claude terminó',
    error: 'Claude tuvo un problema',
    frenado: 'Frenaste a Claude',
  }[t.estado];
  const pasos = t.log.slice(-60);
  const scrollAbajo = (() => { const l = $('.dock-log', dock); return !l || l.scrollTop + l.clientHeight >= l.scrollHeight - 30; })();
  dock.className = `dock ${t.estado} ${dockAbierto ? 'open' : ''}`;
  dock.innerHTML = `
    <button class="dock-head" data-toggle aria-expanded="${dockAbierto}">
      <span class="dock-dot"></span>
      <span class="dock-title">${titulo}</span>
      <span class="muted small dock-ses">${esc(t.sesionNombre || '')}</span>
      <span class="dock-chev">${dockAbierto ? '▾' : '▴'}</span>
    </button>
    ${dockAbierto ? `
      <div class="dock-log">
        ${pasos.map((p) => `<div class="dl ${p.tipo}">${p.tipo === 'accion' ? '<span class="dl-ico">›</span>' : ''}${esc(p.texto)}</div>`).join('')}
        ${t.error ? `<div class="dl err">${esc(t.error)}</div>` : ''}
        ${t.estado === 'terminado' && t.resultado ? `<div class="dl fin">${esc(t.resultado)}</div>` : ''}
      </div>
      <div class="dock-actions">
        ${t.estado === 'corriendo'
          ? '<button class="btn ghost sm" data-frenar>Frenar</button>'
          : `<a class="btn ghost sm" href="#/">Ver en Revisión</a><button class="btn ghost sm" data-cerrar>Cerrar</button>`}
      </div>` : ''}`;
  const log = $('.dock-log', dock);
  if (log && scrollAbajo) log.scrollTop = log.scrollHeight;
  $('[data-toggle]', dock).onclick = () => { dockAbierto = !dockAbierto; pintarDock(); };
  const fr = $('[data-frenar]', dock);
  if (fr) fr.onclick = async () => {
    if (!confirm('¿Frenar a Claude? Lo que ya exportó queda guardado.')) return;
    try { CL.trabajo = await api('POST', '/api/claude/frenar'); pintarDock(); } catch (e) { toast(e.message, 'err'); }
  };
  const ce = $('[data-cerrar]', dock);
  if (ce) ce.onclick = () => { try { localStorage.setItem('dock-cerrado', t.id); } catch {} dock.remove(); };
}

// Cada vez que se dibuja una pantalla nueva, completar sus lanzadores.
new MutationObserver(() => {
  $$('[data-lanzador]:empty').forEach(pintarLanzador);
}).observe(document.getElementById('app'), { childList: true, subtree: true });

refreshClaude();
