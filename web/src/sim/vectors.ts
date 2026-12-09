// Run with `bun src/sim/vectors.ts`. Output must be byte-identical to the C#
// harness (dotnet run --project tools/RedHands.Vectors); a diff is a desync.
import { Sim } from './sim';
import { SCENARIOS } from './scripts';
import { SIM_HZ } from './tuning';

const run = (id: string, ticks: number, steps: { tick: number; action: number }[]) => {
  const byTick = new Map<number, number[]>();
  for (const s of steps) {
    const list = byTick.get(s.tick);
    if (list) list.push(s.action); else byTick.set(s.tick, [s.action]);
  }
  const sim = new Sim();
  const hashes: string[] = [];
  for (let t = 0; t < ticks; t++) {
    sim.step((byTick.get(t) ?? []) as never);
    if ((t + 1) % 120 === 0) hashes.push(sim.hashHex());
  }
  return { id, hashes, chances: [sim.chances0, sim.chances1], winner: sim.matchWinner, log: sim.log };
};

const parts: string[] = [];
for (const scenario of SCENARIOS) {
  const r = run(scenario.id, scenario.ticks, scenario.steps);
  parts.push(
    '\n    {'
    + `"id": "${r.id}", `
    + `"hashes": [${r.hashes.map((h) => `"${h}"`).join(', ')}], `
    + `"chances": [${r.chances[0]}, ${r.chances[1]}], `
    + `"winner": ${r.winner}, `
    + `"log": [${r.log.map((l) => `"${l}"`).join(', ')}]`
    + '}',
  );
}

console.log(`{\n  "simHz": ${SIM_HZ},\n  "scenarios": [${parts.join(',')}\n  ]\n}`);
