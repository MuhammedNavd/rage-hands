namespace RedHands.Game;

/// <summary>
/// RH-1.0 constants. Every value is expressed in ticks at 120 Hz so that no
/// floating point is involved in timing decisions.
/// Mirrored exactly in web/src/sim/tuning.ts; a mismatch is a desync.
/// </summary>
public static class Tuning
{
    public const int SimHz = 120;
    public const int StartChances = 3;

    public const int RoundClockTicks = 3600;   // 30 s without a swing: the attacker forfeits a chance
    public const int MinWindupTicks = 22;      // 180 ms
    public const int MaxChargeTicks = 74;      // 620 ms
    public const int ReleaseLagTicks = 18;     // 150 ms, un-cancelable load before the arc
    public const int HitStopTicks = 8;         // 70 ms
    public const int RecoverySlapTicks = 31;   // 260 ms
    public const int RecoveryFeintTicks = 46;  // 380 ms
    public const int WithdrawClearTicks = 11;  // 90 ms to clear the strike arc
    public const int WithdrawReturnTicks = 26; // 220 ms from press to usable again
    public const int BraceEnterTicks = 18;     // 150 ms
    public const int BraceLingerTicks = 12;    // 100 ms: a tapped guard still holds
    public const int BraceExitTicks = 36;      // 300 ms
    public const int StaggerTicks = 36;        // 300 ms
    public const int ReactionFloorTicks = 16;  // 130 ms, anti-cheat floor only

    // A loaded swing is readable: it travels further, so commit-to-contact grows
    // from 258 ms to 317 ms. That is the price of a second chance.
    public const int TravelTicksFast = 13;     // 108 ms at charge 0
    public const int TravelTicksLoaded = 20;   // 167 ms at full charge

    /// <summary>Milliseconds to ticks, rounded to nearest. Same rounding in TS.</summary>
    public static int Ticks(int ms) => (ms * SimHz + 500) / 1000;

    /// <summary>Arc length in ticks. Longer charge, longer arc, longer telegraph.</summary>
    public static int TravelTicks(int chargeTicks)
    {
        var c = Math.Clamp(chargeTicks, MinWindupTicks, MaxChargeTicks);
        var span = MaxChargeTicks - MinWindupTicks;
        return TravelTicksFast + (c - MinWindupTicks) * (TravelTicksLoaded - TravelTicksFast) / span;
    }

    /// <summary>Inclusive start tick of the window in which the palm is in contact.</summary>
    public static int ContactTick(int commitTick, int chargeTicks) =>
        commitTick + ReleaseLagTicks + TravelTicks(chargeTicks);
}
