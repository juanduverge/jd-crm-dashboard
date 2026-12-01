-- =============================================================
-- 0080 · Finanzas: gastos, suscripciones e ingresos sueltos
-- =============================================================
-- Los ingresos de proyectos ya existen (proyecto_pagos.cobrado_en). Faltaba
-- lo que sale: gastos sueltos y suscripciones que se cobran solas cada mes
-- o cada año. Con eso la pantalla Finanzas calcula la ganancia del mes y
-- cuánto apartar para impuestos.
--
-- No es contabilidad oficial: no emite NCF ni presenta declaraciones. Es la
-- foto del dinero para decidir, y el Excel que se le pasa al contador.
--
-- Solo admin: la ganancia de la empresa no es cosa del vendedor.
--
-- CÓMO APLICARLA: SQL Editor de Supabase, entera.
begin;

-- 1. SUSCRIPCIONES (antes que gastos: el gasto apunta a ella)
create table if not exists suscripciones (
  id            uuid primary key default gen_random_uuid(),
  nombre        text not null,
  categoria     text not null default 'herramientas',
  monto         numeric(12,2) not null check (monto >= 0),
  moneda        text not null default 'USD',
  periodicidad  text not null default 'mensual' check (periodicidad in ('mensual','anual')),
  proxima_fecha date not null,
  activa        boolean not null default true,
  notas         text,
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

-- 2. GASTOS
create table if not exists gastos (
  id               uuid primary key default gen_random_uuid(),
  fecha            date not null default dia_crm(now()),
  concepto         text not null,
  categoria        text not null default 'otros',
  monto            numeric(12,2) not null check (monto >= 0),
  moneda           text not null default 'USD',
  proveedor        text,
  metodo           text,
  comprobante_path text,               -- foto/PDF en el almacén «comprobantes»
  proyecto_id      uuid references proyectos(id) on delete set null,
  suscripcion_id   uuid references suscripciones(id) on delete set null,
  notas            text,
  created_by       uuid references auth.users(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  deleted_at       timestamptz
);
create index if not exists idx_gastos_fecha on gastos (fecha) where deleted_at is null;
-- Una suscripción no se apunta dos veces el mismo día aunque se abra
-- Finanzas en dos dispositivos a la vez.
create unique index if not exists uq_gastos_suscripcion_fecha
  on gastos (suscripcion_id, fecha) where suscripcion_id is not null and deleted_at is null;

-- 3. INGRESOS SUELTOS (lo que no es cobro de un proyecto)
create table if not exists ingresos_extra (
  id          uuid primary key default gen_random_uuid(),
  fecha       date not null default dia_crm(now()),
  concepto    text not null,
  monto       numeric(12,2) not null check (monto >= 0),
  moneda      text not null default 'USD',
  cliente     text,
  metodo      text,
  notas       text,
  created_by  uuid references auth.users(id) default auth.uid(),
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists idx_ingresos_extra_fecha on ingresos_extra (fecha) where deleted_at is null;

-- 4. PERMISOS: solo admin
alter table suscripciones  enable row level security;
alter table gastos         enable row level security;
alter table ingresos_extra enable row level security;

drop policy if exists suscripciones_admin on suscripciones;
create policy suscripciones_admin on suscripciones for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
drop policy if exists gastos_admin on gastos;
create policy gastos_admin on gastos for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
drop policy if exists ingresos_extra_admin on ingresos_extra;
create policy ingresos_extra_admin on ingresos_extra for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

-- 5. LAS SUSCRIPCIONES SE APUNTAN SOLAS
-- La llama la pantalla Finanzas al abrirse: por cada suscripción vencida
-- apunta el gasto en su fecha y la pasa al siguiente mes/año. Si se estuvo
-- semanas sin abrir, se pone al día con todas las cuotas que tocaban.
-- security invoker: corre con los permisos de quien la llama (admin).
create or replace function suscripciones_al_dia() returns int as $fn$
declare
  s        suscripciones;
  v_hoy    date := dia_crm(now());
  v_fecha  date;
  v_n      int := 0;
  v_vueltas int;
begin
  for s in
    select * from suscripciones
     where activa and deleted_at is null and proxima_fecha <= v_hoy
     for update
  loop
    v_fecha := s.proxima_fecha;
    v_vueltas := 0;
    while v_fecha <= v_hoy and v_vueltas < 36 loop
      insert into gastos (fecha, concepto, categoria, monto, moneda, proveedor, suscripcion_id)
      values (v_fecha, s.nombre, s.categoria, s.monto, s.moneda, s.nombre, s.id)
      on conflict do nothing;
      v_n := v_n + 1;
      v_fecha := case when s.periodicidad = 'anual'
                      then (v_fecha + interval '1 year')::date
                      else (v_fecha + interval '1 month')::date end;
      v_vueltas := v_vueltas + 1;
    end loop;
    update suscripciones set proxima_fecha = v_fecha where id = s.id;
  end loop;
  return v_n;
end;
$fn$ language plpgsql security invoker set search_path = public, pg_temp;

revoke execute on function suscripciones_al_dia() from public, anon;
grant execute on function suscripciones_al_dia() to authenticated;

-- 6. ALMACÉN PRIVADO DE COMPROBANTES (facturas y recibos)
insert into storage.buckets (id, name, public, file_size_limit)
values ('comprobantes', 'comprobantes', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists comprobantes_admin_select on storage.objects;
create policy comprobantes_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'comprobantes' and auth_role() = 'admin'::user_role);
drop policy if exists comprobantes_admin_insert on storage.objects;
create policy comprobantes_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'comprobantes' and auth_role() = 'admin'::user_role);
drop policy if exists comprobantes_admin_delete on storage.objects;
create policy comprobantes_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'comprobantes' and auth_role() = 'admin'::user_role);

commit;
