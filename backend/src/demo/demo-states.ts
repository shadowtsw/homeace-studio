import type { HaTranslations } from "../ha/ha.types";

/** The languages the UI has; a demo in French or Russian still has HA's words for its states. */
export const STATE_LANGUAGES = ["en", "de", "fr", "es", "ru"];

/**
 * HA's own words for the states the demo home has, by domain and device class ("_" is the whole
 * domain), in the order of {@link STATE_LANGUAGES}.
 */
const STATE_WORDS: Record<string, Record<string, string[]>> = {
  "alarm_control_panel._": {
    disarmed: ["Disarmed", "Deaktiviert", "Désactivée", "Desarmada", "Снято с охраны"],
    armed_home: [
      "Armed home",
      "Aktiviert (Zuhause)",
      "Activée (présence)",
      "Armada en casa",
      "Охрана (дома)",
    ],
    armed_away: [
      "Armed away",
      "Aktiviert (Abwesend)",
      "Activée (absence)",
      "Armada ausente",
      "Охрана (не дома)",
    ],
    armed_night: [
      "Armed night",
      "Aktiviert (Nacht)",
      "Activée (nuit)",
      "Armada noche",
      "Охрана (ночь)",
    ],
    armed_vacation: [
      "Armed vacation",
      "Aktiviert (Urlaub)",
      "Activée (vacances)",
      "Armada de vacaciones",
      "Охрана (отпуск)",
    ],
    triggered: ["Triggered", "Ausgelöst", "Déclenchée", "Disparada", "Тревога"],
  },
  "automation._": {
    on: ["On", "Ein", "Activé", "Encendido", "Включено"],
    off: ["Off", "Aus", "Désactivé", "Apagado", "Выключено"],
  },
  "binary_sensor._": {
    on: ["On", "Ein", "Activé", "Encendido", "Включено"],
    off: ["Off", "Aus", "Désactivé", "Apagado", "Выключено"],
  },
  "binary_sensor.connectivity": {
    on: ["Connected", "Verbunden", "Connecté", "Conectado", "Подключено"],
    off: ["Disconnected", "Getrennt", "Déconnecté", "Desconectado", "Отключено"],
  },
  "binary_sensor.door": {
    on: ["Open", "Geöffnet", "Ouvert", "Abierto", "Открыто"],
    off: ["Closed", "Geschlossen", "Fermé", "Cerrado", "Закрыто"],
  },
  "binary_sensor.motion": {
    on: ["Detected", "Erkannt", "Détecté", "Detectado", "Обнаружено"],
    off: ["Clear", "Frei", "Non détecté", "No detectado", "Не обнаружено"],
  },
  "binary_sensor.occupancy": {
    on: ["Detected", "Erkannt", "Détecté", "Detectado", "Обнаружено"],
    off: ["Clear", "Frei", "Non détecté", "No detectado", "Не обнаружено"],
  },
  "binary_sensor.problem": {
    on: ["Problem", "Problem", "Problème", "Problema", "Проблема"],
    off: ["OK", "OK", "OK", "OK", "ОК"],
  },
  "binary_sensor.running": {
    on: ["Running", "Läuft", "En cours", "Ejecutando", "Работает"],
    off: ["Not running", "Läuft nicht", "Arrêté", "No se está ejecutando", "Не работает"],
  },
  "binary_sensor.smoke": {
    on: ["Detected", "Erkannt", "Détectée", "Detectado", "Обнаружен"],
    off: ["Clear", "Frei", "Non détectée", "No detectado", "Не обнаружен"],
  },
  "binary_sensor.window": {
    on: ["Open", "Geöffnet", "Ouvert", "Abierto", "Открыто"],
    off: ["Closed", "Geschlossen", "Fermé", "Cerrado", "Закрыто"],
  },
  "climate._": {
    off: ["Off", "Aus", "Éteint", "Apagado", "Выключено"],
    heat: ["Heat", "Heizbetrieb", "Chauffage", "Calor", "Обогрев"],
    auto: ["Auto", "Auto", "Auto", "Auto", "Автоматический"],
  },
  "cover._": {
    open: ["Open", "Geöffnet", "Ouvert", "Abierto", "Открыто"],
    closed: ["Closed", "Geschlossen", "Fermé", "Cerrado", "Закрыто"],
    opening: ["Opening", "Wird geöffnet", "Ouverture", "Abriendo", "Открывается"],
    closing: ["Closing", "Wird geschlossen", "Fermeture", "Cerrando", "Закрывается"],
  },
  "input_boolean._": {
    on: ["On", "Ein", "Activé", "Encendido", "Включено"],
    off: ["Off", "Aus", "Désactivé", "Apagado", "Выключено"],
  },
  "light._": {
    on: ["On", "Ein", "Allumé", "Encendido", "Включено"],
    off: ["Off", "Aus", "Éteint", "Apagado", "Выключено"],
  },
  "media_player._": {
    off: ["Off", "Aus", "Éteint", "Apagado", "Выключено"],
    on: ["On", "Ein", "Allumé", "Encendido", "Включено"],
    idle: ["Idle", "Leerlauf", "Inactif", "Inactivo", "Бездействие"],
    playing: ["Playing", "Wiedergabe", "Lecture en cours", "Reproduciendo", "Воспроизведение"],
    paused: ["Paused", "Pausiert", "En pause", "En pausa", "Пауза"],
  },
  "person._": {
    home: ["Home", "Zuhause", "Maison", "En casa", "Дома"],
    not_home: ["Away", "Abwesend", "Absent", "Ausente", "Не дома"],
  },
  "script._": {
    on: ["On", "Ein", "Activé", "Encendido", "Включено"],
    off: ["Off", "Aus", "Désactivé", "Apagado", "Выключено"],
  },
  "sun._": {
    above_horizon: [
      "Above horizon",
      "Über dem Horizont",
      "Au-dessus de l'horizon",
      "Sobre el horizonte",
      "Над горизонтом",
    ],
    below_horizon: [
      "Below horizon",
      "Unter dem Horizont",
      "Sous l'horizon",
      "Bajo el horizonte",
      "Ниже горизонта",
    ],
  },
  "switch._": {
    on: ["On", "Ein", "Activé", "Encendido", "Включено"],
    off: ["Off", "Aus", "Désactivé", "Apagado", "Выключено"],
  },
  "timer._": {
    idle: ["Idle", "Leerlauf", "Inactif", "Inactivo", "Бездействие"],
    active: ["Active", "Aktiv", "Actif", "Activo", "Активно"],
    paused: ["Paused", "Pausiert", "En pause", "En pausa", "Пауза"],
  },
  "update._": {
    on: [
      "Update available",
      "Update verfügbar",
      "Mise à jour disponible",
      "Actualización disponible",
      "Доступно обновление",
    ],
    off: ["Up-to-date", "Aktuell", "À jour", "Actualizado", "Нет обновлений"],
  },
  "valve._": {
    open: ["Open", "Geöffnet", "Ouverte", "Abierto", "Открыто"],
    closed: ["Closed", "Geschlossen", "Fermée", "Cerrado", "Закрыто"],
  },
  "weather._": {
    sunny: ["Sunny", "Sonnig", "Ensoleillé", "Soleado", "Ясно"],
    partlycloudy: [
      "Partly cloudy",
      "Teilweise bewölkt",
      "Éclaircies",
      "Parcialmente nublado",
      "Переменная облачность",
    ],
    cloudy: ["Cloudy", "Bewölkt", "Nuageux", "Nublado", "Облачно"],
    rainy: ["Rainy", "Regnerisch", "Pluvieux", "Lluvioso", "Дождь"],
  },
};

