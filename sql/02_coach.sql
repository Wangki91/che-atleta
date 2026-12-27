-- CHE · Coach en la nube: carpeta privada «coach» en Supabase Storage.
-- Se pega UNA vez en Supabase → SQL Editor → Run, después de 01_buzon.sql.
-- Ahí el PC deja el programa (app.zip) y tus datos (datos.zip, estado.json); el móvil los baja y sube los cambios.
-- Solo la ve y la toca una cuenta de la tabla entrenadores (es_entrenador(), de 01_buzon.sql). Los atletas no.

insert into storage.buckets (id, name, public, file_size_limit)
values ('coach', 'coach', false, 52428800)          -- privada; 50 MB por archivo (el tope del plan gratis)
on conflict (id) do update set public = false;

drop policy if exists coach_entrenador_leer on storage.objects;
drop policy if exists coach_entrenador_subir on storage.objects;
drop policy if exists coach_entrenador_cambiar on storage.objects;
drop policy if exists coach_entrenador_borrar on storage.objects;

create policy coach_entrenador_leer on storage.objects for select to authenticated
  using (bucket_id = 'coach' and public.es_entrenador());
create policy coach_entrenador_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'coach' and public.es_entrenador());
create policy coach_entrenador_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'coach' and public.es_entrenador()) with check (bucket_id = 'coach' and public.es_entrenador());
create policy coach_entrenador_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'coach' and public.es_entrenador());

-- El puente a Notion (Edge Function «notion») pregunta si quien llama es entrenador:
grant execute on function public.es_entrenador() to authenticated;
