/**
 * Runs a task again a fixed time after the previous run ended: two runs never
 * overlap and an error never stops the loop. `stop` waits for the run in progress.
 */
export class PeriodicLoop {
  private timer: NodeJS.Timeout | undefined;
  private current: Promise<void> = Promise.resolve();
  private running = false;

  constructor(
    private readonly task: () => Promise<void>,
    private readonly intervalMs: number,
    private readonly onError: (error: unknown) => void,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.schedule();
  }

  async stop(): Promise<void> {
    this.running = false;
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.current;
  }

  private schedule(): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      this.current = this.task()
        .catch(this.onError)
        .finally(() => {
          this.schedule();
        });
    }, this.intervalMs);
  }
}
