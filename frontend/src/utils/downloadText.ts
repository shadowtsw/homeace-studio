/** The download needs the address for a moment after the click; then it is given back. */
const DOWNLOAD_URL_LIFETIME_MS = 10_000;

/**
 * "Exportieren": a text as a file the browser saves (a theme, an own blueprint). Nothing goes to
 * HomeAce's backend; the browser asks where to put it or puts it in its download folder.
 */
export function downloadText({
  text,
  fileName,
  type,
}: {
  text: string;
  fileName: string;
  type: string;
}): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
}
