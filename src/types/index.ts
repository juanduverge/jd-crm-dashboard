/**
 * Tipos del dominio CRM JD Developer.
 * Mapeados a las hojas reales del Google Sheet:
 *   prospects, outreach, pipeline, messages, config
 */

export type LeadStatus =
  | 'nuevo'
  | 'contactado'
  | 'seguimiento'
  | 'respondio'
  | 'reunion'
  | 'propuesta'
  | 'negociacion'
  | 'ganado'
  | 'perdido'

export type Channel = 'email' | 'whatsapp' | 'instagram' | 'linkedin' | 'llamada' | 'llamada_whatsapp'

/** Por dónde llegó el cliente (migración 0065). Distinto de `fuente`. */
export type LeadOrigen =
  | 'apify' | 'recomendacion' | 'instagram' | 'facebook' | 'google'
  | 'contacto_directo' | 'formulario_web' | 'evento' | 'otro'

/** Idioma probable del lead (0065). Lo marca una persona. */
export type LeadIdioma = 'es' | 'en' | 'pt' | 'fr' | 'it' | 'de' | 'otro'

export type Priority = 'alta' | 'media' | 'baja'

/** Lead = fila de la hoja "prospects" enriquecida con pipeline */
export interface Lead {
  id: string                  // ID Lead
  /** Número fijo del lead (0076). La parte 0042 del código. */
  numero?: number
  /** DEN-UT-0042-R: nicho, zona, número y origen especial. Lo calcula la BD. */
  codigo?: string
  fechaCaptura?: string
  empresa: string             // Nombre empresa
  cargo?: string              // Cargo del contacto principal (col Cargo)
  nicho?: string              // Categoria / nicho
  ciudad?: string
  pais?: string
  direccion?: string
  latitud?: number            // Coordenadas de Google Maps (0025); los leads manuales no las traen
  longitud?: number
  origen?: LeadOrigen         // Por dónde llegó (0065)
  referidoPor?: string        // Quién lo recomendó, si origen = recomendacion
  idioma?: LeadIdioma         // Idioma probable (0065)
  telefono?: string
  telefono2?: string          // Segundo teléfono / versión sin formato (Apify: phoneUnformatted)
  telefonos?: string[]        // Todos los teléfonos detectados por el scraping (migración 0025)
  email?: string              // Email Contacto (primer email si hay varios)
  emails?: string[]           // Todos los emails detectados (para elegir cuál usar)
  placeId?: string            // Google Place ID: clave de negocio para importar sin duplicar
  categoria?: string          // categoryName de Google Maps
  web?: string                // Sitio web
  whatsapp?: string
  instagram?: string
  facebook?: string
  linkedin?: string
  youtube?: string           // Redes que `scrapeContacts` de Apify devuelve en plural (migración 0026)
  tiktok?: string
  twitter?: string
  pinterest?: string
  googleMaps?: string
  // Procedencia de cada dato (migración 0026). Saber de dónde salió un email
  // es la diferencia entre confiarlo y volver a comprobarlo a mano.
  emailSource?: string       // apify_contacts | web_scrape | manual
  phoneSource?: string
  socialSource?: string
  whatsappSource?: string    // wa_link_web = la empresa lo publica en su web. Nunca inferido.
  // Verificación de WhatsApp (migración 0035). `noAparece` NO significa «no
  // tiene»: la privacidad del número puede ocultarlo. Es prioridad, no hecho.
  whatsappEstado?: 'confirmado' | 'no_aparece' | 'sin_verificar'
  whatsappNumeros?: string[]  // Todos los teléfonos del lead que tienen WhatsApp
  whatsappVerificadoEn?: string
  lastEnrichedAt?: string
  enrichmentStatus?: string  // ok | sin_datos | error
  etiquetas?: string[]        // Etiquetas libres (col Etiquetas, separadas por coma)
  ratingGoogle?: number
  numResenas?: number
  pageSpeedMovil?: number
  pageSpeedDesktop?: number
  tieneSSL?: boolean
  diagnosticoIA?: string
  scoreIA?: number             // Puntuación IA (0-100), botón manual "Puntuación IA"
  scoreManual?: number         // Puntuación Manual (0-100); col 'Score Manual' en pipeline
  observacionesIA?: string
  recomendacionesIA?: string
  oportunidadesIA?: string
  erroresIA?: string
  score: number               // Score lead (0-100) / Score Final Combinado
  fuente?: string             // Fuente Apify
  notas?: string
  screenshotUrl?: string
  // Pipeline
  estado: LeadStatus
  prioridad?: Priority
  canalPrincipal?: Channel
  valorEstimado?: number      // Valor estimado (USD)
  probabilidad?: number       // % de cierre (override de la etapa); col Probabilidad
  fechaCierreEstimada?: string // Fecha estimada de cierre; col Fecha cierre estimada
  responsable?: string
  ultimaAccion?: string
  proximoSeguimiento?: string
  fechaUltimoMovimiento?: string   // ISO; cuándo entró a la etapa actual (para "días en columna")
  favorito?: boolean          // Marcado como favorito (col Favorito en pipeline)
  // Juicio sobre el lead, independiente de `favorito` (migracion 0032): un lead
  // puede estar en favoritos porque hay que gestionarlo aunque no guste.
  meGusta?: boolean           // "Me gusta"
  descartado?: boolean        // "No me gusta": sigue vivo y buscable, pero se ordena el ultimo
  // Archivo / cierre (ver migración 0013). Un lead está archivado cuando
  // `estado` es 'ganado' o 'perdido'; estos campos guardan el contexto del
  // cierre y permiten reactivarlo a su etapa previa sin perder historial.
  cerradoEn?: string          // ISO; cuándo pasó a ganado/perdido
  motivoCierre?: string       // Por qué se cerró
  etapaPrevia?: LeadStatus    // Etapa desde la que se cerró (destino al reactivar)

