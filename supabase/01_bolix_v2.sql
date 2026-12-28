-- ============================================================
-- BOLÍX · PASO 1 · BASE DE DATOS V2
-- Pégalo completo en Supabase > SQL Editor > Run.
--   · Sirve sobre tu base actual o sobre una vacía.
--   · No borra videos, usuarios ni comentarios.
--   · Se puede correr más de una vez.
-- Corre antes 00_respaldo.sql.
-- ============================================================

begin;

-- ---------- 1. TABLAS ----------
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  titulo text not null,
  categoria text not null,
  descripcion text,
  video_url text not null,
  cover_url text,
  vistas integer not null default 0,
  user_id uuid references auth.users(id) on delete cascade,
  autor text,
  es_short boolean not null default false,
  destacado boolean not null default false
);
alter table public.videos add column if not exists duracion integer;                      -- segundos
alter table public.videos add column if not exists oculto boolean not null default false; -- lo oculta el admin

create table if not exists public.perfiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text,
  bio text,
  avatar_url text,
  portada_url text,
  verificado boolean not null default false,
  baneado_hasta timestamptz,
  updated_at timestamptz not null default now()
);

-- Las demás tablas copian el tipo de videos.id (uuid o bigint), sea cual sea el tuyo.
do $$
declare
  tipo text;
begin
  select format_type(atttypid, atttypmod) into tipo
  from pg_attribute where attrelid = 'public.videos'::regclass and attname = 'id';

  execute format($f$
    create table if not exists public.likes (
      video_id %1$s not null references public.videos(id) on delete cascade,
      user_id uuid not null references auth.users(id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (video_id, user_id));
    create table if not exists public.favoritos (
      video_id %1$s not null references public.videos(id) on delete cascade,
      user_id uuid not null references auth.users(id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (video_id, user_id));
    create table if not exists public.historial (
      user_id uuid not null references auth.users(id) on delete cascade,
      video_id %1$s not null references public.videos(id) on delete cascade,
      visto_en timestamptz not null default now(),
      primary key (user_id, video_id));
    create table if not exists public.comentarios (
      id uuid primary key default gen_random_uuid(),
      created_at timestamptz not null default now(),
      video_id %1$s not null references public.videos(id) on delete cascade,
      user_id uuid not null references auth.users(id) on delete cascade,
      autor text,
      texto text not null);
    create table if not exists public.reportes (
      id uuid primary key default gen_random_uuid(),
      created_at timestamptz not null default now(),
      video_id %1$s references public.videos(id) on delete cascade,
      user_id uuid references auth.users(id) on delete set null,
      motivo text not null);
    create table if not exists public.notificaciones (
      id uuid primary key default gen_random_uuid(),
      created_at timestamptz not null default now(),
      user_id uuid not null references auth.users(id) on delete cascade,
      actor_id uuid references auth.users(id) on delete cascade,
      actor_nombre text,
      tipo text not null,
      video_id %1$s references public.videos(id) on delete cascade,
      leida boolean not null default false);
    create table if not exists public.vistas_dia (
      video_id %1$s not null references public.videos(id) on delete cascade,
      visitante text not null,
      dia date not null default current_date,
      primary key (video_id, visitante, dia));
  $f$, tipo);
end $$;

create table if not exists public.seguidores (
  seguidor_id uuid not null references auth.users(id) on delete cascade,
  seguido_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (seguidor_id, seguido_id)
);

create table if not exists public.solicitudes_verificacion (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references auth.users(id) on delete cascade,
  motivo text not null,
  estado text not null default 'pendiente'
);

-- Quién es administrador. Ya no depende de un correo escrito en la página.
create table if not exists public.administradores (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists videos_fecha_idx     on public.videos (created_at desc);
create index if not exists videos_vistas_idx    on public.videos (vistas desc);
create index if not exists videos_usuario_idx   on public.videos (user_id);
create index if not exists videos_categoria_idx on public.videos (categoria, created_at desc);
create index if not exists comentarios_video_idx on public.comentarios (video_id, created_at desc);
create index if not exists notif_usuario_idx    on public.notificaciones (user_id, leida, created_at desc);

-- ---------- 2. LIMPIEZA DE FUNCIONES, TRIGGERS Y REGLAS VIEJAS ----------
-- (quedaron copiadas en respaldo_v1)
do $$
declare
  r record;
  tablas text[] := array['videos','perfiles','likes','favoritos','comentarios','seguidores','reportes','historial',
                         'notificaciones','solicitudes_verificacion','administradores','vistas_dia'];
begin
  for r in
    select tgname, tgrelid::regclass as tabla from pg_trigger
    where not tgisinternal and tgrelid = any (select to_regclass('public.' || t) from unnest(tablas) t)
  loop
    execute format('drop trigger %I on %s', r.tgname, r.tabla);
  end loop;

  for r in select policyname, tablename from pg_policies where schemaname = 'public' and tablename = any (tablas)
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;

  -- Almacenamiento: solo las reglas de nuestros buckets, o las que no dicen de qué bucket son
  for r in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual,'') || coalesce(with_check,'') ~ '''(videos|covers|perfiles)'''
           or coalesce(qual,'') || coalesce(with_check,'') !~ 'bucket_id')
  loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;

  for r in
    select p.oid::regprocedure as firma from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('increment_vistas','admin_borrar_video','admin_borrar_comentario','admin_borrar_reporte',
                        'admin_banear_usuario','admin_verificar_usuario','admin_destacar_video','admin_resolver_verificacion',
                        'admin_ocultar_video','admin_resumen','borrar_video')
  loop
    execute format('drop function %s', r.firma);
  end loop;
end $$;

-- ---------- 3. AYUDANTES ----------
create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.administradores where user_id = auth.uid());
$$;

