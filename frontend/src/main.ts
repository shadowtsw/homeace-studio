import { createApp } from "vue";
import { createPinia } from "pinia";
import "@mdi/font/css/materialdesignicons.css";
// Bundled instead of Google Fonts: the add-on must work without internet.
import "@fontsource/instrument-sans/400.css";
import "@fontsource/instrument-sans/500.css";
import "@fontsource/instrument-sans/600.css";
import "@fontsource/instrument-sans/700.css";
import "@fontsource/bricolage-grotesque/600.css";
import "@fontsource/bricolage-grotesque/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";

import { i18n } from "./i18n";
import App from "./App.vue";
import { PREFERENCES } from "./constants/preferences";
import router from "./router";
import { useAdminStore } from "./stores/adminStore";
import { useAuthStore } from "./stores/authStore";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/busy.css";
import "./styles/pickRows.css";
import "./styles/dropTarget.css";
import { captureEarlierVisit } from "./utils/whatsNew/earlierVisit";

// Before any store exists: the stores write their defaults at once, and "What's new" needs to know
// whether this browser knew HomeAce Studio before (a fresh install has nothing to catch up on).
captureEarlierVisit(PREFERENCES.seenVersion.storageKey);

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(i18n);
app.use(router);

// HomeAce in its own container shows its login page first (docs/features/docker-login.md); inside
// HA this is one quick "not here" from the backend before the app appears, or the reason why it does
// not open (administrators only).
useAdminStore(pinia).init();
void useAuthStore(pinia)
  .init()
  .finally(() => app.mount("#app"));
