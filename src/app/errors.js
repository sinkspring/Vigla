/** The last net for errors (ADR-034). `main.js` imports this file before the
 * others, so a bug while they load is shown too; it must not import anything.
 */
const banner = document.querySelector("#errorBanner");

/** Tells the user that something broke; the browser logs the error itself. */
function showErrorBanner() {
  banner.hidden = false;
}

banner
  .querySelector("button")
  .addEventListener("click", () => location.reload());
window.addEventListener("error", showErrorBanner);
window.addEventListener("unhandledrejection", showErrorBanner);

/** Logs an error of the expected type. Any other error is a bug: it is thrown
 * again and ends in the error banner.
 *
 * @param {unknown} error
 * @param {Function} expectedType - e.g. `HttpError`
 */
function logExpected(error, expectedType) {
  if (!(error instanceof expectedType)) throw error;
  console.warn(error);
}

export { logExpected };