create or replace function public.puede_publicar() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not exists (
    select 1 from public.perfiles where user_id = auth.uid() and baneado_hasta > now());
$$;

create or replace function public.nombre_de(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(trim(username), '') from public.perfiles where user_id = uid), 'Usuario de Bolíx');
$$;

create or replace function public.exigir_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede hacer esto.' using errcode = '42501'; end if;
end $$;

-- ---------- 4. PERFILES ----------
-- Un nombre nunca puede ser un correo: se queda con lo que va antes de la @
update public.perfiles set username = split_part(username, '@', 1) where username like '%@%';

-- Cuentas que todavía no tenían perfil
insert into public.perfiles (user_id, username)
select u.id, left(coalesce(nullif(trim(split_part(u.raw_user_meta_data->>'username', '@', 1)), ''),
                           'usuario_' || left(u.id::text, 6)), 30)
from auth.users u
where not exists (select 1 from public.perfiles p where p.user_id = u.id);

-- Nombres únicos (si ya hay repetidos, avisa y sigue)
do $$
begin
  create unique index if not exists perfiles_nombre_unico on public.perfiles (lower(username));
exception when unique_violation then
  raise notice 'Hay nombres de usuario repetidos: no se activó "nombre único".';
end $$;

-- Cada cuenta nueva recibe su perfil sola
create or replace function public.bolix_cuenta_nueva() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  -- Se queda con letras, números, espacio, punto, guion; así un nombre raro nunca traba el registro
  base text := trim(left(trim(regexp_replace(split_part(coalesce(new.raw_user_meta_data->>'username', ''), '@', 1),
                                             '[^[:alnum:] _.-]', '', 'g')), 24));
begin
  if length(base) < 3 then base := 'usuario_' || left(new.id::text, 6); end if;
  if exists (select 1 from public.perfiles where lower(username) = lower(base)) then
    base := base || '_' || left(new.id::text, 4);
  end if;
  insert into public.perfiles (user_id, username) values (new.id, base) on conflict do nothing;
  return new;
end $$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'zz_bolix_cuenta_nueva') then
    create trigger zz_bolix_cuenta_nueva after insert on auth.users
      for each row execute function public.bolix_cuenta_nueva();
  end if;
end $$;

