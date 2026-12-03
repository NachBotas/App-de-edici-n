'use strict';
/* Nuevo pedido (qué videos editar y con qué estilo), estilos de referencia y selector de carpetas.
   Usa las utilidades de app.js ($, esc, api, toast, DB, topNav, attachMic, ICON). */

const fileUrl = (ruta) => '/api/fs/file?path=' + encodeURIComponent(ruta);
const mb = (n) => (n / 1024 / 1024).toFixed(n > 1024 * 1024 * 100 ? 0 : 1) + ' MB';
const fecha = (iso) => new Date(iso).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const ESTADO_PEDIDO = {
  pendiente: { label: 'Esperando a Claude', cls: 'st-rev' },
  en_proceso: { label: 'Editando', cls: 'st-redo' },
  hecho: { label: 'Terminado', cls: 'st-ok' },
};

// ───────────────────────── selector de carpetas ─────────────────────────
function pickFolder({ title = 'Elegí una carpeta', start = '', mostrar = 'videos' } = {}) {
  return new Promise((resolve) => {
    let actual = null;
    let ultimo = 0; // ignora respuestas viejas si se navega rápido
    $('#modal-root').innerHTML = `
      <div class="modal-bg">
        <div class="modal picker" role="dialog" aria-modal="true" aria-labelledby="pk-t">
          <h2 id="pk-t">${esc(title)}</h2>
          <div class="pk-atajos" id="pk-atajos"></div>
          <form class="pk-path" id="pk-form">
            <button type="button" class="btn ghost sm" id="pk-up" title="Subir un nivel">↑</button>
            <input id="pk-input" spellcheck="false" aria-label="Ruta de la carpeta" placeholder="Pegá una ruta o navegá abajo">
            <button class="btn ghost sm" type="submit">Ir</button>
          </form>
          <div class="pk-body">
            <div class="pk-dirs" id="pk-dirs"></div>
            <div class="pk-info" id="pk-info"></div>
          </div>
          <div class="modal-actions">
            <button class="btn ghost" id="pk-cancel">Cancelar</button>
            <button class="btn dark" id="pk-ok" disabled>Elegir esta carpeta</button>
          </div>
        </div>
      </div>`;
    const close = (val) => { closeModal(); resolve(val); };
    const go = async (p) => {
      const yo = ++ultimo;
      $('#pk-ok').disabled = true;
      try {
        const d = await api('GET', '/api/fs?path=' + encodeURIComponent(p || ''));
        if (yo !== ultimo || !$('#pk-input')) return;
        actual = d;
        const input = $('#pk-input');
        // No pisar lo que el usuario está escribiendo.
        if (document.activeElement !== input || input.dataset.base === input.value) input.value = d.path;
        input.dataset.base = input.value;
        $('#pk-up').disabled = !d.parent;
        $('#pk-ok').disabled = false;
        $('#pk-atajos').innerHTML = d.atajos.map((a) => `<button class="chip" data-go="${esc(a.ruta)}">${esc(a.nombre)}</button>`).join('');
        $('#pk-dirs').innerHTML = d.dirs.length
          ? d.dirs.map((n) => `<button class="pk-dir" data-dir="${esc(n)}"><span class="pk-ico">▸</span>${esc(n)}</button>`).join('')
          : '<div class="muted small pk-none">No hay subcarpetas</div>';
        const lista = mostrar === 'referencias' ? [...d.videos, ...d.imagenes] : d.videos;
        $('#pk-info').innerHTML = `
          <div class="pk-count"><b>${d.videos.length}</b> video${d.videos.length === 1 ? '' : 's'}${mostrar === 'referencias' ? ` · <b>${d.imagenes.length}</b> imagen${d.imagenes.length === 1 ? '' : 'es'}` : ''}</div>
          <ul class="pk-files">${lista.slice(0, 40).map((f) => `<li>${esc(f.nombre)}</li>`).join('')}${lista.length > 40 ? `<li class="muted">y ${lista.length - 40} más…</li>` : ''}</ul>
          ${!lista.length ? '<p class="muted small">Esta carpeta no tiene ' + (mostrar === 'referencias' ? 'videos ni imágenes' : 'videos') + ' sueltos.</p>' : ''}`;
        $$('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
        $$('[data-dir]').forEach((b) => (b.onclick = () => go(d.path + (d.path.endsWith('/') || d.path.endsWith('\\') ? '' : (d.path.includes('\\') && !d.path.includes('/') ? '\\' : '/')) + b.dataset.dir)));
      } catch (e) {
        if (yo === ultimo && actual) $('#pk-ok').disabled = false;
        toast(e.message, 'err');
      }
    };
    $('#pk-up').onclick = () => actual && actual.parent && go(actual.parent);
    $('#pk-form').onsubmit = (e) => { e.preventDefault(); go($('#pk-input').value.trim()); };
    $('#pk-cancel').onclick = () => close(null);
    $('#pk-ok').onclick = () => close(actual && actual.path);
    $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg')) close(null); });
    $('.modal-bg').addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); });
    go(start);
  });
}

