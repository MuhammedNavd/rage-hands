import { InputAction, Sim, type InputAction as Action } from './sim';
import { ticks } from './tuning';

export interface ScriptStep { tick: number; action: Action }
export interface Scenario { id: string; ticks: number; steps: ScriptStep[] }

const at = (ms: number): number => ticks(ms);

// Commit at tick 72 (600 ms), charge 72, travel 14, contact at 104.
const S3_COMMIT = 72;

export const SCENARIOS: Scenario[] = [
  {
    id: 'A-honest-slap', ticks: 180, steps: [
      { tick: 0, action: InputAction.AttackDown },
      { tick: at(400), action: InputAction.AttackUp },
    ],
  },
  {
    id: 'B-flinch-foul', ticks: 180, steps: [
      { tick: 0, action: InputAction.AttackDown },
      { tick: at(100), action: InputAction.Withdraw },
      { tick: at(400), action: InputAction.AttackUp },
    ],
  },
  {
    id: 'C-legal-read-whiff', ticks: 240, steps: [
      { tick: 0, action: InputAction.AttackDown },
      { tick: S3_COMMIT, action: InputAction.AttackUp },
      { tick: S3_COMMIT + 20, action: InputAction.Withdraw },
    ],
  },
  {
    id: 'D-brace-halves-loaded', ticks: 240, steps: [
      { tick: 0, action: InputAction.AttackDown },
      { tick: at(100), action: InputAction.BraceDown },
      { tick: at(800), action: InputAction.AttackUp },
    ],
  },
  {
    id: 'E-loaded-vs-stay', ticks: 240, steps: [
      { tick: 0, action: InputAction.AttackDown },
      { tick: at(800), action: InputAction.AttackUp },
      { tick: at(900), action: InputAction.BraceUp },
    ],
  },
  {
    id: 'F-feint-beats-brace', ticks: 180, steps: [
      { tick: 0, action: InputAction.AttackDown },
      { tick: at(100), action: InputAction.BraceDown },
      { tick: at(100), action: InputAction.AttackUp },
    ],
  },
  { id: 'G-stall', ticks: 3800, steps: [] },
  {
    id: 'H-long-run', ticks: 1200, steps: [
      { tick: 0, action: InputAction.AttackDown }, { tick: at(300), action: InputAction.AttackUp },
      { tick: at(500), action: InputAction.AttackDown }, { tick: at(900), action: InputAction.AttackUp },
      { tick: at(1100), action: InputAction.AttackDown }, { tick: at(1200), action: InputAction.Withdraw },
      { tick: at(1400), action: InputAction.AttackUp },
      { tick: at(1600), action: InputAction.AttackDown }, { tick: at(1700), action: InputAction.BraceDown },
      { tick: at(2000), action: InputAction.AttackUp },
      { tick: at(2400), action: InputAction.AttackDown }, { tick: at(2700), action: InputAction.AttackUp },
      { tick: at(3000), action: InputAction.AttackDown }, { tick: at(3100), action: InputAction.AttackUp },
      { tick: at(3500), action: InputAction.AttackDown }, { tick: at(3900), action: InputAction.AttackUp },
      { tick: at(4300), action: InputAction.AttackDown }, { tick: at(4500), action: InputAction.BraceUp },
      { tick: at(4700), action: InputAction.AttackUp },
    ],
  },
];

export const runScenario = (scenario: Scenario): Sim => {
  const sim = new Sim();
  const byTick = new Map<number, Action[]>();
  for (const step of scenario.steps) {
    const list = byTick.get(step.tick);
    if (list) list.push(step.action); else byTick.set(step.tick, [step.action]);
  }
  for (let t = 0; t < scenario.ticks; t++) sim.step(byTick.get(t) ?? []);
  return sim;
};
