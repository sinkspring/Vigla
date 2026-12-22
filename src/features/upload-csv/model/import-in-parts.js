import { importCsvParts } from "./import.js";

/** Lets the browser paint and answer input between import parts. */
function nextTask() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Imports a CSV file's text with a pause before every part, so the page stays
 * responsive while a large file is parsed (ADR-027).
 *
 * @param {string} text - The whole CSV file
 * @param {string} source - Source selector value
 * @returns {Promise<Object>} See importCsv
 */
async function importInParts(text, source) {
  await nextTask();
  const steps = importCsvParts(text, { source });
  let step = steps.next();
  while (!step.done) {
    if (step.value.part > 1) await nextTask();
    step = steps.next();
  }
  return step.value;
}

export { importInParts };
