# Rage Hands — a real-time slap duel

Two hands, one table, three chances each and thirty seconds on the clock. Every
swing telegraphs, every flinch costs you, and the only thing that saves you is
reading the moment the hand commits. Twelve hands to choose from before you sit
down — a boxer's glove, a skeleton, a cat's paw, a robot, and eight more.

This repository is the whole game: a deterministic 120 Hz simulation written
twice (C# on the server, TypeScript in the browser), an authoritative room
server with private four-character codes, and a React + PixiJS client.

## Play it

```bash
# terminal 1 — the authoritative server (rooms, WebSockets, optional Neon)
dotnet run --project src/RedHands.Api          # http://127.0.0.1:5099

# terminal 2 — the client
cd web && bun install && bun run dev           # http://127.0.0.1:5173
```

Solo and local play work without the server. Online duels need it.

| Mode | Keys |
| --- | --- |
| Solo vs computer | `Space` hold/release (attack or brace), `W` withdraw |
| Two players, one keyboard | P1 `A` / `S`, P2 `J` / `K` |
| Online | same as solo |

Hold to load, release to commit, `W` to pull out. Roles swap every round. Each
player starts with three chances; losing an exchange spends one (a loaded slap
spends two) and the hand with none left loses the duel.

Every mode opens the hand picker first. Two-player games pick a hand per player;
online games announce your pick to the other table over the room socket
(`hand` in, `hands` out). Cosmetics never touch the simulation.

## What is where

```
src/RedHands.Game/       the simulation — fixed point, 120 Hz, no rendering
  Fx.cs                  Q32.32 with Int128 intermediates
  Tuning.cs              every constant, in ticks
  Hand.cs                three-joint damped spring
  Sim.cs                 resolver + FNV-1a state hash
  Scripts.cs             the eight golden scenarios
src/RedHands.Api/        ASP.NET Core: rooms, WebSocket loop, Neon results
tools/RedHands.Vectors/  prints the golden vectors from C#
web/src/sim/             the TypeScript mirror of the C# simulation
web/src/game/hands.ts    the twelve cosmetic hands (palette + drawing style)
web/src/game/stage.ts    PixiJS rig: fingers, swing, impact, shake
web/src/game/ai.ts       three computer archetypes
web/src/audio/sfx.ts     synthesised sound, no assets
web/src/net/online.ts    room WebSocket client
web/src/ui/              title, hand picker, rules, lobby, match
scripts/check-determinism.sh
```

The simulation exists twice on purpose and the golden vectors are the contract
between the two. `bash scripts/check-determinism.sh` runs both and diffs the
JSON — a mismatch is a desync.

## How a round resolves

All timing is integer ticks at 120 Hz. No floating point decides an outcome.

- `MIN_WINDUP_TICKS = 22` (180 ms). Release sooner and it is a feint, not a swing.
- `RELEASE_LAG_TICKS = 18` (150 ms) of un-cancelable load before the arc starts.
  Commit → contact is therefore 258–317 ms, long enough for a human read
  (130 ms reaction + 90 ms to clear) to be physically possible.
- `TRAVEL_TICKS_FAST/LOADED = 13/20`. A loaded swing travels further, so the
  second chance is paid for in telegraph time.
- `START_CHANCES = 3`. A slap costs the defender one chance, a loaded slap costs
  two, and a brace *converts* a loaded slap back to one.
- Foul: withdrawing before the commit costs the flincher one chance.
- Stall: `ROUND_CLOCK_TICKS = 3600` — thirty seconds without a swing and the
  attacker forfeits a chance.
- The first hand to take all three of the other's chances wins.

## Online architecture

The server is the only writer to `Sim`. Clients send `(tick, action)` pairs,
receive a state broadcast at ~20 Hz plus an immediate `resolve` frame, and only
ever render. There is no client-side resolution, so there is nothing to desync.
A room loop is a catch-up scheduler against `Stopwatch`, so coarse host timers
do not slow the simulation down.

Messages: `welcome`, `peer`, `state`, `resolve`, `hands`, `error` out; `input`,
`hand`, `rematch` in. A `state` frame carries `chances0`/`chances1` and the
cosmetic `hands` pair, so a reconnecting client always recovers both.

## Neon (optional)

Set `DATABASE_URL` (Neon's `postgresql://…` URI) and finished matches are
written to a `matches` table, created on boot. Without it the server keeps
results in memory — the duel itself never touches the database, so a database
outage cannot stall a match.

```bash
export DATABASE_URL='postgresql://user:pass@ep-xxx.neon.tech/neondb?sslmode=require'
dotnet run --project src/RedHands.Api
curl -s localhost:5099/api/leaderboard
```

## Production build

```bash
cd web && bun run build        # static output in web/dist
docker build -t rage-hands .   # the game server, port 8080
```

`dotnet run` from the API serves `web/dist` automatically if it exists, so a
single container can host the client and the game server on one origin.
Vercel can host `web/dist` as a static site; the .NET server needs the container
runtime (beta), since a 120 Hz loop cannot live inside a serverless function.

## Known gaps

- The online client renders the server's state without interpolation; at 20 Hz
  the rig is smoothed in the renderer but a laggy link will show small jumps.
- Rooms live in memory. A restart drops open tables (finished results survive in
  Neon).
- No accounts, no matchmaking beyond room codes, no replay viewer.
- The web bundle is ~85 KB gzip for the app plus a lazily loaded ~79 KB PixiJS
  chunk.

## Copyright

© 2026 Naveeduuu. All rights reserved.