// ───────────────────────── nuevo pedido ─────────────────────────
const P = { carpeta: null, videos: [], sel: new Set(), estiloId: null, proyecto: '', instrucciones: '', enviado: null };

function mountPedido() {
  app.innerHTML = `
    ${topNav('pedido')}
    <main class="page">
      <div class="q-head"><h1>Nuevo <em>pedido</em></h1>
        <p class="muted lead">Elegí qué videos editar y con qué estilo. Claude los edita y te aparecen en Revisión.</p>
      </div>
      <div class="steps">
        <section class="panel step">
          <div class="step-h"><span class="step-n">1</span><h3>Videos en crudo</h3></div>
          <button class="folder-btn" id="pick-videos"></button>
          <div id="vlist"></div>
        </section>
        <section class="panel step">
          <div class="step-h"><span class="step-n">2</span><h3>Estilo de referencia</h3><div class="spacer"></div><a class="link" href="#/estilos">Administrar</a></div>
          <div id="estilos-opts" class="estilo-opts"></div>
        </section>
        <section class="panel step">
          <div class="step-h"><span class="step-n">3</span><h3>Indicaciones</h3></div>
          <label class="lbl" for="proyecto-in">Nombre del proyecto</label>
          <input class="input" id="proyecto-in" placeholder="Ej: cyber-perfumes" spellcheck="false">
          <label class="lbl" for="instr">Qué querés que haga</label>
          <div class="field">
            <textarea id="instr" rows="6" placeholder="Ej: separá cada crudo en hook, cuerpo y CTA, y armá 4 versiones con hooks distintos. Formato 9:16, subtítulos como en las referencias."></textarea>
            <button class="icon-btn mic" id="instr-mic" title="Dictar" aria-label="Dictar">${ICON.mic}</button>
          </div>
          <div data-lanzador="pedidos" data-sin-boton></div>
          <div id="resumen" class="resumen"></div>
          <button class="btn dark block" id="enviar">Mandar a Claude</button>
          <div id="enviado"></div>
        </section>
      </div>
      <section class="pedidos">
        <div class="pedidos-head"><h2>Pedidos</h2><div id="retomar"></div></div>
        <div id="pedidos-list"></div>
      </section>
    </main>`;

  $('#pick-videos').onclick = async () => {
    const ruta = await pickFolder({ title: 'Carpeta con los videos en crudo', start: P.carpeta || '' });
    if (ruta) await cargarCarpeta(ruta);
  };
  const pin = $('#proyecto-in');
  pin.value = P.proyecto;
  pin.oninput = () => { P.proyecto = pin.value; };
  const ta = $('#instr');
  ta.value = P.instrucciones;
  ta.oninput = () => { P.instrucciones = ta.value; renderResumen(); };
  attachMic($('#instr-mic'), ta);
  $('#enviar').onclick = enviarPedido;

  renderVideosPedido();
  updatePedido();
}

