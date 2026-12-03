'use strict';
/* Panel de edición — cola de aprobación + revisor con comentarios por minuto. */

// ───────────────────────── utilidades ─────────────────────────
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');

function fmt(t) {
  if (t == null || !Number.isFinite(t)) return '--:--';
  t = Math.max(0, Math.round(t * 10) / 10);
  const m = Math.floor(t / 60);
  const s = (t - m * 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${s}`;
}
const mediaUrl = (rel) => '/media/' + rel.split('/').map(encodeURIComponent).join('/');
const latest = (v) => v.versiones[v.versiones.length - 1];
const pendientes = (ver) => ver.comentarios.filter((c) => !c.resuelto).length;
const ESTADO = {
  para_revisar: { label: 'Para revisar', cls: 'st-rev' },
  rehacer: { label: 'Hacer de nuevo', cls: 'st-redo' },
  aprobado: { label: 'Aprobado', cls: 'st-ok' },
};

async function api(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data;
}
const verUrl = (id, n) => `/api/videos/${encodeURIComponent(id)}/versiones/${n}`;

let toastTimer;
function toast(msg, kind = '') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = ''), 2600);
}

const ICON = {
  cursor: '<svg viewBox="0 0 24 24"><path d="M5 3l14 7-6 2-2 6z"/></svg>',
  circle: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="8" ry="7"/></svg>',
  rect: '<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="1"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 19L19 5M10 5h9v9"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/></svg>',
  text: '<svg viewBox="0 0 24 24"><path d="M5 6h14M12 6v13M9 19h6"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-1 .7-1.5 1.2-1.5 2.5M12 17h.01"/></svg>',
  play: '<svg viewBox="0 0 24 24" class="fill"><path d="M7 4l13 8-13 8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" class="fill"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20l4-1L19 8l-3-3L5 16z"/></svg>',
  volume: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 010 6"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 10l4 4M21 10l-4 4"/></svg>',
};

// Dictado por voz (Chrome / Edge / Safari).
function attachMic(btn, textarea) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { btn.hidden = true; return; }
  let rec = null;
  btn.addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = 'es-AR';
    rec.continuous = true;
    rec.interimResults = true;
    const base = textarea.value ? textarea.value.trimEnd() + ' ' : '';
    rec.onresult = (e) => {
      let s = '';
      for (let i = 0; i < e.results.length; i++) s += e.results[i][0].transcript;
      textarea.value = base + s;
      textarea.dispatchEvent(new Event('input'));
    };
    rec.onend = () => { rec = null; btn.classList.remove('rec'); };
    rec.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') toast('No pude usar el micrófono: ' + e.error, 'err'); };
    rec.start();
    btn.classList.add('rec');
    textarea.focus();
  });
}

// ───────────────────────── datos + rutas ─────────────────────────
let DB = { videos: [] };
let lastJSON = '';
let loadError = null;

async function refresh(force = false) {
  try {
    const r = await fetch('/api/videos', { cache: 'no-store' });
    const txt = await r.text();
    if (!r.ok) throw new Error(JSON.parse(txt).error || 'Error');
    loadError = null;
    if (force || txt !== lastJSON) {
      lastJSON = txt;
      DB = JSON.parse(txt);
      render();
    }
  } catch (e) {
    if (loadError !== e.message) { loadError = e.message; render(); }
  }
}

function route() {
  const m = /^#\/revisar\/([^/]+)\/(\d+)/.exec(location.hash);
  if (m) return { view: 'review', id: decodeURIComponent(m[1]), n: Number(m[2]) };
  if (location.hash.startsWith('#/pedido')) return { view: 'pedido' };
  if (location.hash.startsWith('#/estilos')) return { view: 'estilos' };
  return { view: 'queue' };
}

let mounted = null;

function render() {
  const r = route();
  if (r.view === 'review') {
    const video = DB.videos.find((v) => v.id === r.id);
    const ver = video && video.versiones.find((x) => x.n === r.n);
    if (!video || !ver) {
      if (lastJSON) { location.hash = '#/'; }
      return;
    }
    if (R && R.id === r.id && R.n === r.n && document.body.contains(R.root)) updateReviewer();
    else mountReviewer(video, ver);
    mounted = 'review';
  } else if (r.view === 'pedido') {
    unmountReviewer();
    if (mounted !== 'pedido') mountPedido(); else updatePedido();
    mounted = 'pedido';
  } else if (r.view === 'estilos') {
    unmountReviewer();
    if (mounted !== 'estilos') mountEstilos(); else updateEstilos();
    mounted = 'estilos';
  } else {
    unmountReviewer();
    renderQueue();
    mounted = 'queue';
  }
}

function topNav(active, extra = '') {
  const pend = (DB.pedidos || []).filter((p) => p.estado !== 'hecho').length;
  const rev = DB.videos.filter((v) => v.versiones.length && latest(v).estado === 'para_revisar').length;
  const item = (key, href, label, n) => `<a class="nav-item ${active === key ? 'on' : ''}" href="${href}">${label}${n ? `<span class="count">${n}</span>` : ''}</a>`;
  return `
    <header class="top">
      <a class="brand" href="#/">Panel de <em>edición</em></a>
      <nav class="nav" aria-label="Secciones">
        ${item('queue', '#/', 'Revisión', rev)}
        ${item('pedido', '#/pedido', 'Nuevo pedido', pend)}
        ${item('estilos', '#/estilos', 'Estilos', 0)}
      </nav>
      <div class="spacer"></div>
      ${extra}
      <button class="link" data-apagar title="Apagar el panel">Apagar</button>
    </header>`;
}

document.addEventListener('click', async (e) => {
  if (!e.target.closest('[data-apagar]')) return;
  const ocupado = typeof corriendo === 'function' && corriendo();
  if (!confirm(ocupado ? 'Claude está editando. Si apagás el panel, se frena. ¿Apagar igual?' : '¿Apagar el panel?')) return;
  try { await fetch('/api/apagar', { method: 'POST' }); } catch {}
  document.body.innerHTML = `
    <main class="empty" style="padding-top:120px">
      <h2>Panel <em>apagado</em></h2>
      <p>Para volver a usarlo, abrí la app <b>Panel de edición</b>.</p>
      <p class="muted small">Ya podés cerrar esta pestaña.</p>
    </main>`;
});

window.addEventListener('hashchange', () => { closeModal(); render(); });
setInterval(() => { if (!document.hidden) refresh(); }, 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

// ───────────────────────── modal "hacer de nuevo" ─────────────────────────
function closeModal() { $('#modal-root').innerHTML = ''; }

function askRehacer(video, ver, onDone) {
  const n = pendientes(ver);
  $('#modal-root').innerHTML = `
    <div class="modal-bg">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
        <h2 id="mt">Hacer de nuevo <em>${esc(video.titulo)}</em></h2>
        <p class="muted">${n ? `Claude va a leer tus ${n} comentario${n > 1 ? 's' : ''} pendiente${n > 1 ? 's' : ''} de la v${ver.n}. Si querés, sumá una indicación general.` : '¿Qué hay que cambiar? Contalo como se lo dirías a alguien de tu equipo.'}</p>
        <div class="field">
          <textarea id="nota" rows="4" placeholder="Ej: el hook es muy largo, cortalo a 2 segundos y subí la música"></textarea>
          <button class="icon-btn mic" id="nota-mic" title="Dictar">${ICON.mic}</button>
        </div>
        <div class="modal-actions">
          <button class="btn ghost" id="m-cancel">Cancelar</button>
          <button class="btn redo" id="m-ok">Mandar a rehacer</button>
        </div>
      </div>
    </div>`;
  const ta = $('#nota');
  attachMic($('#nota-mic'), ta);
  ta.focus();
  const ok = async () => {
    try {
      await api('POST', verUrl(video.id, ver.n) + '/estado', { estado: 'rehacer', nota: ta.value });
      closeModal();
      toast(`“${video.titulo}” vuelve a edición`);
      await refresh(true);
      onDone && onDone();
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#m-ok').onclick = ok;
  $('#m-cancel').onclick = closeModal;
  $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg')) closeModal(); });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ok();
    if (e.key === 'Escape') closeModal();
  });
}

async function setEstado(video, ver, estado) {
  await api('POST', verUrl(video.id, ver.n) + '/estado', { estado });
  await refresh(true);
}

// ───────────────────────── cola ─────────────────────────
let filtro = 'para_revisar';
let filtroProyecto = '';

function renderQueue() {
  const vids = DB.videos.filter((v) => v.versiones.length);
  const count = { para_revisar: 0, rehacer: 0, aprobado: 0 };
  vids.forEach((v) => count[latest(v).estado]++);
  const proyectos = [...new Set(vids.map((v) => v.proyecto).filter(Boolean))].sort();
  if (filtroProyecto && !proyectos.includes(filtroProyecto)) filtroProyecto = '';

  const list = vids
    .filter((v) => (filtro === 'todos' || latest(v).estado === filtro) && (!filtroProyecto || v.proyecto === filtroProyecto))
    .sort((a, b) => latest(b).creado.localeCompare(latest(a).creado));

  const tab = (key, label, n) =>
    `<button class="tab ${filtro === key ? 'on' : ''}" data-filtro="${key}">${label}${n != null ? `<span class="count">${n}</span>` : ''}</button>`;

  const titles = {
    para_revisar: ['Para', 'revisar'],
    rehacer: ['Volviendo a', 'edición'],
    aprobado: ['Listos para', 'publicar'],
    todos: ['Todos los', 'videos'],
  };
  const [t1, t2] = titles[filtro];

  app.innerHTML = `
    ${topNav('queue')}
    <main class="queue">
      ${loadError ? `<div class="banner err">${esc(loadError)}</div>` : ''}
      <div class="q-head">
        <h1>${t1} <em>${t2}</em></h1>
        <div class="q-filters">
          <nav class="tabs" aria-label="Filtrar por estado">
            ${tab('para_revisar', 'Para revisar', count.para_revisar)}
            ${tab('rehacer', 'Hacer de nuevo', count.rehacer)}
            ${tab('aprobado', 'Aprobados', count.aprobado)}
            ${tab('todos', 'Todos')}
          </nav>
          ${proyectos.length ? `<select id="proyecto" aria-label="Proyecto"><option value="">Todos los proyectos</option>${proyectos.map((p) => `<option ${p === filtroProyecto ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>` : ''}
        </div>
      </div>
      ${count.rehacer ? `
        <div class="redo-bar panel">
          <div class="redo-txt"><b>${count.rehacer} video${count.rehacer === 1 ? '' : 's'} esperando correcciones</b>
            <div class="muted small">Claude lee tus comentarios y dibujos y te devuelve versiones nuevas.</div></div>
          <div class="redo-launch" data-lanzador="correcciones" data-boton="Mandar correcciones a Claude"></div>
        </div>` : ''}
      ${list.length ? `<div class="grid">${list.map(card).join('')}</div>` : emptyState(vids.length)}
    </main>`;

  $$('[data-filtro]').forEach((b) => (b.onclick = () => { filtro = b.dataset.filtro; renderQueue(); }));
  const sel = $('#proyecto');
  if (sel) sel.onchange = () => { filtroProyecto = sel.value; renderQueue(); };

  $$('.card').forEach((el) => {
    const video = DB.videos.find((v) => v.id === el.dataset.id);
    const ver = latest(video);
    const vid = $('video', el);
    el.addEventListener('mouseenter', () => { vid.play().catch(() => {}); });
    el.addEventListener('mouseleave', () => { vid.pause(); vid.currentTime = 0.1; });
    el.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      e.preventDefault();
      try {
        if (act === 'aprobar') { await setEstado(video, ver, 'aprobado'); toast(`“${video.titulo}” aprobado`, 'ok'); }
        if (act === 'rehacer') askRehacer(video, ver);
        if (act === 'reabrir') { await setEstado(video, ver, 'para_revisar'); toast('Volvió a “Para revisar”'); }
      } catch (err) { toast(err.message, 'err'); }
    });
  });
}

function card(video) {
  const ver = latest(video);
  const st = ESTADO[ver.estado];
  const pend = pendientes(ver);
  const href = `#/revisar/${encodeURIComponent(video.id)}/${ver.n}`;
  const actions = ver.estado === 'aprobado'
    ? `<button class="btn ghost sm" data-act="reabrir">Volver a revisar</button>`
    : ver.estado === 'rehacer'
      ? `<span class="muted small">Esperando la v${ver.n + 1} de Claude…</span>`
      : `<button class="btn sm" data-act="rehacer">Hacer de nuevo</button><button class="btn ok sm" data-act="aprobar">Aprobado</button>`;
  return `
    <article class="card" data-id="${esc(video.id)}">
      <a class="thumb" href="${href}" aria-label="Revisar ${esc(video.titulo)}">
        ${ver.falta ? '<div class="missing">Falta el archivo</div>' : `<video muted playsinline loop preload="metadata" src="${mediaUrl(ver.archivo)}#t=0.1"></video>`}
        <span class="vpill">v${ver.n}</span>
      </a>
      <div class="card-body">
        <a class="card-title" href="${href}">${esc(video.titulo)}</a>
        <div class="card-meta"><span class="dot ${st.cls}"></span>${st.label}${video.proyecto ? ` · ${esc(video.proyecto)}` : ''}</div>
        ${pend ? `<div class="card-note">${pend} comentario${pend > 1 ? 's' : ''} pendiente${pend > 1 ? 's' : ''}</div>` : ''}
        ${ver.notas ? `<div class="card-claude" title="${esc(ver.notas)}"><span class="clamp"><b>Claude:</b> ${esc(ver.notas)}</span></div>` : ''}
        <div class="card-actions">${actions}</div>
      </div>
    </article>`;
}

function emptyState(total) {
  if (total) {
    const msg = {
      para_revisar: 'No hay nada para revisar. Cuando Claude termine una edición aparece acá sola.',
      rehacer: 'No hay videos esperando correcciones.',
      aprobado: 'Todavía no aprobaste ningún video.',
      todos: 'No hay videos en este proyecto.',
    }[filtro];
    return `<div class="empty"><p>${msg}</p></div>`;
  }
  return `
    <div class="empty">
      <h2>Todavía no hay <em>videos</em></h2>
      <p>Armá un <a href="#/pedido">nuevo pedido</a> con tus videos en crudo y pedile a Claude que lo haga. Lo que edite aparece acá solo.</p>
      <p class="muted small">¿Querés probar el panel primero? En la terminal corré <code>npm run demo</code>.</p>
    </div>`;
}

// ───────────────────────── revisor ─────────────────────────
let R = null; // estado del revisor montado

const COLORS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#ffffff'];
const TOOLS = [
  ['none', 'cursor', 'Ninguna (V)'],
  ['circle', 'circle', 'Círculo (E)'],
  ['rect', 'rect', 'Rectángulo (R)'],
  ['arrow', 'arrow', 'Flecha (A)'],
  ['pen', 'pen', 'Lápiz (P)'],
  ['text', 'text', 'Texto (T)'],
];
const TOOL_KEYS = { v: 'none', e: 'circle', r: 'rect', a: 'arrow', p: 'pen', t: 'text' };

function unmountReviewer() {
  if (!R) return;
  cancelAnimationFrame(R.raf);
  window.removeEventListener('resize', R.onResize);
  document.removeEventListener('keydown', R.onKey);
  R = null;
}

function current() {
  const video = DB.videos.find((v) => v.id === R.id);
  return { video, ver: video && video.versiones.find((x) => x.n === R.n) };
}

function mountReviewer(video, ver) {
  unmountReviewer();
  app.innerHTML = `
    <div class="rv-root">
      <header class="top rv-top">
        <a class="back" href="#/" title="Volver a la cola">← Cola</a>
        <div class="rv-title"><strong>${esc(video.titulo)}</strong>${video.proyecto ? `<span class="muted small">${esc(video.proyecto)}</span>` : ''}</div>
        <div class="versions" id="versions"></div>
        <div class="spacer"></div>
        <span class="state" id="state"></span>
        <a class="btn ghost sm" id="dl" download title="Descargar">${ICON.download}<span>Descargar</span></a>
        <span id="rv-actions" class="rv-actions"></span>
      </header>
      <div class="rv">
        <aside class="tools" aria-label="Herramientas de dibujo">
          ${TOOLS.map(([k, ic, label]) => `<button class="tool ${k === 'none' ? 'on' : ''}" data-tool="${k}" title="${label}" aria-label="${label}">${ICON[ic]}</button>`).join('')}
          <div class="sep"></div>
          ${COLORS.map((c, i) => `<button class="swatch ${i === 0 ? 'on' : ''}" data-color="${c}" style="--c:${c}" title="Color" aria-label="Color ${c}"></button>`).join('')}
          <div class="sep"></div>
          <button class="tool" id="undo" title="Deshacer trazo (Ctrl+Z)" aria-label="Deshacer trazo">${ICON.undo}</button>
          <button class="tool" id="clear" title="Borrar dibujo" aria-label="Borrar dibujo">${ICON.trash}</button>
          <button class="tool" id="help" title="Atajos de teclado (?)" aria-label="Atajos de teclado">${ICON.help}</button>
        </aside>
        <section class="player">
          <div class="stage" id="stage">
            <div class="frame" id="frame">
              <video id="vid" playsinline preload="auto"></video>
              <canvas id="cv"></canvas>
            </div>
            <div class="shortcuts" id="shortcuts" hidden>
              <h3>Atajos</h3>
              <dl>
                <dt>Espacio</dt><dd>Play / pausa</dd>
                <dt>← →</dt><dd>Un cuadro atrás / adelante</dd>
                <dt>Shift + ← →</dt><dd>1 segundo</dd>
                <dt>I / O</dt><dd>Marcar entrada / salida</dd>
                <dt>C</dt><dd>Escribir comentario</dd>
                <dt>V E R A P T</dt><dd>Herramientas de dibujo</dd>
                <dt>Ctrl + Enter</dt><dd>Enviar comentario</dd>
                <dt>Esc</dt><dd>Limpiar selección</dd>
              </dl>
            </div>
          </div>
          <div class="controls">
            <button class="icon-btn" id="play" aria-label="Play">${ICON.play}</button>
            <span class="time" id="time">00:00.0 / 00:00.0</span>
            <div class="spacer"></div>
            <button class="icon-btn" id="mute" aria-label="Silenciar">${ICON.volume}</button>
            <input type="range" id="vol" min="0" max="1" step="0.05" value="1" aria-label="Volumen">
            <button class="chip" id="speed" title="Velocidad">1×</button>
          </div>
          <div class="timeline" id="tl" aria-label="Línea de tiempo">
            <div class="tl-track">
              <div class="tl-progress" id="tl-progress"></div>
              <div class="tl-draft" id="tl-draft"></div>
              <div id="tl-marks"></div>
              <div class="tl-head" id="tl-head"></div>
            </div>
          </div>
        </section>
        <aside class="comments">
          <div class="c-head">
            <div><span class="eyebrow">Comentarios</span> <span class="muted small" id="c-count"></span></div>
            <label class="toggle"><input type="checkbox" id="only-pend"> Solo pendientes</label>
          </div>
          <div class="c-scroll">
            <div id="c-notes"></div>
            <div id="c-list" class="c-list"></div>
          </div>
          <div class="composer">
            <div class="field">
              <textarea id="c-text" rows="3" placeholder="Escribí o dictá qué cambiar… (podés dibujar sobre el video)"></textarea>
              <button class="icon-btn mic" id="c-mic" title="Dictar" aria-label="Dictar">${ICON.mic}</button>
            </div>
            <div class="row">
              <span class="eyebrow">Esto está</span>
              <button class="chip" data-ver="bien">✓ Bien</button>
              <button class="chip" data-ver="mal">✗ Mal</button>
              <div class="spacer"></div>
              <span class="muted small" id="draft-info"></span>
            </div>
            <div class="row">
              <button class="chip" id="in">Entrada (I)</button>
              <button class="chip" id="out">Salida (O)</button>
              <button class="chip" id="clear-draft">Limpiar</button>
            </div>
            <button class="btn dark block" id="send">Comentar</button>
          </div>
        </aside>
      </div>
    </div>`;

  R = {
    id: video.id, n: ver.n, root: $('.rv-root'),
    video: $('#vid'), canvas: $('#cv'), frame: $('#frame'), stage: $('#stage'),
    tool: 'none', color: COLORS[0],
    draft: { shapes: [], t: null, tFin: null, veredicto: null },
    drawing: null, active: null, editing: null, onlyPend: false, src: null,
  };
  R.ctx = R.canvas.getContext('2d');
  const v = R.video;

  // reproducción
  const playBtn = $('#play');
  const togglePlay = () => (v.paused ? v.play() : v.pause());
  playBtn.onclick = togglePlay;
  v.addEventListener('play', () => { playBtn.innerHTML = ICON.pause; R.active = null; markActive(); });
  v.addEventListener('pause', () => (playBtn.innerHTML = ICON.play));
  v.addEventListener('loadedmetadata', () => { layout(); updateTimeline(); renderMarks(); });
  v.addEventListener('click', () => { if (R.tool === 'none') togglePlay(); });
  const speeds = [0.5, 1, 1.5, 2];
  $('#speed').onclick = (e) => {
    v.playbackRate = speeds[(speeds.indexOf(v.playbackRate) + 1) % speeds.length];
    e.currentTarget.textContent = v.playbackRate + '×';
  };
  const vol = $('#vol');
  vol.oninput = () => { v.volume = Number(vol.value); v.muted = v.volume === 0; $('#mute').innerHTML = v.muted ? ICON.mute : ICON.volume; };
  $('#mute').onclick = () => { v.muted = !v.muted; $('#mute').innerHTML = v.muted ? ICON.mute : ICON.volume; };

  // línea de tiempo (click y arrastre)
  const tl = $('#tl');
  const seekFromEvent = (e) => {
    const r = tl.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    if (v.duration) v.currentTime = x * v.duration;
  };
  tl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.mark')) return;
    tl.setPointerCapture(e.pointerId);
    seekFromEvent(e);
    const move = (ev) => seekFromEvent(ev);
    const up = () => { tl.removeEventListener('pointermove', move); tl.removeEventListener('pointerup', up); };
    tl.addEventListener('pointermove', move);
    tl.addEventListener('pointerup', up);
  });

  // herramientas
  $$('[data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
  $$('[data-color]').forEach((b) => (b.onclick = () => {
    R.color = b.dataset.color;
    $$('[data-color]').forEach((x) => x.classList.toggle('on', x === b));
    if (R.tool === 'none') setTool('circle');
  }));
  $('#undo').onclick = () => { R.draft.shapes.pop(); updateDraftInfo(); };
  $('#clear').onclick = () => { R.draft.shapes = []; updateDraftInfo(); };
  $('#help').onclick = () => { const s = $('#shortcuts'); s.hidden = !s.hidden; };
  setupDrawing();

  // composer
  const ta = $('#c-text');
  attachMic($('#c-mic'), ta);
  ta.addEventListener('focus', () => { if (!v.paused) v.pause(); });
  ta.addEventListener('input', updateDraftInfo);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendComment(); } });
  $$('[data-ver]').forEach((b) => (b.onclick = () => {
    R.draft.veredicto = R.draft.veredicto === b.dataset.ver ? null : b.dataset.ver;
    updateDraftInfo();
  }));
  $('#in').onclick = markIn;
  $('#out').onclick = markOut;
  $('#clear-draft').onclick = clearDraft;
  $('#send').onclick = sendComment;
  $('#only-pend').onchange = (e) => { R.onlyPend = e.target.checked; renderComments(); };

  R.onResize = layout;
  window.addEventListener('resize', R.onResize);
  R.onKey = onKey;
  document.addEventListener('keydown', R.onKey);

  const loop = () => { drawOverlay(); updateTimeline(); R.raf = requestAnimationFrame(loop); };
  R.raf = requestAnimationFrame(loop);

  updateReviewer();
  updateDraftInfo();
}

