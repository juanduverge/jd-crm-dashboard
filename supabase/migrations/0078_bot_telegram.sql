-- =============================================================
-- 0078_bot_telegram.sql — El bot de Telegram contesta (27-nov-2026).
--
-- Hasta ahora @servidor_jd_bot solo hablaba (avisos de la agenda, 0076, y del
-- vigilante). Con esto también escucha: Juan le escribe desde el móvil
-- («¿qué tenemos para hoy?», «ficha 42», «¿qué se habló con el dentista de
-- Utah?») y le contesta la Edge Function `telegram-bot`.
--   · Órdenes fijas (/hoy, /lead 42, /estado…): respuesta al instante, sin IA.
--   · Lo demás lo contesta Claude con herramientas que LEEN el CRM.
--   · Cambiar algo (marcar hecho, mover fecha, anotar) nunca es directo:
--     Claude lo propone, queda en `telegram_bot_acciones` y solo se ejecuta
--     cuando Juan pulsa «Sí» en el botón del mensaje.
--
-- Va en Supabase y no en el servidor de casa por lo mismo que la 0060 y la
-- 0076: si la casa se apaga, el bot sigue contestando.
--
-- Las claves viven en Vault, como las de la 0076. Esta migración crea sola el
-- secreto del webhook. La clave de la API de Anthropic la guarda Juan una vez
-- en el SQL Editor (sin ella el bot funciona igual, pero solo con órdenes):
--   select vault.create_secret('<sk-ant-...>', 'anthropic_api_key');
--
-- Después, una sola vez, conectar el bot a la función:
--   select telegram_bot_conectar();
-- =============================================================

begin;

create extension if not exists pg_net;

-- -------------------------------------------------------------
-- 1. Lo que se habla (para que entienda «¿y su teléfono?»)
-- -------------------------------------------------------------
create table if not exists telegram_bot_mensajes (
  id         bigserial primary key,
  update_id  bigint unique,          -- Telegram reintenta: así no se contesta dos veces
  rol        text not null check (rol in ('user', 'assistant')),
  texto      text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_telegram_bot_mensajes_fecha on telegram_bot_mensajes (created_at desc);

comment on table telegram_bot_mensajes is
  'Conversación con el bot de Telegram. Solo texto: las consultas al CRM no se guardan.';

-- -------------------------------------------------------------
-- 2. Cambios pendientes de que Juan diga «Sí»
-- -------------------------------------------------------------
create table if not exists telegram_bot_acciones (
  id          uuid primary key default gen_random_uuid(),
  tipo        text not null check (tipo in
                ('completar_seguimiento', 'reprogramar_seguimiento', 'completar_evento', 'anotar')),
  datos       jsonb not null,
  resumen     text not null,
  created_at  timestamptz not null default now(),
  resuelto_en timestamptz,
  resultado   text                    -- 'hecho', 'cancelado' o el error
);

comment on table telegram_bot_acciones is
  'Lo que el bot propone cambiar. Solo se aplica al pulsar «Sí» en Telegram.';

-- Solo la Edge Function (service_role) toca estas tablas.
alter table telegram_bot_mensajes enable row level security;
alter table telegram_bot_acciones enable row level security;
revoke all on telegram_bot_mensajes, telegram_bot_acciones from anon, authenticated;
revoke all on sequence telegram_bot_mensajes_id_seq from anon, authenticated;

-- -------------------------------------------------------------
-- 3. Claves: la función las lee de Vault, nadie más
-- -------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'telegram_webhook_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
                                'telegram_webhook_secret');
  end if;
end $$;

create or replace function telegram_bot_config() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $fn$
  select jsonb_build_object(
    'token',     (select decrypted_secret from vault.decrypted_secrets where name = 'telegram_bot_token'),
    'chat_id',   (select decrypted_secret from vault.decrypted_secrets where name = 'telegram_chat_id'),
    'secreto',   (select decrypted_secret from vault.decrypted_secrets where name = 'telegram_webhook_secret'),
    'anthropic', (select decrypted_secret from vault.decrypted_secrets where name = 'anthropic_api_key'))
$fn$;

revoke execute on function telegram_bot_config() from public, anon, authenticated;
grant execute on function telegram_bot_config() to service_role;

-- -------------------------------------------------------------
-- 4. Conectar el bot a la función (una vez; repetirlo no hace daño)
-- -------------------------------------------------------------
-- Se hace desde aquí para que el token no salga nunca de Vault.
create or replace function telegram_bot_conectar() returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $fn$
declare
  v_token   text;
  v_secreto text;
  v_url     text := 'https://octzlhcwqlvxzrjgaptk.supabase.co/functions/v1/telegram-bot';
begin
  select decrypted_secret into v_token   from vault.decrypted_secrets where name = 'telegram_bot_token';
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'telegram_webhook_secret';
  if coalesce(v_token, '') = '' then return 'Falta telegram_bot_token en Vault'; end if;

  perform net.http_post(
    url := 'https://api.telegram.org/bot' || v_token || '/setWebhook',
    body := jsonb_build_object(
      'url', v_url,
      'secret_token', v_secreto,
      'allowed_updates', jsonb_build_array('message', 'callback_query'),
      'drop_pending_updates', true),
    headers := '{"Content-Type":"application/json"}'::jsonb);

  -- El menú «/» del chat.
  perform net.http_post(
    url := 'https://api.telegram.org/bot' || v_token || '/setMyCommands',
    body := jsonb_build_object('commands', jsonb_build_array(
      jsonb_build_object('command', 'hoy',      'description', 'Qué tenemos para hoy'),
      jsonb_build_object('command', 'manana',   'description', 'Qué hay mañana'),
      jsonb_build_object('command', 'lead',     'description', 'Ficha de un lead: /lead 42'),
      jsonb_build_object('command', 'vencidos', 'description', 'Seguimientos atrasados'),
      jsonb_build_object('command', 'estado',   'description', 'Cómo va el embudo'),
      jsonb_build_object('command', 'nuevo',    'description', 'Empezar conversación nueva'),
      jsonb_build_object('command', 'ayuda',    'description', 'Qué puedo preguntarte'))),
    headers := '{"Content-Type":"application/json"}'::jsonb);

  return 'Pedido a Telegram: webhook → ' || v_url;
end
$fn$;

revoke execute on function telegram_bot_conectar() from public, anon, authenticated;

commit;