async function cargarCarpeta(ruta) {
  try {
    const d = await api('GET', '/api/fs?path=' + encodeURIComponent(ruta));
    P.carpeta = d.path;
    P.videos = d.videos;
    P.sel = new Set(d.videos.map((v) => v.nombre));
    if (!P.proyecto) {
      P.proyecto = d.path.split(/[\\/]/).filter(Boolean).pop() || '';
      $('#proyecto-in').value = P.proyecto;
    }
    P.enviado = null;
    renderVideosPedido();
  } catch (e) { toast(e.message, 'err'); }
}

function renderVideosPedido() {
  $('#pick-videos').innerHTML = P.carpeta
    ? `<span class="folder-ico">📁</span><span class="folder-path">${esc(P.carpeta)}</span><span class="link">Cambiar</span>`
    : `<span class="folder-ico">📁</span><span>Elegir carpeta…</span>`;
  const box = $('#vlist');
  if (!P.carpeta) { box.innerHTML = '<p class="muted small">Puede ser cualquier carpeta de tu compu.</p>'; renderResumen(); return; }
  if (!P.videos.length) { box.innerHTML = '<p class="muted small">Esta carpeta no tiene videos. Elegí otra.</p>'; renderResumen(); return; }
  const all = P.sel.size === P.videos.length;
  box.innerHTML = `
    <div class="vlist-head">
      <label class="toggle"><input type="checkbox" id="sel-all" ${all ? 'checked' : ''}> Todos (${P.videos.length})</label>
      <span class="muted small">${all ? 'Lote completo' : `${P.sel.size} elegido${P.sel.size === 1 ? '' : 's'}`}</span>
    </div>
    <div class="vlist">
      ${P.videos.map((v) => `
        <label class="vrow"><input type="checkbox" data-file="${esc(v.nombre)}" ${P.sel.has(v.nombre) ? 'checked' : ''}>
          <span class="vname">${esc(v.nombre)}</span><span class="muted small">${mb(v.size)}</span></label>`).join('')}
    </div>`;
  $('#sel-all').onchange = (e) => {
    P.sel = e.target.checked ? new Set(P.videos.map((v) => v.nombre)) : new Set();
    renderVideosPedido();
  };
  $$('[data-file]', box).forEach((c) => (c.onchange = () => {
    if (c.checked) P.sel.add(c.dataset.file); else P.sel.delete(c.dataset.file);
    renderVideosPedido();
  }));
  renderResumen();
}

function renderEstiloOpts() {
  const box = $('#estilos-opts');
  if (!box) return;
  const estilos = DB.estilos || [];
  if (P.estiloId && !estilos.some((e) => e.id === P.estiloId)) P.estiloId = null;
  box.innerHTML = `
    <label class="estilo-opt ${!P.estiloId ? 'on' : ''}"><input type="radio" name="estilo" value="" ${!P.estiloId ? 'checked' : ''}>
      <div><b>Sin referencia</b><div class="muted small">Solo con tus indicaciones</div></div></label>
    ${estilos.map((e) => `
      <label class="estilo-opt ${P.estiloId === e.id ? 'on' : ''}"><input type="radio" name="estilo" value="${e.id}" ${P.estiloId === e.id ? 'checked' : ''}>
        <div class="estilo-opt-body"><b>${esc(e.nombre)}</b><div class="muted small ellipsis">${esc(e.descripcion || e.carpeta)}</div>
        <div class="mini-refs" data-refs="${esc(e.carpeta)}"></div></div></label>`).join('')}
    ${!estilos.length ? `<a class="btn ghost sm" href="#/estilos">+ Crear un estilo con referencias</a>` : ''}`;
  $$('input[name="estilo"]', box).forEach((r) => (r.onchange = () => { P.estiloId = r.value || null; renderEstiloOpts(); renderResumen(); }));
  $$('[data-refs]', box).forEach((el) => fillRefs(el, el.dataset.refs, 4));
}

