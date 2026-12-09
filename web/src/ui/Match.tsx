import { useEffect, useMemo, useRef, useState } from 'react';
import { aiFor, AI_PROFILES, type AiProfile } from '../game/ai';
import { handById } from '../game/hands';
import type { Stage as StageType } from '../game/stage';
import { sfx } from '../audio/sfx';
import { OnlineClient, type NetStatus } from '../net/online';
import { InputAction, Outcome, Phase, Sim, type InputAction as Action } from '../sim/sim';
import { applySnapshot, handsOf, snapshotOf } from '../sim/snapshot';
import {
  MAX_CHARGE_TICKS, MIN_WINDUP_TICKS, ROUND_CLOCK_TICKS, SIM_HZ,
} from '../sim/tuning';

export type Mode = 'solo' | 'local' | 'online';

export interface MatchConfig {
  mode: Mode;
  profile: AiProfile;
  room?: string;
  seat?: number;
  name?: string;
  wsUrl?: string;
  hands: [string, string];
}

interface Hud {
  chances0: number;
  chances1: number;
  attacker: number;
  phase: number;
  chargeMs: number;
  loaded: boolean;
  committable: boolean;
  braced: boolean;
  clock: number;
  clockSec: number;
  round: number;
  outcome: number;
  latency: number | null;
  winner: number;
}

const stepMs = 1000 / SIM_HZ;

const EMPTY_HUD: Hud = {
  chances0: 3, chances1: 3, attacker: 0, phase: Phase.Idle, chargeMs: 0, loaded: false,
  committable: false, braced: false,
  clock: 1, clockSec: 30, round: 0, outcome: Outcome.None, latency: null, winner: -1,
};

const readHud = (sim: Sim): Hud => {
  const held = sim.windupStartTick >= 0 ? sim.tick - sim.windupStartTick : 0;
  const charge = Math.min(held, MAX_CHARGE_TICKS);
  const latency = sim.defenderWithdrawTick >= 0 && sim.commitTick >= 0
    ? Math.round(((sim.defenderWithdrawTick - sim.commitTick) * 1000) / SIM_HZ)
    : null;
  const remaining = Math.max(0, ROUND_CLOCK_TICKS - (sim.tick - sim.roundStartTick));
  return {
    chances0: sim.chances0,
    chances1: sim.chances1,
    attacker: sim.attacker,
    phase: sim.phase,
    chargeMs: Math.round((charge * 1000) / SIM_HZ),
    loaded: charge >= MAX_CHARGE_TICKS - 2,
    committable: sim.phase === Phase.Windup && held >= MIN_WINDUP_TICKS,
    braced: sim.defenderBraced,
    clock: remaining / ROUND_CLOCK_TICKS,
    clockSec: Math.ceil(remaining / SIM_HZ),
    round: sim.roundIndex,
    outcome: sim.lastOutcome,
    latency,
    winner: sim.matchWinner,
  };
};

export interface Verdict {
  title: string;
  detail: string;
  tone: 'good' | 'bad' | 'neutral';
  marks: string;
}

export const VERDICT: Record<number, Omit<Verdict, 'marks'>> = {
  [Outcome.Hit]: {
    title: 'CLEAN SLAP',
    detail: 'The palm landed before the hand could clear the arc. One chance spent.',
    tone: 'good',
  },
  [Outcome.BracedHit]: {
    title: 'BRACED',
    detail: 'The brace soaked the power. A loaded slap would take two chances — the brace holds it to one.',
    tone: 'bad',
  },
  [Outcome.Read]: {
    title: 'READ',
    detail: 'Pressed after the commit and the hand beat the palm. Nobody loses a chance.',
    tone: 'good',
  },
  [Outcome.Whiff]: {
    title: 'TOO LATE',
    detail: 'The withdrawal came inside the reaction floor, so it did not count. The palm lands: one chance.',
    tone: 'bad',
  },
  [Outcome.Foul]: {
    title: 'FLINCH — FOUL',
    detail: 'The hand pulled back before the commit. A flinch spends one of your chances.',
    tone: 'bad',
  },
  [Outcome.FeintBeatsBrace]: {
    title: 'FEINT THROUGH',
    detail: 'A braced hand cannot move. Faking the swing baits the brace, and the feint takes a chance.',
    tone: 'good',
  },
  [Outcome.Stall]: {
    title: 'CLOCK RUNS OUT',
    detail: 'Thirty seconds without a swing. The attacker forfeits one chance.',
    tone: 'neutral',
  },
};