  // --- Contacto: DERIVADO de `follow_ups` por trigger (migración 0028) ---
  // Nada de esto se escribe a mano ni se calcula en el cliente. Vive en `leads`
  // para que kanban, tabla y filtros puedan ordenar por toque sin un join por
  // fila, igual que ya pasaba con `proximoSeguimiento` desde la 0013.
  /** Nº de contactos COMPLETADOS. 0 = nunca contactado; 2 = va por el Touch 2. */
  touchActual: number
  primerContactoEn?: string   // ISO
  ultimoContactoEn?: string   // ISO
  ultimoContactoTipo?: FollowUpTipo
  ultimoContactoResultado?: FollowUpResultado
  /** Primer toque que obtuvo respuesta (positiva o negativa). Base de la tasa de respuesta. */
  respondioEn?: string        // ISO
}

/**
 * Situación de seguimiento de un lead, tal y como la calcula la vista
 * `v_leads_seguimiento` (migración 0028). Se deriva en SQL a propósito: es la
 * ÚNICA definición de "atrasado" del CRM, y así Pipeline, Leads y Seguimiento
 * no pueden discrepar sobre qué está al día y qué no.
 */
export type SituacionSeguimiento =
  | 'sin_contactar'   // 0 toques y sin nada programado
  | 'sin_proximo'     // ya contactado, pero sin siguiente toque en la agenda
  | 'atrasado'        // tiene toque pendiente con fecha pasada
  | 'hoy'             // toca hoy
  | 'programado'      // toca más adelante
  | 'cerrado'         // ganado o perdido

/** Mensaje = fila de la hoja "messages" */
export interface Message {
  /**
   * Clave del hilo: el id del lead, o —si el mensaje no está emparejado con
   * ninguno— la dirección de correo en minúsculas. Ver `messagesService`.
   */
  idLead: string
  fecha: string
  canal: Channel
  tipo: string                // Tipo de mensaje
  /** Asunto del correo. Sin él el hilo no se puede leer. */
  asunto?: string
  /** Dirección del remitente, en los mensajes recibidos. */
  remitente?: string
  contenido: string           // Mensaje generado
  estadoEnvio?: string
  /** Motivo del fallo cuando `estadoEnvio === 'failed'`. */
  error?: string
  respuestaRecibida?: string
  direccion?: 'enviado' | 'recibido'
}

