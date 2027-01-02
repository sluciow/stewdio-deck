/**
 * Makes the settings window Stewdio Deck's own.
 *
 * Most of the page only needs the other name. The parts that are about iRaceDeck
 * itself (its usage data, update check, privacy page and support page) aren't true
 * of this build, so they are taken out or replaced. iRaceDeck's release notes and
 * license stay as they are, and say whose they are.
 *
 * Every step stops the build when it no longer finds its place, so an update from
 * iRaceDeck can't quietly bring the old text back.
 */
export const HOME = "https://github.com/sluciow/stewdio-deck";
export const DOWNLOAD = `${HOME}/releases/latest`;

const OLD_NAME = /iRaceDeck/g;
const NEW_NAME = "Stewdio Deck";

/** Replaces the one place `from` matches. */
function change(text, from, to, what) {
  const found = text.match(new RegExp(from.source, `${from.flags.replace("g", "")}g`))?.length ?? 0;

  if (found !== 1)
    throw new Error(`Settings window: expected one ${what}, found ${found}. See what iRaceDeck changed.`);

  return text.replace(from, () => to);
}

const section = (className, title) =>
  new RegExp(`<section class="${className}">\\s*<h3 class="[\\w-]+">${title}</h3>(?:(?!<section)[\\s\\S])*?</section>`);

const link = (href, text) =>
  `<a href="${href}" target="_blank" rel="noopener noreferrer" style="color: inherit">${text}</a>`;
const paragraphs = (...lines) => lines.map((line) => `<p class="sw-gs-p">${line}</p>`).join("\n");

const ORIGIN = `Stewdio Deck is a changed version of ${link("https://github.com/iracedeck/iracedeck", "iRaceDeck")} by Niklas Lampén. It is based on the original iRaceDeck project and is not affiliated with it or endorsed by its author.`;

const PRIVACY = `
<h2>Privacy</h2>
<p class="sw-sub">What Stewdio Deck sends, and to whom.</p>
${paragraphs(
  "It sends no usage data.",
  "<strong>New versions.</strong> When you open this window, it asks GitHub whether a newer Stewdio Deck is out, at most once an hour. GitHub sees your computer's IP address. You can turn this off under What's New.",
  "<strong>Voice packs.</strong> When the plugin starts, and from time to time while it runs, it fetches the list of Race Engineer voices from iracedeck.com, and downloads the voices themselves from iRaceDeck's releases on GitHub. Those servers see your computer's IP address, as with any download.",
  "<strong>Your screen.</strong> When you press a button that opens a black box, or drive into or out of pit lane with Pit lane turned on under General, the plugin looks at the iRacing window to see which box is open. It keeps no picture, unless you turn on Save black box pictures under Diagnostics. Those pictures stay on your computer.",
  "Apart from that, and links you click yourself, it talks only to programs on your own computer or network: Stream Deck, iRacing, and SimHub if you have set it up.",
)}
`;

const ABOUT = `
<h2>About Stewdio Deck</h2>
<p class="sw-sub">Whose work this is, and where to find it.</p>
${paragraphs(
  ORIGIN,
  "Please don't ask iRaceDeck for help with Stewdio Deck.",
  `${link(DOWNLOAD, "Get the newest version")}, or ${link(HOME, "see the source and what is different")}.`,
  `If you like it, most of the thanks belong to iRaceDeck. You can ${link("https://buymeacoffee.com/niklaslampen", "support its author")}.`,
)}
`;

const UPDATES = `<section class="ird-sw-card">
  <h3 class="ird-sw-card-title">New versions</h3>
  <div class="ird-sw-card-body">
    <sdpi-item label="Check for new versions">
      <sdpi-checkbox setting="updateCheck" label="Tell me when a newer version is out" global default="true"></sdpi-checkbox>
    </sdpi-item>
    <div class="ird-supporting-text">
      While this is on, Stewdio Deck asks GitHub for its newest version when you open this window, and shows a note here
      when yours is older. A change counts the next time you open the window.
      You can also ${link(DOWNLOAD, "get the newest version yourself")}.
      Below are iRaceDeck's own release notes, up to the version this one is built on.
    </div>
  </div>
</section>`;

/** The switch that black-box-reader.ts reads at each look. */
const PICTURES = `<section class="ird-sw-card">
  <h3 class="ird-sw-card-title">Black box</h3>
  <div class="ird-sw-card-body">
    <sdpi-item label="Pictures">
      <sdpi-checkbox setting="saveBlackBoxPictures" label="Save black box pictures" global></sdpi-checkbox>
    </sdpi-item>
    <div class="ird-supporting-text">
      For finding out why a wrong black box opened. While this is on, each look at the screen saves a small picture of the
      place where the black box's title shows. Leave it off for normal use. Works right away.
      The pictures stay on this PC, in the plugin's own folder:
      %APPDATA%\\Elgato\\StreamDeck\\Plugins\\com.stewdio.deck.sdPlugin\\black-box-reader\\log.
      Turning it off doesn't delete the ones already saved.
    </div>
  </div>
</section>`;

const BOXES = `
    <option value="lap-timing">Lap Timing</option>
    <option value="standings">Standings</option>
    <option value="relative">Relative</option>
    <option value="fuel">Fuel</option>
    <option value="tires">Tires</option>
    <option value="tire-info">Tire Info</option>
    <option value="pit-stop">Pit-stop Adjustments</option>
    <option value="in-car">In-car Adjustments</option>
    <option value="mirror">Quick Access</option>
    <option value="radio">Radio Adjustments</option>
    <option value="weather">Weather</option>`;

