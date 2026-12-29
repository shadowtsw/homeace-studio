/**
 * Where a kept preference applies. What the user sets on purpose follows them to every device
 * ("user": later stored per HA user in the overlay); what HomeAce Studio remembers by itself stays on
 * this device ("device": pane widths differ per screen). The settings window shows the scope next to
 * every setting.
 */
export const PREFERENCE_SCOPE = {
  user: "user",
  device: "device",
} as const;

export type PreferenceScope = (typeof PREFERENCE_SCOPE)[keyof typeof PREFERENCE_SCOPE];

export type Preference = {
  /** Key in the browser's storage; everything of HomeAce Studio starts with "homeace.". */
  storageKey: string;
  scope: PreferenceScope;
};

/**
 * Every preference HomeAce Studio keeps, with its scope. A new one is added here first, so its
 * scope is decided once and the settings window can show it.
 */
export const PREFERENCES = {
  locale: { storageKey: "homeace.locale", scope: PREFERENCE_SCOPE.user },
  technicalDetails: { storageKey: "homeace.technicalDetails", scope: PREFERENCE_SCOPE.user },
  /** Label chips under each name in the list. */
  listLabels: { storageKey: "homeace.listLabels", scope: PREFERENCE_SCOPE.user },
  /** While a group is open, the "Entitäten" tab leaves out what cannot join it (on by default). */
  hideGroupMisfits: { storageKey: "homeace.hideGroupMisfits", scope: PREFERENCE_SCOPE.user },
  sceneAutoSave: { storageKey: "homeace.sceneAutoSave", scope: PREFERENCE_SCOPE.user },
  /**
   * The week editor of a schedule: "Ändern: Alle gewählten Tage | Nur Mo" (dummy v82, owner
   * 10.12.); kept until the user picks the other, also after a reload. Nothing of it goes to HA.
   */
  scheduleEditScope: { storageKey: "homeace.scheduleEditScope", scope: PREFERENCE_SCOPE.user },
  /** Opening an entry leaves folded details folded ("Details beim Öffnen: eingeklappt lassen"). */
  keepDetailsFolded: { storageKey: "homeace.keepDetailsFolded", scope: PREFERENCE_SCOPE.user },
  /** Several entries open at once in the detail column (0.18, on by default). */
  tabsEnabled: { storageKey: "homeace.tabsEnabled", scope: PREFERENCE_SCOPE.user },
  /** How many runs new automations and scripts keep. */
  storedTraces: { storageKey: "homeace.storedTraces", scope: PREFERENCE_SCOPE.user },
  /** The version whose "What's new" highlights the user confirmed with "OK". */
  seenVersion: { storageKey: "homeace.seenVersion", scope: PREFERENCE_SCOPE.user },
  /** The chosen theme (its id); it follows the user like the language. */
  theme: { storageKey: "homeace.theme", scope: PREFERENCE_SCOPE.user },
  /** Light, dark or as the system: depends on the device (a wall tablet light, a phone dark). */
  colorMode: { storageKey: "homeace.colorMode", scope: PREFERENCE_SCOPE.device },
  /**
   * Own themes: this browser's copy. With a HA user they follow the user through their own endpoint
   * (/api/themes, too large for a setting); the copy only shows them at once on the next start.
   */
  ownThemes: { storageKey: "homeace.ownThemes", scope: PREFERENCE_SCOPE.device },
  paneWidths: { storageKey: "homeace.paneWidths", scope: PREFERENCE_SCOPE.device },
  detailFolded: { storageKey: "homeace.detailFolded", scope: PREFERENCE_SCOPE.device },
  /**
   * Folded blocks of a flow, per entry by their place ("actions.2"; 0.17.0, Fund 16): remembered by
   * HomeAce Studio like the column widths, so it stays on this device.
   */
  flowFolded: { storageKey: "homeace.flowFolded", scope: PREFERENCE_SCOPE.device },
  /**
   * The entity IDs of the open tabs and which one is active, for the next start (0.18): it belongs to
   * the screen in front of the user. Read and written only by `useKeptTabs`.
   */
  openTabs: { storageKey: "homeace.openTabs", scope: PREFERENCE_SCOPE.device },
  navMode: { storageKey: "homeace.navMode", scope: PREFERENCE_SCOPE.device },
  listScopes: { storageKey: "homeace.scopes", scope: PREFERENCE_SCOPE.device },
  /**
   * "Deaktivierte ausblenden" over the entities of the list; off at the start. Follows the user
   * like hideGroupMisfits.
   */
  hideDisabledEntities: {
    storageKey: "homeace.hideDisabledEntities",
    scope: PREFERENCE_SCOPE.user,
  },
  /** The tab the settings window opened last. */
  settingsTab: { storageKey: "homeace.settingsTab", scope: PREFERENCE_SCOPE.device },
  /** Which edition of the Preview note was opened here; a newer one shows the dot again. */
  previewNoteRead: { storageKey: "homeace.previewNoteRead", scope: PREFERENCE_SCOPE.device },
  /** The note behind the "DEMO" mark was opened here; until then its dot shows. */
  demoNoteRead: { storageKey: "homeace.demoNoteRead", scope: PREFERENCE_SCOPE.device },
  /** "Verstanden" on the card "So funktionieren Versionen". */
  versionsGuideRead: {
    storageKey: "homeace.versionsGuideRead",
    scope: PREFERENCE_SCOPE.device,
  },
  /**
   * HomeAce in its own container: this browser was logged in, so the login page says "abgelaufen"
   * instead of nothing. Only "true" or missing; nothing of the session itself.
   */
  wasLoggedIn: { storageKey: "homeace.wasLoggedIn", scope: PREFERENCE_SCOPE.device },
  /**
   * HomeAce in its own container: the key half of the login (`services/sessionKey.ts`), worth
   * nothing without the cookie. Never leaves this browser but as the header to HomeAce itself.
   */
  sessionKey: { storageKey: "homeace.sessionKey", scope: PREFERENCE_SCOPE.device },
} as const satisfies Record<string, Preference>;
