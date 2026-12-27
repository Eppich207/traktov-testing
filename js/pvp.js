// Zonas de PvP: los lugares de cada mapa donde los jugadores suelen encontrarse. Traktov no sabe quién hay en
// tu partida: son zonas habituales, elegidas por los objetivos de misiones, las puertas con llave y los jefes
// que se juntan ahí (datos de tarkov.dev) y contrastadas con guías. Se dibujan como círculos rojos y la ruta puede rodearlas.
// Cada zona: [lugar, x, z, radio en metros, nivel]. Nivel 2 = alto, 1 = medio.
window.TT = window.TT || {};
TT.pvp = (() => {
  const ZONAS = {
    customs: [['Dorms', 200, 152, 62, 2], ['Fortress', 201, -127, 48, 2], ['New Gas', 408, 33, 42, 1], ['Skeleton', 200, -13, 45, 1], ['Big Red', -212, -115, 45, 1], ['Main Bridge', -69, 9, 32, 1]],
    factory: [['Office Building', 23, 39, 19, 2], ['Rafters', 14, 4, 17, 2], ['Glass Hall', 62, -26, 18, 1]],
    woods: [['Sawmill', 12, 0, 75, 2], ['Sniper Rock', 85, -147, 45, 1], ['USEC Camp', 288, -462, 48, 1], ['Scav Town', -485, -390, 48, 1]],
    shoreline: [['Resort', -252, -84, 118, 2], ['Cottages', 126, 90, 48, 1], ['Pier', -318, 505, 48, 1], ['Gas Station', -186, 436, 40, 1]],
    interchange: [['Kiba', 8, -28, 62, 2], ['EMERCOM', 22, -110, 42, 1], ['OLI', -28, 138, 42, 1], ['IDEA', -34, -235, 45, 1], ['Goshan', -115, -45, 38, 1], ['Power Station', -190, -330, 38, 1]],
    lighthouse: [['Grand Chalet', -128, 105, 48, 2], ['Pikes Peak Resort', -104, -52, 48, 2], ['Water Treatment', -20, -610, 88, 1], ['Train Yard', -8, -874, 42, 1], ['Drug Lab', -119, -841, 36, 1]],
    reserve: [['K Buildings', 38, -106, 58, 2], ['Black Pawn', -152, 52, 36, 2], ['Black Bishop', -132, -9, 34, 2], ['White Knight', 84, -32, 32, 1], ['White King', -56, 24, 30, 1], ['Dome', -10, 178, 34, 1]],
    'streets-of-tarkov': [['Lexos', 74, 300, 45, 2], ['Concordia', 140, 362, 46, 2], ['Pinewood Hotel', -52, 60, 45, 2], ['Chekannaya St.', 108, 232, 32, 1], ['Cardinal Bank', 108, -34, 46, 1], ['Kilmov Shopping Mall', -132, -40, 48, 1], ['Cinema', -156, 400, 42, 1], ['Abandon Factory', -119, 287, 38, 1]],
    'ground-zero': [['TerraGroup', -28, 10, 58, 2], ['Tarbank', 50, 152, 38, 1], ['Fusion', 122, 145, 36, 1], ['Capital Insight', 110, 281, 34, 1]],
    'the-lab': [['Test Room', -131, -355, 21, 2], ['Main Working Area', -174, -338, 22, 2], ['Security Barracks', -258, -321, 17, 1]],
  };
  const CHICOS = { factory: 14, 'the-lab': 14, 'the-labyrinth': 10, icebreaker: 10, 'end-of-the-line': 14 };   // radio de una zona propia en mapas bajo techo
  const guarda = (k) => { const s = (TT.settings[k] = TT.settings[k] || {}); return s; };
  const fuera = (key) => guarda('pvpFuera')[key] || [];
  const mias = (key) => guarda('pvpMias')[key] || [];
  // Todas las del mapa, con on = la usa el jugador.
  const todas = (key) => [...(ZONAS[key] || []).map(([n, x, z, r, nivel]) => ({ id: n, n, x, z, r, nivel, on: !fuera(key).includes(n) })),
    ...mias(key).map((m) => ({ id: m.id, n: TX`Mía ${m.id.slice(1)}`, x: m.x, z: m.z, r: m.r, nivel: 2, mia: true, on: !fuera(key).includes(m.id) }))];
  const activas = (key) => todas(key).filter((z) => z.on);
  function alternar(key, id) { const f = guarda('pvpFuera'), L = fuera(key); f[key] = L.includes(id) ? L.filter((x) => x !== id) : [...L, id]; TT.saveSettings(); }
  function agregar(key, p) {
    const n = 1 + Math.max(0, ...mias(key).map((m) => +m.id.slice(1)));
    guarda('pvpMias')[key] = [...mias(key), { id: '+' + n, x: Math.round(p[0]), z: Math.round(p[2]), r: CHICOS[key] || 40 }];
    TT.saveSettings();
  }
  function quitar(key, id) { guarda('pvpMias')[key] = mias(key).filter((m) => m.id !== id); guarda('pvpFuera')[key] = fuera(key).filter((x) => x !== id); TT.saveSettings(); }
  const dentro = (z, x, zz) => Math.hypot(x - z.x, zz - z.z) < z.r;
  // Metros de un camino (puntos del motor 3D: -x, y, z, exposición) dentro de zonas, y por cuáles pasa.
  function cruce(key, tramos) {
    const L = activas(key), por = new Map();
    let total = 0;
    for (const t of tramos) for (let i = 4; i < t.xyz.length; i += 4) {
      const x = -(t.xyz[i] + t.xyz[i - 4]) / 2, z = (t.xyz[i + 2] + t.xyz[i - 2]) / 2, d = Math.hypot(t.xyz[i] - t.xyz[i - 4], t.xyz[i + 2] - t.xyz[i - 2]), en = L.filter((q) => dentro(q, x, z));
      if (en.length) total += d;
      for (const q of en) por.set(q.n, (por.get(q.n) || 0) + d);
    }
    return { total, zonas: [...por].filter(([, d]) => d >= 3).map(([n]) => n) };
  }
  const rotulo = (z) => (z.nivel > 1 ? TX('PvP alto') : TX('PvP medio'));
  return { todas, activas, alternar, agregar, quitar, cruce, rotulo };
})();