function updateReviewer() {
  const { video, ver } = current();
  if (!video || !ver) return;
  if (R.src !== ver.archivo) {
    R.src = ver.archivo;
    R.video.src = mediaUrl(ver.archivo);
    $('#dl').href = mediaUrl(ver.archivo);
  }
  const st = ESTADO[ver.estado];
  $('#state').className = 'state ' + st.cls;
  $('#state').textContent = st.label;
  $('#versions').innerHTML = video.versiones.map((x) =>
    `<a class="vbtn ${x.n === ver.n ? 'on' : ''}" href="#/revisar/${encodeURIComponent(video.id)}/${x.n}" title="${ESTADO[x.estado].label}"><span class="dot ${ESTADO[x.estado].cls}"></span>v${x.n}</a>`).join('');
  const isLatest = ver.n === latest(video).n;
  $('#rv-actions').innerHTML = !isLatest
    ? `<span class="muted small">Versión anterior</span>`
    : ver.estado === 'aprobado'
      ? `<button class="btn ghost sm" data-act="reabrir">Volver a revisar</button>`
      : `<button class="btn sm" data-act="rehacer" ${ver.estado === 'rehacer' ? 'disabled' : ''}>Hacer de nuevo</button><button class="btn ok sm" data-act="aprobar">Aprobado</button>`;
  $$('#rv-actions [data-act]').forEach((b) => (b.onclick = () => reviewerAction(b.dataset.act)));
  $('#c-notes').innerHTML = ver.notas ? `<div class="claude-note"><span class="eyebrow">Qué cambió Claude en la v${ver.n}</span><p>${esc(ver.notas)}</p></div>` : '';
  if (ver.falta) $('#c-notes').insertAdjacentHTML('afterbegin', '<div class="banner err">No encuentro el archivo de esta versión en videos/revision.</div>');
  if (!R.editing) renderComments();
  renderMarks();
}

