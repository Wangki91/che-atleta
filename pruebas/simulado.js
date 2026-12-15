// Supabase simulado en memoria para probar la app sin red. Solo lo que usa index.html.
window.__DB = window.__DB || {};
window.supabase = { createClient() {
  const DB = window.__DB, S = DB.__session || null;
  const tabla = t => (DB[t] = DB[t] || []);
  function q(t) {
    let filas = null, filtros = [], orden = null, lim = null, modo = 'many', op = 'select', payload = null, devolver = false;
    const api = {
      select() { if (op !== 'select') devolver = true; return api; },
      eq(c, v) { filtros.push(r => r[c] === v); return api; },
      order(c, o) { orden = [c, !(o && o.ascending === false)]; return api; },
      limit(n) { lim = n; return api; },
      single() { modo = 'one'; return api; }, maybeSingle() { modo = 'maybe'; return api; },
      insert(p) { op = 'insert'; payload = p; return api; },
      upsert(p) { op = 'upsert'; payload = p; return api; },
      then(res, rej) {
        try {
          const T = tabla(t); let data;
          if (op === 'insert') { const r = { id: T.length + 1, creado: new Date().toISOString(), ...payload }; T.push(r); data = devolver ? r : null; DB.__log = (DB.__log || []).concat([[t, 'insert', r]]); }
          else if (op === 'upsert') { const i = T.findIndex(x => x.id === payload.id); if (i >= 0) T[i] = { ...T[i], ...payload }; else T.push({ creado: new Date().toISOString(), ...payload }); data = null; DB.__log = (DB.__log || []).concat([[t, 'upsert', payload]]); }
          else { data = T.filter(r => filtros.every(f => f(r))); if (orden) data.sort((a, b) => (a[orden[0]] > b[orden[0]] ? 1 : -1) * (orden[1] ? 1 : -1)); if (lim) data = data.slice(0, lim);
            if (modo !== 'many') data = data[0] || null; }
          if (op === 'select' && modo === 'one' && !data) return Promise.resolve({ data: null, error: { message: 'no rows' } }).then(res, rej);
          return Promise.resolve({ data, error: null }).then(res, rej);
        } catch (e) { return Promise.resolve({ data: null, error: { message: e.message } }).then(res, rej); }
      },
    };
    return api;
  }
  return {
    auth: {
      getSession: async () => ({ data: { session: S } }),
      signInWithPassword: async ({ email, password }) => { DB.__login = email; return password === 'buena' ? { data: {}, error: null } : { data: {}, error: { message: 'Invalid login credentials' } }; },
      signOut: async () => { DB.__session = null; return { error: null }; },
    },
    from: q,
  };
} };