-- Nadie se verifica ni se quita el baneo a sí mismo
create or replace function public.bolix_cuidar_perfil() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') then
    if tg_op = 'INSERT' then
      new.verificado := false; new.baneado_hasta := null;
    else
      new.verificado := old.verificado; new.baneado_hasta := old.baneado_hasta; new.user_id := old.user_id;
    end if;
  end if;
  new.username := trim(new.username);
  if tg_op = 'INSERT' or new.username is distinct from old.username then
    if new.username is null or new.username !~ '^[[:alnum:] _.-]{3,30}$' then
      raise exception 'El nombre debe tener de 3 a 30 letras o números (sin @ ni símbolos).' using errcode = '22023';
    end if;
  end if;
  if length(new.bio) > 160 then raise exception 'La bio admite hasta 160 letras.' using errcode = '22023'; end if;
  return new;
end $$;
create trigger cuidar_perfil before insert or update on public.perfiles
  for each row execute function public.bolix_cuidar_perfil();

-- Si cambias tu nombre, cambia también en tus videos y comentarios
create or replace function public.bolix_propagar_nombre() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.videos set autor = new.username where user_id = new.user_id;
  update public.comentarios set autor = new.username where user_id = new.user_id;
  return null;
end $$;
create trigger propagar_nombre after update of username on public.perfiles
  for each row when (new.username is distinct from old.username) execute function public.bolix_propagar_nombre();

-- Antes se publicaba el CORREO como nombre de autor: se reemplaza por el nombre del perfil
update public.videos      set autor = public.nombre_de(user_id) where user_id is not null;
update public.comentarios set autor = public.nombre_de(user_id) where user_id is not null;
update public.videos      set autor = split_part(autor, '@', 1) where autor like '%@%';
update public.comentarios set autor = split_part(autor, '@', 1) where autor like '%@%';
update public.notificaciones set actor_nombre = split_part(actor_nombre, '@', 1) where actor_nombre like '%@%';

-- ---------- 5. VIDEOS ----------
create or replace function public.bolix_cuidar_video() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') then
    if tg_op = 'INSERT' then
      new.user_id := auth.uid(); new.vistas := 0; new.destacado := false; new.oculto := false; new.created_at := now();
      new.autor := public.nombre_de(new.user_id);
      if (select count(*) from public.videos where user_id = new.user_id and created_at > now() - interval '1 day') >= 10 then
        raise exception 'Llegaste al máximo de 10 videos por día.' using errcode = '22023';
      end if;
    else
      new.user_id := old.user_id; new.vistas := old.vistas; new.destacado := old.destacado; new.oculto := old.oculto;
      new.created_at := old.created_at; new.autor := old.autor;
    end if;
    new.titulo := trim(new.titulo);
    if length(new.titulo) not between 1 and 100 then
      raise exception 'El título debe tener entre 1 y 100 letras.' using errcode = '22023';
    end if;
    if length(new.descripcion) > 2000 then
      raise exception 'La descripción admite hasta 2000 letras.' using errcode = '22023';
    end if;
    if new.video_url !~ '^https://[a-z0-9.-]+/storage/v1/object/public/videos/' or
       new.cover_url !~ '^https://[a-z0-9.-]+/storage/v1/object/public/covers/' then
      raise exception 'El video y la portada deben estar subidos a Bolíx.' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
create trigger cuidar_video before insert or update on public.videos
  for each row execute function public.bolix_cuidar_video();

-- Una vista por persona, por video y por día
create function public.increment_vistas(video_id public.videos.id%type) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cab json := nullif(current_setting('request.headers', true), '')::json;
  quien text;
begin
  if not exists (select 1 from public.videos v where v.id = $1 and not v.oculto) then return; end if;
  -- Con cuenta: tu usuario. Sin cuenta: la IP convertida en huella (nunca se guarda la IP).
  quien := coalesce(auth.uid()::text,
    md5(current_date::text || coalesce(cab->>'cf-connecting-ip', split_part(cab->>'x-forwarded-for', ',', 1), 'anonimo')));
  insert into public.vistas_dia (video_id, visitante) values ($1, quien) on conflict do nothing;
  if found then
    update public.videos v set vistas = coalesce(v.vistas, 0) + 1 where v.id = $1;
    delete from public.vistas_dia d where d.dia < current_date - 2;
  end if;