function nextPending(excludeId) {
  return DB.videos
    .filter((v) => v.id !== excludeId && v.versiones.length && latest(v).estado === 'para_revisar')
    .sort((a, b) => latest(b).creado.localeCompare(latest(a).creado))[0];
}

function goNext(id) {
  const nx = nextPending(id);
  if (nx) location.hash = `#/revisar/${encodeURIComponent(nx.id)}/${latest(nx).n}`;
  else location.hash = '#/';
}

async function reviewerAction(act) {
  const { video, ver } = current();
  try {
    if (act === 'aprobar') {
      await setEstado(video, ver, 'aprobado');
      toast(`“${video.titulo}” aprobado`, 'ok');
      goNext(video.id);
    } else if (act === 'rehacer') {
      R.video.pause();
      askRehacer(video, ver, () => goNext(video.id));
    } else if (act === 'reabrir') {
      await setEstado(video, ver, 'para_revisar');
      toast('Volvió a “Para revisar”');
    }
  } catch (e) { toast(e.message, 'err'); }
}

// ── comentarios ──
function sortedComments(ver) {
  return [...ver.comentarios].sort((a, b) => (a.t ?? -1) - (b.t ?? -1) || a.creado.localeCompare(b.creado));
}

function tcLabel(c) {
  if (c.t == null) return 'General';
  return c.tFin != null ? `${fmt(c.t)} → ${fmt(c.tFin)}` : fmt(c.t);
}

