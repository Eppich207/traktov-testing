// Historial de incursiones (backend/raids.py): la pestaña Incursiones y el recorrido en el mapa. El recorrido son las capturas
// de esa partida, en orden: entre una y otra se dibuja una recta, porque el camino exacto no se sabe.
window.TT = window.TT || {};
TT.incursiones = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let app = null, lista = [], viendo = null, encuadrar = false, filtro = '';

  const hora = (t) => new Date(t).toLocaleTimeString(TX.local, { hour: '2-digit', minute: '2-digit' });
  const dia = (t) => new Date(t).toLocaleDateString(TX.local, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const dura = (r) => (r.start && r.end ? r.end - r.start : 0);
  const tiempo = (ms) => { const m = Math.round(ms / 60e3); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  const metros = (r) => r.trail.reduce((s, x, i, L) => (i ? s + Math.hypot(x[1] - L[i - 1][1], x[3] - L[i - 1][3]) : 0), 0);
  const cfgDe = (r) => (r.map ? app.mapaDe(r.map) : null);
  const lugar = (r) => { const c = cfgDe(r); return c ? app.nombreMapa(c) : r.map || TX('Mapa desconocido'); };

  async function cargar() {
    try { lista = (await TT.remote.getJSON('/api/raids')).raids; } catch (e) { return; }
    if (viendo && !lista.some((r) => r.id === viendo)) viendo = null;
    pintar();
    app.dibujar();
  }

  // ----- mapa -----
  // Se dibuja la incursión elegida en el historial o, si no hay, la última.
  function dibujar(cfg, visible) {
    const r = viendo ? lista.find((x) => x.id === viendo) : visible ? lista[0] : null;
    // Sin registros no se sabe el mapa: vale el que está abierto, igual que con tu posición.
    const va = r && r.trail.length && (cfgDe(r) ? cfgDe(r).key === cfg.key : !r.map);
    TT.mapview.setTrail(va ? r.trail.map((x, i) => ({ p: x.slice(1), n: i + 1, texto: `${i + 1} · ${new Date(x[0]).toLocaleTimeString(TX.local)}` })) : null, va && encuadrar);
    if (va) encuadrar = false;
    const nota = $('#m-recorrido-nota');
    nota.classList.toggle('hidden', !viendo);
    if (viendo) nota.innerHTML = TX`Recorrido en ${esc(lugar(r))}, ${esc(new Date(r.load).toLocaleDateString(TX.local))} ${hora(r.load)} <button class="btn small" data-recorrido-fin>Volver a la actual</button>`;
  }
  // Una captura nueva manda: el mapa vuelve a la partida de ahora.
  const soltar = () => { viendo = null; };

  // ----- pestaña -----
  function resumen(L) {
    const conTiempo = L.filter(dura), total = conTiempo.reduce((s, r) => s + dura(r), 0), marcadas = L.filter((r) => r.result), vivas = marcadas.filter((r) => r.result === 'vivo').length;
    const dato = (v, t) => `<div class="in-dato"><b>${v}</b><span>${t}</span></div>`;
    return dato(L.length, TX('incursiones')) + dato(marcadas.length ? `${Math.round(100 * vivas / marcadas.length)} %` : '—', TX`sobrevividas (${marcadas.length} marcadas)`)
      + dato(total ? tiempo(total) : '—', TX('en partida')) + dato(conTiempo.length ? tiempo(total / conTiempo.length) : '—', TX('duración media'));
  }
  function fila(r) {
    const partes = [r.end && r.start ? `${hora(r.start)}–${hora(r.end)} · ${tiempo(dura(r))}` : hora(r.start || r.load)];
    if (r.trail.length) partes.push(r.trail.length > 1 ? TX`${r.trail.length} capturas · al menos ${Math.round(metros(r))} m` : TX('1 captura'));
    const res = (k, t) => `<button data-in-res="${k}" class="${r.result === k ? 'active ' + k : ''}" aria-pressed="${r.result === k}">${t}</button>`;
    const mapa = r.loose ? `<select data-in-mapa aria-label="${esc(TX('Mapa'))}"><option value="">${esc(TX('Mapa desconocido'))}</option>${app.mapas().map((c) => `<option value="${esc(c.key)}" ${cfgDe(r) && cfgDe(r).key === c.key ? 'selected' : ''}>${esc(app.nombreMapa(c))}</option>`).join('')}</select>` : `<b>${esc(lugar(r))}</b>`;
    return `<div class="in-fila" data-in="${esc(r.id)}"><div class="in-que">${mapa}<small>${partes.join(' · ')}</small></div>
      <div class="seg">${res('vivo', TX('Sobreviví'))}${res('muerto', TX('Morí'))}</div>
      <input type="text" data-in-nota maxlength="300" value="${esc(r.note)}" placeholder="${esc(TX('Nota…'))}" aria-label="${esc(TX('Nota'))}">
      <button class="btn small" data-in-ver ${r.trail.length ? '' : `disabled title="${esc(TX('Sin capturas en esta incursión'))}"`}>${TX('Ver recorrido')}</button>
      <button class="btn small" data-in-x title="${esc(TX('Quitar del historial'))}" aria-label="${esc(TX('Quitar del historial'))}">×</button></div>`;
  }
  function pintar() {
    const caja = $('#in-lista');
    if (!caja) return;
    // Mientras escribe una nota no se rearma la lista: perdería lo escrito.
    if (caja.contains(document.activeElement) && document.activeElement.matches('input')) { pintar.pendiente = true; return; }
    pintar.pendiente = false;
    const deModo = lista.filter((r) => !r.mode || r.mode === TT.settings.mode), claves = [...new Set(deModo.map((r) => (cfgDe(r) || {}).key || ''))].filter(Boolean);
    if (filtro && !claves.includes(filtro)) filtro = '';
    $('#in-filtro').innerHTML = `<option value="">${esc(TX('Todos los mapas'))}</option>` + app.mapas().filter((c) => claves.includes(c.key)).map((c) => `<option value="${esc(c.key)}" ${c.key === filtro ? 'selected' : ''}>${esc(app.nombreMapa(c))}</option>`).join('');
    const L = deModo.filter((r) => !filtro || (cfgDe(r) || {}).key === filtro);
    $('#in-resumen').innerHTML = L.length ? resumen(L) : '';
    let ultimo = '';
    caja.innerHTML = L.map((r) => { const d = dia(r.load), h = d !== ultimo ? `<h3>${esc(d)}</h3>` : ''; ultimo = d; return h + fila(r); }).join('')
      || TX('<p class="muted">Todavía no hay incursiones en este modo. Aparecen solas cuando juegas, con los registros del juego conectados en Sincronizar.</p>');
  }
  async function anotar(id, cambios) {
    try { await TT.remote.postJSON('/api/raids', Object.assign({ id }, cambios)); } catch (e) { app.aviso(TX('No pude guardar el cambio.')); }
  }
  function ver(id) {
    const r = lista.find((x) => x.id === id);
    viendo = id; encuadrar = true;
    app.abrirMapa(cfgDe(r));
  }
  function enlazar() {
    $('#in-filtro').addEventListener('change', (e) => { filtro = e.target.value; pintar(); });
    const caja = $('#in-lista');
    caja.addEventListener('click', (e) => {
      const f = e.target.closest('[data-in]'), b = e.target.closest('button');
      if (!f || !b) return;
      const id = f.dataset.in, r = lista.find((x) => x.id === id);
      if (b.dataset.inRes) anotar(id, { result: r.result === b.dataset.inRes ? '' : b.dataset.inRes });
      else if ('inVer' in b.dataset) ver(id);
      else if ('inX' in b.dataset) anotar(id, { deleted: true }).then(() => app.aviso(TX('Quitada del historial.'), { label: TX('Deshacer'), run: () => anotar(id, { deleted: false }) }));
    });
    caja.addEventListener('change', (e) => {
      const f = e.target.closest('[data-in]');
      if (!f) return;
      if ('inNota' in e.target.dataset) anotar(f.dataset.in, { note: e.target.value.trim() });
      if ('inMapa' in e.target.dataset) anotar(f.dataset.in, { map: app.nameIdDe(e.target.value) });
    });
    caja.addEventListener('focusout', () => setTimeout(() => { if (pintar.pendiente) pintar(); }, 0));
  }

  // app: {mapaDe(nameId), nameIdDe(key), mapas(), nombreMapa(cfg), abrirMapa(cfg), dibujar(), aviso(texto, accion)}
  function iniciar(a) {
    app = a;
    if (!TT.remote.isRemote) { $('#tab-raids').classList.remove('hidden'); enlazar(); }
    $('#m-recorrido-nota').addEventListener('click', (e) => { if (e.target.closest('[data-recorrido-fin]')) { viendo = null; app.dibujar(); } });
    return cargar();
  }
  return { iniciar, cargar, dibujar, soltar, pintar: () => { if (app) pintar(); }, listo: () => !!app };
})();