function renderResumen() {
  const el = $('#resumen');
  if (!el) return;
  const n = P.sel.size;
  const estilo = (DB.estilos || []).find((e) => e.id === P.estiloId);
  el.innerHTML = n
    ? `${n === P.videos.length && n > 1 ? 'Lote de' : ''} <b>${n} video${n === 1 ? '' : 's'}</b> · ${estilo ? `estilo <b>${esc(estilo.nombre)}</b>` : 'sin referencia'}`
    : '<span class="muted">Elegí al menos un video</span>';
  const btn = $('#enviar');
  btn.disabled = !n;
  btn.textContent = CL.disponible === false ? 'Guardar pedido' : corriendo() ? 'Guardar pedido (Claude está ocupado)' : 'Mandar a Claude';
}

async function enviarPedido() {
  const btn = $('#enviar');
  btn.disabled = true;
  try {
    const p = await api('POST', '/api/pedidos', {
      carpeta: P.carpeta, archivos: [...P.sel], estiloId: P.estiloId, proyecto: P.proyecto, instrucciones: P.instrucciones,
    });
    P.instrucciones = '';
    $('#instr').value = '';
    P.enviado = p.id;
    await refresh(true);
    if (CL.disponible && !corriendo()) {
      const ok = await lanzarClaude('pedidos');
      $('#enviado').innerHTML = ok ? '<div class="callout"><b>¡Listo!</b> Claude arrancó. Podés seguir el progreso abajo a la derecha; los videos te aparecen en Revisión.</div>' : '';
    } else if (CL.disponible) {
      $('#enviado').innerHTML = '<div class="callout"><b>Pedido guardado.</b> Claude está con otra cosa: cuando termine, tocá “Mandar pendientes a Claude” acá abajo.</div>';
    } else {
      $('#enviado').innerHTML = `
        <div class="callout">
          <b>Pedido guardado.</b> Ahora abrí Claude Code en esta carpeta y decile:
          <div class="copy-row"><code id="frase">Hacé los pedidos pendientes del panel</code><button class="btn ghost sm" id="copiar">Copiar</button></div>
        </div>`;
      $('#copiar').onclick = () => navigator.clipboard.writeText($('#frase').textContent).then(() => toast('Copiado'));
    }
  } catch (e) { toast(e.message, 'err'); }
  finally { renderResumen(); }
}

function updatePedido() {
  renderEstiloOpts();
  renderResumen();
  const box = $('#pedidos-list');
  if (!box) return;
  const nPend = (DB.pedidos || []).filter((p) => p.estado === 'pendiente').length;
  $('#retomar').innerHTML = nPend && CL.disponible && !corriendo()
    ? `<button class="btn ghost sm" id="retomar-btn">Mandar ${nPend === 1 ? 'el pendiente' : `los ${nPend} pendientes`} a Claude</button>` : '';
  if ($('#retomar-btn')) $('#retomar-btn').onclick = () => lanzarClaude('pedidos');
  const list = [...(DB.pedidos || [])].sort((a, b) => b.creado.localeCompare(a.creado));
  if (!list.length) { box.innerHTML = '<p class="muted">Todavía no mandaste ningún pedido.</p>'; return; }
  box.innerHTML = list.map((p) => {
    const st = ESTADO_PEDIDO[p.estado];
    const estilo = (DB.estilos || []).find((e) => e.id === p.estiloId);
    return `
      <div class="pedido" data-pid="${p.id}">
        <div class="pedido-main">
          <div class="pedido-top"><b>${esc(p.proyecto)}</b><span class="state ${st.cls}">${st.label}</span></div>
          <div class="muted small">${fecha(p.creado)} · ${p.modo === 'lote' ? 'Lote de ' : ''}${p.archivos.length} video${p.archivos.length === 1 ? '' : 's'} · ${estilo ? 'Estilo ' + esc(estilo.nombre) : 'Sin referencia'}</div>
          <div class="muted small mono ellipsis">${esc(p.carpeta)}</div>
          ${p.instrucciones ? `<div class="pedido-instr">${esc(p.instrucciones)}</div>` : ''}
        </div>
        <div class="pedido-actions">
          ${p.estado === 'hecho' ? `<a class="btn ghost sm" href="#/">Ver en Revisión</a>` : ''}
          <button class="link" data-del>${p.estado === 'pendiente' ? 'Cancelar' : 'Quitar'}</button>
        </div>
      </div>`;
  }).join('');
  $$('[data-del]', box).forEach((b) => (b.onclick = async () => {
    const id = b.closest('[data-pid]').dataset.pid;
    if (!confirm('¿Quitar este pedido de la lista? Los videos no se tocan.')) return;
    try { await api('DELETE', '/api/pedidos/' + id); await refresh(true); } catch (e) { toast(e.message, 'err'); }
  }));
}

