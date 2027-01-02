/**
 * "Open black box" on every key (Stewdio Deck): the box chosen in a key's
 * `openBlackBox` setting is left showing after the key is pressed.
 *
 * One wrapper around every registered handler, applied in `plugin-runtime`'s
 * `registerActions`, so no action implements it and one added later has it.
 * The key's own work always goes first and is never held up: the box opens once
 * the action is done. That also keeps the box's key out of a chat message the
 * action is typing, and leaves hold and long-press timing alone. Add and Reduce
 * Fuel are the exception: see {@link SENT_AT_ONCE}.
 */
import {
  getBindingDispatcher,
  getSimConnection,
  type IDeckActionHandler,
  type IDeckKeyDownEvent,
  type IDeckKeyUpEvent,
  isSimHubReachable,
} from "@iracedeck/deck-core";
import type { ILogger } from "@iracedeck/logger";

import type { SwitchAfter } from "./black-box-switch.js";
import { BLACK_BOX_GLOBAL_KEYS, type BlackBoxId, showBlackBox, type ShowBlackBoxDeps } from "./black-box.js";

/**
 * Modes that send their command the moment they are called, press no keys, and
 * then only watch what iRacing makes of it, for up to 2.7 s on a full tank
 * (`fuel-step.ts`). The box needn't wait for that.
 */
const SENT_AT_ONCE: ReadonlySet<unknown> = new Set(["add-fuel", "reduce-fuel"]);

/** Whether a stored setting names a box. */
export const isBox = (box: unknown): box is BlackBoxId =>
  typeof box === "string" && Object.hasOwn(BLACK_BOX_GLOBAL_KEYS, box);

/** The box a key opens, or `null`. Never throws: the settings are as stored. */
export function openBlackBoxOf(settings: unknown): BlackBoxId | null {
  const box = (settings as Record<string, unknown> | null | undefined)?.openBlackBox;

  return isBox(box) ? box : null;
}

/** The seconds a key starts with, which `open-black-box.ejs` shows too. */
export const DEFAULT_SWITCH_SECONDS = 10;

/** A key's "Switch afterwards", or `undefined` while it's off. Never throws. */
export function switchAfterOf(settings: unknown): Omit<SwitchAfter, "ready"> | undefined {
  const stored = (settings ?? {}) as Record<string, unknown>;

  if (String(stored.switchBlackBox) !== "true") return undefined;

  const seconds = Number(stored.switchBlackBoxSeconds);

  return {
    to: isBox(stored.switchBlackBoxTo) ? stored.switchBlackBoxTo : "previous",
    seconds: seconds >= 1 && seconds <= 999 ? seconds : DEFAULT_SWITCH_SECONDS,
  };
}

/** The work of keys pressed just now, which a switch waits for: it may be typing in chat. */
const running = new Set<Promise<unknown>>();

/** Waits for the keys being pressed. Resolves whether iRacing is still there. */
export async function readyToSwitch(): Promise<boolean> {
  await Promise.allSettled(running);

  return getSimConnection().isConnected();
}

/**
 * iRaceDeck's own "Show black box" is off here, since Open black box replaced it
 * in the settings: a key that still has it stored would open a box nobody can
 * turn off. Dropped on the way in, so iRaceDeck's actions stay as they are.
 */
function withoutShowBlackBox<E extends { payload: { settings: unknown } }>(ev: E): E {
  const settings = ev.payload.settings as Record<string, unknown> | null | undefined;

  if (settings?.showBlackBox === undefined) return ev;

  return { ...ev, payload: { ...ev.payload, settings: { ...settings, showBlackBox: false } } };
}

export function blackBoxDeps(logger: ILogger): ShowBlackBoxDeps {
  const bindings = getBindingDispatcher();

  return {
    isConfigured: (key) => bindings.isConfigured(key),
    isKeyboardBound: (key) => bindings.isKeyboardBound(key),
    tapSequence: (keys, holdMs) => bindings.tapSequence(keys, holdMs),
    tap: (key) => bindings.tap(key),
    isSimHubReachable,
    logger,
  };
}

async function open(box: BlackBoxId, settings: unknown, logger: ILogger): Promise<void> {
  try {
    const after = switchAfterOf(settings);

    await showBlackBox(box, blackBoxDeps(logger), after && { ...after, ready: readyToSwitch });
  } catch (error) {
    logger.warn(`Couldn't open the black box: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Wrap a handler so its keys can open a black box. Everything else is the handler's own. */
export function withOpenBlackBox<T>(handler: IDeckActionHandler<T>, logger: ILogger): IDeckActionHandler<T> {
  if (!handler.onKeyDown) return handler;

  const onKeyDown = async (ev: IDeckKeyDownEvent<T>): Promise<void> => {
    const box = openBlackBoxOf(ev.payload.settings);

    const openBox = (): void => {
      if (box && getSimConnection().isConnected()) void open(box, ev.payload.settings, logger);
    };
    const atOnce = SENT_AT_ONCE.has((ev.payload.settings as Record<string, unknown> | null | undefined)?.mode);

    try {
      const work = Promise.resolve(handler.onKeyDown!(withoutShowBlackBox(ev)));
      const done = (): void => void running.delete(work);

      running.add(work);
      work.then(done, done);

      if (atOnce) openBox();

      await work;
    } finally {
      if (!atOnce) openBox();
    }
  };

  // Members are looked up on the handler, bound to it, so none is missed.
  return new Proxy(handler, {
    get(target, member) {
      if (member === "onKeyDown") return onKeyDown;

      if (member === "onKeyUp" && target.onKeyUp) {
        return (ev: IDeckKeyUpEvent<T>) => target.onKeyUp!(withoutShowBlackBox(ev));
      }

      const value: unknown = Reflect.get(target, member, target);

      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
