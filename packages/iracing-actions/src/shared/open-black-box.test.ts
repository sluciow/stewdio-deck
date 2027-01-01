import type { ILogger } from "@iracedeck/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ReaderProcess, readOpenBlackBox, setBlackBoxReader, waitForBlackBox } from "./black-box-reader.js";
import { resetBlackBoxDispatchQueue, showBlackBox } from "./black-box.js";
import { openBlackBoxOf, withOpenBlackBox } from "./open-black-box.js";

const { bindings, connected, settings } = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  bindings: {
    isConfigured: vi.fn((_key: string) => true),
    isKeyboardBound: vi.fn((_key: string) => true),
    tapSequence: vi.fn().mockResolvedValue(true),
    tap: vi.fn().mockResolvedValue(true),
  },
  connected: vi.fn(() => true),
}));

vi.mock("@iracedeck/deck-core", () => ({
  getBindingDispatcher: () => bindings,
  getSimConnection: () => ({ isConnected: connected }),
  isSimHubReachable: () => true,
}));

vi.mock("@iracedeck/settings", () => ({ getGlobalSettings: () => settings }));

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as ILogger;

/** A game whose box keys toggle, and a reader that sees its screen. */
function game(open: string) {
  const names: Record<string, string> = {
    blackBoxFuel: "Fuel",
    blackBoxTires: "Tires",
    blackBoxMirror: "Quick Settings",
  };
  const state = { open };

  bindings.tap.mockImplementation(async (key: string) => {
    state.open = state.open === names[key] ? "None" : names[key];

    return true;
  });
  setBlackBoxReader(async () => state.open, logger);

  return state;
}

const press = (settings: unknown) => ({ action: { id: "a1" }, payload: { settings } }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  resetBlackBoxDispatchQueue();
});

afterEach(() => setBlackBoxReader(null));

describe("openBlackBoxOf", () => {
  it.each([undefined, null, {}, { openBlackBox: "none" }, { openBlackBox: "toString" }, { openBlackBox: 4 }])(
    "opens nothing for %o",
    (settings) => expect(openBlackBoxOf(settings)).toBeNull(),
  );

  it("reads the chosen box", () => expect(openBlackBoxOf({ openBlackBox: "fuel" })).toBe("fuel"));
});