/** HA's own names for the attributes of the demo home's entities, by domain. */
const ATTRIBUTE_NAMES: Record<string, Record<string, string[]>> = {
  automation: {
    last_triggered: [
      "Last triggered",
      "Zuletzt ausgelöst",
      "Dernier déclenchement",
      "Última activación",
      "Последний запуск",
    ],
  },
  climate: {
    current_temperature: [
      "Current temperature",
      "Ist-Temperatur",
      "Température actuelle",
      "Temperatura actual",
      "Текущая температура",
    ],
    temperature: [
      "Target temperature",
      "Soll-Temperatur",
      "Température cible",
      "Temperatura deseada",
      "Целевая температура",
    ],
  },
  cover: {
    current_position: ["Position", "Position", "Position", "Posición", "Положение"],
  },
  light: {
    brightness: ["Brightness", "Helligkeit", "Luminosité", "Brillo", "Яркость"],
    color_mode: ["Color mode", "Farbmodus", "Mode de couleur", "Modo de color", "Цветовой режим"],
    color_temp_kelvin: [
      "Color temperature (Kelvin)",
      "Farbtemperatur (Kelvin)",
      "Température de couleur (Kelvin)",
      "Temperatura de color (Kelvin)",
      "Цветовая температура (Кельвин)",
    ],
    effect: ["Effect", "Effekt", "Effet", "Efecto", "Эффекты"],
  },
  script: {
    last_triggered: [
      "Last triggered",
      "Zuletzt ausgelöst",
      "Dernier déclenchement",
      "Última activación",
      "Последний запуск",
    ],
  },
  valve: {
    current_position: ["Position", "Position", "Position", "Posición", "Позиция"],
  },
};

/** The words in one language, as `frontend/get_translations` delivers them ("entity_component"). */
export function demoStateTexts(language: string): HaTranslations {
  const column = STATE_LANGUAGES.indexOf(language);
  const names = Object.entries(ATTRIBUTE_NAMES).flatMap(([domain, attributes]) =>
    Object.entries(attributes).map(([attribute, words]): [string, string] => [
      `component.${domain}.entity_component._.state_attributes.${attribute}.name`,
      words[column] ?? words[0],
    ]),
  );
  const texts = Object.entries(STATE_WORDS).flatMap(([place, states]) => {
    const [domain, deviceClass] = place.split(".");
    const prefix = `component.${domain}.entity_component.${deviceClass}.state`;

    return Object.entries(states).map(([state, words]): [string, string] => [
      `${prefix}.${state}`,
      words[column] ?? words[0],
    ]);
  });

  return Object.fromEntries([...texts, ...names]);
}
