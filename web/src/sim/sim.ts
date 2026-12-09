import { fxMilli, type Fx } from './fx';
import { Hand } from './hand';
import {
  BRACE_LINGER_TICKS, HITSTOP_TICKS, MAX_CHARGE_TICKS, MIN_WINDUP_TICKS,
  RECOVERY_FEINT_TICKS, RECOVERY_SLAP_TICKS, REACTION_FLOOR_TICKS,
  RELEASE_LAG_TICKS, ROUND_CLOCK_TICKS, START_CHANCES, WITHDRAW_CLEAR_TICKS, contactTick,
} from './tuning';

export const InputAction = {
  AttackDown: 1, AttackUp: 2, BraceDown: 3, BraceUp: 4, Withdraw: 5,
} as const;
export type InputAction = (typeof InputAction)[keyof typeof InputAction];

export const Phase = {
  Idle: 0, Windup: 1, Release: 2, Travel: 3, Recovery: 4, MatchOver: 5,
} as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

export const Outcome = {
  None: 0, Hit: 1, BracedHit: 2, Read: 3, Whiff: 4, Foul: 5, FeintBeatsBrace: 6, Stall: 7,
} as const;
export type Outcome = (typeof Outcome)[keyof typeof Outcome];

const mask64 = (v: bigint): bigint => BigInt.asUintN(64, v);

// Index equals the Outcome value, and the names match the C# enum exactly.
const OUTCOME_NAMES = ['None', 'Hit', 'BracedHit', 'Read', 'Whiff', 'Foul', 'FeintBeatsBrace', 'Stall'];

/**
 * Mirrors Sim.cs: same field order, same tick order, same integer maths.
 * A player has three chances. The loser of an exchange spends one (a loaded
 * slap spends two), and the first hand with none left loses the duel.
 */
export class Sim {
  tick = 0;
  phase: Phase = Phase.Idle;
  chances0 = START_CHANCES;
  chances1 = START_CHANCES;
  roundIndex = 0;
  attacker = 0;
  roundStartTick = 0;

  windupStartTick = -1;
  commitTick = -1;
  chargeTicks = 0;
  contactTickVal = -1;
  resolvedTick = -1;
  defenderWithdrawTick = -1;
  defenderReleaseTick = -1;
  defenderBraced = false;
  braceHeld = false;
  braceReleaseTick = -1;
  bracedAtCommit = false;
  bracedAtContact = false;
  phaseUntilTick = -1;
  matchWinner = -1;
  lastOutcome: Outcome = Outcome.None;

  log: string[] = [];
  handA = new Hand(0);
  handB = new Hand(1);

  private swapRoles = true;

  get defender(): number { return 1 - this.attacker; }
  get running(): boolean { return this.phase !== Phase.MatchOver; }

  apply(action: InputAction): void {
    if (this.phase === Phase.MatchOver) return;

    switch (action) {
      case InputAction.AttackDown:
        if (this.phase === Phase.Idle) { this.phase = Phase.Windup; this.windupStartTick = this.tick; }
        break;

      case InputAction.AttackUp: {
        if (this.phase !== Phase.Windup) break;
        const held = this.tick - this.windupStartTick;
        if (held < MIN_WINDUP_TICKS) {
          this.score(this.defenderBraced ? Outcome.FeintBeatsBrace : Outcome.None,
            this.defenderBraced ? 1 : 0, RECOVERY_FEINT_TICKS, true);
        } else {
          this.chargeTicks = Math.min(held, MAX_CHARGE_TICKS);
          this.commitTick = this.tick;
          this.contactTickVal = contactTick(this.commitTick, this.chargeTicks);
          this.bracedAtCommit = this.defenderBraced;
          this.phase = Phase.Release;
        }
        break;
      }

      case InputAction.BraceDown:
        // The guard is live until contact: raise it on the wrist snap and the
        // palm meets a braced hand, exactly as the player expects.
        if (this.phase === Phase.Idle || this.phase === Phase.Windup
          || this.phase === Phase.Release || this.phase === Phase.Travel) {
          this.defenderBraced = true;
          this.braceHeld = true;
          this.braceReleaseTick = -1;
        }
        break;

      case InputAction.BraceUp:
        // A released guard lingers: players tap the block key, and a two-frame
        // tap should still stop a palm that is already on its way.
        if (!this.braceHeld) break;
        this.braceHeld = false;
        this.braceReleaseTick = this.tick + BRACE_LINGER_TICKS;
        break;

      case InputAction.Withdraw:
        if (this.phase !== Phase.Windup && this.phase !== Phase.Release && this.phase !== Phase.Travel) break;
        if (this.defenderWithdrawTick >= 0) break;
        if (this.commitTick < 0) {
          this.score(Outcome.Foul, 1, RECOVERY_SLAP_TICKS, true);
        } else {
          this.defenderWithdrawTick = this.tick;
          this.defenderReleaseTick = this.tick + WITHDRAW_CLEAR_TICKS;
        }
        break;
    }
  }

