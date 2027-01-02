import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { colorPage, colorPicture, colorPlugin } from "../stewdio-deck/colors.mjs";
import { checkOwnVersions, newestVersion, noticeVersions, openFuel } from "../stewdio-deck/make-plugin.mjs";
import { settingsWindow } from "../stewdio-deck/settings-window.mjs";

const pane = (id, body) => `<section class="sw-pane" id="pane-${id}" hidden>${body}</section>`;
const card = (title, body) =>
  `<section class="ird-sw-card"><h3 class="ird-sw-card-title">${title}</h3>${body}</section>`;
const part = (title, body) => `<section class="sw-gs-section"><h3 class="sw-gs-title">${title}</h3>${body}</section>`;

function page(change = (text) => text) {
  return change(
    [
      `<title>iRaceDeck Settings</title><a href="https://iracedeck.com/" target="_blank">iracedeck.com</a>`,
      `<a href="https://iracedeck.com/docs/" target="_blank">Documentation</a><span class="sw-version">v3.13.0-dev.0</span>`,
      `<button class="sw-nav-item" data-pane="support" type="button">Support iRaceDeck</button><ird-usage-ask></ird-usage-ask>`,
      pane(
        "getting-started",
        `<h2>Getting Started</h2>The same page iracedeck.com carries, built in so it works offline.${part("Welcome to iRaceDeck", "hello")}` +
          part("How often you hear from us", "notes") +
          part("Help shape iRaceDeck", "share") +
          `\n<li><a href="https://discord.gg/x">Discord</a></li>\n`,
      ),
      pane("general", card("Chat", "iRaceDeck chat") + card("Usage data", "share")),
      pane("bindings", "iRaceDeck keys"),
      pane(
        "updates",
        `<p>Release notes, and when iRaceDeck should show them.</p>${card("Updates", "ask")}<ird-update-notice list="sw-changelog"></ird-update-notice>Open the changelog in your browser<li>iRaceDeck now does more</li>`,
      ),
      pane("diagnostics", card("Logging", "iRaceDeck log")),
      pane(
        "license",
        `The terms iRaceDeck is used under, and more.<div class="sw-license">iRaceDeck Non-Commercial License</div>`,
      ),
      pane("privacy", "niklas@iracedeck.com is responsible"),
      pane("support", "Support iRaceDeck"),
      `<script>run()</script>`,
    ].join("\n"),
  );
}

describe("Stewdio Deck's settings window", () => {
  const made = settingsWindow(page(), "3.13.0.10001");

  it("has its own name and version", () => {
    expect(made).toContain("<title>Stewdio Deck Settings</title>");
    expect(made).toContain(">v3.13.0.10001<");
    expect(made).toContain("Welcome to Stewdio Deck");
    expect(made).toContain("Stewdio Deck keys");
    expect(made).toContain(">About</button>");
  });

  it("starts the first tab with its logo", () => {
    expect(made).toMatch(
      /id="pane-getting-started" hidden><img src="iracedeck-logo\.png" alt="Stewdio Deck"[^>]*>\s*<h2>/,
    );
  });

  it("doesn't offer what this build doesn't do", () => {
    for (const gone of ["ird-usage-ask", "Help shape", "Usage data", "How often you hear", "discord.gg", "niklas@"])
      expect(made).not.toContain(gone);

    expect(made).toContain("Stewdio Deck chat");
    expect(made).toContain("<script>run()</script>");
  });

  it("has a switch for saving black box pictures, and says where they go", () => {
    expect(made.match(/<sdpi-checkbox setting="saveBlackBoxPictures"[^>]* global>/g)).toHaveLength(1);
    expect(made).toContain("com.stewdio.deck.sdPlugin\\black-box-reader\\log");
    expect(made).toContain("Stewdio Deck log");
  });

  it("has the pit lane boxes under General, with every box to pick from", () => {
    const general = made.slice(made.indexOf('id="pane-general"'), made.indexOf('id="pane-bindings"'));
    const boxes = (text) => [...text.matchAll(/value="([\w-]+)"|value: '([\w-]+)'/g)].map((m) => m[1] ?? m[2]);
    const partial = readFileSync(
      new URL("../packages/pi-components/partials/open-black-box.ejs", import.meta.url),
      "utf8",
    );

    expect(general).toMatch(/<sdpi-checkbox setting="pitLaneBlackBoxEnabled"[^>]* global>/);
    expect(general).toMatch(/<sdpi-select setting="pitLaneBlackBox" global default="fuel">/);
    expect(general).toMatch(/<sdpi-checkbox setting="pitExitBlackBoxEnabled"[^>]* global>/);
    expect(general).toMatch(/<sdpi-select setting="pitExitBlackBox" global default="relative">/);

    const all = boxes(partial.slice(0, partial.indexOf("];")));
    expect(boxes(general)).toEqual([...all, ...all]);
  });

  it("has a switch for the new version notice, and keeps the notice out of iRaceDeck's release notes", () => {
    expect(made.match(/<sdpi-checkbox setting="updateCheck"[^>]* global default="true">/g)).toHaveLength(1);
    expect(made).toContain("<ird-update-notice></ird-update-notice>");
    expect(made).not.toContain("doesn't check for new versions");
  });

  it("keeps iRaceDeck's release notes and license, and says it isn't theirs", () => {
    expect(made).toContain("iRaceDeck now does more");
    expect(made).toContain("iRaceDeck Non-Commercial License");
    expect(made.match(/not affiliated with it or endorsed by its author/g)).toHaveLength(2);
  });

  it("stops when iRaceDeck changed a part it replaces", () => {
    expect(() =>
      settingsWindow(
        page((text) => text.replace("Usage data", "Your data")),
        "1",
      ),
    ).toThrow(/usage data card/);
    expect(() =>
      settingsWindow(
        page((text) => text.replace("pane-privacy", "pane-data")),
        "1",
      ),
    ).toThrow(/no privacy tab/);
  });
});

