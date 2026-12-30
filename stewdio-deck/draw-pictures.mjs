/**
 * Draws the pictures in imgs/ from icon.svg and category.svg. Needs Playwright.
 *
 *   node stewdio-deck/draw-pictures.mjs
 */
import { Buffer } from "node:buffer";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// Not one of iRaceDeck's dependencies, so it is found through NODE_PATH.
const { chromium } = createRequire(import.meta.url)("playwright");

const out = path.join(import.meta.dirname, "imgs");
const svg = (name, px) =>
  fs
    .readFileSync(path.join(import.meta.dirname, `${name}.svg`), "utf8")
    .replace("<svg ", `<svg width="${px}" height="${px}" `);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
  const shoot = async (html) => {
    await page.setContent(
      `<style>*{margin:0}svg{display:block;flex:none}</style><div id="it" style="display:inline-flex">${html}</div>`,
    );

    return page.locator("#it").screenshot({ omitBackground: true });
  };
  const save = async (file, html) => fs.writeFileSync(path.join(out, file), await shoot(html));

  await save("marketplace.png", svg("icon", 256));
  await save("marketplace@2x.png", svg("icon", 512));
  await save("category-icon.png", svg("category", 28));
  await save("category-icon@2x.png", svg("category", 56));
  await save(
    "logo.png",
    `<div style="display:flex;align-items:center;gap:36px;height:257px;font:700 128px Arial,sans-serif;color:#FFFCF1;white-space:nowrap">${svg("icon", 220)}Stewdio Deck</div>`,
  );

  // An .ico file may hold a PNG as it is, behind a 22-byte header.
  const png = await shoot(svg("icon", 48));
  const head = Buffer.alloc(22);
  [
    [1, 2],
    [1, 4],
    [1, 10],
    [32, 12],
  ].forEach(([value, at]) => head.writeUInt16LE(value, at));
  head[6] = head[7] = 48;
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18);
  fs.writeFileSync(path.join(out, "app.ico"), Buffer.concat([head, png]));
  await browser.close();
})();