end $$;

-- Borra la ficha y devuelve los enlaces para que la página borre también los archivos
create function public.borrar_video(target_id public.videos.id%type) returns table (video_url text, cover_url text)
language plpgsql security definer set search_path = '' as $$
declare
  v public.videos;
begin
  select * into v from public.videos x where x.id = target_id;
  if v.id is null then raise exception 'Ese video ya no existe.' using errcode = 'P0002'; end if;
  if v.user_id is distinct from auth.uid() and not public.es_admin() then
    raise exception 'Ese video no es tuyo.' using errcode = '42501';
  end if;
  delete from public.likes x          where x.video_id = target_id;
  delete from public.favoritos x      where x.video_id = target_id;
  delete from public.historial x      where x.video_id = target_id;
  delete from public.comentarios x    where x.video_id = target_id;
  delete from public.reportes x       where x.video_id = target_id;
  delete from public.notificaciones x where x.video_id = target_id;
  delete from public.videos x         where x.id = target_id;
  return query select v.video_url, v.cover_url;
end $$;

-- ---------- 6. COMENTARIOS, REPORTES Y NOTIFICACIONES ----------
create or replace function public.bolix_cuidar_comentario() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') then
    new.user_id := auth.uid(); new.created_at := now(); new.autor := public.nombre_de(new.user_id);
    new.texto := trim(new.texto);
    if length(new.texto) not between 1 and 300 then
      raise exception 'El comentario debe tener entre 1 y 300 letras.' using errcode = '22023';
    end if;
    if (select count(*) from public.comentarios where user_id = new.user_id and created_at > now() - interval '1 minute') >= 5 then
      raise exception 'Vas muy rápido. Espera un minuto para comentar de nuevo.' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
create trigger cuidar_comentario before insert on public.comentarios
  for each row execute function public.bolix_cuidar_comentario();

create or replace function public.bolix_cuidar_reporte() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid(); new.created_at := now(); new.motivo := left(trim(new.motivo), 300);
  -- El mismo usuario no repite, y lo anónimo no puede inundar el panel
  if new.user_id is not null and exists (
       select 1 from public.reportes where video_id = new.video_id and user_id = new.user_id) then return null; end if;
  if new.user_id is null and (
       select count(*) from public.reportes where video_id = new.video_id and user_id is null) >= 10 then return null; end if;
  return new;
end $$;
create trigger cuidar_reporte before insert on public.reportes
  for each row execute function public.bolix_cuidar_reporte();

create or replace function public.bolix_cuidar_solicitud() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid(); new.estado := 'pendiente'; new.created_at := now(); new.motivo := left(trim(new.motivo), 500);
  if exists (select 1 from public.solicitudes_verificacion where user_id = new.user_id and estado = 'pendiente') then
    raise exception 'Ya tienes una solicitud en revisión.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger cuidar_solicitud before insert on public.solicitudes_verificacion
  for each row execute function public.bolix_cuidar_solicitud();

create or replace function public.bolix_notificar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  dueno uuid;
begin
  if tg_table_name = 'seguidores' then
    if not exists (select 1 from public.notificaciones
                   where user_id = new.seguido_id and actor_id = new.seguidor_id and tipo = 'seguidor') then
      insert into public.notificaciones (user_id, actor_id, actor_nombre, tipo)
      values (new.seguido_id, new.seguidor_id, public.nombre_de(new.seguidor_id), 'seguidor');
    end if;
    return null;
  end if;

  select user_id into dueno from public.videos where id = new.video_id;
  if dueno is null or dueno = new.user_id then return null; end if;
  if tg_table_name = 'likes' and exists (select 1 from public.notificaciones
       where user_id = dueno and actor_id = new.user_id and tipo = 'like' and video_id = new.video_id) then return null; end if;
  insert into public.notificaciones (user_id, actor_id, actor_nombre, tipo, video_id)
  values (dueno, new.user_id, public.nombre_de(new.user_id),
          case tg_table_name when 'likes' then 'like' else 'comentario' end, new.video_id);
  return null;
