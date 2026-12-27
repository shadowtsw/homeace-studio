import type { LoginReason } from "@/utils/auth/loginReason";
import { wasLoggedIn } from "@/utils/auth/rememberedLogin";

import type { SessionStart } from "./session";

/** Why nobody is logged in when the page starts and the address does not say. */
export function reasonWithoutSession({ check, code }: SessionStart): LoginReason | null {
  if (code === "wrongAddress") return "refused";
  if (code === "refused") return "stale";
  if (check.kind === "loggedOut" && check.isKeyMissing) return "notKept";

  return wasLoggedIn() ? "expired" : null;
}
