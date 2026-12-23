import { SetMetadata } from "@nestjs/common";

export const SAVE_PLACE_KEY = "savePlace";

/**
 * Marks the route behind a save place: what the user typed waits in the page (editor, form,
 * dialog, a name field) and a button named "Speichern", "In HA speichern" or "Anlegen" sends it
 * again. When Home Assistant drops away during such a request, the answer is
 * `503 HA_UNREACHABLE_SAVING` ("… Vielleicht ist schon ein Teil gespeichert. Bitte noch einmal
 * speichern."). Every other route (start, delete, on/off, move, reading) answers
 * `503 HA_UNREACHABLE` ("… Bitte noch einmal versuchen."), see `SavePlaceInterceptor`.
 *
 * Every write route is listed with its choice in `save-places.spec.ts`: a new one fails there
 * until it is decided.
 */
export const SavePlace = () => SetMetadata(SAVE_PLACE_KEY, true);
