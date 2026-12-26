import { Module } from "@nestjs/common";

import { EditorModule } from "../editor/editor.module";
import { EntriesModule } from "../entries/entries.module";
import { GroupsModule } from "../groups/groups.module";
import { HaModule } from "../ha/ha.module";
import { HelpersModule } from "../helpers/helpers.module";
import { OverlayModule } from "../overlay/overlay.module";
import { SnapshotModule } from "../snapshot/snapshot.module";
import { VersionsModule } from "../versions/versions.module";
import { EntityReferences } from "./entity-references";
import { FlowReferenceWriter } from "./flow-reference-writer";
import { RenameController } from "./rename.controller";
import { RenameService } from "./rename.service";

/** Changing an entity ID together with the flows that name it. */
@Module({
  imports: [
    HaModule,
    EntriesModule,
    EditorModule,
    GroupsModule,
    HelpersModule,
    OverlayModule,
    SnapshotModule,
    VersionsModule,
  ],
  controllers: [RenameController],
  providers: [RenameService, EntityReferences, FlowReferenceWriter],
})
export class RenameModule {}