// ───────────────────────── estilos ─────────────────────────
const refsCache = new Map();

async function fillRefs(el, carpeta, max) {
  try {
    let d = refsCache.get(carpeta);
    if (!d) { d = await api('GET', '/api/fs?path=' + encodeURIComponent(carpeta)); refsCache.set(carpeta, d); }
    const items = [...d.videos.map((v) => ({ ...v, tipo: 'video' })), ...d.imagenes.map((v) => ({ ...v, tipo: 'img' }))];
    const shown = items.slice(0, max);
    el.innerHTML = shown.map((f) => f.tipo === 'video'
      ? `<video muted playsinline preload="metadata" src="${fileUrl(f.ruta)}#t=0.5" title="${esc(f.nombre)}"></video>`
      : `<img loading="lazy" src="${fileUrl(f.ruta)}" alt="${esc(f.nombre)}">`).join('')
      + (items.length > max ? `<span class="more">+${items.length - max}</span>` : '')
      + (!items.length ? '<span class="muted small">La carpeta está vacía</span>' : '');
    $$('video', el).forEach((v) => {
      v.addEventListener('mouseenter', () => v.play().catch(() => {}));
      v.addEventListener('mouseleave', () => v.pause());
    });
    const count = el.closest('[data-eid]')?.querySelector('[data-count]');
    if (count) count.textContent = `${d.videos.length} video${d.videos.length === 1 ? '' : 's'} · ${d.imagenes.length} imagen${d.imagenes.length === 1 ? '' : 'es'}`;
  } catch {
    el.innerHTML = '<span class="muted small">No encuentro la carpeta</span>';
  }
}

function mountEstilos() {
  app.innerHTML = `
    ${topNav('estilos')}
    <main class="page">
      <div class="q-head"><h1>Estilos de <em>edición</em></h1>
        <p class="muted lead">Cada estilo es una carpeta con videos o capturas de referencia. Claude los mira para editar igual.</p>
      </div>
      <div id="estilos-grid" class="estilos-grid"></div>
    </main>`;
  updateEstilos();
}

