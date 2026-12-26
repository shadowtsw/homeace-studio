import { DEFAULT_LANGUAGE, LANGUAGES, getCatalog, isKnownMessageId } from "./catalog";
import { MESSAGE_ID } from "./message-ids";

describe("message catalog", () => {
  it("has a non-empty text for every message ID in every language", () => {
    const idsWithoutText = LANGUAGES.flatMap((language) => {
      const catalog = getCatalog(language);
      return Object.values(MESSAGE_ID)
        .filter((messageId) => !catalog[messageId]?.trim())
        .map((messageId) => `${language}: ${messageId}`);
    });

    expect(LANGUAGES).toEqual(["de", "en", "fr", "es", "ru"]);
    expect(idsWithoutText).toEqual([]);
  });

  // Owner 22.12. (Session 144 Punkt 5): no "reload", unsaved work does not live through it
  it("says after HA was gone under a save place that a part may be saved and to save again", () => {
    expect(getCatalog("de")[MESSAGE_ID.haUnreachableSaving]).toBe(
      "Home Assistant war kurz nicht erreichbar. Vielleicht ist schon ein Teil gespeichert. Bitte noch einmal speichern.",
    );
  });

  // Owner 22.12. 20:51 (Session 146 point 4): start, delete, on/off are no saving
  it("says after HA was gone everywhere else to try again, without a word about saving", () => {
    expect(getCatalog("de")[MESSAGE_ID.haUnreachable]).toBe(
      "Home Assistant war kurz nicht erreichbar. Bitte noch einmal versuchen.",
    );
    const mentionsSaving = LANGUAGES.filter((language) =>
      /speicher|save|guard|enregistr|сохран/i.test(getCatalog(language)[MESSAGE_ID.haUnreachable]),
    );
    expect(mentionsSaving).toEqual([]);
  });

  it("mentions a reload in neither text", () => {
    const mentionsReload = LANGUAGES.filter((language) =>
      [MESSAGE_ID.haUnreachable, MESSAGE_ID.haUnreachableSaving].some((id) =>
        /neuladen|reload|recarga|recharg|перезагруз/i.test(getCatalog(language)[id]),
      ),
    );
    expect(mentionsReload).toEqual([]);
  });

  it("falls back to the default language", () => {
    expect(getCatalog("xx")).toBe(getCatalog(DEFAULT_LANGUAGE));
    expect(getCatalog(undefined)).toBe(getCatalog(DEFAULT_LANGUAGE));
  });

  it("recognizes only catalog IDs", () => {
    expect(isKnownMessageId("NOT_FOUND")).toBe(true);
    expect(isKnownMessageId("Cannot GET /nope")).toBe(false);
    expect(isKnownMessageId(42)).toBe(false);
  });
});
