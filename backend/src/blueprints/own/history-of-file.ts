import type { BlueprintRef } from "../repositories/blueprint.repository";
import type { OwnHistoryRepository } from "../repositories/own-history.repository";
import type { OwnHistory } from "./own-history";

/**
 * The history a file belongs to: as one of its frozen copies or as its main file. A history that
 * holds the file as a copy counts first: one begun for the copy itself in an app that did not know
 * it (0.17.0 to 0.17.2, Fund 118) would keep it apart from its blueprint for good.
 */
export async function historyOfFile(
  histories: OwnHistoryRepository,
  { domain, path }: BlueprintRef,
): Promise<OwnHistory | null> {
  const all = await histories.list(domain);
  const main = all.find((index) => index.versions.some((item) => item.copyPath === path));
  if (main) return histories.read({ domain, path: main.path });
  const own = await histories.read({ domain, path });
  return own && own.versions.length > 0 ? own : null;
}
