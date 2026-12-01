/** Only this computer. */
const LOOPBACK_ADDRESS = "127.0.0.1";

export type ListenHostOptions = {
  isAddon: boolean;
  isDemo: boolean;
  /** HOST from the environment; blank counts as missing. */
  host: string | undefined;
};

/**
 * The address the servers (UI and API, AI access) listen on.
 *
 * The app inside HA listens everywhere, since ingress reaches it from another container, and so does
 * the demo, whose home is invented. Against a real HA it is this computer only, because there is no
 * login; the image sets HOST, since Docker's port mapping decides there who gets in.
 *
 * @returns The address, or null for every address.
 */
export function listenHost({ isAddon, isDemo, host }: ListenHostOptions): string | null {
  if (isAddon || isDemo) return null;

  return host?.trim() || LOOPBACK_ADDRESS;
}
