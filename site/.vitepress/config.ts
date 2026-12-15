import { defineConfig } from "vitepress";

/**
 * The tutorial site on GitHub Pages: short clips and a few sentences per task, English only.
 * Rules and how it is published: docs/features/tutorial-site.md.
 */

/** The Stable version the clips were recorded from; the Pages workflow sets it from the release tag. */
const version = process.env.HOMEACE_VERSION ?? "dev";

export default defineConfig({
  lang: "en",
  title: "HomeAce Studio",
  description: "Short clips for every step in HomeAce Studio, the calmer home for your HA automations.",
  base: "/homeace-studio/",
  cleanUrls: true,
  // Nothing from other servers: the search runs in the page, the font ships with the theme.
  head: [
    ["link", { rel: "icon", type: "image/png", href: "/homeace-studio/icon.png" }],
    ["meta", { name: "referrer", content: "no-referrer" }],
  ],
  themeConfig: {
    logo: "/icon.png",
    nav: [
      { text: "Get started", link: "/get-started/" },
      { text: "Good to know", link: "/good-to-know" },
    ],
    sidebar: [
      {
        text: "Get started",
        items: [
          { text: "Install and open", link: "/get-started/" },
          { text: "Find your way around", link: "/get-started/find-your-way" },
          { text: "Drag and drop", link: "/get-started/drag-and-drop" },
          { text: "Your first automation", link: "/get-started/first-automation" },
          { text: "Save to HA", link: "/get-started/save-to-ha" },
        ],
      },
      {
        text: "Automations",
        items: [
          { text: "Move a step to another branch", link: "/automations/move-step" },
          { text: "Teach HomeAce your remote's buttons", link: "/automations/remote-buttons" },
          { text: "Fold big blocks and give them a note", link: "/automations/fold-blocks" },
        ],
      },
      {
        text: "Blueprints",
        items: [
          { text: "Turn your automation into a blueprint", link: "/blueprints/make-blueprint" },
          { text: "Leave room for your own steps", link: "/blueprints/own-steps" },
          { text: "Use a blueprint", link: "/blueprints/use-blueprint" },
          { text: "Get a blueprint from the community", link: "/blueprints/get-blueprint" },
          { text: "Share your blueprint", link: "/blueprints/share-blueprint" },
          { text: "Move automations to a new version", link: "/blueprints/versions" },
        ],
      },
      { text: "Good to know", link: "/good-to-know" },
    ],
    search: { provider: "local" },
    socialLinks: [{ icon: "github", link: "https://github.com/shadowtsw/homeace-studio" }],
    footer: {
      message: `Shows HomeAce Studio ${version}`,
      copyright: "MIT License",
    },
  },
});
