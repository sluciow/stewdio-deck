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

import { BLACK_BOX_GLOBAL_KEYS, type BlackBoxId, showBlackBox } from "./black-box.js";

/**
 * Modes that send their command the moment they are called, press no keys, and
 * then only watch what iRacing makes of it, for up to 2.7 s on a full tank
 * (`fuel-step.ts`). The box needn't wait for that.
 */
const SENT_AT_ONCE: ReadonlySet<unknown> = new Set(["add-fuel", "reduce-fuel"]);

/** The box a key opens, or `null`. Never throws: the settings are as stored. */
export function openBlackBoxOf(settings: unknown): BlackBoxId | null {
  const box = (settings as Record<string, unknown> | null | undefined)?.openBlackBox;

  return typeof box === "string" && Object.hasOwn(BLACK_BOX_GLOBAL_KEYS, box) ? (box as BlackBoxId) : null;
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

async function open(box: BlackBoxId, logger: ILogger): Promise<void> {
  try {
    const bindings = getBindingDispatcher();

    await showBlackBox(box, {
      isConfigured: (key) => bindings.isConfigured(key),
      isKeyboardBound: (key) => bindings.isKeyboardBound(key),
      tapSequence: (keys, holdMs) => bindings.tapSequence(keys, holdMs),
      tap: (key) => bindings.tap(key),
      isSimHubReachable,
      logger,
    });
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
      if (box && getSimConnection().isConnected()) void open(box, logger);
    };
    const atOnce = SENT_AT_ONCE.has((ev.payload.settings as Record<string, unknown> | null | undefined)?.mode);

    try {
      const work = handler.onKeyDown!(withoutShowBlackBox(ev));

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
