export class SimClock {
  private worker: Worker | null = null;
  private fallbackTimer: number | null = null;
  private onTick: () => void;
  private readonly intervalMs: number;

  constructor(intervalMs: number, onTick: () => void) {
    this.intervalMs = intervalMs;
    this.onTick = onTick;
  }

  start(): void {
    this.stop();
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./clockWorker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = () => {
          this.onTick();
        };
        this.worker.postMessage({ type: 'start', intervalMs: this.intervalMs });
        return;
      } catch {
        this.worker = null;
      }
    }
    this.fallbackTimer = window.setInterval(() => {
      this.onTick();
    }, this.intervalMs);
  }

  stop(): void {
    if (this.worker) {
      this.worker.postMessage({ type: 'stop' });
      this.worker.terminate();
      this.worker = null;
    }
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }
}
