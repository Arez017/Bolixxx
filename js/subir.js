// ============================================================
// BOLÍX · FORMULARIOS — subir, editar video y editar perfil
// ============================================================
(function () {
  'use strict';
  const B = window.BOLIX, h = B.h, D = B.datos;
  const TIPOS_VIDEO = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };

  function revisarVideo(f) {
    if (!TIPOS_VIDEO[f.type]) return 'Ese formato no se acepta. Usa MP4, WebM o MOV.';
    if (f.size > B.maxVideoMB * 1048576) return 'Pesa ' + B.peso(f.size) + ' y el máximo es ' + B.maxVideoMB + ' MB. Comprímelo o recórtalo.';
    return null;
  }

  // Achica cualquier imagen a JPG: una foto de 6 MB queda en unos 100 KB
  async function achicar(archivo, maxAncho) {
    const mapa = await createImageBitmap(archivo).catch(function () { throw new Error('No se pudo leer esa imagen. Usa JPG, PNG o WebP.'); });
    return dibujar(mapa, mapa.width, mapa.height, maxAncho);
  }
  function dibujar(fuente, ancho, alto, maxAncho) {
    const e = Math.min(1, maxAncho / ancho), c = document.createElement('canvas');
    c.width = Math.round(ancho * e); c.height = Math.round(alto * e);
    c.getContext('2d').drawImage(fuente, 0, 0, c.width, c.height);
    return new Promise(function (bien, mal) { c.toBlob(function (b) { if (b) bien(b); else mal(new Error('No se pudo crear la portada.')); }, 'image/jpeg', 0.82); });
  }
  function opciones(actual) { return B.categorias.map(function (c) { return h('option', { value: c, selected: c === actual }, c); }); }
  function casilla(nombre, texto, marcada) { return h('label', { class: 'opcion' }, h('input', { type: 'checkbox', name: nombre, checked: marcada }), h('span', {}, texto)); }

  // Barra de avance compartida por los formularios
  function barra() {
    const p = h('progress', { max: 1, value: 0 }), t = h('span', { class: 'dato', role: 'status' });
    const caja = h('div', { class: 'avance', hidden: true }, p, t);
    return { caja: caja, poner: function (v, texto) { caja.hidden = false; p.value = v; t.textContent = texto; }, ocultar: function () { caja.hidden = true; } };
  }

  // ---------- SUBIR ----------
  B.abrirSubir = function () {
    if (!B.yo) return B.abrirCuenta('entrar', 'Inicia sesión para subir videos.');
    let archivo = null, url = null, portadaPropia = null, subiendo = false, listo = false;
    const vista = h('video', { muted: true, playsinline: true, preload: 'auto' });
    vista.muted = true;
    const punto = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0.1, 'aria-label': 'Momento de la portada', oninput: function () { if (vista.duration) vista.currentTime = vista.duration * this.value; } });
    const info = h('p', { class: 'dato' });
    const errorEl = h('p', { class: 'error-texto', role: 'alert' });
    const entrada = h('input', { type: 'file', accept: 'video/mp4,video/webm,video/quicktime', class: 'oculto-visual', onchange: function () { if (this.files[0]) elegir(this.files[0]); } });
    const zona = h('label', { class: 'soltar', ondragover: function (e) { e.preventDefault(); zona.classList.add('encima'); }, ondragleave: function () { zona.classList.remove('encima'); },
      ondrop: function (e) { e.preventDefault(); zona.classList.remove('encima'); if (e.dataTransfer.files[0]) elegir(e.dataTransfer.files[0]); } },
      entrada, h('strong', {}, 'Elige un video o arrástralo aquí'), h('span', { class: 'dato' }, 'MP4, WebM o MOV de hasta ' + B.maxVideoMB + ' MB'));
    const imagen = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'oculto-visual', onchange: async function () {
      if (!this.files[0]) return;
      try { portadaPropia = await achicar(this.files[0], 960); txtImagen.textContent = 'Usando: ' + this.files[0].name; } catch (e) { B.fallo(e); }
    } });
    const txtImagen = h('span', {}, 'O sube tu propia imagen');
    const avance = barra();
    const publicar = h('button', { class: 'btn principal', type: 'submit' }, 'Publicar');
    const forma = h('form', { class: 'forma', hidden: true, onsubmit: enviar },
      h('div', { class: 'previa' }, vista, h('div', {}, info, h('label', {}, 'Mueve para elegir la portada', punto), h('label', { class: 'enlace' }, imagen, txtImagen))),
      h('label', {}, 'Título', h('input', { type: 'text', name: 'titulo', required: true, maxlength: 100 })),
      h('label', {}, 'Categoría', h('select', { name: 'categoria' }, opciones())),
      h('label', {}, 'Descripción (opcional)', h('textarea', { name: 'descripcion', rows: 3, maxlength: 2000 })),
      casilla('corto', 'Es un Short (vertical, de hasta 90 segundos)'),
      casilla('derechos', ['El video es mío o tengo permiso para publicarlo, y cumple los ', h('a', { href: 'terminos.html', target: '_blank' }, 'Términos'), '.']),
      avance.caja, publicar);
    forma.elements.derechos.required = true;
    const d = B.ventana('Subir video', [zona, errorEl, forma], { clase: 'media', alCerrar: function () {
      if (url) URL.revokeObjectURL(url);
      window.removeEventListener('beforeunload', frenar);
    } });
    d.addEventListener('cancel', function (e) { if (subiendo) e.preventDefault(); });
    d.querySelector('.ventana-cab .btn-ico').addEventListener('click', function (e) { if (subiendo) { e.stopImmediatePropagation(); B.aviso('Espera a que termine de subir.', true); } }, true);
    d.addEventListener('click', function (e) { if (subiendo && e.target === d) e.stopImmediatePropagation(); }, true);
    function frenar(e) { if (subiendo) e.preventDefault(); }
    window.addEventListener('beforeunload', frenar);

    function elegir(f) {
      errorEl.textContent = revisarVideo(f) || '';
      if (errorEl.textContent) return;
      archivo = f; listo = false; publicar.disabled = true;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(f);
      vista.src = url;
      zona.hidden = true; forma.hidden = false;
      info.textContent = f.name + ' · ' + B.peso(f.size);
      if (!forma.elements.titulo.value) forma.elements.titulo.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 100);
    }
    vista.addEventListener('loadedmetadata', function () {
      // Sin imagen = el navegador no entiende el video (pasa con HEVC de algunos iPhone)
      if (!vista.videoWidth) return noSeLee();
      listo = true; publicar.disabled = false;
      info.textContent = archivo.name + ' · ' + B.peso(archivo.size) + ' · ' + B.duracion(vista.duration);
      forma.elements.corto.checked = vista.videoHeight > vista.videoWidth && vista.duration <= 90;
      vista.currentTime = isFinite(vista.duration) ? vista.duration * 0.1 : 0;
    });
    vista.addEventListener('error', function () { if (url) noSeLee(); });
    function noSeLee() {
      zona.hidden = false; forma.hidden = true; entrada.value = ''; forma.elements.titulo.value = '';
      errorEl.textContent = 'Tu navegador no puede leer ese video, así que otros tampoco podrían verlo. Conviértelo a MP4 (H.264) y prueba otra vez.';
    }

    async function enviar(e) {
      e.preventDefault();
      if (!listo || subiendo) return;
      const x = forma.elements, subidos = [];
      if (x.corto.checked && vista.duration > 91) return B.aviso('Un Short dura hasta 90 segundos. Desmarca esa casilla.', true);
      subiendo = true; publicar.disabled = true;
      try {
        avance.poner(0, 'Preparando la portada…');
        const portada = portadaPropia || await dibujar(vista, vista.videoWidth, vista.videoHeight, 960);
        const videoUrl = await D.subirArchivo('videos', archivo, TIPOS_VIDEO[archivo.type], function (p) { avance.poner(p, 'Subiendo ' + Math.round(p * 100) + ' %'); });
        subidos.push(videoUrl);
        const coverUrl = await D.subirArchivo('covers', portada, 'jpg');
        subidos.push(coverUrl);
        avance.poner(1, 'Publicando…');
        const fila = await D.publicar({ titulo: x.titulo.value.trim(), categoria: x.categoria.value, descripcion: x.descripcion.value.trim() || null,
          video_url: videoUrl, cover_url: coverUrl, es_short: x.corto.checked, duracion: isFinite(vista.duration) ? Math.max(1, Math.round(vista.duration)) : null, user_id: B.yo.id });
        subiendo = false; d.close(); B.aviso('Video publicado.');
        location.hash = B.enlaceVideo(fila);
      } catch (err) {
        subiendo = false; publicar.disabled = false; avance.ocultar(); B.fallo(err);
        D.borrarArchivos(subidos).catch(console.error); // no deja archivos huérfanos ocupando espacio
      }
    }
  };

  // ---------- EDITAR VIDEO ----------
  B.abrirEditarVideo = function (v, alGuardar) {
    const avance = barra();
    const boton = h('button', { class: 'btn principal', type: 'submit' }, 'Guardar cambios');
    const d = B.ventana('Editar video', h('form', { class: 'forma', onsubmit: async function (e) {
      e.preventDefault();
      const x = this.elements, viejos = [], nuevos = [];
      const cambios = { titulo: x.titulo.value.trim(), categoria: x.categoria.value, descripcion: x.descripcion.value.trim() || null, es_short: x.corto.checked };
      boton.disabled = true;
      try {
        const nuevoVideo = x.video.files[0], nuevaPortada = x.portada.files[0];
        if (nuevoVideo) {
          const mal = revisarVideo(nuevoVideo);
          if (mal) throw new Error(mal);
          cambios.duracion = await medir(nuevoVideo);
          cambios.video_url = await D.subirArchivo('videos', nuevoVideo, TIPOS_VIDEO[nuevoVideo.type], function (p) { avance.poner(p, 'Subiendo ' + Math.round(p * 100) + ' %'); });
          nuevos.push(cambios.video_url); viejos.push(v.video_url);
        }
        if (nuevaPortada) {
          cambios.cover_url = await D.subirArchivo('covers', await achicar(nuevaPortada, 960), 'jpg');
          nuevos.push(cambios.cover_url); viejos.push(v.cover_url);
        }
        await D.guardarVideo(v.id, cambios);
        d.close(); B.aviso('Cambios guardados.'); alGuardar();
        D.borrarArchivos(viejos).catch(console.error);
      } catch (err) { boton.disabled = false; avance.ocultar(); B.fallo(err); D.borrarArchivos(nuevos).catch(console.error); }
    } }, h('label', {}, 'Título', h('input', { type: 'text', name: 'titulo', required: true, maxlength: 100, value: v.titulo })),
      h('label', {}, 'Categoría', h('select', { name: 'categoria' }, opciones(v.categoria))),
      h('label', {}, 'Descripción', h('textarea', { name: 'descripcion', rows: 3, maxlength: 2000 }, v.descripcion || '')),
      casilla('corto', 'Es un Short', v.es_short),
      h('label', {}, 'Cambiar portada (opcional)', h('input', { type: 'file', name: 'portada', accept: 'image/jpeg,image/png,image/webp' })),
      h('label', {}, 'Cambiar el archivo de video (opcional)', h('input', { type: 'file', name: 'video', accept: 'video/mp4,video/webm,video/quicktime' })),
      avance.caja, boton), { clase: 'media' });
  };
  function medir(archivo) {
    return new Promise(function (bien, mal) {
      const v = document.createElement('video'), u = URL.createObjectURL(archivo);
      v.preload = 'metadata';
      v.onloadedmetadata = function () { URL.revokeObjectURL(u); if (v.videoWidth) bien(isFinite(v.duration) ? Math.max(1, Math.round(v.duration)) : null); else v.onerror(); };
      v.onerror = function () { mal(new Error('Tu navegador no puede leer ese video. Conviértelo a MP4 (H.264).')); };
      v.src = u;
    });
  }

  // ---------- EDITAR PERFIL ----------
  B.abrirEditarPerfil = function () {
    const p = B.miPerfil || {};
    const boton = h('button', { class: 'btn principal', type: 'submit' }, 'Guardar perfil');
    const d = B.ventana('Editar perfil', h('form', { class: 'forma', onsubmit: async function (e) {
      e.preventDefault();
      const x = this.elements, viejos = [], nuevos = [];
      const cambios = { username: x.username.value.trim(), bio: x.bio.value.trim() || null, updated_at: new Date().toISOString() };
      boton.disabled = true;
      try {
        for (const par of [['foto', 'avatar_url', 320], ['fondo', 'portada_url', 1600]]) {
          const f = x[par[0]].files[0];
          if (!f) continue;
          cambios[par[1]] = await D.subirArchivo('perfiles', await achicar(f, par[2]), 'jpg');
          nuevos.push(cambios[par[1]]); viejos.push(p[par[1]]);
        }
        const r = await B.sb.from('perfiles').update(cambios).eq('user_id', B.yo.id);
        if (r.error) throw r.error;
        D.olvidarPerfil(B.yo.id);
        B.miPerfil = await D.perfil(B.yo.id);
        d.close(); B.aviso('Perfil guardado.'); B.pintarMarco(); B.repintar();
        D.borrarArchivos(viejos).catch(console.error);
      } catch (err) { boton.disabled = false; B.fallo(err); D.borrarArchivos(nuevos).catch(console.error); }
    } }, h('label', {}, 'Nombre de usuario', h('input', { type: 'text', name: 'username', required: true, minlength: 3, maxlength: 30, value: p.username || '' })),
      h('label', {}, 'Bio', h('textarea', { name: 'bio', rows: 2, maxlength: 160 }, p.bio || '')),
      h('label', {}, 'Foto de perfil', h('input', { type: 'file', name: 'foto', accept: 'image/jpeg,image/png,image/webp' })),
      h('label', {}, 'Imagen de fondo', h('input', { type: 'file', name: 'fondo', accept: 'image/jpeg,image/png,image/webp' })), boton), { clase: 'media' });
  };
})();