function renderComments() {
  const { video, ver } = current();
  const pend = pendientes(ver);
  $('#c-count').textContent = `${ver.comentarios.length} · ${pend} pendiente${pend === 1 ? '' : 's'}`;
  const list = sortedComments(ver).filter((c) => !R.onlyPend || !c.resuelto);
  const box = $('#c-list');
  if (!list.length) {
    box.innerHTML = `<div class="c-empty">${ver.comentarios.length ? 'No quedan comentarios pendientes.' : 'Pausá en el momento justo, dibujá encima si hace falta y escribí qué cambiar.'}</div>`;
    return;
  }
  box.innerHTML = list.map((c) => `
    <div class="cm ${c.resuelto ? 'done' : ''} ${R.active === c.id ? 'active' : ''}" data-cid="${c.id}">
      <div class="cm-top">
        <button class="tc" data-act="seek">${tcLabel(c)}</button>
        ${c.veredicto === 'bien' ? '<span class="ver ok">✓ Bien</span>' : c.veredicto === 'mal' ? '<span class="ver bad">✗ Mal</span>' : ''}
        ${c.dibujo && c.dibujo.length ? `<span class="has-draw" title="Tiene dibujo">${ICON.pencil}</span>` : ''}
        <div class="spacer"></div>
        <span class="muted small">${esc(c.autor || 'Vos')}</span>
      </div>
      <div class="cm-text">${c.texto ? esc(c.texto) : '<span class="muted">(solo dibujo)</span>'}</div>
      <div class="cm-foot">
        <label class="toggle"><input type="checkbox" data-act="resolver" ${c.resuelto ? 'checked' : ''}> Resuelto</label>
        <div class="spacer"></div>
        <button class="link" data-act="editar">Editar</button>
        <button class="link" data-act="borrar">Borrar</button>
      </div>
    </div>`).join('');

  $$('.cm', box).forEach((el) => {
    const c = ver.comentarios.find((x) => x.id === el.dataset.cid);
    el.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      const url = verUrl(video.id, ver.n) + '/comentarios/' + c.id;
      try {
        if (act === 'resolver') { await api('PATCH', url, { resuelto: e.target.checked }); await refresh(true); return; }
        if (act === 'borrar') {
          if (!confirm('¿Borrar este comentario?')) return;
          await api('DELETE', url); await refresh(true); return;
        }
        if (act === 'editar') { editComment(el, c, url); return; }
        if (e.target.closest('textarea, .cm-edit')) return;
        selectComment(c);
      } catch (err) { toast(err.message, 'err'); }
    });
  });
}

