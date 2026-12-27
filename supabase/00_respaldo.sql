-- ============================================================
-- BOLÍX · PASO 0 · RESPALDO
-- Copia tus tablas y reglas actuales a un esquema aparte
-- (respaldo_v1). No cambia ni borra nada de lo que ya tienes.
-- Se corre UNA vez, antes de 01_bolix_v2.sql.
-- ============================================================

create schema if not exists respaldo_v1;
revoke all on schema respaldo_v1 from public;

do $$
declare
  t text;
begin
  foreach t in array array['videos','perfiles','likes','favoritos','comentarios','seguidores',
                           'reportes','historial','notificaciones','solicitudes_verificacion']
  loop
    if to_regclass('public.' || t) is not null and to_regclass('respaldo_v1.' || t) is null then
      execute format('create table respaldo_v1.%I as table public.%I', t, t);
    end if;
  end loop;
end $$;

-- Reglas de seguridad, funciones y triggers que había antes
create table if not exists respaldo_v1.reglas as
  select * from pg_policies where schemaname in ('public','storage');

create table if not exists respaldo_v1.funciones as
  select p.proname::text as nombre, pg_get_functiondef(p.oid) as codigo
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f';

create table if not exists respaldo_v1.disparadores as
  select tgrelid::regclass::text as tabla, tgname::text as nombre, pg_get_triggerdef(oid) as codigo
  from pg_trigger where not tgisinternal;

-- Resultado: qué se respaldó y qué columnas tienes hoy.
-- (Si algo falla después, pégale este resultado a Claude.)
select table_name as tabla, string_agg(column_name || ' ' || data_type, ', ' order by ordinal_position) as columnas
from information_schema.columns
where table_schema = 'respaldo_v1'
group by table_name
order by table_name;
