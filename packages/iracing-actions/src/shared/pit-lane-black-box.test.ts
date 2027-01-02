import type { ILogger } from "@iracedeck/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setBlackBoxReader } from "./black-box-reader.js";
import { resetBlackBoxDispatchQueue } from "./black-box.js";
import { withOpenBlackBox } from "./open-black-box.js";
import { PLACED_MS, startPitLaneBlackBox } from "./pit-lane-black-box.js";

const { bindings, connected, settings } = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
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

vi.mock("@iracedeck/settings", () => ({ getGlobalSettings: () => settings }));

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as ILogger;
const NAMES: Record<string, string> = {
  blackBoxLapTiming: "Lap Timing",
  blackBoxFuel: "Fuel",
  blackBoxTires: "Tires",
  blackBoxRelative: "Relative",
};

let handlers: Record<string, () => void>;
let driving: boolean | null;
/** The box the game shows, whose keys toggle, and how often the screen was looked at. */
let game: { open: string; looks: number };

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

async function press(stored: unknown, work: () => Promise<void> = async () => {}): Promise<void> {
  void withOpenBlackBox({ onKeyDown: work }, logger).onKeyDown!({
    action: { id: "a1" },
    payload: { settings: stored },
  } as never);
  await wait(20);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  resetBlackBoxDispatchQueue();

  for (const key of Object.keys(settings)) delete settings[key];

  Object.assign(settings, { pitLaneBlackBoxEnabled: true, pitLaneBlackBox: "tires" });
  driving = true;
  game = { open: "None", looks: 0 };
  connected.mockReturnValue(true);
  bindings.isConfigured.mockReturnValue(true);

  const tap = async (key: string): Promise<boolean> => {
    game.open = game.open === NAMES[key] ? "None" : NAMES[key];

    return true;
  };

  bindings.tap.mockImplementation(tap);
  bindings.tapSequence.mockImplementation(async (keys: string[]) => {
    for (const key of keys) await tap(key);

    return true;
  });
  setBlackBoxReader(async () => {
    game.looks++;

    return game.open;
  }, logger);

  handlers = {};
  startPitLaneBlackBox(
    { subscribe: (name: string, handler: unknown) => (handlers[name] = handler as () => void) } as never,
    () => driving,
    logger,
  );
});

afterEach(() => {
  setBlackBoxReader(null);
  vi.useRealTimers();
});

describe("startPitLaneBlackBox", () => {
  it.each(["None", "Tires", "Lap Timing", "Relative"])("opens its box over %s with no other key", async (open) => {
    game.open = open;
    handlers["pitLane.entered"]();
    await wait(PLACED_MS);

    expect(game.open).toBe("Tires");
    expect(bindings.tap.mock.calls).toEqual(open === "Tires" ? [] : [["blackBoxTires"]]);
    expect(bindings.tapSequence).not.toHaveBeenCalled();
  });

  it("presses another box first when the screen can't be read", async () => {
    setBlackBoxReader(null);
    game.open = "Tires";
    handlers["pitLane.entered"]();
    await wait(PLACED_MS);

    expect(game.open).toBe("Tires");
    expect(bindings.tapSequence).toHaveBeenCalledOnce();
  });

  it("opens the other chosen box on the way out, also with the way in off", async () => {
    Object.assign(settings, { pitLaneBlackBoxEnabled: false, pitExitBlackBoxEnabled: true, pitExitBlackBox: "fuel" });
    handlers["pitLane.entered"]();
    await wait(1000);
    expect(game).toEqual({ open: "None", looks: 0 });

    handlers["pitLane.exited"]();
    await wait(PLACED_MS);
    expect(game.open).toBe("Fuel");
  });

  it("opens Relative on the way out until another is picked, and nothing when the car is gone", async () => {
    settings.pitExitBlackBoxEnabled = true;
    driving = false;
    handlers["pitLane.exited"]();
    await wait(1000);
    expect(game.open).toBe("None");

    driving = true;
    handlers["pitLane.exited"]();
    await wait(1000);
    expect(game.open).toBe("Relative");
  });

  it.each([{}, { pitLaneBlackBoxEnabled: false }, { pitLaneBlackBoxEnabled: "false" }])(
    "does nothing for %o",
    async (stored) => {
      delete settings.pitLaneBlackBoxEnabled;
      Object.assign(settings, stored);
      handlers["pitLane.entered"]();
      await wait(1000);

      expect(game.open).toBe("None");
    },
  );

  it.each([undefined, "none", "toString"])("opens Fuel when the stored box is %s", async (box) => {
    settings.pitLaneBlackBox = box;
    handlers["pitLane.entered"]();
    await wait(PLACED_MS);

    expect(game.open).toBe("Fuel");
  });

  it.each(["pitStall.entered", "pitLane.exited"])("leaves the box alone when %s follows at once", async (event) => {
    handlers["pitLane.entered"]();
    handlers[event]();
    await wait(1000);

    expect(game.open).toBe("None");
  });

  it("does nothing out of the car, in a replay or without iRacing", async () => {
    driving = false;
    handlers["pitLane.entered"]();
    await wait(1000);
    driving = true;
    connected.mockReturnValue(false);
    handlers["pitLane.entered"]();
    await wait(1000);

    expect(game.open).toBe("None");
  });

  it("says so when the box has no key", async () => {
    bindings.isConfigured.mockReturnValue(false);
    handlers["pitLane.entered"]();
    await wait(1000);

    expect(game.open).toBe("None");
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("ends a Switch afterwards that is waiting", async () => {
    await press({
      openBlackBox: "fuel",
      switchBlackBox: true,
      switchBlackBoxSeconds: "5",
      switchBlackBoxTo: "relative",
    });
    handlers["pitLane.entered"]();
    await wait(10_000);

    expect(game.open).toBe("Tires");
  });

  it("leaves a button pressed in pit lane as it is, its Switch afterwards too", async () => {
    handlers["pitLane.entered"]();
    await wait(PLACED_MS);
    await press({ openBlackBox: "fuel", switchBlackBox: true, switchBlackBoxSeconds: "5" });
    expect(game.open).toBe("Fuel");

    await wait(6000);
    expect(game.open).toBe("Tires");
  });

  it("gives way to a button pressed just after the entry", async () => {
    handlers["pitLane.entered"]();
    await press({ openBlackBox: "fuel" });
    await wait(1000);

    expect(game.open).toBe("Fuel");
  });

  it("waits for a button that is still typing", async () => {
    let finish = (): void => {};
    await press({}, () => new Promise((resolve) => (finish = resolve)));
    handlers["pitLane.entered"]();
    await wait(1000);
    expect(game.open).toBe("None");

    finish();
    await wait(20);
    expect(game.open).toBe("Tires");
  });
});
