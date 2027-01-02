/**
 * "Pit lane" (Stewdio Deck): driving into pit lane opens the black box chosen for
 * it in the plugin's settings, and driving out of it another. Each is off unless
 * turned on. Like a press, each looks at the screen once to see which box is open.
 */
import type { IEventBus } from "@iracedeck/event-bus";
import type { ILogger } from "@iracedeck/logger";
import { getGlobalSettings } from "@iracedeck/settings";

import { blackBoxTurn } from "./black-box-switch.js";
import { type BlackBoxId, showBlackBox } from "./black-box.js";
import { blackBoxDeps, isBox, readyToSwitch } from "./open-black-box.js";

type Moment = "entered" | "left";

/** A car put in its stall, or taken out of it, crosses the line too. What tells them apart may come a moment later. */
export const PLACED_MS = 250;

/** The box to open at a moment, or `null` while that's off. settings-window.mjs shows the same defaults. */
export function pitLaneBlackBox(moment: Moment): BlackBoxId | null {
  const stored = getGlobalSettings();
  const [
    enabled,
    box,
    byDefault,
  ]: [
    unknown,
    unknown,
    BlackBoxId,
  ] =
    moment === "entered"
      ? [stored.pitLaneBlackBoxEnabled, stored.pitLaneBlackBox, "fuel"]
      : [stored.pitExitBlackBoxEnabled, stored.pitExitBlackBox, "relative"];

  if (String(enabled) !== "true") return null;

  return isBox(box) ? box : byDefault;
}

/** Watch for the car entering and leaving pit lane. `isDriving` is false in a replay and out of the car. */
export function startPitLaneBlackBox(
  bus: Pick<IEventBus, "subscribe">,
  isDriving: () => boolean | null,
  logger: ILogger,
): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = (): void => clearTimeout(timer);

  const open = async (moment: Moment, turn: number): Promise<void> => {
    try {
      // A key may be typing in chat, which the box's key would end up in.
      if (!(await readyToSwitch()) || !isDriving()) return;

      const box = pitLaneBlackBox(moment);

      // A key that picked a box since then is what the driver wants.
      if (!box || turn !== blackBoxTurn()) return;

      logger.info(`The car ${moment} pit lane, opening the ${box} black box`);

      if (!(await showBlackBox(box, blackBoxDeps(logger)))) {
        logger.warn(`Couldn't open the ${box} black box for pit lane. Does it have a key?`);
      }
    } catch (error) {
      logger.warn(`Couldn't open the black box: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const at = (moment: Moment): void => {
    cancel();

    if (!pitLaneBlackBox(moment)) return;

    const turn = blackBoxTurn();

    timer = setTimeout(() => void open(moment, turn), PLACED_MS);
  };

  bus.subscribe("pitLane.entered", () => at("entered"));
  bus.subscribe("pitLane.exited", () => at("left"));
  bus.subscribe("pitStall.entered", cancel);
}
