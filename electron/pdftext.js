"use strict";

// Текст PDF по строкам: элементы с одной высотой собираются в строку, ячейки — через « | ».
// pdf.js — модуль ESM, поэтому подключается через import().
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

let lib = null;
async function pdfjs() {
  if (!lib) {
    let file = require.resolve("pdfjs-dist/legacy/build/pdf.mjs");
    file = file.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`); // в сборке pdf.js лежит распакованным
    lib = await import(pathToFileURL(file).href);
  }
  return lib;
}

async function pdfLines(file, maxPages = 30) {
  const { getDocument } = await pdfjs();
  const data = new Uint8Array(fs.readFileSync(file));
  const doc = await getDocument({ data, isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  const out = [];
  try {
    for (let i = 1; i <= Math.min(doc.numPages, maxPages); i += 1) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const rows = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const y = it.transform[5];
        let row = rows.find((r) => Math.abs(r.y - y) <= 2);
        if (!row) rows.push((row = { y, items: [] }));
        row.items.push({ x: it.transform[4], s: it.str.trim() });
      }
      rows.sort((a, b) => b.y - a.y);
      for (const r of rows) out.push(r.items.sort((a, b) => a.x - b.x).map((t) => t.s).join(" | "));
    }
  } finally {
    doc.destroy();
  }
  return out;
}

module.exports = { pdfLines };
