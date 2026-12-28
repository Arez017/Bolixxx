-- Pruebas de seguridad: cada una se hace como anónimo, Ana, Beto o el admin.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
create schema pruebas; grant usage on schema pruebas to public;
create table pruebas.res (n serial, nombre text, ok boolean); grant all on pruebas.res to public; grant all on sequence pruebas.res_n_seq to public;
create function pruebas.como(quien text) returns void language plpgsql as $$
declare u uuid; begin
  reset role;
  select id into u from auth.users where email = quien || '@correo.com';
  perform set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub',u)::text end, false);
  perform set_config('request.headers', '{"x-forwarded-for":"10.0.0.1"}', false);
  if u is null then set role anon; else set role authenticated; end if;
end $$;
create function pruebas.va(nombre text, ok boolean) returns void language sql as $$ insert into pruebas.res(nombre,ok) values ($1, coalesce($2,false)) $$;
-- debe fallar (error) o no tocar ninguna fila
create function pruebas.no(nombre text, consulta text) returns void language plpgsql as $$
declare n int; begin
  begin execute consulta; get diagnostics n = row_count; exception when others then n := 0; end;
  perform pruebas.va(nombre, n = 0);
end $$;
create function pruebas.si(nombre text, consulta text) returns void language plpgsql as $$
declare n int; begin
  begin execute consulta; get diagnostics n = row_count; exception when others then raise notice '% -> %', nombre, sqlerrm; n := 0; end;
  perform pruebas.va(nombre, n > 0);
end $$;
grant execute on all functions in schema pruebas to public;

-- cuentas (Ana y Beto pueden venir de la v1)
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','ana@correo.com','{"username":"Ana"}'),
 ('00000000-0000-0000-0000-00000000000b','beto@correo.com','{}'),
 ('00000000-0000-0000-0000-00000000000c','jefe@correo.com','{"username":"Jefe"}'),
 ('00000000-0000-0000-0000-00000000000d','raro@correo.com','{"username":"🔥<b>x"}'),
 ('00000000-0000-0000-0000-00000000000e','ana2@correo.com','{"username":"ana"}') on conflict do nothing;
insert into public.administradores(user_id) values ('00000000-0000-0000-0000-00000000000c');
select pruebas.va('cada cuenta tiene perfil', (select count(*) from perfiles)=5);
select pruebas.va('nombre con símbolos no traba el registro', (select username ~ '^usuario_' from perfiles where user_id='00000000-0000-0000-0000-00000000000d'));
select pruebas.va('nombre repetido recibe sufijo', (select username like 'ana\_%' from perfiles where user_id='00000000-0000-0000-0000-00000000000e'));
select pruebas.va('ningún correo publicado como autor', not exists(select 1 from videos where autor like '%@%') and not exists(select 1 from comentarios where autor like '%@%'));

-- publicar
select pruebas.como('ana');
\set base 'https://x.supabase.co/storage/v1/object/public'
select pruebas.si('Ana publica', format('insert into videos(titulo,categoria,video_url,vistas,destacado,autor,user_id %s) values (''Uno'',''Vlogs'',''https://x.supabase.co/storage/v1/object/public/videos/a/1.mp4'',9999,true,''Admin oficial'',''00000000-0000-0000-0000-00000000000b'' %s)', :'colid', :'valid'));
reset role;
select id as vid from videos where titulo='Uno' \gset
select pruebas.va('no puede inflar vistas, destacarse ni hacerse pasar por otro', (select vistas=0 and not destacado and autor='Ana' and user_id='00000000-0000-0000-0000-00000000000a' from videos where titulo='Uno'));
select pruebas.como('ana');
select pruebas.no('rechaza enlace javascript:', format('insert into videos(titulo,categoria,video_url %s) values (''x'',''Vlogs'',''javascript:alert(1)'' %s)', :'colid', replace(:'valid','2','3')));
select pruebas.no('rechaza portada de otro sitio', format('update videos set cover_url=''https://malo.com/x.png'' where id=%L', :'vid'));
select pruebas.si('Ana edita su video', format('update videos set titulo=''Uno bis'', vistas=500 where id=%L', :'vid'));
select pruebas.va('editar no cambia las vistas', (select vistas=0 from videos where titulo='Uno bis'));
select pruebas.como('nadie');
select pruebas.no('anónimo no publica', 'insert into videos(titulo,categoria,video_url) values (''x'',''Vlogs'',''https://x.supabase.co/storage/v1/object/public/videos/a/1.mp4'')');
select pruebas.no('anónimo no comenta', format('insert into comentarios(video_id,user_id,texto) values (%L,''00000000-0000-0000-0000-00000000000a'',''x'')', :'vid'));
select pruebas.si('anónimo ve videos', 'select 1 from videos');
select pruebas.no('anónimo no ve reportes', 'select 1 from reportes');
select pruebas.no('anónimo no ve administradores', 'select 1 from administradores');
select pruebas.no('anónimo no ve huellas de vistas', 'select 1 from vistas_dia');

