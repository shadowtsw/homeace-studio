import { Subject } from "rxjs";

import type { NameInFileService } from "./name-in-file.service";

/** For tests that build `EntriesService` or the snapshot by hand: a rename leaves every config as it is. */
export const nameInFileStub = (): NameInFileService =>
  ({
    write: () => Promise.resolve("none"),
    read: () => Promise.resolve({ status: "none", alias: null, reason: null }),
    written$: new Subject<string>(),
    checked$: new Subject<string>(),
  }) as unknown as NameInFileService;
