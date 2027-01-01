/**
 * Turns the built iRaceDeck Stream Deck plugin into Stewdio Deck.
 *
 *   node stewdio-deck/make-plugin.mjs <BlackBoxReader.exe> [build number]
 *
 * Run it after the normal build. It writes stewdio-deck/com.stewdio.deck.sdPlugin
 * and leaves iRaceDeck's own folder alone. The name, ID, pictures and settings
 * folder change here, in the built files, and not all over the source, so
 * iRaceDeck's updates still merge cleanly.
 *
 * Stewdio Deck is based on iRaceDeck by Niklas Lampén and isn't affiliated with it
 * or endorsed by its author. Their license ships with it unchanged.
 */
import { BlobReader, BlobWriter, TextReader, ZipReader, ZipWriter } from "@zip.js/zip.js";
import {
  cpSync,
  existsSync,
  globSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { colorControls, colorPage, colorParts, colorPicture, colorPlugin } from "./colors.mjs";
import { DOWNLOAD, settingsWindow } from "./settings-window.mjs";

const OLD = { id: "com.iracedeck.sd.core", name: "iRaceDeck" };
const NEW = { id: "com.stewdio.deck", name: "Stewdio Deck" };

const here = import.meta.dirname;
const source = path.join(here, `../packages/iracing-plugin-stream-deck/${OLD.id}.sdPlugin`);

/** Logs, and the native packages' development tools, whose links lead nowhere on Windows. */
const LEFT_OUT = /[\\/](logs?|(audio|iracing)-native[\\/]node_modules)$/;

const SCRIPT_COLORS = { "pi-components.js": colorParts, "sdpi-components.js": colorControls };

const reId = (text) => text.replaceAll(OLD.id, NEW.id);
const rebrand = (text) => reId(text).replaceAll(OLD.name, NEW.name);

/** Stops the calls home that are about iRaceDeck itself: its usage counts and its update notices. */
export function cutCalls(bundle) {
  const calls = [
    /"https:\/\/iracedeck\.com"(?=,\s*[\w$]+\s*=\s*"IRACEDECK_USAGE_ENDPOINT")/g,
    /"https:\/\/iracedeck\.com\/changelog\.json"/g,
  ];

  for (const call of calls) {
    if (bundle.match(call)?.length !== 1) throw new Error(`Expected one ${call} in the plugin. See where it went.`);

    bundle = bundle.replace(call, '"https://stewdio-deck.invalid"');
  }

  return bundle;
}

/** iRaceDeck's "Show black box" on its fuel keys, as the setting that replaced it. */
export const openFuel = (profile) => profile.replace(/"showBlackBox":(\s*)true\b/g, '"openBlackBox":$1"fuel"');

async function rebrandProfile(file) {
  const reader = new ZipReader(new BlobReader(new Blob([readFileSync(file)])));
  const writer = new ZipWriter(new BlobWriter());

  for (const entry of await reader.getEntries()) {
    if (entry.directory) {
      await writer.add(entry.filename, undefined, { directory: true });
    } else if (entry.filename.endsWith(".json")) {
      const text = await (await entry.getData(new BlobWriter())).text();
      await writer.add(entry.filename, new TextReader(openFuel(rebrand(text))));
    } else {
      await writer.add(entry.filename, new BlobReader(await entry.getData(new BlobWriter())));
    }
  }

  await reader.close();
  writeFileSync(file, Buffer.from(await (await writer.close()).arrayBuffer()));
}

export async function makePlugin({ readerExe, build, from = source, to = path.join(here, `${NEW.id}.sdPlugin`) }) {
  if (!existsSync(path.join(from, "bin/plugin.js"))) throw new Error("Build iRaceDeck's plugin first: pnpm build");

  if (!readerExe || !existsSync(readerExe)) throw new Error("Give it the path of BlackBoxReader.exe");

  rmSync(to, { recursive: true, force: true });
  // Real files, not links, so the folder can be packed or moved on its own.
  cpSync(from, to, { recursive: true, dereference: true, filter: (file) => !LEFT_OUT.test(file) });

  const bundle = path.join(to, "bin/plugin.js");
  writeFileSync(bundle, colorPlugin(rebrand(cutCalls(readFileSync(bundle, "utf8")))));

  const manifestFile = path.join(to, "manifest.json");
  const manifest = JSON.parse(rebrand(readFileSync(manifestFile, "utf8")));

  // iRaceDeck's number only changes with its releases, and Stream Deck has to see that a newer build is newer.
  if (build) manifest.Version = manifest.Version.replace(/\.\d+$/, `.${build}`);

  for (const name of readdirSync(path.join(to, "ui"))) {
    if (!/\.(html|js)$/.test(name)) continue;

    const file = path.join(to, "ui", name);
    const text = readFileSync(file, "utf8").replaceAll("https://iracedeck.com/downloads/", DOWNLOAD);
    const own = name === "settings-window.html" ? settingsWindow(reId(text), manifest.Version) : rebrand(text);
    const color = name.endsWith(".html") ? colorPage : SCRIPT_COLORS[name];
    writeFileSync(file, color ? color(own) : own);
  }

  for (const name of readdirSync(to)) {
    if (!name.endsWith(".streamDeckProfile")) continue;

    const file = path.join(to, rebrand(name));
    renameSync(path.join(to, name), file);
    await rebrandProfile(file);
  }

  manifest.Author = "Stewdio, based on iRaceDeck by Niklas Lampén";
  manifest.Description =
    "iRacing controls that can open the matching black box. A changed version of iRaceDeck, not affiliated with it or endorsed by its author.";
  // iRaceDeck's own profiles are already on the Stream Deck, so these wait until one is asked for.
  for (const profile of manifest.Profiles ?? []) profile.AutoInstall = false;
  writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

  for (const file of globSync("imgs/actions/**/{key,dial}*.svg", { cwd: to })) {
    writeFileSync(path.join(to, file), colorPicture(readFileSync(path.join(to, file), "utf8")));
  }

  const pictures = path.join(here, "imgs");
  for (const name of ["marketplace.png", "marketplace@2x.png", "category-icon.png", "category-icon@2x.png"]) {
    cpSync(path.join(pictures, name), path.join(to, "imgs/plugin", name));
  }
  cpSync(path.join(pictures, "app.ico"), path.join(to, "imgs/plugin/iracedeck.ico"));
  cpSync(path.join(pictures, "logo.png"), path.join(to, "ui/iracedeck-logo.png"));
  cpSync(path.join(pictures, "marketplace.png"), path.join(to, "ui/iracedeck-icon.png"));

  cpSync(path.join(here, "NOTICE.md"), path.join(to, "NOTICE.md"));
  cpSync(readerExe, path.join(to, "black-box-reader/BlackBoxReader.exe"));
  cpSync(path.join(here, "reader-license.txt"), path.join(to, "black-box-reader/LICENSE.txt"));

  return to;
}

if (
  process.argv[1] &&
  statSync(process.argv[1]).isFile() &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(`Made ${await makePlugin({ readerExe: process.argv[2], build: process.argv[3] })}`);
}
