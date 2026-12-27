-- Reconstrucción de la base v1 a partir de lo que usaba la página anterior.
-- :tipo = uuid o bigint, para probar los dos casos. Reglas abiertas a propósito.
\if :{?tipo} \else \set tipo uuid \endif
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','ana@correo.com','{"username":"Ana"}'),
 ('00000000-0000-0000-0000-00000000000b','beto@correo.com','{}');
create table public.videos (id :tipo primary key, created_at timestamptz default now(), titulo text, categoria text, descripcion text, video_url text, cover_url text, vistas int default 0, user_id uuid, autor text, es_short boolean default false, destacado boolean default false);
create table public.perfiles (user_id uuid primary key, username text, bio text, avatar_url text, portada_url text, verificado boolean default false, baneado_hasta timestamptz, updated_at timestamptz default now());
create table public.likes (video_id :tipo references public.videos(id), user_id uuid, primary key(video_id,user_id));
create table public.comentarios (id bigserial primary key, created_at timestamptz default now(), video_id :tipo references public.videos(id), user_id uuid, autor text, texto text);
create function public.increment_vistas(video_id :tipo) returns int language sql security definer as $$ update public.videos set vistas=vistas+1 where id=$1 returning vistas $$;
create function public.admin_borrar_video(target_id text) returns void language sql as $$ select 1 $$;
create function public.viejo_aviso() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger viejo after insert on public.likes for each row execute function public.viejo_aviso();
alter table public.videos enable row level security;
create policy "todos pueden todo" on public.videos for all using (true) with check (true);
create policy "cualquiera sube" on storage.objects for insert with check (true);
insert into storage.buckets(id,name,public) values ('videos','videos',true);
\if :{?idviejo} \else \set idviejo 00000000-0000-0000-0000-000000000001 \endif
insert into public.videos (id,titulo,categoria,video_url,vistas,user_id,autor) values
 (:'idviejo','Video viejo','Vlogs','https://x.supabase.co/storage/v1/object/public/videos/1_a.mp4',7,'00000000-0000-0000-0000-00000000000b','beto@correo.com');
insert into public.comentarios (created_at,video_id,user_id,autor,texto) values (now()-interval '1 day',:'idviejo','00000000-0000-0000-0000-00000000000b','beto@correo.com','hola');
