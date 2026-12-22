import type { NameInFileService } from "./name-in-file.service";

/** For tests that build `EntriesService` by hand: a rename leaves every config as it is. */
export const nameInFileStub = (): NameInFileService =>
  ({ write: () => Promise.resolve("none") }) as unknown as NameInFileService;
