import { partialsDir } from "@iracedeck/pi-components/build";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { BLACK_BOX_GLOBAL_KEYS } from "../shared/black-box.js";
import { DEFAULT_SWITCH_SECONDS } from "../shared/open-black-box.js";
import { readActionsData } from "./action-templates.test-support.js";

describe("open-black-box.ejs", () => {
  const partial = readFileSync(path.join(partialsDir, "open-black-box.ejs"), "utf-8");
  const boxes = [...partial.matchAll(/\{ value: '([^']+)', label: '([^']+)', setting: '([^']+)', key: '([^']+)' \}/g)];

  it("offers exactly the plugin's black boxes, each with its own binding", () => {
    expect(Object.fromEntries(boxes.map(([, value, , setting]) => [value, setting]))).toEqual(BLACK_BOX_GLOBAL_KEYS);
  });

  it("seeds the same labels and default keys as the Key Bindings page", () => {
    const rows = readActionsData<{ blackBox: { label: string; default: string; setting: string }[] }>(
      "key-bindings.json",
    ).blackBox;

    for (const [, , label, setting, key] of boxes) {
      expect(rows.find((row) => row.setting === setting)).toMatchObject({ label, default: key });
    }
  });
});

describe("open-black-box.ejs, Switch afterwards", () => {
  const partial = readFileSync(path.join(partialsDir, "open-black-box.ejs"), "utf-8");

  it("is off until ticked, and starts with the plugin's own seconds", () => {
    expect(partial).toMatch(/<sdpi-checkbox setting="switchBlackBox" label="[^"]+"><\/sdpi-checkbox>/);
    expect(partial).toContain(`setting="switchBlackBoxSeconds" default="${DEFAULT_SWITCH_SECONDS}"`);
  });
});