describe("Stewdio Deck's colors", () => {
  it("makes the keys gray and cream, and keeps colors that mean something", () => {
    const made = colorPlugin(
      `{"backgroundColor":"#2a3a4a","textColor":"#ffffff","graphic2Color":"#4fc3f7"},"border":{"color":"#5a6a7a"} "#8B1A1A" "#e74c3c"`,
    );

    expect(made).toBe(
      `{"backgroundColor":"#333333","textColor":"#FFFCF1","graphic2Color":"#F78B2D"},"border":{"color":"#6b665c"} "#8B1A1A" "#e74c3c"`,
    );
    expect(colorPicture(`<rect fill="#1a3a1a"/>`)).toBe(`<rect fill="#333333"/>`);
  });

  it("stops when iRaceDeck's keys no longer use the colors it replaces", () => {
    expect(() => colorPlugin("#ffffff #4fc3f7")).toThrow(/no longer in the plugin/);
  });

  it("colors the pages, and leaves the White and Black presets alone", () => {
    const white = `<button class="ird-color-preset" data-bg="#ffffff" data-text="#000000">`;

    expect(colorPage(`--sw-accent: #ce2128; ${white}`)).toBe(`--sw-accent: #F78B2D; ${white}`);
    expect(colorPage(`<button class="ird-override-preset" data-bg="#3a2a2a" data-text="#ffffff">`)).toBe(
      `<button class="ird-override-preset" data-bg="#333333" data-text="#FFFCF1">`,
    );
  });
});

describe("the new version notice", () => {
  const bundle = `const a="https://iracedeck.com/changelog.json";f({isEnabled:()=>1,getInstalledVersion:qC,logger:e.adapter.createLogger("UpdateCheck")})`;
  const when = new Date("2027-01-02T03:00:00Z");

  it("asks this fork's newest release, not iRaceDeck", () => {
    const made = checkOwnVersions(bundle, "3.13.0.10024");

    expect(made).toContain('"https://github.com/sluciow/stewdio-deck/releases/latest/download/version.json"');
    expect(made).toContain('getInstalledVersion:()=>"3.13.0-10024",logger');
    expect(made).not.toContain("iracedeck.com");
  });

  it.each([
    ["3.13.0.10024", "3.13.0.10025", true],
    ["3.13.0.10099", "3.14.0.10100", true],
    ["3.13.0.10024", "3.13.0.10024", false],
    ["3.13.0.10025", "3.13.0.10024", false],
  ])("on %s, with %s released: notice %s", async (installed, released, shown) => {
    const { createUpdateCheckService } = await import("../packages/app-updates/src/index.ts");
    const installedVersion = checkOwnVersions(bundle, installed).match(/getInstalledVersion:\(\)=>"([^"]+)"/)[1];
    const status = await createUpdateCheckService({
      isEnabled: () => true,
      getInstalledVersion: () => installedVersion,
      fetchImpl: async () => new Response(JSON.stringify(newestVersion(released, when))),
      logger: { debug() {}, info() {}, warn() {} },
    }).get();

    expect(status.state).toBe(shown ? "ok" : "unavailable");
  });

  it("writes the versions as Stewdio Deck does", () => {
    const e = { latestVersion: "3.13.0-10025", installedVersion: "3.13.0-10024" };
    const made = noticeVersions("`Version ${e.latestVersion} is available. You're on ${e.installedVersion}.`");

    expect(new Function("e", `return ${made}`)(e)).toBe("Version 3.13.0.10025 is available. You're on 3.13.0.10024.");
  });

  it("stops when iRaceDeck changed its update check", () => {
    expect(() => checkOwnVersions("", "1.0.0.1")).toThrow(/Expected one/);
    expect(() => noticeVersions("")).toThrow(/Expected one/);
  });
});

describe("the ready-made layouts", () => {
  it("open the Fuel box by the setting that a key's settings show", () => {
    const made = openFuel(`{"mode":"add-fuel","showBlackBox":true,"other":{"showBlackBox": false}}`);

    expect(JSON.parse(made)).toEqual({ mode: "add-fuel", openBlackBox: "fuel", other: { showBlackBox: false } });
  });
});
