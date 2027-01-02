/**
 * Which black box iRacing is showing, read off the screen (Stewdio Deck).
 *
 * Telemetry never reports it, so this asks `BlackBoxReader.exe -stay`
 * (stewdio-deck/black-box-reader, MIT), which finds the box's
 * yellow title in iRacing's window and answers with its name, or `None`. When it
 * can't tell, it answers `! ` and why, and the answer here is `null`.
 *
 * Starting a program can take Windows a while, so one is kept ready for as long
 * as iRacing is connected. It looks at the screen only when a press, or the car entering or
 * leaving pit lane (`pit-lane-black-box.ts`), asks.
 */
import { getSimConnection } from "@iracedeck/deck-core";
import type { ILogger } from "@iracedeck/logger";
import { getGlobalSettings } from "@iracedeck/settings";
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import type { BlackBoxId } from "./black-box.js";

/** The box on screen, `none` when no box is open, `null` when it can't tell. */
export type OpenBlackBox = BlackBoxId | "none" | null;

/** Asks the reader one question and resolves its answer; rejects when it can't tell. */
export type AskReader = (question: string) => Promise<string>;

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

/** Waiting for a box that never shows takes the reader a good second; past this it is stuck. */
const ANSWER_TIMEOUT_MS = 2500;

/** `<plugin>/black-box-reader/BlackBoxReader.exe`, from the bundle in `<plugin>/bin`. */
export function blackBoxReaderPath(bundleUrl: string = import.meta.url): string {
  return join(dirname(fileURLToPath(bundleUrl)), "..", "black-box-reader", "BlackBoxReader.exe");
}

interface Question {
  resolve: (answer: string) => void;
  reject: (error: Error) => void;
}

/** The reader program, started when it is first needed and again when it is gone. */
export class ReaderProcess {
  private child: ChildProcess | null = null;
  /** The questions the running program has yet to answer, oldest first. */
  private waiting: Question[] = [];

  constructor(
    private readonly path: string,
    private readonly args: string[] = ["-stay"],
    private readonly timeoutMs: number = ANSWER_TIMEOUT_MS,
  ) {}

  /** Have the program running, so that the next question needn't wait for it. */
  start(): ChildProcess {
    if (this.child) return this.child;

    const child = spawn(this.path, this.args, { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    const lost = (why: string): void => {
      if (this.child === child) this.drop(why);
    };

    this.child = child;
    child.on("error", (error) => lost(error.message));
    child.on("exit", (code) => lost(`The reader closed (${code})`));
    child.stdin.on("error", (error) => lost(error.message));
    createInterface({ input: child.stdout }).on("line", (line) => {
      if (this.child !== child) return;

      const question = this.waiting.shift();

      if (line.startsWith("! ")) question?.reject(new Error(line.slice(2)));
      else question?.resolve(line.trim());
    });

    return child;
  }

  ask(question: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = this.start();
      const timer = setTimeout(() => {
        if (this.child === child) this.drop(`No answer in ${this.timeoutMs} ms`);
      }, this.timeoutMs);

      this.waiting.push({
        resolve: (answer) => {
          clearTimeout(timer);
          resolve(answer);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin?.write(`${question}\n`);
    });
  }

  stop(): void {
    this.drop("The reader was stopped");
  }

  private drop(why: string): void {
    const { child, waiting } = this;

    this.child = null;
    this.waiting = [];
    child?.kill();

    for (const question of waiting) question.reject(new Error(why));
  }
}

let ask: AskReader | null = null;
let logger: ILogger | null = null;

/** Turn screen reading on. Without the program, Show Black Box works as it does in iRaceDeck. */
export function initBlackBoxReader(log: ILogger, path: string = blackBoxReaderPath()): void {
  logger = log;

  if (process.platform !== "win32" || !existsSync(path)) {
    ask = null;
    log.info("No black box reader here, so black boxes open by way of another box");

    return;
  }

  const reader = new ReaderProcess(path);
  let wasConnected = false;

  ask = (question) => reader.ask(question);
  getSimConnection().subscribe("black-box-reader", (isConnected) => {
    if (isConnected === wasConnected) return;

    wasConnected = isConnected;

    if (isConnected) reader.start();
    else reader.stop();
  });
  log.info("Black box reader found");
}

/** @internal Exported for testing */
export function setBlackBoxReader(reader: AskReader | null, log: ILogger | null = null): void {
  ask = reader;
  logger = log;
}

/** Whether the screen can be read at all. */
export function hasBlackBoxReader(): boolean {
  return ask !== null;
}

/** Look at the screen once. Never rejects. */
export function readOpenBlackBox(): Promise<OpenBlackBox> {
  return askFor("read");
}

/** Look until the box shows, for about a second. Resolves whether it did, `null` when it can't tell, and never rejects. */
export async function waitForBlackBox(box: BlackBoxId): Promise<boolean | null> {
  const name = Object.keys(READER_NAMES).find((key) => READER_NAMES[key] === box);

  const open = await askFor(`until ${name}`);

  return open === null ? null : open === box;
}

/** The "Save black box pictures" switch, which stewdio-deck/settings-window.mjs puts under Diagnostics. Off unless turned on. */
function savesPictures(): boolean {
  return String(getGlobalSettings().saveBlackBoxPictures) === "true";
}

async function askFor(question: string): Promise<OpenBlackBox> {
  if (!ask) return null;

  const started = Date.now();

  try {
    const name = await ask(savesPictures() ? `${question} with pictures` : question);

    logger?.debug(`Asked "${question}", read "${name}" in ${Date.now() - started} ms`);

    return READER_NAMES[name] ?? null;
  } catch (error) {
    logger?.info("Couldn't tell which black box is open");
    logger?.debug(`After ${Date.now() - started} ms: ${error instanceof Error ? error.message : String(error)}`);

    return null;
  }
}
