import { applyDecorators, SetMetadata } from "@nestjs/common";

export const SAVE_PLACE_KEY = "savePlace";
export const SAVE_PLACE_FIELDS_KEY = "savePlaceFields";

/**
 * Marks the route behind a save place: what the user typed waits in the page (editor, form,
 * dialog, a name field) and a button named "Speichern", "In HA speichern" or "Anlegen" sends it
 * again. When Home Assistant drops away during such a request, the answer is
 * `503 HA_UNREACHABLE_SAVING` ("… Vielleicht ist schon ein Teil gespeichert. Bitte noch einmal
 * speichern."). Every other route (start, delete, on/off, move, reading) answers
 * `503 HA_UNREACHABLE` ("… Bitte noch einmal versuchen."), see `SavePlaceInterceptor`.
 *
 * A route that several places share (`PATCH entries/:entityId`: the form, a name field, but also
 * "Deaktivieren" and "Bereich zuweisen") decides by the request: with `onlyWith` it is a save place
 * only when the body names at least one of these fields, otherwise it answers like any other route
 * (0.17.3, Session 209).
 *
 * Every write route is listed with its choice in `save-places.spec.ts`: a new one fails there
 * until it is decided.
 */
export const SavePlace = ({ onlyWith }: { onlyWith?: readonly string[] } = {}) =>
  applyDecorators(
    SetMetadata(SAVE_PLACE_KEY, true),
    SetMetadata(SAVE_PLACE_FIELDS_KEY, onlyWith ?? null),
  );
