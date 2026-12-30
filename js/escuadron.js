// Modo escuadrón: los compañeros se ven en el mapa con cada captura que sacan. Los mensajes van cifrados de PC a PC: la clave
// sale del código del escuadrón y ese código no se envía, así que el servidor (carpeta servidor-escuadron) no puede leerlos.
// La posición se comparte solo mientras estás en un escuadrón. El celular recibe la lista ya lista desde el PC.
window.TT = window.TT || {};
TT.escuadron = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const LETRAS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';          // 32, sin las que se confunden (0, 1, I, O)
  const COLORES = ['#4fc3f7', '#aed581', '#ffd54f', '#ce93d8', '#ff8a65', '#80cbc4', '#f48fb1', '#e6ee9c'];
  const VIEJO = 4 * 60e3, OLVIDO = 45 * 60e3, VOLVER = 12 * 3600e3; // ms: se ve tenue · ya no se dibuja · al reabrir la app se vuelve a entrar
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const azar = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
  const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  let app = null, servidor = '', servidorBase = '';
  let sala = null;          // {id, clave, yo (de esta ventana), es, estado}
  let gente = new Map();    // miembro -> {i, n, k, p, r, t}
  let delPc = null;         // en el celular: la lista que manda el PC
  let turno = 0, cadena = Promise.resolve();

  const limpio = (c) => String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const valido = (c) => c.length === 12 && [...c].every((x) => LETRAS.includes(x));
  const conGuiones = (c) => c.match(/.{4}/g).join('-');
  const guardado = () => TT.settings.escuadron || {};
  const guardar = (x) => { TT.settings.escuadron = Object.assign({}, guardado(), x); TT.saveSettings(); };
  const nombre = () => (guardado().nombre || TT.progress.name || 'PMC').slice(0, 24);
  // Quién soy, para no verme a mí mismo ni dos veces a quien tiene dos ventanas abiertas.
  const persona = () => { if (!guardado().persona) guardar({ persona: azar(8) }); return guardado().persona; };

  async function claves(codigo) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(codigo), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('traktov-escuadron-1'), iterations: 300000 }, base, 384);
    return { id: hex(bits.slice(0, 16)), clave: await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  // El mensaje va atado a la sala y a quien lo manda: el servidor no puede hacerlo pasar por otro.
  const atado = (s, m) => new TextEncoder().encode(s.id + m);
  async function cerrar(s, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: atado(s, s.yo) }, s.clave, new TextEncoder().encode(JSON.stringify(obj))));
    const u = new Uint8Array(12 + c.length); u.set(iv); u.set(c, 12);
    return b64(u);
  }
  async function abrir(s, m, texto) {
    const u = deB64(texto);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12), additionalData: atado(s, m) }, s.clave, u.slice(12))));
  }
  const numeros = (a, n) => Array.isArray(a) && a.length === n && a.every((x) => typeof x === 'number' && Number.isFinite(x));

  // ----- conexión -----
  const url = (s) => `${servidor}/v1/${s.id}?m=${s.yo}`;
  async function entrar(codigo) {
    salir(true);
    const mio = ++turno, k = await claves(codigo);
    if (mio !== turno) return;
    sala = { ...k, codigo, yo: azar(8), estado: 'conectando', es: null };
    guardar({ codigo, desde: Date.now() });
    conectar(sala);
    cambio();
  }
  function conectar(s) {
    if (s !== sala) return;
    const es = (s.es = new EventSource(url(s)));
    // Los mensajes se descifran de a uno y en orden: uno viejo no puede pisar a uno nuevo.
    const enOrden = (f) => (ev) => { cadena = cadena.then(() => (s === sala ? f(JSON.parse(ev.data)) : null)).catch((e) => console.warn('escuadron', e)); };
    es.addEventListener('hola', enOrden(async (d) => {
      for (const m of [...gente.keys()]) if (!d.members.some((x) => x.m === m)) gente.delete(m);
      for (const x of d.members) await recibido(s, x);
      if (s !== sala) return;
      s.estado = 'conectado';
      cambio();
      enviar();
    }));
    es.addEventListener('msg', enOrden(async (d) => { await recibido(s, d); cambio(); }));
    es.addEventListener('sale', enOrden((d) => { const g = gente.get(d.m); gente.delete(d.m); if (g && !visibles().some((x) => x.i === g.i)) app.aviso(TX`${g.n} salió del escuadrón`); cambio(); }));
    es.onerror = () => {
      if (s !== sala) return;
      s.estado = 'error';
      cambio();
      // El navegador reintenta solo si se cortó; si el servidor rechazó la conexión, hay que volver a pedirla.
      if (es.readyState === 2) setTimeout(() => conectar(s), 8000);
    };
  }
  async function recibido(s, { m, d, age }) {
    let x;
    try { x = await abrir(s, m, d); } catch (e) { return; }      // no es de este escuadrón o está alterado
    if (s !== sala || !x || typeof x.i !== 'string' || x.i === persona()) return;
    const antes = gente.get(m), p = numeros(x.p, 3) ? x.p : null;
    const nuevo = !antes && !visibles().some((g) => g.i === x.i);
    gente.set(m, { i: x.i, n: String(x.n || 'PMC').slice(0, 24), k: typeof x.k === 'string' ? x.k : '', p, r: numeros(x.r, 4) ? x.r : null, t: p ? Date.now() - (Number(age) || 0) - (Number(x.a) || 0) : 0 });
    if (nuevo && s.estado === 'conectado') app.aviso(TX`${gente.get(m).n} está en el escuadrón`);
  }
  // Mi nombre y mi última posición. La hora va como «hace cuánto»: los relojes de dos PC no coinciden.
  async function enviar() {
    const s = sala;
    if (!s || s.estado !== 'conectado') return;
    const yo = app.yo(), a = yo && Date.now() - yo.t;
    const x = { i: persona(), n: nombre() };
    if (yo && a < OLVIDO) Object.assign(x, { k: yo.k, p: yo.p, r: yo.r, a });
    try {
      const cuerpo = await cerrar(s, x);
      if (s === sala) await fetch(url(s), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: cuerpo });
    } catch (e) { /* sin conexión: al volver se manda de nuevo */ }
  }
  function salir(callado) {
    turno++;
    if (sala) {
      if (sala.es) sala.es.close();
      navigator.sendBeacon(url(sala), '');
      fetch(url(sala), { method: 'POST', body: '', keepalive: true }).catch(() => {});
    }
    sala = null; gente = new Map();
    if (!callado) { guardar({ codigo: '', desde: 0 }); cambio(); }
  }

  // ----- lo que se ve -----
  // Una entrada por persona (la más reciente), siempre en el mismo orden: así todos ven los mismos colores.
  function visibles() {
    if (delPc) return delPc;
    const por = new Map();
    for (const g of gente.values()) if (!por.has(g.i) || por.get(g.i).t < g.t) por.set(g.i, g);
    const orden = [...por.keys(), persona()].sort();
    return [...por.values()].map((g) => Object.assign({}, g, { c: COLORES[orden.indexOf(g.i) % COLORES.length] })).sort((a, b) => a.n.localeCompare(b.n));
  }
  const activo = () => !!(sala || delPc);
  const hace = (t) => { const m = Math.floor((Date.now() - t) / 60e3); return m < 1 ? TX('ahora') : TX`hace ${m} min`; };
  function dibujar(key) {
    if (!activo() && !dibujar.hubo) return;
    dibujar.hubo = activo();
    TT.mapview.setSquad(visibles().filter((g) => g.p && g.k === key && Date.now() - g.t < OLVIDO).map((g) => {
      const piso = TT.mapview.floorFor(g.p);
      return { p: g.p, rot: g.r, color: g.c, viejo: Date.now() - g.t > VIEJO, nombre: esc(g.n) + (piso !== TT.mapview.getFloor() ? ` <small>${esc(TX(piso) || TX('Planta principal'))}</small>` : '') };
    }));
  }
  function panel() {
    const caja = $('#m-escuadron');
    if (!caja) return;
    const L = visibles(), yo = app.yo();
    $('#m-escuadron-panel').classList.toggle('hidden', !activo());
    $('#m-escuadron-n').textContent = L.length || '';
    const fila = (g) => {
      let donde = TX('Todavía sin posición');
      if (g.p && Date.now() - g.t < OLVIDO) {
        const cerca = yo && yo.k === g.k;
        donde = (cerca ? `<b>${Math.round(Math.hypot(g.p[0] - yo.p[0], g.p[2] - yo.p[2]))} m</b> ${esc(app.lado(g.p))}` : esc(app.mapa(g.k))) + ` · ${hace(g.t)}`;
      }
      return `<div class="es-fila"><i style="background:${g.c}"></i><span><b>${esc(g.n)}</b><small>${donde}</small></span></div>`;
    };
    const mal = sala && sala.estado === 'error' ? TX('<p class="muted small">Sin conexión con el servidor. Reintentando…</p>') : '';
    caja.innerHTML = mal + (L.length ? L.map(fila).join('') : TX('<p class="muted small">Todavía no hay nadie más. Pásales el código a tus compañeros.</p>'));
    const b = $('#m-escuadron-btn');
    b.classList.toggle('active', !!sala);
  }
  function cambio() {
    panel();
    app.dibujar();
    if (abierto()) dialogo();
  }

  // ----- ventana -----
  const abierto = () => !!$('#modal:not(.hidden) #es-dialogo');
  function dialogo() {
    const antes = abierto() && { n: $('#es-nombre').value, c: $('#es-codigo') && $('#es-codigo').value, u: $('#es-url').value, d: $('#es-dialogo details').open, f: document.activeElement && document.activeElement.id };
    const estado = !sala ? '' : { conectando: TX('Conectando…'), conectado: TX('Conectado'), error: TX`No responde el servidor (${esc(servidor.replace(/^https?:\/\//, ''))}). Reintentando…` }[sala.estado];
    $('#modal-body').innerHTML = TX`<div id="es-dialogo" class="es-dialogo"><h3>👥 Escuadrón</h3>
      <p>Tus compañeros aparecen en tu mapa, y tú en el suyo, con cada captura que saquen en la partida.</p>
      <label>Tu nombre <input id="es-nombre" type="text" maxlength="24" value="${esc(nombre())}"></label>
      ${sala ? TX`<div class="es-codigo"><code>${conGuiones(sala.codigo)}</code><button class="btn small" data-es="copiar">Copiar código</button></div>
        <p class="status" role="status">${estado}</p>
        ${visibles().length ? `<p>${visibles().map((g) => `<span class="es-chip"><i style="background:${g.c}"></i>${esc(g.n)}</span>`).join('')}</p>` : TX('<p class="muted">Todavía no hay nadie más. Pásales el código a tus compañeros.</p>')}
        <div class="row"><button class="btn danger" data-es="salir">Salir del escuadrón</button></div>`
        : TX`<div class="row"><button class="btn primary" data-es="crear">Crear escuadrón</button></div>
        <form id="es-entrar" class="row"><input id="es-codigo" type="text" placeholder="XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" aria-label="Código del escuadrón"><button class="btn">Entrar con un código</button></form>
        <p id="es-error" class="status" role="alert"></p>`}
      <p class="muted small">Quien tenga el código ve tu nombre, tu mapa y tu posición mientras estés en el escuadrón. Van cifrados: el servidor no puede leerlos ni los guarda.</p>
      <details><summary class="muted small">Servidor</summary><form id="es-servidor" class="row"><input id="es-url" type="text" value="${esc(servidor)}" aria-label="Servidor"><button class="btn small">Cambiar</button></form>
        <p class="muted small">Todo el escuadrón tiene que usar el mismo. Vacío: ${esc(servidorBase)}</p></details></div>`;
    $('#modal').classList.remove('hidden');
    if (!antes) return;
    $('#es-nombre').value = antes.n;
    $('#es-url').value = antes.u;
    $('#es-dialogo details').open = antes.d;
    if (antes.c && $('#es-codigo')) $('#es-codigo').value = antes.c;
    if (antes.f && $('#' + antes.f)) $('#' + antes.f).focus();
  }
  function enlazar() {
    $('#m-escuadron-btn').classList.remove('hidden');
    $('#m-escuadron-btn').addEventListener('click', dialogo);
    const m = $('#modal-body');
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-es]');
      if (!b) return;
      if (b.dataset.es === 'crear') entrar([...crypto.getRandomValues(new Uint8Array(12))].map((x) => LETRAS[x % 32]).join(''));
      if (b.dataset.es === 'salir') salir();
      if (b.dataset.es === 'copiar') navigator.clipboard.writeText(conGuiones(sala.codigo)).then(() => app.aviso(TX('Código copiado.')), () => app.aviso(TX('No pude copiarlo: escríbelo a mano.')));
    });
    m.addEventListener('submit', async (e) => {
      if (e.target.id === 'es-entrar') {
        e.preventDefault();
        const c = limpio($('#es-codigo').value);
        if (valido(c)) entrar(c); else $('#es-error').textContent = TX('Ese código no es válido: son 12 letras y números.');
      } else if (e.target.id === 'es-servidor') {
        e.preventDefault();
        try { await TT.remote.postJSON('/api/config', { squadServer: $('#es-url').value }); } catch (x) { return app.aviso(TX('Esa dirección no sirve. Tiene que empezar con https://')); }
        location.reload();   // la página solo puede conectarse al servidor con el que se abrió
      }
    });
    m.addEventListener('change', (e) => { if (e.target.id === 'es-nombre') { guardar({ nombre: e.target.value.trim() }); enviar(); } });
    window.addEventListener('pagehide', () => salir(true));
    setInterval(() => { if (activo()) { panel(); app.dibujar(); } }, 30e3);
  }

  // app: {yo() -> {k, p, r, t} o null, lado(p), mapa(k), aviso(texto), dibujar()}
  function iniciar(a, cfg) {
    app = a;
    if (!cfg) return;                                   // el celular solo muestra
    if (!cfg.squadServer || !window.crypto || !crypto.subtle) return;
    servidor = cfg.squadServer; servidorBase = cfg.squadServerDefault;
    enlazar();
    const g = guardado();
    if (g.codigo && valido(g.codigo) && Date.now() - g.desde < VOLVER) entrar(g.codigo);
  }
  const paraCelular = () => (sala ? visibles() : null);
  function delServidorPc(L) { delPc = L || null; if (app) { panel(); app.dibujar(); } }
  return { iniciar, enviar, dibujar, panel, paraCelular, delServidorPc };
})();
