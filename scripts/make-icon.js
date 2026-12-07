"use strict";

// Иконка Largo Finance, вариант C: тёмная плитка, фиолетовая рамка, белый знак-кошелёк.
// Выход: build/icon.ico (exe и ярлык), public/icon.ico (трей и окно), public/brand.png.
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const pngToIcoMod = require("png-to-ico");
const pngToIco = typeof pngToIcoMod === "function" ? pngToIcoMod : pngToIcoMod.default;

const root = path.join(__dirname, "..");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect x="20" y="20" width="472" height="472" rx="112" fill="#141611" stroke="#8B7CF6" stroke-width="24"/>
  <g transform="translate(96 96) scale(5)" fill="none" stroke="#F1F0E6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <rect x="10" y="18" width="44" height="32" rx="7"/>
    <path d="M10 26h36a8 8 0 0 1 8 8"/>
    <circle cx="44" cy="38" r="3"/>
  </g>
</svg>`;

// Мелкие размеры (16–32) — рамка и линии толще, иначе знак расплывается в трее
const svgSmall = svg.replace('stroke-width="24"', 'stroke-width="40"').replace('stroke-width="5"', 'stroke-width="6.5"');

async function main() {
  fs.mkdirSync(path.join(root, "build"), { recursive: true });
  const big = await sharp(Buffer.from(svg), { density: 300 }).resize(512, 512).png().toBuffer();
  const small = await sharp(Buffer.from(svgSmall), { density: 300 }).resize(512, 512).png().toBuffer();
  fs.writeFileSync(path.join(root, "public", "brand.png"), big);
  const buffers = [];
  for (const size of [16, 24, 32, 48, 64, 128, 256]) {
    buffers.push(await sharp(size <= 32 ? small : big).resize(size, size).png().toBuffer());
  }
  const ico = await pngToIco(buffers);
  fs.writeFileSync(path.join(root, "build", "icon.ico"), ico);
  fs.writeFileSync(path.join(root, "public", "icon.ico"), ico);
  console.log("OK: brand.png + icon.ico");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
