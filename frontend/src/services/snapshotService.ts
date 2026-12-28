import { apiPost } from "./api";

/**
 * The backend shares one reading of the home between requests; this makes it read again when that
 * one is no longer from just now.
 */
export async function renewReading(): Promise<void> {
  await apiPost<null>({ path: "/snapshot/renew" });
}