end $$;
create trigger notificar_like       after insert on public.likes       for each row execute function public.bolix_notificar();
create trigger notificar_comentario after insert on public.comentarios for each row execute function public.bolix_notificar();
create trigger notificar_seguidor   after insert on public.seguidores  for each row execute function public.bolix_notificar();

-- ---------- 7. FUNCIONES DEL ADMINISTRADOR ----------
create function public.admin_borrar_video(target_id public.videos.id%type) returns table (video_url text, cover_url text)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  return query select * from public.borrar_video(target_id);
end $$;

create function public.admin_ocultar_video(target_id public.videos.id%type, valor boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  update public.videos set oculto = valor where id = target_id;
end $$;

create function public.admin_destacar_video(target_id public.videos.id%type, valor boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  update public.videos set destacado = valor where id = target_id;
end $$;

create function public.admin_borrar_comentario(target_id public.comentarios.id%type) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  delete from public.comentarios where id = target_id;
end $$;

create function public.admin_borrar_reporte(target_id public.reportes.id%type) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  delete from public.reportes where id = target_id;
end $$;

create function public.admin_banear_usuario(target_user uuid, hasta timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  if exists (select 1 from public.administradores where user_id = target_user) then
    raise exception 'No se puede banear a un administrador.' using errcode = '22023';
  end if;
  update public.perfiles set baneado_hasta = hasta where user_id = target_user;
end $$;

create function public.admin_verificar_usuario(target_user uuid, valor boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  update public.perfiles set verificado = valor where user_id = target_user;
end $$;

create function public.admin_resolver_verificacion(target_id public.solicitudes_verificacion.id%type, aprobar boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  quien uuid;
begin
  perform public.exigir_admin();
  update public.solicitudes_verificacion set estado = case when aprobar then 'aprobada' else 'rechazada' end
  where id = target_id returning user_id into quien;
  if aprobar then update public.perfiles set verificado = true where user_id = quien; end if;
end $$;

create function public.admin_resumen() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  return json_build_object(
    'usuarios', (select count(*) from public.perfiles),
    'videos',   (select count(*) from public.videos),
    'vistas',   (select coalesce(sum(vistas), 0) from public.videos),
    'likes',    (select count(*) from public.likes),
    'bytes',    (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects
                 where bucket_id in ('videos','covers','perfiles')));
end $$;

-- ---------- 8. REGLAS DE SEGURIDAD (RLS): el portero de cada tabla ----------
do $$
declare
  t text;
begin
  foreach t in array array['videos','perfiles','likes','favoritos','comentarios','seguidores','reportes','historial',
                           'notificaciones','solicitudes_verificacion','administradores','vistas_dia']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant select on public.videos, public.perfiles, public.likes, public.comentarios, public.seguidores to anon, authenticated;
grant insert, update, delete on public.videos to authenticated;
grant insert, update on public.perfiles to authenticated;
grant insert, delete on public.likes, public.comentarios, public.seguidores to authenticated;
grant select, insert, delete on public.favoritos to authenticated;
grant select, insert, update, delete on public.historial to authenticated;
grant select, delete on public.notificaciones to authenticated;
grant update (leida) on public.notificaciones to authenticated;
grant select, insert on public.solicitudes_verificacion to authenticated;
grant insert on public.reportes to anon, authenticated;
grant select on public.reportes to authenticated;
grant usage on all sequences in schema public to anon, authenticated; -- por si tus ids son numéricos

create policy "ver videos" on public.videos for select
  using (not oculto or user_id = auth.uid() or public.es_admin());
create policy "publicar video" on public.videos for insert to authenticated
  with check (user_id = auth.uid() and public.puede_publicar());
create policy "editar mi video" on public.videos for update to authenticated
  using (user_id = auth.uid() and public.puede_publicar()) with check (user_id = auth.uid());
create policy "borrar mi video" on public.videos for delete to authenticated using (user_id = auth.uid());

create policy "ver perfiles" on public.perfiles for select using (true);
create policy "crear mi perfil" on public.perfiles for insert to authenticated with check (user_id = auth.uid());
create policy "editar mi perfil" on public.perfiles for update to authenticated
  using (user_id = auth.uid() and public.puede_publicar()) with check (user_id = auth.uid());

create policy "ver likes" on public.likes for select using (true);
create policy "dar like" on public.likes for insert to authenticated with check (user_id = auth.uid() and public.puede_publicar());
create policy "quitar like" on public.likes for delete to authenticated using (user_id = auth.uid());

create policy "ver comentarios" on public.comentarios for select using (true);
create policy "comentar" on public.comentarios for insert to authenticated
  with check (user_id = auth.uid() and public.puede_publicar());
create policy "borrar mi comentario" on public.comentarios for delete to authenticated using (user_id = auth.uid());

create policy "ver seguidores" on public.seguidores for select using (true);
create policy "seguir" on public.seguidores for insert to authenticated
  with check (seguidor_id = auth.uid() and seguido_id <> auth.uid() and public.puede_publicar());
create policy "dejar de seguir" on public.seguidores for delete to authenticated using (seguidor_id = auth.uid());

create policy "mis favoritos" on public.favoritos for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "mi historial" on public.historial for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "ver mis avisos" on public.notificaciones for select to authenticated using (user_id = auth.uid());
create policy "marcar mis avisos" on public.notificaciones for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar mis avisos" on public.notificaciones for delete to authenticated using (user_id = auth.uid());

create policy "reportar" on public.reportes for insert to anon, authenticated with check (user_id is not distinct from auth.uid());
create policy "admin ve reportes" on public.reportes for select to authenticated using (public.es_admin());

create policy "pedir verificacion" on public.solicitudes_verificacion for insert to authenticated
  with check (user_id = auth.uid() and public.puede_publicar());
create policy "ver mi solicitud" on public.solicitudes_verificacion for select to authenticated
  using (user_id = auth.uid() or public.es_admin());
-- administradores y vistas_dia no tienen reglas: desde la página nadie las lee ni las toca.

-- Permisos de funciones
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as firma, p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and (p.proname like 'admin\_%' or p.proname like 'bolix\_%'
           or p.proname in ('borrar_video','increment_vistas','es_admin','puede_publicar','nombre_de','exigir_admin'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.firma);
    if r.proname like 'admin\_%' or r.proname = 'borrar_video' then
      execute format('grant execute on function %s to authenticated', r.firma);
    elsif r.proname in ('increment_vistas','es_admin','puede_publicar','nombre_de') then
      execute format('grant execute on function %s to anon, authenticated', r.firma);
    end if;
  end loop;
end $$;

-- ---------- 9. ALMACENAMIENTO ----------
-- Tope por archivo: 50 MB es el máximo del plan gratis.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('videos',   'videos',   true, 52428800, array['video/mp4','video/webm','video/quicktime']),
  ('covers',   'covers',   true,  3145728, array['image/jpeg','image/png','image/webp']),
  ('perfiles', 'perfiles', true,  3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Cada quien sube solo a su carpeta (la carpeta se llama como su id de usuario)
create policy "bolix subir a mi carpeta" on storage.objects for insert to authenticated
  with check (bucket_id in ('videos','covers','perfiles')
              and (storage.foldername(name))[1] = auth.uid()::text and public.puede_publicar());
create policy "bolix ver mis archivos" on storage.objects for select to authenticated
  using (bucket_id in ('videos','covers','perfiles')
         and ((storage.foldername(name))[1] = auth.uid()::text or owner_id = auth.uid()::text or public.es_admin()));
create policy "bolix borrar mis archivos" on storage.objects for delete to authenticated
  using (bucket_id in ('videos','covers','perfiles')
         and ((storage.foldername(name))[1] = auth.uid()::text or owner_id = auth.uid()::text or public.es_admin()));

commit;

-- Avisa a la API que hay columnas y funciones nuevas
notify pgrst, 'reload schema';

select 'Listo: base de Bolíx v2 instalada' as resultado,
       (select count(*) from public.videos) as videos,
       (select count(*) from public.perfiles) as perfiles;
