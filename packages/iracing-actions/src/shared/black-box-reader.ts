/**
 * Which black box iRacing is showing, read off the screen (Stewdio Deck).
 *
 * Telemetry never reports it, so this runs `BlackBoxReader.exe -read`
 * (https://github.com/sluciow/black-box-reader, MIT), which finds the box's
 * yellow title in iRacing's window and prints its name, or `None`. It runs once
 * per press and exits; nothing watches the screen in between. When it can't
 * tell, it exits with an error and says why, and the answer here is `null`.
 */
import type { ILogger } from "@iracedeck/logger";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { BlackBoxId } from "./black-box.js";

/** The box on screen, `none` when no box is open, `null` when it can't tell. */
export type OpenBlackBox = BlackBoxId | "none" | null;

/** Runs the reader and resolves its output; rejects when it can't tell. */
export type RunReader = () => Promise<string>;

/** The names the reader prints. */
const READER_NAMES: Record<string, BlackBoxId | "none"> = {
  None: "none",
  "Lap Timing": "lap-timing",
  Standings: "standings",
  Relative: "relative",
  Fuel: "fuel",
  Tires: "tires",
  "Tire Info": "tire-info",
  "Pit-Stop Adjustments": "pit-stop",
  "In-Car Adjustments": "in-car",
  "Quick Settings": "mirror",
  Radio: "radio",
  Weather: "weather",
};

/** A look over the whole screen is the slow case; past this it is stuck. */
const READ_TIMEOUT_MS = 4000;

/** `<plugin>/black-box-reader/BlackBoxReader.exe`, from the bundle in `<plugin>/bin`. */
export function blackBoxReaderPath(bundleUrl: string = import.meta.url): string {
  return join(dirname(fileURLToPath(bundleUrl)), "..", "black-box-reader", "BlackBoxReader.exe");
}

function runFile(path: string): RunReader {
  return () =>
    new Promise((resolve, reject) => {
      execFile(path, ["-read"], { timeout: READ_TIMEOUT_MS, windowsHide: true }, (error, stdout, stderr) => {
        if (error) reject(new Error(stderr.trim() || error.message));
        else resolve(stdout.trim());
      });
    });
}

let run: RunReader | null = null;
let logger: ILogger | null = null;

/** Turn screen reading on. Without the program, Show Black Box works as it does in iRaceDeck. */
export function initBlackBoxReader(log: ILogger, path: string = blackBoxReaderPath()): void {
  logger = log;

  if (process.platform === "win32" && existsSync(path)) {
    run = runFile(path);
    log.info("Black box reader found");
  } else {
    run = null;
    log.info("No black box reader here, so black boxes open by way of another box");
  }
}

/** @internal Exported for testing */
export function setBlackBoxReader(reader: RunReader | null, log: ILogger | null = null): void {
  run = reader;
  logger = log;
}

/** Look at the screen once. Never rejects. */
export async function readOpenBlackBox(): Promise<OpenBlackBox> {
  if (!run) return null;

  const started = Date.now();

  try {
    const name = await run();
    const box = READER_NAMES[name];

    logger?.debug(`Read "${name}" in ${Date.now() - started} ms`);

    return box ?? null;
  } catch (error) {
    logger?.info("Couldn't tell which black box is open");
    logger?.debug(`After ${Date.now() - started} ms: ${error instanceof Error ? error.message : String(error)}`);

    return null;
  }
}