/** Email = fila de la hoja "inbox" (leída vía IMAP, sin marcar como leído en el servidor) */
export interface InboxMessage {
  id: string           // ID Msg
  fecha: string
  deEmail: string      // De Email
  deNombre?: string     // De Nombre
  asunto: string
  cuerpo: string
  idLead?: string       // ID Lead (vacío si no coincide con ningún lead conocido)
  leido: boolean        // Leido (estado local de la app, no del servidor IMAP)
}

export type CampaignStatus = 'borrador' | 'activa' | 'pausada' | 'completada'

export interface CampaignEvent {
  label: string
  timestamp: string
}

export interface Campaign {
  id: string
  nombre: string
  nicho: string
  ciudad?: string
  idioma?: 'es' | 'en'
  estado: CampaignStatus
  totalLeads: number
  enviados: number
  respondieron: number
  conversion: number          // %
  valorGenerado: number       // USD
  templateId?: string
  createdAt?: string
  leadIds?: string[]
  scheduledAt?: string        // ISO; vacío = enviar ahora
  events?: CampaignEvent[]
}

export interface EmailTemplate {
  id: string
  nombre: string
  nicho?: string
  asunto: string
  cuerpo: string
  variante?: 'A' | 'B'
}

export interface WorkflowInfo {
  id: string
  name: string
  active: boolean
  description?: string
  updatedAt?: string
  lastExecution?: { status: 'success' | 'error' | 'running'; startedAt: string } | null
}

export interface ActivityEvent {
  id: string
  type: 'email' | 'whatsapp' | 'lead' | 'workflow' | 'pipeline' | 'meeting'
  title: string
  detail?: string
  timestamp: string
}

export interface Kpi {
  key: string
  label: string
  value: number
  format?: 'number' | 'currency' | 'percent'
  change?: number             // % vs mes anterior
  spark?: number[]
}

export interface NicheConfig {
  id: string
  nombre: string
  emoji: string
  color: string
}

export interface PipelineStage {
  id: LeadStatus
  label: string
  color: string
  probability: number         // 0-1 para forecast
}

export type WebLeadStatus = 'nuevo' | 'en_proceso' | 'respondido' | 'cerrado'
export type WebLeadPriority = 'baja' | 'media' | 'alta' | 'urgente'

/** Solicitud recibida desde el formulario de la web pública (hoja "web_leads"). */
export interface WebLead {
  id: string
  fechaHora: string
  nombre: string
  email: string
  empresa?: string
  telefono?: string
  asunto?: string
  mensaje: string
  pagina?: string
  url?: string
  referrer?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  /** Primera página de la visita (0061). */
  landing?: string
  /** Último artículo del blog que leyó antes de escribir (0061). */
  articulo?: string
  ip?: string
  userAgent?: string
  fuente: string
  formulario?: string
  estado: WebLeadStatus
  prioridad: WebLeadPriority
  etiquetas: string[]
  responsable?: string
  notasInternas?: string
  actualizado?: string
}

/**
 * Medio de contacto del toque. `reunion` es la presencial; la remota es
 * `videollamada`. Los cinco primeros son los originales de la 0013 y no se
 * renombran: hay filas históricas con esos valores. Los cuatro últimos llegan
 * con la 0020.
 */
export type FollowUpTipo =
  | 'llamada' | 'email' | 'whatsapp' | 'reunion' | 'otro'
  | 'videollamada' | 'linkedin' | 'instagram' | 'sms'
  | 'llamada_whatsapp'
export type FollowUpEstado = 'pendiente' | 'completado' | 'cancelado'
export type FollowUpResultado = 'positivo' | 'negativo' | 'sin_respuesta'
/**
 * Resultado fino de un contacto (0073). `resultado` es lo que cuentan las
 * métricas; esto dice qué pasó exactamente (buzón, «llámame luego»…).
 */
