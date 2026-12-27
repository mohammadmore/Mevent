// After a new version is published, the files of the old one are gone: a tab that is still open
// cannot load the screens it has not opened yet. One reload brings the new version.

const RELOADED_KEY = 'mevent_reloaded_at';

export const isMissingChunk = (error: unknown) =>
  /dynamically imported module|importing a module script failed|unable to preload/i.test(String((error as any)?.message || error || ''));

/** Reloads the page, unless that was just tried (the file is missing for another reason) or there is no connection. */
export function reloadForUpdate(): boolean {
  if (navigator.onLine === false) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY) || 0) < 60_000) return false;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch { return false; } // without a memory of it this could go on forever
  window.location.reload();
  return true;
}
