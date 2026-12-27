// ============================================================
// BOLÍX · DATOS — todo lo que se le pide a Supabase
// ============================================================
(function () {
  'use strict';
  const B = window.BOLIX;
  const D = B.datos = {};

  function sacar(r) { if (r.error) throw r.error; return r.data; }
  async function contar(consulta) { const r = await consulta; if (r.error) throw r.error; return r.count || 0; }

  // ---------- Perfiles (con memoria corta, para no pedir lo mismo 20 veces) ----------
  const memoria = {};
  D.perfiles = async function (ids) {
    const faltan = Array.from(new Set(ids.filter(function (id) { return id && !memoria[id]; })));
    if (faltan.length) {
      sacar(await B.sb.from('perfiles').select('user_id, username, bio, avatar_url, portada_url, verificado').in('user_id', faltan))
        .forEach(function (p) { memoria[p.user_id] = p; });
    }
    return memoria;
  };
  D.olvidarPerfil = function (id) { delete memoria[id]; };
  D.perfil = async function (id) { D.olvidarPerfil(id); return (await D.perfiles([id]))[id] || null; };
  D.gente = async function (texto) {
    let q = B.sb.from('perfiles').select('user_id, username, bio, avatar_url, portada_url, verificado');
    if (texto) q = q.ilike('username', '%' + comodines(texto) + '%');
    return sacar(await q.order('updated_at', { ascending: false }).limit(60));
  };
  function comodines(t) { return t.replace(/[\\%_]/g, '\\$&'); }

  // ---------- Videos ----------
  D.videos = async function (f) {
    let q = B.sb.from('videos').select('*');
    if (f.categoria) q = q.eq('categoria', f.categoria);
    if (f.texto) q = q.ilike('titulo', '%' + comodines(f.texto) + '%');
    if (f.usuario) q = q.eq('user_id', f.usuario);
    if (f.usuarios) q = q.in('user_id', f.usuarios);
    if (f.corto !== undefined) q = q.eq('es_short', f.corto);
    if (f.orden === 'top') q = q.order('destacado', { ascending: false });
    if (f.orden === 'top' || f.orden === 'vistos') q = q.order('vistas', { ascending: false });
    const desde = f.desde || 0, cuantos = f.cuantos || B.porPagina;
    return sacar(await q.order('created_at', { ascending: false }).range(desde, desde + cuantos - 1));
  };
  D.video = async function (id) { return sacar(await B.sb.from('videos').select('*').eq('id', id).maybeSingle()); };
  D.videosPorId = async function (ids) {
    if (!ids.length) return [];
    const filas = sacar(await B.sb.from('videos').select('*').in('id', ids));
    return ids.map(function (id) { return filas.find(function (v) { return v.id === id; }); }).filter(Boolean);
  };
  D.guardarVideo = async function (id, cambios) { sacar(await B.sb.from('videos').update(cambios).eq('id', id)); };
  D.publicar = async function (fila) { return sacar(await B.sb.from('videos').insert([fila]).select())[0]; };
  D.sumarVista = function (id) { return B.sb.rpc('increment_vistas', { video_id: id }); };

  // Borra la ficha y también los archivos (antes quedaban ocupando el 1 GB para siempre)
  D.borrarVideo = async function (id) {
    const filas = sacar(await B.sb.rpc('borrar_video', { target_id: id })) || [];
    for (const f of filas) await D.borrarArchivos([f.video_url, f.cover_url]);
  };
  D.borrarArchivos = async function (urls) {
    for (const u of urls) {
      const r = B.rutaDeUrl(u);
      if (r) { const x = await B.sb.storage.from(r.bucket).remove([r.ruta]); if (x.error) console.error(x.error); }
    }
  };

  // ---------- Me gusta y guardados ----------
  D.likes = function (id) { return contar(B.sb.from('likes').select('*', { count: 'exact', head: true }).eq('video_id', id)); };
  async function tengo(tabla, id) {
    if (!B.yo) return false;
    return !!sacar(await B.sb.from(tabla).select('video_id').eq('video_id', id).eq('user_id', B.yo.id).maybeSingle());
  }
  D.meGusta = function (id) { return tengo('likes', id); };
  D.guardado = function (id) { return tengo('favoritos', id); };
  D.marcar = async function (tabla, id, activo) {
    const q = B.sb.from(tabla);
    sacar(await (activo ? q.insert([{ video_id: id, user_id: B.yo.id }]) : q.delete().eq('video_id', id).eq('user_id', B.yo.id)));
  };
  D.guardados = async function () {
    const f = sacar(await B.sb.from('favoritos').select('video_id').eq('user_id', B.yo.id).order('created_at', { ascending: false }).limit(100));
    return D.videosPorId(f.map(function (x) { return x.video_id; }));
  };

  // ---------- Historial ----------
  D.anotarHistorial = async function (id) {
    if (B.yo) sacar(await B.sb.from('historial').upsert({ user_id: B.yo.id, video_id: id, visto_en: new Date().toISOString() }));
  };
  D.historial = async function () {
    const f = sacar(await B.sb.from('historial').select('video_id').eq('user_id', B.yo.id).order('visto_en', { ascending: false }).limit(60));
    return D.videosPorId(f.map(function (x) { return x.video_id; }));
  };
  D.borrarHistorial = async function () { sacar(await B.sb.from('historial').delete().eq('user_id', B.yo.id)); };

  // ---------- Comentarios ----------
  D.comentarios = async function (id) {
    return sacar(await B.sb.from('comentarios').select('*').eq('video_id', id).order('created_at', { ascending: false }).limit(100));
  };
  D.comentar = async function (id, texto) {
    sacar(await B.sb.from('comentarios').insert([{ video_id: id, user_id: B.yo.id, texto: texto }]));
  };
  D.borrarComentario = async function (c) {
    sacar(await (c.user_id === B.yo.id ? B.sb.from('comentarios').delete().eq('id', c.id) : B.sb.rpc('admin_borrar_comentario', { target_id: c.id })));
  };

  // ---------- Seguir ----------
  D.sigo = async function (id) {
    if (!B.yo) return false;
    return !!sacar(await B.sb.from('seguidores').select('seguido_id').eq('seguidor_id', B.yo.id).eq('seguido_id', id).maybeSingle());
  };
  D.seguir = async function (id, activo) {
    const q = B.sb.from('seguidores');
    sacar(await (activo ? q.insert([{ seguidor_id: B.yo.id, seguido_id: id }]) : q.delete().eq('seguidor_id', B.yo.id).eq('seguido_id', id)));
  };
  D.cuantosSiguen = function (id) { return contar(B.sb.from('seguidores').select('*', { count: 'exact', head: true }).eq('seguido_id', id)); };
  D.aCuantosSigue = function (id) { return contar(B.sb.from('seguidores').select('*', { count: 'exact', head: true }).eq('seguidor_id', id)); };
  D.listaSeguir = async function (id, tipo) {
    const mia = tipo === 'seguidores' ? 'seguido_id' : 'seguidor_id', otra = tipo === 'seguidores' ? 'seguidor_id' : 'seguido_id';
    const ids = sacar(await B.sb.from('seguidores').select(otra).eq(mia, id).limit(200)).map(function (x) { return x[otra]; });
    const p = await D.perfiles(ids);
    return ids.map(function (x) { return p[x]; }).filter(Boolean);
  };

  // ---------- Avisos ----------
  D.sinLeer = function () { return contar(B.sb.from('notificaciones').select('*', { count: 'exact', head: true }).eq('user_id', B.yo.id).eq('leida', false)); };
  D.avisos = async function () { return sacar(await B.sb.from('notificaciones').select('*').eq('user_id', B.yo.id).order('created_at', { ascending: false }).limit(50)); };
  D.marcarLeidos = async function () { sacar(await B.sb.from('notificaciones').update({ leida: true }).eq('user_id', B.yo.id).eq('leida', false)); };

  // ---------- Reportes y verificación ----------
  D.reportar = async function (id, motivo) {
    sacar(await B.sb.from('reportes').insert([{ video_id: id, user_id: B.yo ? B.yo.id : null, motivo: motivo }]));
  };
  D.pedirVerificacion = async function (motivo) {
    sacar(await B.sb.from('solicitudes_verificacion').insert([{ user_id: B.yo.id, motivo: motivo }]));
  };

  // ---------- Administración (la base vuelve a revisar el permiso en cada llamada) ----------
  D.admin = {
    resumen: async function () { return sacar(await B.sb.rpc('admin_resumen')); },
    reportes: async function () { return sacar(await B.sb.from('reportes').select('*').order('created_at', { ascending: false }).limit(200)); },
    usuarios: async function (texto) {
      let q = B.sb.from('perfiles').select('*');
      if (texto) q = q.ilike('username', '%' + comodines(texto) + '%');
      return sacar(await q.order('updated_at', { ascending: false }).limit(100));
    },
    solicitudes: async function () { return sacar(await B.sb.from('solicitudes_verificacion').select('*').eq('estado', 'pendiente').order('created_at', { ascending: true })); },
    llamar: async function (funcion, datos) { return sacar(await B.sb.rpc(funcion, datos)); }
  };

  // ---------- Subir archivos con barra de progreso ----------
  D.subirArchivo = async function (bucket, archivo, extension, alAvanzar) {
    const sesion = (await B.sb.auth.getSession()).data.session;
    if (!sesion) throw new Error('Tu sesión se cerró. Inicia sesión de nuevo.');
    const nombre = Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + extension;
    const ruta = sesion.user.id + '/' + nombre; // cada usuario tiene su carpeta
    await new Promise(function (bien, mal) {
      const x = new XMLHttpRequest();
      x.open('POST', B.supabaseUrl + '/storage/v1/object/' + bucket + '/' + ruta);
      x.setRequestHeader('apikey', B.supabaseKey);
      x.setRequestHeader('Authorization', 'Bearer ' + sesion.access_token);
      x.upload.onprogress = function (e) { if (alAvanzar && e.lengthComputable) alAvanzar(e.loaded / e.total); };
      x.onload = function () {
        if (x.status < 300) return bien();
        let m = 'Error ' + x.status;
        try { m = JSON.parse(x.responseText).message || m; } catch (_) { /* respuesta sin JSON */ }
        mal(new Error(m));
      };
      x.onerror = function () { mal(new Error('Failed to fetch')); };
      // Mismo formato que usa la librería oficial de Supabase
      const datos = new FormData();
      datos.append('cacheControl', '31536000');
      datos.append('', archivo, nombre);
      x.send(datos);
    });
    return B.supabaseUrl + '/storage/v1/object/public/' + bucket + '/' + ruta;
  };
})();
