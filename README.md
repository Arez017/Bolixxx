# Bolíx

Sitio para subir y ver videos y Shorts. HTML, CSS y JavaScript sin compilar, sobre Supabase y GitHub Pages.

## Archivos

| Ruta | Qué tiene |
|---|---|
| `js/config.js` | Lo que se toca seguido: claves públicas, categorías, límites y anuncios |
| `js/nucleo.js` | Piezas comunes: crear HTML seguro, ventanas, avisos, tarjetas |
| `js/datos.js` | Todas las consultas a Supabase |
| `js/vistas.js` | Pantallas: inicio, video, Shorts, perfil, administración |
| `js/subir.js` | Subir video, editar video y editar perfil |
| `js/app.js` | Cuenta, menú y rutas |
| `supabase/` | Base de datos, en el orden en que se corre: 00, 01, 02 |
| `pruebas/` | Pruebas de la base y de la página |

## Instalar la base

En Supabase > SQL Editor, en este orden:

1. `supabase/00_respaldo.sql` copia lo que tienes al esquema `respaldo_v1`.
2. `supabase/01_bolix_v2.sql` crea o actualiza tablas, reglas y funciones. Se puede repetir.
3. `supabase/02_admin.sql` te hace administrador. Cambia antes `TU_CORREO_DE_ADMIN`.

En Authentication > URL Configuration, pon `https://arez017.github.io/Bolixxx/` en **Site URL** y en **Redirect URLs**.

## Reglas para no romper la seguridad

- Nunca uses `innerHTML` con datos de usuarios. Usa `B.h(...)`, que los escribe como texto.
- En `config.js` solo va la clave `sb_publishable_…`. La `sb_secret_…` o `service_role` no va nunca en este repositorio.
- Si cambias de proyecto de Supabase, cambia la dirección en `js/config.js` y también en la línea `Content-Security-Policy` de `index.html`.

## Pruebas

En Linux o WSL, con PostgreSQL 16, ffmpeg y Playwright:

```bash
pruebas/correr_base.sh     # seguridad de la base, en 3 bases distintas
pruebas/correr_pagina.sh   # la página completa en Chromium
```

Las de la página usan un Supabase imitado: no prueban el servicio real de Supabase, su correo ni su almacenamiento.
