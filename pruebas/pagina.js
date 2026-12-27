// Prueba la página en Chromium contra el SQL real. Lo lanza correr_pagina.sh
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), TMP = process.env.TMP_PRUEBA, FOTOS = process.env.FOTOS || TMP;
const HOST = 'https://txpexkgtolpynuezlxig.supabase.co';
const lit = v => v === null || v === undefined ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : `'${String(v).replace(/'/g, "''")}'`;
const id = x => { if (!/^[a-z_]+$/.test(x)) throw Error('id ' + x); return `"${x}"`; };
function sql(texto, quien) {
  const pre = quien === undefined ? '' : `select set_config('request.jwt.claims', ${lit(quien ? { sub: quien } : '')}, false), set_config('request.headers','{"x-forwarded-for":"1.1.1.1"}',false) \\g /dev/null\nset role ${quien ? 'authenticated' : 'anon'};\n`;
  try { return { sal: execFileSync('psql', ['-qtAX', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-d', 'web'], { input: pre + texto, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim() }; }
  catch (e) { const m = /ERROR:\s+(\w{5}): (.*)/.exec(e.stderr.toString()) || [0, '', e.stderr.toString()]; return { error: { code: m[1], message: m[2] } }; }
}
function api(o, quien) {
  if (o.tipo === 'entrar') {
    const u = sql(`select id from auth.users where email=${lit(o.email)}`).sal;
    return u && o.password === 'clave1234' ? { data: { session: { access_token: u, user: { id: u, email: o.email } } } } : { error: { message: 'Invalid login credentials' } };
  }
  if (o.tipo === 'crear') { const r = sql(`insert into auth.users(email,raw_user_meta_data) values (${lit(o.email)},${lit({ username: o.nombre })})`); return r.error ? r : { data: { user: { identities: [1] }, session: null } }; }
  if (o.tipo === 'borrar') { const r = sql(`delete from storage.objects where bucket_id=${lit(o.bucket)} and name in (${o.rutas.map(lit)})`, quien); return r.error ? r : { data: [] }; }
  if (o.tipo === 'rpc') { const r = sql(`select coalesce(json_agg(x), '[]') from public.${id(o.funcion)}(${Object.entries(o.datos).map(([k, v]) => id(k) + ' => ' + lit(v))}) x`, quien); if (r.error) return r; const d = JSON.parse(r.sal); return { data: o.funcion === 'borrar_video' ? d : d[0] }; }
  const t = 'public.' + id(o.tabla), op = { eq: '=', ilike: 'ilike' };
  const donde = o.filtros.length ? ' where ' + o.filtros.map(([f, c, v]) => f === 'in' ? (v.length ? `${id(c)} in (${v.map(lit)})` : 'false') : `${id(c)} ${op[f]} ${lit(v)}`).join(' and ') : '';
  let r;
  if (o.op === 'select') {
    if (o.solo) { r = sql(`select count(*) from ${t}${donde}`, quien); return r.error ? r : { count: Number(r.sal) }; }
    r = sql(`select coalesce(json_agg(x),'[]') from (select ${o.cols} from ${t}${donde}${o.orden.length ? ' order by ' + o.orden.map(([c, a]) => id(c) + (a ? '' : ' desc')) : ''}${o.limite ? ' limit ' + o.limite : ''}${o.desde ? ' offset ' + o.desde : ''}) x`, quien);
    if (r.error) return r; const d = JSON.parse(r.sal); return { data: o.uno ? d[0] || null : d };
  }
  if (o.op === 'delete') r = sql(`delete from ${t}${donde}`, quien);
  else if (o.op === 'update') r = sql(`update ${t} set ${Object.entries(o.valores).map(([k, v]) => id(k) + '=' + lit(v))}${donde}`, quien);
  else {
    const k = Object.keys(o.filas[0]);
    const con = o.op === 'upsert' ? ' on conflict (user_id, video_id) do update set visto_en=excluded.visto_en' : '';
    r = sql(`${o.volver ? 'with n as (' : ''}insert into ${t}(${k.map(id)}) values ${o.filas.map(f => `(${k.map(c => lit(f[c]))})`)}${con}${o.volver ? ' returning *) select json_agg(n) from n' : ''}`, quien);
    if (!r.error && o.volver) return { data: JSON.parse(r.sal) };
  }
  return r.error ? r : { data: null };
}

let bien = 0, mal = 0, subidos = 0;
const ok = (n, c) => { c ? bien++ : mal++; if (!c) console.log('  FALLA: ' + n); };

(async () => {
  const mimes = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
  const srv = http.createServer((q, s) => { const f = path.join(RAIZ, q.url.split('?')[0].replace(/\/$/, '/index.html')); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': mimes[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f)); }).listen(0);
  const BASE = `http://localhost:${srv.address().port}/`;
  const nav = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
  const errores = [];
  async function abrir(opciones, sinLibreria) {
    const ctx = await nav.newContext(Object.assign({ viewport: { width: 1400, height: 900 }, locale: 'es-BO' }, opciones));
    const p = await ctx.newPage(); let quien = '';
    await p.exposeFunction('__quien', x => { quien = x; });
    await p.exposeFunction('__api', t => JSON.stringify(api(JSON.parse(t), quien)));
    p.on('pageerror', e => errores.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errores.push(m.text()); });
    p.on('dialog', d => { errores.push('ALERTA EJECUTADA: ' + d.message()); d.dismiss(); });
    await ctx.route(u => !u.href.startsWith(BASE) && u.protocol.startsWith('http'), async r => {
      const q = r.request(), u = q.url();
      if (/supabase-js/.test(u)) return sinLibreria ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, 'cliente_falso.js')) });
      if (!u.startsWith(HOST)) return r.abort();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
      const pub = u.split('/object/public/')[1];
      if (pub) { const f = path.join(TMP, 'archivos', pub.replace(/\//g, '__')); if (!fs.existsSync(f)) return r.fulfill({ status: 404 });
        const cuerpo = fs.readFileSync(f), g = /bytes=(\d+)-(\d*)/.exec(q.headers().range || ''), tipo = /webm$/.test(f) ? 'video/webm' : 'image/jpeg';
        if (!g) return r.fulfill({ body: cuerpo, contentType: tipo, headers: { 'accept-ranges': 'bytes' } });
        const a = +g[1], b = g[2] ? +g[2] : cuerpo.length - 1;
        return r.fulfill({ status: 206, body: cuerpo.subarray(a, b + 1), contentType: tipo, headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${cuerpo.length}` } }); }
      const [bucket, ...resto] = u.split('/storage/v1/object/')[1].split('/'), nombre = resto.join('/');
      // Playwright no entrega el contenido de los archivos subidos: se usa la muestra que toca (1.º ancho, 2.º alto)
      const muestra = bucket === 'videos' ? (subidos++ ? 'alto.webm' : 'ancho.webm') : 'foto.jpg';
      const cuerpo = fs.readFileSync(path.join(TMP, muestra));
      const x = sql(`insert into storage.objects(bucket_id,name,owner_id,metadata) values (${lit(bucket)},${lit(nombre)},${lit(quien)},${lit({ size: cuerpo.length })})`, quien);
      if (x.error) return r.fulfill({ status: 400, headers: cors, json: { message: x.error.message } });
      fs.writeFileSync(path.join(TMP, 'archivos', (bucket + '/' + nombre).replace(/\//g, '__')), cuerpo);
      return r.fulfill({ status: 200, headers: cors, json: {} });
    });
    return p;
  }
  const foto = (p, n) => p.screenshot({ path: path.join(FOTOS, n + '.png') });
  async function entrar(p, correo) {
    await p.click('#cuenta >> text=Iniciar sesión'); await p.fill('[name=correo]', correo); await p.fill('[name=clave]', 'clave1234'); await p.click('dialog button[type=submit]'); await p.waitForSelector('.mi-avatar');
  }
  const desborde = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  // --- Página vacía y registro
  let p = await abrir(); await p.goto(BASE);
  await p.waitForSelector('.vacio'); ok('inicio vacío invita a subir', await p.isVisible('text=Todavía no hay videos')); await foto(p, '01-vacio');
  await p.click('.terminos button'); ok('aviso de términos se cierra', !await p.isVisible('.terminos'));
  await p.click('text=Crear cuenta gratis'); await p.fill('[name=nombre]', 'a@b.com'); await p.fill('[name=correo]', 'ana@correo.com'); await p.fill('[name=clave]', 'clave1234'); await p.check('dialog input[type=checkbox]');
  await p.click('dialog button[type=submit]'); ok('no acepta un correo como nombre', /3 a 30/.test(await p.textContent('dialog .error-texto')));
  await p.fill('[name=nombre]', 'Ana Quispe'); await p.click('dialog button[type=submit]'); await p.waitForSelector('text=Te enviamos un enlace'); ok('registro', true);
  await p.keyboard.press('Escape'); await p.click('#cuenta >> text=Iniciar sesión'); await p.fill('[name=correo]', 'ana@correo.com'); await p.fill('[name=clave]', 'incorrecta'); await p.click('dialog button[type=submit]');
  await p.waitForFunction(() => document.querySelector('dialog .error-texto').textContent); ok('error de clave en español', /no coinciden/.test(await p.textContent('dialog .error-texto')));
  await p.keyboard.press('Escape'); await entrar(p, 'ana@correo.com'); ok('entrar', true);

  // --- Subir
  await p.click('#cuenta >> text=Subir');
  await p.setInputFiles('dialog .soltar input', { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }); ok('rechaza lo que no es video', /formato/.test(await p.textContent('dialog .error-texto')));
  await p.setInputFiles('dialog .soltar input', { name: 'roto.mp4', mimeType: 'video/mp4', buffer: Buffer.from('no soy un video') }); await p.waitForFunction(() => /no puede leer/.test(document.querySelector('dialog .error-texto').textContent)); ok('avisa si el video no se puede leer', true);
  await p.setInputFiles('dialog .soltar input', path.join(TMP, 'ancho.webm')); await p.waitForFunction(() => !document.querySelector('dialog button[type=submit]').disabled);
  ok('horizontal no se marca como Short', !await p.isChecked('[name=corto]')); await p.waitForTimeout(300); await foto(p, '02-subir');
  await p.fill('[name=titulo]', `Título con <img src=x onerror=alert(1)> y 'comillas'`); await p.fill('[name=descripcion]', '<script>alert(2)</script>'); await p.check('[name=derechos]'); await p.click('dialog button[type=submit]');
  await p.waitForSelector('.ver h1'); ok('publica y abre el video', p.url().includes('#/video/'));
  ok('el HTML del título se ve como texto', (await p.textContent('.ver h1')).includes('<img src=x')); ok('nada inyectado', await p.locator('.ver h1 img, .descripcion script').count() === 0);
  const vid = p.url().split('/video/')[1];
  await p.waitForFunction(() => document.querySelector('.marco video') && document.querySelector('.marco video').currentTime > 3.3, null, { timeout: 15000 }); await p.waitForTimeout(500);
  ok('cuenta 1 vista a los 3 segundos', sql('select vistas from videos').sal === '1'); ok('guarda historial', sql('select count(*) from historial').sal === '1');
  ok('guarda duración y portada', sql(`select duracion=6 and cover_url like '%/covers/%' from videos`).sal === 't');
  await p.click('#cuenta >> text=Subir'); await p.setInputFiles('dialog .soltar input', path.join(TMP, 'alto.webm')); await p.waitForFunction(() => !document.querySelector('dialog button[type=submit]').disabled);
  ok('vertical se marca solo como Short', await p.isChecked('[name=corto]')); await p.check('[name=derechos]'); await p.click('dialog button[type=submit]'); await p.waitForSelector('.short video'); ok('abre en Shorts', p.url().includes('#/shorts/'));

  // --- Beto interactúa
  sql(`insert into auth.users(email,raw_user_meta_data) values ('beto@correo.com','{"username":"Beto"}'),('jefe@correo.com','{"username":"Jefe"}'); insert into administradores select id from auth.users where email='jefe@correo.com'`);
  const b = await abrir(); await b.goto(BASE + '?v=' + vid); await b.waitForSelector('.ver h1'); ok('enlace viejo ?v= sigue funcionando', b.url().includes('#/video/' + vid));
  await b.click('text=Me gusta'); ok('sin cuenta pide iniciar sesión', await b.isVisible('dialog')); await b.keyboard.press('Escape'); await entrar(b, 'beto@correo.com'); await b.waitForSelector('.com-forma');
  ok('no ve botones de dueño', await b.locator('.acciones.dueno').count() === 0);
  await b.click('.ver-barra >> text=Me gusta'); await b.waitForSelector('text=Te gusta · 1'); await b.click('.ver-barra >> text=Seguir'); await b.waitForSelector('text=Siguiendo >> nth=1'); await b.click('.ver-barra >> text=Guardar');
  await b.fill('.com-forma input', '<img src=x onerror=alert(3)>'); await b.click('.com-forma button'); await b.waitForSelector('.com-texto'); ok('comentario con HTML se ve como texto', (await b.textContent('.com-texto')).startsWith('<img'));
  await b.click('.ver-barra >> text=Reportar'); await b.check('text=Spam o engaño'); await b.click('dialog button[type=submit]'); await b.waitForSelector('text=Gracias'); ok('reporta', sql('select count(*) from reportes').sal === '1');
  await b.goto(BASE + '#/siguiendo'); await b.waitForSelector('.tarjeta'); ok('Siguiendo muestra lo de Ana', true);
  await b.goto(BASE + '#/buscar/' + encodeURIComponent('ana')); await b.waitForSelector('.ficha'); ok('busca personas', true);

  // --- Avisos, perfil y edición de Ana
  await p.goto(BASE + '#/avisos'); await p.waitForSelector('.ficha'); ok('Ana recibe 3 avisos', await p.locator('.ficha').count() === 3); await foto(p, '03-avisos');
  const ana = sql(`select id from auth.users where email='ana@correo.com'`).sal;
  await p.goto(BASE + '#/u/' + ana); await p.click('text=Editar perfil'); await p.fill('[name=username]', 'Beto'); await p.click('dialog button[type=submit]'); await p.waitForSelector('.aviso.error'); ok('nombre ocupado avisa en español', /ya está en uso/.test(await p.textContent('.aviso.error')));
  await p.fill('[name=username]', 'Ana Q'); await p.fill('[name=bio]', 'Cocina y viajes'); await p.setInputFiles('[name=foto]', path.join(TMP, 'foto.jpg')); await p.click('dialog button[type=submit]'); await p.waitForSelector('text=Perfil guardado'); await p.waitForSelector('h1 >> text="Ana Q"');
  ok('cambia el nombre también en sus videos', sql(`select bool_and(autor='Ana Q') from videos`).sal === 't'); await p.waitForSelector('.avatar.grande img'); ok('foto de perfil', true);
  await p.goto(BASE + '#/video/' + vid); await p.click('.dueno >> text=Editar'); await p.fill('[name=titulo]', 'Receta de salteñas'); await p.setInputFiles('[name=portada]', path.join(TMP, 'foto.jpg')); await p.click('dialog button[type=submit]'); await p.waitForSelector('h1 >> text=Receta de salteñas'); await p.waitForTimeout(400);
  ok('editar portada borra la anterior', sql(`select count(*) from storage.objects where bucket_id='covers'`).sal === '2');

  // --- Admin
  const j = await abrir(); await j.goto(BASE); await entrar(j, 'jefe@correo.com'); await j.waitForSelector('.lateral >> text=Administrar'); await j.click('.lateral >> text=Administrar'); await j.waitForSelector('.cifras'); await j.waitForSelector('.fila'); ok('admin ve el reporte', /Spam o engaño \(1\)/.test(await j.textContent('.fila'))); await foto(j, '04-admin');
  await j.click('.fila >> text=Ocultar'); await j.waitForSelector('.fila >> text=Volver a mostrar'); await b.goto(BASE + '#/video/' + vid); await b.waitForSelector('text=Ese video ya no está'); ok('ocultar lo saca del público', true); await j.click('.fila >> text=Volver a mostrar'); await j.waitForSelector('.fila >> text="Ocultar"');
  await j.goto(BASE + '#/admin/usuarios'); await j.click('.fila:has-text("Beto") >> text=Suspender'); await j.click('dialog .peligro'); await j.waitForSelector('text=Levantar suspensión');
  await b.reload(); await b.fill('.com-forma input', 'hola'); await b.click('.com-forma button'); await b.waitForSelector('.aviso.error'); ok('suspendido no comenta', /suspendida/.test(await b.textContent('.aviso.error')));
  await b.goto(BASE + '#/admin'); await b.waitForSelector('text=solo para administradores'); ok('Beto no entra al panel', true);

  // --- Borrar limpia los archivos
  await p.goto(BASE + '#/'); await p.goto(BASE + '#/video/' + vid); await p.click('.dueno >> text=Borrar'); await p.click('dialog .peligro'); await p.waitForSelector('text=Video borrado');
  await p.waitForTimeout(300); ok('borrar también borra los archivos', sql(`select count(*) from storage.objects where bucket_id in ('videos','covers')`).sal === '2');

  // --- Con contenido: orden, paginación, celular
  const titulos = ['Mercado de El Alto un domingo', 'Cómo cambiar una pantalla', 'Saya en el patio', 'Final del torneo de barrio', 'Mi abuela prueba videojuegos', 'Teleférico de noche', 'Ajedrez en la plaza', 'Pan casero sin horno', 'Ruta en bici al valle', 'Charango para empezar'];
  for (let i = 0; i < 30; i++) fs.copyFileSync(path.join(TMP, `c${i % 10}.jpg`), path.join(TMP, 'archivos', `covers__${ana}__c${i}.jpg`));
  fs.copyFileSync(path.join(TMP, 'ancho.webm'), path.join(TMP, 'archivos', `videos__${ana}__v.webm`));
  const r = sql(titulos.concat(titulos, titulos).map((t, i) => `insert into videos(titulo,categoria,video_url,cover_url,user_id,autor,vistas,duracion,es_short,created_at) values (${lit(t)},${lit(['Vlogs', 'Tutoriales', 'Música', 'Gaming', 'Comedia'][i % 5])},'${HOST}/storage/v1/object/public/videos/${ana}/v.webm','${HOST}/storage/v1/object/public/covers/${ana}/c${i}.jpg',(select user_id from perfiles where username='${i % 3 ? 'Ana Q' : 'Beto'}'),'x',${(i * 7919) % 5200},${40 + i * 13},false,now()-interval '${i * 9 + 1} hours');`).join('\n')); ok('datos de muestra', !r.error);
  sql(`insert into videos(titulo,categoria,video_url,cover_url,user_id,autor,vistas,duracion,es_short,created_at) select titulo,categoria,video_url,cover_url,user_id,autor,vistas,30,true,created_at from videos where duracion between 40 and 110; update perfiles set verificado=true where username='Ana Q'`);
  await p.goto(BASE + '#/gente'); await p.goto(BASE + '#/'); await p.waitForSelector('.top'); await p.waitForTimeout(900); ok('el más nuevo va primero', (await p.textContent('.rejilla .tarjeta h3')).length > 0 && await p.evaluate(() => { const d = [...document.querySelectorAll('.rejilla .tarjeta p.dato')].map(x => x.textContent.split(' · ')[1]); return /hora/.test(d[0]); })); await foto(p, '05-inicio');
  const antes = await p.locator('.rejilla .tarjeta').count(); await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForFunction(n => document.querySelectorAll('.rejilla .tarjeta').length > n, antes); ok('carga más al bajar', antes === 24);
  await p.evaluate(() => scrollTo(0, 0)); await p.selectOption('.orden', 'vistos'); await p.waitForTimeout(700); ok('ordena por vistas', await p.evaluate(() => { const n = [...document.querySelectorAll('.rejilla .tarjeta')].slice(0, 5).map(x => x.querySelector('p.dato').textContent); return /mil|4\d\d\d|5\d\d\d/.test(n[0]); }));
  await p.click('.chip >> text=Música'); await p.waitForSelector('h1 >> text=Música'); await p.waitForTimeout(400); ok('filtra categoría', await p.locator('.rejilla .tarjeta').count() === 6);
  const v2 = sql(`select id from videos where titulo='Teleférico de noche' and not es_short limit 1`).sal; await p.goto(BASE + '#/video/' + v2); await p.waitForSelector('.sigue .tarjeta'); await p.waitForTimeout(1200); await foto(p, '06-video');
  await p.goto(BASE + '#/u/' + ana); await p.waitForSelector('.perfil .tarjeta'); await p.waitForTimeout(500); await foto(p, '07-perfil');

  const m = await abrir({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  for (const [ruta, sel, n] of [['#/', '.rejilla .tarjeta', '08-cel-inicio'], ['#/video/' + v2, '.sigue .tarjeta', '09-cel-video'], ['#/shorts', '.short video', '10-cel-shorts'], ['#/u/' + ana, '.perfil .tarjeta', '11-cel-perfil'], ['#/buscar/zzz', '.vacio', '12-cel-busca']]) {
    await m.goto(BASE + ruta); await m.waitForSelector(sel); await m.waitForTimeout(900); await foto(m, n); const de = await desborde(m); ok('celular sin desborde ' + n, de <= 0); if (de > 0) console.log(de, await m.evaluate(() => [...document.querySelectorAll('body *')].filter(x => x.getBoundingClientRect().right > innerWidth + 1 && !x.closest('.chips,.top,.cortos')).slice(0, 5).map(x => x.tagName + '.' + x.className + ' ' + Math.round(x.getBoundingClientRect().right))));
  }
  await m.goto(BASE + '#/shorts'); await m.waitForSelector('.short'); const u1 = m.url(); await m.evaluate(() => { const x = document.querySelector('.pista'); x.scrollTo(0, x.clientHeight); }); await m.waitForTimeout(900); ok('deslizar pasa al siguiente Short', m.url() !== u1 && await m.evaluate(() => [...document.querySelectorAll('.short video')].filter(v => !v.paused).length === 1));
  ok('Shorts solo descarga lo necesario', await m.evaluate(() => [...document.querySelectorAll('.short video')].filter(v => v.getAttribute('src')).length <= 3));
  for (const f of ['terminos', 'privacidad', 'contacto']) { await m.goto(BASE + f + '.html'); ok(f + ' sin desborde', await desborde(m) <= 0); } await foto(m, '13-cel-contacto');
  for (const w of [768, 1024]) { const t = await abrir({ viewport: { width: w, height: 800 } }); await t.goto(BASE); await t.waitForSelector('.rejilla .tarjeta'); ok('sin desborde a ' + w, await desborde(t) <= 0); }

  const mj = await abrir({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await mj.goto(BASE); await entrar(mj, 'jefe@correo.com'); await mj.click('#abajo >> text=Yo'); await mj.click('.perfil >> text=Administrar'); await mj.waitForSelector('.cifras'); ok('en celular se llega al panel', true); await foto(mj, '14-cel-admin'); ok('panel sin desborde en celular', await desborde(mj) <= 0);
  await mj.click('.pie >> text=Historial'); await mj.waitForSelector('h1 >> text=Historial'); ok('en celular se llega al historial', true);

  // --- Sin la librería (sin internet o bloqueador)
  const antesErr = errores.length; const s = await abrir({}, true); await s.goto(BASE); await s.waitForSelector('text=No se pudo conectar'); ok('sin Supabase avisa en vez de trabarse', true); errores.length = antesErr;
  const raros = errores.filter(e => !/23505|42501|JSHandle|\[object Object\]|no coinciden/.test(e)); ok('sin errores en consola', raros.length === 0); raros.slice(0, 8).forEach(e => console.log('   ', e.slice(0, 220)));
  console.log(`${bien} de ${bien + mal} pasan`); await nav.close(); srv.close(); process.exit(mal ? 1 : 0);
})().catch(e => { console.log(`${bien} pasaron antes de cortarse`); console.error(String(e.stack).slice(0, 900)); process.exit(1); });
