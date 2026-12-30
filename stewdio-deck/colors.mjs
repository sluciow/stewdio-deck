/**
 * Stewdio Deck's colors: orange, cream and dark gray.
 *
 * iRaceDeck gives each kind of key its own dark background. Here they are all the
 * same gray, with cream drawings and orange where iRaceDeck uses light blue. Colors
 * that mean something stay: green and red, flags, the red Race Admin keys, the pictures
 * of the profiles. Colors somebody picked for a key in its settings stay too.
 */
export const ORANGE = "#F78B2D";
export const CREAM = "#FFFCF1";
export const GRAY = "#333333";

const EDGE = "#6b665c";
const INK = "#262421"; // text on orange

/** The backgrounds iRaceDeck gives its kinds of keys. Drawings use them for cut-outs, too. */
const BACKGROUNDS =
  /#(?:1a1a3a|1a2a1a|1a2a3a|1a3a1a|1a3a2a|1a3a3a|2a1a3a|2a2a2a|2a2a3a|2a2a4a|2a3444|2a3a1a|2a3a2a|2a3a4a|2a3a5a|2a4a5a|3a1a2a|3a2a1a|3a2a2a|3a2a3a|3a3a1a|3a4a5a|412244)\b/gi;

/** Runs replacements, and stops the build when one no longer finds anything. */
function swap(text, what, pairs) {
  for (const [from, to] of pairs) {
    const next = text.replace(from, to);

    if (next === text) throw new Error(`Colors: ${from} is no longer in ${what}. See what iRaceDeck changed.`);

    text = next;
  }

  return text;
}

const key = (text) =>
  text
    .replace(BACKGROUNDS, GRAY)
    .replace(/#ffffff\b/gi, CREAM)
    .replace(/#4fc3f7\b/gi, ORANGE);

/** A border that iRaceDeck matched to its background. The red one of Race Admin isn't in here. */
const border = (text) =>
  text.replace(/(\\?"border\\?":\{\\?"color\\?":\\?")#(?:[2-7]a[2-7]a[2-8]a|714474)/gi, `$1${EDGE}`);

/** The plugin itself, which draws the keys. */
export const colorPlugin = (bundle) =>
  swap(border(bundle), "the plugin", [
    [BACKGROUNDS, GRAY],
    [/#ffffff\b/gi, CREAM],
    [/#4fc3f7\b/gi, ORANGE],
  ]);

/** The pictures of keys and dials that Stream Deck shows until the plugin draws its own. */
export const colorPicture = key;

/** The settings of a button, and the settings window. */
export function colorPage(page) {
  // The preset buttons hold colors for keys. White and Black stay what they say.
  const pieces = page.split(/(<button class="ird-(?:color|override)-preset"[^>]*>)/);

  return pieces
    .map((piece, i) => {
      if (i % 2) return /data-bg="#(?:ffffff|000000)?"/.test(piece) ? piece : key(piece);

      return piece
        .replace(/#ce2128\b/gi, ORANGE)
        .replace(/(background: var\(--sw-accent\); color: )#fff\b/g, `$1${INK}`)
        .replace(/#(?:4a90d9|6fb0f0)\b/gi, ORANGE)
        .replace(/((?:color|--sw-fg): )#(?:fff|ffffff)\b/gi, `$1${CREAM}`)
        .replace(/((?:color|--sw-fg-dim): )#(?:c8c8c8|d0d0d0)\b/gi, "$1#c4bdb2")
        .replace(/((?:color|--sw-fg-mute): )#(?:808080|888|888888|999)\b/gi, "$1#9d968c")
        .replace(/((?:border[\w-]*: 1px solid|--sw-line:) )#3a3a3a\b/gi, "$1#4a4640")
        .replace("--sw-bg: #2d2d2d", `--sw-bg: ${GRAY}`)
        .replace("--sw-bg-alt: #262626", "--sw-bg-alt: #2a2826")
        .replace("--sw-bg-nav: #232323", `--sw-bg-nav: ${INK}`)
        .replace("--sw-panel: #333333", "--sw-panel: #3b3834");
    })
    .join("");
}

/** The parts of the pages that are made by scripts. */
export const colorParts = (script) =>
  swap(script, "pi-components.js", [
    [/color: #ffffff(;\\n\s*background: )#ce2128/g, `color: ${INK}$1${ORANGE}`],
    [/#ce2128\b/g, ORANGE],
  ]);

export const colorControls = (script) =>
  swap(script, "sdpi-components.js", [
    [/#969696\b/g, "#b5ada1"],
    [/#d8d8d8\b/g, CREAM],
  ]);
