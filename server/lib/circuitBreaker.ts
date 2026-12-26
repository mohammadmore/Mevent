/** Stops calling a failing dependency for a while and serves a fallback instead. */
export class CircuitBreaker {
  private failures = 0;
  private state: 'CLOSED' | 'OPEN' | 'HALF-OPEN' = 'CLOSED';
  private lastStateChange = Date.now();

  constructor(private threshold = 3, private cooldownMs = 30_000) {}

  async execute<T>(action: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      if (Date.now() - this.lastStateChange <= this.cooldownMs) return fallback();
      this.setState('HALF-OPEN');
    }
    try {
      const result = await action();
      this.failures = 0;
      if (this.state !== 'CLOSED') this.setState('CLOSED');
      return result;
    } catch (err) {
      this.failures++;
      console.error(`AI call failure (${this.failures}/${this.threshold}):`, err instanceof Error ? err.message : err);
      if (this.state === 'HALF-OPEN' || this.failures >= this.threshold) this.setState('OPEN');
      return fallback();
    }
  }

  getStats() {
    return {
      state: this.state,
      failures: this.failures,
      lastChange: new Date(this.lastStateChange).toISOString(),
    };
  }

  private setState(state: typeof this.state) {
    this.state = state;
    this.lastStateChange = Date.now();
  }
}
