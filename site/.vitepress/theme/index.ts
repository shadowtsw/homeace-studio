import DefaultTheme from "vitepress/theme";
import type { Theme } from "vitepress";

import Clip from "./Clip.vue";
import "./homeace.css";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("Clip", Clip);
  },
} satisfies Theme;
