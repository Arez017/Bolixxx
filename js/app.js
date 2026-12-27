// ============================================================
// BOLÍX · ARRANQUE — cuenta, menú y rutas
// ============================================================
(function () {
  'use strict';
  const B = window.BOLIX, h = B.h, D = B.datos, V = B.vistasPagina;
  const centro = document.getElementById('centro');

  // ---------- RUTAS (#/video/123) ----------
  let salidas = [], turno = 0;
  B.alSalir = function (fn) { salidas.push(fn); };
  function soltar() { const s = salidas; salidas = []; s.forEach(function (fn) { fn(); }); }

  const RUTAS = {
    '': function () { return V.inicio(); },
    categoria: function (c) { return V.inicio(B.categorias.includes(c) ? c : null); },
    buscar: function (t) { return t ? V.buscar(t) : V.inicio(); },
    video: function (id) { return V.video(id); },
    shorts: function (id) { return V.shorts(id); },
    u: function (id, pestana) { return V.perfil(id, pestana); },
    gente: function () { return V.gente(); }, siguiendo: function () { return V.siguiendo(); },
    historial: function () { return V.historial(); }, avisos: function () { return V.avisos(); },
    admin: function (p) { return V.admin(p); }
  };

  async function ir(mantenerScroll) {
    const partes = location.hash.replace(/^#\/?/, '').split('/').map(function (x) { try { return decodeURIComponent(x); } catch (_) { return x; } });
    const mio = ++turno, nombre = Object.prototype.hasOwnProperty.call(RUTAS, partes[0]) ? partes[0] : '';
    soltar();
    document.title = 'Bolíx · Sube, mira, comparte';
    document.body.classList.toggle('modo-shorts', nombre === 'shorts');
    const campo = document.getElementById('texto-busca');
    if (nombre === 'buscar') campo.value = partes[1] || ''; else if (document.activeElement !== campo) campo.value = '';
    document.querySelectorAll('[data-ruta]').forEach(function (a) {
      const activo = a.dataset.ruta === nombre || (a.dataset.ruta === 'yo' && nombre === 'u' && B.yo && partes[1] === B.yo.id);
      if (activo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (!mantenerScroll) centro.replaceChildren(B.cargando());
    let salida;
    try { salida = await RUTAS[nombre](partes[1], partes[2]); }
    catch (e) {
      console.error(e);
      salida = h('div', { class: 'pagina' }, B.vacio('No se pudo cargar esta página', B.explicar(e), h('button', { class: 'btn', type: 'button', onclick: function () { ir(); } }, 'Reintentar')));
    }
    if (mio !== turno) return; // ya te fuiste a otra página
    centro.replaceChildren(salida);
    if (!mantenerScroll) window.scrollTo(0, 0);
  }
  B.repintar = function () { ir(true); };

  // ---------- MENÚ Y CABECERA ----------
  B.pintarMarco = function () {
    const zona = document.getElementById('cuenta');
    document.querySelectorAll('[data-solo="admin"]').forEach(function (x) { x.hidden = !B.soyAdmin; });
    const yo = document.querySelector('#abajo [data-ruta="yo"]');
    yo.href = B.yo ? '#/u/' + B.yo.id : '#/';
    if (!B.yo) {
      zona.replaceChildren(h('button', { class: 'btn', type: 'button', onclick: function () { B.abrirCuenta('entrar'); } }, 'Iniciar sesión'));
      return;
    }
    zona.replaceChildren(
      h('button', { class: 'btn principal solo-ancho', type: 'button', onclick: B.abrirSubir }, B.icono('mas'), 'Subir'),
      h('a', { class: 'btn-ico campana', href: '#/avisos', 'aria-label': 'Avisos' }, B.icono('campana'), h('span', { id: 'sin-leer', hidden: true })),
      h('a', { class: 'mi-avatar', href: '#/u/' + B.yo.id, 'aria-label': 'Mi perfil' }, B.avatar(B.miPerfil || { username: 'U' })));
    B.revisarAvisos();
  };
  B.revisarAvisos = function () {
    if (!B.yo) return;
    D.sinLeer().then(function (n) {
      const x = document.getElementById('sin-leer');
      if (!x) return;
      x.hidden = !n; x.textContent = n > 9 ? '9+' : String(n);
      x.parentElement.setAttribute('aria-label', n ? 'Avisos: ' + n + ' sin leer' : 'Avisos');
    }).catch(console.error);
  };

  // ---------- CUENTA ----------
  const inicioUrl = location.origin + location.pathname;

  B.abrirCuenta = function (modo, motivo) {
    const cuerpo = h('div', {});
    const d = B.ventana('Tu cuenta', cuerpo, { clase: 'chica' });
    function campo(texto, attrs) { return h('label', {}, texto, h('input', Object.assign({ required: true }, attrs))); }
    function pintar(cual, nota) {
      modo = cual;
      const errorEl = h('p', { class: 'error-texto', role: 'alert' });
      const enviar = h('button', { class: 'btn principal', type: 'submit' }, { entrar: 'Iniciar sesión', crear: 'Crear cuenta', recuperar: 'Enviarme el enlace' }[cual]);
      const forma = h('form', { class: 'forma', onsubmit: async function (e) {
        e.preventDefault();
        const x = this.elements, correo = x.correo.value.trim();
        errorEl.textContent = ''; enviar.disabled = true;
        try {
          if (cual === 'entrar') {
            const r = await B.sb.auth.signInWithPassword({ email: correo, password: x.clave.value });
            if (r.error) throw r.error;
            d.close();
          } else if (cual === 'crear') {
            const nombre = x.nombre.value.trim();
            if (!/^[\p{L}\p{N} _.-]{3,30}$/u.test(nombre)) throw new Error('El nombre debe tener de 3 a 30 letras o números (sin @ ni símbolos).');
            const r = await B.sb.auth.signUp({ email: correo, password: x.clave.value, options: { data: { username: nombre }, emailRedirectTo: inicioUrl } });
            if (r.error) throw r.error;
            if (r.data.session) { d.close(); B.aviso('Cuenta creada. Ya puedes subir videos.'); }
            // Supabase no dice si el correo ya existía; devuelve un usuario sin identidades
            else if (r.data.user && r.data.user.identities && !r.data.user.identities.length) throw new Error('already registered');
            else cuerpo.replaceChildren(h('p', {}, 'Te enviamos un enlace a ', h('strong', {}, correo), '. Ábrelo para activar tu cuenta.'), h('p', { class: 'dato' }, 'Si no llega en unos minutos, mira en Spam.'));
          } else {
            const r = await B.sb.auth.resetPasswordForEmail(correo, { redirectTo: inicioUrl });
            if (r.error) throw r.error;
            cuerpo.replaceChildren(h('p', {}, 'Si ', h('strong', {}, correo), ' tiene cuenta, le llegará un enlace para poner una contraseña nueva.'));
          }
        } catch (err) { errorEl.textContent = B.explicar(err); enviar.disabled = false; }
      } },
        cual === 'crear' ? campo('Nombre de usuario', { type: 'text', name: 'nombre', minlength: 3, maxlength: 30, autocomplete: 'username' }) : null,
        campo('Correo', { type: 'email', name: 'correo', autocomplete: 'email' }),
        cual === 'recuperar' ? null : campo(cual === 'crear' ? 'Contraseña (mínimo 8)' : 'Contraseña', { type: 'password', name: 'clave', minlength: cual === 'crear' ? 8 : null, autocomplete: cual === 'crear' ? 'new-password' : 'current-password' }),
        cual === 'crear' ? h('label', { class: 'opcion' }, h('input', { type: 'checkbox', required: true }), h('span', {}, 'Tengo 18 años o más y acepto los ', h('a', { href: 'terminos.html', target: '_blank' }, 'Términos'), ' y la ', h('a', { href: 'privacidad.html', target: '_blank' }, 'Privacidad'), '.')) : null,
        errorEl, enviar);
      const enlace = function (texto, a) { return h('button', { class: 'enlace', type: 'button', onclick: function () { pintar(a); } }, texto); };
      cuerpo.replaceChildren.apply(cuerpo, [nota ? h('p', { class: 'dato' }, nota) : '', forma,
        h('div', { class: 'cuenta-pie' }, cual === 'entrar' ? [enlace('Crear una cuenta', 'crear'), enlace('Olvidé mi contraseña', 'recuperar')] : enlace('Ya tengo cuenta', 'entrar'))]);
    }
    pintar(modo || 'entrar', motivo);
  };

  function nuevaClave() {
    const errorEl = h('p', { class: 'error-texto', role: 'alert' });
    const d = B.ventana('Pon una contraseña nueva', h('form', { class: 'forma', onsubmit: async function (e) {
      e.preventDefault();
      const r = await B.sb.auth.updateUser({ password: this.elements.clave.value });
      if (r.error) { errorEl.textContent = B.explicar(r.error); return; }
      d.close(); B.aviso('Contraseña cambiada.');
    } }, h('label', {}, 'Contraseña nueva (mínimo 8)', h('input', { type: 'password', name: 'clave', required: true, minlength: 8, autocomplete: 'new-password' })), errorEl, h('button', { class: 'btn principal', type: 'submit' }, 'Guardar')), { clase: 'chica' });
  }

  B.salir = async function () {
    const r = await B.sb.auth.signOut();
    if (r.error) return B.fallo(r.error);
    location.hash = '#/'; B.aviso('Sesión cerrada.');
  };

  async function cargarSesion(sesion) {
    B.yo = sesion ? sesion.user : null;
    B.miPerfil = null; B.soyAdmin = false;
    if (B.yo) {
      const r = await Promise.all([D.perfil(B.yo.id).catch(function (e) { console.error(e); return null; }), B.sb.rpc('es_admin')]);
      B.miPerfil = r[0]; B.soyAdmin = r[1].data === true;
    }
  }

  // ---------- ARRANQUE ----------
  function avisoTerminos() {
    let visto = null;
    try { visto = localStorage.getItem('bolix_terminos_aceptados'); } catch (_) { /* navegador sin almacenamiento */ }
    if (visto === B.versionTerminos) return;
    const barra = h('div', { class: 'terminos', role: 'region', 'aria-label': 'Aviso de términos' }, h('p', {}, 'Al usar Bolíx aceptas los ', h('a', { href: 'terminos.html' }, 'Términos'), ' y la ', h('a', { href: 'privacidad.html' }, 'Privacidad'), '.'),
      h('button', { class: 'btn', type: 'button', onclick: function () { try { localStorage.setItem('bolix_terminos_aceptados', B.versionTerminos); } catch (_) { /* igual se cierra */ } barra.remove(); } }, 'Entendido'));
    document.body.append(barra);
  }

  async function arrancar() {
    document.querySelectorAll('[data-icono]').forEach(function (x) { x.prepend(B.icono(x.dataset.icono)); });
    document.getElementById('forma-busca').addEventListener('submit', function (e) {
      e.preventDefault();
      const t = document.getElementById('texto-busca').value.trim();
      document.getElementById('texto-busca').blur();
      location.hash = t ? '#/buscar/' + encodeURIComponent(t) : '#/';
    });
    document.querySelectorAll('[data-hacer="subir"]').forEach(function (b) { b.addEventListener('click', B.abrirSubir); });
    document.querySelector('#abajo [data-ruta="yo"]').addEventListener('click', function (e) { if (!B.yo) { e.preventDefault(); B.abrirCuenta('entrar'); } });
    avisoTerminos();

    if (!B.sb) {
      centro.replaceChildren(h('div', { class: 'pagina' }, B.vacio('No se pudo conectar con Bolíx', 'Revisa tu internet. Si usas un bloqueador de anuncios, prueba desactivarlo aquí.', h('button', { class: 'btn', type: 'button', onclick: function () { location.reload(); } }, 'Reintentar'))));
      return;
    }

    // Enlaces antiguos (?v=123) siguen funcionando
    const viejo = new URLSearchParams(location.search).get('v');
    if (viejo) history.replaceState(null, '', location.pathname + '#/video/' + encodeURIComponent(viejo));
    // Enlace de correo vencido o ya usado
    const err = /error_description=([^&]+)/.exec(location.hash);
    if (err) { B.aviso(B.explicar(decodeURIComponent(err[1].replace(/\+/g, ' '))), true); history.replaceState(null, '', location.pathname + '#/'); }

    let actual;
    B.sb.auth.onAuthStateChange(function (evento, sesion) {
      const id = sesion ? sesion.user.id : null;
      if (evento === 'PASSWORD_RECOVERY') setTimeout(nuevaClave, 400); // espera a que se limpie el enlace del correo
      if (actual === undefined || id === actual) return; // renovar el token no repinta la página
      actual = id;
      // setTimeout: Supabase pide no llamar a la base dentro de este aviso
      setTimeout(async function () { await cargarSesion(sesion); B.pintarMarco(); B.repintar(); }, 0);
    });
    const sesion = (await B.sb.auth.getSession()).data.session;
    actual = sesion ? sesion.user.id : null;
    await cargarSesion(sesion);
    B.pintarMarco();
    window.addEventListener('hashchange', function () { document.querySelectorAll('dialog[open]').forEach(function (d) { d.close(); }); ir(); });
    ir();
    setInterval(function () { if (!document.hidden) B.revisarAvisos(); }, 120000);
  }
  arrancar();
})();