  step(inputs: readonly InputAction[]): void {
    if (this.phase === Phase.MatchOver) { this.tick++; return; }

    for (const action of inputs) this.apply(action);
    if (this.defenderBraced && !this.braceHeld
      && this.braceReleaseTick >= 0 && this.tick >= this.braceReleaseTick) {
      this.defenderBraced = false;
      this.braceReleaseTick = -1;
    }
    this.driveRig();

    if ((this.phase === Phase.Idle || this.phase === Phase.Windup)
      && this.tick - this.roundStartTick >= ROUND_CLOCK_TICKS) {
      // Nobody swung for thirty seconds: the attacker forfeits the chance.
      this.score(Outcome.Stall, 0, RECOVERY_SLAP_TICKS, true, 1);
    } else if (this.phase === Phase.Release && this.tick >= this.commitTick + RELEASE_LAG_TICKS) {
      this.phase = Phase.Travel;
    } else if (this.phase === Phase.Travel && this.tick >= this.contactTickVal) {
      this.resolveContact();
    } else if (this.phase === Phase.Recovery && this.tick >= this.phaseUntilTick) {
      this.endRound();
    }

    this.tick++;
  }

  private resolveContact(): void {
    const cleared = this.defenderWithdrawTick >= 0 && this.defenderReleaseTick <= this.contactTickVal;
    if (cleared) {
      const latency = this.defenderWithdrawTick - this.commitTick;
      const legal = latency >= REACTION_FLOOR_TICKS;
      // A legal read costs nothing. A withdrawal inside the reaction floor is
      // too fast to count and the palm still lands.
      this.score(legal ? Outcome.Read : Outcome.Whiff, legal ? 0 : 1, RECOVERY_SLAP_TICKS, true);
      return;
    }

    // A guard counts if it is up when the palm lands, not only if it happened to
    // be up at the commit. That is what makes blocking fair.
    const guardSolid = this.defenderBraced;
    this.bracedAtContact = guardSolid;
    const loaded = this.chargeTicks >= MAX_CHARGE_TICKS - 2;
    const loss = guardSolid ? 1 : loaded ? 2 : 1;
    this.score(guardSolid ? Outcome.BracedHit : Outcome.Hit, loss,
      HITSTOP_TICKS + RECOVERY_SLAP_TICKS, true);
  }

  private score(outcome: Outcome, defenderLoss: number, recovery: number, swap: boolean,
    attackerLoss = 0): void {
    this.lastOutcome = outcome;
    this.resolvedTick = this.tick;
    if (this.defender === 0) this.chances0 -= defenderLoss; else this.chances1 -= defenderLoss;
    if (this.attacker === 0) this.chances0 -= attackerLoss; else this.chances1 -= attackerLoss;
    this.chances0 = Math.max(0, this.chances0);
    this.chances1 = Math.max(0, this.chances1);
    this.swapRoles = swap;

    this.log.push(`t${this.tick} r${this.roundIndex} ${OUTCOME_NAMES[outcome]} atk${this.attacker} ${this.chances0}:${this.chances1}`);

    if (this.chances0 <= 0) { this.matchWinner = 1; this.phase = Phase.MatchOver; return; }
    if (this.chances1 <= 0) { this.matchWinner = 0; this.phase = Phase.MatchOver; return; }

    this.phase = Phase.Recovery;
    this.phaseUntilTick = this.tick + recovery;
  }

  private endRound(): void {
    if (this.swapRoles) this.attacker = 1 - this.attacker;
    this.swapRoles = true;
    this.roundIndex++;
    this.roundStartTick = this.tick;
    this.windupStartTick = -1;
    this.commitTick = -1;
    this.contactTickVal = -1;
    this.resolvedTick = -1;
    this.defenderWithdrawTick = -1;
    this.defenderReleaseTick = -1;
    this.defenderBraced = false;
    this.braceHeld = false;
    this.braceReleaseTick = -1;
    this.bracedAtCommit = false;
    this.bracedAtContact = false;
    this.chargeTicks = 0;
    this.lastOutcome = Outcome.None;
    this.phase = Phase.Idle;
  }

  private driveRig(): void {
    const [a0, a1, a2] = this.attackerPose();
    const [d0, d1, d2] = this.defenderPose();
    if (this.attacker === 0) {
      this.handA.drive(a0, a1, a2);
      this.handB.drive(d0, d1, d2);
    } else {
      this.handB.drive(a0, a1, a2);
      this.handA.drive(d0, d1, d2);
    }
  }

  private attackerPose(): [Fx, Fx, Fx] {
    let p: [number, number, number];
    switch (this.phase) {
      case Phase.Windup: p = [550, 350, -300]; break;
      case Phase.Release: p = [850, 150, 550]; break;
      case Phase.Travel: p = [1050, 50, 750]; break;
      case Phase.Recovery:
        p = this.lastOutcome === Outcome.Hit || this.lastOutcome === Outcome.BracedHit
          ? [1100, 40, 700] : [300, 200, 100];
        break;
      default: p = [50, 100, 20];
    }
    return [fxMilli(p[0]), fxMilli(p[1]), fxMilli(p[2])];
  }

  private defenderPose(): [Fx, Fx, Fx] {
    const p = this.defenderBraced ? [300, 420, -120] : [50, 100, 20];
    return [fxMilli(p[0]), fxMilli(p[1]), fxMilli(p[2])];
  }

  hash(): bigint {
    const values: bigint[] = [
      BigInt(this.tick), BigInt(this.phase), BigInt(this.chances0), BigInt(this.chances1),
      BigInt(this.attacker), BigInt(this.roundIndex),
      this.handA.a0, this.handA.a1, this.handA.a2,
      this.handB.a0, this.handB.a1, this.handB.a2,
    ];
    let h = 14695981039346656037n;
    for (const raw of values) {
      const v = mask64(raw);
      for (let shift = 56n; shift >= 0n; shift -= 8n) {
        h ^= (v >> shift) & 0xffn;
        h = mask64(h * 1099511628211n);
      }
    }
    return h;
  }

  hashHex(): string { return this.hash().toString(16).padStart(16, '0'); }
}
