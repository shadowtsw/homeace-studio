import type { AppLocale } from "@/i18n";

/** A text in every UI language; the type makes a missing language a build error. */
export type LocalizedText = Record<AppLocale, string>;

/**
 * Where "Zeigen" takes the user: the settings window ("Über HomeAce", "Allgemein" or "Aussehen"),
 * the helpers, scenes or entities in the list, the check-up (its cards, or the battery card), or the
 * Blueprints page.
 */
export type WhatsNewTarget =
  | "settings"
  | "general"
  | "appearance"
  | "helpers"
  | "scenes"
  | "entities"
  | "checkup"
  | "battery"
  | "blueprints";

export type WhatsNewItem = {
  /** MDI icon class, e.g. "mdi-gift-outline". */
  icon: string;
  title: LocalizedText;
  text: LocalizedText;
  show?: WhatsNewTarget;
};

export type WhatsNewRelease = {
  /** The release version, as in homeace-studio/config.yaml. */
  version: string;
  /** 3–6 highlights in plain words; the changelog has the rest. */
  items: WhatsNewItem[];
  /** Smaller changes not listed; shown as "… and N smaller improvements". */
  more?: number;
};

/** Users of this version or older never saw "What's new"; their first update shows it. */
export const LAST_VERSION_WITHOUT_WHATS_NEW = "0.13.0";

/** All changes of every release, for "Alle Änderungen". */
export const RELEASES_URL = "https://github.com/shadowtsw/homeace-studio/releases";

/**
 * The highlights per release, newest first. Part of every release next to the changelog, written in
 * plain words for users and in every UI language (keys.spec.ts checks that the release version has
 * an entry).
 */