describe("withOpenBlackBox", () => {
  it.each(["None", "Tires"])("opens Fuel with its own key alone when the screen shows %s", async (open) => {
    const state = game(open);

    await withOpenBlackBox({ onKeyDown: async () => {} }, logger).onKeyDown!(press({ openBlackBox: "fuel" }));
    await vi.waitFor(() => expect(state.open).toBe("Fuel"));

    expect(bindings.tap.mock.calls).toEqual([["blackBoxFuel"]]);
    expect(bindings.tapSequence).not.toHaveBeenCalled();
  });

  it("presses nothing when the box is already open", async () => {
    const state = game("Fuel");

    await withOpenBlackBox({ onKeyDown: async () => {} }, logger).onKeyDown!(press({ openBlackBox: "fuel" }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(state.open).toBe("Fuel");
    expect(bindings.tap).not.toHaveBeenCalled();
  });

  it("does the key's own work first, without waiting for the screen", async () => {
    const order: string[] = [];
    let answer = (_name: string): void => {};
    setBlackBoxReader(() => {
      order.push("read");

      return new Promise((resolve) => (answer = resolve));
    });

    await withOpenBlackBox(
      {
        onKeyDown: async () => {
          await Promise.resolve();
          order.push("fuel added");
        },
      },
      logger,
    ).onKeyDown!(press({ openBlackBox: "fuel" }));
    await vi.waitFor(() => expect(order).toEqual(["fuel added", "read"]));
    answer("Fuel");
  });

  it.each(["add-fuel", "reduce-fuel"])("opens the box while %s still watches the fuel", async (mode) => {
    const state = game("None");
    const order: string[] = [];
    let finish = (): void => {};
    const handler = {
      onKeyDown: () => {
        order.push("fuel sent");

        return new Promise<void>((resolve) => (finish = resolve)).then(() => void order.push("fuel checked"));
      },
    };

    const pressed = withOpenBlackBox(handler, logger).onKeyDown!(press({ mode, openBlackBox: "fuel" }));
    await vi.waitFor(() => expect(state.open).toBe("Fuel"));
    expect(order).toEqual(["fuel sent"]);

    finish();
    await pressed;
    expect(order).toEqual(["fuel sent", "fuel checked"]);
  });

  it("keeps the box's key out of a chat message still being typed", async () => {
    game("None");
    let typed = (): void => {};
    const onKeyDown = (): Promise<void> => new Promise((resolve) => (typed = resolve));

    const pressed = withOpenBlackBox({ onKeyDown }, logger).onKeyDown!(
      press({ mode: "send-message", openBlackBox: "radio" }),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(bindings.tap).not.toHaveBeenCalled();

    typed();
    await pressed;
    await vi.waitFor(() => expect(bindings.tap.mock.calls).toEqual([["blackBoxRadio"]]));
  });

  it("falls back on another box first when it can't tell", async () => {
    setBlackBoxReader(async () => {
      throw new Error("a window is over it");
    }, logger);

    await withOpenBlackBox({ onKeyDown: async () => {} }, logger).onKeyDown!(press({ openBlackBox: "fuel" }));

    await vi.waitFor(() =>
      expect(bindings.tapSequence).toHaveBeenCalledExactlyOnceWith(["blackBoxLapTiming", "blackBoxFuel"], 0),
    );
    expect(bindings.tap).not.toHaveBeenCalled();
  });

  it.each([
    ["no box is chosen", {}, true],
    ["iRacing isn't connected", { openBlackBox: "fuel" }, false],
  ])("doesn't look at the screen when %s", async (_why, settings, isConnected) => {
    const reader = vi.fn(async () => "None");
    setBlackBoxReader(reader);
    connected.mockReturnValueOnce(isConnected);

    await withOpenBlackBox({ onKeyDown: async () => {} }, logger).onKeyDown!(press(settings));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(reader).not.toHaveBeenCalled();
    connected.mockReset().mockReturnValue(true);
  });

  it("forwards everything else to the handler, on the handler", () => {
    class Action {
      #held = "mine";
      onKeyDown = async () => {};

      onKeyUp() {
        return this.#held;
      }
    }

    const wrapped = withOpenBlackBox(new Action() as never, logger);

    expect(wrapped.onKeyUp!(press({}))).toBe("mine");
    expect(wrapped.onDialDown).toBeUndefined();
  });

  it("turns off iRaceDeck's Show black box, which no longer has a setting", async () => {
    const seen: unknown[] = [];
    const see = async (ev: { payload: { settings: unknown } }): Promise<void> => void seen.push(ev.payload.settings);
    const wrapped = withOpenBlackBox({ onKeyDown: see, onKeyUp: see }, logger);
    const stored = { mode: "add-fuel", showBlackBox: true };

    await wrapped.onKeyDown!(press(stored));
    await wrapped.onKeyUp!(press(stored));

    expect(seen).toEqual([
      { mode: "add-fuel", showBlackBox: false },
      { mode: "add-fuel", showBlackBox: false },
    ]);
    expect(stored.showBlackBox).toBe(true);
  });
});

describe("showBlackBox with the reader", () => {
  const deps = { ...bindings, isSimHubReachable: () => true, logger };

  it("two quick presses leave the box open, though it takes a moment to show", async () => {
    let shown = "None";
    let open = "None";
    bindings.tap.mockImplementation(async () => {
      open = open === "Fuel" ? "None" : "Fuel";
      setTimeout(() => (shown = open), 150);

      return true;
    });
    setBlackBoxReader(async (question) => {
      if (question === "until Fuel") await vi.waitFor(() => expect(shown).toBe("Fuel"));

      return shown;
    }, logger);

    const first = showBlackBox("fuel", deps);
    await vi.waitFor(() => expect(open).toBe("Fuel"));
    await Promise.all([first, showBlackBox("fuel", deps)]);

    expect(open).toBe("Fuel");
    expect(bindings.tap).toHaveBeenCalledTimes(1);
  });
});

describe("showBlackBox when the screen can't be read at first", () => {
  it.each([
    ["keys", true],
    ["SimHub roles", false],
  ])("two quick presses leave the box open, with %s", async (_what, keyboard) => {
    const names: Record<string, string> = { blackBoxFuel: "Fuel", blackBoxLapTiming: "Lap Timing" };
    const keys: string[] = [];
    let shown = "None";
    let open = "None";
    const tap = async (key: string): Promise<boolean> => {
      keys.push(key);
      open = open === names[key] ? "None" : names[key];
      const next = open;
      setTimeout(() => (shown = next), 100);

      return true;
    };
    const deps = {
      ...bindings,
      isKeyboardBound: () => keyboard,
      isSimHubReachable: () => true,
      logger,
      tap,
      tapSequence: async (all: string[]) => {
        for (const key of all) await tap(key);

        return true;
      },
    };
    let failed = false;
    setBlackBoxReader(async (question) => {
      if (!failed) {
        failed = true;
        throw new Error("a window is over it");
      }

      if (question === "until Fuel") await vi.waitFor(() => expect(shown).toBe("Fuel"));

      return shown;
    }, logger);

    const first = showBlackBox("fuel", deps);
    await vi.waitFor(() => expect(open).toBe("Fuel"));
    await Promise.all([first, showBlackBox("fuel", deps)]);

    expect(open).toBe("Fuel");
    expect(keys).toEqual(["blackBoxLapTiming", "blackBoxFuel"]);
  });

  it("doesn't blame the key when it can't tell if the box showed", async () => {
    setBlackBoxReader(async () => {
      throw new Error("a window is over it");
    }, logger);
    await showBlackBox("fuel", { ...bindings, isSimHubReachable: () => true, logger });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(logger.warn).not.toHaveBeenCalled();
  });
});

describe("showBlackBox with presses coming in faster than boxes open", () => {
  const deps = { ...bindings, isSimHubReachable: () => true, logger };

  it("opens the last box asked for, and none of those still waiting", async () => {
    const state = game("None");
    const first = showBlackBox("fuel", deps);
    await vi.waitFor(() => expect(state.open).toBe("Fuel"));

    await Promise.all([
      first,
      ...(["mirror", "fuel", "mirror", "tires"] as const).map((box) => showBlackBox(box, deps)),
    ]);

    expect(state.open).toBe("Tires");
    expect(bindings.tap.mock.calls).toEqual([["blackBoxFuel"], ["blackBoxTires"]]);
  });

  it("isn't put off by a newer press for a box without a key", async () => {
    const state = game("None");
    bindings.isConfigured.mockImplementation((key) => key !== "blackBoxRadio");

    await Promise.all([showBlackBox("fuel", deps), showBlackBox("radio", deps)]);

    expect(state.open).toBe("Fuel");
    bindings.isConfigured.mockReset().mockReturnValue(true);
  });
});

describe("waitForBlackBox", () => {
  it("asks for the box by the reader's name", async () => {
    const reader = vi.fn(async () => "Quick Settings");
    setBlackBoxReader(reader);

    expect(await waitForBlackBox("mirror")).toBe(true);
    expect(await waitForBlackBox("fuel")).toBe(false);
    expect(reader.mock.calls).toEqual([["until Quick Settings"], ["until Fuel"]]);
  });
});

describe("Save black box pictures", () => {
  afterEach(() => delete settings.saveBlackBoxPictures);

  it.each([
    [undefined, ""],
    [false, ""],
    ["false", ""],
    [true, " with pictures"],
    ["true", " with pictures"],
  ])("set to %o asks for%s", async (value, suffix) => {
    const reader = vi.fn(async () => "Fuel");
    setBlackBoxReader(reader);
    settings.saveBlackBoxPictures = value;

    expect(await readOpenBlackBox()).toBe("fuel");
    expect(await waitForBlackBox("fuel")).toBe(true);
    expect(reader.mock.calls).toEqual([[`read${suffix}`], [`until Fuel${suffix}`]]);
  });
});

describe("ReaderProcess", () => {
  /** A stand-in for the program, which counts its own answers and does what a question says. */
  const program = `
    let n = 0;
    require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
      if (line === "close") process.exit(3);
      if (line !== "hang") console.log(line === "read" ? "answer " + ++n : "! no " + line);
    });`;
  let reader: ReaderProcess;

  beforeEach(() => (reader = new ReaderProcess(process.execPath, ["-e", program], 1500)));
  afterEach(() => reader.stop());

  it("keeps one program for every question, and matches the answers up", async () => {
    const answers = await Promise.allSettled([reader.ask("read"), reader.ask("title"), reader.ask("read")]);

    expect(answers.map((a) => (a.status === "fulfilled" ? a.value : a.reason.message))).toEqual([
      "answer 1",
      "no title",
      "answer 2",
    ]);
    expect(await reader.ask("read")).toBe("answer 3");
  });

  it("starts a new one when it closed, hung or was stopped", async () => {
    await expect(reader.ask("close")).rejects.toThrow("The reader closed (3)");
    expect(await reader.ask("read")).toBe("answer 1");

    await expect(reader.ask("hang")).rejects.toThrow("No answer in 1500 ms");
    expect(await reader.ask("read")).toBe("answer 1");

    reader.stop();
    expect(await reader.ask("read")).toBe("answer 1");
  });

  it("says so when the program can't be started", async () => {
    await expect(new ReaderProcess("/no/such/program").ask("read")).rejects.toThrow();
  });
});

describe("readOpenBlackBox", () => {
  it("knows Quick Settings, the reader's name for the F9 box", async () => {
    game("Quick Settings");

    expect(await readOpenBlackBox()).toBe("mirror");
  });

  it("can't tell from a name it doesn't know, or without the reader", async () => {
    game("Something new");
    expect(await readOpenBlackBox()).toBeNull();

    setBlackBoxReader(null);
    expect(await readOpenBlackBox()).toBeNull();
  });
});
