import { BadRequestException } from "@nestjs/common";

import type { HomeSnapshotService } from "../../snapshot/home-snapshot.service";
import type { OwnHistoryRepository } from "../repositories/own-history.repository";
import { OwnHistoryRestartService } from "./own-history-restart.service";

function setup(keptAs: string | null) {
  const histories = { restart: jest.fn().mockResolvedValue(keptAs) };
  const snapshots = { invalidate: jest.fn() };
  const service = new OwnHistoryRestartService(
    histories as unknown as OwnHistoryRepository,
    snapshots as unknown as HomeSnapshotService,
  );
  return { service, histories, snapshots };
}

describe("OwnHistoryRestartService (finding 6 v2)", () => {
  it("restarts the history of a main file in homeace/ and answers where the old one is kept", async () => {
    const { service, histories, snapshots } = setup("automation-x.json.gz.broken-2026-12-16");

    const answer = await service.restart({ domain: "automation", path: "homeace/bad.yaml" });

    expect(answer).toEqual({ keptAs: "automation-x.json.gz.broken-2026-12-16" });
    expect(histories.restart).toHaveBeenCalledWith({
      domain: "automation",
      path: "homeace/bad.yaml",
    });
    expect(snapshots.invalidate).toHaveBeenCalled();
  });

  it("changes nothing for a history that can be read", async () => {
    const { service, snapshots } = setup(null);

    expect(await service.restart({ domain: "script", path: "homeace/ok.yaml" })).toEqual({
      keptAs: null,
    });
    expect(snapshots.invalidate).not.toHaveBeenCalled();
  });

  it("restarts an own file made outside HomeAce with other characters (counter-review G11)", async () => {
    const { service, histories } = setup("kept");

    for (const path of ["homeace/My.Blueprint.yaml", "homeace/sub/Bad Licht.yaml"]) {
      expect(await service.restart({ domain: "automation", path })).toEqual({ keptAs: "kept" });
    }
    expect(histories.restart).toHaveBeenCalledTimes(2);
  });

  it("refuses a path outside homeace/ before the repository is asked", async () => {
    const { service, histories } = setup(null);

    for (const path of [
      "imported/a.yaml",
      "../homeace/a.yaml",
      "homeace/../x.yaml",
      "homeace/a/../../x.yaml",
    ]) {
      await expect(service.restart({ domain: "automation", path })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
    expect(histories.restart).not.toHaveBeenCalled();
  });
});
