import { InputAction, Phase, type Sim } from '../sim/sim';
import { MIN_WINDUP_TICKS, SIM_HZ, ticks } from '../sim/tuning';

export type AiProfile = 'bulldog' | 'mirror' | 'gambler';

export interface AiCopy {
  name: string;
  blurb: string;
  level: string;
}

export const AI_PROFILES: Record<AiProfile, AiCopy> = {
  bulldog: {
    name: 'THE BULLDOG',
    blurb: 'Always commits, never thinks twice. Punish it with a late brace and a feint.',
    level: 'Easy',
  },
  mirror: {
    name: 'THE MIRROR',
    blurb: 'Reads your telegraph and pulls out in time. Vary your charge or it will beat you.',
    level: 'Normal',
  },
  gambler: {
    name: 'THE GAMBLER',
    blurb: 'Reacts at the edge of humanly possible and bluffs back. Feints are your friend.',
    level: 'Hard',
  },
};

interface Tuning {
  /** Ticks after your commit before the bot starts its withdrawal. */
  reaction: [number, number];
  /** Probability it attempts the read at all. */
  readRate: number;
  /** Probability it raises a brace on a long wind-up. */
  braceRate: number;
  /** How long it winds up before committing, in ticks. */
  charge: [number, number];
  /** Probability it throws a feint instead of a real slap. */
  feintRate: number;
  /** Ticks it waits when it has the attack. */
  think: [number, number];
}

const TUNING: Record<AiProfile, Tuning> = {
  bulldog: {
    reaction: [ticks(300), ticks(420)], readRate: 0.18, braceRate: 0.35,
    charge: [ticks(300), ticks(560)], feintRate: 0.04, think: [ticks(260), ticks(520)],
  },
  mirror: {
    reaction: [ticks(178), ticks(232)], readRate: 0.58, braceRate: 0.55,
    charge: [ticks(220), ticks(700)], feintRate: 0.22, think: [ticks(140), ticks(320)],
  },
  gambler: {
    reaction: [ticks(148), ticks(196)], readRate: 0.74, braceRate: 0.62,
    charge: [ticks(200), ticks(720)], feintRate: 0.34, think: [ticks(90), ticks(240)],
  },
};

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/**
 * A tick-driven opponent. It only ever emits the same five actions a human can,
 * through the same queue, so it is bound by the same physics and the same
 * reaction floor. Difficulty is expressed as reaction time, read rate and
 * how often it bluffs — never as extra information.
 */
export class Ai {
  readonly profile: AiProfile;
  private readonly t: Tuning;
  private queued: { tick: number; action: InputAction }[] = [];
  private lastRound = -1;
  private defended = false;
  private decidedBrace = false;
  private thinkingUntil = -1;
  private releaseAt = -1;
  private chargeTarget = 0;
  private plan: 'slap' | 'feint' = 'slap';

  constructor(profile: AiProfile, readonly seat: number) {
    this.profile = profile;
    this.t = TUNING[profile];
  }

  /** Called once per simulated tick, before the inputs for that tick are applied. */
  think(sim: Sim, enqueue: (tick: number, action: InputAction) => void): void {
    // Drain anything that has come due.
    if (this.queued.length) {
      const due = this.queued.filter((q) => q.tick <= sim.tick);
      if (due.length) {
        this.queued = this.queued.filter((q) => q.tick > sim.tick);
        for (const q of due) enqueue(sim.tick, q.action);
      }
    }

    if (sim.roundIndex !== this.lastRound) {
      this.lastRound = sim.roundIndex;
      this.defended = false;
      this.decidedBrace = false;
      this.thinkingUntil = -1;
      this.releaseAt = -1;
      this.queued = [];
    }

    if (sim.phase === Phase.MatchOver) return;

    const attacking = sim.attacker === this.seat;
    if (attacking) this.attack(sim, enqueue);
    else this.defend(sim, enqueue);
  }

  private attack(sim: Sim, enqueue: (tick: number, action: InputAction) => void): void {
    if (sim.phase === Phase.Idle) {
      if (this.thinkingUntil < 0) this.thinkingUntil = sim.tick + Math.round(rand(this.t.think[0], this.t.think[1]));
      if (sim.tick >= this.thinkingUntil) {
        this.plan = Math.random() < this.t.feintRate ? 'feint' : 'slap';
        this.chargeTarget = this.plan === 'feint'
          ? Math.round(rand(MIN_WINDUP_TICKS * 0.55, MIN_WINDUP_TICKS * 0.85))
          : Math.round(rand(this.t.charge[0], this.t.charge[1]));
        enqueue(sim.tick, InputAction.AttackDown);
        this.releaseAt = -1;
      }
      return;
    }

    if (sim.phase === Phase.Windup && sim.windupStartTick >= 0) {
      if (this.releaseAt < 0) this.releaseAt = sim.windupStartTick + this.chargeTarget;
      if (sim.tick >= this.releaseAt) {
        enqueue(sim.tick, InputAction.AttackUp);
        this.releaseAt = -1;
        this.thinkingUntil = -1;
      }
    }
  }

  private defend(sim: Sim, enqueue: (tick: number, action: InputAction) => void): void {
    // The bot never sees the commit before it happens; it reacts to the release,
    // exactly like a human reading the telegraph.
    if (!this.defended && sim.phase === Phase.Release && sim.commitTick >= 0) {
      this.defended = true;
      if (Math.random() < this.t.readRate) {
        const at = sim.tick + Math.round(rand(this.t.reaction[0], this.t.reaction[1]));
        this.queued.push({ tick: at, action: InputAction.Withdraw });
      }
    }

    // Bracing: only on a wind-up that has gone long enough to look like a real
    // swing. The bot then sits in the brace and can be feinted.
    if (!this.decidedBrace && sim.phase === Phase.Windup && sim.windupStartTick >= 0) {
      const held = sim.tick - sim.windupStartTick;
      if (held >= ticks(300)) {
        this.decidedBrace = true;
        if (Math.random() < this.t.braceRate) {
          enqueue(sim.tick, InputAction.BraceDown);
          this.queued.push({ tick: sim.tick + ticks(420), action: InputAction.BraceUp });
        }
      }
    }
  }

  /** A fresh match (or rematch) resets all internal timers. */
  reset(): void {
    this.queued = [];
    this.lastRound = -1;
    this.defended = false;
    this.decidedBrace = false;
    this.thinkingUntil = -1;
    this.releaseAt = -1;
  }

  get flavour(): string {
    return pick(['taunts'] as const) === 'taunts' && this.profile === 'gambler'
      ? `loaded ${(this.chargeTarget / SIM_HZ * 1000).toFixed(0)} ms`
      : '';
  }
}

export const aiFor = (profile: AiProfile, seat: number): Ai => new Ai(profile, seat);
