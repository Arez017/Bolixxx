// ============================================================
// BOLÍX · PANTALLAS — cada función devuelve lo que va en el centro
// ============================================================
(function () {
  'use strict';
  const B = window.BOLIX, h = B.h, D = B.datos;
  const V = B.vistasPagina = {};

  // Lista que carga más videos al llegar al final
  function lista(filtro, alVacio) {
    const rejilla = h('div', { class: 'rejilla' });
    const pie = h('div', { class: 'pie-lista' });
    const caja = h('div', {}, rejilla, pie);
    let desde = 0, ocupado = false, fin = false;
    async function mas() {
      if (ocupado || fin) return;
      ocupado = true;
      pie.replaceChildren(B.cargando());
      try {
        const filas = await D.videos(Object.assign({ desde: desde }, filtro));
        const perfiles = await D.perfiles(filas.map(function (v) { return v.user_id; }));
        filas.forEach(function (v) { rejilla.append(B.tarjeta(v, perfiles)); });
        desde += filas.length;
        fin = filas.length < B.porPagina;
        pie.replaceChildren();
        if (!desde) caja.replaceChildren(alVacio());
        else if (!fin) pie.append(h('button', { class: 'btn', type: 'button', onclick: mas }, 'Cargar más'));
      } catch (e) {
        console.error(e);
        pie.replaceChildren(h('p', { class: 'error-texto' }, B.explicar(e)), h('button', { class: 'btn', type: 'button', onclick: mas }, 'Reintentar'));
      }
      ocupado = false;
    }
    mas();
    if ('IntersectionObserver' in window) {
      const o = new IntersectionObserver(function (x) { if (x[0].isIntersecting && desde) mas(); }, { rootMargin: '500px' });
      o.observe(pie);
      B.alSalir(function () { o.disconnect(); });
    }
    return caja;
  }
  function rejilla(videos, perfiles) {
    return h('div', { class: 'rejilla' }, videos.map(function (v) { return B.tarjeta(v, perfiles); }));
  }
  function botonSubir() { return h('button', { class: 'btn principal', type: 'button', onclick: B.abrirSubir }, 'Subir un video'); }
  function pedirCuenta(titulo, texto) {
    return h('div', { class: 'pagina' }, B.vacio(titulo, texto,
      h('button', { class: 'btn principal', type: 'button', onclick: function () { B.abrirCuenta('entrar'); } }, 'Iniciar sesión')));
  }

  // ---------- INICIO ----------
  V.inicio = async function (categoria, orden) {
    const chips = h('nav', { class: 'chips', 'aria-label': 'Categorías' }, ['Todos'].concat(B.categorias).map(function (c) {
      const activo = c === (categoria || 'Todos');
      return h('a', { class: 'chip', href: c === 'Todos' ? '#/' : '#/categoria/' + encodeURIComponent(c), 'aria-current': activo ? 'page' : null }, c);
    }));
    const zona = h('div', {});
    let modo = orden || 'recientes';
    function pintar() {
      zona.replaceChildren(lista({ categoria: categoria, corto: false, orden: modo }, function () {
        return B.vacio(categoria ? 'Nadie subió nada en ' + categoria + ' todavía' : 'Todavía no hay videos', 'El primero puede ser el tuyo.', botonSubir());
      }));
    }
    const selector = h('select', { class: 'orden', 'aria-label': 'Ordenar videos', onchange: function () { modo = this.value; pintar(); } },
      h('option', { value: 'recientes' }, 'Más recientes'), h('option', { value: 'vistos' }, 'Más vistos'));

    const partes = [chips];
    if (!categoria) {
      if (!B.yo) {
        partes.push(h('section', { class: 'bienvenida' }, h('div', {}, h('h1', {}, 'Sube, mira, ', h('em', {}, 'comparte.')),
          h('p', {}, 'Mira todo sin cuenta. Crea una gratis para subir tus videos, comentar y seguir a otros.')),
          h('button', { class: 'btn principal', type: 'button', onclick: function () { B.abrirCuenta('crear'); } }, 'Crear cuenta gratis')));
      }
      const datos = await Promise.all([D.videos({ corto: true, cuantos: 12 }), D.videos({ corto: false, orden: 'top', cuantos: 9 })]);
      const cortos = datos[0], top = datos[1];
      // "Lo más visto" solo aparece cuando hay más videos que puestos; con pocos repetiría el catálogo
      if (top.length > 8) {
        partes.push(h('section', {}, h('h2', {}, 'Lo más visto'), h('ol', { class: 'top' }, top.slice(0, 5).map(function (v) {
          return h('li', {}, h('a', { href: B.enlaceVideo(v) }, B.portada(v), h('strong', {}, v.titulo), h('span', { class: 'dato' }, B.vistas(v.vistas))));
        }))));
      }
      if (cortos.length) {
        partes.push(h('section', {}, h('h2', {}, 'Shorts'), h('div', { class: 'cortos' }, cortos.map(B.tarjetaShort))));
      }
      if (B.anuncios.length) {
        partes.push(h('aside', { class: 'anuncios', 'aria-label': 'Publicidad' }, B.anuncios.map(function (a) {
          return h('a', { href: a.enlace, target: '_blank', rel: 'nofollow sponsored noopener' }, h('span', { class: 'dato' }, 'Publicidad'), h('img', { src: a.imagen, alt: a.texto }));
        })));
      }
    }
    partes.push(h('section', {}, h('div', { class: 'cab' }, categoria ? h('h1', {}, categoria) : h('h2', {}, 'Todos los videos'), selector), zona));
    pintar();
    return h('div', { class: 'pagina' }, partes);
  };

  V.buscar = async function (texto) {
    const gente = await D.gente(texto);
    return h('div', { class: 'pagina' }, h('h1', { class: 'titulo-busca' }, 'Resultados de “' + texto + '”'),
      gente.length ? h('section', {}, h('h2', {}, 'Personas'), fichas(gente.slice(0, 6))) : null,
      h('section', {}, h('h2', {}, 'Videos'), lista({ texto: texto }, function () {
        return B.vacio('Ningún video se llama así', 'Prueba con menos palabras o revisa cómo está escrito.');
      })));
  };

  // ---------- VER UN VIDEO ----------
  function errorDeVideo(video) {
    return function () {
      if (!video.isConnected || !video.getAttribute('src')) return;
      video.replaceWith(h('div', { class: 'video-roto' }, h('p', {}, 'Este video no se pudo reproducir.'),
        h('p', { class: 'dato' }, 'Puede que el archivo ya no exista o que tu navegador no acepte su formato.')));
    };
  }
  // La vista se cuenta a los 3 segundos de reproducción, no al abrir
  function contarVista(video, id) {
    let listo = false;
    video.addEventListener('timeupdate', function () {
      if (listo || video.currentTime < Math.min(3, (video.duration || 3) * 0.8)) return;
      listo = true;
      D.sumarVista(id).then(function (r) { if (r.error) console.error(r.error); });
      D.anotarHistorial(id).catch(console.error);
    });
  }

  function botonMarca(v, tabla, icono, textoNo, textoSi) {
    let activo = false, total = null, ocupado = false;
    const txt = h('span', {}, textoNo);
    const b = h('button', { class: 'btn accion', type: 'button', 'aria-pressed': 'false', 'aria-label': textoNo ? null : 'Me gusta' }, B.icono(icono), txt);
    function pintar() {
      b.setAttribute('aria-pressed', String(activo));
      txt.textContent = [activo ? textoSi : textoNo, total === null ? '' : B.numero(total)].filter(Boolean).join(' · ');
    }
    b.addEventListener('click', async function () {
      if (!B.yo) return B.abrirCuenta('entrar');
      if (ocupado) return;
      ocupado = true;
      activo = !activo; if (total !== null) total += activo ? 1 : -1; pintar(); // responde al toque y corrige si falla
      try { await D.marcar(tabla, v.id, activo); }
      catch (e) { activo = !activo; if (total !== null) total += activo ? 1 : -1; pintar(); B.fallo(e); }
      ocupado = false;
    });
    const estado = tabla === 'likes' ? Promise.all([D.meGusta(v.id), D.likes(v.id)]) : Promise.all([D.guardado(v.id), null]);
    estado.then(function (r) { activo = r[0]; total = r[1]; pintar(); }).catch(console.error);
    return b;
  }

  function botonSeguir(id) {
    if (B.yo && B.yo.id === id) return null;
    let activo = false, ocupado = false;
    const b = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'false' }, 'Seguir');
    function pintar() { b.textContent = activo ? 'Siguiendo' : 'Seguir'; b.setAttribute('aria-pressed', String(activo)); }
    b.addEventListener('click', async function () {
      if (!B.yo) return B.abrirCuenta('entrar');
      if (ocupado) return;
      ocupado = true;
      try { await D.seguir(id, !activo); activo = !activo; pintar(); b.dispatchEvent(new CustomEvent('cambio', { detail: activo })); } catch (e) { B.fallo(e); }
      ocupado = false;
    });
    D.sigo(id).then(function (s) { activo = s; pintar(); }).catch(console.error);
    return b;
  }

  function accionesDeDueno(v, alCambiar) {
    const mio = B.yo && B.yo.id === v.user_id;
    if (!mio && !B.soyAdmin) return null;
    async function borrar() {
      if (!await B.confirmar('¿Borrar “' + v.titulo + '”? No se puede deshacer.', 'Borrar video')) return;
      try { await D.borrarVideo(v.id); B.aviso('Video borrado.'); alCambiar('borrado'); } catch (e) { B.fallo(e); }
    }
    function admin(funcion, campo, si, no) {
      return h('button', { class: 'btn accion', type: 'button', onclick: async function () {
        try { await D.admin.llamar(funcion, { target_id: v.id, valor: !v[campo] }); v[campo] = !v[campo]; this.textContent = v[campo] ? si : no; B.aviso('Listo.'); } catch (e) { B.fallo(e); }
      } }, v[campo] ? si : no);
    }
    return h('div', { class: 'acciones dueno' }, h('span', { class: 'dato' }, mio ? 'Tu video' : 'Administrador'),
      mio ? h('button', { class: 'btn accion', type: 'button', onclick: function () { B.abrirEditarVideo(v, function () { alCambiar('editado'); }); } }, B.icono('editar'), 'Editar') : null,
      B.soyAdmin ? admin('admin_destacar_video', 'destacado', 'Quitar destacado', 'Destacar') : null,
      B.soyAdmin ? admin('admin_ocultar_video', 'oculto', 'Volver a mostrar', 'Ocultar') : null,
      h('button', { class: 'btn accion peligro', type: 'button', onclick: borrar }, B.icono('borrar'), 'Borrar'));
  }

  B.abrirComentarios = function (v) { B.ventana('Comentarios', comentarios(v), { clase: 'media' }); };
  function comentarios(v) {
    const caja = h('div', { class: 'lista-com' }, B.cargando());
    async function pintar() {
      try {
        const filas = await D.comentarios(v.id);
        const perfiles = await D.perfiles(filas.map(function (c) { return c.user_id; }));
        caja.replaceChildren();
        if (!filas.length) caja.append(h('p', { class: 'dato' }, 'Nadie ha comentado todavía.'));
        filas.forEach(function (c) {
          const p = perfiles[c.user_id];
          const puede = B.yo && (B.yo.id === c.user_id || B.soyAdmin);
          caja.append(h('div', { class: 'comentario' }, B.avatar(p || { username: c.autor }),
            h('div', {}, h('p', { class: 'dato' }, h('a', { href: '#/u/' + c.user_id }, B.nombre(p, c.autor)), ' · ' + B.hace(c.created_at)), h('p', { class: 'com-texto' }, c.texto)),
            puede ? h('button', { class: 'btn-ico', type: 'button', 'aria-label': 'Borrar comentario', onclick: async function () {
              if (!await B.confirmar('¿Borrar este comentario?', 'Borrar')) return;
              try { await D.borrarComentario(c); pintar(); } catch (e) { B.fallo(e); }
            } }, B.icono('borrar')) : null));
        });
      } catch (e) { caja.replaceChildren(h('p', { class: 'error-texto' }, B.explicar(e))); }
    }
    pintar();
    const campo = h('input', { type: 'text', maxlength: 300, placeholder: 'Escribe un comentario', 'aria-label': 'Tu comentario', required: true });
    const enviar = h('button', { class: 'btn', type: 'submit' }, 'Comentar');
    const forma = B.yo ? h('form', { class: 'com-forma', onsubmit: async function (e) {
      e.preventDefault();
      if (!campo.value.trim()) return;
      enviar.disabled = true;
      try { await D.comentar(v.id, campo.value.trim()); campo.value = ''; await pintar(); } catch (x) { B.fallo(x); }
      enviar.disabled = false;
    } }, campo, enviar) : h('p', { class: 'com-entrar' }, h('button', { class: 'enlace', type: 'button', onclick: function () { B.abrirCuenta('entrar'); } }, 'Inicia sesión'), ' para comentar.');
    return h('div', {}, forma, caja);
  }

  B.compartir = async function (v) {
    const url = location.origin + location.pathname + B.enlaceVideo(v);
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: v.titulo, url: url }); } catch (_) { /* la persona canceló */ }
      return;
    }
    const campo = h('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Enlace del video', onfocus: function () { this.select(); } });
    function red(nombre, destino) { return h('a', { class: 'btn', href: destino, target: '_blank', rel: 'noopener noreferrer' }, nombre); }
    B.ventana('Compartir video', [h('div', { class: 'com-forma' }, campo, h('button', { class: 'btn principal', type: 'button', onclick: async function () {
      try { await navigator.clipboard.writeText(url); B.aviso('Enlace copiado.'); } catch (_) { campo.focus(); B.aviso('Copia el enlace con Ctrl + C.'); }
    } }, 'Copiar')), h('div', { class: 'fila-botones' },
      red('WhatsApp', 'https://wa.me/?text=' + encodeURIComponent(v.titulo + ' ' + url)),
      red('Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url)),
      red('X', 'https://twitter.com/intent/tweet?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(v.titulo)))], { clase: 'chica' });
  };

  B.reportar = function (v) {
    const motivos = ['Contenido sexual', 'Pone en riesgo a un menor', 'Violencia u odio', 'Derechos de autor', 'Spam o engaño', 'Otro motivo'];
    const d = B.ventana('Reportar video', h('form', { class: 'forma', onsubmit: async function (e) {
      e.preventDefault();
      const motivo = new FormData(this).get('motivo');
      this.querySelector('button').disabled = true;
      try { await D.reportar(v.id, motivo); d.close(); B.aviso('Gracias. Vamos a revisar este video.'); }
      catch (x) { B.fallo(x); this.querySelector('button').disabled = false; }
    } }, h('fieldset', {}, h('legend', {}, '¿Qué pasa con este video?'), motivos.map(function (m, i) {
      return h('label', { class: 'opcion' }, h('input', { type: 'radio', name: 'motivo', value: m, required: true, checked: i === 0 }), m);
    })), h('p', { class: 'dato' }, 'Solo el administrador ve los reportes.'), h('button', { class: 'btn principal', type: 'submit' }, 'Enviar reporte')), { clase: 'chica' });
  };

  function noExiste() {
    return h('div', { class: 'pagina' }, B.vacio('Ese video ya no está', 'Pudo haberlo borrado su dueño.', h('a', { class: 'btn', href: '#/' }, 'Ir al inicio')));
  }

  V.video = async function (id) {
    const v = await D.video(id).catch(function (e) { if (e.code === '22P02') return null; throw e; });
    if (!v) return noExiste();
    const perfiles = await D.perfiles([v.user_id]);
    const p = perfiles[v.user_id];
    document.title = v.titulo + ' · Bolíx';
    const video = h('video', { controls: true, playsinline: true, preload: 'metadata', poster: B.urlSegura(v.cover_url) });
    const roto = errorDeVideo(video);
    video.addEventListener('error', roto);
    contarVista(video, v.id);
    // Arranca recién cuando ya está en pantalla (si cambiaste de página antes, no suena de fondo)
    setTimeout(function () {
      if (!video.isConnected) return;
      video.src = B.urlSegura(v.video_url) || 'data:,';
      video.play().catch(function () { /* el navegador pide que toques play */ });
      B.alSalir(function () { video.pause(); video.removeAttribute('src'); video.load(); });
    }, 0);

    const lado = h('div', { class: 'sigue' }, B.cargando());
    D.videos({ categoria: v.categoria, corto: false, cuantos: 9 }).then(async function (mismos) {
      let r = mismos.filter(function (x) { return x.id !== v.id; });
      if (r.length < 6) {
        const otros = await D.videos({ corto: false, cuantos: 14 });
        otros.forEach(function (x) { if (x.id !== v.id && !r.some(function (y) { return y.id === x.id; })) r.push(x); });
      }
      r = r.slice(0, 8);
      const ps = await D.perfiles(r.map(function (x) { return x.user_id; }));
      lado.replaceChildren.apply(lado, r.length ? r.map(function (x) { return B.tarjeta(x, ps); }) : [h('p', { class: 'dato' }, 'Cuando haya más videos, aparecerán aquí.')]);
    }).catch(function (e) { lado.replaceChildren(h('p', { class: 'dato' }, B.explicar(e))); });

    return h('div', { class: 'ver' },
      h('div', { class: 'ver-principal' }, h('div', { class: 'marco' }, video),
        h('h1', {}, v.titulo),
        h('p', { class: 'dato' }, B.vistas(v.vistas) + ' · ' + B.hace(v.created_at) + ' · ', h('a', { href: '#/categoria/' + encodeURIComponent(v.categoria) }, v.categoria)),
        h('div', { class: 'ver-barra' },
          h('div', { class: 'ver-autor' }, h('a', { href: '#/u/' + v.user_id }, B.avatar(p || { username: v.autor }), B.nombre(p, v.autor)), botonSeguir(v.user_id)),
          h('div', { class: 'acciones' }, botonMarca(v, 'likes', 'corazon', 'Me gusta', 'Te gusta'), botonMarca(v, 'favoritos', 'marcador', 'Guardar', 'Guardado'),
            h('button', { class: 'btn accion', type: 'button', onclick: function () { B.compartir(v); } }, B.icono('compartir'), 'Compartir'),
            h('button', { class: 'btn accion', type: 'button', onclick: function () { B.reportar(v); } }, B.icono('bandera'), 'Reportar'))),
        accionesDeDueno(v, function (que) { if (que === 'borrado') location.hash = '#/u/' + v.user_id; else B.repintar(); }),
        v.descripcion ? h('p', { class: 'descripcion' }, v.descripcion) : null,
        h('section', { class: 'coments' }, h('h2', {}, 'Comentarios'), comentarios(v))),
      h('aside', {}, h('h2', {}, 'Sigue viendo'), lado));
  };

  // ---------- SHORTS ----------
  let silencio = true; // los navegadores solo dejan empezar solo si está sin sonido
  V.shorts = async function (id) {
    let filas = await D.videos({ corto: true, cuantos: 40 });
    if (id) {
      const primero = filas.find(function (v) { return v.id === id; }) || await D.video(id).catch(function () { return null; });
      if (!primero) return noExiste();
      filas = [primero].concat(filas.filter(function (v) { return v.id !== primero.id; }));
    }
    if (!filas.length) return h('div', { class: 'pagina' }, B.vacio('Todavía no hay Shorts', 'Son videos verticales de hasta 90 segundos.', botonSubir()));
    const perfiles = await D.perfiles(filas.map(function (v) { return v.user_id; }));
    const pista = h('div', { class: 'pista', tabindex: '0', 'aria-label': 'Shorts' });
    const videos = [];

    filas.forEach(function (v) {
      const p = perfiles[v.user_id];
      const video = h('video', { loop: true, playsinline: true, preload: 'none', poster: B.urlSegura(v.cover_url), 'aria-label': v.titulo });
      video.muted = silencio;
      video.dataset.src = B.urlSegura(v.video_url) || '';
      video.addEventListener('error', errorDeVideo(video));
      video.addEventListener('click', function () { if (video.paused) video.play(); else video.pause(); });
      contarVista(video, v.id);
      videos.push(video);
      const mudo = h('button', { class: 'btn-ico', type: 'button', 'aria-label': 'Activar o quitar sonido', onclick: function () {
        silencio = !silencio;
        videos.forEach(function (x) { x.muted = silencio; });
        pista.querySelectorAll('.mudo').forEach(function (b) { b.replaceChildren(B.icono(silencio ? 'mudo' : 'sonido')); });
      } }, B.icono(silencio ? 'mudo' : 'sonido'));
      mudo.classList.add('mudo');
      const mio = B.yo && (B.yo.id === v.user_id || B.soyAdmin);
      pista.append(h('article', { class: 'short', 'data-id': v.id }, video, h('div', { class: 'short-pie' },
        h('a', { href: '#/u/' + v.user_id, class: 'short-autor' }, B.avatar(p || { username: v.autor }), B.nombre(p, v.autor)),
        h('h2', {}, v.titulo)),
        h('div', { class: 'short-lado' }, mudo, botonMarca(v, 'likes', 'corazon', '', ''),
          h('button', { class: 'btn-ico', type: 'button', onclick: function () { B.abrirComentarios(v); }, 'aria-label': 'Comentarios' }, B.icono('comentar')),
          h('button', { class: 'btn-ico', type: 'button', onclick: function () { B.compartir(v); }, 'aria-label': 'Compartir' }, B.icono('compartir')),
          h('button', { class: 'btn-ico', type: 'button', onclick: function () { B.reportar(v); }, 'aria-label': 'Reportar' }, B.icono('bandera')),
          mio ? h('a', { class: 'btn-ico', href: '#/video/' + v.id, 'aria-label': 'Administrar este video' }, B.icono('escudo')) : null)));
    });
    // Solo se descarga el que miras y el siguiente: ahorra datos
    const o = new IntersectionObserver(function (xs) {
      xs.forEach(function (x) {
        const i = videos.indexOf(x.target.querySelector('video'));
        if (i < 0) return;
        const video = videos[i];
        if (x.isIntersecting) {
          [video, videos[i + 1]].forEach(function (y) { if (y && !y.getAttribute('src') && y.dataset.src) { y.preload = 'metadata'; y.src = y.dataset.src; } });
          video.play().catch(function () { /* espera el toque */ });
          history.replaceState(null, '', '#/shorts/' + x.target.dataset.id);
        } else { video.pause(); }
      });
    }, { root: pista, threshold: 0.6 });
    pista.querySelectorAll('.short').forEach(function (s) { o.observe(s); });
    B.alSalir(function () { o.disconnect(); videos.forEach(function (x) { x.pause(); x.removeAttribute('src'); }); });
    setTimeout(function () { pista.focus({ preventScroll: true }); }, 0);
    return pista;
  };

  // ---------- PERFIL ----------
  V.perfil = async function (id, pestana) {
    const mio = B.yo && B.yo.id === id;
    const p = await D.perfil(id).catch(function (e) { if (e.code === '22P02') return null; throw e; });
    if (!p) return h('div', { class: 'pagina' }, B.vacio('No encontramos ese perfil', '', h('a', { class: 'btn', href: '#/gente' }, 'Ver usuarios')));
    document.title = p.username + ' · Bolíx';
    const n = await Promise.all([D.cuantosSiguen(id), D.aCuantosSigue(id)]);
    const numSeg = h('strong', {}, B.numero(n[0]));
    const seguir = botonSeguir(id);
    if (seguir) seguir.addEventListener('cambio', function (e) { n[0] += e.detail ? 1 : -1; numSeg.textContent = B.numero(n[0]); });
    function verLista(tipo) {
      return async function () {
        const caja = h('div', {}, B.cargando());
        const d = B.ventana(tipo === 'seguidores' ? 'Seguidores' : 'Siguiendo', caja, { clase: 'media' });
        try {
          const g = await D.listaSeguir(id, tipo);
          caja.replaceChildren(g.length ? fichas(g) : h('p', { class: 'dato' }, 'Nadie por ahora.'));
          caja.addEventListener('click', function (e) { if (e.target.closest('a')) d.close(); });
        } catch (e) { caja.replaceChildren(h('p', { class: 'error-texto' }, B.explicar(e))); }
      };
    }
    pestana = pestana || 'videos';
    const pestanas = [['videos', 'Videos'], ['shorts', 'Shorts']].concat(mio ? [['guardados', 'Guardados']] : []);
    let cuerpo;
    if (pestana === 'guardados' && mio) {
      const g = await D.guardados();
      cuerpo = g.length ? rejilla(g, await D.perfiles(g.map(function (v) { return v.user_id; }))) : B.vacio('No guardaste ningún video', 'Toca “Guardar” en un video para tenerlo aquí.');
    } else {
      const corto = pestana === 'shorts';
      cuerpo = lista({ usuario: id, corto: corto }, function () {
        return B.vacio(mio ? 'Todavía no subiste ' + (corto ? 'Shorts' : 'videos') : 'Todavía no hay ' + (corto ? 'Shorts' : 'videos'), '', mio ? botonSubir() : null);
      });
    }
    const fondo = B.urlSegura(p.portada_url);
    return h('div', { class: 'pagina perfil' },
      h('div', { class: 'perfil-fondo' }, fondo ? h('img', { src: fondo, alt: '' }) : null),
      h('header', { class: 'perfil-cab' }, B.avatar(p, 'grande'),
        h('div', { class: 'perfil-datos' }, h('h1', {}, B.nombre(p)), p.bio ? h('p', {}, p.bio) : null,
          h('p', { class: 'perfil-num' }, h('button', { class: 'enlace', type: 'button', onclick: verLista('seguidores') }, numSeg, n[0] === 1 ? ' seguidor' : ' seguidores'),
            h('button', { class: 'enlace', type: 'button', onclick: verLista('siguiendo') }, h('strong', {}, B.numero(n[1])), ' siguiendo'))),
        h('div', { class: 'acciones' }, mio ? [B.soyAdmin ? h('a', { class: 'btn', href: '#/admin' }, 'Administrar') : null,
          h('button', { class: 'btn', type: 'button', onclick: B.abrirEditarPerfil }, 'Editar perfil'),
          p.verificado ? null : h('button', { class: 'btn', type: 'button', onclick: pedirVerificacion }, 'Pedir verificación'),
          h('button', { class: 'btn', type: 'button', onclick: B.salir }, 'Cerrar sesión')] : seguir)),
      h('nav', { class: 'chips', 'aria-label': 'Secciones del perfil' }, pestanas.map(function (t) {
        return h('a', { class: 'chip', href: '#/u/' + id + (t[0] === 'videos' ? '' : '/' + t[0]), 'aria-current': t[0] === pestana ? 'page' : null }, t[1]);
      })), cuerpo);
  };

  function pedirVerificacion() {
    const d = B.ventana('Pedir verificación', h('form', { class: 'forma', onsubmit: async function (e) {
      e.preventDefault();
      const b = this.querySelector('button'); b.disabled = true;
      try { await D.pedirVerificacion(new FormData(this).get('motivo').trim()); d.close(); B.aviso('Solicitud enviada. La revisará el administrador.'); }
      catch (x) { B.fallo(x); b.disabled = false; }
    } }, h('label', {}, 'Cuéntanos quién eres y qué publicas', h('textarea', { name: 'motivo', required: true, maxlength: 500, rows: 4 })), h('button', { class: 'btn principal', type: 'submit' }, 'Enviar solicitud')), { clase: 'chica' });
  }

  // ---------- GENTE ----------
  function fichas(gente) {
    return h('div', { class: 'fichas' }, gente.map(function (p) {
      return h('a', { class: 'ficha', href: '#/u/' + p.user_id }, B.avatar(p), h('span', {}, B.nombre(p), p.bio ? h('span', { class: 'dato' }, p.bio) : null));
    }));
  }
  V.gente = async function () {
    const g = await D.gente();
    return h('div', { class: 'pagina' }, h('h1', {}, 'Usuarios'), g.length ? fichas(g) : B.vacio('Todavía no hay usuarios', ''));
  };

  // ---------- SIGUIENDO E HISTORIAL ----------
  V.siguiendo = async function () {
    if (!B.yo) return pedirCuenta('Aquí verás a quienes sigues', 'Inicia sesión para armar tu propia lista.');
    const g = await D.listaSeguir(B.yo.id, 'siguiendo');
    const nada = function () { return B.vacio('Aún no hay videos de quienes sigues', 'Sigue a más personas para llenar esta página.', h('a', { class: 'btn', href: '#/gente' }, 'Ver usuarios')); };
    return h('div', { class: 'pagina' }, h('h1', {}, 'Siguiendo'), g.length ? lista({ usuarios: g.map(function (p) { return p.user_id; }) }, nada) : nada());
  };
  V.historial = async function () {
    if (!B.yo) return pedirCuenta('Aquí verás lo que miraste', 'Inicia sesión para guardar tu historial.');
    const f = await D.historial();
    const perfiles = await D.perfiles(f.map(function (v) { return v.user_id; }));
    return h('div', { class: 'pagina' }, h('div', { class: 'cab' }, h('h1', {}, 'Historial'), f.length ? h('button', { class: 'btn', type: 'button', onclick: async function () {
      if (!await B.confirmar('¿Borrar todo tu historial?', 'Borrar historial')) return;
      try { await D.borrarHistorial(); B.repintar(); } catch (e) { B.fallo(e); }
    } }, 'Borrar historial') : null), f.length ? rejilla(f, perfiles) : B.vacio('No has visto videos todavía', 'Los que mires con tu cuenta aparecerán aquí.'));
  };

  // ---------- AVISOS ----------
  V.avisos = async function () {
    if (!B.yo) return pedirCuenta('Aquí verás tus avisos', 'Inicia sesión para saber quién comentó o te siguió.');
    const filas = await D.avisos();
    const perfiles = await D.perfiles(filas.map(function (n) { return n.actor_id; }));
    if (filas.some(function (n) { return !n.leida; })) D.marcarLeidos().then(B.revisarAvisos).catch(console.error);
    const texto = { comentario: ' comentó tu video', like: ' le dio me gusta a tu video', seguidor: ' empezó a seguirte' };
    return h('div', { class: 'pagina angosta' }, h('h1', {}, 'Avisos'), filas.length ? h('div', { class: 'fichas una' }, filas.map(function (n) {
      const p = perfiles[n.actor_id];
      return h('a', { class: 'ficha' + (n.leida ? '' : ' nueva'), href: n.video_id ? '#/video/' + n.video_id : '#/u/' + n.actor_id }, B.avatar(p || { username: n.actor_nombre }),
        h('span', {}, h('span', {}, B.nombre(p, n.actor_nombre || 'Alguien'), texto[n.tipo] || ' hizo algo nuevo'), h('span', { class: 'dato' }, B.hace(n.created_at))));
    })) : B.vacio('Sin avisos por ahora', 'Te contaremos cuando alguien comente, te siga o le guste un video tuyo.'));
  };

  // ---------- ADMINISTRACIÓN ----------
  V.admin = async function (pestana) {
    if (!B.soyAdmin) return h('div', { class: 'pagina' }, B.vacio('Esta página es solo para administradores', '', h('a', { class: 'btn', href: '#/' }, 'Ir al inicio')));
    pestana = pestana || 'reportes';
    const r = await D.admin.resumen();
    const usado = r.bytes / 1073741824;
    async function hacer(funcion, datos) { try { await D.admin.llamar(funcion, datos); B.aviso('Listo.'); B.repintar(); } catch (e) { B.fallo(e); } }
    function boton(texto, accion, clase) { return h('button', { class: 'btn accion ' + (clase || ''), type: 'button', onclick: accion }, texto); }
    let cuerpo;

    if (pestana === 'usuarios') {
      const zona = h('div', { class: 'filas' });
      const cargar = async function (texto) {
        const g = await D.admin.usuarios(texto);
        zona.replaceChildren.apply(zona, g.length ? g.map(function (u) {
          const hasta = u.baneado_hasta ? new Date(u.baneado_hasta) : null, baneado = hasta && hasta > new Date();
          const tiempo = h('select', { 'aria-label': 'Tiempo de suspensión' }, [[1, '1 día'], [7, '7 días'], [30, '30 días'], [36500, 'Para siempre']].map(function (x) { return h('option', { value: x[0] }, x[1]); }));
          return h('div', { class: 'fila' }, h('a', { class: 'fila-txt', href: '#/u/' + u.user_id }, B.avatar(u), h('span', {}, B.nombre(u),
            h('span', { class: 'dato' }, baneado ? (hasta.getFullYear() > 2100 ? 'Suspendido para siempre' : 'Suspendido hasta el ' + hasta.toLocaleDateString('es')) : 'Activo'))),
          h('div', { class: 'acciones' }, boton(u.verificado ? 'Quitar verificación' : 'Verificar', function () { hacer('admin_verificar_usuario', { target_user: u.user_id, valor: !u.verificado }); }),
            baneado ? boton('Levantar suspensión', function () { hacer('admin_banear_usuario', { target_user: u.user_id, hasta: null }); }) : [tiempo, boton('Suspender', async function () {
              if (!await B.confirmar('¿Suspender a ' + u.username + '?', 'Suspender')) return;
              hacer('admin_banear_usuario', { target_user: u.user_id, hasta: new Date(Date.now() + Number(tiempo.value) * 86400000).toISOString() });
            }, 'peligro')]));
        }) : [h('p', { class: 'dato' }, 'Nadie con ese nombre.')]);
      };
      await cargar();
      let espera;
      cuerpo = h('div', {}, h('input', { type: 'search', class: 'busca-admin', placeholder: 'Buscar usuario', 'aria-label': 'Buscar usuario', oninput: function () {
        const t = this.value.trim(); clearTimeout(espera); espera = setTimeout(function () { cargar(t).catch(B.fallo); }, 300);
      } }), zona);
    } else if (pestana === 'verificacion') {
      const s = await D.admin.solicitudes();
      const ps = await D.perfiles(s.map(function (x) { return x.user_id; }));
      cuerpo = s.length ? h('div', { class: 'filas' }, s.map(function (x) {
        return h('div', { class: 'fila' }, h('a', { class: 'fila-txt', href: '#/u/' + x.user_id }, B.avatar(ps[x.user_id]), h('span', {}, B.nombre(ps[x.user_id]), h('span', { class: 'dato' }, x.motivo))),
          h('div', { class: 'acciones' }, boton('Aprobar', function () { hacer('admin_resolver_verificacion', { target_id: x.id, aprobar: true }); }),
            boton('Rechazar', function () { hacer('admin_resolver_verificacion', { target_id: x.id, aprobar: false }); })));
      })) : B.vacio('No hay solicitudes pendientes', '');
    } else {
      const reps = await D.admin.reportes();
      const vs = await D.videosPorId(Array.from(new Set(reps.map(function (x) { return x.video_id; }).filter(Boolean))));
      // Un renglón por video, con sus motivos sumados
      const porVideo = vs.map(function (v) {
        const suyos = reps.filter(function (x) { return x.video_id === v.id; }), motivos = {};
        suyos.forEach(function (x) { motivos[x.motivo] = (motivos[x.motivo] || 0) + 1; });
        return { v: v, suyos: suyos, texto: Object.keys(motivos).map(function (m) { return m + ' (' + motivos[m] + ')'; }).join(', ') };
      }).sort(function (a, b) { return b.suyos.length - a.suyos.length; });
      cuerpo = porVideo.length ? h('div', { class: 'filas' }, porVideo.map(function (x) {
        return h('div', { class: 'fila' }, h('a', { class: 'fila-txt', href: '#/video/' + x.v.id }, B.portada(x.v, 'mini'), h('span', {}, h('strong', {}, x.v.titulo), h('span', { class: 'dato' }, x.texto))),
          h('div', { class: 'acciones' },
            boton(x.v.oculto ? 'Volver a mostrar' : 'Ocultar', function () { hacer('admin_ocultar_video', { target_id: x.v.id, valor: !x.v.oculto }); }),
            boton('Descartar', async function () {
              try { for (const rep of x.suyos) await D.admin.llamar('admin_borrar_reporte', { target_id: rep.id }); B.repintar(); } catch (e) { B.fallo(e); }
            }),
            boton('Borrar video', async function () {
              if (!await B.confirmar('¿Borrar “' + x.v.titulo + '”? No se puede deshacer.', 'Borrar video')) return;
              try { await D.borrarVideo(x.v.id); B.repintar(); } catch (e) { B.fallo(e); }
            }, 'peligro')));
      })) : B.vacio('No hay reportes pendientes', '');
    }
    function dato(num, texto) { return h('div', {}, h('strong', {}, num), h('span', {}, texto)); }
    return h('div', { class: 'pagina' }, h('h1', {}, 'Administración'),
      h('div', { class: 'cifras' }, dato(B.numero(r.usuarios), 'usuarios'), dato(B.numero(r.videos), 'videos'), dato(B.numero(r.vistas), 'vistas'), dato(B.numero(r.likes), 'me gusta')),
      h('div', { class: 'espacio' + (usado > 0.8 ? ' lleno' : '') }, h('label', { for: 'espacio' }, 'Espacio usado: ' + B.peso(r.bytes) + ' de 1 GB (plan gratis)'), h('progress', { id: 'espacio', max: 1, value: Math.min(1, usado) })),
      h('nav', { class: 'chips', 'aria-label': 'Secciones' }, [['reportes', 'Reportes'], ['usuarios', 'Usuarios'], ['verificacion', 'Verificación']].map(function (t) {
        return h('a', { class: 'chip', href: '#/admin/' + t[0], 'aria-current': t[0] === pestana ? 'page' : null }, t[1]);
      })), cuerpo);
  };
})();
