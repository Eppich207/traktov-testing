// Pestaña Balística: munición contra cada clase de blindaje, y blindajes. Los datos salen de tarkov.dev (js/data.js).
window.TT = window.TT || {};
TT.balistica = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ----- de los datos de tarkov.dev a lo que se usa -----
  const CALIBRES = {
    Caliber366TKM: '.366 TKM', Caliber556x45NATO: '5.56x45', Caliber1143x23ACP: '.45 ACP', Caliber127x55: '12.7x55', Caliber127x99: '.50 BMG', Caliber23x75: '23x75',
    Caliber46x30: '4.6x30', Caliber545x39: '5.45x39', Caliber57x28: '5.7x28', Caliber762x25TT: '7.62x25 TT', Caliber762x35: '.300 Blackout', Caliber762x39: '7.62x39',
    Caliber762x51: '7.62x51', Caliber762x54R: '7.62x54R', Caliber86x70: '.338 LM', Caliber9x18PM: '9x18 PM', Caliber9x19PARA: '9x19', Caliber9x21: '9x21', Caliber9x39: '9x39',
    Caliber20g: '20/70', Caliber12g: '12/70', Caliber9x33R: '.357 Magnum', Caliber68x51: '6.8x51', Caliber127x33: '.50 AE', Caliber93x64: '9.3x64', Caliber784x49: '.308 ME', Caliber58x42: '5.8x42',
  };
  // Granadas, bengalas y cañones fijos: no se comparan contra blindaje.
  const FUERA = new Set(['Caliber30x29', 'Caliber40x46', 'Caliber127x108', 'Caliber26x75', 'Caliber40mmRU', 'Caliber20x1mm', 'Caliber725']);
  const PLACA_FIJA = '65649eb40bf0ed77b8044453';   // blindaje blando cosido al chaleco: no es un ítem que se consiga
  // tarkov.dev manda la clave del material (MatAramid) sin su traducción.
  const MATERIAL = () => ({ Aluminium: TX('Aluminio'), Aramid: TX('Aramida'), ArmoredSteel: TX('Acero blindado'), Ceramic: TX('Cerámica'), Combined: TX('Combinado'), Glass: TX('Vidrio'), Titan: TX('Titanio'), UHMWPE: TX('Polietileno') });
  const TIPO = { ItemPropertiesArmor: 'chaleco', ItemPropertiesChestRig: 'rig', ItemPropertiesHelmet: 'casco', ItemPropertiesArmorAttachment: 'accesorio', ItemPropertiesGlasses: 'gafas' };

  // raw: {data, t} de la lista de ítems. Devuelve {ammo, armor}.
  function extraer(raw) {
    const ammo = [], armor = [], mats = raw.data.armorMaterials || {}, num = (v) => Number(v) || 0;
    for (const it of Object.values(raw.data.items)) {
      const p = it.properties, tipos = it.types || [];
      if (!p || tipos.includes('preset')) continue;
      const base = () => ({
        id: it.id, n: raw.t(it.name), s: raw.t(it.shortName),
        flea: tipos.includes('noFlea') ? 0 : it.avg24hPrice || it.lastLowPrice || 0,
        of: (it.buyFromTrader || []).map((o) => [o.trader, o.minTraderLevel || 1, o.priceRUB || 0, o.taskUnlock || '']),
      });
      if (p.propertiesType === 'ItemPropertiesAmmo') {
        if (!p.caliber || FUERA.has(p.caliber) || !p.damage) continue;
        ammo.push(Object.assign(base(), {
          cal: CALIBRES[p.caliber] || String(p.caliber).replace('Caliber', ''), dmg: num(p.damage), per: num(p.projectileCount) || 1, pen: num(p.penetrationPower), arm: num(p.armorDamage),
          frag: num(p.fragmentationChance), rec: num(p.recoilModifier), acc: num(p.accuracyModifier), vel: num(p.initialSpeed), traz: !!p.tracer,
        }));
      } else if (TIPO[p.propertiesType] && num(p.class) > 0 && !(it.categories || []).includes(PLACA_FIJA)) {
        // Un chaleco es la suma de sus partes: las blandas, cada una con su material, y las placas, que se cambian.
        // Los datos traen la clase y la durabilidad con las placas de fábrica, sin decir cuáles son: ahí no hay un material ni una durabilidad efectiva que valgan.
        const partes = (p.armorSlots || []).filter((s) => s.durability), placas = (p.armorSlots || []).flatMap((s) => s.allowedPlates || []);
        const ef = (dur, m) => num(dur) / ((mats[m] || {}).destructibility || Infinity);
        armor.push(Object.assign(base(), {
          tipo: tipos.includes('armorPlate') ? 'placa' : TIPO[p.propertiesType], cl: num(p.class), dur: num(p.durability), mat: placas.length ? '' : p.material || '',
          ef: placas.length ? 0 : partes.length ? partes.reduce((s, x) => s + ef(x.durability, x.armorMaterial), 0) : ef(p.durability, p.material),
          placa: Math.max(0, ...placas.map((x) => num(((raw.data.items[x] || {}).properties || {}).class))), blunt: num(p.bluntThroughput), kg: num(it.weight),
          vel: num(p.speedPenalty), giro: num(p.turnPenalty), ergo: num(p.ergoPenalty), zonas: [...new Set((p.zones || []).map((z) => raw.t(z).split(',')[0]))],   // «Thorax, Upper back» -> «Thorax»
        }));
      }
    }
    return { ammo, armor };
  }

  // Probabilidad (0 a 100) de que el primer disparo perfore. Es la fórmula del juego que publicó la comunidad:
  // la resistencia sale de la clase y de cuánta durabilidad queda.
  function perfora(pen, clase, durabilidad = 100) {
    const r = (121 - 5000 / (45 + 2 * durabilidad)) * clase * 0.1;
    if (r >= pen + 15) return 0;
    if (r > pen) return 0.4 * (r - pen - 15) ** 2;
    return Math.min(100, 100 + pen / (0.9 * r - pen));
  }

  // ----- pestaña -----
  const V = { vista: 'ammo', cal: '', q: '', compra: false, dur: 100, contra: '', tipo: '', cl: '', orden: { ammo: ['cal', 1], armor: ['cl', -1] } };
  const TIPOS = () => [['chaleco', TX('Chalecos')], ['rig', TX('Chalecos con bolsillos')], ['casco', TX('Cascos y máscaras')], ['placa', TX('Placas')], ['accesorio', TX('Accesorios')], ['gafas', TX('Gafas')]];
  const entero = (n) => Math.round(n).toLocaleString(TX.local);
  const pct = (v) => (v ? `${v > 0 ? '+' : ''}${(v * 100).toLocaleString(TX.local, { maximumFractionDigits: 1 })}%` : '—');
  const nota = (v, menosEsMejor) => (!v ? '' : v < 0 === !!menosEsMejor ? 'bien' : 'mal');
  // Con mi nivel de lealtad y mis misiones: [comerciante, nivel, precio, misión]
  const puedo = (o) => TT.logic.traderLevel(o[0]) >= o[1] && (!o[3] || TT.progress.tasks[o[3]] === 'completed');
  const barata = (x) => x.of.slice().sort((a, b) => puedo(b) - puedo(a) || a[1] - b[1] || a[2] - b[2])[0];
  const precio = (x) => { const o = barata(x); return o ? o[2] : x.flea || Infinity; };
  function compraHtml(x) {
    const o = barata(x), t = o && TT.D.traders[o[0]], q = o && o[3] && TT.D.tasks[o[3]];
    if (o) return `<span class="${puedo(o) ? 'bien' : 'muted'}" title="${esc(q ? TX`Pide la misión «${q.name}»` : '')}">${esc(t ? t.name : '?')} ${o[1]}${q ? ' 🔒' : ''}</span> <small>${entero(o[2])} ₽</small>`;
    return x.flea ? `${esc(TX('Mercado'))} <small>${entero(x.flea)} ₽</small>` : `<span class="muted" title="${esc(TX('Ni comerciantes ni mercado: por trueque, fabricación o botín, si lo hay'))}">—</span>`;
  }
  const nivel = (p) => (p >= 90 ? 5 : p >= 70 ? 4 : p >= 40 ? 3 : p >= 15 ? 2 : p >= 1 ? 1 : 0);
  const celda = (p) => `<td class="bl-p p${nivel(p)}">${Math.round(p)}</td>`;
  const quien = (x, boton) => `<th scope="row"><div class="bl-n"><img src="https://assets.tarkov.dev/${esc(x.id)}-icon.webp" alt="" loading="lazy" width="32" height="32">${boton ? `<button data-bl-contra="${esc(x.id)}" title="${esc(TX('Ver contra cada blindaje'))}">${esc(x.n)}</button>` : `<span>${esc(x.n)}</span>`}</div></th>`;

  // Columnas: [clave, título, explicación, valor para ordenar, celda]
  function columnas() {
    if (V.vista === 'ammo') return [
      ['n', TX('Munición'), '', (x) => x.n, (x) => quien(x, true)],
      ['cal', TX('Calibre'), '', (x) => x.cal, (x) => `<td>${esc(x.cal)}</td>`],
      ['dmg', TX('Daño'), TX('Por disparo que da en carne; con perdigones, cuántos por cuánto'), (x) => x.dmg * x.per, (x) => `<td>${x.per > 1 ? x.per + '×' : ''}${x.dmg}</td>`],
      ['pen', TX('Penetración'), '', (x) => x.pen, (x) => `<td><b>${x.pen}</b></td>`],
      ...[1, 2, 3, 4, 5, 6].map((c) => ['c' + c, TX`Clase ${c}`, TX`Probabilidad (%) de perforar un blindaje de clase ${c} con el primer disparo`, (x) => perfora(x.pen, c, V.dur), (x) => celda(perfora(x.pen, c, V.dur))]),
      ['arm', TX('Daño a blindaje'), TX('Cuánto gasta el blindaje'), (x) => x.arm, (x) => `<td>${x.arm}%</td>`],
      ['frag', TX('Fragmentación'), '', (x) => x.frag, (x) => `<td>${Math.round(x.frag * 100)}%</td>`],
      ['rec', TX('Retroceso'), '', (x) => x.rec, (x) => `<td class="${nota(x.rec, true)}">${pct(x.rec)}</td>`],
      ['vel', TX('Velocidad'), 'm/s', (x) => x.vel, (x) => `<td>${entero(x.vel)}</td>`],
      ['precio', TX('Dónde comprar'), TX('Comerciante y nivel de lealtad. En verde, lo que ya puedes comprar'), precio, (x) => `<td class="bl-c">${compraHtml(x)}</td>`],
    ];
    const a = TT.D.ammo.find((x) => x.id === V.contra), M = MATERIAL(), mat = (x) => (x.placa ? TX('Según la placa') : M[x.mat] || x.mat);
    return [
      ['n', TX('Blindaje'), '', (x) => x.n, (x) => quien(x)],
      ['cl', TX('Clase'), TX('En los chalecos con placas, la clase es con las que trae de fábrica; fuera de la placa protege menos'), (x) => x.cl, (x) => `<td><b>${x.cl}</b>${x.placa ? ` <small class="muted">${esc(TX`placas hasta ${x.placa}`)}</small>` : ''}</td>`],
      ...(a ? [['contra', a.s || a.n, TX`Probabilidad (%) de que ${a.n} lo perfore con el primer disparo`, (x) => perfora(a.pen, x.cl, V.dur), (x) => celda(perfora(a.pen, x.cl, V.dur))]] : []),
      ['dur', TX('Durabilidad'), '', (x) => x.dur, (x) => `<td>${x.dur}</td>`],
      ['ef', TX('Durabilidad efectiva'), TX('Durabilidad según lo que aguanta su material: sirve para comparar blindajes de la misma clase. Con placas cambiables depende de la placa: búscalas en Placas'), (x) => x.ef, (x) => `<td>${x.ef ? Math.round(x.ef) : '—'}</td>`],
      ['mat', TX('Material'), '', (x) => mat(x), (x) => `<td>${esc(mat(x))}</td>`],
      ['kg', TX('Peso'), TX('Sin contar las placas'), (x) => x.kg, (x) => `<td>${x.kg.toLocaleString(TX.local, { maximumFractionDigits: 1 })} kg</td>`],
      ['vel', TX('Velocidad'), TX('Cuánto cambia tu velocidad al llevarlo'), (x) => x.vel, (x) => `<td class="${nota(x.vel)}">${pct(x.vel)}</td>`],
      ['giro', TX('Giro'), TX('Cuánto cambia la velocidad con que giras'), (x) => x.giro, (x) => `<td class="${nota(x.giro)}">${pct(x.giro)}</td>`],
      ['ergo', TX('Ergonomía'), '', (x) => x.ergo, (x) => `<td class="${nota(x.ergo)}">${pct(x.ergo)}</td>`],
      ['zonas', TX('Protege'), '', (x) => x.zonas.length, (x) => `<td class="bl-z" title="${esc(x.zonas.join(', '))}">${esc(x.zonas.join(', '))}</td>`],
      ['precio', TX('Dónde comprar'), TX('Comerciante y nivel de lealtad. En verde, lo que ya puedes comprar'), precio, (x) => `<td class="bl-c">${compraHtml(x)}</td>`],
    ];
  }
  const cmp = (a, b) => (typeof a === 'string' ? a.localeCompare(b, undefined, { numeric: true }) : a === b ? 0 : a < b ? -1 : 1);

  function pintar() {
    if (!TT.D || !$('#view-ballistics').classList.contains('active')) return;
    const ammo = V.vista === 'ammo', D = TT.D, op = (v, t, x) => `<option value="${esc(v)}" ${v === x ? 'selected' : ''}>${esc(t)}</option>`;
    const cals = [...new Set(D.ammo.map((x) => x.cal))].sort(cmp);
    if (V.cal && !cals.includes(V.cal)) V.cal = '';
    document.querySelectorAll('#bl-vista button').forEach((b) => b.classList.toggle('active', b.dataset.bl === V.vista));
    document.querySelectorAll('#view-ballistics [data-solo]').forEach((e) => e.classList.toggle('hidden', e.dataset.solo !== V.vista));
    $('#bl-cal').innerHTML = op('', TX('Todos los calibres'), V.cal) + cals.map((c) => op(c, c, V.cal)).join('');
    $('#bl-tipo').innerHTML = op('', TX('Todos los blindajes'), V.tipo) + TIPOS().map(([k, t]) => op(k, t, V.tipo)).join('');
    $('#bl-clase').innerHTML = op('', TX('Toda clase'), V.cl) + [2, 3, 4, 5, 6].map((c) => op(String(c), TX`Clase ${c} o más`, V.cl)).join('');
    $('#bl-contra').innerHTML = op('', TX('Contra una munición…'), V.contra) + cals.map((c) => `<optgroup label="${esc(c)}">${D.ammo.filter((x) => x.cal === c).sort((a, b) => a.pen - b.pen).map((x) => op(x.id, x.n, V.contra)).join('')}</optgroup>`).join('');
    $('#bl-dur-n').textContent = V.dur + ' %';
    const q = V.q.trim().toLowerCase(), cols = columnas(), O = V.orden[V.vista];
    const L = (ammo ? D.ammo : D.armor).filter((x) => (!q || (x.n + ' ' + x.s).toLowerCase().includes(q)) && (!V.compra || x.of.some(puedo))
      && (ammo ? !V.cal || x.cal === V.cal : (!V.tipo || x.tipo === V.tipo) && (!V.cl || x.cl >= +V.cl)));
    const col = cols.find((c) => c[0] === O[0]) || cols[0], pen = (x) => (ammo ? x.pen : x.ef);
    const orden = new Map(L.map((x) => [x, col[3](x)]));
    L.sort((a, b) => cmp(orden.get(a), orden.get(b)) * O[1] || pen(b) - pen(a));
    $('#bl-n').textContent = L.length;
    $('#bl-tabla').innerHTML = `<thead><tr>${cols.map(([k, t, d]) => `<th scope="col" class="${k.length === 2 && k[0] === 'c' && k !== 'cl' ? 'bl-p' : ''}" aria-sort="${k === O[0] ? (O[1] > 0 ? 'ascending' : 'descending') : 'none'}"><button data-bl-orden="${k}" title="${esc(d)}">${esc(t)}</button></th>`).join('')}</tr></thead>
      <tbody>${L.map((x) => `<tr>${cols.map((c) => c[4](x)).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="muted">${esc(TX('Nada con esos filtros.'))}</td></tr>`}</tbody>`;
  }
  function enlazar() {
    const v = $('#view-ballistics');
    v.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.bl) { V.vista = b.dataset.bl; pintar(); }
      if (b.dataset.blContra) { V.contra = b.dataset.blContra; V.vista = 'armor'; V.q = $('#bl-q').value = ''; pintar(); $('#bl-caja').scrollTop = 0; }
      if (b.dataset.blOrden) {
        const O = V.orden[V.vista], k = b.dataset.blOrden;
        // Los textos parten de la A; los números, del más alto.
        V.orden[V.vista] = [k, O[0] === k ? -O[1] : ['n', 'cal', 'mat', 'precio'].includes(k) ? 1 : -1];
        pintar();
        v.querySelector(`[data-bl-orden="${k}"]`).focus({ preventScroll: true });
      }
    });
    v.addEventListener('input', (e) => {
      const t = e.target;
      const f = { 'bl-q': 'q', 'bl-cal': 'cal', 'bl-tipo': 'tipo', 'bl-clase': 'cl', 'bl-contra': 'contra' }[t.id];
      if (f) V[f] = t.value;
      if (t.id === 'bl-compra') V.compra = t.checked;
      if (t.id === 'bl-dur') V.dur = +t.value;
      pintar();
    });
  }
  return { extraer, perfora, pintar, enlazar };
})();
