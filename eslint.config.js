import { readdirSync } from "node:fs";
import js from "@eslint/js";
import globals from "globals";
import { defineConfig } from "eslint/config";

/** Feature-Sliced Design layers, top to bottom (ADR-031). */
const LAYERS = ["app", "pages", "features", "entities", "shared"];

/** Every function of an `api` folder that a slice's index.js exports. Add new
 * ones here: ui and pure code may not import them.
 */
const API_FUNCTIONS = [
  "fetchSample",
  "fetchRates",
  "listAnnotations",
  "saveAnnotation",
  "deleteAnnotation",
  "removeCorruptedAnnotations",
  "listViews",
  "saveView",
  "deleteView",
  "removeCorruptedViews",
];

/** Browser globals that read or write storage or the network. */
const STORAGE_AND_NETWORK = [
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "navigator",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "caches",
  "cookieStore",
];

/** Browser globals pure code may use. */
const PURE_ALLOWED = [
  "console",
  "setTimeout",
  "clearTimeout",
  "structuredClone",
  "Temporal",
];

/** Every other browser global reaches the page, the address, storage, the
 * network or something random.
 */
const IMPURE = Object.keys(globals.browser).filter(
  (name) => !(name in globals.builtin) && !PURE_ALLOWED.includes(name),
);

/** Import paths no layer may use. */
const PUBLIC_API = {
  regex: "(^|/)(pages|features|entities)/(?![^/]+/index\\.js$)",
  message: "Import a slice only through its index.js (ADR-031).",
};
const OUTSIDE_SLICE = {
  regex: "^\\.\\./",
  message: "An index.js exports only its own slice's files (ADR-031).",
};
const OUTSIDE_WORLD = {
  regex: "(^|/)(ui|api)/",
  message: "Pure code can't import ui or api modules (ADR-031).",
};
const API_FROM_UI = {
  regex: "(^|/)api/",
  message: "ui modules get their data as arguments, not from api (ADR-031).",
};
const API_CALLS = {
  regex: "(^|/)index\\.js$",
  importNames: API_FUNCTIONS,
  message: "ui and pure code don't call api functions (ADR-031).",
};

/** The slice folders of a layer. */
function slicesOf(layer) {
  const folder = new URL(`./src/${layer}/`, import.meta.url);
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/** Limits the imports of `files` in one layer to the layers below it. ESLint
 * applies only the last matching block of a rule, so each block lists every
 * pattern its files need.
 */
function importRules(layer, files, patterns = []) {
  const notBelow = LAYERS.slice(0, LAYERS.indexOf(layer) + 1);
  const layerOrder = {
    regex: `(^|/)(${notBelow.join("|")})/`,
    message: `${layer}/ can import only from the layers below it: ${LAYERS.join(" → ")} (ADR-031).`,
  };
  return {
    files: files.map((path) => `src/${layer}/${path}`),
    ignores: ["**/*.test.js"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [layerOrder, PUBLIC_API, ...patterns] },
      ],
    },
  };
}

/** The import rules of one slice, at any folder depth. */
function sliceRules(layer, slice) {
  const others = slicesOf(layer).filter((name) => name !== slice);
  const otherSlice = {
    regex: `^(\\.\\./)+(${others.join("|")})(/|$)`,
    message: "A slice can't import another slice of its own layer (ADR-031).",
  };
  return [
    importRules(layer, [`${slice}/**/*.js`], [otherSlice]),
    importRules(layer, [`${slice}/index.js`], [OUTSIDE_SLICE]),
    importRules(
      layer,
      [`${slice}/model/**/*.js`],
      [otherSlice, OUTSIDE_WORLD, API_CALLS],
    ),
    importRules(
      layer,
      [`${slice}/ui/**/*.js`],
      [otherSlice, API_FROM_UI, API_CALLS],
    ),
  ];
}

/** Forbids these globals in `files`, also as `window.x` or `globalThis.x`. */
function globalRules(files, names, message) {
  return {
    files,
    ignores: ["**/*.test.js"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          globals: names.map((name) => ({ name, message })),
          checkGlobalObject: true,
        },
      ],
    },
  };
}

export default defineConfig([
  {
    files: ["**/*.js"],
    plugins: { js },
    extends: ["js/recommended"],
    languageOptions: { globals: globals.browser },
  },
  importRules("app", ["**/*.js"]),
  importRules("app", ["store/**/*.js"], [OUTSIDE_WORLD, API_CALLS]),
  ...["pages", "features", "entities"].flatMap((layer) =>
    slicesOf(layer).flatMap((slice) => sliceRules(layer, slice)),
  ),
  {
    files: ["src/{pages,features,entities}/*.js"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Program",
          message:
            "A layer holds only slice folders; put this file in a slice (ADR-031).",
        },
      ],
    },
  },
  importRules("shared", ["**/*.js"]),
  importRules("shared", ["ui/**/*.js"], [API_FROM_UI]),
  importRules("shared", ["{lib,routes}/**/*.js"], [OUTSIDE_WORLD]),
  globalRules(
    ["src/*/*/ui/**/*.js", "src/shared/ui/**/*.js"],
    STORAGE_AND_NETWORK,
    "ui code doesn't use storage or the network (ADR-031).",
  ),
  globalRules(
    [
      "src/*/*/model/**/*.js",
      "src/app/store/**/*.js",
      "src/shared/{lib,routes}/**/*.js",
    ],
    IMPURE,
    "model, store, lib and routes code is pure: no DOM, address, storage or network (ADR-031).",
  ),
]);
