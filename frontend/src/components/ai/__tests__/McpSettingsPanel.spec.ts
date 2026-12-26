// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchMcp, renewMcpToken, type McpOverview } from "@/services/aiService";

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
