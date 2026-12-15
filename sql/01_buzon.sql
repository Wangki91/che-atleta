-- CHE · buzón entre el programa del entrenador (PC) y la app del atleta (móvil)
-- Se pega UNA vez en Supabase → SQL Editor → New query → Run.
-- Antes de ejecutar: cambia TU_CORREO@EJEMPLO.COM (abajo del todo) por el correo con el que entrarás como entrenador.
-- Se puede volver a ejecutar sin romper nada.

-- ---------- tablas ----------
create table if not exists public.entrenadores (
  email text primary key
);

create table if not exists public.planes (
  id text primary key,                    -- p. ej. 'CHE-2026-12-15-b80f4b8d'
  nombre text not null,
  plan jsonb not null,                    -- plan.json (semanas, días, bloques)
  wods jsonb not null,                    -- wods_map.json (texto del bloque → id de Notion y PHI)
  ejercicios jsonb not null default '[]', -- [[nombre, id], …]
  version_metodo text not null,
  publicado timestamptz not null default now()
);

create table if not exists public.atletas (
  slug text primary key,
  nombre text not null,
  email text unique,                      -- con él entra el atleta
  activo boolean not null default true,
  plan_id text references public.planes(id),
  inicio_s1 date,                         -- lunes de su semana 1
  maximos jsonb not null default '{}',    -- {"Back Squat": 200, …} los pone el entrenador
  calibracion jsonb,                      -- calibracion.json del atleta (C1)
  actualizado timestamptz not null default now()
);

create table if not exists public.sesiones (
  id text primary key,                    -- lo genera la app
  atleta_slug text not null references public.atletas(slug) on delete cascade,
  fecha date not null,
  datos jsonb not null,                   -- la sesión tal cual la apunta la app (bloques, series, aproximación, test…)
  srpe numeric,
  version_metodo text,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists sesiones_atleta_fecha on public.sesiones (atleta_slug, fecha desc);

create table if not exists public.marcas (
  id bigint generated always as identity primary key,
  atleta_slug text not null references public.atletas(slug) on delete cascade,
  ejercicio text not null,
  kg numeric,
  reps int not null default 1,
  resultado text,                         -- para benchmarks: tiempo, rondas…
  fecha date not null,
  origen text not null default 'atleta',  -- atleta · sesión · test · histórico
  notas text,
  creado timestamptz not null default now()
);
create index if not exists marcas_atleta_ej on public.marcas (atleta_slug, ejercicio, fecha);

create table if not exists public.comentarios (
  id bigint generated always as identity primary key,
  sesion_id text not null references public.sesiones(id) on delete cascade,
  autor text not null check (autor in ('atleta','entrenador')),
  texto text not null check (length(texto) between 1 and 2000),
  creado timestamptz not null default now()
);

-- ---------- quién es quién ----------
create or replace function public.mi_correo() returns text
  language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.es_entrenador() returns boolean
  language sql stable security definer set search_path = public as
  $$ select exists (select 1 from entrenadores where lower(email) = mi_correo()) $$;

create or replace function public.mi_atleta() returns text
  language sql stable security definer set search_path = public as
  $$ select slug from atletas where lower(email) = mi_correo() and activo limit 1 $$;

-- ---------- permisos (cada atleta solo ve lo suyo; el entrenador, todo) ----------
alter table public.entrenadores enable row level security;
alter table public.planes       enable row level security;
alter table public.atletas      enable row level security;
alter table public.sesiones     enable row level security;
alter table public.marcas       enable row level security;
alter table public.comentarios  enable row level security;

do $$ declare t text; begin
  foreach t in array array['entrenadores','planes','atletas','sesiones','marcas','comentarios'] loop
    execute format('drop policy if exists entrenador_todo on public.%I', t);
    execute format('create policy entrenador_todo on public.%I for all to authenticated using (es_entrenador()) with check (es_entrenador())', t);
  end loop;
end $$;

drop policy if exists atleta_ve_su_ficha on public.atletas;
create policy atleta_ve_su_ficha on public.atletas for select to authenticated using (slug = mi_atleta());

drop policy if exists atleta_ve_su_plan on public.planes;
create policy atleta_ve_su_plan on public.planes for select to authenticated
  using (id = (select plan_id from atletas where slug = mi_atleta()));

drop policy if exists atleta_sus_sesiones on public.sesiones;
create policy atleta_sus_sesiones on public.sesiones for all to authenticated
  using (atleta_slug = mi_atleta()) with check (atleta_slug = mi_atleta());

drop policy if exists atleta_sus_marcas on public.marcas;
create policy atleta_sus_marcas on public.marcas for all to authenticated
  using (atleta_slug = mi_atleta()) with check (atleta_slug = mi_atleta());

drop policy if exists atleta_sus_comentarios on public.comentarios;
create policy atleta_sus_comentarios on public.comentarios for select to authenticated
  using (sesion_id in (select id from sesiones where atleta_slug = mi_atleta()));
drop policy if exists atleta_comenta on public.comentarios;
create policy atleta_comenta on public.comentarios for insert to authenticated
  with check (autor = 'atleta' and sesion_id in (select id from sesiones where atleta_slug = mi_atleta()));

-- ---------- acceso de la app (los permisos de arriba deciden qué filas) ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.entrenadores, public.planes, public.atletas, public.sesiones,
  public.marcas, public.comentarios to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on public.entrenadores, public.planes, public.atletas, public.sesiones, public.marcas, public.comentarios from anon;

-- ---------- el entrenador ----------
insert into public.entrenadores (email) values (lower('TU_CORREO@EJEMPLO.COM')) on conflict do nothing;
