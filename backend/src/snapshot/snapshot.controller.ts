import { Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";

import { HomeSnapshotService } from "./home-snapshot.service";

/** The reading of the home that check-up, batteries, areas and dependencies share (docs/api.md). */
@Controller("snapshot")
export class SnapshotController {
  constructor(private readonly snapshots: HomeSnapshotService) {}

  @Post("renew")
  @HttpCode(HttpStatus.OK)
  renew(): null {
    this.snapshots.renew();

    return null;
  }
}
