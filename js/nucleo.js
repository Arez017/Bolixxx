// ============================================================
// BOLÍX · NÚCLEO — piezas que usan todas las pantallas
// ============================================================
(function () {
  'use strict';
  const B = window.BOLIX;

  // Si la librería de Supabase no cargó, la página avisa en vez de quedarse trabada.
  B.sb = window.supabase ? window.supabase.createClient(B.supabaseUrl, B.supabaseKey) : null;
  B.yo = null;        // usuario con sesión
  B.miPerfil = null;  // su fila en "perfiles"
  B.soyAdmin = false;

  // ---------- Crear HTML sin riesgo ----------
  // SEGURIDAD: todo texto entra como texto, nunca como HTML. Así un comentario con
  // <script> se ve escrito tal cual y no se ejecuta. No uses innerHTML con datos.
  B.h = function (etiqueta, attrs) {
    const el = document.createElement(etiqueta);
    Object.entries(attrs || {}).forEach(function ([k, v]) {
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    Array.prototype.slice.call(arguments, 2).flat(3).forEach(function (hijo) {
      if (hijo === null || hijo === undefined || hijo === false) return;
      el.append(hijo.nodeType ? hijo : String(hijo));
    });
    return el;
  };
  const h = B.h;

  // ---------- Iconos (trazos propios, sin librerías) ----------
  const TRAZOS = {
    inicio: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', rayo: 'M13 3L5 14h6l-1 7 8-11h-6z',
    gente: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 010 6.5M18 14.5c2.2.8 3.5 2.8 3.5 5.5',
    reloj: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.5 2', buscar: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5',
    mas: 'M12 5v14M5 12h14', campana: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4', persona: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-7 8-7s8 3 8 7',
    escudo: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', corazon: 'M12 20S4 15 4 9a4.2 4.2 0 018-2 4.2 4.2 0 018 2c0 6-8 11-8 11z',
    marcador: 'M6 4h12v17l-6-4.5L6 21z', compartir: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8', bandera: 'M5 21V4h13l-3 4.5 3 4.5H5',
    comentar: 'M4 5h16v11h-9l-5 4v-4H4z', cerrar: 'M6 6l12 12M18 6L6 18', play: 'M7 4l13 8-13 8z', sonido: 'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 010 6M19 6.5a8 8 0 010 11',
    mudo: 'M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5', visto: 'M5 12.5l4.5 4.5L19 7.5', editar: 'M4 20l1-4L16 5l3 3L8 19z', borrar: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13'
  };
  B.icono = function (nombre) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'ico');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', TRAZOS[nombre]);
    svg.append(p);
    return svg;
  };

  // ---------- Avisos cortos ----------
  B.aviso = function (texto, esError) {
    const t = h('div', { class: 'aviso' + (esError ? ' error' : '') }, texto);
    document.getElementById('avisos').append(t);
    setTimeout(function () { t.remove(); }, esError ? 6000 : 3500);
  };

  // Errores de Supabase traducidos a algo que se entiende
  B.explicar = function (err) {
    const m = String((err && (err.message || err.error_description)) || err || '');
    const c = (err && err.code) || '';
    if (/invalid login credentials/i.test(m)) return 'El correo o la contraseña no coinciden.';
    if (/email not confirmed/i.test(m)) return 'Falta confirmar tu correo. Abre el enlace que te enviamos.';
    if (/already registered|user_already_exists/i.test(m + c)) return 'Ese correo ya tiene cuenta. Inicia sesión.';
    if (/not authorized/i.test(m) && /email/i.test(m)) return 'Todavía no podemos enviar correos a esa dirección. Escríbenos desde Contacto.';
    if (/rate limit/i.test(m + c.replace(/_/g, ' '))) return 'Se enviaron muchos correos seguidos. Espera una hora y prueba de nuevo.';
    if (/password should be|weak_password/i.test(m + c)) return 'La contraseña es muy corta o muy fácil. Usa al menos 8 letras y números.';
    if (/different from the old/i.test(m)) return 'La contraseña nueva debe ser distinta a la anterior.';
    if (/expired|otp/i.test(m)) return 'Ese enlace ya venció. Pide uno nuevo.';
    if (/failed to fetch|networkerror|load failed/i.test(m)) return 'No hay conexión con Bolíx. Revisa tu internet y prueba de nuevo.';
    if (c === '23505' && /nombre|username/i.test(m)) return 'Ese nombre de usuario ya está en uso.';
    if (c === '42501' || /row-level security/i.test(m)) return 'No tienes permiso para hacer eso. Si tu cuenta está suspendida, escríbenos desde Contacto.';
    if (/exceeded the maximum|too large/i.test(m)) return 'El archivo pesa más de lo permitido.';
    if (/mime type/i.test(m)) return 'Ese tipo de archivo no se acepta.';
    if (c === 'PGRST202' || c === '42P01' || c === 'PGRST205') return 'Falta instalar la base de datos nueva (supabase/01_bolix_v2.sql).';
    return m || 'Algo falló. Prueba de nuevo.';
  };
  B.fallo = function (err) { console.error(err); B.aviso(B.explicar(err), true); };

  // ---------- Ventanas ----------
  B.ventana = function (titulo, contenido, opciones) {
    const d = h('dialog', { class: 'ventana ' + ((opciones && opciones.clase) || ''), 'aria-label': titulo },
      h('div', { class: 'ventana-cab' }, h('h2', {}, titulo),
        h('button', { class: 'btn-ico', type: 'button', 'aria-label': 'Cerrar', onclick: function () { d.close(); } }, B.icono('cerrar'))),
      h('div', { class: 'ventana-cuerpo' }, contenido));
    d.addEventListener('close', function () { d.remove(); if (opciones && opciones.alCerrar) opciones.alCerrar(); });
    let abajo = null; // cierra solo si el clic empezó y terminó en el fondo
    d.addEventListener('pointerdown', function (e) { abajo = e.target; });
    d.addEventListener('click', function (e) { if (e.target === d && abajo === d && !(opciones && opciones.fija)) d.close(); });
    if (opciones && opciones.fija) d.addEventListener('cancel', function (e) { e.preventDefault(); });
    document.body.append(d);
    d.showModal();
    return d;
  };

  B.confirmar = function (pregunta, boton) {
    return new Promise(function (listo) {
      let si = false;
      const d = B.ventana(pregunta, h('div', { class: 'fila-botones' },
        h('button', { class: 'btn peligro', type: 'button', onclick: function () { si = true; d.close(); } }, boton),
        h('button', { class: 'btn', type: 'button', onclick: function () { d.close(); } }, 'Cancelar')),
      { clase: 'chica', alCerrar: function () { listo(si); } });
    });
  };

  // ---------- Formato ----------
  const compacto = new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 });
  B.vistas = function (n) { n = n || 0; return (n < 1000 ? n : compacto.format(n)) + (n === 1 ? ' vista' : ' vistas'); };
  B.numero = function (n) { return n < 10000 ? String(n || 0) : compacto.format(n); };
  B.peso = function (bytes) { return bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB'; };
  B.duracion = function (s) {
    if (!s) return '';
    s = Math.round(s);
    const hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
    return hh ? hh + ':' + String(mm).padStart(2, '0') + ':' + ss : mm + ':' + ss;
  };
  const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
  B.hace = function (fecha) {
    const seg = (new Date(fecha).getTime() - Date.now()) / 1000;
    if (!isFinite(seg)) return '';
    const pasos = [[60, 'second', 1], [3600, 'minute', 60], [86400, 'hour', 3600], [604800, 'day', 86400], [2629800, 'week', 604800], [31557600, 'month', 2629800], [Infinity, 'year', 31557600]];
    const p = pasos.find(function (x) { return Math.abs(seg) < x[0]; });
    return p[1] === 'second' ? 'hace un momento' : relativo.format(Math.round(seg / p[2]), p[1]);
  };

  // Solo se aceptan archivos de TU almacenamiento; cualquier otra dirección se descarta.
  B.urlSegura = function (u) {
    return typeof u === 'string' && u.startsWith(B.supabaseUrl + '/storage/v1/object/public/') ? u : null;
  };
  B.rutaDeUrl = function (u) {
    if (!B.urlSegura(u)) return null;
    const resto = u.slice((B.supabaseUrl + '/storage/v1/object/public/').length).split('?')[0];
    const i = resto.indexOf('/');
    return { bucket: resto.slice(0, i), ruta: decodeURIComponent(resto.slice(i + 1)) };
  };

  // ---------- Piezas visuales ----------
  B.avatar = function (perfil, clase) {
    const nombre = (perfil && perfil.username) || 'Usuario';
    const url = B.urlSegura(perfil && perfil.avatar_url);
    return h('span', { class: 'avatar ' + (clase || ''), 'aria-hidden': 'true' },
      url ? h('img', { src: url, alt: '', loading: 'lazy' }) : nombre.charAt(0).toUpperCase());
  };
  B.nombre = function (perfil, respaldo) {
    return h('span', { class: 'nombre' }, (perfil && perfil.username) || respaldo || 'Usuario de Bolíx',
      perfil && perfil.verificado ? h('span', { class: 'verificado', title: 'Cuenta verificada', role: 'img', 'aria-label': 'Cuenta verificada' }, B.icono('visto')) : null);
  };
  B.vacio = function (titulo, texto, boton) {
    return h('div', { class: 'vacio' }, h('p', { class: 'vacio-titulo' }, titulo), texto ? h('p', {}, texto) : null, boton || null);
  };
  B.cargando = function () { return h('p', { class: 'cargando', role: 'status' }, 'Cargando…'); };

  B.portada = function (v, clase) {
    const url = B.urlSegura(v.cover_url);
    return h('span', { class: 'portada ' + (clase || '') },
      url ? h('img', { src: url, alt: '', loading: 'lazy' }) : h('span', { class: 'portada-letra' }, (v.titulo || 'B').trim().charAt(0).toUpperCase()),
      v.duracion ? h('span', { class: 'dur' }, B.duracion(v.duracion)) : null);
  };
  B.enlaceVideo = function (v) { return '#/' + (v.es_short ? 'shorts/' : 'video/') + v.id; };

  B.tarjeta = function (v, perfiles) {
    const p = perfiles && perfiles[v.user_id];
    return h('article', { class: 'tarjeta', 'data-id': v.id },
      h('a', { class: 'tarjeta-img', href: B.enlaceVideo(v), tabindex: '-1', 'aria-hidden': 'true' }, B.portada(v),
        v.destacado ? h('span', { class: 'sello' }, 'Destacado') : null,
        v.oculto ? h('span', { class: 'sello oculto' }, 'Oculto') : null),
      h('div', { class: 'tarjeta-txt' },
        h('a', { href: '#/u/' + v.user_id, class: 'tarjeta-avatar', tabindex: '-1', 'aria-hidden': 'true' }, B.avatar(p || { username: v.autor })),
        h('div', {},
          h('h3', {}, h('a', { href: B.enlaceVideo(v) }, v.titulo)),
          h('a', { class: 'tarjeta-autor', href: '#/u/' + v.user_id }, B.nombre(p, v.autor)),
          h('p', { class: 'dato' }, B.vistas(v.vistas) + ' · ' + B.hace(v.created_at)))));
  };
  B.tarjetaShort = function (v) {
    return h('a', { class: 'corto', href: '#/shorts/' + v.id, 'data-id': v.id }, B.portada(v, 'alta'),
      h('strong', {}, v.titulo), h('span', { class: 'dato' }, B.vistas(v.vistas)));
  };
})();
