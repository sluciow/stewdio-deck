import type { ILogger } from "@iracedeck/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setBlackBoxReader } from "./black-box-reader.js";
import { forgetBlackBoxSwitch } from "./black-box-switch.js";
import { resetBlackBoxDispatchQueue } from "./black-box.js";
import { switchAfterOf, withOpenBlackBox } from "./open-black-box.js";

const { bindings, connected } = vi.hoisted(() => ({
  bindings: {
    isConfigured: vi.fn((_key: string) => true),
    isKeyboardBound: vi.fn((_key: string) => true),
    tapSequence: vi.fn(),
    tap: vi.fn(),
  },
  connected: vi.fn(() => true),
}));

vi.mock("@iracedeck/deck-core", () => ({
  getBindingDispatcher: () => bindings,
  getSimConnection: () => ({ isConnected: connected }),
  isSimHubReachable: () => true,
}));

vi.mock("@iracedeck/settings", () => ({ getGlobalSettings: () => ({}) }));

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as ILogger;

const NAMES: Record<string, string> = {
  blackBoxFuel: "Fuel",
  blackBoxTires: "Tires",
  blackBoxRelative: "Relative",
  blackBoxStandings: "Standings",
};

/** A game whose box keys toggle, and whose screen follows `lag` ms later. */
function game(open: string, lag = 0) {
  const state = { open, shown: open, looks: 0 };
  const tap = async (key: string): Promise<boolean> => {
    state.open = state.open === NAMES[key] ? "None" : NAMES[key];
    const next = state.open;

    if (lag) setTimeout(() => (state.shown = next), lag);
    else state.shown = next;

    return true;
  };

  bindings.tap.mockImplementation(tap);
  bindings.tapSequence.mockImplementation(async (keys: string[]) => {
    for (const key of keys) await tap(key);

    return true;
  });
  setBlackBoxReader(async (question) => {
    state.looks++;
    const want = question.startsWith("until ") ? question.slice(6) : state.shown;

    for (let waited = 0; state.shown !== want && waited < 1000; waited += 15) {
      await new Promise((resolve) => setTimeout(resolve, 15));
    }

    return state.shown;
  }, logger);

  return state;
}

const fuel = { openBlackBox: "fuel", switchBlackBox: true, switchBlackBoxSeconds: "5" };
const tires = { ...fuel, openBlackBox: "tires" };

/** Press a key and let everything but the seconds pass. */
async function press(settings: unknown, onKeyDown: () => Promise<void> = async () => {}): Promise<void> {
  void withOpenBlackBox({ onKeyDown }, logger).onKeyDown!({ action: { id: "a1" }, payload: { settings } } as never);
  await vi.advanceTimersByTimeAsync(50);
}

const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  bindings.isConfigured.mockReturnValue(true);
  bindings.isKeyboardBound.mockReturnValue(true);
  connected.mockReturnValue(true);
  resetBlackBoxDispatchQueue();
});

afterEach(() => {
  forgetBlackBoxSwitch();
  setBlackBoxReader(null);
  vi.useRealTimers();
});

describe("switchAfterOf", () => {
  it.each([undefined, null, {}, { switchBlackBox: false }, { switchBlackBox: "false", switchBlackBoxTo: "fuel" }])(
    "is off for %o",
    (settings) => expect(switchAfterOf(settings)).toBeUndefined(),
  );

  it.each([
    [{}, { to: "previous", seconds: 10 }],
    [
      { switchBlackBoxTo: "relative", switchBlackBoxSeconds: "3" },
      { to: "relative", seconds: 3 },
    ],
    [
      { switchBlackBoxTo: "gone", switchBlackBoxSeconds: "0" },
      { to: "previous", seconds: 10 },
    ],
    [{ switchBlackBoxSeconds: "" }, { to: "previous", seconds: 10 }],
    [{ switchBlackBoxSeconds: "x" }, { to: "previous", seconds: 10 }],
  ])("reads %o", (settings, after) => expect(switchAfterOf({ switchBlackBox: "true", ...settings })).toEqual(after));
});

