import { describe, expect, it } from "vitest";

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
        `The same page iracedeck.com carries, built in so it works offline.${part("Welcome to iRaceDeck", "hello")}` +
          part("How often you hear from us", "notes") +
          part("Help shape iRaceDeck", "share") +
          `\n<li><a href="https://discord.gg/x">Discord</a></li>\n`,
      ),
      pane("general", card("Chat", "iRaceDeck chat") + card("Usage data", "share")),
      pane("bindings", "iRaceDeck keys"),
      pane(
        "updates",
        `<p>Release notes, and when iRaceDeck should show them.</p>${card("Updates", "ask")}Open the changelog in your browser<li>iRaceDeck now does more</li>`,
      ),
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

  it("doesn't offer what this build doesn't do", () => {
    for (const gone of ["ird-usage-ask", "Help shape", "Usage data", "How often you hear", "discord.gg", "niklas@"])
      expect(made).not.toContain(gone);

    expect(made).toContain("Stewdio Deck chat");
    expect(made).toContain("<script>run()</script>");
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