export type DetalleContacto =
  | 'enviado' | 'no_contesto' | 'buzon' | 'ocupado' | 'numero_equivocado'
  | 'interesado' | 'pidio_info' | 'llamar_luego' | 'no_interesa'
/**
 * Lo que Juan apunta al colgar (0074). Todo opcional: las opciones viven en
 * `lib/encuestaLlamada.ts` y pueden crecer sin migración.
 */
export interface EncuestaLlamada {
  animo?: number              // 1–5
  interes?: 'frio' | 'tibio' | 'caliente'
  tipoProyecto?: string
  estrategia?: string
  atendio?: string
  objecion?: string
  aprendizaje?: string
}

/** Urgencia derivada en SQL por la vista `follow_ups_agenda`. */
export type FollowUpUrgencia = 'vencido' | 'hoy' | 'proximo'

/**
 * Seguimiento (tabla `follow_ups`, migración 0013). Entidad propia, no un
 * campo del lead: un lead tiene VARIOS en su historial (secuencia de toques),
 * pero solo UNO pendiente a la vez (índice único en la BD).
 *
 * Distinto de `Tarea`: una Tarea es un to-do suelto del equipo; un FollowUp es
 * un toque comercial de la secuencia sobre un lead, con resultado registrado.
 */
export interface FollowUp {
  id: string
  leadId: string
  fechaProgramada: string     // YYYY-MM-DD
  tipo: FollowUpTipo
  nota?: string
  estado: FollowUpEstado
  resultado?: FollowUpResultado  // solo si estado = 'completado'
  orden: number               // nº de toque en la secuencia (1, 2, 3...)
  responsable?: string
  creadoEn?: string           // ISO
  completadoEn?: string       // ISO; solo si estado = 'completado'
  // --- Migración 0073 ---
  duracionSeg?: number
  numeroUsado?: string
  detalle?: DetalleContacto
  respondidoEn?: string
  // --- Migración 0074: encuesta al terminar la llamada ---
  encuesta?: EncuestaLlamada

  // --- Migración 0020 ---
  /** HH:MM. Opcional a propósito: "mañana, cuando pueda" es un toque válido. */
  hora?: string
  prioridad?: Priority
  /** Qué se busca del toque. Se escribe antes; `resultado` se rellena después. */
  resultadoEsperado?: string
  /** Notas privadas del equipo, distintas de `nota` (contexto del toque). */
  comentariosInternos?: string
}

/** Fila de la vista `follow_ups_agenda`: follow-up pendiente + datos del lead. */
export interface FollowUpAgendaItem extends FollowUp {
  estado: 'pendiente'
  leadEmpresa: string
  leadEstado: LeadStatus
  leadPrioridad?: Priority
  leadTelefono?: string
  leadEmail?: string
  leadWhatsapp?: string
  urgencia: FollowUpUrgencia
  diasVencido: number         // >0 si está vencido, 0 hoy, <0 si es futuro
}

export type TareaEstado = 'pendiente' | 'en_progreso' | 'hecha'
export type TareaTipo = 'seguimiento' | 'llamada' | 'email' | 'reunion' | 'whatsapp' | 'otro'
/** Bloque del tablero: prioritaria / secundaria / idea (migración 0015). */
export type TareaSeccion = 'prioritaria' | 'secundaria' | 'idea'

/** Tarea / seguimiento manual (hoja "tareas"). Nunca envía nada por sí sola. */
export interface Tarea {
  id: string
  titulo: string
  tipo: TareaTipo
  leadId?: string
  leadNombre?: string
  fechaVencimiento?: string
  estado: TareaEstado
  prioridad: WebLeadPriority
  seccion: TareaSeccion
  /** Meta a la que alimenta esta tarea, si está ligada a una (opcional). */
  goalId?: string
  responsable?: string
  /** Contexto libre de la tarea (columna `descripcion`, existe desde la 0001). */
  descripcion?: string
  notas?: string
  /** Instante en que pasó a hecha; lo sella la BD (migración 0017). */
  completadaEn?: string
  /** Referencias externas (documento, diseño, ticket). Migración 0021. */
  enlaces?: string[]
  /**
   * Duración ESTIMADA en minutos. Distinta del tiempo realmente dedicado, que
   * vive en `time_entries`: el tiempo mide, no puntúa. Migración 0021.
   */
  duracionMin?: number
  creado?: string
  actualizado?: string
}

