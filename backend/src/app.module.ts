import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";

import { AiModule } from "./ai/ai.module";
import { AuthModule } from "./auth/auth.module";
import { LOCAL_ENV_FILE } from "./app.constants";
import { CheckupModule } from "./checkup/checkup.module";
import { CategoriesModule } from "./categories/categories.module";
import { EntryAreasModule } from "./areas/entry-areas.module";
import { BatteryModule } from "./battery/battery.module";
import { BlueprintsModule } from "./blueprints/blueprints.module";
import { LabelsModule } from "./labels/labels.module";
import { DependenciesModule } from "./dependencies/dependencies.module";
import { ScenesModule } from "./scenes/scenes.module";
import { TracesModule } from "./traces/traces.module";
import { RenameModule } from "./rename/rename.module";
import { DuplicateModule } from "./duplicate/duplicate.module";
import { ApiExceptionFilter } from "./common/api/api-exception.filter";
import { ResponseEnvelopeInterceptor } from "./common/api/response-envelope.interceptor";
import { SameEntryInterceptor } from "./common/api/same-entry.interceptor";
import { SavePlaceInterceptor } from "./common/api/save-place.interceptor";
import { EditorModule } from "./editor/editor.module";
import { EntitiesModule } from "./entities/entities.module";
import { EntriesModule } from "./entries/entries.module";
import { EntitySortingModule } from "./entity-sorting/entity-sorting.module";
import { HaModule } from "./ha/ha.module";
import { HelpersModule } from "./helpers/helpers.module";
import { LiveModule } from "./live/live.module";
import { LookupsModule } from "./lookups/lookups.module";
import { MessagesModule } from "./messages/messages.module";
import { PreferencesModule } from "./preferences/preferences.module";
import { ThemesModule } from "./themes/themes.module";
import { VersionsModule } from "./versions/versions.module";
import { DryRunModule } from "./dryrun/dryrun.module";
import { TemplatesModule } from "./templates/templates.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: LOCAL_ENV_FILE }),
    HaModule,
    AuthModule,
    MessagesModule,
    CategoriesModule,
    EntitiesModule,
    EntriesModule,
    HelpersModule,
    LookupsModule,
    LiveModule,
    EditorModule,
    AiModule,
    CheckupModule,
    DependenciesModule,
    EntryAreasModule,
    BatteryModule,
    LabelsModule,
    TracesModule,
    ScenesModule,
    RenameModule,
    DuplicateModule,
    PreferencesModule,
    ThemesModule,
    EntitySortingModule,
    VersionsModule,
    DryRunModule,
    BlueprintsModule,
    TemplatesModule,
  ],
  providers: [
    // Every answer uses the { message, error, data } envelope (docs/api.md).
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    // Home Assistant away under a save place: "save again", everywhere else "try again"
    { provide: APP_INTERCEPTOR, useClass: SavePlaceInterceptor },
    // A save for an entry whose entity ID is another one's by now is refused
    { provide: APP_INTERCEPTOR, useClass: SameEntryInterceptor },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