function editComment(el, c, url) {
  R.editing = c.id;
  const text = $('.cm-text', el);
  text.innerHTML = `<div class="cm-edit"><textarea rows="3">${esc(c.texto)}</textarea><div class="row"><div class="spacer"></div><button class="btn ghost sm" data-e="cancel">Cancelar</button><button class="btn dark sm" data-e="save">Guardar</button></div></div>`;
  const ta = $('textarea', text);
  ta.focus();
  const done = async (save) => {
    try {
      if (save) await api('PATCH', url, { texto: ta.value });
    } catch (e) { toast(e.message, 'err'); }
    R.editing = null;
    await refresh(true);
    renderComments();
  };
  $('[data-e="save"]', text).onclick = (e) => { e.stopPropagation(); done(true); };
  $('[data-e="cancel"]', text).onclick = (e) => { e.stopPropagation(); done(false); };
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) done(true);
    if (e.key === 'Escape') { e.stopPropagation(); done(false); }
  });
}

function selectComment(c) {
  R.active = c.id;
  if (c.t != null) { R.video.pause(); R.video.currentTime = c.t; }
  markActive();
}

function markActive() {
  $$('.cm').forEach((el) => el.classList.toggle('active', el.dataset.cid === R.active));
  $$('.mark').forEach((el) => el.classList.toggle('active', el.dataset.cid === R.active));
}

