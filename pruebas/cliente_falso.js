// Reemplaza a supabase-js SOLO en las pruebas: manda cada consulta a un PostgreSQL local.
(function () {
  const api = async (o) => JSON.parse(await window.__api(JSON.stringify(o)));
  function consulta(tabla) {
    const q = { tipo: 'tabla', tabla, op: 'select', cols: '*', filtros: [], orden: [], uno: false };
    const c = {};
    const f = (op) => (col, v) => { q.filtros.push([op, col, v]); return c; };
    Object.assign(c, {
      select(cols, o) { if (q.op === 'select') { q.cols = cols || '*'; q.contar = !!(o && o.count); q.solo = !!(o && o.head); } else q.volver = true; return c; },
      insert(f) { q.op = 'insert'; q.filas = [].concat(f); return c; }, upsert(f) { q.op = 'upsert'; q.filas = [].concat(f); return c; },
      update(v) { q.op = 'update'; q.valores = v; return c; }, delete() { q.op = 'delete'; return c; },
      eq: f('eq'), in: f('in'), ilike: f('ilike'),
      order(col, o) { q.orden.push([col, !!(o && o.ascending)]); return c; }, limit(n) { q.limite = n; return c; }, range(a, b) { q.desde = a; q.limite = b - a + 1; return c; },
      maybeSingle() { q.uno = true; return c; },
      then(a, b) { return api(q).then(a, b); }
    });
    return c;
  }
  window.supabase = { createClient() {
    const oyentes = []; const K = 'sesion-prueba';
    let s = JSON.parse(localStorage.getItem(K) || 'null');
    const poner = (x, e) => { s = x; x ? localStorage.setItem(K, JSON.stringify(x)) : localStorage.removeItem(K); window.__quien(x ? x.user.id : ''); oyentes.forEach(f => f(e, x)); };
    return { from: consulta, rpc: (funcion, datos) => api({ tipo: 'rpc', funcion, datos: datos || {} }),
      auth: {
        onAuthStateChange(f) { oyentes.push(f); setTimeout(() => f('INITIAL_SESSION', s), 0); },
        async getSession() { await window.__quien(s ? s.user.id : ''); return { data: { session: s } }; },
        async signInWithPassword(d) { const r = await api({ tipo: 'entrar', ...d }); if (r.error) return r; poner(r.data.session, 'SIGNED_IN'); return r; },
        async signUp(d) { return api({ tipo: 'crear', email: d.email, nombre: d.options.data.username }); },
        async signOut() { poner(null, 'SIGNED_OUT'); return {}; }, async resetPasswordForEmail() { return {}; }, async updateUser() { return {}; } },
      storage: { from: (bucket) => ({ remove: (rutas) => api({ tipo: 'borrar', bucket, rutas }) }) } };
  } };
})();
