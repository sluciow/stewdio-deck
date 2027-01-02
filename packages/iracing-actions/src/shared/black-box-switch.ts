/**
 * "Switch afterwards" (Stewdio Deck): some seconds after a key opened a black
 * box, show another one, or the one that was open before.
 *
 * `showBlackBox` calls in here, and its queue runs the switch. Any newer press
 * that opens a box takes the waiting switch's place, so only one ever waits.
 *
 * The screen is never looked at when the time is up, only at a press. So the
 * switch presses the opened box's own key and then the next one's: whatever is
 * showing by then, the next box ends up open.
 */
import type { ILogger } from "@iracedeck/logger";

import { type OpenBlackBox, waitForBlackBox } from "./black-box-reader.js";
import type { BlackBoxId } from "./black-box.js";

/** What to do once a box has been open for a while. */
export interface SwitchAfter {
  /** The box to show then, or `previous` for what was showing before the key was pressed. */
  to: BlackBoxId | "previous";
  seconds: number;
  /** Resolves when keys can be pressed, and whether the switch should still happen. */
  ready: () => Promise<boolean>;
}

/** A press this soon after a switch may still see the old box on screen. */
const SETTLE_MS = 1000;
/** How long a box that was closed may stay on screen. The reader can't wait for "no box". */
const CLOSE_MS = 300;

let timer: ReturnType<typeof setTimeout> | undefined;
/** Goes up with everything that takes a waiting switch's place. */
let turn = 0;
/** The box that is open for a while only, and what it took the place of. */
let opened: { box: BlackBoxId; before: OpenBlackBox } | null = null;
let lastSwitch: { to: BlackBoxId | "none"; at: number } | null = null;

/** Stop a waiting switch, because a newer press opens a box. Returns that press's turn. */
export function replaceBlackBoxSwitch(): number {
  clearTimeout(timer);

  return ++turn;
}

/** Changes with every press that picks a box. */
export function blackBoxTurn(): number {
  return turn;
}

/** A box was opened without a look, so the next press has to let it show first. */
export function noteBlackBoxSwitch(to: BlackBoxId): void {
  lastSwitch = { to, at: Date.now() };
}

/** Stop a waiting switch for good, because the driver picked a box some other way. */
export function forgetBlackBoxSwitch(): void {
  replaceBlackBoxSwitch();
  opened = null;
  lastSwitch = null;
}

/** Let a switch that only just went out show, or this press would read the old box off the screen. */
export async function settleBlackBoxSwitch(): Promise<void> {
  const last = lastSwitch;

  lastSwitch = null;

  if (!last) return;

  const since = Date.now() - last.at;

  if (last.to !== "none") {
    if (since < SETTLE_MS) await waitForBlackBox(last.to);
  } else if (since < CLOSE_MS) await new Promise((resolve) => setTimeout(resolve, CLOSE_MS - since));
}

/**
 * A press left `box` showing where `seen` was. Starts the clock when the key
 * asks for a switch and no newer press came in.
 */
export function planBlackBoxSwitch(
  box: BlackBoxId,
  seen: OpenBlackBox,
  after: SwitchAfter | undefined,
  pressTurn: number,
  logger: ILogger,
  enqueue: (work: () => Promise<void>) => void,
  switchTo: (to: BlackBoxId | "none") => Promise<boolean>,
): void {
  if (!after) {
    opened = null;

    return;
  }

  // Still looking at a box that is open for a while only: go back to what was there before that one.
  const before = opened && (seen === opened.box || seen === null) ? opened.before : seen;
  const to = after.to === "previous" ? before : after.to;

  opened = { box, before };

  if (pressTurn !== turn || to === box) return;

  if (to === null) {
    logger.info("Not switching back later: it couldn't tell which black box was open before");

    return;
  }

  const isWanted = (): boolean => pressTurn === turn;

  timer = setTimeout(() => {
    void after
      .ready()
      .then((ready) => {
        if (!ready) return;

        enqueue(async () => {
          if (!isWanted()) return;

          opened = null;

          if (await switchTo(to)) lastSwitch = { to, at: Date.now() };
        });
      })
      .catch((error: unknown) => logger.warn(`Couldn't switch the black box: ${String(error)}`));
  }, after.seconds * 1000);
}