// -------------------------------------------------------------
// METAS / HORARIO — módulo Tareas (migración 0015)
// -------------------------------------------------------------

export type GoalPeriodo = 'mes' | 'semana' | 'dia'
export type GoalTipo = 'contador' | 'toggle'

/**
 * Meta numérica con progreso, en cascada mes -> semana -> día.
 *
 * `valorActual` de una meta con hijas es SIEMPRE la suma de sus hijas (lo
 * garantiza un trigger en la BD): el avance se registra una sola vez, en la
 * meta diaria, y sube solo. Por eso la UI sólo ofrece +/− en metas hoja
 * (`tieneHijas === false`).
 */
export type MomentoDia = 'manana' | 'tarde' | 'noche'

export interface Goal {
  id: string
  nombre: string
  /** Contexto libre: qué cuenta como avance y por qué existe (migración 0017). */
  descripcion?: string
  periodo: GoalPeriodo
  parentId?: string
  tipo: GoalTipo
  target: number
  valorActual: number
  unidad?: string
  fechaInicio: string   // YYYY-MM-DD
  fechaFin: string      // YYYY-MM-DD
  responsable?: string
  orden: number
  /** Prioridad declarada del objetivo (migración 0022). */
  prioridad?: Priority
  /**
   * Estado declarativo (migración 0022). No lo deriva el progreso: sirve para
   * pausar o cancelar un objetivo sin borrarlo ni perder su historial.
   */
  estado: GoalEstado
  /**
   * Métrica del CRM que alimenta esta meta (migración 0028). Si está puesta,
   * la meta es AUTOMÁTICA: su progreso se deriva de las acciones reales dentro
   * del rango de la propia meta, y los +/− manuales dejan de aplicar.
   */
  metrica?: MetricaClave
  /**
   * Progreso derivado de `metrica`, resuelto en el servidor sobre las fechas
   * de esta meta. Sólo viene en metas automáticas; `valorProgreso()` es lo que
   * debe pintar la UI, nunca `valorActual` a secas.
   */
  valorDerivado?: number
  /** Horas que se calcula que llevará (metas libres, 0072). */
  horasEstimadas?: number
  /** En qué parte del día se piensa hacer (plan de hoy, 0075). */
  momento?: MomentoDia
  /** Derivado en el cliente: si tiene hijas, su valor no se edita a mano. */
  tieneHijas: boolean
  creado?: string
  actualizado?: string
}

/** Estado declarativo de una meta (migración 0022). */
export type GoalEstado = 'activa' | 'pausada' | 'completada' | 'cancelada'

/** Bloque de la plantilla de horario diario. */
export interface HorarioBloque {
  id: string
  titulo: string
  /** Qué se hace exactamente en el bloque; el título es sólo la etiqueta. */
  descripcion?: string
  horaInicio: string        // HH:MM
  horaFin: string           // HH:MM
  diasSemana: number[]      // ISO dow: 1 = lunes ... 7 = domingo
  /** Meta mensual que alimenta el bloque al completarlo (opcional). */
  goalId?: string
  aporte: number
  orden: number
  activo: boolean
}

/** Bloque del horario resuelto para un día concreto, con su estado. */
export interface HorarioBloqueDia extends HorarioBloque {
  completado: boolean
}

// -------------------------------------------------------------
// REGISTRO DE TIEMPO (migración 0016)
// -------------------------------------------------------------

/** Medida en vivo (`cronometro`) o escrita a mano después (`manual`). */
export type TimeEntryFuente = 'cronometro' | 'manual'

