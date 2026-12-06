import { setTimeout as delay } from "node:timers/promises";
import { MinuteAccumulator } from "./MinuteAccumulator";
import type { PerformanceSample } from "./models/PerformanceSample";
import type { PerformanceSamplerOptions } from "./models/PerformanceSamplerOptions";

// One post a minute: the minute is the history's grain, so a shorter interval would add posts and no detail.
export const FLUSH_INTERVAL_MS = 60_000;
const POST_TIMEOUT_MS = 10_000;
// The last minutes sent at a stop: the service has done its own cleanup by then, and Docker's stop grace (10 s) is short.
export const FINAL_FLUSH_LIMIT_MS = 2_000;
const SAMPLES_PATH = "/api/status/performance/samples";
// PowerLoom refused the batch itself (a minute out of range, too many samples, too large): it would refuse it again. A missing
// token (401), throttling or an API without the endpoint is not about the batch, so those minutes are kept like in an outage.
const REJECTED_BATCH = [400, 413, 422];

// Sends a service's minutes into PowerLoom's performance history (KI-038). Metrics never stop the service: a failed post
// keeps the minutes for the next one, warns once per outage and throws nothing; a refused batch is dropped with a warning;
// the timer doesn't keep the process alive.
export class PerformanceSampler {
  private readonly accumulator: MinuteAccumulator;
  private timer: NodeJS.Timeout | null = null;
  private isFailing = false;

  constructor(private readonly options: PerformanceSamplerOptions) {
    this.accumulator = new MinuteAccumulator(options.now);
  }

  start(): void {
    this.timer = setInterval(() => void this.flush(), FLUSH_INTERVAL_MS);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
    }

    await Promise.race([this.flush(), delay(FINAL_FLUSH_LIMIT_MS, undefined, { ref: false })]);
  }

  record(milliseconds: number): void {
    this.accumulator.record(milliseconds);
  }

  noteInProgress(count: number): void {
    this.accumulator.noteInProgress(count);
  }

  async flush(): Promise<void> {
    try {
      const samples = this.accumulator.snapshot(await this.options.read());

      if (samples.length === 0) {
        return;
      }

      const status = await this.post(samples);

      if (REJECTED_BATCH.includes(status)) {
        return this.dropped(samples, status);
      }

      if (status < 200 || status >= 300) {
        return this.failed(new Error(`HTTP ${status}`));
      }

      this.accumulator.acknowledge(samples);
      this.recovered();
    } catch (error) {
      this.failed(error);
    }
  }

  private async post(samples: PerformanceSample[]): Promise<number> {
    const send = this.options.fetch ?? fetch;
    const { url, token } = this.options.target;
    const headers: Record<string, string> = { "content-type": "application/json" };

    if (token) {
      headers.authorization = `Bearer ${token}`;
    }

    const body = JSON.stringify({ service: this.options.service, samples: samples.map(({ version: _version, ...sample }) => sample) });
    const response = await send(`${url.replace(/\/+$/, "")}${SAMPLES_PATH}`, { method: "POST", headers, body, signal: AbortSignal.timeout(POST_TIMEOUT_MS) });

    return response.status;
  }

  private dropped(samples: PerformanceSample[], status: number): void {
    this.accumulator.acknowledge(samples);
    (this.options.log ?? console).warn(`Performance metrics (${this.options.service}): PowerLoom refused ${samples.length} minute(s) (HTTP ${status}); they are dropped.`);
  }

  private recovered(): void {
    if (this.isFailing) {
      this.isFailing = false;
      (this.options.log ?? console).log(`Performance metrics (${this.options.service}): PowerLoom takes them again.`);
    }
  }

  private failed(error: unknown): void {
    if (this.isFailing) {
      return;
    }

    this.isFailing = true;
    (this.options.log ?? console).warn(`Performance metrics (${this.options.service}) could not be sent (${error instanceof Error ? error.message : String(error)}); the minutes are kept and sent again.`);
  }
}
