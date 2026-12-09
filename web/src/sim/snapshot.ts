import { fxMilli } from './fx';
import type { Outcome, Phase } from './sim';
import { Sim } from './sim';
import { toNumber } from './fx';
import { DEFAULT_HAND, DEFAULT_HAND_TWO } from '../game/hands';

/**
 * Wire format for the authoritative server's state broadcast. Every field is a
 * plain number so the payload is small and JSON-safe; angles travel in milli-
 * radians (the rig's native unit) rather than raw Q32.32, because the client
 * only needs them for drawing, never for resolution.
 */
export interface SimSnapshot {
  tick: number;
  phase: number;
  chances0: number;
  chances1: number;
  roundIndex: number;
  attacker: number;
  roundStartTick: number;
  windupStartTick: number;
  commitTick: number;
  chargeTicks: number;
  contactTickVal: number;
  resolvedTick: number;
  defenderWithdrawTick: number;
  defenderReleaseTick: number;
  defenderBraced: boolean;
  bracedAtCommit: boolean;
  phaseUntilTick: number;
  matchWinner: number;
  lastOutcome: number;
  hands?: [string, string];
  a: [number, number, number, number, number, number];
}

export const snapshotOf = (sim: Sim): SimSnapshot => ({
  tick: sim.tick,
  phase: sim.phase,
  chances0: sim.chances0,
  chances1: sim.chances1,
  roundIndex: sim.roundIndex,
  attacker: sim.attacker,
  roundStartTick: sim.roundStartTick,
  windupStartTick: sim.windupStartTick,
  commitTick: sim.commitTick,
  chargeTicks: sim.chargeTicks,
  contactTickVal: sim.contactTickVal,
  resolvedTick: sim.resolvedTick,
  defenderWithdrawTick: sim.defenderWithdrawTick,
  defenderReleaseTick: sim.defenderReleaseTick,
  defenderBraced: sim.defenderBraced,
  bracedAtCommit: sim.bracedAtCommit,
  phaseUntilTick: sim.phaseUntilTick,
  matchWinner: sim.matchWinner,
  lastOutcome: sim.lastOutcome,
  a: [
    milli(sim.handA.a0), milli(sim.handA.a1), milli(sim.handA.a2),
    milli(sim.handB.a0), milli(sim.handB.a1), milli(sim.handB.a2),
  ],
});

const milli = (v: bigint): number => Math.round(toNumber(v) * 1000);

export const applySnapshot = (sim: Sim, snap: SimSnapshot): void => {
  sim.tick = snap.tick;
  sim.phase = snap.phase as Phase;
  sim.chances0 = snap.chances0;
  sim.chances1 = snap.chances1;
  sim.roundIndex = snap.roundIndex;
  sim.attacker = snap.attacker;
  sim.roundStartTick = snap.roundStartTick;
  sim.windupStartTick = snap.windupStartTick;
  sim.commitTick = snap.commitTick;
  sim.chargeTicks = snap.chargeTicks;
  sim.contactTickVal = snap.contactTickVal;
  sim.resolvedTick = snap.resolvedTick;
  sim.defenderWithdrawTick = snap.defenderWithdrawTick;
  sim.defenderReleaseTick = snap.defenderReleaseTick;
  sim.defenderBraced = snap.defenderBraced;
  sim.bracedAtCommit = snap.bracedAtCommit;
  sim.phaseUntilTick = snap.phaseUntilTick;
  sim.matchWinner = snap.matchWinner;
  sim.lastOutcome = snap.lastOutcome as Outcome;
  const a = snap.a;
  sim.handA.a0 = fxMilli(a[0]); sim.handA.a1 = fxMilli(a[1]); sim.handA.a2 = fxMilli(a[2]);
  sim.handB.a0 = fxMilli(a[3]); sim.handB.a1 = fxMilli(a[4]); sim.handB.a2 = fxMilli(a[5]);
};

/** Hands are cosmetic, so an old snapshot without them falls back to the classic pair. */
export const handsOf = (snap: SimSnapshot): [string, string] =>
  Array.isArray(snap.hands) && snap.hands.length === 2
    ? [String(snap.hands[0]), String(snap.hands[1])]
    : [DEFAULT_HAND, DEFAULT_HAND_TWO];