/**
 * Un tramo de tiempo trabajado. Mide, no puntúa: parar el cronómetro NO suma
 * a ninguna meta — para eso están los +/− de la meta diaria y los bloques del
 * horario. Esto responde a "¿en qué se me fue el día?".
 *
 * `fecha` es la jornada a la que se imputa y la pone el cliente: el servidor
 * está en UTC y un tramo de las 23:30 pertenece al día de quien lo trabajó.
 */
// -----------------------------------------------------------
// CALENDARIO — migración 0018
// -----------------------------------------------------------

export type EventoTipo = 'evento' | 'reunion' | 'recordatorio'
/** Incluye 'urgente', que `Priority` (de 0001) no tiene. */
export type EventoPrioridad = 'baja' | 'media' | 'alta' | 'urgente'
export type EventoEstado = 'pendiente' | 'confirmado' | 'hecho' | 'cancelado'

/**
 * Lo que vive en el calendario por derecho propio. Las tareas, las metas y
 * los bloques del horario NO son eventos: el calendario los lee de su tabla
 * de siempre y los pinta al lado (ver `ItemCalendario`).
 */
export interface Evento {
  id: string
  titulo: string
  descripcion?: string
  notas?: string
  tipo: EventoTipo
  estado: EventoEstado
  /** ISO timestamptz: un evento sí es un instante absoluto. */
  inicio: string
  fin: string
  todoElDia: boolean
  color?: string
  prioridad?: EventoPrioridad
  categoria?: string
  etiquetas: string[]
  enlace?: string
  ubicacion?: string
  goalId?: string
  taskId?: string
  leadId?: string
  responsable?: string
  /** Presente sólo si el evento vino de (o se subió a) Google Calendar. */
  googleEventId?: string
  /** Lo agendado desde la ficha del lead (0076). */
  accion?: EventoAccion
  /** Texto preparado del WhatsApp o del correo. */
  mensaje?: string
  /** Minutos de antelación del aviso por Telegram. */
  avisoMin?: number
  creado: string
  actualizado: string
}

export type EventoAccion = 'llamada' | 'whatsapp' | 'correo' | 'otro'

export interface TimeEntry {
  id: string
  descripcion: string
  fecha: string             // YYYY-MM-DD
  inicio: string            // ISO timestamptz
  /** Ausente mientras el cronómetro corre. */
  fin?: string
  /** Ausente mientras el cronómetro corre; la calcula la BD, nunca el cliente. */
  duracionSeg?: number
  fuente: TimeEntryFuente
  goalId?: string
  bloqueId?: string
  taskId?: string
  responsable?: string
  notas?: string
  /**
   * Tipo de trabajo (reuniones, desarrollo, ventas...). Agrupa el tiempo, y es
   * una pregunta distinta de `goalId` («¿para qué objetivo?») y de
   * `descripcion` («¿qué cosa concreta?»). Migración 0019.
   */
  categoria?: string
}

/**
 * Fila de `v_tiempo_diario`: el tiempo ya agregado por día, responsable y
 * meta. Lo agrega la BD para que el dashboard de Métricas no se traiga miles
 * de tramos sueltos. Sólo cuenta tiempo cerrado.
 */
export interface TiempoDiario {
  fecha: string
  responsable?: string
  goalId?: string
  goalNombre?: string
  entradas: number
  segundos: number
}

export type ContactType = 'principal' | 'ventas' | 'soporte' | 'facturacion' | 'personal' | 'otro'

/** Contacto = fila de la hoja "contactos" (varios contactos por lead) */
export interface Contact {
  id: string           // ID Contacto
  leadId: string        // ID Lead
  nombre: string
  cargo?: string
  email?: string
  telefono?: string
  tipo: ContactType
  notas?: string
  creado?: string       // Fecha creacion
}

/** Nota = fila de la hoja "notas" (historial de notas por lead) */
export interface Note {
  id: string           // ID Nota
  leadId: string        // ID Lead
  autor: string
  texto: string
  creado: string        // Fecha creacion
  editado?: string       // Fecha edicion
  fueEditado: boolean
}