-- vistas
select increment_vistas(:'vid'); select increment_vistas(:'vid'); select increment_vistas(:'vid');
select pruebas.va('una vista por persona y día', (select vistas=1 from videos where id=:'vid'));
select pruebas.como('beto'); select increment_vistas(:'vid');
select pruebas.va('otra persona sí suma', (select vistas=2 from videos where id=:'vid'));

-- Beto contra el video de Ana
select pruebas.no('Beto no edita lo de Ana', format('update videos set titulo=''hack'' where id=%L', :'vid'));
select pruebas.no('Beto no borra lo de Ana (tabla)', format('delete from videos where id=%L', :'vid'));
select pruebas.no('Beto no borra lo de Ana (función)', format('select borrar_video(%L)', :'vid'));
select pruebas.no('Beto no se verifica solo', 'update perfiles set verificado=true where user_id=auth.uid() returning case when verificado then 1 else 1/0 end');
select pruebas.no('Beto no usa funciones de admin', format('select admin_borrar_video(%L)', :'vid'));
select pruebas.no('Beto no ve el resumen de admin', 'select admin_resumen()');
select pruebas.no('Beto no se hace admin', 'insert into administradores(user_id) values (auth.uid())');
select pruebas.no('Beto no usa un nombre con @', 'update perfiles set username=''a@b.com'' where user_id=auth.uid()');
select pruebas.no('Beto no usa HTML en el nombre', 'update perfiles set username=''<img src=x>'' where user_id=auth.uid()');
select pruebas.no('Beto no toma el nombre de Ana', 'update perfiles set username=''ANA'' where user_id=auth.uid()');
select pruebas.si('Beto cambia su nombre', 'update perfiles set username=''Beto Ñuñez'' where user_id=auth.uid()');

-- interacción y avisos
select pruebas.si('Beto da me gusta', format('insert into likes(video_id,user_id) values (%L,auth.uid())', :'vid'));
select pruebas.no('Beto no da me gusta por Ana', format('insert into likes(video_id,user_id) values (%L,''00000000-0000-0000-0000-00000000000a'')', :'vid'));
select pruebas.si('Beto comenta', format('insert into comentarios(video_id,user_id,autor,texto) values (%L,auth.uid(),''Soporte Bolíx'',''<script>x</script>'')', :'vid'));
select pruebas.va('el autor del comentario es el real', (select autor='Beto Ñuñez' from comentarios where texto like '<script%'));
select pruebas.no('comentario de 301 letras', format('insert into comentarios(video_id,user_id,texto) values (%L,auth.uid(),repeat(''x'',301))', :'vid'));
insert into comentarios(video_id,user_id,texto) select :'vid',auth.uid(),'n' from generate_series(1,3);
select pruebas.si('quinto comentario pasa', format('insert into comentarios(video_id,user_id,texto) values (%L,auth.uid(),''5'')', :'vid'));
select pruebas.no('sexto comentario en un minuto se frena', format('insert into comentarios(video_id,user_id,texto) values (%L,auth.uid(),''6'')', :'vid'));
select pruebas.si('Beto sigue a Ana', 'insert into seguidores values (auth.uid(),''00000000-0000-0000-0000-00000000000a'')');
select pruebas.no('Beto no se sigue a sí mismo', 'insert into seguidores values (auth.uid(),auth.uid())');
select pruebas.no('Beto no ve los avisos de Ana', 'select 1 from notificaciones');
select pruebas.no('Beto no inventa avisos', 'insert into notificaciones(user_id,tipo) values (''00000000-0000-0000-0000-00000000000a'',''like'')');
select pruebas.como('ana');
select pruebas.va('Ana recibe like, comentarios y seguidor', (select count(distinct tipo)=3 from notificaciones));
select pruebas.si('Ana marca leídos', 'update notificaciones set leida=true where not leida');
select pruebas.no('Ana no cambia el texto de un aviso', 'update notificaciones set actor_nombre=''x''');
select pruebas.si('historial', format('insert into historial(user_id,video_id) values (auth.uid(),%L)', :'vid'));
select pruebas.si('favoritos', format('insert into favoritos(user_id,video_id) values (auth.uid(),%L)', :'vid'));
select pruebas.si('Ana pide verificación', 'insert into solicitudes_verificacion(user_id,motivo,estado) values (auth.uid(),''soy yo'',''aprobada'')');
select pruebas.no('no pide dos veces', 'insert into solicitudes_verificacion(user_id,motivo) values (auth.uid(),''otra'')');
select pruebas.como('beto');
select pruebas.no('Beto no ve historial ni favoritos ajenos', 'select 1 from historial union all select 1 from favoritos');

