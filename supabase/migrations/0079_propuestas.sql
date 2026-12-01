-- =============================================================
-- 0079 · Propuestas enviadas a cada lead
-- =============================================================
-- Cada vez que Juan manda una propuesta queda guardada en la ficha: el
-- archivo (PDF, HTML del diseño, imagen…) y/o el enlace a la página de la
-- propuesta. Al ganar, el proyecto las enseña sin copiarlas: se leen por
-- lead_id, así que no hay dos versiones.
--
-- El almacén es PRIVADO: una propuesta lleva precios y condiciones del
-- cliente. Se abre con un enlace firmado que caduca.
begin;

create table if not exists lead_propuestas (
  id              uuid primary key default gen_random_uuid(),
  lead_id         uuid not null references leads(id) on delete cascade,
  titulo          text not null,
  url             text,                -- página de la propuesta, si la hay
  archivo_path    text,                -- ruta en el almacén «propuestas»
  archivo_nombre  text,
  archivo_tipo    text,
  archivo_bytes   bigint,
  enviada_en      date not null default dia_crm(now()),
  monto           numeric(12,2),
  notas           text,
  created_by      uuid references auth.users(id) default auth.uid(),
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  constraint lead_propuestas_algo check (url is not null or archivo_path is not null)
);

comment on table lead_propuestas is
  'Propuestas enviadas a un lead (archivo y/o enlace). El proyecto las lee por lead_id.';

create index if not exists idx_lead_propuestas_lead
  on lead_propuestas (lead_id, enviada_en desc) where deleted_at is null;

alter table lead_propuestas enable row level security;

drop policy if exists lead_propuestas_select on lead_propuestas;
create policy lead_propuestas_select on lead_propuestas for select
  using (auth_role() in ('admin','vendedor','viewer') and (deleted_at is null or auth_role() = 'admin'));
drop policy if exists lead_propuestas_insert on lead_propuestas;
create policy lead_propuestas_insert on lead_propuestas for insert
  with check (auth_role() in ('admin','vendedor'));
drop policy if exists lead_propuestas_update on lead_propuestas;
create policy lead_propuestas_update on lead_propuestas for update
  using (auth_role() in ('admin','vendedor'));
drop policy if exists lead_propuestas_delete on lead_propuestas;
create policy lead_propuestas_delete on lead_propuestas for delete
  using (auth_role() = 'admin');

-- Almacén privado, hasta 50 MB por archivo (un PDF con fotos pesa).
insert into storage.buckets (id, name, public, file_size_limit)
values ('propuestas', 'propuestas', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists propuestas_storage_select on storage.objects;
create policy propuestas_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'propuestas' and auth_role() = any (array['admin','vendedor','viewer']::user_role[]));
drop policy if exists propuestas_storage_insert on storage.objects;
create policy propuestas_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'propuestas' and auth_role() = any (array['admin','vendedor']::user_role[]));
drop policy if exists propuestas_storage_delete on storage.objects;
create policy propuestas_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'propuestas' and auth_role() = any (array['admin','vendedor']::user_role[]));

commit;
