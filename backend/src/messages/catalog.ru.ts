import type { Catalog } from "./catalog";

/** Russian texts. Placeholders like `{path}` are filled from `data.params`. */
export const CATALOG_RU: Catalog = {
  OK: "Готово.",
  CREATED: "Создано.",
  VALIDATION_FAILED: "Недопустимые данные.",
  NOT_FOUND: "Не найдено.",
  CONFLICT: "Это противоречит текущему состоянию.",
  REQUEST_FAILED: "Не удалось обработать запрос.",
  PAYLOAD_TOO_LARGE: "Это слишком большой объём для отправки.",
  INTERNAL_ERROR: "Произошла непредвиденная ошибка.",
  HA_TIMEOUT:
    "Home Assistant не ответил вовремя. Перезагрузите, чтобы увидеть, получилось ли всё же.",
  HA_UNREACHABLE: "Home Assistant был ненадолго недоступен. Попробуйте ещё раз.",
  HA_UNREACHABLE_SAVING:
    "Home Assistant был ненадолго недоступен. Возможно, часть уже сохранена. Сохраните ещё раз.",
  HA_ANSWER_TOO_LARGE:
    "Ответ Home Assistant слишком большой (больше {maxMb} МБ), поэтому HomeAce не открывает эту логику. Измените её прямо в Home Assistant.",
  HA_ANSWER_TOO_LARGE_GENERAL:
    "Ответ Home Assistant слишком большой (больше {maxMb} МБ). HomeAce не стал его читать.",
  DEMO_LIMIT_REACHED:
    "Здесь демо заканчивается: демо-дом заполнен. Удалите что-нибудь или перезапустите демо. У настоящего приложения такого ограничения нет.",
  DEMO_UNAVAILABLE: "Недоступно в демо.",
  AUTH_REQUIRED: "Войдите через Home Assistant.",
  AUTH_KEY_MISSING: "Браузер не сохранил вход. Войдите заново.",
  AUTH_HA_UNREACHABLE:
    "Home Assistant сейчас недоступен для подтверждения входа. Попробуйте ещё раз через минуту.",
  ADMIN_ONLY: "HomeAce Studio доступен только администраторам Home Assistant.",
  ADMIN_CHECK_WAITING: "Home Assistant сейчас не отвечает.",
  HA_TOKEN_REFUSED:
    "Home Assistant отклонил токен доступа HomeAce (HA_TOKEN). Проверьте токен и перезапустите HomeAce; до этого HomeAce больше не спрашивает.",

  INVALID_VALUE: "Недопустимое значение.",
  IS_NOT_EMPTY: "Не может быть пустым.",
  IS_STRING: "Должно быть текстом.",
  MIN_LENGTH: "Слишком короткий текст.",
  MAX_LENGTH: "Слишком длинный текст.",
  IS_IN: "Такое значение не допускается.",
  IS_OBJECT: "Неверная структура.",
  IS_BOOLEAN: "Должно быть «да» или «нет».",
  IS_ARRAY: "Должно быть списком.",
  MATCHES: "Не соответствует ожидаемому формату.",

  ENTRY_NOT_FOUND: "В Home Assistant нет записи {entityId}.",
  ENTRY_RENAMED: "ID объекта изменён.",
  ENTRY_DUPLICATED: "Копия создана.",
  ENTRY_ID_INVALID:
    "«{entityId}» не подходит как ID объекта: только строчные латинские буквы, цифры и _, домен тот же, что и раньше.",
  ENTRY_ID_TAKEN: "ID объекта «{entityId}» уже есть.",
  ENTRY_ID_CIRCLE:
    "В группе «{name}» уже указан участник {entityId}. С этим ID группа содержала бы саму себя. Выберите другой.",
  ENTRY_AREA_NEEDS_NAME:
    "В Home Assistant своё пространство возможно только со своим названием. Дайте записи название или задайте пространство у устройства в Home Assistant.",
  ENTRY_AREA_NEEDS_NAME_REST_SAVED:
    "В Home Assistant своё пространство возможно только со своим названием. Дайте записи название или задайте пространство у устройства в Home Assistant. Остальное сохранено.",
  ENTRY_NAME_CHARACTERS:
    "Название содержит управляющий символ, например табуляцию, или половину символа. Удалите его и сохраните ещё раз.",
  ENTRY_FOLDER_CHARACTERS:
    "Папка «{name}» содержит управляющий символ, например табуляцию. Сначала переименуйте её.",
  ENTRY_UPDATE_REFUSED: "Home Assistant не принял это: {reason}",
  ENTITY_NOT_FOUND: "В Home Assistant нет объекта {entityId}.",
  ENTITY_ID_MALFORMED:
    "В адресе нет ID объекта, который может быть в Home Assistant: только строчные латинские буквы, цифры и _ с одной точкой, не больше 255 символов.",
  ENTITY_ENABLE_BLOCKED_DEVICE:
    "Устройство отключено. Пока оно выключено, объект тоже остаётся выключенным; сначала включите устройство в Home Assistant.",
  ENTITY_ENABLE_BLOCKED_INTEGRATION:
    "Интеграция отключена. Пока она выключена, объект тоже остаётся выключенным; сначала включите интеграцию в Home Assistant.",
  ENTITY_ENABLE_NO_EFFECT:
    "Home Assistant принял это, но объект по-прежнему отключён. Обычно выключено его устройство или интеграция.",
  ENTITY_DEVICE_CLASS_NOT_OFFERED:
    "Home Assistant не предлагает «{deviceClass}» для этого объекта.",
  ENTITY_UNIT_NOT_OFFERED: "Home Assistant не предлагает единицу «{unit}» для этого объекта.",
  ENTITY_PRECISION_NOT_OFFERED:
    "Home Assistant не предлагает знаки после запятой для этого объекта.",
  ENTITY_NO_DEVICE: "Этот объект не относится ни к одному устройству.",
  ENTITY_DEVICE_AREA_SAVED: "Пространство устройства изменено.",
  ENTITIES_BULK_DONE: "Готово.",
  ENTITY_DEVICE_AREA_MISSING: "Укажите, какое пространство нужно (или никакое).",
  ENTRY_NOT_IN_REGISTRY:
    "{entityId} задан в YAML без unique_id, поэтому его нельзя поместить в категорию.",
  ENTRY_MOVED: "Перемещено.",
  ENTRY_UPDATED: "Сохранено.",
  ENTRY_NAMES_ALIGNED: "Имена в файлах выровнены.",
  ENTRY_ACTION_DONE: "Готово.",
  ENTRY_ACTION_UNSUPPORTED: "«{action}» не работает для {entityId}.",
  ENTRY_ALREADY_RUNNING: "«{name}» уже выполняется, ещё раз запустить не удалось.",
  ENTRY_NOT_STARTED: "«{name}» запустить не удалось. Причина указана в журнале Home Assistant.",
  ENTRY_EXTRAS_SAVED: "Сохранено.",

  CATEGORY_PATH_INVALID:
    "«{path}» не подходит как название категории. Уровни не могут быть пустыми.",
  CATEGORY_NAME_TAKEN: "Категория «{path}» уже есть.",
  CATEGORY_MOVE_INTO_ITSELF: "Категорию нельзя переместить в саму себя.",
  CATEGORY_RENAMED: "Переименовано.",
  CLEANUP_APPLIED: "Категории преобразованы.",
  CLEANUP_IGNORED: "Больше не будет предлагаться.",
  CLEANUP_RESTORED: "Скрытые предложения снова показаны.",
  CLEANUP_DUPLICATE: "«{path}» встречается в списке больше одного раза.",

  AREA_CREATED: "Пространство создано.",
  AREA_UPDATED: "Пространство сохранено.",
  AREA_DELETED: "Пространство удалено.",
  AREA_NAME_TAKEN: "Пространство «{name}» уже есть.",
  AREA_NOT_FOUND: "В Home Assistant нет (больше) такого пространства.",
  LABEL_CREATED: "Метка создана.",
  LABEL_UPDATED: "Метка сохранена.",
  LABEL_DELETED: "Метка удалена.",
  LABEL_NAME_TAKEN: "Метка «{name}» уже существует.",
  LABEL_NOT_FOUND: "В Home Assistant нет (больше) такой метки.",
  TOO_MANY_LABELS: "Не более {max} меток на запись.",

  FOLDER_CREATED: "Папка создана.",
  FOLDER_DELETED: "Папка удалена.",
  FOLDER_EXISTS: "Папка «{path}» уже есть.",
  FOLDER_NOT_FOUND: "Папки «{path}» нет.",
  FOLDER_ORDER_SAVED: "Порядок сохранён.",
  FOLDER_COLOR_SAVED: "Цвет сохранён.",

  HELPER_CREATED: "Вспомогательный элемент создан.",
  HELPER_SETTINGS_INVALID: "Недопустимое значение настройки «{field}».",
  HELPER_NOT_EDITABLE:
    "{entityId} пока нельзя настроить здесь. Вспомогательные элементы этого вида появятся позже; до тех пор — в Home Assistant.",
  HELPER_SETTINGS_SAVED: "Настройки сохранены в Home Assistant.",
  HELPER_VALUE_SET: "Значение установлено.",
  HELPER_VALUE_INVALID: "Вспомогательный элемент не принимает это значение. Ничего не изменено.",
  HELPER_VALUE_NOT_NOW:
    "Сейчас для этого вспомогательного элемента это невозможно. Ничего не изменено.",
  HELPER_VALUE_NOT_TAKEN:
    "Home Assistant не принял значение. Соответствует ли оно шаблону вспомогательного элемента?",
  HELPER_VALUE_REFUSED: "Home Assistant этого не принял. Ничего не изменено.",
  HELPER_VALUE_UNAVAILABLE:
    "Сейчас в Home Assistant нет значения для {entityId}. Ничего не изменено.",
  GROUP_KIND_UNKNOWN: "Home Assistant не предлагает здесь такой тип группы: {kind}.",
  GROUP_MEMBER_KIND: "{member} не подходит для этого типа группы.",
  GROUP_MEMBER_MISSING: "{member} нет в Home Assistant.",
  GROUP_TOO_MANY_MEMBERS: "Здесь в группе может быть не более {max} участников.",
  GROUP_ONLY_IN_HA:
    "HomeAce Studio пока не знает настройку «{field}». Настройте эту группу в Home Assistant.",
  GROUP_REFUSED: "Home Assistant не принял группу. Ничего не изменено.",
  GROUP_CONTAINS_ITSELF: "Группа содержала бы саму себя: {path}.",
  GROUP_UNCHECKABLE:
    "Группу {group} сейчас не удаётся прочитать. Без неё нельзя проверить, не содержит ли группа саму себя, поэтому ничего не сохранено.",
  SWITCH_AS_NOT_A_SWITCH:
    "{entityId} не является включённым выключателем в Home Assistant. Иначе показывать можно только выключатели.",
  SWITCH_AS_ALREADY:
    "{entityId} уже показывается как {helper}. Сначала удалите этот вспомогательный элемент.",
  SWITCH_AS_KIND_UNKNOWN: "Этот тип Home Assistant здесь не предлагает: {kind}.",
  SWITCH_AS_NO_INVERT:
    "Home Assistant инвертирует состояние только для штор, жалюзи, ворот, замка и клапана.",
  SWITCH_AS_REFUSED: "Home Assistant не создал вспомогательный элемент. Ничего не изменено.",
  TEMPLATE_KIND_UNKNOWN: "HomeAce Studio не создаёт такой тип шаблонного помощника: {kind}.",
  TEMPLATE_ONLY_IN_HA:
    "HomeAce Studio пока не знает настройку «{field}». Настройте этот шаблонный помощник в Home Assistant.",
  TEMPLATE_SETTING_LOCKED:
    "Эта версия Home Assistant не позволяет менять настройку «{field}» после создания помощника. Ничего не изменено.",
  TEMPLATE_REFUSED: "Home Assistant не принял шаблонный помощник. Ничего не изменено.",
  SCHEDULE_SHAPE: "Недельный план имеет неожиданную форму. Ничего не изменено.",
  SCHEDULE_TIME:
    "Время в недельном плане недопустимо: «С» должно быть раньше «До», 24:00 — только как конец. Ничего не изменено.",
  SCHEDULE_OVERLAP: "Два блока в один день пересекаются. Ничего не изменено.",
  SCHEDULE_TOO_MANY:
    "Слишком много блоков в один день (не больше {maxBlocks}) или дополнительных значений у блока (не больше {maxData}). Ничего не изменено.",
  SCHEDULE_EXTRA_INVALID:
    "Дополнительное значение «{key}» так не подходит: имя только из a–z, 0–9 и _ (не больше 50 символов, не next_event, editable, friendly_name, icon), значение — текст (не больше 255 символов), число или да/нет. Ничего не изменено.",
  SCENE_SAVED: "Сцена сохранена в Home Assistant.",
  SCENE_NOT_EDITABLE:
    "{entityId} нельзя изменить здесь: сцены нет в scenes.yaml (например, она из пакета).",
  SCENE_PREVIEW_SHOWN: "Устройства сейчас показывают сцену.",
  SCENE_RESTORED: "Устройства вернулись в прежнее состояние.",
  SCENE_TOO_MANY_DEVICES:
    "В HomeAce Studio сцена может содержать не больше {max} устройств. Большие сцены редактируйте в Home Assistant.",
  SCENE_VALUES_INVALID:
    "В сцене есть устройства или значения, которые Home Assistant не может принять. Ничего не применено.",
  SCENE_HIDDEN_VALUE_LOST:
    "HomeAce Studio был перезапущен и больше не знает скрытое значение {entityId}. Ничего не применено; обновите страницу и измените сцену ещё раз.",
  SCENE_HIDDEN_VALUE_OPEN:
    "Значение {entityId} скрыто, эта страница его больше не знает. Ничего не применено; обновите страницу и измените сцену ещё раз.",
  HELPER_DELETED: "Вспомогательный элемент удалён.",
  FLOW_UNSUPPORTED: "У {entityId} нет логики. Она есть только у автоматизаций и скриптов.",
  FLOW_SAVED: "Логика сохранена в Home Assistant.",
  FLOW_CHANGED_IN_HA:
    "{entityId} тем временем изменили в Home Assistant. Ничего не сохранено; повторное сохранение перезапишет это.",
  ENTRY_HANDED_ON:
    "Этот ID объекта в Home Assistant теперь принадлежит другой записи. Ничего не сохранено.",
  ENTRY_HANDED_ON_CHANGE:
    "Этот ID объекта в Home Assistant теперь принадлежит другой записи. Ничего не изменено.",
  ENTRY_HANDED_ON_DELETE:
    "Этот ID объекта в Home Assistant теперь принадлежит другой записи. Ничего не удалено.",
  ENTRY_HANDED_ON_MOVE:
    "Этот ID объекта в Home Assistant теперь принадлежит другой записи. Ничего не перемещено.",
  ENTRY_HANDED_ON_DUPLICATE:
    "Этот ID объекта в Home Assistant теперь принадлежит другой записи. Ничего не скопировано.",
  ENTRY_HANDED_ON_RUN:
    "Этот ID объекта в Home Assistant теперь принадлежит другой записи. Ничего не запущено.",
  ENTRY_HANDED_ON_SWITCH:
    "Этот ID объекта в Home Assistant теперь принадлежит другой записи. Ничего не переключено.",
  ENTRY_HANDED_ON_RESTORE:
    "Этот ID объекта в Home Assistant теперь принадлежит другой записи. Ничего не восстановлено.",
  ENTRY_HANDED_ON_CREATE:
    "Этот ID объекта в Home Assistant теперь принадлежит другой записи. Ничего не создано.",
  FLOW_GONE: "{entityId} больше нет в Home Assistant.",
  FLOW_DISABLED_ELSEWHERE:
    "{entityId} отключён в Home Assistant и находится не в automations.yaml или scripts.yaml. HomeAce сможет прочитать его только после включения.",
  FLOW_NOT_EDITABLE:
    "{entityId} нельзя изменить или удалить здесь. Home Assistant хранит его не в automations.yaml или scripts.yaml (например, он из пакета или чертежа).",
  NUMBER_NOT_EXACT:
    "В этой записи есть очень большое число без кавычек. HomeAce Studio мог бы сохранить его только округлённым, поэтому оставляет запись без изменений. Возьмите его в кавычки в YAML-файле Home Assistant.",
  FLOW_INVALID: "Home Assistant не принял логику: {reason}",
  FLOW_CREATED: "Создано в Home Assistant.",
  TRACES_KEPT: "Теперь Home Assistant хранит до {count} последних запусков.",
  VERSIONS_UNSUPPORTED:
    "У {entityId} нет версий: сохраняются только автоматизации, скрипты и сцены, которые HomeAce Studio может редактировать.",
  VERSION_NOT_FOUND: "Этой версии больше нет.",
  VERSION_NAMES_FULL: "У {max} версий уже есть имя. Сначала уберите имя у другой.",
  VERSION_SAVED: "Сохранено.",
  VERSION_RESTORED: "Восстановлено. Предыдущее состояние остаётся в версиях.",
  VERSION_CLOSED: "Завершено. Следующее изменение начнёт новую версию.",
  VERSION_WOULD_DROP:
    "Эта версия старше последних {max} и была бы удалена. Это происходит только после вашего подтверждения.",
  BATTERY_SETTINGS_SAVED: "Сохранено. Обзор батарей использует новые настройки.",
  BATTERY_TYPE_SAVED: "Тип батареи сохранён.",
  BATTERY_WATCH_SAVED: "Сохранено.",
  BATTERY_DEVICE_NOT_FOUND: "У этого устройства нет батареи, или его больше нет.",
  BATTERY_NOTIFY_CREATED: "Автоматизация создана. Она работает и без HomeAce.",
  BATTERY_NOTIFY_INVALID: "Эти настройки не сочетаются. Проверьте их ещё раз.",
  BATTERY_NOTIFY_TARGET_UNKNOWN:
    "Home Assistant сейчас не предлагает этот способ отправки сообщений.",
  BATTERY_NOTIFY_TARGETS_SAVED:
    "Получатели сохранены. В автоматизации изменилось только то, кому приходят сообщения.",
  BATTERY_NOTIFY_MISSING: "Уведомления о батарее больше нет. Настройте его заново.",
  TRASH_RESTORED: "{name} снова на месте, заново создано в Home Assistant.",
  TRASH_NOT_KEPT:
    "Не удалено: HomeAce не смог сохранить резервную копию для «Недавно удалённые». Ничего не изменилось. Если это всё же нужно удалить, сделайте это прямо в Home Assistant.",
  TRASH_NOT_FOUND: "Этого больше нет в корзине.",
  FLOW_DELETED: "Удалено в Home Assistant.",

  MCP_SAVED: "Сохранено.",
  MCP_TOKEN_RENEWED: "Создан новый токен. Старый больше не работает.",
  AI_PLAN_APPLIED: "План применён.",
  AI_PLAN_REJECTED: "План отклонён.",
  AI_PLAN_NOT_FOUND: "Этого плана больше нет.",
  AI_PLAN_CLOSED: "По этому плану уже есть решение.",
  AI_OPERATION_FAILED: "Этот шаг не удался в Home Assistant.",

  CHECKUP_IGNORED: "Больше не будет показываться.",
  CHECKUP_RESTORED: "Скрытые находки снова показаны.",
  ENTITY_SORTING_SAVED: "Сохранено.",
  ENTITY_SORTING_MOVED: "Разложено по папкам.",
  ENTITY_SORTING_UNDONE: "Отменено.",
  ENTITY_SORTING_RUN_NOT_FOUND: "Этот проход больше нельзя отменить.",
  PREFERENCES_NO_USER:
    "Настройки для каждого пользователя есть, только если HomeAce Studio открыт через Home Assistant.",
  PREFERENCE_INVALID: "У настройки «{name}» нет допустимого значения.",
  THEMES_NO_USER:
    "Свои темы принадлежат пользователю Home Assistant; без входа они остаются в браузере.",
  THEME_INVALID: "Это не корректная тема.",
  THEME_LIMIT_REACHED: "Не больше {count} своих тем. Удалите одну, чтобы добавить новую.",
  THEME_NOT_FOUND: "Этой темы больше нет.",
  BLUEPRINT_NOT_FOUND: "В Home Assistant нет (больше) этого blueprint.",
  BLUEPRINT_REFUSED: "HomeAce не принимает этот blueprint.",
  BLUEPRINT_BUSY: "Сейчас уже проверяются другие blueprints. Попробуйте ещё раз через минуту.",
  BLUEPRINT_PATH_INVALID: "«{path}» не подходит как имя файла.",
  BLUEPRINT_EXISTS: "«{path}» уже существует.",
  BLUEPRINT_INVALID: "Home Assistant не принимает этот blueprint: {reason}",
  BLUEPRINT_IN_USE: "«{path}» ещё используется и не может быть удалён.",
  BLUEPRINT_SAVED: "Blueprint сохранён.",
  BLUEPRINT_DELETED: "Blueprint удалён.",
  BLUEPRINT_COPY_RESTORED: "Файл создан снова.",
  BLUEPRINT_VALUES_INVALID: "Значение для «{input}» так не подходит.",
  BLUEPRINT_VALUES_MISSING: "Ещё не хватает значений, которые нужны этому blueprint.",
  BLUEPRINT_NEEDS_NEWER_HA:
    "Нужен более новый Home Assistant. В проекте указан Home Assistant не ниже {minVersion}, у тебя {haVersion}. «Создать в HA» заработает только после обновления.",
  BLUEPRINT_NOT_USED: "«{entityId}» сделан не из blueprint.",
  BLUEPRINT_VALUES_SAVED: "Значения сохранены.",
  BLUEPRINT_VERSION_INVALID: "Нельзя перейти на версию {number}.",
  BLUEPRINT_VERSIONS_BROKEN:
    "Файл версий этого Blueprint повреждён ({file}). Blueprint и его автоматизации продолжают работать; сохранить или удалить его можно будет только после того, как ты начнёшь историю версий заново на вкладке «Версии».",
  BLUEPRINT_VERSIONS_RESTARTED: "История версий начата заново. Повреждённый файл сохранён рядом.",
  BLUEPRINT_VERSION_SAVED: "Новая версия сохранена.",
  BLUEPRINT_MOVED: "Переключено.",
  BLUEPRINT_ADOPTED: "Переключено.",
  BLUEPRINT_ADOPT_DIFFERS:
    "С blueprint «{entityId}» работала бы иначе, чем сейчас. Подтверди это явно.",
  BLUEPRINT_ALREADY_USED: "«{entityId}» уже работает из blueprint.",
  BLUEPRINT_ADOPT_NOT_ORIGIN:
    "«{entityId}» нельзя перевести на этот blueprint: это можно только для автоматизации, из которой он сделан.",
  BLUEPRINT_VERSIONS_DROP_CHANGED:
    "При сохранении теперь удалились бы другие версии, чем было объявлено ({numbers}). Ничего не сохранено; посмотри ещё раз и сохрани.",
  BLUEPRINT_GOES_ALONG_MISSING:
    "«{entityId}» теперь работает на этом blueprint, и с новой версией у неё не было бы значения для {names}, так что она бы остановилась. Ничего не сохранено; посмотри ещё раз и сохрани.",
  BLUEPRINT_OUTSIDE_UNREADABLE:
    "Файл этого blueprint изменили вне HomeAce так, что его нельзя прочитать. Ничего не сохранено; посмотри ещё раз: сохранение перезапишет его.",
  BLUEPRINT_ON_OTHER_VERSION:
    "«{entityId}» теперь работает на другой версии этого blueprint, например после сохранения в другом окне. Ничего не сохранено; посмотри ещё раз и сохрани.",
  BLUEPRINT_UNFINISHED:
    "Шаг в ходе выполнения ещё не заполнен ({step}). С ним Home Assistant не загрузит ни одной автоматизации. Ничего не сохранено.",
  BLUEPRINT_VERSION_UNFINISHED:
    "В blueprint «{name}» ещё не заполнен один шаг ({step}). До тех пор Home Assistant ничего из него не загружает. Заполни шаг в blueprint и сохрани его.",
  BLUEPRINT_FOREIGN_UNFINISHED:
    "В проекте «{name}» ещё не заполнен один шаг ({step}). До тех пор Home Assistant ничего из него не загружает. Он получен извне, и в HomeAce его не изменить: возьми готовую версию там, откуда он взят, и замени ею прежнюю («Получить проект»).",
  BLUEPRINT_VALUE_FIXED_ONLY:
    "Для «{name}» здесь нужно постоянное значение: его читает триггер blueprint, а там Home Assistant не вычисляет ни вспомогательные элементы, ни формулы. Ничего не сохранено.",
  BLUEPRINT_RUN_MAX_INVALID:
    "«{name}» задаёт максимальное число запусков {value}. Home Assistant требует целое число от 2 и так это не выполняет. Ничего не сохранено.",
  BLUEPRINT_RUN_MODE_INVALID:
    "«{name}» задаёт режим «{value}». Home Assistant знает только single, restart, queued и parallel и так это не выполняет. Ничего не сохранено.",
  BLUEPRINT_RUN_MAX_EXCEEDED_INVALID:
    "«{name}» задаёт сообщение при слишком многих запусках (max_exceeded) «{value}». Home Assistant знает только silent, critical, fatal, error, warning, warn, info, debug и notset и так это не выполняет. Ничего не сохранено.",
  BLUEPRINT_TRACE_INVALID:
    "«{name}» даёт «{value}» для сохраняемых запусков (trace). Home Assistant принимает там только stored_traces, целое число от 0, и так это не выполняет. Ничего не сохранено.",
  BLUEPRINT_INITIAL_STATE_INVALID:
    "«{name}» задаёт состояние при запуске Home Assistant (initial_state) «{value}». Home Assistant требует вкл. или выкл. (true/false, on/off, yes/no, 1/0) и так это не выполняет. Ничего не сохранено.",
  BLUEPRINT_ICON_INVALID:
    "«{name}» задаёт значок (icon) «{value}». Home Assistant требует вид префикс:имя без пробелов, например mdi:home, и так это не выполняет. Ничего не сохранено.",
  BLUEPRINT_FIELDS_INVALID:
    "«{name}» даёт «{value}» в полях скрипта (fields). Home Assistant принимает для каждого поля только name, description, example, default, advanced, required и selector ровно одного вида и так это не выполняет. Ничего не сохранено.",
  BLUEPRINT_TRIGGER_NAME_UNKNOWN:
    "Триггер читает «{name}» ({step}). В момент срабатывания Home Assistant этого не знает, поэтому ни одна автоматизация из этого blueprint не запустится. Ничего не сохранено.",
  BLUEPRINT_REPLACE_STILL:
    "С новой версией {entityId} остановится, а диалог этого не назвал. Ничего не заменено. Открой «Заменить текущий …» ещё раз, тогда он это покажет.",
  BLUEPRINT_NOT_CHECKED:
    "Home Assistant не ответил, поэтому не удалось проверить, работают ли автоматизации с новой версией. Ничего не сохранено; попробуй ещё раз чуть позже.",
  BLUEPRINT_GOES_ALONG_REFUSED:
    "С новой версией «{entityId}» остановится. Home Assistant отклоняет её: {reason}. Ничего не сохранено; посмотри ещё раз и сохрани.",
  BLUEPRINT_CANNOT_STAY:
    "«{entityId}» не может остаться на прежней версии. Home Assistant отклоняет её там: {reason}. Ничего не сохранено; посмотри ещё раз и сохрани.",
  BLUEPRINT_SWITCH_REFUSED:
    "Home Assistant не принимает «{entityId}» на копии прежней версии: {reason}. Новая версия не сохранена, всё работает как раньше.",
  HELPER_NOT_DELETABLE:
    "{entityId} здесь удалить нельзя. Вспомогательные элементы-шаблоны и группы пока удаляйте в Home Assistant.",
};
