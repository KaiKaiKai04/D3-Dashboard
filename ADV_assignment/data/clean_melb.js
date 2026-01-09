import fs from "fs";
import Papa from "papaparse";

const INPUT = "melb_data.csv";
const OUTPUT = "melb_data_cleaned.csv";

// columns to remove (same as pandas drop)
const DROP_COLS = new Set(["BuildingArea", "YearBuilt"]);

function isMissing(v) {
  if (v === null || v === undefined) return true;
  const s = String(v).trim();
  return s === "" || s.toLowerCase() === "nan";
}

const csvText = fs.readFileSync(INPUT, "utf8");

// Parse CSV into rows (array of objects)
const parsed = Papa.parse(csvText, {
  header: true,
  skipEmptyLines: true,
  dynamicTyping: false, // keep as strings; only checking missing
});

if (parsed.errors?.length) {
  console.error("CSV parse errors:", parsed.errors);
  process.exit(1);
}

const originalRows = parsed.data;

// 1) Drop columns
const rowsDroppedCols = originalRows.map((row) => {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (!DROP_COLS.has(k)) out[k] = v;
  }
  return out;
});

// 2) Drop rows with ANY missing value (across remaining columns)
const cleanedRows = rowsDroppedCols.filter((row) => {
  for (const v of Object.values(row)) {
    if (isMissing(v)) return false;
  }
  return true;
});

// 3) "Reset index" happens naturally by rewriting cleanedRows in order

const outCsv = Papa.unparse(cleanedRows);
fs.writeFileSync(OUTPUT, outCsv, "utf8");

console.log("Before cleaning:", originalRows.length, "rows");
console.log("After cleaning:", cleanedRows.length, "rows");
console.log("Wrote:", OUTPUT);

// To run this script:
// run node clean_melb.js
// Make sure to have installed papaparse: npm install papaparse