function updateEstilos() {
  const grid = $('#estilos-grid');
  if (!grid || $('.modal-bg')) return;
  const estilos = DB.estilos || [];
  grid.innerHTML = estilos.map((e) => `
    <article class="panel estilo" data-eid="${e.id}">
      <div class="estilo-head"><h3>${esc(e.nombre)}</h3><span class="muted small" data-count></span></div>
      <div class="refs" data-refs="${esc(e.carpeta)}"></div>
      ${e.descripcion ? `<p class="estilo-desc">${esc(e.descripcion)}</p>` : '<p class="muted small">Sin descripción</p>'}
      <div class="muted small mono ellipsis" title="${esc(e.carpeta)}">${esc(e.carpeta)}</div>
      <div class="row"><div class="spacer"></div><button class="link" data-act="borrar">Borrar</button><button class="btn ghost sm" data-act="editar">Editar</button></div>
    </article>`).join('') + `
    <button class="panel estilo nuevo" id="nuevo-estilo"><span class="plus">+</span><b>Nuevo estilo</b><span class="muted small">Elegí una carpeta de referencias</span></button>`;
  $$('[data-refs]', grid).forEach((el) => fillRefs(el, el.dataset.refs, 6));
  $('#nuevo-estilo').onclick = () => editarEstilo(null);
  $$('.estilo[data-eid]', grid).forEach((card) => {
    const e = estilos.find((x) => x.id === card.dataset.eid);
    $('[data-act="editar"]', card).onclick = () => editarEstilo(e);
    $('[data-act="borrar"]', card).onclick = async () => {
      if (!confirm(`¿Borrar el estilo “${e.nombre}”? La carpeta y sus archivos no se tocan.`)) return;
      try { await api('DELETE', '/api/estilos/' + e.id); await refresh(true); updateEstilos(); } catch (err) { toast(err.message, 'err'); }
    };
  });
}

function editarEstilo(e) {
  const datos = { nombre: e ? e.nombre : '', carpeta: e ? e.carpeta : '', descripcion: e ? e.descripcion : '' };
  const show = () => {
    $('#modal-root').innerHTML = `
      <div class="modal-bg">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="es-t">
          <h2 id="es-t">${e ? 'Editar estilo' : 'Nuevo <em>estilo</em>'}</h2>
          <label class="lbl" for="es-nombre">Nombre</label>
          <input class="input" id="es-nombre" placeholder="Ej: Anuncios Cyber, Podcast, Reels rápidos">
          <label class="lbl">Carpeta de referencias</label>
          <button class="folder-btn" id="es-carpeta">${datos.carpeta ? `<span class="folder-ico">📁</span><span class="folder-path">${esc(datos.carpeta)}</span><span class="link">Cambiar</span>` : '<span class="folder-ico">📁</span><span>Elegir carpeta…</span>'}</button>
          <label class="lbl" for="es-desc">Cómo es este estilo <span class="muted">(opcional)</span></label>
          <div class="field">
            <textarea id="es-desc" rows="4" placeholder="Ej: subtítulos amarillos al centro palabra por palabra, cortes cada 2 segundos, zoom en las palabras clave, música de fondo baja"></textarea>
            <button class="icon-btn mic" id="es-mic" title="Dictar" aria-label="Dictar">${ICON.mic}</button>
          </div>
          <div class="modal-actions">
            <button class="btn ghost" id="es-cancel">Cancelar</button>
            <button class="btn dark" id="es-ok">${e ? 'Guardar' : 'Crear estilo'}</button>
          </div>
        </div>
      </div>`;
    $('#es-nombre').value = datos.nombre;
    $('#es-desc').value = datos.descripcion;
    attachMic($('#es-mic'), $('#es-desc'));
    $('#es-nombre').oninput = (ev) => (datos.nombre = ev.target.value);
    $('#es-desc').oninput = (ev) => (datos.descripcion = ev.target.value);
    $('#es-carpeta').onclick = async () => {
      const ruta = await pickFolder({ title: 'Carpeta de referencias', start: datos.carpeta, mostrar: 'referencias' });
      if (ruta) datos.carpeta = ruta;
      show();
    };
    $('#es-cancel').onclick = () => { closeModal(); updateEstilos(); };
    $('#es-ok').onclick = async () => {
      try {
        if (e) await api('PATCH', '/api/estilos/' + e.id, datos);
        else await api('POST', '/api/estilos', datos);
        refsCache.delete(datos.carpeta);
        closeModal();
        await refresh(true);
        updateEstilos();
        toast(e ? 'Estilo guardado' : 'Estilo creado', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    };
    if (!datos.nombre) $('#es-nombre').focus();
  };
  show();
}
