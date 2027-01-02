/**
 * "Pit lane" (Stewdio Deck): driving into pit lane opens the black box chosen in
 * the plugin's settings. Off unless turned on.
 *
 * No key is pressed on the deck, so the screen isn't looked at either: another
 * box goes first and then the chosen one, which ends up open whatever was there.
 */
import type { IEventBus } from "@iracedeck/event-bus";
import type { ILogger } from "@iracedeck/logger";
import { getGlobalSettings } from "@iracedeck/settings";

import { blackBoxTurn } from "./black-box-switch.js";
import { type BlackBoxId, showBlackBoxUnseen } from "./black-box.js";
import { blackBoxDeps, isBox, readyToSwitch } from "./open-black-box.js";

/** The box it starts with, which settings-window.mjs shows too. */
const DEFAULT_BOX: BlackBoxId = "fuel";

/** A car put in its stall is on pit road too, and the stall may be reported a moment later. */
export const PLACED_MS = 250;

/** The box to open in pit lane, or `null` while it's off. The settings are as stored. */
export function pitLaneBlackBox(): BlackBoxId | null {
  const { pitLaneBlackBoxEnabled: enabled, pitLaneBlackBox: box } = getGlobalSettings();

  if (String(enabled) !== "true") return null;

  return isBox(box) ? box : DEFAULT_BOX;
}

/** Watch for the car entering pit lane. `isDriving` is false in a replay and out of the car. */
export function startPitLaneBlackBox(
  bus: Pick<IEventBus, "subscribe">,
  isDriving: () => boolean | null,
  logger: ILogger,
): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = (): void => clearTimeout(timer);

  const open = async (turn: number): Promise<void> => {
    try {
      // A key may be typing in chat, which the box's key would end up in.
      if (!(await readyToSwitch()) || !isDriving()) return;

      const box = pitLaneBlackBox();

      // A key that picked a box since then is what the driver wants.
      if (!box || turn !== blackBoxTurn()) return;

      logger.info("Entered pit lane, opening its black box");

      if (!(await showBlackBoxUnseen(box, blackBoxDeps(logger)))) {
        logger.warn(`Couldn't open the ${box} black box in pit lane. It and one other box need a key.`);
      }
    } catch (error) {
      logger.warn(`Couldn't open the black box: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  bus.subscribe("pitLane.entered", () => {
    cancel();

    if (!pitLaneBlackBox()) return;

    const turn = blackBoxTurn();

    timer = setTimeout(() => void open(turn), PLACED_MS);
  });
  bus.subscribe("pitStall.entered", cancel);
  bus.subscribe("pitLane.exited", cancel);
}