export type TrashModule = 'lead' | 'pipeline' | 'campaign' | 'tarea' | 'web_lead'

/** Registro eliminado (soft-delete) pendiente de purga, mostrado en la Papelera. */
export interface TrashItem {
  /** id compuesto único (módulo + id real), para usarlo como key de lista. */
  key: string
  module: TrashModule
  id: string
  label: string
  detail?: string
  eliminadoEn?: string
  eliminadoPor?: string
}


// -------------------------------------------------------------
// MÉTRICAS DE PRODUCTIVIDAD COMERCIAL (migración 0028)
// -------------------------------------------------------------

/**
 * Claves de `metrica_valor()` en Postgres. Son las únicas que el CRM sabe
 * medir, y la lista vive aquí sólo como espejo tipado: la DEFINICIÓN de cada
 * una (qué filas cuenta, con qué fecha) está en SQL y en ningún otro sitio.
 *
 * Todas son de PERIODO: "qué pasó entre estas dos fechas". Lo que se puede
 * contar ahora mismo (cuántos leads hay sin contactar) es una pregunta
 * distinta y vive en `SituacionCrm`.
 */
export type MetricaClave =
  | 'leads_encontrados'
  | 'leads_contactados'
  | 'contactos_realizados'
  | 'touch_1' | 'touch_2' | 'touch_3' | 'touch_4' | 'touch_5'
  // Llamadas y mensajes (0075): para que «20 llamadas» se cuente solo.
  | 'llamadas_realizadas' | 'llamadas_contestadas' | 'minutos_llamada' | 'mensajes_enviados'
  // Actividad por canal (0038). Cuentan toques, no leads: al mismo lead se le
  // puede escribir por los dos canales y cada envío cuenta en el suyo.
  | 'contactos_whatsapp'
  | 'contactos_email'
  | 'respuestas_whatsapp'
  | 'respuestas_email'
  | 'respuestas_recibidas'
  | 'leads_respondieron'
  | 'reuniones_agendadas'
  | 'propuestas_enviadas'
  | 'leads_ganados'
  | 'leads_perdidos'
  | 'valor_ganado'
  | 'tiempo_prospeccion_min'
  | 'tareas_completadas'

/** Lo que ocurrió en el periodo consultado. */
export type MetricasPeriodo = Record<MetricaClave, number> & {
  /** Días de media entre dos toques consecutivos del mismo lead. */
  dias_entre_contactos: number
}

/** Cómo está la cartera AHORA. No depende del rango de fechas. */
export interface SituacionCrm {
  total_activos: number
  sin_contactar: number
  en_curso: number
  interesados: number
  reunion: number
  propuesta: number
  negociacion: number
  seg_pendientes: number
  seg_hoy: number
  seg_atrasados: number
  sin_proximo: number
}

/** Porcentajes ya calculados en SQL, para que dos pantallas no puedan discrepar. */
export interface RatiosCrm {
  tasa_respuesta: number
  tasa_conversion: number
  toques_por_lead: number
  /**
   * Respuestas por canal sobre los envíos DE ESE canal (0038). Dividir entre
   * el total de toques daría dos porcentajes que no se pueden comparar entre
   * sí, que es justo la comparación que interesa.
   */
  tasa_respuesta_whatsapp: number
  tasa_respuesta_email: number
}

/** Respuesta completa del RPC `metricas_crm`. */
export interface MetricasCrm {
  desde: string
  hasta: string
  periodo: MetricasPeriodo
  situacion: SituacionCrm
  ratios: RatiosCrm
}

// ---------------------------------------------------------------
// Proyectos (migración 0064): lo que pasa después de «Cerrado ganado»
// ---------------------------------------------------------------
export type EtapaProyecto =
  | 'por_arrancar' | 'recopilando' | 'diseno' | 'revision'
  | 'desarrollo' | 'pruebas' | 'entregado' | 'mantenimiento'

/** Lo que se pide al cliente: pendiente → pedido → recibido. */
export type EstadoRecopilacion = 'pendiente' | 'pedido' | 'recibido'