/** What pit-lane-black-box.ts reads when the car enters or leaves pit lane. It has the same defaults. */
const PIT_LANE = `<section class="ird-sw-card">
  <h3 class="ird-sw-card-title">Pit lane</h3>
  <div class="ird-sw-card-body">
    <sdpi-item label="Going in">
      <sdpi-checkbox setting="pitLaneBlackBoxEnabled" label="Open a black box when I enter pit lane" global></sdpi-checkbox>
    </sdpi-item>
    <sdpi-item label="Black box">
      <sdpi-select setting="pitLaneBlackBox" global default="fuel">${BOXES}</sdpi-select>
    </sdpi-item>
    <sdpi-item label="Going out">
      <sdpi-checkbox setting="pitExitBlackBoxEnabled" label="Open a black box when I leave pit lane" global></sdpi-checkbox>
    </sdpi-item>
    <sdpi-item label="Black box">
      <sdpi-select setting="pitExitBlackBox" global default="relative">${BOXES}</sdpi-select>
    </sdpi-item>
    <div class="ird-supporting-text">
      Works when you drive in or out, not when your car is towed or reset to its stall. It looks at the screen and leaves
      the box alone if it's already open. If it can't tell, it presses another box first, which may flash. The boxes need
      the same keys here as in iRacing: see Key Bindings. It cancels a Switch afterwards that is still waiting.
    </div>
  </div>
</section>`;

/** The picture is the header's, which make-plugin.mjs puts there under iRaceDeck's file name. */
const LOGO = `<img src="iracedeck-logo.png" alt="Stewdio Deck" style="display: block; height: 72px; margin: 4px 0 20px" />`;

/** What each pane becomes. A pane that isn't here only gets the new name. */
const PANES = {
  "getting-started": (pane) => {
    pane = change(pane, /(?=<h2>Getting Started<\/h2>)/, `${LOGO}\n`, "Getting Started heading");
    pane = change(pane, section("sw-gs-section", "How often you hear from us"), "", "part about release notes");
    pane = change(pane, section("sw-gs-section", "Help shape iRaceDeck"), "", "part about usage data");
    pane = change(pane, /<li><a href="https:\/\/discord\.gg\/[^\n]*<\/li>/, "", "Discord link");
    pane = change(
      pane,
      /The same page iracedeck\.com carries, built in so it works offline\./,
      "",
      "line about the website",
    );

    return rename(pane);
  },
  general: (pane) => rename(change(pane, section("ird-sw-card", "Usage data"), PIT_LANE, "usage data card")),
  updates: (pane) => {
    pane = change(pane, section("ird-sw-card", "Updates"), UPDATES, "updates card");
    // Without a list it shows its note, and adds no card to iRaceDeck's release notes.
    pane = change(
      pane,
      /<ird-update-notice list="sw-changelog"><\/ird-update-notice>/,
      "<ird-update-notice></ird-update-notice>",
      "update notice",
    );
    pane = change(
      pane,
      /Release notes, and when iRaceDeck should show[^<]*/,
      "What changed, and how to update.",
      "subtitle",
    );

    return change(
      pane,
      /Open the changelog in your browser/,
      "Open iRaceDeck's changelog in your browser",
      "changelog link",
    );
  },
  diagnostics: (pane) =>
    rename(
      change(
        pane,
        /(?=<section class="ird-sw-card">\s*<h3 class="ird-sw-card-title">Logging<\/h3>)/,
        `${PICTURES}\n`,
        "logging card",
      ),
    ),
  license: (pane) => {
    pane = change(
      pane,
      /The terms iRaceDeck is used under, and/,
      "The terms Stewdio Deck is used under, which are iRaceDeck's, and",
      "subtitle",
    );

    return change(
      pane,
      /<div class="sw-license">/,
      `<p class="sw-gs-p">${ORIGIN}</p>\n<div class="sw-license">`,
      "license text",
    );
  },
  privacy: () => PRIVACY,
  support: () => ABOUT,
};

const rename = (text) => text.replace(OLD_NAME, NEW_NAME);

export function settingsWindow(page, version) {
  // The odd pieces are the panes' own opening tags, the even ones what follows them.
  const pieces = page.split(/(<section class="sw-pane"[^>]*\bid="pane-[\w-]+"[^>]*>)/);
  const left = new Set(Object.keys(PANES));

  let top = pieces[0];
  top = change(top, /<ird-usage-ask><\/ird-usage-ask>/, "", "usage data question");
  top = change(
    top,
    /<a href="https:\/\/iracedeck\.com\/"[^>]*>iracedeck\.com<\/a>/,
    link(HOME, "Stewdio Deck on GitHub"),
    "website link",
  );
  top = change(
    top,
    /(?<=<a href="https:\/\/iracedeck\.com\/docs\/"[^>]*>)Documentation/,
    "iRaceDeck\u2019s documentation",
    "documentation link",
  );
  top = change(top, /(?<=<span class="sw-version">)[^<]*/, `v${version}`, "version");
  top = change(top, /(?<=data-pane="support"[^>]*>)Support iRaceDeck/, "About", "support tab");

  let out = rename(top).replace(`${NEW_NAME}\u2019s documentation`, "iRaceDeck\u2019s documentation");

  for (let i = 1; i < pieces.length; i += 2) {
    const id = pieces[i].match(/id="pane-([\w-]+)"/)[1];
    // A pane ends at the last </section>. Behind the last pane comes the page's own script.
    const end = pieces[i + 1].lastIndexOf("</section>");
    left.delete(id);
    out += pieces[i] + (PANES[id] ?? rename)(pieces[i + 1].slice(0, end)) + pieces[i + 1].slice(end);
  }

  if (left.size > 0) throw new Error(`Settings window: no ${[...left].join(", ")} tab. See what iRaceDeck changed.`);

  return out;
}
