# Mejoras pendientes del CRM

> Lista viva, preparada el 20-nov-2026 a partir de lo que se ve hoy en el CRM.
> Nada de esto está empezado. Se coge una, se convierte en tarea y se tacha aquí.
> Orden: de lo que más ayuda en el día a día a lo que puede esperar.

## Prioridad alta: se nota todos los días

### 1. Modo «sesión de llamadas»
Pulsas «Empezar a llamar» y el CRM te pasa lead tras lead: ficha → llamar →
encuesta → siguiente, sin volver a la lista. Arriba, el contador del plan de
hoy («7 de 20»). Es lo que más acelera hacer 20 llamadas seguidas.

### 2. Limpiar los seguimientos vencidos
Hay 112 vencidos (algunos de hace 88 días) y 98 leads sin próximo paso. El
número en rojo ya no dice nada y desmotiva. Propuesta: una pantalla de
«limpieza» con acciones en bloque (reprogramar para esta semana, pasar a otro
canal, dar por perdido) y una regla automática: más de 60 días sin respuesta y
4 toques → sugerir cerrarlo.

### 3. El móvil como pantalla principal
- Barra inferior fija con 5 accesos (Resumen, Leads, Llamar, Seguimientos, Más)
  en vez del menú lateral.
- La ficha del lead a pantalla completa en el teléfono, con los botones
  Llamar / WhatsApp siempre visibles abajo.
- Tablas largas (Analíticas, Leads) convertidas en tarjetas en el móvil.

### 4. Resumen más limpio
Las tarjetas de «Para hoy» que están en 0 (formularios, correos, tareas,
proyectos) ocupan sitio sin decir nada. Esconderlas cuando estén en 0 o
agruparlas en una línea «Todo al día ✓». Que lo primero que se vea sea el
plan de hoy.

### 5. Menú más corto
Hoy hay 17 entradas y tres «bandejas» parecidas (Inbox de Leads, Bandeja,
Mensajes). Unificarlas en una sola «Bandeja» con pestañas y mover lo que se usa
poco (Archivo, Mapa, Campañas) a un apartado «Más».

## Prioridad media: hace el trabajo más fácil

6. **Nota de voz al colgar**: dictar en vez de escribir la nota de la llamada.
7. **Guion sugerido en la ficha**: cuando haya datos de la encuesta, «con este
   tipo de negocio te funciona mejor la auditoría gratis».
8. **Avisos en el móvil** (la app instalable): reunión en 15 min, llamada que
   tocaba hoy, lead caliente sin responder.
9. **Resumen del viernes por correo**: llamadas, respuestas, mejor estrategia
   de la semana y el plan para la siguiente.
10. **Buscador ⌘K con acciones**: escribir «llamar Utah» y que abra la llamada.
11. **Estados vacíos con acción**: cada pantalla vacía dice qué hacer y tiene el
    botón para hacerlo.
12. **Revisar el modo oscuro**: contraste de gráficos y etiquetas pequeñas.

## Por detrás: no se ve, pero hace falta

13. **Velocidad en el móvil**: hay archivos muy pesados (Mapa 1,2 MB, editor del
    blog 730 KB, la app base 790 KB). Cargarlos solo cuando se abren.
14. **Registro de migraciones**: la 0069 y la 0071 se aplicaron a mano y no
    figuran en el registro de Supabase. Ponerlo en orden para que la base y el
    repo cuenten lo mismo.
15. **21 avisos del lint** pendientes (ninguno es error).
16. **Ajuste sin uso**: `settings.objetivo_diario` (del primer plan de hoy) ya
    no se usa; se puede borrar.
17. **Historial de n8n sin poda**: crece sin límite; decidir cuántos días
    guardar.

## Proyectos grandes (solo cuando Juan lo pida)

- **Captación propia sin Apify**: plan en `docs/PROYECTO_CAPTACION_PROPIA.md`.
- **Proyectos, fase 2**: formulario para el cliente y panel de cobros.
- **Portal de clientes**: que el cliente vea el avance de su proyecto.
