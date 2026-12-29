// server/tables-from-disk.js
//
// The node-side loader for the tables.
//
// shared/data.js used to do this itself, with node:fs, at import time.
// That put a node built-in in the middle of the CLIENT's module graph —
// the client imports shared/protocol.js, which imports shared/data.js —
// and a browser refused the whole page with a CORS error on "node:fs".
//
// So the disk read lives HERE, on the node side of the line:
//   - the browser and the client import shared/data.js, which imports the
//     GENERATED tables module (plain ES module syntax, no built-ins);
//   - the server and the tests import this module to read the JSON
//     straight from disk.
//
// Both paths run the SAME validation, renaming and freezing through
// shared/data.js's buildTables(), so the two can never disagree about a
// number.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildTables } from "../shared/data.js";

const HERE = dirname(fileURLToPath(import.meta.url));

/** The canonical table directory, resolved relative to this module. */
export const TABLES_DIR = join(
  HERE,
  "..",
  "docs",
  "thors-hammer-1to1",
  "tables",
);

/**
 * Read, validate, rename and freeze the tables from `tablesDir`.
 * Defaults to the repository's docs/thors-hammer-1to1/tables directory.
 */
export function loadTables(tablesDir = TABLES_DIR) {
  const readJson = (name) => {
    const path = join(tablesDir, name);
    let text;
    try {
      text = readFileSync(path, "utf8");
    } catch (err) {
      throw new Error(`data: cannot read table ${path}: ${err.message}`);
    }
    try {
      return JSON.parse(text);
    } catch (err) {
      throw new Error(`data: table ${path} is not valid JSON: ${err.message}`);
    }
  };

  return buildTables(
    readJson("mobiles.json"),
    readJson("items.json"),
    readJson("weather.json"),
  );
}
