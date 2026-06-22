/**
 * Tiny terminal UI helpers: a dependency-free spinner and a verbose logger.
 *
 * We keep our dependency surface small (commander/dotenv/picocolors/cli-table3)
 * so the spinner is hand-rolled. All status output goes to stderr so that
 * piping `--json` to stdout stays clean and machine-parseable.
 */

import pc from "picocolors";

const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

/** An animated (TTY) or static (non-TTY) progress spinner on stderr. */
export class Spinner {
  private timer: NodeJS.Timeout | null = null;
  private frame = 0;
  private text = "";
  private readonly isTTY = Boolean(process.stderr.isTTY);

  /** Start spinning with an initial message. */
  start(text: string): this {
    this.text = text;
    if (!this.isTTY) {
      process.stderr.write(`… ${text}\n`);
      return this;
    }
    this.render();
    this.timer = setInterval(() => {
      this.frame = (this.frame + 1) % FRAMES.length;
      this.render();
    }, 80);
    // Don't keep the event loop alive solely for the spinner.
    this.timer.unref?.();
    return this;
  }

  /** Update the message without changing spinner state. */
  update(text: string): this {
    this.text = text;
    if (!this.isTTY) process.stderr.write(`… ${text}\n`);
    else this.render();
    return this;
  }

  /** Stop and replace the line with a green success message. */
  succeed(text: string): void {
    this.stopWith(`${pc.green("✔")} ${text}`);
  }

  /** Stop and replace the line with a red failure message. */
  fail(text: string): void {
    this.stopWith(`${pc.red("✖")} ${text}`);
  }

  /** Stop without printing a final line. */
  stop(): void {
    this.clear();
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private stopWith(line: string): void {
    this.stop();
    process.stderr.write(line + "\n");
  }

  private render(): void {
    if (!this.isTTY) return;
    this.clear();
    process.stderr.write(`${pc.cyan(FRAMES[this.frame])} ${this.text}`);
  }

  private clear(): void {
    if (this.isTTY) process.stderr.write("\r\x1b[K");
  }
}

/** A logger whose `debug` output only appears when --verbose is set. */
export interface Logger {
  debug(...args: unknown[]): void;
}

export function createLogger(verbose: boolean): Logger {
  return {
    debug(...args: unknown[]): void {
      if (verbose) {
        process.stderr.write(pc.dim(`[appspy] ${args.map(String).join(" ")}`) + "\n");
      }
    },
  };
}
