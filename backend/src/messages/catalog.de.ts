import type { Catalog } from "./catalog";

/** German texts. Placeholders like `{path}` are filled from `data.params`. */
export const CATALOG_DE: Catalog = {
  OK: "Erledigt.",
  CREATED: "Angelegt.",
  VALIDATION_FAILED: "Die Eingaben sind nicht gültig.",
  NOT_FOUND: "Nicht gefunden.",
  CONFLICT: "Die Aktion steht im Konflikt mit dem aktuellen Stand.",
  REQUEST_FAILED: "Die Anfrage konnte nicht verarbeitet werden.",
  PAYLOAD_TOO_LARGE: "Das ist zu groß zum Senden.",
  INTERNAL_ERROR: "Ein unerwarteter Fehler ist aufgetreten.",
  HA_TIMEOUT:
    "Home Assistant antwortet nicht rechtzeitig. Ob es trotzdem geklappt hat, siehst du nach dem Neuladen.",
  HA_UNREACHABLE: "Home Assistant war kurz nicht erreichbar. Bitte noch einmal versuchen.",
  HA_UNREACHABLE_SAVING:
    "Home Assistant war kurz nicht erreichbar. Vielleicht ist schon ein Teil gespeichert. Bitte noch einmal speichern.",
  HA_ANSWER_TOO_LARGE:
    "Die Antwort von Home Assistant ist zu groß (über {maxMb} MB). HomeAce öffnet diesen Ablauf deshalb nicht; bearbeite ihn direkt in Home Assistant.",
  HA_ANSWER_TOO_LARGE_GENERAL:
    "Die Antwort von Home Assistant ist zu groß (über {maxMb} MB). HomeAce hat sie nicht gelesen.",
  DEMO_LIMIT_REACHED:
    "In der Demo ist hier Schluss: Das Demo-Zuhause ist voll. Lösche etwas oder starte die Demo neu. Die echte App kennt diese Grenze nicht.",
  DEMO_UNAVAILABLE: "In der Demo nicht verfügbar.",
  AUTH_REQUIRED: "Bitte melde dich mit Home Assistant an.",
  AUTH_KEY_MISSING: "Dein Browser hat die Anmeldung nicht behalten. Bitte melde dich neu an.",
  AUTH_HA_UNREACHABLE:
    "Home Assistant ist gerade nicht erreichbar, um deine Anmeldung zu bestätigen. Versuche es gleich noch einmal.",
  ADMIN_ONLY: "HomeAce Studio ist nur für Administratoren von Home Assistant.",
  ADMIN_CHECK_WAITING: "Home Assistant antwortet gerade nicht.",
  HA_TOKEN_REFUSED:
    "Home Assistant hat den Zugangsschlüssel von HomeAce (HA_TOKEN) abgelehnt. Prüfe den Schlüssel und starte HomeAce neu, vorher fragt HomeAce nicht noch einmal.",

  INVALID_VALUE: "Ungültiger Wert.",
  IS_NOT_EMPTY: "Darf nicht leer sein.",
  IS_STRING: "Muss ein Text sein.",
  MIN_LENGTH: "Text ist zu kurz.",
  MAX_LENGTH: "Text ist zu lang.",
  IS_IN: "Dieser Wert ist nicht erlaubt.",
  IS_OBJECT: "Ungültiger Aufbau.",
  IS_BOOLEAN: "Muss ja oder nein sein.",
  IS_ARRAY: "Muss eine Liste sein.",
  MATCHES: "Hat nicht das erwartete Format.",

  ENTRY_NOT_FOUND: "Den Eintrag {entityId} gibt es in Home Assistant nicht.",
  ENTRY_RENAMED: "Entity-ID geändert.",
  ENTRY_DUPLICATED: "Kopie angelegt.",
  ENTRY_ID_INVALID:
    "„{entityId}“ geht als Entity-ID nicht: nur Kleinbuchstaben, Ziffern und _, Bereich wie bisher.",
  ENTRY_ID_TAKEN: "Die Entity-ID „{entityId}“ gibt es schon.",
  ENTRY_ID_CIRCLE:
    "In der Gruppe „{name}“ steht {entityId} schon als Mitglied. Mit dieser ID würde eine Gruppe sich selbst enthalten. Bitte nimm eine andere.",
  ENTRY_AREA_NEEDS_NAME:
    "Ein eigener Bereich geht in Home Assistant nur mit einem eigenen Namen. Gib dem Eintrag einen Namen, oder setz den Bereich in Home Assistant am Gerät.",
  ENTRY_AREA_NEEDS_NAME_REST_SAVED:
    "Ein eigener Bereich geht in Home Assistant nur mit einem eigenen Namen. Gib dem Eintrag einen Namen, oder setz den Bereich in Home Assistant am Gerät. Alles andere ist gespeichert.",
  ENTRY_NAME_CHARACTERS:
    "Der Name enthält ein Steuerzeichen, etwa einen Tabulator, oder ein halbes Zeichen. Entferne es und speichere noch einmal.",
  ENTRY_FOLDER_CHARACTERS:
    "Der Ordner „{name}“ enthält ein Steuerzeichen, etwa einen Tabulator. Benenne ihn zuerst um.",
  ENTRY_UPDATE_REFUSED: "Home Assistant hat das nicht angenommen: {reason}",
  ENTITY_NOT_FOUND: "Die Entität {entityId} gibt es in Home Assistant nicht.",
  ENTITY_ID_MALFORMED:
    "Die Adresse nennt keine Entity-ID, die Home Assistant haben kann: nur Kleinbuchstaben, Ziffern und _ mit einem Punkt, höchstens 255 Zeichen.",
  ENTITY_ENABLE_BLOCKED_DEVICE:
    "Das Gerät ist deaktiviert. Solange es aus ist, bleibt auch die Entität aus; schalte zuerst das Gerät in Home Assistant ein.",
  ENTITY_ENABLE_BLOCKED_INTEGRATION:
    "Die Integration ist deaktiviert. Solange sie aus ist, bleibt auch die Entität aus; schalte zuerst die Integration in Home Assistant ein.",
  ENTITY_ENABLE_NO_EFFECT:
    "Home Assistant hat das angenommen, die Entität ist aber weiter deaktiviert. Meist ist ihr Gerät oder ihre Integration aus.",
  ENTITY_DEVICE_CLASS_NOT_OFFERED:
    "„{deviceClass}“ bietet Home Assistant für diese Entität nicht an.",
  ENTITY_UNIT_NOT_OFFERED: "Die Einheit „{unit}“ bietet Home Assistant für diese Entität nicht an.",
  ENTITY_PRECISION_NOT_OFFERED:
    "Nachkommastellen bietet Home Assistant für diese Entität nicht an.",
  ENTITY_NO_DEVICE: "Diese Entität gehört zu keinem Gerät.",
  ENTITY_DEVICE_AREA_SAVED: "Bereich des Geräts geändert.",
  ENTITIES_BULK_DONE: "Fertig.",
  ENTITY_DEVICE_AREA_MISSING: "Gib an, welcher Bereich es sein soll (oder keiner).",
  ENTRY_NOT_IN_REGISTRY:
    "{entityId} stammt aus YAML ohne unique_id und kann keiner Kategorie zugeordnet werden.",
  ENTRY_MOVED: "Verschoben.",
  ENTRY_UPDATED: "Gespeichert.",
  ENTRY_NAMES_ALIGNED: "Namen in den Dateien angeglichen.",
  ENTRY_ACTION_DONE: "Erledigt.",
  ENTRY_ACTION_UNSUPPORTED: "„{action}“ geht für {entityId} nicht.",
  ENTRY_ALREADY_RUNNING: "„{name}“ läuft schon und wurde nicht noch einmal gestartet.",
  ENTRY_NOT_STARTED:
    "„{name}“ wurde nicht gestartet. Der Grund steht im Protokoll von Home Assistant.",
  ENTRY_EXTRAS_SAVED: "Gespeichert.",

  CATEGORY_PATH_INVALID: "„{path}“ ist kein gültiger Kategoriename. Keine Ebene darf leer sein.",
  CATEGORY_NAME_TAKEN: "Die Kategorie „{path}“ gibt es schon.",
  CATEGORY_MOVE_INTO_ITSELF: "Eine Kategorie kann nicht in sich selbst verschoben werden.",
  CATEGORY_RENAMED: "Umbenannt.",
  CLEANUP_APPLIED: "Kategorien umgestellt.",
  CLEANUP_IGNORED: "Wird nicht mehr vorgeschlagen.",
  CLEANUP_RESTORED: "Ausgeblendete Vorschläge sind wieder da.",
  CLEANUP_DUPLICATE: "„{path}“ steht mehrfach in der Liste.",

  AREA_CREATED: "Bereich angelegt.",
  AREA_UPDATED: "Bereich gespeichert.",
  AREA_DELETED: "Bereich gelöscht.",
  AREA_NAME_TAKEN: "Den Bereich „{name}“ gibt es schon.",
  AREA_NOT_FOUND: "Diesen Bereich gibt es in Home Assistant nicht (mehr).",
  LABEL_CREATED: "Label angelegt.",
  LABEL_UPDATED: "Label gespeichert.",
  LABEL_DELETED: "Label gelöscht.",
  LABEL_NAME_TAKEN: "Das Label „{name}“ gibt es schon.",
  LABEL_NOT_FOUND: "Dieses Label gibt es in Home Assistant nicht (mehr).",
  TOO_MANY_LABELS: "Höchstens {max} Labels pro Eintrag.",

  FOLDER_CREATED: "Ordner angelegt.",
  FOLDER_DELETED: "Ordner entfernt.",
  FOLDER_EXISTS: "Den Ordner „{path}“ gibt es schon.",
  FOLDER_NOT_FOUND: "Den Ordner „{path}“ gibt es nicht.",
  FOLDER_COLOR_SAVED: "Farbe gespeichert.",
  FOLDER_ORDER_SAVED: "Reihenfolge gespeichert.",

  HELPER_CREATED: "Helfer angelegt.",
  HELPER_SETTINGS_INVALID: "Die Einstellung „{field}“ ist nicht gültig.",
  HELPER_NOT_EDITABLE:
    "{entityId} lässt sich hier noch nicht einstellen. Helfer dieser Art kommen später; bis dahin in Home Assistant.",
  HELPER_SETTINGS_SAVED: "Einstellungen in Home Assistant gespeichert.",
  HELPER_VALUE_SET: "Wert gesetzt.",
  HELPER_VALUE_INVALID: "Diesen Wert nimmt der Helfer nicht an. Nichts geändert.",
  HELPER_VALUE_NOT_NOW: "Das geht bei diesem Helfer gerade nicht. Nichts geändert.",
  HELPER_VALUE_NOT_TAKEN:
    "Home Assistant hat den Wert nicht übernommen. Passt er zum Muster des Helfers?",
  HELPER_VALUE_REFUSED: "Home Assistant hat das nicht übernommen. Nichts geändert.",
  HELPER_VALUE_UNAVAILABLE:
    "Home Assistant hat gerade keinen Wert für {entityId}. Nichts geändert.",
  GROUP_KIND_UNKNOWN: "Diese Art von Gruppe bietet Home Assistant hier nicht an: {kind}.",
  GROUP_MEMBER_KIND: "{member} passt nicht in diese Art von Gruppe.",
  GROUP_MEMBER_MISSING: "{member} gibt es in Home Assistant nicht.",
  GROUP_TOO_MANY_MEMBERS: "Eine Gruppe hat hier höchstens {max} Mitglieder.",
  GROUP_ONLY_IN_HA:
    "Die Einstellung „{field}“ kennt HomeAce Studio noch nicht. Diese Gruppe bitte in Home Assistant einstellen.",
  GROUP_REFUSED: "Home Assistant hat die Gruppe nicht angenommen. Es wurde nichts geändert.",
  GROUP_CONTAINS_ITSELF: "Die Gruppe würde sich selbst enthalten: {path}.",
  GROUP_UNCHECKABLE:
    "Die Gruppe {group} lässt sich gerade nicht lesen. Ohne sie lässt sich nicht prüfen, ob die Gruppe sich selbst enthält; deshalb wurde nichts gespeichert.",
  SWITCH_AS_NOT_A_SWITCH:
    "{entityId} ist kein aktivierter Schalter in Home Assistant. Nur Schalter lassen sich anders anzeigen.",
  SWITCH_AS_ALREADY: "{entityId} erscheint schon als {helper}. Lösch zuerst diesen Helfer.",
  SWITCH_AS_KIND_UNKNOWN: "Diese Art bietet Home Assistant hier nicht an: {kind}.",
  SWITCH_AS_NO_INVERT:
    "„Zustand umkehren“ gibt es in Home Assistant nur bei Abdeckung, Schloss und Ventil.",
  SWITCH_AS_REFUSED: "Home Assistant hat den Helfer nicht angelegt. Es wurde nichts geändert.",
  TEMPLATE_KIND_UNKNOWN: "Diese Art von Template-Helfer legt HomeAce Studio nicht an: {kind}.",
  TEMPLATE_ONLY_IN_HA:
    "Die Einstellung „{field}“ kennt HomeAce Studio noch nicht. Diesen Template-Helfer bitte in Home Assistant einstellen.",
  TEMPLATE_SETTING_LOCKED:
    "Diese Home-Assistant-Version lässt die Einstellung „{field}“ nach dem Anlegen nicht mehr ändern. Es wurde nichts geändert.",
  TEMPLATE_REFUSED:
    "Home Assistant hat den Template-Helfer nicht angenommen. Es wurde nichts geändert.",
  SCHEDULE_SHAPE: "Der Wochenplan hat nicht die erwartete Form. Es wurde nichts geändert.",
  SCHEDULE_TIME:
    "Eine Uhrzeit im Wochenplan ist nicht gültig: Von muss vor Bis liegen, 24:00 nur als Ende. Es wurde nichts geändert.",
  SCHEDULE_OVERLAP: "Zwei Blöcke an einem Tag überschneiden sich. Es wurde nichts geändert.",
  SCHEDULE_TOO_MANY:
    "Zu viele Blöcke an einem Tag (höchstens {maxBlocks}) oder Zusatzwerte an einem Block (höchstens {maxData}). Es wurde nichts geändert.",
  SCHEDULE_EXTRA_INVALID:
    "Der Zusatzwert „{key}“ geht so nicht: Name nur aus a–z, 0–9 und _ (höchstens 50 Zeichen, nicht next_event, editable, friendly_name, icon), Wert Text (höchstens 255 Zeichen), Zahl oder Ja/Nein. Es wurde nichts geändert.",
  SCENE_SAVED: "Szene in Home Assistant gespeichert.",
  SCENE_NOT_EDITABLE:
    "{entityId} lässt sich hier nicht bearbeiten: Die Szene steht nicht in scenes.yaml (z. B. aus einem Package).",
  SCENE_PREVIEW_SHOWN: "Die Geräte zeigen jetzt die Szene.",
  SCENE_RESTORED: "Die Geräte sind wieder wie vorher.",
  SCENE_TOO_MANY_DEVICES:
    "Eine Szene kann in HomeAce Studio höchstens {max} Geräte haben. Größere Szenen bearbeitest du in Home Assistant.",
  SCENE_VALUES_INVALID:
    "Die Szene enthält Geräte oder Werte, die Home Assistant nicht annehmen kann. Nichts wurde übernommen.",
  SCENE_HIDDEN_VALUE_LOST:
    "HomeAce Studio wurde neu gestartet und kennt den verdeckten Wert von {entityId} nicht mehr. Nichts wurde übernommen; lade die Seite neu und ändere die Szene noch einmal.",
  SCENE_HIDDEN_VALUE_OPEN:
    "Der Wert von {entityId} ist verdeckt, diese Seite kennt ihn nicht mehr. Nichts wurde übernommen; lade die Seite neu und ändere die Szene noch einmal.",
  HELPER_DELETED: "Helfer gelöscht.",
  FLOW_UNSUPPORTED: "{entityId} hat keinen Ablauf. Nur Automationen und Skripte haben einen.",
  FLOW_SAVED: "Ablauf in Home Assistant gespeichert.",
  FLOW_CHANGED_IN_HA:
    "{entityId} wurde inzwischen in Home Assistant geändert. Nichts gespeichert; noch einmal speichern überschreibt das.",
  ENTRY_HANDED_ON:
    "Diese Entity-ID gehört in Home Assistant inzwischen einem anderen Eintrag. Nichts gespeichert.",
  ENTRY_HANDED_ON_CHANGE:
    "Diese Entity-ID gehört in Home Assistant inzwischen einem anderen Eintrag. Nichts geändert.",
  ENTRY_HANDED_ON_DELETE:
    "Diese Entity-ID gehört in Home Assistant inzwischen einem anderen Eintrag. Nichts gelöscht.",
  ENTRY_HANDED_ON_MOVE:
    "Diese Entity-ID gehört in Home Assistant inzwischen einem anderen Eintrag. Nichts verschoben.",
  ENTRY_HANDED_ON_DUPLICATE:
    "Diese Entity-ID gehört in Home Assistant inzwischen einem anderen Eintrag. Nichts dupliziert.",
  ENTRY_HANDED_ON_RUN:
    "Diese Entity-ID gehört in Home Assistant inzwischen einem anderen Eintrag. Nichts ausgeführt.",
  ENTRY_HANDED_ON_SWITCH:
    "Diese Entity-ID gehört in Home Assistant inzwischen einem anderen Eintrag. Nichts geschaltet.",
  ENTRY_HANDED_ON_RESTORE:
    "Diese Entity-ID gehört in Home Assistant inzwischen einem anderen Eintrag. Nichts zurückgeholt.",
  ENTRY_HANDED_ON_CREATE:
    "Diese Entity-ID gehört in Home Assistant inzwischen einem anderen Eintrag. Nichts angelegt.",
  FLOW_GONE: "{entityId} gibt es in Home Assistant nicht mehr.",
  FLOW_DISABLED_ELSEWHERE:
    "{entityId} ist in Home Assistant deaktiviert und steht nicht in automations.yaml oder scripts.yaml. HomeAce kann es erst lesen, wenn es aktiviert ist.",
  FLOW_NOT_EDITABLE:
    "{entityId} lässt sich hier nicht bearbeiten oder löschen. Home Assistant verwaltet es nicht in automations.yaml bzw. scripts.yaml (z. B. aus einem Package oder einer Blueprint).",
  NUMBER_NOT_EXACT:
    "In diesem Eintrag steht eine sehr große Zahl ohne Anführungszeichen. HomeAce Studio könnte sie nur gerundet speichern und lässt den Eintrag deshalb unverändert. Setz sie in der YAML-Datei von Home Assistant in Anführungszeichen.",
  FLOW_INVALID: "Home Assistant hat den Ablauf abgelehnt: {reason}",
  FLOW_CREATED: "In Home Assistant angelegt.",
  TRACES_KEPT: "Home Assistant merkt sich jetzt die letzten {count} Durchläufe.",
  VERSIONS_UNSUPPORTED:
    "{entityId} hat keine Versionen: Aufgehoben werden nur Automationen, Skripte und Szenen, die HomeAce Studio bearbeiten kann.",
  VERSION_NOT_FOUND: "Diese Version gibt es nicht mehr.",
  VERSION_NAMES_FULL:
    "Schon {max} Versionen haben einen Namen. Nimm erst einer anderen den Namen weg.",
  VERSION_SAVED: "Gespeichert.",
  VERSION_RESTORED: "Zurückgeholt. Der vorige Stand bleibt in den Versionen.",
  VERSION_CLOSED: "Abgeschlossen. Die nächste Änderung beginnt eine neue Version.",
  VERSION_WOULD_DROP:
    "Diese Version ist älter als die letzten {max} und würde gelöscht. Das geht nur nach deiner Bestätigung.",
  BATTERY_SETTINGS_SAVED: "Gespeichert. Die Batterie-Ansicht rechnet mit den neuen Einstellungen.",
  BATTERY_TYPE_SAVED: "Batterietyp gespeichert.",
  BATTERY_WATCH_SAVED: "Gespeichert.",
  BATTERY_DEVICE_NOT_FOUND: "Dieses Gerät hat keine Batterie oder gibt es nicht mehr.",
  BATTERY_NOTIFY_CREATED: "Automation angelegt. Sie läuft auch ohne HomeAce.",
  BATTERY_NOTIFY_INVALID: "Diese Einstellungen passen nicht zusammen. Bitte prüfe sie noch einmal.",
  BATTERY_NOTIFY_TARGET_UNKNOWN:
    "Diesen Weg für Nachrichten bietet Home Assistant gerade nicht an.",
  BATTERY_NOTIFY_TARGETS_SAVED:
    "Die Ziele sind gespeichert. In der Automation hat sich nur geändert, an wen die Nachrichten gehen.",
  BATTERY_NOTIFY_MISSING: "Die Batterie-Benachrichtigung gibt es nicht mehr. Richte sie neu ein.",
  TRASH_RESTORED: "{name} ist wieder da, in Home Assistant neu angelegt.",
  TRASH_NOT_KEPT:
    "Nicht gelöscht: HomeAce konnte keine Sicherung für „Kürzlich gelöscht“ anlegen. Es wurde nichts verändert. Soll es trotzdem weg, lösche es direkt in Home Assistant.",
  TRASH_NOT_FOUND: "Das steht nicht mehr im Papierkorb.",
  FLOW_DELETED: "In Home Assistant gelöscht.",

  MCP_SAVED: "Gespeichert.",
  MCP_TOKEN_RENEWED: "Neues Token erzeugt. Das alte gilt nicht mehr.",
  AI_PLAN_APPLIED: "Plan übernommen.",
  AI_PLAN_REJECTED: "Plan abgelehnt.",
  AI_PLAN_NOT_FOUND: "Diesen Plan gibt es nicht mehr.",
  AI_PLAN_CLOSED: "Über diesen Plan wurde schon entschieden.",
  AI_OPERATION_FAILED: "Dieser Schritt hat in Home Assistant nicht geklappt.",

  CHECKUP_IGNORED: "Wird nicht mehr gemeldet.",
  CHECKUP_RESTORED: "Ausgeblendete Funde sind wieder da.",
  ENTITY_SORTING_SAVED: "Gespeichert.",
  ENTITY_SORTING_MOVED: "Einsortiert.",
  ENTITY_SORTING_UNDONE: "Rückgängig gemacht.",
  ENTITY_SORTING_RUN_NOT_FOUND: "Dieser Durchlauf lässt sich nicht mehr rückgängig machen.",
  PREFERENCES_NO_USER:
    "Einstellungen pro Benutzer gibt es nur, wenn HomeAce Studio über Home Assistant geöffnet wird.",
  PREFERENCE_INVALID: "Die Einstellung „{name}“ hat keinen gültigen Wert.",
  THEMES_NO_USER:
    "Eigene Themes gibt es pro Home-Assistant-Benutzer; ohne Anmeldung bleiben sie im Browser.",
  THEME_INVALID: "Das ist kein gültiges Theme.",
  THEME_LIMIT_REACHED: "Höchstens {count} eigene Themes. Lösche eines, um ein neues anzulegen.",
  THEME_NOT_FOUND: "Dieses Theme gibt es nicht mehr.",
  BLUEPRINT_NOT_FOUND: "Diese Blueprint gibt es in Home Assistant nicht (mehr).",
  BLUEPRINT_REFUSED: "HomeAce nimmt diese Blueprint nicht an.",
  BLUEPRINT_BUSY: "Gerade werden schon andere Blueprints geprüft. Versuch es gleich noch einmal.",
  BLUEPRINT_PATH_INVALID: "„{path}“ geht als Dateiname nicht.",
  BLUEPRINT_EXISTS: "„{path}“ gibt es schon.",
  BLUEPRINT_INVALID: "Home Assistant nimmt diese Blueprint nicht an: {reason}",
  BLUEPRINT_IN_USE: "„{path}“ wird noch benutzt und lässt sich nicht löschen.",
  BLUEPRINT_SAVED: "Blueprint gespeichert.",
  BLUEPRINT_DELETED: "Blueprint gelöscht.",
  BLUEPRINT_COPY_RESTORED: "Datei wieder angelegt.",
  BLUEPRINT_VALUES_INVALID: "Der Wert für „{input}“ geht so nicht.",
  BLUEPRINT_VALUES_MISSING: "Es fehlen noch Werte, die diese Blueprint braucht.",
  BLUEPRINT_NEEDS_NEWER_HA:
    "Braucht eine neuere Home Assistant. Die Blueprint nennt Home Assistant {minVersion} als Mindestversion, deine ist {haVersion}. „In HA anlegen“ klappt erst nach einem Update.",
  BLUEPRINT_NOT_USED: "„{entityId}“ ist nicht aus einer Blueprint gemacht.",
  BLUEPRINT_VALUES_SAVED: "Werte gespeichert.",
  BLUEPRINT_VERSION_INVALID: "Auf Version {number} lässt sich nicht umstellen.",
  BLUEPRINT_VERSIONS_BROKEN:
    "Die Versionsdatei dieser Blueprint ist beschädigt ({file}). Die Blueprint und ihre Automationen laufen weiter; speichern oder löschen lässt sie sich erst, wenn du im Reiter „Versionen“ die Versionsgeschichte neu beginnst.",
  BLUEPRINT_VERSIONS_RESTARTED:
    "Versionsgeschichte neu begonnen. Die beschädigte Datei liegt daneben.",
  BLUEPRINT_VERSION_SAVED: "Neue Version gespeichert.",
  BLUEPRINT_MOVED: "Umgestellt.",
  BLUEPRINT_ADOPTED: "Umgestellt.",
  BLUEPRINT_ADOPT_DIFFERS:
    "Mit der Blueprint liefe „{entityId}“ anders als jetzt. Bitte ausdrücklich bestätigen.",
  BLUEPRINT_ALREADY_USED: "„{entityId}“ läuft schon aus einer Blueprint.",
  BLUEPRINT_ADOPT_NOT_ORIGIN:
    "„{entityId}“ lässt sich nicht auf diese Blueprint umstellen: Umstellen geht nur für die Automation, aus der sie gemacht wurde.",
  BLUEPRINT_VERSIONS_DROP_CHANGED:
    "Beim Speichern fielen jetzt andere Versionen weg als angekündigt ({numbers}). Nichts gespeichert; bitte noch einmal ansehen und speichern.",
  BLUEPRINT_GOES_ALONG_MISSING:
    "„{entityId}“ läuft inzwischen auf dieser Blueprint und bekäme mit der neuen Version keinen Wert für: {names}. So stünde sie still. Nichts gespeichert; bitte noch einmal ansehen und speichern.",
  BLUEPRINT_OUTSIDE_UNREADABLE:
    "Die Datei dieser Blueprint wurde außerhalb von HomeAce so geändert, dass sie sich nicht lesen lässt. Nichts gespeichert; bitte noch einmal ansehen: Speichern überschreibt sie.",
  BLUEPRINT_ON_OTHER_VERSION:
    "„{entityId}“ läuft inzwischen auf einer anderen Version dieser Blueprint, etwa nach dem Speichern in einem anderen Fenster. Nichts gespeichert; bitte noch einmal ansehen und speichern.",
  BLUEPRINT_UNFINISHED:
    "Im Ablauf ist ein Schritt noch nicht ausgefüllt ({step}). Home Assistant würde damit keine Automation laden. Es ist nichts gespeichert.",
  BLUEPRINT_VERSION_UNFINISHED:
    "In der Blueprint „{name}“ ist ein Schritt noch nicht ausgefüllt ({step}). Solange lädt Home Assistant nichts daraus. Füll ihn in der Blueprint aus und speichere sie.",
  BLUEPRINT_FOREIGN_UNFINISHED:
    "In der Blueprint „{name}“ ist ein Schritt noch nicht ausgefüllt ({step}). Solange lädt Home Assistant nichts daraus. Ändern lässt sie sich in HomeAce nicht, sie kommt von außen: Hol eine fertige Fassung dort, woher sie stammt, und ersetze die bisherige damit („Blueprint holen“).",
  BLUEPRINT_VALUE_FIXED_ONLY:
    "„{name}“ braucht hier einen festen Wert: Ein Auslöser der Blueprint liest ihn, und dort rechnet Home Assistant keinen Helfer und keine Formel aus. Es ist nichts gespeichert.",
  BLUEPRINT_RUN_MAX_INVALID:
    "„{name}“ ergibt als Höchstzahl der Durchläufe {value}. Home Assistant verlangt eine ganze Zahl ab 2 und führt das so nicht aus. Es ist nichts gespeichert.",
  BLUEPRINT_RUN_MODE_INVALID:
    "„{name}“ ergibt den Modus „{value}“. Home Assistant kennt nur single, restart, queued und parallel und führt das so nicht aus. Es ist nichts gespeichert.",
  BLUEPRINT_RUN_MAX_EXCEEDED_INVALID:
    "„{name}“ ergibt als Meldung bei zu vielen Durchläufen (max_exceeded) „{value}“. Home Assistant kennt nur silent, critical, fatal, error, warning, warn, info, debug und notset und führt das so nicht aus. Es ist nichts gespeichert.",
  BLUEPRINT_TRACE_INVALID:
    "„{name}“ ergibt bei den gemerkten Durchläufen (trace) „{value}“. Home Assistant nimmt dort nur stored_traces, eine ganze Zahl ab 0, und führt das so nicht aus. Es ist nichts gespeichert.",
  BLUEPRINT_INITIAL_STATE_INVALID:
    "„{name}“ ergibt als Zustand beim Start von Home Assistant (initial_state) „{value}“. Home Assistant verlangt an oder aus (true/false, on/off, yes/no, 1/0) und führt das so nicht aus. Es ist nichts gespeichert.",
  BLUEPRINT_ICON_INVALID:
    "„{name}“ ergibt als Symbol (icon) „{value}“. Home Assistant verlangt die Form präfix:name ohne Leerzeichen, etwa mdi:home, und führt das so nicht aus. Es ist nichts gespeichert.",
  BLUEPRINT_FIELDS_INVALID:
    "„{name}“ ergibt bei den Feldern des Skripts (fields) „{value}“. Home Assistant nimmt je Feld nur name, description, example, default, advanced, required und einen selector mit genau einer Art und führt das so nicht aus. Es ist nichts gespeichert.",
  BLUEPRINT_TRIGGER_NAME_UNKNOWN:
    "Ein Auslöser liest „{name}“ ({step}). Das kennt Home Assistant beim Auslösen nicht, so startet keine Automation aus dieser Blueprint. Es ist nichts gespeichert.",
  BLUEPRINT_REPLACE_STILL:
    "Mit der neuen Fassung stünde {entityId} still, und das hat der Dialog nicht genannt. Es ist nichts ersetzt. Öffne „Bisherige ersetzen …“ noch einmal, dann nennt er es.",
  BLUEPRINT_NOT_CHECKED:
    "Home Assistant hat nicht geantwortet. Ob die Automationen mit der neuen Version laufen, ließ sich deshalb nicht prüfen. Es ist nichts gespeichert; versuch es gleich noch einmal.",
  BLUEPRINT_GOES_ALONG_REFUSED:
    "Mit der neuen Version würde „{entityId}“ stillstehen. Home Assistant lehnt sie ab: {reason}. Nichts gespeichert; bitte noch einmal ansehen und speichern.",
  BLUEPRINT_CANNOT_STAY:
    "„{entityId}“ kann nicht auf der bisherigen Version bleiben. Home Assistant lehnt sie dort ab: {reason}. Nichts gespeichert; bitte noch einmal ansehen und speichern.",
  BLUEPRINT_SWITCH_REFUSED:
    "Home Assistant nimmt „{entityId}“ auf der Kopie der bisherigen Version nicht an: {reason}. Die neue Version ist nicht gespeichert, alles läuft weiter wie bisher.",
  HELPER_NOT_DELETABLE:
    "{entityId} lässt sich hier nicht löschen. Template- und Gruppen-Helfer löschst du vorerst in Home Assistant.",
};
