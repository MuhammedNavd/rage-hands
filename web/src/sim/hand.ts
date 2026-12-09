import { fx, fxMilli, fxRatio, mul, sub, add, type Fx } from './fx';
import { SIM_HZ } from './tuning';

// Hand.cs uses Fx.Ratio(1, SimHz), Fx.From(2400), Fx.From(38). Same here.
const DT: Fx = fxRatio(1, SIM_HZ);
const STIFFNESS: Fx = fx(2400);
const DAMPING: Fx = fx(38);

const spring = (angle: Fx, velocity: Fx, target: Fx): [Fx, Fx] => {
  const accel = sub(mul(STIFFNESS, sub(target, angle)), mul(DAMPING, velocity));
  const v = add(velocity, mul(DT, accel));
  return [add(angle, mul(DT, v)), v];
};

/** Three joints, damped springs, posed by target angles. Mirrors Hand.cs. */
export class Hand {
  a0: Fx;
  a1: Fx;
  a2: Fx;
  v0: Fx = 0n;
  v1: Fx = 0n;
  v2: Fx = 0n;

  constructor(public readonly seat: number) {
    this.a0 = fxMilli(50);   // matches Hand.AtRest()
    this.a1 = fxMilli(100);
    this.a2 = fxMilli(20);
  }

  drive(t0: Fx, t1: Fx, t2: Fx): void {
    [this.a0, this.v0] = spring(this.a0, this.v0, t0);
    [this.a1, this.v1] = spring(this.a1, this.v1, t1);
    [this.a2, this.v2] = spring(this.a2, this.v2, t2);
  }
}
