// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchMcp, renewMcpToken, type McpOverview } from "@/services/aiService";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import type { Place } from "@/types/surroundings";

import McpSettingsPanel from "../McpSettingsPanel.vue";

vi.mock("@/services/aiService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/aiService")>()),
  fetchMcp: vi.fn<typeof fetchMcp>(),
  renewMcpToken: vi.fn<typeof renewMcpToken>(),
}));
const fetchMock = vi.mocked(fetchMcp);
const renewMock = vi.mocked(renewMcpToken);

const OVERVIEW: McpOverview = {
  isEnabled: true,
  token: "hac_abcdefghijkmnopqrstuvwxyzABCDEF",
  path: "/mcp",
  containerPort: 8098,
  hostPort: 8098,
  isAddon: true,
  lastConnection: null,
  isTokenForeign: false,
};

async function mountPanel() {
  const panel = mount(McpSettingsPanel, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { McpAccessRules: true },
    },
  });
  await flushPromises();
  return panel;
}

describe("McpSettingsPanel: a token HomeAce did not make (BE-12 floor)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("says nothing about the token while it is one HomeAce made", async () => {
    fetchMock.mockResolvedValue(OVERVIEW);

    const panel = await mountPanel();

    expect(panel.find(".missing-note").exists()).toBe(false);
  });

  it("says it opens nothing and how to get a valid one, next to the button that does it", async () => {
    fetchMock.mockResolvedValue({ ...OVERVIEW, token: "geheim", isTokenForeign: true });

    const panel = await mountPanel();

    const note = panel.find(".missing-note");
    expect(note.text()).toBe(de.ai.tokenForeign);
    expect(note.text()).toContain(de.ai.renew);
    const renew = panel.findAll("button").find((button) => button.text() === de.ai.renew);
    expect(renew?.attributes("disabled")).toBeUndefined();
  });

  it("drops the note once a new token is made", async () => {
    fetchMock.mockResolvedValue({ ...OVERVIEW, token: "geheim", isTokenForeign: true });
    renewMock.mockResolvedValue(OVERVIEW);
    const panel = await mountPanel();

    const renew = panel.findAll("button").find((button) => button.text() === de.ai.renew);
    await renew?.trigger("click");
    await flushPromises();

    expect(panel.find(".missing-note").exists()).toBe(false);
  });
});

describe("McpSettingsPanel: how to open the port, by place", () => {
  const container = { haUrl: "http://nas:8123", dataFolder: "/config", outdatedHa: null };
  beforeEach(() => setActivePinia(createPinia()));

  async function stepAt(place: Place, isAddon: boolean) {
    useSurroundingsStore().set({ place, container });
    fetchMock.mockResolvedValue({ ...OVERVIEW, isAddon });

    return (await mountPanel()).get(".mcp__step");
  }

  it("names Docker in HomeAce's own container, and never says the port is open already", async () => {
    const step = await stepAt("container", false);

    expect(step.get("b").text()).toBe("Port in Docker freigeben");
    expect(step.get("small").text()).toBe(
      "HomeAce wartet im Container auf Port 8098. Gib ihn in Docker mit derselben Nummer frei (8098:8098), sonst erreicht ihn die KI nicht.",
    );
    expect(step.classes()).not.toContain("mcp__step--done");
  });

  it.each<{ place: Place; isAddon: boolean; text: string }>([
    {
      place: "app",
      isAddon: true,
      text: "Port 8098 ist freigegeben. Erreichbar in deinem Heimnetz, außer du leitest ihn selbst weiter.",
    },
    {
      place: "demo",
      isAddon: false,
      text: "Läuft außerhalb von Home Assistant: direkt erreichbar auf Port 8098.",
    },
  ])("stays as it was in the place $place", async ({ place, isAddon, text }) => {
    const step = await stepAt(place, isAddon);

    expect(step.get("b").text()).toBe("Port in Home Assistant freigeben");
    expect(step.get("small").text()).toBe(text);
    expect(step.classes()).toContain("mcp__step--done");
  });
});
