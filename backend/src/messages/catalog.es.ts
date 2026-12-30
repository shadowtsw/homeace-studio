import type { Catalog } from "./catalog";

/** Spanish texts (machine-assisted, improvements welcome). Placeholders like `{path}` come from `data.params`. */
export const CATALOG_ES: Catalog = {
  OK: "Hecho.",
  CREATED: "Creado.",
  VALIDATION_FAILED: "La entrada no es válida.",
  NOT_FOUND: "No encontrado.",
  CONFLICT: "Esto entra en conflicto con el estado actual.",
  REQUEST_FAILED: "No se pudo procesar la solicitud.",
  PAYLOAD_TOO_LARGE: "Es demasiado grande para enviarlo.",
  INTERNAL_ERROR: "Se produjo un error inesperado.",
  HA_TIMEOUT:
    "Home Assistant no respondió a tiempo. Recarga para ver si ha funcionado de todos modos.",
  HA_UNREACHABLE: "Home Assistant no estuvo disponible por un momento. Vuelve a intentarlo.",
  HA_UNREACHABLE_SAVING:
    "Home Assistant no estuvo disponible por un momento. Puede que una parte ya esté guardada. Vuelve a guardar.",
  HA_ANSWER_TOO_LARGE:
    "La respuesta de Home Assistant es demasiado grande (más de {maxMb} MB), por eso HomeAce no abre este flujo. Edítalo directamente en Home Assistant.",
  HA_ANSWER_TOO_LARGE_GENERAL:
    "La respuesta de Home Assistant es demasiado grande (más de {maxMb} MB). HomeAce no la ha leído.",
  DEMO_LIMIT_REACHED:
    "Hasta aquí llega la demo: la casa de demostración está llena. Borra algo o reinicia la demo. La app real no tiene este límite.",
  DEMO_UNAVAILABLE: "No disponible en la demo.",
  AUTH_REQUIRED: "Inicia sesión con Home Assistant.",
  AUTH_KEY_MISSING: "Tu navegador no conservó la sesión. Vuelve a iniciar sesión.",
  AUTH_HA_UNREACHABLE:
    "No se puede contactar con Home Assistant para confirmar tu inicio de sesión. Inténtalo de nuevo en un momento.",
  ADMIN_ONLY: "HomeAce Studio es solo para administradores de Home Assistant.",
  ADMIN_CHECK_WAITING: "Home Assistant no responde en este momento.",
  HA_TOKEN_REFUSED:
    "Home Assistant ha rechazado el token de acceso de HomeAce (HA_TOKEN). Comprueba el token y reinicia HomeAce; hasta entonces no volverá a preguntar.",

  INVALID_VALUE: "Valor no válido.",
  IS_NOT_EMPTY: "No puede estar vacío.",
  IS_STRING: "Debe ser texto.",
  MIN_LENGTH: "El texto es demasiado corto.",
  MAX_LENGTH: "El texto es demasiado largo.",
  IS_IN: "Este valor no está permitido.",
  IS_OBJECT: "Estructura no válida.",
  IS_BOOLEAN: "Debe ser sí o no.",
  IS_ARRAY: "Debe ser una lista.",
  MATCHES: "No tiene el formato esperado.",

  ENTRY_NOT_FOUND: "Home Assistant no tiene ninguna entrada {entityId}.",
  ENTRY_RENAMED: "ID de entidad cambiado.",
  ENTRY_DUPLICATED: "Copia creada.",
  ENTRY_ID_INVALID:
    "“{entityId}” no sirve como ID de entidad: solo minúsculas, cifras y _, el mismo dominio que antes.",
  ENTRY_ID_TAKEN: "El ID de entidad “{entityId}” ya existe.",
  ENTRY_ID_CIRCLE:
    "El grupo “{name}” ya nombra {entityId} como miembro. Con este ID un grupo se contendría a sí mismo. Elige otro.",
  ENTRY_AREA_NEEDS_NAME:
    "En Home Assistant, un área propia necesita un nombre propio. Ponle un nombre a la entrada o asigna el área al dispositivo en Home Assistant.",
  ENTRY_AREA_NEEDS_NAME_REST_SAVED:
    "En Home Assistant, un área propia necesita un nombre propio. Ponle un nombre a la entrada o asigna el área al dispositivo en Home Assistant. Todo lo demás está guardado.",
  ENTRY_NAME_CHARACTERS:
    "El nombre contiene un carácter de control, como un tabulador, o medio carácter. Quítalo y guarda de nuevo.",
  ENTRY_FOLDER_CHARACTERS:
    "La carpeta “{name}” contiene un carácter de control, como un tabulador. Cámbiale el nombre primero.",
  ENTRY_UPDATE_REFUSED: "Home Assistant no lo ha aceptado: {reason}",
  ENTITY_NOT_FOUND: "Home Assistant no tiene la entidad {entityId}.",
  ENTITY_ID_MALFORMED:
    "La dirección no contiene ningún ID de entidad posible en Home Assistant: solo minúsculas, cifras y _ con un punto, 255 caracteres como máximo.",
  ENTITY_ENABLE_BLOCKED_DEVICE:
    "El dispositivo está desactivado. Mientras lo esté, la entidad también; activa primero el dispositivo en Home Assistant.",
  ENTITY_ENABLE_BLOCKED_INTEGRATION:
    "La integración está desactivada. Mientras lo esté, la entidad también; activa primero la integración en Home Assistant.",
  ENTITY_ENABLE_NO_EFFECT:
    "Home Assistant lo ha aceptado, pero la entidad sigue desactivada. Normalmente su dispositivo o su integración está desactivado.",
  ENTITY_DEVICE_CLASS_NOT_OFFERED: "Home Assistant no ofrece «{deviceClass}» para esta entidad.",
  ENTITY_UNIT_NOT_OFFERED: "Home Assistant no ofrece la unidad «{unit}» para esta entidad.",
  ENTITY_PRECISION_NOT_OFFERED: "Home Assistant no ofrece decimales para esta entidad.",
  ENTITY_NO_DEVICE: "Esta entidad no pertenece a ningún dispositivo.",
  ENTITY_DEVICE_AREA_SAVED: "Área del dispositivo cambiada.",
  ENTITIES_BULK_DONE: "Hecho.",
  ENTITY_DEVICE_AREA_MISSING: "Indica qué área debe ser (o ninguna).",
  ENTRY_NOT_IN_REGISTRY:
    "{entityId} viene de YAML sin unique_id y no se puede poner en una categoría.",
  ENTRY_MOVED: "Movido.",
  ENTRY_UPDATED: "Guardado.",
  ENTRY_NAMES_ALIGNED: "Nombres en los archivos igualados.",
  ENTRY_ACTION_DONE: "Hecho.",
  ENTRY_ACTION_UNSUPPORTED: "“{action}” no funciona para {entityId}.",
  ENTRY_ALREADY_RUNNING: "“{name}” ya se está ejecutando y no se ha vuelto a iniciar.",
  ENTRY_NOT_STARTED: "“{name}” no se ha iniciado. El motivo está en el registro de Home Assistant.",
  ENTRY_EXTRAS_SAVED: "Guardado.",

  CATEGORY_PATH_INVALID:
    "“{path}” no es un nombre de categoría válido. Ningún nivel puede estar vacío.",
  CATEGORY_NAME_TAKEN: "La categoría “{path}” ya existe.",
  CATEGORY_MOVE_INTO_ITSELF: "Una categoría no se puede mover dentro de sí misma.",
  CATEGORY_RENAMED: "Renombrado.",
  CLEANUP_APPLIED: "Categorías convertidas.",
  CLEANUP_IGNORED: "No se volverá a sugerir.",
  CLEANUP_RESTORED: "Las sugerencias ocultas han vuelto.",
  CLEANUP_DUPLICATE: "“{path}” aparece más de una vez en la lista.",

  AREA_CREATED: "Área creada.",
  AREA_UPDATED: "Área guardada.",
  AREA_DELETED: "Área eliminada.",
  AREA_NAME_TAKEN: "Ya existe un área “{name}”.",
  AREA_NOT_FOUND: "Home Assistant no tiene (o ya no tiene) esta área.",
  LABEL_CREATED: "Etiqueta creada.",
  LABEL_UPDATED: "Etiqueta guardada.",
  LABEL_DELETED: "Etiqueta eliminada.",
  LABEL_NAME_TAKEN: "La etiqueta “{name}” ya existe.",
  LABEL_NOT_FOUND: "Home Assistant no tiene (o ya no tiene) esta etiqueta.",
  TOO_MANY_LABELS: "Como máximo {max} etiquetas por entrada.",

  FOLDER_CREATED: "Carpeta creada.",
  FOLDER_DELETED: "Carpeta eliminada.",
  FOLDER_EXISTS: "La carpeta “{path}” ya existe.",
  FOLDER_NOT_FOUND: "No hay ninguna carpeta “{path}”.",
  FOLDER_ORDER_SAVED: "Orden guardado.",
  FOLDER_COLOR_SAVED: "Color guardado.",

  HELPER_CREATED: "Ayudante creado.",
  HELPER_SETTINGS_INVALID: "El ajuste “{field}” no es válido.",
  HELPER_NOT_EDITABLE:
    "{entityId} todavía no se puede configurar aquí. Los ayudantes de este tipo llegarán más adelante; hasta entonces, en Home Assistant.",
  HELPER_SETTINGS_SAVED: "Ajustes guardados en Home Assistant.",
  HELPER_VALUE_SET: "Valor establecido.",
  HELPER_VALUE_INVALID: "El ayudante no acepta este valor. No se ha cambiado nada.",
  HELPER_VALUE_NOT_NOW: "Ahora mismo no es posible con este ayudante. No se ha cambiado nada.",
  HELPER_VALUE_NOT_TAKEN:
    "Home Assistant no ha aceptado el valor. ¿Coincide con el patrón del ayudante?",
  HELPER_VALUE_REFUSED: "Home Assistant no lo ha aceptado. No se ha cambiado nada.",
  HELPER_VALUE_UNAVAILABLE:
    "Home Assistant no tiene ahora ningún valor para {entityId}. No se ha cambiado nada.",
  GROUP_KIND_UNKNOWN: "Home Assistant no ofrece aquí este tipo de grupo: {kind}.",
  GROUP_MEMBER_KIND: "{member} no encaja en este tipo de grupo.",
  GROUP_MEMBER_MISSING: "{member} no existe en Home Assistant.",
  GROUP_TOO_MANY_MEMBERS: "Un grupo puede tener aquí como máximo {max} miembros.",
  GROUP_ONLY_IN_HA:
    "HomeAce Studio todavía no conoce el ajuste “{field}”. Configura este grupo en Home Assistant.",
  GROUP_REFUSED: "Home Assistant no aceptó el grupo. No se ha cambiado nada.",
  GROUP_CONTAINS_ITSELF: "El grupo se contendría a sí mismo: {path}.",
  GROUP_UNCHECKABLE:
    "El grupo {group} no se puede leer ahora mismo. Sin él no se puede comprobar si el grupo se contiene a sí mismo, así que no se ha guardado nada.",
  SWITCH_AS_NOT_A_SWITCH:
    "{entityId} no es un interruptor activado en Home Assistant. Solo los interruptores pueden mostrarse de otra forma.",
  SWITCH_AS_ALREADY: "{entityId} ya aparece como {helper}. Elimina primero ese ayudante.",
  SWITCH_AS_KIND_UNKNOWN: "Home Assistant no ofrece este tipo aquí: {kind}.",
  SWITCH_AS_NO_INVERT: "Home Assistant solo invierte el estado en persiana, cerradura y válvula.",
  SWITCH_AS_REFUSED: "Home Assistant no creó el ayudante. No se ha cambiado nada.",
  TEMPLATE_KIND_UNKNOWN: "HomeAce Studio no crea este tipo de ayudante de plantilla: {kind}.",
  TEMPLATE_ONLY_IN_HA:
    "HomeAce Studio todavía no conoce el ajuste “{field}”. Configura este ayudante de plantilla en Home Assistant.",
  TEMPLATE_SETTING_LOCKED:
    "Esta versión de Home Assistant no permite cambiar el ajuste “{field}” después de crear el ayudante. No se ha cambiado nada.",
  TEMPLATE_REFUSED: "Home Assistant no aceptó el ayudante de plantilla. No se ha cambiado nada.",
  SCHEDULE_SHAPE: "El plan semanal no tiene la forma esperada. No se ha cambiado nada.",
  SCHEDULE_TIME:
    "Una hora del plan semanal no es válida: Desde debe ser antes de Hasta, 24:00 solo como final. No se ha cambiado nada.",
  SCHEDULE_OVERLAP: "Dos bloques del mismo día se solapan. No se ha cambiado nada.",
  SCHEDULE_TOO_MANY:
    "Demasiados bloques en un día (como máximo {maxBlocks}) o valores adicionales en un bloque (como máximo {maxData}). No se ha cambiado nada.",
  SCHEDULE_EXTRA_INVALID:
    "El valor adicional «{key}» no sirve así: nombre solo con a–z, 0–9 y _ (como máximo 50 caracteres, ni next_event, editable, friendly_name, icon), valor texto (como máximo 255 caracteres), número o sí/no. No se ha cambiado nada.",
  SCENE_SAVED: "Escena guardada en Home Assistant.",
  SCENE_NOT_EDITABLE:
    "{entityId} no se puede editar aquí: la escena no está en scenes.yaml (p. ej. viene de un paquete).",
  SCENE_PREVIEW_SHOWN: "Los dispositivos muestran ahora la escena.",
  SCENE_RESTORED: "Los dispositivos vuelven a estar como antes.",
  SCENE_TOO_MANY_DEVICES:
    "En HomeAce Studio una escena puede tener como máximo {max} dispositivos. Edita las escenas más grandes en Home Assistant.",
  SCENE_VALUES_INVALID:
    "La escena contiene dispositivos o valores que Home Assistant no puede aceptar. No se aplicó nada.",
  SCENE_HIDDEN_VALUE_LOST:
    "HomeAce Studio se reinició y ya no conoce el valor oculto de {entityId}. No se aplicó nada; recarga la página y vuelve a cambiar la escena.",
  SCENE_HIDDEN_VALUE_OPEN:
    "El valor de {entityId} está oculto y esta página ya no lo conoce. No se aplicó nada; recarga la página y vuelve a cambiar la escena.",
  HELPER_DELETED: "Ayudante eliminado.",
  FLOW_UNSUPPORTED:
    "{entityId} no tiene flujo. Solo las automatizaciones y los scripts tienen uno.",
  FLOW_SAVED: "Flujo guardado en Home Assistant.",
  FLOW_CHANGED_IN_HA:
    "{entityId} se ha cambiado mientras tanto en Home Assistant. No se ha guardado nada; guardar de nuevo lo sobrescribe.",
  ENTRY_HANDED_ON:
    "Este ID de entidad ya pertenece a otra entrada en Home Assistant. No se ha guardado nada.",
  ENTRY_HANDED_ON_CHANGE:
    "Este ID de entidad ya pertenece a otra entrada en Home Assistant. No se ha cambiado nada.",
  ENTRY_HANDED_ON_DELETE:
    "Este ID de entidad ya pertenece a otra entrada en Home Assistant. No se ha eliminado nada.",
  ENTRY_HANDED_ON_MOVE:
    "Este ID de entidad ya pertenece a otra entrada en Home Assistant. No se ha movido nada.",
  ENTRY_HANDED_ON_DUPLICATE:
    "Este ID de entidad ya pertenece a otra entrada en Home Assistant. No se ha duplicado nada.",
  ENTRY_HANDED_ON_RUN:
    "Este ID de entidad ya pertenece a otra entrada en Home Assistant. No se ha ejecutado nada.",
  ENTRY_HANDED_ON_SWITCH:
    "Este ID de entidad ya pertenece a otra entrada en Home Assistant. No se ha encendido ni apagado nada.",
  ENTRY_HANDED_ON_RESTORE:
    "Este ID de entidad ya pertenece a otra entrada en Home Assistant. No se ha restaurado nada.",
  ENTRY_HANDED_ON_CREATE:
    "Este ID de entidad ya pertenece a otra entrada en Home Assistant. No se ha creado nada.",
  FLOW_GONE: "{entityId} ya no existe en Home Assistant.",
  FLOW_DISABLED_ELSEWHERE:
    "{entityId} está desactivado en Home Assistant y no está en automations.yaml ni en scripts.yaml. HomeAce solo puede leerlo cuando esté activado.",
  FLOW_NOT_EDITABLE:
    "{entityId} no se puede editar ni eliminar aquí. Home Assistant no lo guarda en automations.yaml ni en scripts.yaml (p. ej. viene de un paquete o de un blueprint).",
  NUMBER_NOT_EXACT:
    "Esta entrada contiene un número muy grande sin comillas. HomeAce Studio solo podría guardarlo redondeado, por eso deja la entrada sin cambios. Ponlo entre comillas en el archivo YAML de Home Assistant.",
  FLOW_INVALID: "Home Assistant rechazó el flujo: {reason}",
  FLOW_CREATED: "Creado en Home Assistant.",
  TRACES_KEPT: "Home Assistant guarda ahora las últimas {count} ejecuciones.",
  VERSIONS_UNSUPPORTED:
    "{entityId} no tiene versiones: solo se guardan las automatizaciones, scripts y escenas que HomeAce Studio puede editar.",
  VERSION_NOT_FOUND: "Esta versión ya no existe.",
  VERSION_NAMES_FULL: "Ya hay {max} versiones con nombre. Quita primero el nombre de otra.",
  VERSION_SAVED: "Guardado.",
  VERSION_RESTORED: "Recuperado. El estado anterior se queda en las versiones.",
  VERSION_CLOSED: "Cerrado. El siguiente cambio empieza una versión nueva.",
  VERSION_WOULD_DROP:
    "Esta versión es más antigua que las últimas {max} y se borraría. Eso solo ocurre si lo confirmas.",
  BATTERY_SETTINGS_SAVED: "Guardado. La vista de baterías usa los nuevos ajustes.",
  BATTERY_TYPE_SAVED: "Tipo de batería guardado.",
  BATTERY_WATCH_SAVED: "Guardado.",
  BATTERY_DEVICE_NOT_FOUND: "Este dispositivo no tiene batería o ya no existe.",
  BATTERY_NOTIFY_CREATED: "Automatización creada. También funciona sin HomeAce.",
  BATTERY_NOTIFY_INVALID: "Estos ajustes no encajan. Revísalos de nuevo.",
  BATTERY_NOTIFY_TARGET_UNKNOWN: "Home Assistant no ofrece ahora esta forma de enviar mensajes.",
  BATTERY_NOTIFY_TARGETS_SAVED:
    "Los destinos están guardados. En la automatización solo ha cambiado a quién llegan los mensajes.",
  BATTERY_NOTIFY_MISSING: "El aviso de batería ya no existe. Vuelve a configurarlo.",
  TRASH_RESTORED: "{name} ha vuelto, creado de nuevo en Home Assistant.",
  TRASH_NOT_KEPT:
    "No se ha borrado: HomeAce no pudo guardar una copia para “Borrados hace poco”. No se ha cambiado nada. Si debe irse de todos modos, bórralo directamente en Home Assistant.",
  TRASH_NOT_FOUND: "Esto ya no está en la papelera.",
  FLOW_DELETED: "Eliminado en Home Assistant.",

  MCP_SAVED: "Guardado.",
  MCP_TOKEN_RENEWED: "Nuevo token creado. El anterior ya no funciona.",
  AI_PLAN_APPLIED: "Plan aplicado.",
  AI_PLAN_REJECTED: "Plan rechazado.",
  AI_PLAN_NOT_FOUND: "Este plan ya no existe.",
  AI_PLAN_CLOSED: "Este plan ya se decidió.",
  AI_OPERATION_FAILED: "Este paso no funcionó en Home Assistant.",

  CHECKUP_IGNORED: "No se volverá a informar.",
  CHECKUP_RESTORED: "Los hallazgos ocultos han vuelto.",
  ENTITY_SORTING_SAVED: "Guardado.",
  ENTITY_SORTING_MOVED: "Clasificado.",
  ENTITY_SORTING_UNDONE: "Deshecho.",
  ENTITY_SORTING_RUN_NOT_FOUND: "Esta pasada ya no se puede deshacer.",
  PREFERENCES_NO_USER:
    "Los ajustes por usuario solo existen si HomeAce Studio se abre desde Home Assistant.",
  PREFERENCE_INVALID: "El ajuste “{name}” no tiene un valor válido.",
  THEMES_NO_USER:
    "Los temas propios pertenecen a un usuario de Home Assistant; sin iniciar sesión se quedan en el navegador.",
  THEME_INVALID: "No es un tema válido.",
  THEME_LIMIT_REACHED: "Como máximo {count} temas propios. Borra uno para añadir otro nuevo.",
  THEME_NOT_FOUND: "Este tema ya no existe.",
  BLUEPRINT_NOT_FOUND: "Home Assistant no tiene (ya) este blueprint.",
  BLUEPRINT_REFUSED: "HomeAce no acepta este blueprint.",
  BLUEPRINT_BUSY:
    "Ahora mismo se están comprobando otros blueprints. Vuelve a intentarlo en un momento.",
  BLUEPRINT_PATH_INVALID: "“{path}” no sirve como nombre de archivo.",
  BLUEPRINT_EXISTS: "“{path}” ya existe.",
  BLUEPRINT_INVALID: "Home Assistant no acepta este blueprint: {reason}",
  BLUEPRINT_IN_USE: "“{path}” todavía está en uso y no se puede eliminar.",
  BLUEPRINT_SAVED: "Blueprint guardado.",
  BLUEPRINT_DELETED: "Blueprint eliminado.",
  BLUEPRINT_COPY_RESTORED: "Archivo creado de nuevo.",
  BLUEPRINT_VALUES_INVALID: "El valor de “{input}” no sirve así.",
  BLUEPRINT_VALUES_MISSING: "Todavía faltan valores que este blueprint necesita.",
  BLUEPRINT_NEEDS_NEWER_HA:
    "Necesita un Home Assistant más reciente. El blueprint indica Home Assistant {minVersion} como versión mínima, la tuya es {haVersion}. «Crear en HA» solo funcionará después de una actualización.",
  BLUEPRINT_NOT_USED: "“{entityId}” no está hecho a partir de un blueprint.",
  BLUEPRINT_VALUES_SAVED: "Valores guardados.",
  BLUEPRINT_VERSION_INVALID: "No se puede cambiar a la versión {number}.",
  BLUEPRINT_VERSIONS_BROKEN:
    "El archivo de versiones de este blueprint está dañado ({file}). El blueprint y sus automatizaciones siguen funcionando; solo se podrá guardar o eliminar cuando empieces de nuevo el historial en la pestaña «Versiones».",
  BLUEPRINT_VERSIONS_RESTARTED:
    "Historial de versiones empezado de nuevo. El archivo dañado se guarda al lado.",
  BLUEPRINT_VERSION_SAVED: "Nueva versión guardada.",
  BLUEPRINT_MOVED: "Cambiado.",
  BLUEPRINT_ADOPTED: "Cambiado.",
  BLUEPRINT_ADOPT_DIFFERS:
    "Con el blueprint, “{entityId}” funcionaría de otra forma que ahora. Confírmalo expresamente.",
  BLUEPRINT_ALREADY_USED: "“{entityId}” ya funciona desde un blueprint.",
  BLUEPRINT_ADOPT_NOT_ORIGIN:
    "“{entityId}” no puede pasar a este blueprint: solo puede hacerlo la automatización a partir de la cual se creó.",
  BLUEPRINT_VERSIONS_DROP_CHANGED:
    "Al guardar ahora se eliminarían otras versiones de las anunciadas ({numbers}). No se ha guardado nada; revísalo y guarda de nuevo.",
  BLUEPRINT_GOES_ALONG_MISSING:
    "“{entityId}” ahora funciona con este blueprint y con la nueva versión no tendría valor para {names}, así que quedaría parada. No se ha guardado nada; revísalo y guarda de nuevo.",
  BLUEPRINT_OUTSIDE_UNREADABLE:
    "El archivo de este blueprint se cambió fuera de HomeAce y ya no se puede leer. No se ha guardado nada; revísalo de nuevo: guardar lo sobrescribe.",
  BLUEPRINT_ON_OTHER_VERSION:
    "“{entityId}” ahora funciona con otra versión de este blueprint, por ejemplo tras guardar en otra ventana. No se ha guardado nada; revísalo y guarda de nuevo.",
  BLUEPRINT_UNFINISHED:
    "Un paso del flujo aún no está rellenado ({step}). Home Assistant no cargaría ninguna automatización con él. No se ha guardado nada.",
  BLUEPRINT_VERSION_UNFINISHED:
    "Un paso del blueprint “{name}” aún no está rellenado ({step}). Hasta entonces, Home Assistant no carga nada creado a partir de él. Rellénalo en el blueprint y guárdalo.",
  BLUEPRINT_FOREIGN_UNFINISHED:
    "Un paso del blueprint “{name}” aún no está rellenado ({step}). Hasta entonces, Home Assistant no carga nada creado a partir de él. Viene de fuera y no se puede cambiar en HomeAce: trae una versión terminada de donde procede y sustituye la anterior por ella (“Traer blueprint”).",
  BLUEPRINT_VALUE_FIXED_ONLY:
    "“{name}” necesita aquí un valor fijo: un desencadenante del blueprint lo lee, y ahí Home Assistant no calcula ningún ayudante ni ninguna fórmula. No se ha guardado nada.",
  BLUEPRINT_RUN_MAX_INVALID:
    "“{name}” fija el número máximo de ejecuciones en {value}. Home Assistant exige un número entero de 2 o más y así no lo ejecuta. No se ha guardado nada.",
  BLUEPRINT_RUN_MODE_INVALID:
    "“{name}” fija el modo en “{value}”. Home Assistant solo conoce single, restart, queued y parallel y así no lo ejecuta. No se ha guardado nada.",
  BLUEPRINT_RUN_MAX_EXCEEDED_INVALID:
    "“{name}” fija el aviso por demasiadas ejecuciones (max_exceeded) en “{value}”. Home Assistant solo conoce silent, critical, fatal, error, warning, warn, info, debug y notset y así no lo ejecuta. No se ha guardado nada.",
  BLUEPRINT_TRACE_INVALID:
    "“{name}” da “{value}” en las ejecuciones guardadas (trace). Home Assistant solo admite ahí stored_traces, un número entero desde 0, y así no lo ejecuta. No se ha guardado nada.",
  BLUEPRINT_INITIAL_STATE_INVALID:
    "“{name}” fija el estado al arrancar Home Assistant (initial_state) en “{value}”. Home Assistant pide activado o desactivado (true/false, on/off, yes/no, 1/0) y así no lo ejecuta. No se ha guardado nada.",
  BLUEPRINT_ICON_INVALID:
    "“{name}” fija el icono (icon) en “{value}”. Home Assistant pide la forma prefijo:nombre sin espacios, como mdi:home, y así no lo ejecuta. No se ha guardado nada.",
  BLUEPRINT_FIELDS_INVALID:
    "“{name}” da “{value}” en los campos del script (fields). Home Assistant solo admite por campo name, description, example, default, advanced, required y un selector de un solo tipo, y así no lo ejecuta. No se ha guardado nada.",
  BLUEPRINT_TRIGGER_NAME_UNKNOWN:
    "Un desencadenante lee “{name}” ({step}). Home Assistant no lo conoce al desencadenarse, así que no arrancaría ninguna automatización de este blueprint. No se ha guardado nada.",
  BLUEPRINT_REPLACE_STILL:
    "Con la nueva versión, {entityId} quedaría parada, y el diálogo no lo dijo. No se ha reemplazado nada. Vuelve a abrir “Reemplazar el actual …”, entonces lo dirá.",
  BLUEPRINT_NOT_CHECKED:
    "Home Assistant no ha respondido, así que no se pudo comprobar si las automatizaciones funcionan con la nueva versión. No se ha guardado nada; inténtalo de nuevo en un momento.",
  BLUEPRINT_GOES_ALONG_REFUSED:
    "Con la nueva versión, “{entityId}” dejaría de funcionar. Home Assistant la rechaza: {reason}. No se ha guardado nada; revísalo y guarda de nuevo.",
  BLUEPRINT_CANNOT_STAY:
    "“{entityId}” no puede quedarse en la versión actual. Home Assistant la rechaza ahí: {reason}. No se ha guardado nada; revísalo y guarda de nuevo.",
  BLUEPRINT_SWITCH_REFUSED:
    "Home Assistant no acepta “{entityId}” en la copia de la versión anterior: {reason}. La nueva versión no se ha guardado, todo sigue como antes.",
  HELPER_NOT_DELETABLE:
    "{entityId} no se puede eliminar aquí. Por ahora, elimina los ayudantes de plantilla y de grupo en Home Assistant.",
};
