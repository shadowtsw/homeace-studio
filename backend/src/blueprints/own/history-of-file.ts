import type { BlueprintRef } from "../repositories/blueprint.repository";
import type { OwnHistoryRepository } from "../repositories/own-history.repository";
import type { OwnHistory } from "./own-history";

/** The history a file belongs to: as its main file or as one of its frozen copies. */
export async function historyOfFile(
  histories: OwnHistoryRepository,
  { domain, path }: BlueprintRef,
): Promise<OwnHistory | null> {
  const own = await histories.read({ domain, path });
  if (own && own.versions.length > 0) return own;
  const all = await histories.list(domain);
  const main = all.find((index) => index.versions.some((item) => item.copyPath === path));
  return main ? histories.read({ domain, path: main.path }) : null;
}
