// Mirrors src/RedHands.Game/Tuning.cs exactly. Any mismatch is a desync.
export const SIM_HZ = 120;
export const START_CHANCES = 3;

export const ROUND_CLOCK_TICKS = 3600;   // 30 s without a swing: the attacker forfeits a chance
export const MIN_WINDUP_TICKS = 22;
export const MAX_CHARGE_TICKS = 74;
export const RELEASE_LAG_TICKS = 18;
export const HITSTOP_TICKS = 8;
export const RECOVERY_SLAP_TICKS = 31;
export const RECOVERY_FEINT_TICKS = 46;
export const WITHDRAW_CLEAR_TICKS = 11;
export const WITHDRAW_RETURN_TICKS = 26;
export const BRACE_ENTER_TICKS = 18;
export const BRACE_LINGER_TICKS = 12;     // a tapped guard still holds for 100 ms
export const BRACE_EXIT_TICKS = 36;
export const STAGGER_TICKS = 36;
export const REACTION_FLOOR_TICKS = 16;

export const TRAVEL_TICKS_FAST = 13;
export const TRAVEL_TICKS_LOADED = 20;

export const ticks = (ms: number): number => Math.floor((ms * SIM_HZ + 500) / 1000);

export const travelTicks = (chargeTicks: number): number => {
  const c = Math.min(Math.max(chargeTicks, MIN_WINDUP_TICKS), MAX_CHARGE_TICKS);
  const span = MAX_CHARGE_TICKS - MIN_WINDUP_TICKS;
  return TRAVEL_TICKS_FAST + Math.trunc(((c - MIN_WINDUP_TICKS) * (TRAVEL_TICKS_LOADED - TRAVEL_TICKS_FAST)) / span);
};

export const contactTick = (commitTick: number, chargeTicks: number): number =>
  commitTick + RELEASE_LAG_TICKS + travelTicks(chargeTicks);