export const WHATS_NEW: readonly WhatsNewRelease[] = [
  {
    version: "0.18.0",
    items: [
      {
        icon: "mdi-tab",
        title: {
          de: "Mehrere Einträge in Tabs",
          en: "Several entries in tabs",
          fr: "Plusieurs entrées dans des onglets",
          es: "Varias entradas en pestañas",
          ru: "Несколько записей во вкладках",
        },
        text: {
          de: "Halte bis zu fünf Einträge gleichzeitig offen und wechsle mit einem Klick zwischen ihnen. „+“ öffnet einen neuen Tab, und du kannst Einträge aus der Liste hineinziehen. Nach dem Neuladen sind deine Tabs wieder da. Brauchst du sie nicht, schaltest du sie unter „Allgemein“ aus.",
          en: "Keep up to five entries open at once and switch between them with a click. “+” opens a new tab, and you can drag entries in from the list. After a reload your tabs are back. If you do not need them, switch them off under “General”.",
          fr: "Gardez jusqu'à cinq entrées ouvertes à la fois et passez de l'une à l'autre d'un clic. « + » ouvre un nouvel onglet, et vous pouvez y faire glisser des entrées depuis la liste. Après un rechargement, vos onglets sont de retour. Si vous n'en avez pas besoin, désactivez-les sous « Général ».",
          es: "Mantén hasta cinco entradas abiertas a la vez y cambia entre ellas con un clic. “+” abre una pestaña nueva, y puedes arrastrar entradas desde la lista. Tras recargar, tus pestañas vuelven a estar ahí. Si no las necesitas, desactívalas en “General”.",
          ru: "Держите открытыми до пяти записей сразу и переключайтесь между ними одним щелчком. «+» открывает новую вкладку, и записи можно перетаскивать туда из списка. После перезагрузки ваши вкладки снова на месте. Если они не нужны, выключите их в разделе «Общие».",
        },
        show: "general",
      },
      {
        icon: "mdi-docker",
        title: {
          de: "HomeAce im eigenen Container",
          en: "HomeAce in your own container",
          fr: "HomeAce dans votre propre conteneur",
          es: "HomeAce en tu propio contenedor",
          ru: "HomeAce в собственном контейнере",
        },
        text: {
          de: "Für ein Home Assistant ohne Apps läuft HomeAce jetzt auch in deinem eigenen Docker-Container. Du meldest dich mit deinem Home-Assistant-Konto an. Die Anleitung steht in der Dokumentation.",
          en: "For a Home Assistant without apps, HomeAce now also runs in your own Docker container. You log in with your Home Assistant account. The documentation has the guide.",
          fr: "Pour un Home Assistant sans applications, HomeAce fonctionne désormais aussi dans votre propre conteneur Docker. Vous vous connectez avec votre compte Home Assistant. Le guide se trouve dans la documentation.",
          es: "Para un Home Assistant sin aplicaciones, HomeAce ahora también funciona en tu propio contenedor Docker. Inicias sesión con tu cuenta de Home Assistant. La guía está en la documentación.",
          ru: "Если в вашем Home Assistant нет приложений, HomeAce теперь работает и в собственном контейнере Docker. Вход выполняется с учётной записью Home Assistant. Инструкция есть в документации.",
        },
      },
      {
        icon: "mdi-tune",
        title: {
          de: "Helfer direkt einstellen",
          en: "Set a helper right here",
          fr: "Régler une entrée directement",
          es: "Ajusta un ayudante aquí mismo",
          ru: "Вспомогательные элементы настраиваются сразу",
        },
        text: {
          de: "Unter „Wert“ stellst du Zahl, Text, Auswahl, Datum und Uhrzeit, Zähler und Timer direkt in HomeAce ein.",
          en: "Under “Value” you set numbers, texts, selections, date and time, counters and timers right in HomeAce.",
          fr: "Sous « Valeur », vous réglez nombres, textes, sélections, date et heure, compteurs et minuteurs directement dans HomeAce.",
          es: "En “Valor” ajustas números, textos, selecciones, fecha y hora, contadores y temporizadores directamente en HomeAce.",
          ru: "В разделе «Значение» можно задать число, текст, вариант, дату и время, счётчик и таймер прямо в HomeAce.",
        },
        show: "helpers",
      },
      {
        icon: "mdi-function-variant",
        title: {
          de: "Werte aus Helfer oder Formel",
          en: "Values from a helper or formula",
          fr: "Valeurs issues d'une entrée ou d'une formule",
          es: "Valores de un ayudante o una fórmula",
          ru: "Значения из вспомогательного элемента или формулы",
        },
        text: {
          de: "In Aktionen und beim Ausfüllen einer Blueprint kann ein Wert aus einem Helfer oder einer Formel kommen. Das Formel-Fenster zeigt auch die Attribute einer Entität.",
          en: "In actions and while you fill in a blueprint, a value can come from a helper or a formula. The formula window also shows the attributes of an entity.",
          fr: "Dans les actions et en remplissant un blueprint, une valeur peut venir d'une entrée ou d'une formule. La fenêtre de formule montre aussi les attributs d'une entité.",
          es: "En las acciones y al rellenar un blueprint, un valor puede venir de un ayudante o de una fórmula. La ventana de fórmulas también muestra los atributos de una entidad.",
          ru: "В действиях и при заполнении проекта значение может поступать из вспомогательного элемента или формулы. В окне формулы видны и атрибуты объекта.",
        },
      },
    ],
    more: 34,
  },
  {
    version: "0.17.3",
    items: [
      {
        icon: "mdi-history",
        title: {
          de: "Versionen bleiben beisammen",
          en: "Versions stay together",
          fr: "Les versions restent ensemble",
          es: "Las versiones siguen juntas",
          ru: "Версии остаются вместе",
        },
        text: {
          de: "Wechselst du zwischen der Preview und der normalen App, stehen ältere Fassungen deiner eigenen Blueprint nicht mehr als eigene Blueprints in der Liste, sondern bei ihr unter „Versionen“. Kennt die App die Zeit einer Version nicht, steht dort „Zeit unbekannt“.",
          en: "If you switch between the Preview and the normal app, older versions of your own blueprint no longer show as blueprints of their own in the list, but with it under “Versions”. If the app does not know when a version was made, it says “Time unknown”.",
          fr: "Si vous passez de l'aperçu à l'application normale ou inversement, les anciennes versions de votre propre blueprint n'apparaissent plus comme des blueprints à part dans la liste, mais avec lui sous « Versions ». Si l'application ne connaît pas l'heure d'une version, « Heure inconnue » s'affiche.",
          es: "Si cambias entre la vista previa y la aplicación normal, las versiones anteriores de tu propio blueprint ya no aparecen como blueprints aparte en la lista, sino con él en «Versiones». Si la aplicación no conoce la hora de una versión, se muestra «Hora desconocida».",
          ru: "Если вы переключаетесь между превью и обычным приложением, прежние версии вашего собственного проекта больше не стоят в списке отдельными проектами, а находятся при нём в разделе «Версии». Если приложению неизвестно время версии, там написано «Время неизвестно».",
        },
        show: "blueprints",
      },
      {
        icon: "mdi-map-marker-path",
        title: {
          de: "Durchläufe zeigen die richtigen Bausteine",
          en: "Runs mark the right blocks",
          fr: "Les exécutions marquent les bons blocs",
          es: "Las ejecuciones marcan los bloques correctos",
          ru: "Запуски отмечают нужные блоки",
        },
        text: {
          de: "„Im Ablauf zeigen“ markiert jetzt auch bei Automationen aus einer Blueprint, welche Bausteine ein Durchlauf erreicht hat. Lief er auf einer älteren Fassung, markiert er keine Bausteine von heute und sagt, warum.",
          en: "“Show on the flow” now also marks the blocks a run reached in automations made from a blueprint. If the run was made on an older version, it marks none of today's blocks and says why.",
          fr: "« Afficher sur le déroulement » marque maintenant aussi, dans les automatisations créées à partir d'un blueprint, les blocs atteints par une exécution. Si elle a eu lieu sur une ancienne version, elle ne marque aucun bloc actuel et indique pourquoi.",
          es: "«Mostrar en el flujo» ahora también marca, en las automatizaciones creadas a partir de un blueprint, los bloques a los que llegó una ejecución. Si se hizo con una versión anterior, no marca ningún bloque actual y dice por qué.",
          ru: "«Показать в логике» теперь и в автоматизациях из проекта отмечает, до каких блоков дошёл запуск. Если запуск был на прежней версии, он не отмечает сегодняшние блоки и объясняет почему.",
        },
      },
      {
        icon: "mdi-tag-text-outline",
        title: {
          de: "Gleiche Namen, klar unterschieden",
          en: "Same names, easy to tell apart",
          fr: "Mêmes noms, faciles à distinguer",
          es: "Mismos nombres, fáciles de distinguir",
          ru: "Одинаковые имена легко различить",
        },
        text: {
          de: "Tragen zwei Entitäten denselben Namen, steht ihre Entity-ID daneben: in Listen, Auswahl-Fenstern, im Ablauf und auf den Kacheln einer Blueprint.",
          en: "When two entities share a name, their entity ID shows beside it: in lists, pickers, the flow and on the tiles of a blueprint.",
          fr: "Quand deux entités portent le même nom, leur ID d'entité s'affiche à côté : dans les listes, les fenêtres de sélection, le déroulement et sur les tuiles d'un blueprint.",
          es: "Cuando dos entidades tienen el mismo nombre, su ID de entidad aparece al lado: en las listas, las ventanas de selección, el flujo y en las fichas de un blueprint.",
          ru: "Если у двух объектов одинаковое имя, рядом стоит их ID объекта: в списках, окнах выбора, в логике и на плитках проекта.",
        },
        show: "entities",
      },
      {
        icon: "mdi-identifier",
        title: {
          de: "Auslöser-IDs gehen mit",
          en: "Trigger IDs follow along",
          fr: "Les ID de déclencheur suivent",
          es: "Los ID de desencadenante acompañan",
          ru: "ID триггера идёт следом",
        },
        text: {
          de: "Änderst du den Wert eines Auslösers, folgt die vorgeschlagene ID, und jede Bedingung „Ausgelöst durch“ zieht mit. Bleibt eine ID stehen, steht daneben, warum.",
          en: "If you change a trigger's value, the suggested ID follows, and every “Triggered by” condition goes along. If an ID stays as it is, it says why.",
          fr: "Si vous changez la valeur d'un déclencheur, l'ID proposé suit, et chaque condition « Déclenché par » suit aussi. Si un ID reste tel quel, la raison est indiquée à côté.",
          es: "Si cambias el valor de un desencadenante, el ID propuesto lo sigue, y cada condición «Desencadenado por» lo sigue también. Si un ID se queda como está, se indica por qué.",
          ru: "Если вы меняете значение триггера, предложенный ID следует за ним, и каждое условие «Сработал триггер» обновляется вместе с ним. Если ID остаётся прежним, рядом написано почему.",
        },
      },
      {
        icon: "mdi-run-fast",
        title: {
          de: "Laufende Durchläufe vorher sehen",
          en: "See running automations first",
          fr: "Voir d'abord ce qui est en cours",
          es: "Ver primero lo que está en marcha",
          ru: "Сначала видно, что выполняется",
        },
        text: {
          de: "Würde Speichern, Umbenennen, Ersetzen oder Zurückholen einen laufenden Durchlauf abbrechen, steht „Läuft gerade“ schon vor dem Klick da.",
          en: "If saving, renaming, replacing or bringing back would end a run, “Running right now” shows before you click.",
          fr: "Si enregistrer, renommer, remplacer ou restaurer devait interrompre une exécution, « En cours » s'affiche avant le clic.",
          es: "Si guardar, renombrar, reemplazar o recuperar fuera a interrumpir una ejecución, «En marcha» aparece antes del clic.",
          ru: "Если сохранение, переименование, замена или восстановление прервёт запуск, «Сейчас выполняется» видно ещё до нажатия.",
        },
      },
    ],
    more: 17,
  },
  {
    version: "0.17.2",
    items: [
      {
        icon: "mdi-clipboard-alert-outline",
        title: {
          de: "Unfertige Schritte fallen sofort auf",
          en: "Unfinished steps show right away",
          fr: "Les étapes inachevées se voient tout de suite",
          es: "Los pasos sin terminar se ven enseguida",
          ru: "Незаконченные шаги видны сразу",
        },
        text: {
          de: "Fehlt im Ablauf deiner eigenen Blueprint noch etwas, steht es neben „In HA speichern“, und gespeichert wird erst, wenn alles ausgefüllt ist. Auch „Template“ lässt sich dort jetzt ausfüllen.",
          en: "If something is still missing in the flow of your own blueprint, it says so next to “Save to HA”, and it is saved only when everything is filled in. “Template” can now be filled in there, too.",
          fr: "S'il manque encore quelque chose dans le déroulement de votre propre blueprint, c'est indiqué à côté de « Enregistrer dans HA », et l'enregistrement n'est possible que lorsque tout est rempli. « Modèle » peut maintenant y être rempli aussi.",
          es: "Si aún falta algo en el flujo de tu propio blueprint, se indica junto a «Guardar en HA», y solo se guarda cuando todo está rellenado. Ahora también se puede rellenar «Plantilla» ahí.",
          ru: "Если в логике вашего собственного проекта чего-то ещё не хватает, это написано рядом с «Сохранить в HA», и сохранить можно, только когда всё заполнено. «Шаблон» там теперь тоже можно заполнить.",
        },
        show: "blueprints",
      },
      {
        icon: "mdi-shield-check-outline",
        title: {
          de: "Neue Version, und alles läuft weiter",
          en: "A new version, and everything keeps running",
          fr: "Nouvelle version, et tout continue de fonctionner",
          es: "Nueva versión, y todo sigue funcionando",
          ru: "Новая версия, и всё продолжает работать",
        },
        text: {
          de: "Würde Home Assistant eine Automation mit der neuen Version deiner Blueprint nicht laden, bleibt sie auf ihrer bisherigen, und du siehst den Grund. Steht schon eine still, geht sie beim nächsten Speichern mit.",
          en: "If Home Assistant would not load an automation with the new version of your blueprint, it stays on the version it has, and you see why. One that already stands still goes along with the next save.",
          fr: "Si Home Assistant ne chargeait pas une automatisation avec la nouvelle version de votre blueprint, elle reste sur sa version actuelle, et vous voyez pourquoi. Une automatisation déjà à l'arrêt suit au prochain enregistrement.",
          es: "Si Home Assistant no cargara una automatización con la nueva versión de tu blueprint, se queda en la versión que tiene, y ves el motivo. Si alguna ya está parada, pasa a la nueva al guardar la próxima vez.",
          ru: "Если Home Assistant не загрузил бы автоматизацию с новой версией вашего проекта, она остаётся на прежней, и вы видите причину. Та, что уже стоит, перейдёт при следующем сохранении.",
        },
      },
      {
        icon: "mdi-play-circle-outline",
        title: {
          de: "„Ausführen“ sagt, was los ist",
          en: "“Run” says what is going on",
          fr: "« Exécuter » dit ce qui se passe",
          es: "«Ejecutar» dice lo que pasa",
          ru: "«Выполнить» говорит, что происходит",
        },
        text: {
          de: "Läuft eine Automation länger, kommt keine Fehlermeldung mehr. Läuft sie schon oder wurde sie nicht gestartet, steht es da.",
          en: "When an automation takes longer, there is no error message any more. If it is already running or was not started, it says so.",
          fr: "Quand une automatisation dure plus longtemps, il n'y a plus de message d'erreur. Si elle est déjà en cours ou n'a pas été lancée, c'est indiqué.",
          es: "Cuando una automatización tarda más, ya no aparece un mensaje de error. Si ya está en marcha o no se inició, se indica.",
          ru: "Если автоматизация выполняется дольше, сообщения об ошибке больше нет. Если она уже выполняется или не была запущена, об этом написано.",
        },
      },
    ],
    more: 3,
  },
  {
    version: "0.17.1",
    items: [
      {
        icon: "mdi-content-save-check-outline",
        title: {
          de: "Beim Speichern geht nichts mehr verloren",
          en: "Nothing gets lost while saving",
          fr: "Plus rien ne se perd pendant l'enregistrement",
          es: "Ya no se pierde nada al guardar",
          ru: "При сохранении больше ничего не теряется",
        },
        text: {
          de: "Was du während des Speicherns änderst, bleibt erhalten und wartet auf das nächste „In HA speichern“. Nennt das Ziel einer Blueprint einen Bereich oder ein Gerät, bleibt das stehen, auch wenn du eine Lampe dazunimmst.",
          en: "What you change while something is being saved stays and waits for the next “Save to HA”. If a blueprint's target names an area or a device, it stays there when you add a light.",
          fr: "Ce que vous changez pendant un enregistrement est conservé et attend le prochain « Enregistrer dans HA ». Si la cible d'un blueprint nomme une pièce ou un appareil, elle les garde quand vous ajoutez une lampe.",
          es: "Lo que cambias mientras se guarda se conserva y espera al siguiente «Guardar en HA». Si el objetivo de un blueprint nombra un área o un dispositivo, los mantiene cuando añades una luz.",
          ru: "То, что вы меняете во время сохранения, остаётся и ждёт следующего «Сохранить в HA». Если цель проекта называет пространство или устройство, они остаются, когда вы добавляете лампу.",
        },
      },
      {
        icon: "mdi-content-copy",
        title: {
          de: "Duplizieren und Löschen direkt am Baustein",
          en: "Duplicate and delete right at the block",
          fr: "Dupliquer et supprimer directement sur le bloc",
          es: "Duplicar y eliminar directamente en el bloque",
          ru: "Дублировать и удалять прямо у блока",
        },
        text: {
          de: "Im Ablauf stehen beide Knöpfe rechts in der Zeile, sobald du darüberfährst. Und „Rückgängig“ holt einen gelöschten Baustein zurück.",
          en: "In the flow, both buttons are at the right of the row as soon as you point at it. And “Undo” brings a deleted block back.",
          fr: "Dans le déroulement, les deux boutons sont à droite de la ligne dès que vous la survolez. Et « Annuler » ramène un bloc supprimé.",
          es: "En el flujo, los dos botones están a la derecha de la fila en cuanto pasas por encima. Y «Deshacer» recupera un bloque eliminado.",
          ru: "В логике обе кнопки стоят справа в строке, как только вы наводите на неё указатель. А «Отменить» возвращает удалённый блок.",
        },
      },
      {
        icon: "mdi-drag-variant",
        title: {
          de: "Kacheln durch Ziehen neu belegen",
          en: "Drag something new onto a tile",
          fr: "Glisser autre chose sur une tuile",
          es: "Arrastrar algo nuevo a una tarjeta",
          ru: "Перетащить на плитку что-то другое",
        },
        text: {
          de: "Auch bei einer Automation, die schon eine Blueprint nutzt, ziehst du ein anderes Gerät, einen Helfer oder eine Szene einfach aus der Liste auf die Kachel.",
          en: "Also in an automation that already uses a blueprint, you simply drag another device, a helper or a scene from the list onto the tile.",
          fr: "Aussi dans une automatisation qui utilise déjà un blueprint, glissez simplement un autre appareil, une entrée ou une scène de la liste sur la tuile.",
          es: "También en una automatización que ya usa un blueprint, arrastra simplemente otro dispositivo, un ayudante o una escena de la lista a la tarjeta.",
          ru: "И в автоматизации, которая уже использует проект, просто перетащите из списка на плитку другое устройство, вспомогательный элемент или сцену.",
        },
      },
      {
        icon: "mdi-sort-variant",
        title: {
          de: "Das Nächstliegende steht oben",
          en: "What is closest comes first",
          fr: "Le plus proche vient en premier",
          es: "Lo más cercano aparece primero",
          ru: "Самое близкое стоит первым",
        },
        text: {
          de: "Füllst du eine Blueprint aus, beginnt die Liste mit dem, was deinem Ordner oder Bereich am nächsten ist. Der Rest folgt unter Überschriften, die du zuklappen kannst.",
          en: "When you fill in a blueprint, the list starts with what is closest to your folder or area. The rest follows under headings that you can fold.",
          fr: "Quand vous remplissez un blueprint, la liste commence par ce qui est le plus proche de votre dossier ou de votre pièce. Le reste suit sous des titres que vous pouvez replier.",
          es: "Al rellenar un blueprint, la lista empieza por lo más cercano a tu carpeta o área. El resto sigue bajo títulos que puedes contraer.",
          ru: "Когда вы заполняете проект, список начинается с того, что ближе всего к вашей папке или пространству. Остальное идёт под заголовками, которые можно свернуть.",
        },
      },
      {
        icon: "mdi-play-circle-outline",
        title: {
          de: "Anleitung mit kurzen Filmen",
          en: "Guide with short clips",
          fr: "Guide avec de courts films",
          es: "Guía con vídeos cortos",
          ru: "Руководство с короткими видео",
        },
        text: {
          de: "Die Einstellungen führen dich zur Anleitung im Netz: jeder Schritt mit einem kurzen Film.",
          en: "The settings take you to the guide on the web: every step with a short clip.",
          fr: "Les paramètres vous mènent au guide en ligne : chaque étape avec un court film.",
          es: "Los ajustes te llevan a la guía en la web: cada paso con un vídeo corto.",
          ru: "Из настроек можно перейти к руководству в интернете: каждый шаг с коротким видео.",
        },
        show: "settings",
      },
    ],
    more: 8,
  },
  {
    version: "0.17.0",
    items: [
      {
        icon: "mdi-floor-plan",
        title: {
          de: "Blueprints lesen, verwenden und holen",
          en: "Read, use and get blueprints",
          fr: "Lire, utiliser et récupérer des blueprints",
          es: "Leer, usar y traer blueprints",
          ru: "Читать, использовать и получать проекты",
        },
        text: {
          de: "Jede Blueprint liest sich in Worten. „Verwenden“ macht daraus eine Automation oder ein Skript, „Blueprint holen“ bringt neue per Link, Datei oder Text.",
          en: "Every blueprint reads in plain words. “Use” turns it into an automation or a script, and “Get blueprint” brings new ones from a link, a file or a text.",
          fr: "Chaque blueprint se lit en mots simples. « Utiliser » en fait une automatisation ou un script, et « Récupérer un blueprint » en apporte de nouveaux depuis un lien, un fichier ou un texte.",
          es: "Cada blueprint se lee con palabras sencillas. «Usar» lo convierte en una automatización o un script, y «Traer blueprint» trae nuevos desde un enlace, un archivo o un texto.",
          ru: "Каждый проект читается простыми словами. «Использовать» делает из него автоматизацию или скрипт, а «Получить проект» приносит новые по ссылке, из файла или текста.",
        },
        show: "blueprints",
      },
      {
        icon: "mdi-pencil-ruler",
        title: {
          de: "Eigene Blueprints aus deinen Automationen",
          en: "Your own blueprints from your automations",
          fr: "Vos propres blueprints à partir de vos automatisations",
          es: "Tus propios blueprints a partir de tus automatizaciones",
          ru: "Свои проекты из ваших автоматизаций",
        },
        text: {
          de: "„Blueprint daraus machen“ macht aus einer Automation eine eigene Blueprint, die Automation bleibt. Schritte werden zum Platz für eigene Schritte, den jede Automation selbst füllt, und die Zutaten sortierst du um.",
          en: "“Make a blueprint from it” turns an automation into your own blueprint, and the automation stays. Steps become a place for own steps that each automation fills, and you change the order of the ingredients.",
          fr: "« En faire un blueprint » transforme une automatisation en votre propre blueprint, et l'automatisation reste. Des étapes deviennent une place pour vos propres étapes, que chaque automatisation remplit, et vous changez l'ordre des ingrédients.",
          es: "«Crear un blueprint a partir de esto» convierte una automatización en tu propio blueprint, y la automatización se queda. Unos pasos se convierten en un lugar para tus propios pasos, que cada automatización llena, y cambias el orden de los ingredientes.",
          ru: "«Сделать из этого проект» превращает автоматизацию в ваш собственный проект, а автоматизация остаётся. Шаги становятся местом для своих шагов, которое каждая автоматизация заполняет сама, а порядок ингредиентов можно менять.",
        },
      },
      {
        icon: "mdi-history",
        title: {
          de: "Versionen und Teilen eigener Blueprints",
          en: "Versions and sharing of your own blueprints",
          fr: "Versions et partage de vos propres blueprints",
          es: "Versiones de tus propios blueprints y compartirlos",
          ru: "Версии своих проектов и обмен ими",
        },
        text: {
          de: "Jedes Speichern gibt eine neue Version, und du wählst, welche Automationen mitgehen; die anderen laufen weiter, auch ohne HomeAce. „Teilen“ zeigt zuerst, was Persönliches drinsteckt.",
          en: "Every save gives a new version, and you choose which automations move along; the others keep running, also without HomeAce. “Share” first shows what is personal in it.",
          fr: "Chaque enregistrement donne une nouvelle version, et vous choisissez quelles automatisations suivent ; les autres continuent, même sans HomeAce. « Partager » montre d'abord ce qu'il contient de personnel.",
          es: "Cada guardado da una nueva versión, y eliges qué automatizaciones la siguen; las demás siguen funcionando, también sin HomeAce. «Compartir» muestra primero lo que tiene de personal.",
          ru: "Каждое сохранение даёт новую версию, и вы выбираете, какие автоматизации переходят на неё; остальные работают дальше, даже без HomeAce. «Поделиться» сначала показывает, что в нём личного.",
        },
      },
      {
        icon: "mdi-function-variant",
        title: {
          de: "Einfache Formeln in Worten und „Je nachdem“",
          en: "Simple formulas in words and “Depending on”",
          fr: "Des formules simples en mots et « Selon »",
          es: "Fórmulas sencillas con palabras y «Según»",
          ru: "Простые формулы словами и «В зависимости от»",
        },
        text: {
          de: "Einfache Formeln liest du im Ablauf als Worte, jede Formel änderst du in einem Fenster mit „Ergebnis jetzt“. Beim Ausfüllen einer Blueprint wählt „Je nachdem“ einen Wert nach Bedingungen.",
          en: "Simple formulas read as words in the flow, and every formula is edited in one window with “Result now”. When you fill in a blueprint, “Depending on” picks a value by conditions.",
          fr: "Les formules simples se lisent en mots dans le déroulement, et chaque formule se modifie dans une fenêtre avec « Résultat actuel ». En remplissant un blueprint, « Selon » choisit une valeur d'après des conditions.",
          es: "Las fórmulas sencillas se leen con palabras en el flujo, y cada fórmula se edita en una ventana con «Resultado ahora». Al rellenar un blueprint, «Según» elige un valor por condiciones.",
          ru: "Простые формулы в логике читаются словами, а любая формула правится в одном окне с «Результат сейчас». При заполнении проекта «В зависимости от» выбирает значение по условиям.",
        },
      },
      {
        icon: "mdi-drag-variant",
        title: {
          de: "Abläufe ordnen: ziehen, zuklappen, beschreiben",
          en: "Tidy flows: drag, collapse, describe",
          fr: "Organiser les déroulements : glisser, replier, décrire",
          es: "Ordenar flujos: arrastrar, contraer, describir",
          ru: "Порядок в логике: перетаскивать, сворачивать, описывать",
        },
        text: {
          de: "Bausteine ziehst du an eine andere Stelle, auch in einen anderen Zweig, oder nimmst „Verschieben nach …“. Bausteine mit Zweigen klappst du zu einer Zeile zu, ihre „Beschreibung“ bleibt sichtbar.",
          en: "Drag blocks to another place, also into another branch, or use “Move to …”. Collapse blocks with branches to one line, and their “Description” stays visible.",
          fr: "Glissez les blocs à un autre endroit, aussi dans une autre branche, ou utilisez « Déplacer vers … ». Repliez les blocs à branches sur une ligne, leur « Description » reste visible.",
          es: "Arrastra los bloques a otro sitio, también a otra rama, o usa «Mover a …». Contrae los bloques con ramas en una línea, y su «Descripción» sigue visible.",
          ru: "Перетаскивайте блоки в другое место, в том числе в другую ветку, или используйте «Переместить в …». Блоки с ветками сворачиваются в одну строку, а их «Описание» остаётся видно.",
        },
      },
      {
        icon: "mdi-remote",
        title: {
          de: "Tasten wählen und anlernen",
          en: "Pick and learn buttons",
          fr: "Choisir et apprendre les touches",
          es: "Elegir y aprender teclas",
          ru: "Выбирать и запоминать кнопки",
        },
        text: {
          de: "Ziehst du eine Fernbedienung auf „Wenn“, wählst du gleich die Taste. „Weitere Taste prüfen …“ zeigt die bisher gesehenen Tasten, und eine fehlende drückst du einfach.",
          en: "Drag a remote into “When” and pick the button right away. “Check another button …” shows the buttons seen so far, and a missing one you simply press.",
          fr: "Glissez une télécommande dans « Quand » et choisissez tout de suite la touche. « Vérifier une autre touche … » montre les touches vues jusqu'ici, et il suffit d'appuyer sur celle qui manque.",
          es: "Arrastra un mando a «Cuando» y elige la tecla enseguida. «Comprobar otra tecla …» muestra las teclas vistas hasta ahora, y la que falta basta con pulsarla.",
          ru: "Перетащите пульт в «Когда» и сразу выберите кнопку. «Проверить другую кнопку …» показывает уже замеченные кнопки, а недостающую достаточно просто нажать.",
        },
      },
    ],
    more: 40,
  },
  {
    version: "0.16.4",
    items: [
      {
        icon: "mdi-magnify",
        title: {
          de: "„Überall suchen“ findet auch andere Typen",
          en: "“Search everywhere” finds other kinds too",
          fr: "« Chercher partout » trouve aussi d'autres types",
          es: "«Buscar en todas partes» encuentra también otros tipos",
          ru: "«Искать везде» находит и другие типы",
        },
        text: {
          de: "Gibt es die Treffer anderswo nur bei anderen Typen, sagt der Knopf jetzt, was er bringt, z. B. „Überall suchen: 3 Entitäten“. Ein Klick erweitert den Filter und zeigt genau diese Treffer.",
          en: "If the hits elsewhere are only of other kinds, the button now says what it brings, e.g. “Search everywhere: 3 entities”. A click widens the filter and shows exactly these hits.",
          fr: "Si les résultats ailleurs sont seulement d'autres types, le bouton dit maintenant ce qu'il apporte, par ex. « Chercher partout : 3 entités ». Un clic élargit le filtre et montre exactement ces résultats.",
          es: "Si los resultados en otro lugar son solo de otros tipos, el botón dice ahora lo que trae, p. ej. «Buscar en todas partes: 3 entidades». Un clic amplía el filtro y muestra exactamente esos resultados.",
          ru: "Если в другом месте нашлось только что-то другого типа, кнопка теперь говорит, что она покажет, например «Искать везде: 3 объекта». Щелчок расширяет фильтр и показывает именно эти результаты.",
        },
      },
    ],
  },
  {
    version: "0.16.3",
    items: [
      {
        icon: "mdi-content-copy",
        title: {
          de: "Szenen duplizieren",
          en: "Duplicate scenes",
          fr: "Dupliquer des scènes",
          es: "Duplicar escenas",
          ru: "Дублирование сцен",
        },
        text: {
          de: "„Duplizieren“ gibt es jetzt auch für Szenen, wie bei Automationen. Die Kopie liegt im selben Ordner, hat dieselben Labels und denselben Bereich und setzt dieselben Geräte. Beim Duplizieren schaltet nichts.",
          en: "“Duplicate” now works for scenes too, as for automations. The copy sits in the same folder, has the same labels and area and sets the same devices. Nothing is switched while duplicating.",
          fr: "« Dupliquer » fonctionne maintenant aussi pour les scènes, comme pour les automatisations. La copie est dans le même dossier, a les mêmes étiquettes et la même pièce et règle les mêmes appareils. Rien n'est allumé ni éteint pendant la duplication.",
          es: "«Duplicar» funciona ahora también con escenas, como con las automatizaciones. La copia queda en la misma carpeta, tiene las mismas etiquetas y la misma área y ajusta los mismos dispositivos. Al duplicar no se enciende ni se apaga nada.",
          ru: "«Дублировать» теперь работает и для сцен, как для автоматизаций. Копия лежит в той же папке, с теми же метками и пространством и задаёт те же устройства. При дублировании ничего не включается и не выключается.",
        },
      },
      {
        icon: "mdi-filter-variant",
        title: {
          de: "Eine Zeile sagt, was die Liste ausblendet",
          en: "A row tells what the list leaves out",
          fr: "Une ligne indique ce que la liste masque",
          es: "Una fila indica lo que la lista oculta",
          ru: "Строка показывает, что список скрывает",
        },
        text: {
          de: "Unter den Reitern steht, was gerade fehlt: was nicht in die offene Gruppe passt und Deaktiviertes, jeweils zum Ein- und Ausblenden, dazu die Suche mit „Suche löschen“. Ein Reiter zeigt „7/11“, wenn ein Filter einen Teil ausblendet.",
          en: "Under the tabs a row says what is left out right now: what doesn't fit the open group and disabled entities, each to show or hide, and the search with “Clear search”. A tab shows “7/11” when a filter hides part of it.",
          fr: "Sous les onglets, une ligne indique ce qui manque : ce qui ne convient pas au groupe ouvert et les entités désactivées, chacun à afficher ou masquer, ainsi que la recherche avec « Effacer la recherche ». Un onglet affiche « 7/11 » quand un filtre en masque une partie.",
          es: "Debajo de las pestañas, una fila dice lo que falta ahora: lo que no encaja en el grupo abierto y las entidades desactivadas, cada cosa para mostrar u ocultar, y la búsqueda con «Borrar búsqueda». Una pestaña muestra «7/11» cuando un filtro oculta una parte.",
          ru: "Под вкладками строка говорит, что сейчас скрыто: что не подходит к открытой группе и отключённые объекты, всё можно показать или скрыть, а также поиск с кнопкой «Очистить поиск». Вкладка показывает «7/11», если фильтр скрывает часть.",
        },
      },
      {
        icon: "mdi-magnify",
        title: {
          de: "Suche ohne Treffer hilft weiter",
          en: "A search without hits helps you on",
          fr: "Une recherche sans résultat vous aide",
          es: "Una búsqueda sin resultados te ayuda",
          ru: "Поиск без результатов подсказывает",
        },
        text: {
          de: "Findet die Suche hier nichts, sagt die Liste, wo sie gesucht hat, und bietet „Suche löschen“ und „Überall suchen“ mit der Zahl der Treffer an.",
          en: "When the search finds nothing here, the list says where it looked and offers “Clear search” and “Search everywhere” with the number of hits.",
          fr: "Quand la recherche ne trouve rien ici, la liste indique où elle a cherché et propose « Effacer la recherche » et « Chercher partout » avec le nombre de résultats.",
          es: "Cuando la búsqueda no encuentra nada aquí, la lista dice dónde buscó y ofrece «Borrar búsqueda» y «Buscar en todas partes» con el número de resultados.",
          ru: "Если поиск здесь ничего не нашёл, список говорит, где искали, и предлагает «Очистить поиск» и «Искать везде» с числом найденного.",
        },
      },
    ],
    more: 5,
  },
  {
    version: "0.16.2",
    items: [
      {
        icon: "mdi-home-search-outline",
        title: {
          de: "Erst ausprobieren: HomeAce Studio Demo",
          en: "Try it first: HomeAce Studio Demo",
          fr: "Essayer d'abord : HomeAce Studio Demo",
          es: "Pruébalo primero: HomeAce Studio Demo",
          ru: "Сначала попробовать: HomeAce Studio Demo",
        },
        text: {
          de: "HomeAce Studio Demo zeigt die App an einem erfundenen Zuhause, ganz ohne Rechte in Home Assistant. Du findest sie im selben Repository wie diese App.",
          en: "HomeAce Studio Demo shows the app on an invented home, without any rights in Home Assistant. You find it in the same repository as this app.",
          fr: "HomeAce Studio Demo montre l'application sur une maison inventée, sans aucun droit dans Home Assistant. Vous la trouvez dans le même dépôt que cette application.",
          es: "HomeAce Studio Demo muestra la aplicación en una casa inventada, sin ningún permiso en Home Assistant. La encuentras en el mismo repositorio que esta aplicación.",
          ru: "HomeAce Studio Demo показывает приложение на выдуманном доме, без каких-либо прав в Home Assistant. Оно находится в том же репозитории, что и это приложение.",
        },
      },
      {
        icon: "mdi-timer-alert-outline",
        title: {
          de: "Ein langsames Home Assistant beendet die App nicht mehr",
          en: "A slow Home Assistant no longer stops the app",
          fr: "Un Home Assistant lent n'arrête plus l'application",
          es: "Un Home Assistant lento ya no detiene la aplicación",
          ru: "Медленный Home Assistant больше не останавливает приложение",
        },
        text: {
          de: "Antwortet Home Assistant zu spät, bleibt HomeAce Studio an und sagt Bescheid. Nach dem Neuladen ist alles wieder da.",
          en: "If Home Assistant answers too late, HomeAce Studio stays on and tells you. Reload, and everything is back.",
          fr: "Si Home Assistant répond trop tard, HomeAce Studio reste allumé et vous prévient. Rechargez, et tout est de retour.",
          es: "Si Home Assistant responde demasiado tarde, HomeAce Studio sigue encendido y te avisa. Recarga y todo vuelve a estar ahí.",
          ru: "Если Home Assistant отвечает слишком поздно, HomeAce Studio продолжает работать и сообщает об этом. Перезагрузите страницу, и всё снова на месте.",
        },
      },
    ],
  },
  {
    version: "0.16.1",
    items: [
      {
        icon: "mdi-card-outline",
        title: {
          de: "Das Fenster an einem Wert hebt sich ab",
          en: "The window on a value stands out",
          fr: "La fenêtre d'une valeur se détache",
          es: "La ventana de un valor se distingue",
          ru: "Окно значения выделяется",
        },
        text: {
          de: "Tippst du im Ablauf auf einen Wert, hebt sich das Fenster jetzt deutlich vom Ablauf darunter ab: im Dunkeln etwas heller, immer mit einem Rahmen in der Akzentfarbe.",
          en: "When you tap a value in the flow, its window now stands out clearly from the flow below: a little lighter in dark mode, always with a frame in the accent color.",
          fr: "Quand vous touchez une valeur dans le déroulement, sa fenêtre se détache maintenant nettement du déroulement : un peu plus claire en mode sombre, toujours avec un cadre dans la couleur d'accent.",
          es: "Al tocar un valor en el flujo, su ventana se distingue ahora claramente del flujo: un poco más clara en modo oscuro, siempre con un marco en el color de acento.",
          ru: "Если нажать на значение в логике, его окно теперь хорошо выделяется на её фоне: в тёмном режиме оно чуть светлее и всегда обведено рамкой акцентного цвета.",
        },
      },
    ],
    more: 2,
  },
  {
    version: "0.16.0",
    items: [
      {
        icon: "mdi-group",
        title: {
          de: "Gruppen direkt hier anlegen",
          en: "Create groups right here",
          fr: "Créer des groupes ici même",
          es: "Crea grupos aquí mismo",
          ru: "Группы прямо здесь",
        },
        text: {
          de: "Unter „Neuer Helfer“ oder „Neu → Gruppe“ entsteht eine Gruppe: Mitglieder aus der Liste hineinziehen, wählen, ob sie versteckt werden, und mit „In HA anlegen“ speichern. Bestehende Gruppen lassen sich ändern, kopieren und löschen.",
          en: "Start a group under “New helper” or “New → Group”: drag members in from the list, choose whether to hide them, and save with “Create in HA”. Existing groups can be changed, copied and deleted.",
          fr: "Un groupe se crée via « Nouvelle entrée » ou « Nouveau → Groupe » : glissez-y des membres depuis la liste, choisissez de les masquer ou non, puis enregistrez avec « Créer dans HA ». Les groupes existants se modifient, se copient et se suppriment.",
          es: "Empieza un grupo con “Nuevo ayudante” o “Nuevo → Grupo”: arrastra miembros desde la lista, elige si se ocultan y guarda con “Crear en HA”. Los grupos existentes se pueden cambiar, copiar y eliminar.",
          ru: "Группа создаётся через «Новый вспомогательный элемент» или «Создать → Группа»: перетащите участников из списка, решите, скрывать ли их, и сохраните кнопкой «Создать в HA». Существующие группы можно менять, копировать и удалять.",
        },
        show: "helpers",
      },
      {
        icon: "mdi-tune-variant",
        title: {
          de: "Entitäten mit eigenen Eigenschaften",
          en: "Entities with properties of their own",
          fr: "Des propriétés pour les entités",
          es: "Propiedades para las entidades",
          ru: "Свойства объектов",
        },
        text: {
          de: "Ein Klick auf eine Entität öffnet ihre „Eigenschaften“: Name, Symbol, Bereich, Labels, Aliasse, aktiviert oder ausgeblendet und die „Anzeige in Home Assistant“. Mehrere angehakte Entitäten änderst du auf einmal oder machst mit „Als Gruppe zusammenfassen“ eine Gruppe daraus.",
          en: "A click on an entity opens its “Properties”: name, icon, area, labels, aliases, enabled or hidden, and “Display in Home Assistant”. Tick several entities to change them all at once, or use “Combine into a group”.",
          fr: "Un clic sur une entité ouvre ses « Propriétés » : nom, icône, pièce, étiquettes, alias, activée ou masquée, et « Affichage dans Home Assistant ». Cochez plusieurs entités pour les modifier d'un coup, ou utilisez « Réunir en un groupe ».",
          es: "Un clic en una entidad abre sus “Propiedades”: nombre, icono, área, etiquetas, alias, activada u oculta, y “Visualización en Home Assistant”. Marca varias entidades para cambiarlas a la vez o usa “Combinar en un grupo”.",
          ru: "Щелчок по объекту открывает его «Свойства»: название, значок, пространство, метки, псевдонимы, включён или скрыт и «Отображение в Home Assistant». Отметьте несколько объектов, чтобы изменить их сразу, или нажмите «Объединить в группу».",
        },
        show: "entities",
      },
      {
        icon: "mdi-menu-open",
        title: {
          de: "Ein Menü für alles per Rechtsklick",
          en: "One menu on right click",
          fr: "Un menu au clic droit",
          es: "Un menú con el clic derecho",
          ru: "Одно меню по правому клику",
        },
        text: {
          de: "Rechtsklick, langes Drücken am Handy oder „⋮“ öffnet ein Menü für Einträge, Entitäten, Ordner und Bereiche. Auf angehakten Zeilen gilt es für alle. Mehr dazu unter „Gut zu wissen“.",
          en: "A right click, a long press on the phone or “⋮” opens one menu for entries, entities, folders and areas. On ticked rows it acts on all of them. More under “Good to know”.",
          fr: "Un clic droit, un appui long sur le téléphone ou « ⋮ » ouvre un même menu pour les entrées, entités, dossiers et pièces. Sur des lignes cochées, il agit sur toutes. Plus de détails dans « Bon à savoir ».",
          es: "Un clic derecho, una pulsación larga en el móvil o “⋮” abre un mismo menú para entradas, entidades, carpetas y áreas. En filas marcadas actúa sobre todas. Más en “Conviene saber”.",
          ru: "Правый клик, долгое нажатие на телефоне или «⋮» открывает одно меню для записей, объектов, папок и пространств. На отмеченных строках оно действует на все. Подробнее в разделе «Полезно знать».",
        },
      },
    ],
    more: 1,
  },
  {
    version: "0.15.7",
    items: [
      {
        icon: "mdi-form-textbox",
        title: {
          de: "Pflichtfelder sagen, was noch fehlt",
          en: "Required fields say what is still missing",
          fr: "Les champs obligatoires disent ce qu'il manque",
          es: "Los campos obligatorios dicen qué falta",
          ru: "Обязательные поля подсказывают, чего не хватает",
        },
        text: {
          de: "Pflichtfelder tragen ein *. Fehlt etwas, bleibt der Knopf klickbar: Ein Klick rahmt das leere Feld ein, setzt den Cursor hinein und zeigt daneben „Noch offen: …“.",
          en: "Required fields carry a *. If something is missing, the button stays clickable: a click frames the empty field, puts the cursor into it and shows “Still missing: …” next to it.",
          fr: "Les champs obligatoires portent un *. S'il manque quelque chose, le bouton reste cliquable : un clic encadre le champ vide, y place le curseur et affiche « Encore à remplir : … » à côté.",
          es: "Los campos obligatorios llevan un *. Si falta algo, el botón sigue activo: un clic marca el campo vacío, pone el cursor en él y muestra al lado “Falta por rellenar: …”.",
          ru: "Обязательные поля отмечены *. Если чего-то не хватает, кнопка остаётся активной: щелчок выделяет пустое поле, ставит в него курсор и показывает рядом «Ещё не заполнено: …».",
        },
      },
    ],
    more: 2,
  },
  {
    version: "0.15.6",
    items: [
      {
        icon: "mdi-file-question-outline",
        title: {
          de: "Klare Meldung, wenn es einen Eintrag nicht mehr gibt",
          en: "A clear message when an entry is gone",
          fr: "Un message clair quand une entrée n'existe plus",
          es: "Un mensaje claro cuando una entrada ya no existe",
          ru: "Понятное сообщение, если записи больше нет",
        },
        text: {
          de: "Wurde eine Automation oder ein Skript in Home Assistant gerade gelöscht, sagt HomeAce jetzt „Diesen Eintrag gibt es in Home Assistant nicht mehr.“ statt einen Fehler zu melden.",
          en: "When an automation or a script was just deleted in Home Assistant, HomeAce now says “This entry no longer exists in Home Assistant.” instead of reporting an error.",
          fr: "Si une automatisation ou un script vient d'être supprimé dans Home Assistant, HomeAce affiche maintenant « Cette entrée n'existe plus dans Home Assistant. » au lieu de signaler une erreur.",
          es: "Si una automatización o un script se acaba de eliminar en Home Assistant, HomeAce dice ahora “Esta entrada ya no existe en Home Assistant.” en lugar de informar de un error.",
          ru: "Если автоматизацию или скрипт только что удалили в Home Assistant, HomeAce теперь пишет «Этой записи больше нет в Home Assistant.» вместо сообщения об ошибке.",
        },
      },
    ],
    more: 1,
  },
  {
    version: "0.15.5",
    items: [
      {
        icon: "mdi-puzzle-outline",
        title: {
          de: "Mehr Bausteine lesbar",
          en: "More blocks readable",
          fr: "Plus de blocs lisibles",
          es: "Más bloques legibles",
          ru: "Больше понятных блоков",
        },
        text: {
          de: "Viele Bausteine, die bisher als „Unbekannter Baustein“ dastanden, zeigt HomeAce jetzt richtig an und lässt sie ändern, zum Beispiel Tag, Satz, Kalender und Zone als Auslöser, Listen von Auslösern und „Alle davon“, „Eines davon“, „Keines davon“ in Kurzform. Geräte-Bausteine stehen in den Worten von Home Assistant da und werden dort geändert. Auch „Wiederholen“, „Warten“, Aktionen mit einer Formel als Namen und die Daten von Aktionen zeigen keinen Rohtext mehr.",
          en: "Many blocks that showed as “Unknown block” are now shown properly and can be changed, for example Tag, Sentence, Calendar and Zone as triggers, lists of triggers and “All of”, “Any of”, “None of” in short form. Device blocks are shown in Home Assistant's words and are changed there. “Repeat”, “Wait”, actions named by a template and the data of actions no longer show raw text either.",
          fr: "Beaucoup de blocs affichés comme « Bloc inconnu » sont maintenant bien affichés et modifiables, par exemple Tag, Phrase, Calendrier et Zone comme déclencheurs, les listes de déclencheurs et « Toutes », « Au moins une », « Aucune » en forme courte. Les blocs d'appareil sont affichés avec les mots de Home Assistant et se modifient là-bas. « Répéter », « Attendre », les actions nommées par un modèle et les données des actions n'affichent plus de texte brut non plus.",
          es: "Muchos bloques que aparecían como “Bloque desconocido” ahora se muestran bien y se pueden cambiar, por ejemplo Etiqueta, Frase, Calendario y Zona como desencadenantes, las listas de desencadenantes y “Todas”, “Alguna”, “Ninguna” en forma corta. Los bloques de dispositivo se muestran con las palabras de Home Assistant y se cambian allí. “Repetir”, “Esperar”, las acciones nombradas por una plantilla y los datos de las acciones tampoco muestran ya texto sin formato.",
          ru: "Многие блоки, которые показывались как «Неизвестный блок», теперь отображаются правильно и их можно менять, например Метка, Фраза, Календарь и Зона как триггеры, списки триггеров и «Все из», «Любое из», «Ни одно из» в краткой форме. Блоки устройств показаны словами Home Assistant и меняются там. «Повтор», «Пауза», действия, названные шаблоном, и данные действий тоже больше не показывают сырой текст.",
        },
      },
      {
        icon: "mdi-select-group",
        title: {
          de: "Gruppen-Helfer werden erkannt",
          en: "Group helpers are recognized",
          fr: "Les groupes créés comme entrées sont reconnus",
          es: "Se reconocen los grupos creados como ayudantes",
          ru: "Группы, созданные как вспомогательные элементы, распознаются",
        },
        text: {
          de: "Gehört etwas zu einer Gruppe, die als Helfer angelegt ist, steht das jetzt unter „Abhängigkeiten“, beim Löschen und beim Ändern der Entity-ID. Und die Durchsicht sagt nicht mehr „Wird nirgends benutzt“.",
          en: "When something belongs to a group made as a helper, this is now said under “Dependencies”, when deleting it and when changing its entity ID. And the check-up no longer says “Not used anywhere”.",
          fr: "Si un élément fait partie d'un groupe créé comme entrée, c'est maintenant indiqué sous « Dépendances », à la suppression et au changement de l'ID d'entité. Et le bilan ne dit plus « Utilisée nulle part ».",
          es: "Si algo pertenece a un grupo creado como ayudante, ahora se indica en “Dependencias”, al eliminarlo y al cambiar su ID de entidad. Y la revisión ya no dice “No se usa en ningún sitio”.",
          ru: "Если что-то входит в группу, созданную как вспомогательный элемент, теперь это видно в «Связях», при удалении и при смене ID объекта. И проверка больше не пишет «Нигде не используется».",
        },
        show: "helpers",
      },
      {
        icon: "mdi-message-alert-outline",
        title: {
          de: "Klarere Antworten beim Speichern",
          en: "Clearer answers when saving",
          fr: "Des réponses plus claires à l'enregistrement",
          es: "Respuestas más claras al guardar",
          ru: "Понятнее ответы при сохранении",
        },
        text: {
          de: "Nimmt Home Assistant etwas nicht an, zum Beispiel einen eigenen Bereich für einen Eintrag ohne eigenen Namen, sagt HomeAce jetzt, warum. Alles andere aus demselben Speichern bleibt erhalten.",
          en: "When Home Assistant does not accept something, such as an area of its own for an entry without a name of its own, HomeAce now says why. Everything else of the same save is kept.",
          fr: "Quand Home Assistant n'accepte pas quelque chose, par exemple une pièce propre pour un élément sans nom propre, HomeAce dit maintenant pourquoi. Tout le reste du même enregistrement est conservé.",
          es: "Cuando Home Assistant no acepta algo, por ejemplo un área propia para una entrada sin nombre propio, HomeAce dice ahora por qué. Todo lo demás de ese guardado se conserva.",
          ru: "Если Home Assistant чего-то не принимает, например своё пространство для записи без своего названия, HomeAce теперь говорит почему. Всё остальное из того же сохранения остаётся.",
        },
      },
    ],
    more: 3,
  },
  {
    version: "0.15.4",
    items: [
      {
        icon: "mdi-tune-variant",
        title: {
          de: "Viel mehr direkt im Ablauf ändern",
          en: "Change much more right in the flow",
          fr: "Bien plus à modifier dans le déroulement",
          es: "Mucho más que cambiar en el flujo",
          ru: "Гораздо больше можно изменить прямо в логике",
        },
        text: {
          de: "Was Home Assistant von sich aus vorgibt, etwa „Für mindestens“ oder „Auslösen, sobald“, steht jetzt in einer zweiten, ruhigen Zeile des Bausteins. Ein Klick darauf genügt; bisher ging das nur in Home Assistant.",
          en: "What Home Assistant sets on its own, such as “For at least” or “Trigger when”, is now in a second, quiet line of the block. One click is enough; until now this was only possible in Home Assistant.",
          fr: "Ce que Home Assistant fixe de lui-même, par exemple « Pendant au moins », se trouve maintenant dans une deuxième ligne discrète du bloc. Un clic suffit ; jusqu'ici, ce n'était possible que dans Home Assistant.",
          es: "Lo que Home Assistant fija por su cuenta, como “Durante al menos”, está ahora en una segunda línea discreta del bloque. Basta un clic; hasta ahora solo se podía en Home Assistant.",
          ru: "То, что Home Assistant задаёт сам, например «В течение как минимум», теперь стоит во второй, неяркой строке блока. Достаточно одного нажатия; раньше это было возможно только в Home Assistant.",
        },
      },
      {
        icon: "mdi-format-list-checks",
        title: {
          de: "Mehrere Zustände, Uhrzeiten, Wochentage",
          en: "Several states, times, weekdays",
          fr: "Plusieurs états, heures, jours",
          es: "Varios estados, horas y días",
          ru: "Несколько состояний, времён, дней недели",
        },
        text: {
          de: "Mehrere Zustände oder „Ist nicht“, mehrere Uhrzeiten, Wochentage, ein Helfer als Uhrzeit, der Wert einer Entität als Grenze, Millisekunden, MQTT: Das alles legst du jetzt direkt im Ablauf fest.",
          en: "Several states or “Is not”, several times, weekdays, a helper as the time, the value of an entity as a limit, milliseconds, MQTT: you now set all of this right in the flow.",
          fr: "Plusieurs états ou « N'est pas », plusieurs heures, les jours de la semaine, une entrée comme heure, la valeur d'une entité comme limite, les millisecondes, MQTT : tout cela se règle maintenant directement dans le déroulement.",
          es: "Varios estados o “No es”, varias horas, días de la semana, un ayudante como hora, el valor de una entidad como límite, milisegundos, MQTT: todo esto se ajusta ahora directamente en el flujo.",
          ru: "Несколько состояний или «Не является», несколько времён, дни недели, помощник вместо времени, значение объекта как граница, миллисекунды, MQTT: всё это теперь задаётся прямо в логике.",
        },
      },
      {
        icon: "mdi-translate",
        title: {
          de: "Zustände in klaren Worten",
          en: "States in plain words",
          fr: "Des états en toutes lettres",
          es: "Estados con palabras claras",
          ru: "Состояния понятными словами",
        },
        text: {
          de: "„Unter dem Horizont“ statt below_horizon, „Geöffnet“ statt on, „Lüftermodus“ statt fan_mode: Zustände und Attribute stehen jetzt überall in den Worten von Home Assistant, und zur Auswahl steht, was dein Gerät wirklich kann.",
          en: "“Below horizon” instead of below_horizon, “Open” instead of on, “Fan mode” instead of fan_mode: states and attributes now read in Home Assistant's own words everywhere, and you choose from what your device really can do.",
          fr: "« Sous l'horizon » au lieu de below_horizon, « Ouvert » au lieu de on, « Mode de ventilation » au lieu de fan_mode : les états et les attributs s'affichent maintenant partout avec les mots de Home Assistant, et vous choisissez parmi ce que votre appareil sait vraiment faire.",
          es: "“Bajo el horizonte” en lugar de below_horizon, “Abierto” en lugar de on, “Modo de ventilador” en lugar de fan_mode: los estados y atributos aparecen ahora en todas partes con las palabras de Home Assistant, y eliges entre lo que tu dispositivo realmente sabe hacer.",
          ru: "«Ниже горизонта» вместо below_horizon, «Открыто» вместо on, «Режим вентиляции» вместо fan_mode: состояния и атрибуты теперь везде показаны словами Home Assistant, а выбирать можно из того, что ваше устройство действительно умеет.",
        },
      },
      {
        icon: "mdi-cursor-move",
        title: {
          de: "Entitäten an mehr Stellen ablegen",
          en: "Drop entities in more places",
          fr: "Déposer les entités à plus d'endroits",
          es: "Soltar entidades en más sitios",
          ru: "Объекты можно бросать в большее число мест",
        },
        text: {
          de: "Eine Entität geht jetzt auch in die Bedingungen eines „Wenn / Dann“, einer Option oder einer Gruppe; passende Stellen sind beim Ziehen gestrichelt. Und unter „Wenn“ stehen oft gebrauchte Auslöser mit zur Wahl, etwa „Zustand ändert sich“.",
          en: "An entity can now also go into the conditions of an “If / then”, an option or a group; places that fit are dashed while you drag. And under “When” you can also choose what is often used, such as “State changes”.",
          fr: "Une entité peut maintenant aussi aller dans les conditions d'un « Si / alors », d'une option ou d'un groupe ; les endroits possibles sont en pointillés pendant le glissement. Et sous « Quand », vous trouvez aussi ce qui est souvent utilisé, par exemple « L'état change ».",
          es: "Una entidad puede ir ahora también a las condiciones de un “Si / entonces”, de una opción o de un grupo; los sitios posibles aparecen con línea discontinua al arrastrar. Y en “Cuando” también se ofrece lo que se usa a menudo, como “El estado cambia”.",
          ru: "Объект теперь можно бросить и в условия блока «Если / то», варианта или группы; подходящие места при перетаскивании обведены пунктиром. А в «Когда» предлагаются и часто используемые триггеры, например «Состояние меняется».",
        },
      },
      {
        icon: "mdi-battery-alert-variant-outline",
        title: {
          de: "Klarere Batterie-Nachrichten",
          en: "Clearer battery messages",
          fr: "Des messages de batterie plus clairs",
          es: "Mensajes de batería más claros",
          ru: "Понятнее сообщения о батареях",
        },
        text: {
          de: "Eine schwache Batterie und ein Gerät, das sich nicht mehr meldet, haben jetzt je einen eigenen Satz. Wurde die Batterie in der Ruhezeit gewechselt, gilt das Gerät danach nicht mehr als still. Deine eigenen Texte bleiben, wie sie sind.",
          en: "A low battery and a device that is no longer reporting each have a sentence of their own now. A device whose battery was changed during the quiet time no longer counts as silent afterwards. Texts of your own stay as they are.",
          fr: "Une batterie faible et un appareil qui ne répond plus ont maintenant chacun leur propre phrase. Un appareil dont la batterie a été changée pendant les heures de silence n'est plus considéré ensuite comme muet. Vos propres textes restent tels quels.",
          es: "Una batería baja y un dispositivo que ya no informa tienen ahora cada uno su propia frase. Un dispositivo cuya batería se cambió durante las horas de silencio ya no cuenta después como mudo. Tus propios textos se quedan como están.",
          ru: "Для слабой батареи и для устройства, которое больше не отвечает, теперь есть свои фразы. Устройство, батарею которого заменили во время тишины, после этого больше не считается молчащим. Ваши собственные тексты остаются как есть.",
        },
        show: "battery",
      },
    ],
    more: 3,
  },
  {
    version: "0.15.3",
    items: [
      {
        icon: "mdi-open-in-new",
        title: {
          de: "Ein Klick zu Home Assistant",
          en: "One click to Home Assistant",
          fr: "Un clic vers Home Assistant",
          es: "A un clic de Home Assistant",
          ru: "Один клик до Home Assistant",
        },
        text: {
          de: "„In HA bearbeiten“ rechts neben den Reitern öffnet eine Automation, ein Skript oder eine Szene direkt in Home Assistant. Praktisch für alles, was HomeAce bisher nur zeigt.",
          en: "“Edit in HA” to the right of the tabs opens an automation, a script or a scene right in Home Assistant. Handy for everything HomeAce only shows so far.",
          fr: "« Modifier dans HA », à droite des onglets, ouvre une automatisation, un script ou une scène directement dans Home Assistant. Pratique pour tout ce que HomeAce ne fait qu'afficher pour l'instant.",
          es: "“Editar en HA”, a la derecha de las pestañas, abre una automatización, un script o una escena directamente en Home Assistant. Útil para todo lo que HomeAce por ahora solo muestra.",
          ru: "«Изменить в HA» справа от вкладок открывает автоматизацию, скрипт или сцену прямо в Home Assistant. Удобно для всего, что HomeAce пока только показывает.",
        },
      },
      {
        icon: "mdi-timer-check-outline",
        title: {
          de: "Zeiten stimmen genau",
          en: "Times exactly as set",
          fr: "Des durées exactes",
          es: "Tiempos exactos",
          ru: "Точное время",
        },
        text: {
          de: "Ein Versatz vor Sonnenuntergang zeigt jetzt sein Minus und bleibt beim Übernehmen, wie er ist. Auch Bruchteile einer Sekunde und Zeiten wie „00:05“ liest HomeAce richtig. Hast du so einen Versatz schon einmal geöffnet und übernommen, schau bitte kurz nach.",
          en: "An offset before sunset now shows its minus sign and stays as it is when you choose “Apply”. Fractions of a second and times like “00:05” are read correctly too. If you have opened and applied such an offset before, please check it.",
          fr: "Un décalage avant le coucher du soleil affiche maintenant son signe moins et reste tel quel quand vous choisissez « Appliquer ». Les fractions de seconde et les durées comme « 00:05 » sont aussi lues correctement. Si vous avez déjà ouvert et appliqué un tel décalage, vérifiez-le.",
          es: "Un desfase antes de la puesta de sol muestra ahora su signo menos y se queda como está al elegir “Aplicar”. También se leen bien las fracciones de segundo y los tiempos como “00:05”. Si ya abriste y aplicaste un desfase así, revísalo.",
          ru: "Смещение до заката теперь показывает знак минус и не меняется при нажатии «Применить». Доли секунды и время вида «00:05» тоже читаются правильно. Если вы уже открывали и применяли такое смещение, проверьте его.",
        },
      },
      {
        icon: "mdi-numeric",
        title: {
          de: "Große Zahlen bleiben genau",
          en: "Large numbers stay exact",
          fr: "Les grands nombres restent exacts",
          es: "Los números grandes se mantienen exactos",
          ru: "Большие числа остаются точными",
        },
        text: {
          de: "Sehr große Zahlen ohne Anführungszeichen, etwa lange IDs, wurden beim Speichern gerundet. Solche Abläufe zeigt HomeAce jetzt nur zum Lesen und sagt, was zu tun ist. Hast du einen davon schon gespeichert, vergleiche die Zahl bitte mit dem Original.",
          en: "Very large numbers without quotes, such as long IDs, were rounded when saving. HomeAce now shows such flows read-only and says what to do. If you saved one before, please compare the number with the original.",
          fr: "Les très grands nombres sans guillemets, par exemple de longs identifiants, étaient arrondis à l'enregistrement. HomeAce affiche maintenant ces déroulements en lecture seule et indique quoi faire. Si vous en avez déjà enregistré un, comparez le nombre avec l'original.",
          es: "Los números muy grandes sin comillas, como los identificadores largos, se redondeaban al guardar. HomeAce muestra ahora esos flujos en solo lectura y dice qué hacer. Si ya guardaste alguno, compara el número con el original.",
          ru: "Очень большие числа без кавычек, например длинные идентификаторы, округлялись при сохранении. Теперь HomeAce показывает такую логику только для чтения и подсказывает, что сделать. Если вы уже сохраняли её, сравните число с исходным.",
        },
      },
      {
        icon: "mdi-pencil-lock-outline",
        title: {
          de: "Es ändert sich nur, was du änderst",
          en: "Only what you change changes",
          fr: "Seul ce que vous modifiez change",
          es: "Solo cambia lo que tú cambias",
          ru: "Меняется только то, что меняете вы",
        },
        text: {
          de: "„Übernehmen“ ohne Änderung lässt einen Wert jetzt genau, wie er ist. Zahlen bleiben Zahlen, Zeilenumbrüche bleiben erhalten, und Listen gehen nicht mehr verloren. Hast du bei einem Attribut schon einmal eine Zahl oder Ja/Nein übernommen, schau bitte kurz nach, ob der Wert in Home Assistant ohne Anführungszeichen steht.",
          en: "“Apply” without a change now leaves a value exactly as it is. Numbers stay numbers, line breaks are kept, and lists no longer get lost. If you have applied a number or yes/no at an attribute before, please check that the value has no quotes in Home Assistant.",
          fr: "« Appliquer » sans modification laisse maintenant une valeur exactement telle quelle. Les nombres restent des nombres, les sauts de ligne sont conservés et les listes ne se perdent plus. Si vous avez déjà appliqué un nombre ou oui/non à un attribut, vérifiez que la valeur n'a pas de guillemets dans Home Assistant.",
          es: "“Aplicar” sin cambios deja ahora el valor exactamente como está. Los números siguen siendo números, los saltos de línea se conservan y las listas ya no se pierden. Si ya aplicaste un número o sí/no en un atributo, comprueba que el valor no lleve comillas en Home Assistant.",
          ru: "«Применить» без изменений теперь оставляет значение точно таким, какое оно есть. Числа остаются числами, переносы строк сохраняются, а списки больше не теряются. Если вы уже применяли число или да/нет для атрибута, проверьте, что в Home Assistant значение стоит без кавычек.",
        },
      },
      {
        icon: "mdi-content-copy",
        title: {
          de: "Duplizieren und Sonne gehen wieder",
          en: "Duplicating and the sun work again",
          fr: "Dupliquer et le soleil fonctionnent à nouveau",
          es: "Duplicar y el sol vuelven a funcionar",
          ru: "Дублирование и солнце снова работают",
        },
        text: {
          de: "„Duplizieren“ im Menü eines Bausteins legt wieder eine Kopie an, und Auslöser wie „Sonnenuntergang“ oder „Termin beginnt“ lassen sich hinzufügen.",
          en: "“Duplicate” in the menu of a block makes a copy again, and triggers such as “Sunset” or “Calendar event started” can be added.",
          fr: "« Dupliquer » dans le menu d'un bloc crée à nouveau une copie, et des déclencheurs comme le coucher du soleil ou le début d'un événement peuvent être ajoutés.",
          es: "“Duplicar” en el menú de un bloque vuelve a crear una copia, y se pueden añadir desencadenantes como la puesta de sol o el inicio de un evento.",
          ru: "«Дублировать» в меню блока снова создаёт копию, и можно добавлять такие триггеры, как заход солнца или начало события.",
        },
      },
      {
        icon: "mdi-alert-circle-outline",
        title: {
          de: "Abgebrochene Läufe in der Durchsicht",
          en: "Failed runs in the check-up",
          fr: "Les exécutions en échec dans le bilan",
          es: "Ejecuciones fallidas en la revisión",
          ru: "Сбои запусков в проверке",
        },
        text: {
          de: "„Zuletzt mit Fehler“ zeigt jetzt, welche Automation oder welches Skript beim letzten Lauf abgebrochen ist. Bisher blieb es leer. Beim ersten Mal kann dort einiges auf einmal stehen.",
          en: "“Last run failed” now shows which automation or script stopped on its last run. Until now it stayed empty. The first time, it may list several at once.",
          fr: "« Dernière exécution en échec » montre maintenant quelle automatisation ou quel script s'est arrêté lors de sa dernière exécution. Jusqu'ici, c'était vide. La première fois, il peut y en avoir plusieurs d'un coup.",
          es: "“La última ejecución falló” muestra ahora qué automatización o script se detuvo en su última ejecución. Hasta ahora estaba vacío. La primera vez puede haber varios de golpe.",
          ru: "«Последний запуск с ошибкой» теперь показывает, какая автоматизация или какой скрипт остановились при последнем запуске. Раньше здесь было пусто. В первый раз там может оказаться сразу несколько записей.",
        },
        show: "checkup",
      },
    ],
    more: 1,
  },
  {
    version: "0.15.2",
    items: [
      {
        icon: "mdi-form-dropdown",
        title: {
          de: "Auswahllisten im Stil von HomeAce",
          en: "Choices in HomeAce's look",
          fr: "Des listes au style de HomeAce",
          es: "Listas con el estilo de HomeAce",
          ru: "Списки в стиле HomeAce",
        },
        text: {
          de: "Wo bisher eine Liste im Stil des Browsers aufging, etwa bei der Sprache, den Batterien oder den Bereichen, wählst du jetzt aus einer Liste in den Farben von HomeAce. Pfeiltasten und Enter gehen wie gewohnt, ein Buchstabe springt zum passenden Eintrag.",
          en: "Where a list in the browser's own style used to open, for the language, the batteries or the areas for example, you now choose from a list in HomeAce's colours. Arrow keys and Enter work as before, and a letter jumps to the matching choice.",
          fr: "Là où s'ouvrait une liste au style du navigateur, par exemple pour la langue, les batteries ou les pièces, vous choisissez maintenant dans une liste aux couleurs de HomeAce. Les flèches et Entrée fonctionnent comme avant, et une lettre saute au choix correspondant.",
          es: "Donde antes se abría una lista con el estilo del navegador, por ejemplo para el idioma, las baterías o las áreas, ahora eliges en una lista con los colores de HomeAce. Las flechas e Intro funcionan como siempre, y una letra salta a la opción que coincide.",
          ru: "Там, где раньше открывался список в стиле браузера, например для языка, батарей или пространств, теперь вы выбираете из списка в цветах HomeAce. Стрелки и Enter работают как прежде, а буква переходит к подходящему пункту.",
        },
      },
      {
        icon: "mdi-dock-right",
        title: {
          de: "Details eingeklappt lassen",
          en: "Keep the details folded",
          fr: "Garder les détails repliés",
          es: "Mantener los detalles plegados",
          ru: "Оставлять подробности свёрнутыми",
        },
        text: {
          de: "Unter Einstellungen → Allgemein legst du fest, ob die Details beim Öffnen eines Eintrags aufklappen oder eingeklappt bleiben. Eingeklappt nennt ein schmaler Streifen rechts, was gerade offen ist; ein Klick darauf klappt sie auf.",
          en: "Under Settings → General you choose whether the details unfold when you open an entry or stay folded. Folded, a slim strip on the right names what is open; a click on it unfolds them.",
          fr: "Dans Paramètres → Général, vous choisissez si les détails se déplient à l'ouverture d'une entrée ou restent repliés. Repliés, une fine bande à droite indique ce qui est ouvert ; un clic dessus les déplie.",
          es: "En Ajustes → General eliges si los detalles se despliegan al abrir una entrada o se quedan plegados. Plegados, una franja estrecha a la derecha indica lo que está abierto; un clic en ella los despliega.",
          ru: "В разделе Настройки → Общие вы выбираете, разворачиваются ли подробности при открытии записи или остаются свёрнутыми. В свёрнутом виде узкая полоса справа показывает, что открыто; щелчок по ней их разворачивает.",
        },
        show: "general",
      },
    ],
    more: 7,
  },
  {
    version: "0.15.1",
    items: [
      {
        icon: "mdi-file-cog-outline",
        title: {
          de: "Blueprints bleiben verbunden",
          en: "Blueprints stay linked",
          fr: "Les blueprints restent liés",
          es: "Los blueprints siguen vinculados",
          ru: "Связь с чертежами сохраняется",
        },
        text: {
          de: "Automationen aus einer Blueprint zeigt der Editor jetzt nur zum Lesen, mit dem Namen der Blueprint; ihre Eingaben änderst du in Home Assistant. Hattest du eine davon in HomeAce gespeichert, holt „Versionen → Ausgangsstand“ die Verbindung zurück.",
          en: "The editor now shows automations made from a blueprint read-only, with the blueprint's name; you change their inputs in Home Assistant. If you saved one in HomeAce, “Versions → Starting point” brings the link back.",
          fr: "L'éditeur affiche maintenant en lecture seule les automatisations issues d'un blueprint, avec le nom du blueprint ; leurs entrées se modifient dans Home Assistant. Si vous en avez enregistré une dans HomeAce, « Versions → Point de départ » rétablit le lien.",
          es: "El editor muestra ahora en solo lectura las automatizaciones creadas desde un blueprint, con el nombre del blueprint; sus entradas se cambian en Home Assistant. Si guardaste una en HomeAce, “Versiones → Punto de partida” recupera el vínculo.",
          ru: "Автоматизации, созданные по чертежу, редактор теперь показывает только для чтения, с названием чертежа; их входные данные меняются в Home Assistant. Если вы сохранили такую автоматизацию в HomeAce, «Версии → Исходное состояние» восстановит связь.",
        },
      },
    ],
  },
  {
    version: "0.15.0",
    items: [
      {
        icon: "mdi-history",
        title: {
          de: "Versionen deiner Abläufe",
          en: "Versions of your flows",
          fr: "Versions de vos déroulements",
          es: "Versiones de tus flujos",
          ru: "Версии ваших сценариев",
        },
        text: {
          de: "Automationen, Skripte und Szenen haben jetzt den Reiter „Versionen“: Jede Änderung wird festgehalten, auch eine außerhalb von HomeAce. Vergleiche einen alten Stand nebeneinander mit heute, merk dir gute unter einem Namen und hol einen mit einem Klick zurück.",
          en: "Automations, scripts and scenes now have a “Versions” tab: every change is kept, also one made outside HomeAce. Compare an earlier version side by side with today, keep good ones under a name and bring one back in one click.",
          fr: "Les automatisations, scripts et scènes ont désormais un onglet « Versions » : chaque modification est conservée, même faite en dehors de HomeAce. Comparez une version précédente côte à côte avec l’actuelle, gardez les bonnes sous un nom et restaurez-en une en un clic.",
          es: "Las automatizaciones, scripts y escenas tienen ahora la pestaña “Versiones”: cada cambio queda guardado, también uno hecho fuera de HomeAce. Compara una versión anterior junto a la actual, guarda las buenas con un nombre y recupera una con un clic.",
          ru: "У автоматизаций, скриптов и сцен теперь есть вкладка «Версии»: каждое изменение сохраняется, даже сделанное вне HomeAce. Сравните прежнюю версию с текущей бок о бок, сохраните удачные под именем и верните любую одним щелчком.",
        },
      },
      {
        icon: "mdi-battery-alert-variant-outline",
        title: {
          de: "Batterien im Blick",
          en: "Batteries at a glance",
          fr: "Les piles en un coup d'œil",
          es: "Las baterías de un vistazo",
          ru: "Батареи под контролем",
        },
        text: {
          de: "Die Durchsicht zeigt jetzt alle Geräte mit Batterie: welche schwach sind, welche sich nicht mehr melden und welche Abläufe daran hängen. Eine Benachrichtigung richtest du mit einem Klick ein, als normale Automation in Home Assistant. Den Batterietyp liest HomeAce aus Battery Notes, falls installiert, oder du hinterlegst ihn von Hand.",
          en: "The check-up now shows every device with a battery: which are weak, which stopped reporting and which flows depend on them. Set up a notification in one click, as a normal automation in Home Assistant. HomeAce reads the battery type from Battery Notes if it is installed, or you enter it yourself.",
          fr: "Le bilan montre désormais tous les appareils à pile : lesquels sont faibles, lesquels ne se manifestent plus et quels déroulements en dépendent. Une notification se crée en un clic, comme automatisation normale de Home Assistant. HomeAce lit le type de pile dans Battery Notes s'il est installé, ou vous le saisissez vous-même.",
          es: "La revisión muestra ahora todos los dispositivos con batería: cuáles están bajos, cuáles ya no dan señales y qué flujos dependen de ellos. Un aviso se crea con un clic, como automatización normal de Home Assistant. HomeAce lee el tipo de batería de Battery Notes si está instalado, o lo introduces tú.",
          ru: "Проверка теперь показывает все устройства с батареей: какие разряжены, какие перестали отвечать и какие сценарии от них зависят. Уведомление настраивается одним щелчком — как обычная автоматизация Home Assistant. Тип батареи HomeAce берёт из Battery Notes, если он установлен, или вы указываете его сами.",
        },
        show: "battery",
      },
      {
        icon: "mdi-palette-outline",
        title: {
          de: "HomeAce in neuen Farben",
          en: "HomeAce in new colours",
          fr: "HomeAce en nouvelles couleurs",
          es: "HomeAce con nuevos colores",
          ru: "HomeAce в новых цветах",
        },
        text: {
          de: "Unter Einstellungen → Aussehen wählst du ein Theme: Standard, Fjord, Wald, Sand, Mitternacht, Kontrast oder „Wie mein HA“ in den Farben deines Home Assistant. Hell, Dunkel oder System stellst du für jedes Gerät ein, das Theme folgt dir.",
          en: "Pick a theme under Settings → Appearance: Standard, Fjord, Forest, Sand, Midnight, Contrast or “Like my HA” in your Home Assistant’s colours. Light, dark or system is set per device; the theme follows you.",
          fr: "Choisissez un thème dans Paramètres → Apparence : Standard, Fjord, Forêt, Sable, Minuit, Contraste ou « Comme mon HA » aux couleurs de votre Home Assistant. Clair, sombre ou système se règle par appareil ; le thème vous suit.",
          es: "Elige un tema en Ajustes → Apariencia: Estándar, Fiordo, Bosque, Arena, Medianoche, Contraste o “Como mi HA” con los colores de tu Home Assistant. Claro, oscuro o sistema se ajusta en cada dispositivo; el tema te sigue.",
          ru: "Выберите тему в Настройки → Оформление: Стандарт, Фьорд, Лес, Песок, Полночь, Контраст или «Как мой HA» в цветах вашего Home Assistant. Светлая, тёмная или системная яркость задаётся для каждого устройства, тема следует за вами.",
        },
        show: "appearance",
      },
      {
        icon: "mdi-palette-swatch-outline",
        title: {
          de: "Eigene Themes",
          en: "Your own themes",
          fr: "Vos propres thèmes",
          es: "Temas propios",
          ru: "Свои темы",
        },
        text: {
          de: "Im Editor baust du dein eigenes Theme, mit Vorschau auch fürs Handy und Hinweisen, wo Text schwer lesbar wird. Eigene Themes teilst du als Datei oder Text. Themes von anderen prüft HomeAce und zeigt sie dir, bevor du sie übernimmst.",
          en: "Build your own theme in the editor, with a preview for phones too and hints where text gets hard to read. Share your themes as a file or as text. HomeAce checks themes from others and shows them to you before you use them.",
          fr: "Créez votre propre thème dans l’éditeur, avec un aperçu aussi pour le téléphone et des indications là où le texte devient difficile à lire. Partagez vos thèmes en fichier ou en texte. HomeAce vérifie les thèmes des autres et vous les montre avant que vous les utilisiez.",
          es: "Crea tu propio tema en el editor, con vista previa también para el móvil y avisos donde el texto se lee mal. Comparte tus temas como archivo o como texto. HomeAce comprueba los temas de otros y te los muestra antes de que los adoptes.",
          ru: "Создавайте свою тему в редакторе, с предпросмотром и для телефона и подсказками, где текст плохо читается. Делитесь темами в виде файла или текста. Темы других HomeAce проверяет и показывает вам, прежде чем вы их примете.",
        },
        show: "appearance",
      },
      {
        icon: "mdi-shield-check-outline",
        title: {
          de: "Durchsicht als Übersicht",
          en: "The check-up as an overview",
          fr: "Le bilan en vue d'ensemble",
          es: "La revisión como resumen",
          ru: "Проверка в виде обзора",
        },
        text: {
          de: "Die Durchsicht zeigt ihre Funde als Karten: links wählen, rechts die Einträge mit „Öffnen“ und „Ausblenden“. Neu dabei: „Kürzlich gelöscht“ mit Automationen, Skripten und Szenen der letzten 30 Tage.",
          en: "The check-up shows its findings as cards: pick one on the left, see the entries on the right with “Open” and “Hide”. New: “Recently deleted” with automations, scripts and scenes from the last 30 days.",
          fr: "Le bilan présente ses constats sous forme de cartes : choisissez à gauche, les entrées s'affichent à droite avec « Ouvrir » et « Masquer ». Nouveau : « Supprimés récemment » avec les automatisations, scripts et scènes des 30 derniers jours.",
          es: "La revisión muestra sus hallazgos como tarjetas: eliges a la izquierda y a la derecha ves las entradas con “Abrir” y “Ocultar”. Nuevo: “Borrados hace poco” con automatizaciones, scripts y escenas de los últimos 30 días.",
          ru: "Проверка показывает находки карточками: выберите слева, справа — записи с кнопками «Открыть» и «Скрыть». Новое: «Недавно удалённые» с автоматизациями, скриптами и сценами за последние 30 дней.",
        },
        show: "checkup",
      },
      {
        icon: "mdi-cellphone-cog",
        title: {
          de: "Einstellungen am Handy",
          en: "Settings on phones",
          fr: "Paramètres sur téléphone",
          es: "Ajustes en el móvil",
          ru: "Настройки на телефоне",
        },
        text: {
          de: "Am Handy zeigt das Einstellungsfenster alle Bereiche als Liste mit ihren aktuellen Werten, jeder öffnet sich als eigene Seite. Die Zurück-Geste geht genau einen Schritt zurück.",
          en: "On a phone, the settings window lists all sections with their current values, and each opens as a page of its own. The back gesture goes back exactly one step.",
          fr: "Sur un téléphone, la fenêtre des paramètres affiche toutes les sections en liste avec leurs valeurs actuelles, chacune s’ouvre sur sa propre page. Le geste retour revient exactement d’un pas.",
          es: "En el móvil, la ventana de ajustes muestra todas las secciones en una lista con sus valores actuales, y cada una se abre en su propia página. El gesto de volver retrocede exactamente un paso.",
          ru: "На телефоне окно настроек показывает все разделы списком с текущими значениями, каждый открывается отдельной страницей. Жест «назад» возвращает ровно на один шаг.",
        },
      },
    ],
    more: 9,
  },
  {
    version: "0.14.1",
    items: [
      {
        icon: "mdi-filter-outline",
        title: {
          de: "Aktive Filter fallen auf",
          en: "Active filters stand out",
          fr: "Les filtres actifs se remarquent",
          es: "Los filtros activos se notan",
          ru: "Активные фильтры заметны",
        },
        text: {
          de: "Ist nur ein Teil der Liste zu sehen, zeigt der Filter das jetzt mit einem farbigen Rand. Bleibt die Liste leer, steht dort, was der Filter ausblendet. „Alle zeigen“ holt alles zurück.",
          en: "When only part of the list is showing, the filter now has a coloured border. If the list stays empty, it tells you what the filter hides, and “Show all” brings everything back.",
          fr: "Quand seule une partie de la liste est visible, le filtre a maintenant une bordure colorée. Si la liste reste vide, elle indique ce que le filtre masque, et « Tout afficher » ramène tout.",
          es: "Cuando solo se ve una parte de la lista, el filtro tiene ahora un borde de color. Si la lista queda vacía, dice qué oculta el filtro, y “Mostrar todo” lo trae todo de vuelta.",
          ru: "Если видна только часть списка, у фильтра теперь цветная рамка. Если список пуст, в нём написано, что скрывает фильтр, а «Показать все» возвращает всё.",
        },
      },
      {
        icon: "mdi-folder-eye-outline",
        title: {
          de: "Blasse Ordner, klar erklärt",
          en: "Faded folders, clearly explained",
          fr: "Dossiers estompés, bien expliqués",
          es: "Carpetas atenuadas, bien explicadas",
          ru: "Бледные папки с пояснением",
        },
        text: {
          de: "Findet der Filter in einem Ordner nichts, ist der Ordner jetzt immer blass, auch wenn du ihn selbst angelegt hast. Gesperrt ist er nicht. Was die Navigation bei einem Filter zählt, erklärt „Zahlen und blasse Ordner“ unter Einstellungen → Gut zu wissen.",
          en: "A folder where the filter finds nothing is now always faded, also one you created yourself. It is not locked. “Numbers and faded folders” under Settings → Good to know explains what the navigation counts with a filter.",
          fr: "Un dossier où le filtre ne trouve rien est maintenant toujours estompé, même si vous l'avez créé vous-même. Il n'est pas verrouillé. « Nombres et dossiers estompés » sous Paramètres → Bon à savoir explique ce que la navigation compte avec un filtre.",
          es: "Una carpeta en la que el filtro no encuentra nada aparece ahora siempre atenuada, también si la creaste tú. No está bloqueada. “Números y carpetas atenuadas” en Ajustes → Conviene saber explica qué cuenta la navegación con un filtro.",
          ru: "Папка, в которой фильтр ничего не находит, теперь всегда бледная, даже если вы создали её сами. Она не заблокирована. Что считает навигация при фильтре, объясняет раздел «Числа и бледные папки» в Настройки → Полезно знать.",
        },
      },
      {
        icon: "mdi-thermometer",
        title: {
          de: "Zahlen und Einheiten wie in Home Assistant",
          en: "Numbers and units as in Home Assistant",
          fr: "Nombres et unités comme dans Home Assistant",
          es: "Números y unidades como en Home Assistant",
          ru: "Числа и единицы как в Home Assistant",
        },
        text: {
          de: "Thermostate zeigen im Szenen-Editor die Einheit, in der Home Assistant rechnet, also auch °F. Zahlen erscheinen wie in Home Assistant in deiner Sprache: 21,5 °C statt 21.5 °C.",
          en: "Thermostats in the scene editor show the unit Home Assistant uses, °F included. Numbers and percentages are written the way Home Assistant writes them in your language.",
          fr: "Dans l'éditeur de scènes, les thermostats affichent l'unité utilisée par Home Assistant, °F compris. Les nombres s'écrivent comme dans Home Assistant dans votre langue : 21,5 °C au lieu de 21.5 °C.",
          es: "En el editor de escenas, los termostatos muestran la unidad que usa Home Assistant, también °F. Los números se escriben como en Home Assistant en tu idioma: 21,5 °C y 25%.",
          ru: "В редакторе сцен термостаты показывают единицу, в которой считает Home Assistant, в том числе °F. Числа пишутся как в Home Assistant на вашем языке: 21,5 °C и 25%.",
        },
      },
    ],
    more: 1,
  },
  {
    version: "0.14.0",
    items: [
      {
        icon: "mdi-palette-outline",
        title: {
          de: "Szenen bearbeiten, ohne dass das Licht umschaltet",
          en: "Edit scenes without your lights changing",
          fr: "Modifier les scènes sans que la lumière change",
          es: "Editar escenas sin que cambien las luces",
          ru: "Редактирование сцен без переключения света",
        },
        text: {
          de: "Helligkeit, Farbe, Rollläden und Heizung einfach einstellen und speichern, das Wohnzimmer bleibt, wie es ist. Sehen willst du es? „Vorschau“ oder „Ausprobieren“, danach ist alles wieder wie vorher.",
          en: "Set brightness, colour, covers and heating and save, while the living room stays as it is. Want to see it? “Preview” or “Try”, and afterwards everything is back to how it was.",
          fr: "Réglez luminosité, couleur, volets et chauffage puis enregistrez, le salon reste tel quel. Vous voulez voir ? « Aperçu » ou « Essayer », et ensuite tout redevient comme avant.",
          es: "Ajusta brillo, color, persianas y calefacción y guarda, mientras el salón se queda como está. ¿Quieres verlo? “Vista previa” o “Probar”, y después todo vuelve a estar como antes.",
          ru: "Настраивайте яркость, цвет, шторы и отопление и сохраняйте, а в гостиной ничего не меняется. Хотите увидеть? «Предпросмотр» или «Попробовать», а потом всё вернётся как было.",
        },
        show: "scenes",
      },
      {
        icon: "mdi-devices",
        title: {
          de: "Geräte in Ordnern, per Drag & Drop in Abläufe",
          en: "Devices in folders, dragged into flows",
          fr: "Les appareils dans des dossiers, glissés dans les déroulements",
          es: "Dispositivos en carpetas, arrastrados a los flujos",
          ru: "Устройства в папках и перетаскивание в логику",
        },
        text: {
          de: "Der neue Filter „Entitäten“ zeigt Lichter, Sensoren und Co. Zieh sie auf einen Ordner zum Einsortieren oder direkt in eine Automation: Aus dem Bewegungsmelder wird „Bewegung erkannt“, aus der Lampe „Einschalten“. Strg+Klick kombiniert Filter.",
          en: "The new filter “Entities” shows lights, sensors and more. Drag them onto a folder to sort them, or straight into an automation: the motion sensor becomes “Motion detected”, the lamp “Turn on”. Ctrl+click combines filters.",
          fr: "Le nouveau filtre « Entités » montre lumières, capteurs et le reste. Glissez-les sur un dossier pour les ranger, ou directement dans une automatisation : le détecteur de mouvement devient « Mouvement détecté », la lampe « Allumer ». Ctrl+clic combine les filtres.",
          es: "El nuevo filtro “Entidades” muestra luces, sensores y más. Arrástralos a una carpeta para ordenarlos, o directamente a una automatización: el sensor de movimiento se convierte en “Movimiento detectado”, la lámpara en “Encender”. Ctrl+clic combina filtros.",
          ru: "Новый фильтр «Объекты» показывает свет, датчики и остальное. Перетащите их на папку, чтобы разложить, или прямо в автоматизацию: датчик движения станет «Обнаружено движение», лампа — «Включить». Ctrl+клик объединяет фильтры.",
        },
        show: "entities",
      },
      {
        icon: "mdi-tune-variant",
        title: {
          de: "Helfer einstellen",
          en: "Helper settings",
          fr: "Réglages des entrées",
          es: "Ajustes de los ayudantes",
          ru: "Настройки вспомогательных элементов",
        },
        text: {
          de: "Bereiche, Schritte, Optionen, Längen und Dauern direkt im Tab „Einstellungen“ ändern. Passt etwas nicht, sagt HomeAce es vor dem Speichern.",
          en: "Change ranges, steps, options, lengths and durations right in the “Settings” tab. If something does not fit, HomeAce says so before saving.",
          fr: "Modifiez plages, pas, options, longueurs et durées directement dans l'onglet « Réglages ». Si quelque chose ne va pas, HomeAce le signale avant l'enregistrement.",
          es: "Cambia rangos, pasos, opciones, longitudes y duraciones directamente en la pestaña “Ajustes”. Si algo no encaja, HomeAce lo avisa antes de guardar.",
          ru: "Меняйте диапазоны, шаги, варианты, длины и длительности прямо на вкладке «Настройки». Если что-то не так, HomeAce скажет об этом до сохранения.",
        },
        show: "helpers",
      },
      {
        icon: "mdi-content-copy",
        title: {
          de: "Helfer duplizieren",
          en: "Duplicate helpers",
          fr: "Dupliquer des entrées",
          es: "Duplicar ayudantes",
          ru: "Копирование вспомогательных элементов",
        },
        text: {
          de: "Das Kopie-Symbol hinter dem Stift gibt es jetzt auch für Helfer: mit Einstellungen, Ordner, Labels und Bereich. Der Wert startet neu.",
          en: "The copy icon next to the pencil now works for helpers too: with settings, folder, labels and area. The value starts fresh.",
          fr: "L'icône de copie à côté du crayon fonctionne désormais aussi pour les entrées : avec réglages, dossier, étiquettes et pièce. La valeur repart de zéro.",
          es: "El icono de copia junto al lápiz ahora también sirve para los ayudantes: con ajustes, carpeta, etiquetas y área. El valor empieza de nuevo.",
          ru: "Значок копирования рядом с карандашом теперь работает и для вспомогательных элементов: с настройками, папкой, метками и пространством. Значение начинается заново.",
        },
        show: "helpers",
      },
      {
        icon: "mdi-label-multiple-outline",
        title: {
          de: "Labels und Icons",
          en: "Labels and icons",
          fr: "Étiquettes et icônes",
          es: "Etiquetas e iconos",
          ru: "Метки и значки",
        },
        text: {
          de: "Labels anlegen, umbenennen, einfärben und vielen Einträgen auf einmal geben. Vor dem Löschen siehst du, wo ein Label noch gebraucht wird. Und neu: Icons aus Paketen wie custom-brand-icons zeigen und auswählen.",
          en: "Create, rename and colour labels and give them to many entries at once. Before deleting one, you see where it is still used. Also new: show and pick icons from packs like custom-brand-icons.",
          fr: "Créez, renommez et colorez des étiquettes et attribuez-les à de nombreuses entrées d'un coup. Avant d'en supprimer une, vous voyez où elle sert encore. Nouveau aussi : afficher et choisir des icônes de packs comme custom-brand-icons.",
          es: "Crea, renombra y colorea etiquetas y asígnalas a muchas entradas a la vez. Antes de eliminar una, ves dónde se sigue usando. También nuevo: mostrar y elegir iconos de paquetes como custom-brand-icons.",
          ru: "Создавайте, переименовывайте и раскрашивайте метки и назначайте их сразу многим элементам. Перед удалением видно, где метка ещё используется. А ещё: значки из пакетов вроде custom-brand-icons видны и доступны для выбора.",
        },
      },
      {
        icon: "mdi-gift-outline",
        title: {
          de: "Was ist neu",
          en: "What's new",
          fr: "Nouveautés",
          es: "Novedades",
          ru: "Что нового",
        },
        text: {
          de: "Nach einem Update zeigt das Geschenk oben rechts, was neu ist. Unter dem Zahnrad findest du es jederzeit wieder.",
          en: "After an update, the gift at the top right shows what is new. You can always find it again under the gear.",
          fr: "Après une mise à jour, le cadeau en haut à droite montre les nouveautés. Vous le retrouvez à tout moment sous l'engrenage.",
          es: "Tras una actualización, el regalo de arriba a la derecha muestra las novedades. Siempre puedes volver a encontrarlo en el engranaje.",
          ru: "После обновления подарок в правом верхнем углу показывает, что нового. Его всегда можно снова открыть через шестерёнку.",
        },
        show: "settings",
      },
    ],
  },
];
