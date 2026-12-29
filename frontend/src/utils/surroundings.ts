import { PLACE, type ContainerFacts, type Place, type Surroundings } from "@/types/surroundings";

const WEB_ADDRESS = /^https?:\/\//;

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

const isPlace = (value: unknown): value is Place =>
  Object.values(PLACE).some((place) => place === value);

/** Links are built from the address, so anything but http and https is refused here once more. */
function readContainer(value: unknown): ContainerFacts | null {
  const { haUrl, dataFolder } = asRecord(value);
  if (typeof haUrl !== "string" || !WEB_ADDRESS.test(haUrl)) return null;
  if (typeof dataFolder !== "string") return null;

  return { haUrl, dataFolder };
}

/**
 * The backend's answer as a fresh object with only the known fields. Anything missing or unknown
 * reads as "not known", which behaves like the app.
 */
export function readSurroundings(answer: unknown): Surroundings {
  const { place, noLoginUnsafe, container } = asRecord(answer);

  return {
    place: isPlace(place) ? place : null,
    isNoLoginUnsafe: noLoginUnsafe === true,
    container: place === PLACE.container ? readContainer(container) : null,
  };
}
