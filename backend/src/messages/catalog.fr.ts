import type { Catalog } from "./catalog";

/** French texts (machine-assisted, improvements welcome). Placeholders like `{path}` come from `data.params`. */
export const CATALOG_FR: Catalog = {
  OK: "Terminé.",
  CREATED: "Créé.",
  VALIDATION_FAILED: "La saisie n'est pas valide.",
  NOT_FOUND: "Introuvable.",
  CONFLICT: "Cela entre en conflit avec l'état actuel.",
  REQUEST_FAILED: "La requête n'a pas pu être traitée.",
  PAYLOAD_TOO_LARGE: "C'est trop volumineux pour être envoyé.",
  INTERNAL_ERROR: "Une erreur inattendue s'est produite.",
  HA_TIMEOUT:
    "Home Assistant n'a pas répondu à temps. Rechargez pour voir si cela a quand même fonctionné.",
  HA_UNREACHABLE: "Home Assistant était brièvement injoignable. Réessayez.",
  HA_UNREACHABLE_SAVING:
    "Home Assistant était brièvement injoignable. Une partie est peut-être déjà enregistrée. Enregistrez à nouveau.",
  HA_ANSWER_TOO_LARGE:
    "La réponse de Home Assistant est trop volumineuse (plus de {maxMb} Mo), HomeAce n'ouvre donc pas ce déroulement. Modifiez-le directement dans Home Assistant.",
  HA_ANSWER_TOO_LARGE_GENERAL:
    "La réponse de Home Assistant est trop volumineuse (plus de {maxMb} Mo). HomeAce ne l'a pas lue.",
  DEMO_LIMIT_REACHED:
    "La démo s'arrête ici : la maison de démo est pleine. Supprimez quelque chose ou redémarrez la démo. La vraie app n'a pas cette limite.",
  DEMO_UNAVAILABLE: "Non disponible dans la démo.",
  AUTH_REQUIRED: "Connectez-vous avec Home Assistant.",
  AUTH_KEY_MISSING: "Votre navigateur n'a pas conservé la connexion. Veuillez vous reconnecter.",
  AUTH_HA_UNREACHABLE:
    "Home Assistant est injoignable pour confirmer votre connexion. Réessayez dans un instant.",
  ADMIN_ONLY: "HomeAce Studio est réservé aux administrateurs de Home Assistant.",
  ADMIN_CHECK_WAITING: "Home Assistant ne répond pas pour le moment.",
  HA_TOKEN_REFUSED:
    "Home Assistant a refusé le jeton d'accès de HomeAce (HA_TOKEN). Vérifiez le jeton et redémarrez HomeAce ; d'ici là, HomeAce ne redemande pas.",

  INVALID_VALUE: "Valeur non valide.",
  IS_NOT_EMPTY: "Ne doit pas être vide.",
  IS_STRING: "Doit être un texte.",
  MIN_LENGTH: "Le texte est trop court.",
  MAX_LENGTH: "Le texte est trop long.",
  IS_IN: "Cette valeur n'est pas autorisée.",
  IS_OBJECT: "Structure non valide.",
  IS_BOOLEAN: "Doit être oui ou non.",
  IS_ARRAY: "Doit être une liste.",
  MATCHES: "N'a pas le format attendu.",

  ENTRY_NOT_FOUND: "Home Assistant n'a pas d'élément {entityId}.",
  ENTRY_RENAMED: "ID d'entité modifié.",
  ENTRY_DUPLICATED: "Copie créée.",
  ENTRY_ID_INVALID:
    "« {entityId} » ne convient pas comme ID d'entité : uniquement des minuscules, des chiffres et _, même domaine qu'avant.",
  ENTRY_ID_TAKEN: "L'ID d'entité « {entityId} » existe déjà.",
  ENTRY_ID_CIRCLE:
    "Le groupe « {name} » cite déjà {entityId} parmi ses membres. Avec cet ID, un groupe se contiendrait lui-même. Veuillez en choisir un autre.",
  ENTRY_AREA_NEEDS_NAME:
    "Dans Home Assistant, une pièce propre exige un nom propre. Donnez un nom à l'élément, ou définissez la pièce sur l'appareil dans Home Assistant.",
  ENTRY_AREA_NEEDS_NAME_REST_SAVED:
    "Dans Home Assistant, une pièce propre exige un nom propre. Donnez un nom à l'élément, ou définissez la pièce sur l'appareil dans Home Assistant. Tout le reste est enregistré.",
  ENTRY_NAME_CHARACTERS:
    "Le nom contient un caractère de contrôle, comme une tabulation, ou un demi-caractère. Supprimez-le et enregistrez à nouveau.",
  ENTRY_FOLDER_CHARACTERS:
    "Le dossier « {name} » contient un caractère de contrôle, comme une tabulation. Renommez-le d’abord.",
  ENTRY_UPDATE_REFUSED: "Home Assistant ne l'a pas accepté : {reason}",
  ENTITY_NOT_FOUND: "Home Assistant n'a pas d'entité {entityId}.",
  ENTITY_ID_MALFORMED:
    "L'adresse ne contient aucun ID d'entité possible dans Home Assistant : uniquement des minuscules, des chiffres et _ avec un point, 255 caractères au plus.",
  ENTITY_ENABLE_BLOCKED_DEVICE:
    "L'appareil est désactivé. Tant qu'il l'est, l'entité reste désactivée ; activez d'abord l'appareil dans Home Assistant.",
  ENTITY_ENABLE_BLOCKED_INTEGRATION:
    "L'intégration est désactivée. Tant qu'elle l'est, l'entité reste désactivée ; activez d'abord l'intégration dans Home Assistant.",
  ENTITY_ENABLE_NO_EFFECT:
    "Home Assistant l'a accepté, mais l'entité est toujours désactivée. Le plus souvent, son appareil ou son intégration est désactivé.",
  ENTITY_DEVICE_CLASS_NOT_OFFERED:
    "Home Assistant ne propose pas « {deviceClass} » pour cette entité.",
  ENTITY_UNIT_NOT_OFFERED: "Home Assistant ne propose pas l'unité « {unit} » pour cette entité.",
  ENTITY_PRECISION_NOT_OFFERED: "Home Assistant ne propose pas de décimales pour cette entité.",
  ENTITY_NO_DEVICE: "Cette entité n'appartient à aucun appareil.",
  ENTITY_DEVICE_AREA_SAVED: "Pièce de l'appareil modifiée.",
  ENTITIES_BULK_DONE: "Terminé.",
  ENTITY_DEVICE_AREA_MISSING: "Indiquez la pièce voulue (ou aucune).",
  ENTRY_NOT_IN_REGISTRY:
    "{entityId} provient du YAML sans unique_id et ne peut pas être placé dans une catégorie.",
  ENTRY_MOVED: "Déplacé.",
  ENTRY_UPDATED: "Enregistré.",
  ENTRY_NAMES_ALIGNED: "Noms dans les fichiers alignés.",
  ENTRY_ACTION_DONE: "Terminé.",
  ENTRY_ACTION_UNSUPPORTED: "« {action} » ne fonctionne pas pour {entityId}.",
  ENTRY_ALREADY_RUNNING: "« {name} » est déjà en cours et n'a pas été relancé.",
  ENTRY_NOT_STARTED:
    "« {name} » n'a pas été lancé. La raison se trouve dans le journal de Home Assistant.",
  ENTRY_EXTRAS_SAVED: "Enregistré.",

  CATEGORY_PATH_INVALID:
    "« {path} » n'est pas un nom de catégorie valide. Aucun niveau ne doit être vide.",
  CATEGORY_NAME_TAKEN: "La catégorie « {path} » existe déjà.",
  CATEGORY_MOVE_INTO_ITSELF: "Une catégorie ne peut pas être déplacée dans elle-même.",
  CATEGORY_RENAMED: "Renommé.",
  CLEANUP_APPLIED: "Catégories converties.",
  CLEANUP_IGNORED: "Ne sera plus proposé.",
  CLEANUP_RESTORED: "Les propositions masquées sont de retour.",
  CLEANUP_DUPLICATE: "« {path} » figure plusieurs fois dans la liste.",

  AREA_CREATED: "Pièce créée.",
  AREA_UPDATED: "Pièce enregistrée.",
  AREA_DELETED: "Pièce supprimée.",
  AREA_NAME_TAKEN: "Il existe déjà une pièce « {name} ».",
  AREA_NOT_FOUND: "Home Assistant n'a pas (ou plus) cette pièce.",
  LABEL_CREATED: "Étiquette créée.",
  LABEL_UPDATED: "Étiquette enregistrée.",
  LABEL_DELETED: "Étiquette supprimée.",
  LABEL_NAME_TAKEN: "L'étiquette « {name} » existe déjà.",
  LABEL_NOT_FOUND: "Home Assistant n'a pas (ou plus) cette étiquette.",
  TOO_MANY_LABELS: "Au maximum {max} étiquettes par entrée.",

  FOLDER_CREATED: "Dossier créé.",
  FOLDER_DELETED: "Dossier supprimé.",
  FOLDER_EXISTS: "Le dossier « {path} » existe déjà.",
  FOLDER_NOT_FOUND: "Il n'y a pas de dossier « {path} ».",
  FOLDER_ORDER_SAVED: "Ordre enregistré.",
  FOLDER_COLOR_SAVED: "Couleur enregistrée.",

  HELPER_CREATED: "Entrée créée.",
  HELPER_SETTINGS_INVALID: "Le réglage « {field} » n'est pas valide.",
  HELPER_NOT_EDITABLE:
    "{entityId} ne peut pas encore être réglé ici. Les entrées de ce type viendront plus tard ; d'ici là, dans Home Assistant.",
  HELPER_SETTINGS_SAVED: "Réglages enregistrés dans Home Assistant.",
  HELPER_VALUE_SET: "Valeur définie.",
  HELPER_VALUE_INVALID: "L'entrée n'accepte pas cette valeur. Rien n'a été modifié.",
  HELPER_VALUE_NOT_NOW:
    "Ce n'est pas possible pour cette entrée en ce moment. Rien n'a été modifié.",
  HELPER_VALUE_NOT_TAKEN:
    "Home Assistant n'a pas pris la valeur en compte. Correspond-elle au motif de l'entrée ?",
  HELPER_VALUE_REFUSED: "Home Assistant ne l'a pas accepté. Rien n'a été modifié.",
  HELPER_VALUE_UNAVAILABLE:
    "Home Assistant n'a pas de valeur pour {entityId} en ce moment. Rien n'a été modifié.",
  GROUP_KIND_UNKNOWN: "Home Assistant ne propose pas ce type de groupe ici : {kind}.",
  GROUP_MEMBER_KIND: "{member} ne convient pas à ce type de groupe.",
  GROUP_MEMBER_MISSING: "{member} n'existe pas dans Home Assistant.",
  GROUP_TOO_MANY_MEMBERS: "Un groupe peut avoir au plus {max} membres ici.",
  GROUP_ONLY_IN_HA:
    "HomeAce Studio ne connaît pas encore le réglage « {field} ». Veuillez régler ce groupe dans Home Assistant.",
  GROUP_REFUSED: "Home Assistant n'a pas accepté le groupe. Rien n'a été modifié.",
  GROUP_CONTAINS_ITSELF: "Le groupe se contiendrait lui-même : {path}.",
  GROUP_UNCHECKABLE:
    "Le groupe {group} ne peut pas être lu pour le moment. Sans lui, impossible de vérifier si le groupe se contient lui-même ; rien n'a donc été enregistré.",
  SWITCH_AS_NOT_A_SWITCH:
    "{entityId} n'est pas un interrupteur activé dans Home Assistant. Seuls les interrupteurs peuvent s'afficher autrement.",
  SWITCH_AS_ALREADY: "{entityId} s'affiche déjà comme {helper}. Supprimez d'abord cette entrée.",
  SWITCH_AS_KIND_UNKNOWN: "Home Assistant ne propose pas ce type ici : {kind}.",
  SWITCH_AS_NO_INVERT:
    "Home Assistant n'inverse l'état que pour les ouvertures, les serrures et les vannes.",
  SWITCH_AS_REFUSED: "Home Assistant n'a pas créé l'entrée. Rien n'a été modifié.",
  TEMPLATE_KIND_UNKNOWN: "HomeAce Studio ne crée pas ce type d'entrée modèle : {kind}.",
  TEMPLATE_ONLY_IN_HA:
    "HomeAce Studio ne connaît pas encore le réglage « {field} ». Veuillez régler cette entrée modèle dans Home Assistant.",
  TEMPLATE_SETTING_LOCKED:
    "Cette version de Home Assistant ne permet plus de modifier le réglage « {field} » après la création de l'entrée. Rien n'a été modifié.",
  TEMPLATE_REFUSED: "Home Assistant n'a pas accepté l'entrée modèle. Rien n'a été modifié.",
  SCHEDULE_SHAPE: "Le planning de la semaine n’a pas la forme attendue. Rien n’a été modifié.",
  SCHEDULE_TIME:
    "Une heure du planning n’est pas valide : De doit précéder À, 24:00 seulement comme fin. Rien n’a été modifié.",
  SCHEDULE_OVERLAP: "Deux plages d’un même jour se chevauchent. Rien n’a été modifié.",
  SCHEDULE_TOO_MANY:
    "Trop de plages dans une journée (au plus {maxBlocks}) ou de valeurs supplémentaires sur une plage (au plus {maxData}). Rien n’a été modifié.",
  SCHEDULE_EXTRA_INVALID:
    "La valeur supplémentaire « {key} » ne convient pas : nom uniquement en a–z, 0–9 et _ (au plus 50 caractères, ni next_event, editable, friendly_name, icon), valeur texte (au plus 255 caractères), nombre ou oui/non. Rien n’a été modifié.",
  SCENE_SAVED: "Scène enregistrée dans Home Assistant.",
  SCENE_NOT_EDITABLE:
    "{entityId} ne peut pas être modifiée ici : la scène n'est pas dans scenes.yaml (elle provient par ex. d'un package).",
  SCENE_PREVIEW_SHOWN: "Les appareils affichent maintenant la scène.",
  SCENE_RESTORED: "Les appareils sont revenus à leur état précédent.",
  SCENE_TOO_MANY_DEVICES:
    "Dans HomeAce Studio, une scène peut avoir au plus {max} appareils. Modifiez les scènes plus grandes dans Home Assistant.",
  SCENE_VALUES_INVALID:
    "La scène contient des appareils ou des valeurs que Home Assistant ne peut pas accepter. Rien n'a été appliqué.",
  SCENE_HIDDEN_VALUE_LOST:
    "HomeAce Studio a été redémarré et ne connaît plus la valeur masquée de {entityId}. Rien n'a été appliqué ; rechargez la page et modifiez de nouveau la scène.",
  SCENE_HIDDEN_VALUE_OPEN:
    "La valeur de {entityId} est masquée, cette page ne la connaît plus. Rien n'a été appliqué ; rechargez la page et modifiez de nouveau la scène.",
  HELPER_DELETED: "Entrée supprimée.",
  FLOW_UNSUPPORTED:
    "{entityId} n'a pas de déroulement. Seules les automatisations et les scripts en ont un.",
  FLOW_SAVED: "Déroulement enregistré dans Home Assistant.",
  FLOW_CHANGED_IN_HA:
    "{entityId} a été modifié entre-temps dans Home Assistant. Rien n'a été enregistré ; enregistrer à nouveau écrase cette modification.",
  ENTRY_HANDED_ON:
    "Cet ID d'entité appartient désormais à une autre entrée dans Home Assistant. Rien n'a été enregistré.",
  ENTRY_HANDED_ON_CHANGE:
    "Cet ID d'entité appartient désormais à une autre entrée dans Home Assistant. Rien n'a été modifié.",
  ENTRY_HANDED_ON_DELETE:
    "Cet ID d'entité appartient désormais à une autre entrée dans Home Assistant. Rien n'a été supprimé.",
  ENTRY_HANDED_ON_MOVE:
    "Cet ID d'entité appartient désormais à une autre entrée dans Home Assistant. Rien n'a été déplacé.",
  ENTRY_HANDED_ON_DUPLICATE:
    "Cet ID d'entité appartient désormais à une autre entrée dans Home Assistant. Rien n'a été dupliqué.",
  ENTRY_HANDED_ON_RUN:
    "Cet ID d'entité appartient désormais à une autre entrée dans Home Assistant. Rien n'a été exécuté.",
  ENTRY_HANDED_ON_SWITCH:
    "Cet ID d'entité appartient désormais à une autre entrée dans Home Assistant. Rien n'a été allumé ni éteint.",
  ENTRY_HANDED_ON_RESTORE:
    "Cet ID d'entité appartient désormais à une autre entrée dans Home Assistant. Rien n'a été restauré.",
  ENTRY_HANDED_ON_CREATE:
    "Cet ID d'entité appartient désormais à une autre entrée dans Home Assistant. Rien n'a été créé.",
  FLOW_GONE: "{entityId} n'existe plus dans Home Assistant.",
  FLOW_DISABLED_ELSEWHERE:
    "{entityId} est désactivé dans Home Assistant et ne se trouve ni dans automations.yaml ni dans scripts.yaml. HomeAce ne peut le lire qu'une fois activé.",
  FLOW_NOT_EDITABLE:
    "{entityId} ne peut pas être modifié ni supprimé ici. Home Assistant ne le conserve pas dans automations.yaml ou scripts.yaml (il provient par ex. d'un package ou d'un blueprint).",
  NUMBER_NOT_EXACT:
    "Cette entrée contient un très grand nombre sans guillemets. HomeAce Studio ne pourrait l'enregistrer qu'arrondi et laisse donc l'entrée inchangée. Mettez-le entre guillemets dans le fichier YAML de Home Assistant.",
  FLOW_INVALID: "Home Assistant a refusé le déroulement : {reason}",
  FLOW_CREATED: "Créé dans Home Assistant.",
  TRACES_KEPT: "Home Assistant conserve désormais les {count} dernières exécutions.",
  VERSIONS_UNSUPPORTED:
    "{entityId} n’a pas de versions : seules les automatisations, scripts et scènes que HomeAce Studio peut modifier sont conservés.",
  VERSION_NOT_FOUND: "Cette version n’existe plus.",
  VERSION_NAMES_FULL: "{max} versions ont déjà un nom. Retirez d’abord le nom d’une autre.",
  VERSION_SAVED: "Enregistré.",
  VERSION_RESTORED: "Restauré. L’état précédent reste dans les versions.",
  VERSION_CLOSED: "Clôturé. La prochaine modification commence une nouvelle version.",
  VERSION_WOULD_DROP:
    "Cette version est plus ancienne que les {max} dernières et serait supprimée. Cela n’arrive qu’après votre confirmation.",
  BATTERY_SETTINGS_SAVED: "Enregistré. La vue des piles utilise les nouveaux réglages.",
  BATTERY_TYPE_SAVED: "Type de pile enregistré.",
  BATTERY_WATCH_SAVED: "Enregistré.",
  BATTERY_DEVICE_NOT_FOUND: "Cet appareil n’a pas de pile ou n’existe plus.",
  BATTERY_NOTIFY_CREATED: "Automatisation créée. Elle fonctionne aussi sans HomeAce.",
  BATTERY_NOTIFY_INVALID: "Ces réglages ne vont pas ensemble. Merci de les vérifier.",
  BATTERY_NOTIFY_TARGET_UNKNOWN: "Home Assistant ne propose pas ce moyen d’envoi en ce moment.",
  BATTERY_NOTIFY_TARGETS_SAVED:
    "Les destinataires sont enregistrés. Dans l’automatisation, seul le destinataire des messages a changé.",
  BATTERY_NOTIFY_MISSING: "La notification de pile n’existe plus. Configurez-la à nouveau.",
  TRASH_RESTORED: "{name} est de retour, recréé dans Home Assistant.",
  TRASH_NOT_KEPT:
    "Pas supprimé : HomeAce n’a pas pu garder de sauvegarde pour « Supprimés récemment ». Rien n’a été modifié. Pour le supprimer quand même, faites-le directement dans Home Assistant.",
  TRASH_NOT_FOUND: "Ceci n’est plus dans la corbeille.",
  FLOW_DELETED: "Supprimé dans Home Assistant.",

  MCP_SAVED: "Enregistré.",
  MCP_TOKEN_RENEWED: "Nouveau jeton créé. L'ancien ne fonctionne plus.",
  AI_PLAN_APPLIED: "Plan appliqué.",
  AI_PLAN_REJECTED: "Plan refusé.",
  AI_PLAN_NOT_FOUND: "Ce plan n'existe plus.",
  AI_PLAN_CLOSED: "Ce plan a déjà été tranché.",
  AI_OPERATION_FAILED: "Cette étape n'a pas fonctionné dans Home Assistant.",

  CHECKUP_IGNORED: "Ne sera plus signalé.",
  CHECKUP_RESTORED: "Les constats masqués sont de retour.",
  ENTITY_SORTING_SAVED: "Enregistré.",
  ENTITY_SORTING_MOVED: "Classé.",
  ENTITY_SORTING_UNDONE: "Annulé.",
  ENTITY_SORTING_RUN_NOT_FOUND: "Cette opération ne peut plus être annulée.",
  PREFERENCES_NO_USER:
    "Les paramètres par utilisateur n'existent que si HomeAce Studio est ouvert via Home Assistant.",
  PREFERENCE_INVALID: "Le paramètre « {name} » n'a pas de valeur valide.",
  THEMES_NO_USER:
    "Les thèmes personnels appartiennent à un utilisateur de Home Assistant ; sans connexion, ils restent dans le navigateur.",
  THEME_INVALID: "Ce n'est pas un thème valide.",
  THEME_LIMIT_REACHED:
    "{count} thèmes personnels au maximum. Supprimez-en un pour en ajouter un nouveau.",
  THEME_NOT_FOUND: "Ce thème n'existe plus.",
  BLUEPRINT_NOT_FOUND: "Home Assistant n'a pas (ou plus) ce blueprint.",
  BLUEPRINT_REFUSED: "HomeAce n'accepte pas ce blueprint.",
  BLUEPRINT_BUSY: "D'autres blueprints sont en cours de vérification. Réessayez dans un instant.",
  BLUEPRINT_PATH_INVALID: "« {path} » ne convient pas comme nom de fichier.",
  BLUEPRINT_EXISTS: "« {path} » existe déjà.",
  BLUEPRINT_INVALID: "Home Assistant n’accepte pas ce blueprint : {reason}",
  BLUEPRINT_IN_USE: "« {path} » est encore utilisé et ne peut pas être supprimé.",
  BLUEPRINT_SAVED: "Blueprint enregistré.",
  BLUEPRINT_DELETED: "Blueprint supprimé.",
  BLUEPRINT_COPY_RESTORED: "Fichier recréé.",
  BLUEPRINT_VALUES_INVALID: "La valeur de « {input} » ne convient pas ainsi.",
  BLUEPRINT_VALUES_MISSING: "Il manque encore des valeurs dont ce blueprint a besoin.",
  BLUEPRINT_NEEDS_NEWER_HA:
    "Nécessite un Home Assistant plus récent. Le blueprint indique Home Assistant {minVersion} comme version minimale, la vôtre est {haVersion}. « Créer dans HA » ne fonctionnera qu’après une mise à jour.",
  BLUEPRINT_NOT_USED: "« {entityId} » n'est pas fait à partir d'un blueprint.",
  BLUEPRINT_VALUES_SAVED: "Valeurs enregistrées.",
  BLUEPRINT_VERSION_INVALID: "Impossible de passer à la version {number}.",
  BLUEPRINT_VERSIONS_BROKEN:
    "Le fichier des versions de ce blueprint est endommagé ({file}). Le blueprint et ses automatisations continuent de fonctionner ; il ne pourra être enregistré ou supprimé qu’après avoir recommencé l’historique dans l’onglet « Versions ».",
  BLUEPRINT_VERSIONS_RESTARTED:
    "Historique des versions recommencé. Le fichier endommagé est conservé à côté.",
  BLUEPRINT_VERSION_SAVED: "Nouvelle version enregistrée.",
  BLUEPRINT_MOVED: "Changement effectué.",
  BLUEPRINT_ADOPTED: "Changement effectué.",
  BLUEPRINT_ADOPT_DIFFERS:
    "Avec le blueprint, « {entityId} » fonctionnerait autrement qu’aujourd’hui. Veuillez confirmer explicitement.",
  BLUEPRINT_ALREADY_USED: "« {entityId} » fonctionne déjà à partir d’un blueprint.",
  BLUEPRINT_ADOPT_NOT_ORIGIN:
    "« {entityId} » ne peut pas passer sur ce blueprint : seule l’automatisation à partir de laquelle il a été créé le peut.",
  BLUEPRINT_VERSIONS_DROP_CHANGED:
    "L’enregistrement supprimerait maintenant d’autres versions que celles annoncées ({numbers}). Rien n’a été enregistré ; veuillez revérifier et enregistrer.",
  BLUEPRINT_GOES_ALONG_MISSING:
    "« {entityId} » fonctionne désormais avec ce blueprint et n’aurait aucune valeur pour {names} avec la nouvelle version : elle serait à l’arrêt. Rien n’a été enregistré ; veuillez revérifier et enregistrer.",
  BLUEPRINT_OUTSIDE_UNREADABLE:
    "Le fichier de ce blueprint a été modifié en dehors de HomeAce et ne peut plus être lu. Rien n'a été enregistré ; veuillez revérifier : enregistrer l'écrase.",
  BLUEPRINT_ON_OTHER_VERSION:
    "« {entityId} » tourne désormais sur une autre version de ce blueprint, par exemple après un enregistrement dans une autre fenêtre. Rien n’a été enregistré ; veuillez revérifier et enregistrer.",
  BLUEPRINT_UNFINISHED:
    "Une étape du déroulement n’est pas encore remplie ({step}). Home Assistant ne chargerait aucune automatisation avec elle. Rien n’a été enregistré.",
  BLUEPRINT_VERSION_UNFINISHED:
    "Une étape du blueprint « {name} » n’est pas encore remplie ({step}). D’ici là, Home Assistant ne charge rien de ce qui en est issu. Remplissez-la dans le blueprint et enregistrez-le.",
  BLUEPRINT_FOREIGN_UNFINISHED:
    "Une étape du blueprint « {name} » n’est pas encore remplie ({step}). D’ici là, Home Assistant ne charge rien de ce qui en est issu. Il vient de l’extérieur et ne peut pas être modifié dans HomeAce : récupérez une version complète là d’où il vient et remplacez l’ancien par celle-ci (« Récupérer un blueprint »).",
  BLUEPRINT_VALUE_FIXED_ONLY:
    "« {name} » a besoin ici d’une valeur fixe : un déclencheur du blueprint la lit, et Home Assistant n’y calcule ni entrée ni formule. Rien n’a été enregistré.",
  BLUEPRINT_RUN_MAX_INVALID:
    "« {name} » fixe le nombre maximal d’exécutions à {value}. Home Assistant exige un nombre entier d’au moins 2 et ne l’exécute pas ainsi. Rien n’a été enregistré.",
  BLUEPRINT_RUN_MODE_INVALID:
    "« {name} » fixe le mode à « {value} ». Home Assistant ne connaît que single, restart, queued et parallel et ne l’exécute pas ainsi. Rien n’a été enregistré.",
  BLUEPRINT_RUN_MAX_EXCEEDED_INVALID:
    "« {name} » fixe le message en cas de trop d’exécutions (max_exceeded) à « {value} ». Home Assistant ne connaît que silent, critical, fatal, error, warning, warn, info, debug et notset et ne l’exécute pas ainsi. Rien n’a été enregistré.",
  BLUEPRINT_TRACE_INVALID:
    "« {name} » donne « {value} » pour les exécutions conservées (trace). Home Assistant n’y accepte que stored_traces, un nombre entier à partir de 0, et ne l’exécute pas ainsi. Rien n’a été enregistré.",
  BLUEPRINT_INITIAL_STATE_INVALID:
    "« {name} » fixe l’état au démarrage de Home Assistant (initial_state) à « {value} ». Home Assistant demande activé ou désactivé (true/false, on/off, yes/no, 1/0) et ne l’exécute pas ainsi. Rien n’a été enregistré.",
  BLUEPRINT_ICON_INVALID:
    "« {name} » fixe l’icône (icon) à « {value} ». Home Assistant demande la forme préfixe:nom sans espace, comme mdi:home, et ne l’exécute pas ainsi. Rien n’a été enregistré.",
  BLUEPRINT_FIELDS_INVALID:
    "« {name} » donne « {value} » dans les champs du script (fields). Home Assistant n’accepte par champ que name, description, example, default, advanced, required et un selector d’un seul type, et ne l’exécute pas ainsi. Rien n’a été enregistré.",
  BLUEPRINT_TRIGGER_NAME_UNKNOWN:
    "Un déclencheur lit « {name} » ({step}). Home Assistant ne le connaît pas au moment du déclenchement, aucune automatisation de ce blueprint ne démarrerait. Rien n’a été enregistré.",
  BLUEPRINT_REPLACE_STILL:
    "Avec la nouvelle version, {entityId} serait à l’arrêt, et la boîte de dialogue ne l’a pas indiqué. Rien n’a été remplacé. Rouvrez « Remplacer l’actuel … », elle l’indiquera alors.",
  BLUEPRINT_NOT_CHECKED:
    "Home Assistant n’a pas répondu ; impossible donc de vérifier si les automatisations fonctionnent avec la nouvelle version. Rien n’a été enregistré ; réessayez dans un instant.",
  BLUEPRINT_GOES_ALONG_REFUSED:
    "Avec la nouvelle version, « {entityId} » s’arrêterait. Home Assistant la refuse : {reason}. Rien n’a été enregistré ; veuillez revérifier et enregistrer.",
  BLUEPRINT_CANNOT_STAY:
    "« {entityId} » ne peut pas rester sur la version actuelle. Home Assistant la refuse : {reason}. Rien n’a été enregistré ; veuillez revérifier et enregistrer.",
  BLUEPRINT_SWITCH_REFUSED:
    "Home Assistant n'accepte pas « {entityId} » sur la copie de la version précédente : {reason}. La nouvelle version n’est pas enregistrée, tout continue comme avant.",
  HELPER_NOT_DELETABLE:
    "{entityId} ne peut pas être supprimé ici. Pour l'instant, supprimez les entrées de type modèle et groupe dans Home Assistant.",
};
