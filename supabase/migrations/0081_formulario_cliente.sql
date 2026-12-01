-- =============================================================
-- 0081 · Resumen del formulario del cliente
-- =============================================================
-- Cada proyecto puede tener un formulario de recopilación propio
-- (<nombre>-<código>.jddeveloper.com, carpeta «JD Formularios»). Mientras
-- está abierto, las respuestas y los archivos viven en el servidor de casa y
-- el CRM los lee en vivo (/formularios-api). Al cerrar la recopilación, el
-- resumen en texto se guarda aquí para siempre; las fotos nunca entran en la
-- base de datos.
begin;

alter table proyectos
  add column if not exists formulario_resumen   text,
  add column if not exists formulario_cerrado_en timestamptz;

comment on column proyectos.formulario_resumen is
  'Respuestas del formulario del cliente en Markdown, guardadas al cerrar la recopilación. Solo texto.';

commit;