describe("Switch afterwards", () => {
  it("goes back to the box that was open, when the seconds are up and without looking then", async () => {
    const state = game("Relative");
    await press(fuel);
    const { looks } = state;

    await pass(4.9);
    expect(state.open).toBe("Fuel");
    await pass(0.2);
    expect(state.open).toBe("Relative");
    expect(state.looks).toBe(looks);
  });

  it("stays on the box while it's off", async () => {
    const state = game("Relative");
    await press({ ...fuel, switchBlackBox: false });
    await pass(60);

    expect(state.open).toBe("Fuel");
  });

  it("shows the chosen box, also when the opened one was open already", async () => {
    const state = game("Fuel");
    await press({ ...fuel, switchBlackBoxTo: "standings" });
    await pass(5);

    expect(state.open).toBe("Standings");
  });

  it("closes the box when none was open before", async () => {
    const state = game("None");
    await press(fuel);
    expect(state.open).toBe("Fuel");
    await pass(5);

    expect(state.open).toBe("None");
  });

  it("leaves a box alone that was open before the press", async () => {
    const state = game("Fuel");
    await press(fuel);
    await pass(60);

    expect(state.open).toBe("Fuel");
  });

  it("starts over at a second press, and still knows the first box", async () => {
    const state = game("Relative");
    await press(fuel);
    await pass(3);
    await press(fuel);
    await pass(4);
    expect(state.open).toBe("Fuel");
    await pass(1);

    expect(state.open).toBe("Relative");
  });

  it("goes back past a second key's box to the first one", async () => {
    const state = game("Relative");
    await press(fuel);
    await pass(2);
    await press(tires);
    expect(state.open).toBe("Tires");
    await pass(5);

    expect(state.open).toBe("Relative");
  });

  it("does so too when the two keys are pressed at once", async () => {
    const state = game("Relative", 100);
    void press(fuel);
    await press(tires);
    await pass(7);

    expect(state.open).toBe("Relative");
  });

  it("is cancelled by a key that opens a box to stay", async () => {
    const state = game("Relative");
    await press(fuel);
    await press({ openBlackBox: "tires" });
    await pass(60);

    expect(state.open).toBe("Tires");
  });

  it("is cancelled when the driver picks a box", async () => {
    const state = game("Relative");
    await press(fuel);
    forgetBlackBoxSwitch();
    await pass(60);

    expect(state.open).toBe("Fuel");
  });

  it.each(["None", "Relative", "Standings"])("ends on the right box when %s shows by then", async (open) => {
    const state = game("Relative");
    await press(fuel);
    state.open = state.shown = open;
    await pass(5);

    expect(state.open).toBe("Relative");
  });

  it.each(["Relative", "None"])("opens the box again for a press right after going back to %s", async (before) => {
    const state = game(before, 150);
    await press(fuel);

    for (let i = 0; i < 600 && state.open !== before; i++) await vi.advanceTimersByTimeAsync(10);

    expect(state.open).toBe(before);
    expect(state.shown).toBe("Fuel");
    await press(fuel);
    await pass(1);

    expect(state.open).toBe("Fuel");
  });

  it("waits for a chat message that is still being typed", async () => {
    const state = game("Relative");
    let typed = (): void => {};
    await press(fuel);
    await press({}, () => new Promise((resolve) => (typed = resolve)));
    await pass(10);
    expect(state.open).toBe("Fuel");

    typed();
    await pass(0);
    expect(state.open).toBe("Relative");
  });

  it("does nothing once iRacing is closed", async () => {
    game("Relative");
    await press(fuel);
    connected.mockReturnValue(false);
    await pass(5);

    expect(bindings.tapSequence).not.toHaveBeenCalled();
  });

  it("stays when it couldn't tell what was open before, but still shows a chosen box", async () => {
    const state = game("Relative");
    setBlackBoxReader(async () => {
      throw new Error("a window is over it");
    }, logger);

    await press(fuel);
    await pass(60);
    expect(state.open).toBe("Fuel");

    await press({ ...fuel, switchBlackBoxTo: "standings" });
    await pass(5);
    expect(state.open).toBe("Standings");
  });

  it("taps SimHub roles one after the other", async () => {
    const state = game("Relative");
    bindings.isKeyboardBound.mockReturnValue(false);
    await press(fuel);
    await pass(5);

    expect(state.open).toBe("Relative");
    expect(bindings.tap.mock.calls).toEqual([["blackBoxFuel"], ["blackBoxFuel"], ["blackBoxRelative"]]);
  });

  it("leaves the box open when the next one has no key", async () => {
    const state = game("Relative");
    bindings.isConfigured.mockImplementation((key) => key !== "blackBoxRelative");
    await press(fuel);
    await pass(5);

    expect(state.open).toBe("Fuel");
  });
});