export interface ItemRecopilacion {
  id: string
  label: string
  estado: EstadoRecopilacion
}

/** Un acceso que hace falta (dominio, hosting…). Nunca la contraseña: solo dónde está. */
export interface AccesoProyecto extends ItemRecopilacion {
  donde: string
}

export interface ReferenciaProyecto {
  url: string
  nota: string
}

export interface EnlacesProyecto {
  diseno?: string
  desarrollo?: string
  produccion?: string
  repositorio?: string
  carpeta?: string
}

export interface ProyectoPago {
  id: string
  proyectoId: string
  concepto: string
  monto: number
  fechaPrevista?: string
  cobradoEn?: string
  metodo?: string
  orden: number
}

export interface Proyecto {
  id: string
  leadId?: string
  nombre: string
  etapa: EtapaProyecto
  enPausa: boolean
  etapaDesde: string
  tipo?: string
  plataforma?: string
  numPaginas?: number
  paginas: string[]
  funcionalidades: string[]
  alcance?: string
  fueraAlcance?: string
  rondasIncluidas: number
  rondasUsadas: number
  precio?: number
  moneda: string
  fechaInicio?: string
  fechaEntregaPrevista?: string
  fechaEntregado?: string
  checklist: ItemRecopilacion[]
  accesos: AccesoProyecto[]
  enlaces: EnlacesProyecto
  referencias: ReferenciaProyecto[]
  notas?: string
  responsable?: string
  /** Respuestas del formulario del cliente (Markdown), guardadas al cerrar la recopilación (0081). */
  formularioResumen?: string
  formularioCerradoEn?: string
  creadoEn: string
  actualizadoEn: string
  pagos: ProyectoPago[]
}

// ---------------------------------------------------------------
// Embudo por canal, origen y contratos (RPC `metricas_embudo`, 0065)
// ---------------------------------------------------------------
export interface EmbudoCanal {
  canal: FollowUpTipo
  /** Toques enviados por este canal en el periodo. */
  toques: number
  leads: number
  /** Toques de este canal que obtuvieron respuesta. */
  respuestas: number
  positivas: number
  /** Leads cuya PRIMERA respuesta llegó por este canal (en el periodo). */
  abrieron: number
  reuniones: number
  ganados: number
  /** Suma sin mirar moneda (0065). Usar `valor_mon`. */
  valor: number
  /** Dinero por moneda (0068). */
  valor_mon?: Record<string, number>
}

export interface EmbudoOrigen {
  origen: LeadOrigen | 'sin_dato'
  leads: number
  contactados: number
  respondieron: number
  reuniones: number
  ganados: number
  /** Suma sin mirar moneda (0065). Usar `valor_mon`. */
  valor: number
  /** Dinero por moneda (0068). */
  valor_mon?: Record<string, number>
}

export interface EmbudoContratos {
  ganados: number
  valor_total: number
  ticket_medio: number
  dias_ciclo: number
  cobrado: number
  pendiente: number
  /** Lo mismo por moneda (0068): los campos de arriba suman monedas distintas. */
  valor_total_mon?: Record<string, number>
  ticket_medio_mon?: Record<string, number>
  cobrado_mon?: Record<string, number>
  pendiente_mon?: Record<string, number>
  perdidos: number
  motivos_perdida: { motivo: string; n: number }[]
}

export interface MetricasEmbudo {
  desde: string
  hasta: string
  por_canal: EmbudoCanal[]
  por_origen: EmbudoOrigen[]
  contratos: EmbudoContratos
}

/** RPC `metricas_ritmo` (0067): cuándo contactar y cuánto insistir. */
export interface MetricasRitmo {
  /** 1 = lunes … 7 = domingo. */
  por_dia: { dia: number; toques: number; respuestas: number }[]
  por_hora: { hora: number; toques: number; respuestas: number }[]
  /** Toque en que llegó la primera respuesta (6 = sexto o posterior). */
  por_toque: { toque: number; leads: number }[]
  tiempo_respuesta: { canal: FollowUpTipo; n: number; dias: number }[]
}