const KEY_SETS: Record<Mode, { action: string; withdraw: string; label: string }[]> = {
  solo: [{ action: 'SPACE', withdraw: 'W', label: 'YOU' }],
  local: [
    { action: 'A', withdraw: 'S', label: 'P1' },
    { action: 'J', withdraw: 'K', label: 'P2' },
  ],
  online: [{ action: 'SPACE', withdraw: 'W', label: 'YOU' }],
};

const clockText = (seconds: number): string => `0:${String(Math.max(0, seconds)).padStart(2, '0')}`;

export default function Match({ config, onExit }: { config: MatchConfig; onExit: () => void }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<StageType | null>(null);
  const simRef = useRef<Sim>(new Sim());
  const queueRef = useRef<{ tick: number; action: Action }[]>([]);
  const aiRef = useRef<ReturnType<typeof aiFor> | null>(null);
  const netRef = useRef<OnlineClient | null>(null);
  const seatRef = useRef(config.mode === 'online' ? config.seat ?? 0 : 0);
  const resolvedRef = useRef<number>(Outcome.None);
  const handsRef = useRef<[string, string]>(config.hands);

  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [hands, setHands] = useState<[string, string]>(config.hands);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [netStatus, setNetStatus] = useState<NetStatus>(config.mode === 'online' ? 'connecting' : 'idle');
  const [netError, setNetError] = useState<string | null>(null);
  const [matchOver, setMatchOver] = useState(false);
  const [impact, setImpact] = useState<{ seq: number; tone: 'hit' | 'block' | 'bad' } | null>(null);
  const impactSeq = useRef(0);

  const ai = useMemo(() => (config.mode === 'solo' ? aiFor(config.profile, 1) : null), [config.mode, config.profile]);

  // ---- networking -------------------------------------------------------
  useEffect(() => {
    if (config.mode !== 'online' || !config.room) return;
    const applyHands = (list: [string, string]) => {
      handsRef.current = list;
      setHands(list);
      stageRef.current?.setHands(list);
    };
    const client = new OnlineClient({
      onStatus: (status) => setNetStatus(status),
      onSeat: (seat) => { seatRef.current = seat; },
      onPeer: () => undefined,
      onHands: applyHands,
      onState: (snap) => {
        const sim = simRef.current;
        applySnapshot(sim, snap);
        setHud(readHud(sim));
        if (snap.hands) applyHands(handsOf(snap));
        if (snap.matchWinner >= 0) setMatchOver(true);
      },
      onResolve: (outcome) => {
        const sim = simRef.current;
        if (outcome !== Outcome.None && outcome !== resolvedRef.current) {
          resolvedRef.current = outcome;
          announceOutcome(sim, outcome);
        }
      },
    });
    netRef.current = client;
    client.sendHand(config.hands[seatRef.current] ?? config.hands[0]);
    void client.join(config.room, config.name ?? 'Player').catch((err: Error) => {
      setNetError(err.message);
      setNetStatus('error');
    });
    return () => {
      client.close();
      netRef.current = null;
    };
  }, [config.mode, config.room, config.name, config.hands]);

  // ---- the simulation loop ---------------------------------------------
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let raf = 0;
    let disposed = false;
    let stage: StageType | null = null;

    void import('../game/stage').then(({ Stage }) => {
      if (disposed) return;
      stage = new Stage();
      stageRef.current = stage;
      void stage.init(host, handsRef.current).then(() => {
        if (disposed) { stage?.destroy(); return; }
        let last = performance.now();
        let acc = 0;
        let frames = 0;

        const frame = (now: number) => {
          acc += Math.min(now - last, 100);
          last = now;
          frames += 1;
          // Read the ref every frame: a rematch swaps in a brand new Sim and
          // the loop must follow it rather than the instance it captured.
          const sim = simRef.current;

          if (config.mode !== 'online') {
            while (acc >= stepMs) {
              acc -= stepMs;
              if (ai) ai.think(sim, (tick, action) => queueRef.current.push({ tick, action }));
              const due = queueRef.current.filter((q) => q.tick <= sim.tick).map((q) => q.action);
              if (due.length) queueRef.current = queueRef.current.filter((q) => q.tick > sim.tick);
              if (queueRef.current.length > 64) queueRef.current = queueRef.current.slice(-64);
              sim.step(due.slice(0, 8));
              syncOutcome(sim);
            }
            if (frames % 2 === 0) setHud(readHud(sim));
          } else {
            acc = 0;
          }

          stage?.update(sim);
          if (sim.phase === Phase.MatchOver) setMatchOver(true);
          raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
      });
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      stage?.destroy();
      stageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const announceOutcome = (sim: Sim, outcome: number) => {
    const base = VERDICT[outcome];
    if (!base) return;
    const marks = `CHANCES ${sim.chances0} — ${sim.chances1}`;
    const latency = sim.defenderWithdrawTick >= 0 && sim.commitTick >= 0
      ? ` Read ${Math.round(((sim.defenderWithdrawTick - sim.commitTick) * 1000) / SIM_HZ)} ms after the commit.`
      : '';
    setVerdict({ ...base, marks, detail: base.detail + latency });
    const tone = outcome === Outcome.Hit ? 'hit'
      : outcome === Outcome.BracedHit ? 'block'
      : outcome === Outcome.Whiff || outcome === Outcome.Foul ? 'bad' : null;
    if (tone) {
      impactSeq.current += 1;
      setImpact({ seq: impactSeq.current, tone });
    }
    playOutcome(outcome);
    window.setTimeout(() => setVerdict((v) => (v && v.title === base.title ? null : v)), 1700);
  };

  const syncOutcome = (sim: Sim) => {
    if (sim.lastOutcome === Outcome.None) { resolvedRef.current = Outcome.None; return; }
    if (sim.lastOutcome === resolvedRef.current) return;
    resolvedRef.current = sim.lastOutcome;
    announceOutcome(sim, sim.lastOutcome);
  };

  // ---- local input ------------------------------------------------------
  useEffect(() => {
    const keyToPlayer: Record<string, number> = {};
    if (config.mode === 'solo' || config.mode === 'online') {
      keyToPlayer.Space = 0;
      keyToPlayer.KeyW = 0;
    } else {
      keyToPlayer.KeyA = 0; keyToPlayer.KeyS = 0;
      keyToPlayer.KeyJ = 1; keyToPlayer.KeyK = 1;
    }

    const playerSeat = (player: number): number =>
      config.mode === 'online' ? seatRef.current : player;

    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const player = keyToPlayer[event.code];
      if (player === undefined) return;
      event.preventDefault();
      const seat = playerSeat(player);
      const sim = simRef.current;
      const attacking = sim.attacker === seat;
      const isWithdraw = config.mode === 'solo' || config.mode === 'online'
        ? event.code === 'KeyW' : event.code === (player === 0 ? 'KeyS' : 'KeyK');
      const action: Action = isWithdraw
        ? InputAction.Withdraw
        : attacking ? InputAction.AttackDown : InputAction.BraceDown;
      submit(action, seat);
    };

    const up = (event: KeyboardEvent) => {
      const player = keyToPlayer[event.code];
      if (player === undefined) return;
      if (config.mode === 'solo' || config.mode === 'online') {
        if (event.code !== 'Space') return;
      } else if (event.code !== (player === 0 ? 'KeyA' : 'KeyJ')) return;
      event.preventDefault();
      const seat = playerSeat(player);
      const sim = simRef.current;
      const attacking = sim.attacker === seat;
      submit(attacking ? InputAction.AttackUp : InputAction.BraceUp, seat);
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.mode]);

  const submit = (action: Action, seat: number) => {
    if (config.mode === 'online') {
      netRef.current?.sendInput(action, simRef.current.tick);
      return;
    }
    const sim = simRef.current;
    const isAttack = action === InputAction.AttackDown || action === InputAction.AttackUp;
    // Only the attacker may swing; brace and withdraw belong to the defender
    // and must reach the resolver whoever is holding the keyboard.
    if (isAttack && sim.attacker !== seat) return;
    queueRef.current.push({ tick: sim.tick, action });
  };

  // ---- restart ----------------------------------------------------------
  const restart = () => {
    if (config.mode === 'online') {
      netRef.current?.rematch();
      setMatchOver(false);
      return;
    }
    simRef.current = new Sim();
    queueRef.current = [];
    resolvedRef.current = Outcome.None;
    ai?.reset();
    aiRef.current = null;
    setMatchOver(false);
    setVerdict(null);
    setHud(EMPTY_HUD);
  };

  const youSeat = config.mode === 'online' ? seatRef.current : 0;
  const opponentName = config.mode === 'solo'
    ? AI_PROFILES[config.profile].name
    : config.mode === 'local' ? 'PLAYER TWO' : 'OPPONENT';
  const yourName = config.mode === 'local' ? 'PLAYER ONE' : 'YOU';
  const yourHand = handById(hands[config.mode === 'online' ? youSeat : 0]);
  const theirHand = handById(hands[config.mode === 'online' ? 1 - youSeat : 1]);

  const attacking = hud.attacker === youSeat && config.mode !== 'local';
  const phaseLabel = hud.phase === Phase.Windup ? 'WIND-UP'
    : hud.phase === Phase.Release ? 'RELEASE'
    : hud.phase === Phase.Travel ? 'STRIKE'
    : hud.phase === Phase.Recovery ? 'RECOVERY' : 'READY';

  const myChances = config.mode === 'local' ? hud.chances0 : youSeat === 0 ? hud.chances0 : hud.chances1;

  return (
    <div className={`match ${myChances === 1 ? 'danger' : ''}`}>
      <div className="topbar">
        <button className="ghost-btn" onClick={onExit} aria-label="Leave match">
          <span aria-hidden>←</span> EXIT
        </button>
        <div className="scoreboard">
          <PlayerPlate
            name={yourName}
            hand={yourHand.name}
            chances={myChances}
            active={hud.attacker === youSeat}
            side="left"
          />
          <div className="score-mid">
            <span className="vs-mark">VS</span>
            <span className="round-no">ROUND {hud.round + 1}</span>
            <span className={`clock-read ${hud.clockSec <= 5 ? 'low' : ''}`}>{clockText(hud.clockSec)}</span>
            <span className="clock-bar"><i style={{ width: `${hud.clock * 100}%` }} /></span>
          </div>
          <PlayerPlate
            name={opponentName}
            hand={theirHand.name}
            chances={config.mode === 'local' ? hud.chances1 : youSeat === 0 ? hud.chances1 : hud.chances0}
            active={hud.attacker !== youSeat}
            side="right"
          />
        </div>
        <div className={`phase-chip ${phaseLabel.toLowerCase()}`}>{phaseLabel}</div>
      </div>

      <div className="arena">
        <div
          className="playfield"
          ref={hostRef}
          role="application"
          aria-label="Slap arena"
        />

        <div className={`role-banner ${attacking ? 'attack' : 'defend'}`}>
          <span>
            {config.mode === 'local'
              ? (hud.attacker === 0 ? 'P1 ATTACKS' : 'P2 ATTACKS')
              : attacking ? 'YOU ATTACK' : 'YOU DEFEND'}
          </span>
          {!attacking && config.mode !== 'local' && (
            <span className={`guard-pill ${hud.braced ? 'on' : ''}`}>
              {hud.braced ? 'GUARD UP' : 'HOLD TO GUARD'}
            </span>
          )}
        </div>

        <div className="round-intro" key={`round-${hud.round}-${hud.attacker}`} aria-hidden>
          <b>ROUND {hud.round + 1}</b>
          <span>
            {config.mode === 'local'
              ? (hud.attacker === 0 ? 'P1 TAKES THE FIRST HAND' : 'P2 TAKES THE FIRST HAND')
              : attacking ? 'YOUR SWING' : 'THEY SWING — GET THE GUARD UP'}
          </span>
        </div>

        {impact && (
          <div className={`fx-flash ${impact.tone}`} key={impact.seq} aria-hidden />
        )}

        {config.mode === 'solo' && (
          <div className="ai-tag">
            <b>{AI_PROFILES[config.profile].level}</b>
            <span>{AI_PROFILES[config.profile].name}</span>
            <span className="ai-hand">{theirHand.name}</span>
          </div>
        )}

        <div className="charge-cluster">
          <div className={`charge ${hud.committable ? 'live' : ''} ${hud.loaded ? 'loaded' : ''}`}>
            <div className="charge-track">
              <span className="zone feint" style={{ width: `${(MIN_WINDUP_TICKS / MAX_CHARGE_TICKS) * 100}%` }} />
              <i style={{ width: `${Math.min(100, (hud.chargeMs / ((MAX_CHARGE_TICKS * 1000) / SIM_HZ)) * 100)}%` }} />
            </div>
            <div className="charge-labels">
              <span>FEINT</span><span>SLAP</span><span>LOADED · 2 CHANCES</span>
            </div>
          </div>
        </div>

        {config.mode === 'online' && netStatus !== 'playing' && (
          <div className="net-banner">
            {netStatus === 'connecting' && 'CONNECTING…'}
            {netStatus === 'waiting' && `WAITING FOR AN OPPONENT · CODE ${config.room}`}
            {netStatus === 'lost' && 'CONNECTION LOST — RECONNECTING…'}
            {netStatus === 'error' && (netError ?? 'SERVER UNAVAILABLE')}
            {netError && <button className="link-btn" onClick={onExit}>BACK TO LOBBY</button>}
          </div>
        )}

        {verdict && (
          <div className={`verdict ${verdict.tone}`} key={verdict.title + hud.round}>
            <div className="verdict-marks">{verdict.marks}</div>
            <h2>{verdict.title}</h2>
            <p>{verdict.detail}</p>
          </div>
        )}

        {matchOver && (
          <div className="finale">
            <div className="finale-card">
              <span className="eyebrow">MATCH OVER</span>
              <h1>{winnerText(hud, config.mode, youSeat)}</h1>
              <p className="finale-score">
                <b>{config.mode === 'local' ? hud.chances0 : youSeat === 0 ? hud.chances0 : hud.chances1}</b>
                <span>—</span>
                <b>{config.mode === 'local' ? hud.chances1 : youSeat === 0 ? hud.chances1 : hud.chances0}</b>
              </p>
              <span className="finale-caption">CHANCES REMAINING</span>
              <div className="finale-actions">
                <button className="btn primary" onClick={restart}>REMATCH</button>
                <button className="btn" onClick={onExit}>MENU</button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="keyhint">
        {KEY_SETS[config.mode].map((set) => (
          <span key={set.label} className="keyhint-item">
            <b>{set.label}</b>
            <kbd>{set.action}</kbd> hold to wind up / brace · release to commit
            <kbd>{set.withdraw}</kbd> withdraw
          </span>
        ))}
        {config.mode === 'solo' && <span className="keyhint-item muted">{AI_PROFILES[config.profile].blurb}</span>}
        <span className="keyhint-item muted">3 chances each · 30 s per round · guard up = 1 chance, no guard = 2</span>
      </div>
    </div>
  );
}

function winnerText(hud: Hud, mode: Mode, seat: number): string {
  if (hud.winner < 0) return 'NO CONTEST';
  if (mode === 'local') return hud.winner === 0 ? 'PLAYER ONE TAKES IT' : 'PLAYER TWO TAKES IT';
  return hud.winner === seat ? 'YOU TAKE IT' : 'THEY TAKE IT';
}

function playOutcome(outcome: number): void {
  switch (outcome) {
    case Outcome.Hit: sfx.slap(false); break;
    case Outcome.BracedHit: sfx.block(); break;
    case Outcome.Read: sfx.whiff(); break;
    case Outcome.Whiff: sfx.slap(true); break;
    case Outcome.Foul: sfx.foul(); break;
    case Outcome.FeintBeatsBrace: sfx.block(); break;
    default: break;
  }
}

function PlayerPlate({ name, hand, chances, active, side }: {
  name: string; hand: string; chances: number; active: boolean; side: 'left' | 'right';
}) {
  const danger = chances === 1;
  return (
    <div className={`plate ${side} ${active ? 'active' : ''} ${danger ? 'danger' : ''}`}>
      <span className="plate-name">{name}</span>
      <span className="plate-hand">{hand}</span>
      <div className="pips" aria-label={`${chances} of 3 chances left`}>
        {[0, 1, 2].map((i) => (
          <i key={i} className={i < chances ? 'on' : 'lost'} />
        ))}
      </div>
    </div>
  );
}

export { snapshotOf, Phase };
