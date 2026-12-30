import type { ILogger } from "@iracedeck/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readOpenBlackBox, setBlackBoxReader } from "./black-box-reader.js";
import { resetBlackBoxDispatchQueue, showBlackBox } from "./black-box.js";
import { openBlackBoxOf, withOpenBlackBox } from "./open-black-box.js";

const { bindings, connected } = vi.hoisted(() => ({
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

    expect((wrapped.onKeyUp as unknown as () => string)()).toBe("mine");
    expect(wrapped.onDialDown).toBeUndefined();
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
    setBlackBoxReader(async () => shown, logger);

    await Promise.all([showBlackBox("fuel", deps), showBlackBox("fuel", deps)]);

    expect(open).toBe("Fuel");
    expect(bindings.tap).toHaveBeenCalledTimes(1);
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
