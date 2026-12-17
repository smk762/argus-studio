// The full-page-load check behind check-overflow.mjs's navigation test, kept
// pure so src/lib/navigation.test.ts can hold it (audit pack-argus-studio-eb5af253a6).

const trim = (path) => path.replace(/\/$/, "");

/**
 * Why a header-link click from `start` to `target` was not a client-side
 * navigation, or null when it was. `entry` is the navigation timing entry's
 * `name` read after the click: the URL of the page's last full load, so it
 * stays `start` after a client-side navigation and becomes `target` after a
 * reload. Paths are compared whole: every path starts with "/", and "/jobs/1/"
 * is not "/jobs/".
 * @param {string} entry
 * @param {string} start
 * @param {string} target
 * @param {string} base
 * @returns {string | null}
 */
export function fullLoadProblem(entry, start, target, base) {
  if (!entry) return `navigation: no navigation timing entry after following ${target}`;
  if (trim(new URL(entry, base).pathname) !== trim(start)) return `navigation: ${target} was a full page load, not a client-side navigation`;
  return null;
}