// ── timeline ──
function renderMarks() {
  const box = $('#tl-marks');
  const d = R.video.duration;
  if (!box || !d) return;
  const { ver } = current();
  box.innerHTML = ver.comentarios.filter((c) => c.t != null).map((c) => {
    const left = (c.t / d) * 100;
    const cls = ['mark', c.resuelto ? 'done' : '', c.veredicto || '', R.active === c.id ? 'active' : ''].join(' ');
    const title = esc(`${tcLabel(c)} — ${c.texto || 'dibujo'}`);
    return c.tFin != null
      ? `<button class="${cls} range" data-cid="${c.id}" style="left:${left}%;width:${((c.tFin - c.t) / d) * 100}%" title="${title}"></button>`
      : `<button class="${cls}" data-cid="${c.id}" style="left:${left}%" title="${title}"></button>`;
  }).join('');
  $$('.mark', box).forEach((m) => (m.onclick = (e) => {
    e.stopPropagation();
    const c = ver.comentarios.find((x) => x.id === m.dataset.cid);
    selectComment(c);
    $(`.cm[data-cid="${c.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }));
}

function updateTimeline() {
  const v = R.video;
  const d = v.duration || 0;
  const p = d ? (v.currentTime / d) * 100 : 0;
  $('#tl-progress').style.width = p + '%';
  $('#tl-head').style.left = p + '%';
  $('#time').textContent = `${fmt(v.currentTime)} / ${fmt(d)}`;
  const dr = $('#tl-draft');
  const { t, tFin } = R.draft;
  if (d && t != null) {
    const end = tFin ?? t;
    dr.style.display = 'block';
    dr.style.left = (Math.min(t, end) / d) * 100 + '%';
    dr.style.width = Math.max(0.4, (Math.abs(end - t) / d) * 100) + '%';
  } else dr.style.display = 'none';
}

// ── dibujo ──
function layout() {
  const v = R.video;
  const stage = R.stage.getBoundingClientRect();
  const W = v.videoWidth || 9;
  const H = v.videoHeight || 16;
  const s = Math.min(stage.width / W, stage.height / H);
  const w = Math.floor(W * s);
  const h = Math.floor(H * s);
  R.frame.style.width = w + 'px';
  R.frame.style.height = h + 'px';
  const dpr = window.devicePixelRatio || 1;
  R.canvas.width = w * dpr;
  R.canvas.height = h * dpr;
  R.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  R.cw = w;
  R.ch = h;
}

function setTool(t) {
  R.tool = t;
  $$('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  R.canvas.classList.toggle('drawing', t !== 'none');
}

function setupDrawing() {
  const cv = R.canvas;
  const pos = (e) => {
    const r = cv.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const lockTime = () => {
    R.video.pause();
    if (R.draft.t == null) R.draft.t = R.video.currentTime;
    R.active = null;
    markActive();
  };
  cv.addEventListener('pointerdown', (e) => {
    if (R.tool === 'none') return;
    e.preventDefault();
    lockTime();
    const [x, y] = pos(e);
    if (R.tool === 'text') {
      const text = prompt('Texto para poner sobre el video:');
      if (text && text.trim()) R.draft.shapes.push({ type: 'text', color: R.color, x1: x, y1: y, text: text.trim().slice(0, 120) });
      updateDraftInfo();
      return;
    }
    cv.setPointerCapture(e.pointerId);
    R.drawing = R.tool === 'pen'
      ? { type: 'pen', color: R.color, pts: [[x, y]] }
      : { type: R.tool, color: R.color, x1: x, y1: y, x2: x, y2: y };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!R.drawing) return;
    const [x, y] = pos(e);
    if (R.drawing.type === 'pen') R.drawing.pts.push([x, y]);
    else { R.drawing.x2 = x; R.drawing.y2 = y; }
  });
  const finish = () => {
    if (!R.drawing) return;
    const d = R.drawing;
    R.drawing = null;
    const tiny = d.type === 'pen' ? d.pts.length < 2 : Math.hypot(d.x2 - d.x1, d.y2 - d.y1) < 0.01;
    if (!tiny) {
      if (d.type === 'pen') d.pts = d.pts.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
      R.draft.shapes.push(d);
    }
    updateDraftInfo();
  };
  cv.addEventListener('pointerup', finish);
  cv.addEventListener('pointercancel', finish);
}

function drawShape(ctx, s, w, h) {
  const lw = Math.max(2.5, w * 0.007);
  ctx.save();
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,.45)';
  ctx.shadowBlur = lw * 1.5;
  const X = (x) => x * w;
  const Y = (y) => y * h;
  if (s.type === 'circle') {
    ctx.beginPath();
    ctx.ellipse(X((s.x1 + s.x2) / 2), Y((s.y1 + s.y2) / 2), Math.abs(X(s.x2) - X(s.x1)) / 2, Math.abs(Y(s.y2) - Y(s.y1)) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (s.type === 'rect') {
    ctx.strokeRect(X(Math.min(s.x1, s.x2)), Y(Math.min(s.y1, s.y2)), Math.abs(X(s.x2) - X(s.x1)), Math.abs(Y(s.y2) - Y(s.y1)));
  } else if (s.type === 'arrow') {
    const x1 = X(s.x1), y1 = Y(s.y1), x2 = X(s.x2), y2 = Y(s.y2);
    const a = Math.atan2(y2 - y1, x2 - x1);
    const hl = lw * 5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.moveTo(x2 - hl * Math.cos(a - 0.5), y2 - hl * Math.sin(a - 0.5));
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(a + 0.5), y2 - hl * Math.sin(a + 0.5));
    ctx.stroke();
  } else if (s.type === 'pen' && s.pts && s.pts.length) {
    ctx.beginPath();
    ctx.moveTo(X(s.pts[0][0]), Y(s.pts[0][1]));
    for (const [x, y] of s.pts.slice(1)) ctx.lineTo(X(x), Y(y));
    ctx.stroke();
  } else if (s.type === 'text') {
    const fs = Math.max(14, w * 0.05);
    ctx.font = `700 ${fs}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.shadowBlur = 0;
    ctx.lineWidth = fs * 0.18;
    ctx.strokeStyle = 'rgba(0,0,0,.75)';
    ctx.strokeText(s.text, X(s.x1), Y(s.y1));
    ctx.fillText(s.text, X(s.x1), Y(s.y1));
  }
  ctx.restore();
}

function visibleShapes() {
  const { ver } = current() || {};
  if (!ver) return [];
  const out = [...R.draft.shapes];
  if (R.drawing) out.push(R.drawing);
  const t = R.video.currentTime;
  for (const c of ver.comentarios) {
    if (!c.dibujo || !c.dibujo.length || c.t == null) continue;
    const show = R.active
      ? R.active === c.id
      : !c.resuelto && t >= c.t - 0.05 && t <= (c.tFin ?? c.t + 1);
    if (show) out.push(...c.dibujo);
  }
  return out;
}

function drawOverlay() {
  if (!R.cw) return;
  R.ctx.clearRect(0, 0, R.cw, R.ch);
  for (const s of visibleShapes()) drawShape(R.ctx, s, R.cw, R.ch);
}

// Captura del cuadro + dibujo, para que Claude vea exactamente lo que marcaste.
function captureFrame(shapes) {
  const v = R.video;
  if (!v.videoWidth) return null;
  const scale = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight));
  const w = Math.round(v.videoWidth * scale);
  const h = Math.round(v.videoHeight * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  try {
    ctx.drawImage(v, 0, 0, w, h);
    for (const s of shapes) drawShape(ctx, s, w, h);
    return c.toDataURL('image/jpeg', 0.82);
  } catch { return null; }
}

function seekTo(t) {
  return new Promise((resolve) => {
    const v = R.video;
    if (Math.abs(v.currentTime - t) < 0.02) return resolve();
    const done = () => { v.removeEventListener('seeked', done); resolve(); };
    v.addEventListener('seeked', done);
    v.currentTime = t;
    setTimeout(done, 1500);
  });
}

// ── borrador del comentario ──
function updateDraftInfo() {
  if (!R) return;
  const d = R.draft;
  $$('[data-ver]').forEach((b) => b.classList.toggle('on', b.dataset.ver === d.veredicto));
  $('#in').classList.toggle('on', d.t != null && d.tFin != null);
  $('#out').classList.toggle('on', d.tFin != null);
  const bits = [];
  if (d.shapes.length) bits.push(`${d.shapes.length} trazo${d.shapes.length > 1 ? 's' : ''}`);
  $('#draft-info').textContent = bits.join(' · ');
  const t = d.t ?? R.video.currentTime;
  $('#send').textContent = d.tFin != null ? `Comentar de ${fmt(t)} a ${fmt(d.tFin)}` : `Comentar en ${fmt(t)}`;
}

function markIn() {
  R.draft.t = R.video.currentTime;
  if (R.draft.tFin != null && R.draft.tFin <= R.draft.t) R.draft.tFin = null;
  updateDraftInfo();
}
function markOut() {
  const now = R.video.currentTime;
  if (R.draft.t == null) R.draft.t = 0;
  if (now <= R.draft.t) { R.draft.tFin = R.draft.t; R.draft.t = now; } else R.draft.tFin = now;
  if (R.draft.tFin === R.draft.t) R.draft.tFin = null;
  updateDraftInfo();
}
function clearDraft() {
  R.draft = { shapes: [], t: null, tFin: null, veredicto: null };
  updateDraftInfo();
}

async function sendComment() {
  const { video, ver } = current();
  const texto = $('#c-text').value.trim();
  const d = R.draft;
  if (!texto && !d.shapes.length && !d.veredicto) { $('#c-text').focus(); toast('Escribí algo, dibujá o marcá Bien / Mal'); return; }
  const btn = $('#send');
  btn.disabled = true;
  try {
    const t = d.t ?? R.video.currentTime;
    R.video.pause();
    await seekTo(t);
    const imagen = captureFrame(d.shapes);
    await api('POST', verUrl(video.id, ver.n) + '/comentarios', { t, tFin: d.tFin, texto, veredicto: d.veredicto, dibujo: d.shapes, imagen });
    $('#c-text').value = '';
    clearDraft();
    setTool('none');
    await refresh(true);
    toast('Comentario guardado');
  } catch (e) { toast(e.message, 'err'); }
  finally { btn.disabled = false; updateDraftInfo(); }
}

// ── teclado ──
function onKey(e) {
  if (!R || $('.modal-bg')) return;
  const typing = e.target.closest('textarea, input[type="text"], select');
  if (typing) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  const v = R.video;
  const k = e.key.toLowerCase();
  if (e.key === ' ') { e.preventDefault(); v.paused ? v.play() : v.pause(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    v.pause();
    const step = e.shiftKey ? 1 : 1 / 30;
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + (e.key === 'ArrowLeft' ? -step : step)));
  }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); sendComment(); }
  else if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); R.draft.shapes.pop(); updateDraftInfo(); }
  else if (e.ctrlKey || e.metaKey || e.altKey) return;
  else if (k === 'i') markIn();
  else if (k === 'o') markOut();
  else if (k === 'c') { e.preventDefault(); $('#c-text').focus(); }
  else if (TOOL_KEYS[k]) setTool(TOOL_KEYS[k]);
  else if (e.key === '?') { const s = $('#shortcuts'); s.hidden = !s.hidden; }
  else if (e.key === 'Escape') { R.active = null; markActive(); setTool('none'); $('#shortcuts').hidden = true; }
  if (['i', 'o'].includes(k) || e.key.startsWith('Arrow')) updateDraftInfo();
}

// Mantener el botón "Comentar en …" al día mientras se reproduce.
setInterval(() => { if (R) updateDraftInfo(); }, 250);

refresh(true);
