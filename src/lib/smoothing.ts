/**
 * One Euro Filter for smoothing noisy signals.
 * Designed for human motion tracking.
 */
export class OneEuroFilter {
  private lastTime: number | null = null;
  private xPrev: number | null = null;
  private dxPrev: number = 0;

  constructor(
    private minCutoff: number = 1.0,
    private beta: number = 0.0,
    private dCutoff: number = 1.0
  ) {}

  private alpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }

  public filter(x: number, timestamp: number): number {
    if (this.lastTime === null) {
      this.lastTime = timestamp;
      this.xPrev = x;
      this.dxPrev = 0;
      return x;
    }

    const dt = (timestamp - this.lastTime) || 0.001;
    this.lastTime = timestamp;

    const dx = (x - (this.xPrev ?? x)) / dt;
    const edx = this.dxPrev + this.alpha(this.dCutoff, dt) * (dx - this.dxPrev);
    this.dxPrev = edx;

    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    const result = (this.xPrev ?? x) + this.alpha(cutoff, dt) * (x - (this.xPrev ?? x));
    this.xPrev = result;

    return result;
  }

  public reset(): void {
    this.lastTime = null;
    this.xPrev = null;
    this.dxPrev = 0;
  }
}

/**
 * Exponential Weighted Moving Average (EWMA)
 */
export class EWMA {
  private value: number | null = null;
  constructor(private alpha: number = 0.8) {}

  public filter(newValue: number): number {
    if (this.value === null) {
      this.value = newValue;
      return newValue;
    }
    this.value = this.alpha * newValue + (1 - this.alpha) * this.value;
    return this.value;
  }

  public reset(): void {
    this.value = null;
  }
}