-- almacenamiento
select pruebas.si('Beto sube a su carpeta', 'insert into storage.objects(bucket_id,name,owner_id,metadata) values (''videos'',auth.uid()||''/v.mp4'',auth.uid()::text,''{"size":1000}'')');
select pruebas.no('Beto no sube a la carpeta de Ana', 'insert into storage.objects(bucket_id,name) values (''videos'',''00000000-0000-0000-0000-00000000000a/v.mp4'')');
select pruebas.como('nadie');
select pruebas.no('anónimo no sube archivos', 'insert into storage.objects(bucket_id,name) values (''videos'',''x.mp4'')');
select pruebas.como('ana');
select pruebas.no('Ana no borra archivos de Beto', 'delete from storage.objects');

-- reportes
select pruebas.como('nadie');
select pruebas.si('anónimo puede reportar', format('insert into reportes(video_id,motivo) values (%L,''Spam'')', :'vid'));
insert into reportes(video_id,motivo) select :'vid','Spam' from generate_series(1,30);
select pruebas.como('jefe');
select pruebas.va('los anónimos no inundan el panel', (select count(*)=10 from reportes));

-- admin
select pruebas.va('admin ve el resumen', (admin_resumen()->>'videos')::int >= 1);
select admin_ocultar_video(:'vid', true);
select pruebas.como('nadie');
select pruebas.no('un video oculto no lo ve el público', format('select 1 from videos where id=%L', :'vid'));
select pruebas.como('ana');
select pruebas.si('su dueña sí lo ve', format('select 1 from videos where id=%L', :'vid'));
select pruebas.no('su dueña no lo desoculta', format('update videos set oculto=false where id=%L returning case when oculto then 1/0 else 1 end', :'vid'));
select pruebas.como('jefe');
select admin_ocultar_video(:'vid', false);
select admin_destacar_video(:'vid', true);
select pruebas.va('admin destaca', (select destacado from videos where id=:'vid'));
select admin_resolver_verificacion((select id from solicitudes_verificacion where estado='pendiente'), true);
select pruebas.va('aprobar verifica al usuario', (select verificado from perfiles where username='Ana'));
select admin_banear_usuario('00000000-0000-0000-0000-00000000000b', now()+interval '1 day');
select pruebas.no('no se banea a un admin', 'select admin_banear_usuario(''00000000-0000-0000-0000-00000000000c'', now()+interval ''1 day'')');
select pruebas.como('beto');
select pruebas.no('baneado no comenta', format('insert into comentarios(video_id,user_id,texto) values (%L,auth.uid(),''x'')', :'vid'));
select pruebas.no('baneado no sube', 'insert into storage.objects(bucket_id,name) values (''videos'',auth.uid()||''/z.mp4'')');
select pruebas.no('baneado no se desbanea', 'update perfiles set baneado_hasta=null where user_id=auth.uid()');
select pruebas.como('ana');
select pruebas.si('Ana borra su video con todo', format('select borrar_video(%L)', :'vid'));
reset role;
select pruebas.va('no quedan restos', not exists(select 1 from comentarios where texto='5') and not exists(select 1 from likes) and not exists(select 1 from reportes));

select count(*) filter (where ok) || ' de ' || count(*) || ' pasan' from pruebas.res;
select '  FALLA: ' || nombre from pruebas.res where not ok;
