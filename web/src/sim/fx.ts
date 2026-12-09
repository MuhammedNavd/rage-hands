// Q32.32 fixed point, bit-identical to src/RedHands.Game/Fx.cs.
// BigInt is exact; the shift floors and division truncates toward zero in both
// runtimes, so the same input log yields the same raw integers.
export type Fx = bigint;

export const ONE = 1n << 32n;

export const fx = (v: number): Fx => BigInt(v) * ONE;
export const fxMilli = (m: number): Fx => (BigInt(m) * ONE) / 1000n;
export const fxRatio = (n: number, d: number): Fx => (BigInt(n) * ONE) / BigInt(d);

export const add = (a: Fx, b: Fx): Fx => a + b;
export const sub = (a: Fx, b: Fx): Fx => a - b;
export const mul = (a: Fx, b: Fx): Fx => (a * b) >> 32n;
export const div = (a: Fx, b: Fx): Fx => (a << 32n) / b;

export const toNumber = (a: Fx): number => Number(a) / 4294967296;
