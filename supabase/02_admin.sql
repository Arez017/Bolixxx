-- ============================================================
-- BOLÍX · PASO 2 · DARTE EL PANEL DE ADMINISTRADOR
-- 1. Cambia TU_CORREO_DE_ADMIN por el correo de TU cuenta de Bolíx.
--    (Cámbialo solo en Supabase; no subas tu correo a GitHub.)
-- 2. Run. Debe devolver una fila con tu nombre.
-- ============================================================
insert into public.administradores (user_id)
select id from auth.users
where lower(email) = lower('TU_CORREO_DE_ADMIN') and email_confirmed_at is not null
on conflict do nothing;

select p.username as administrador, a.created_at as desde
from public.administradores a join public.perfiles p using (user_id);
