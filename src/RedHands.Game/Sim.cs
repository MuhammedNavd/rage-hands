namespace RedHands.Game;

public enum InputAction : byte
{
    AttackDown = 1,
    AttackUp = 2,
    BraceDown = 3,
    BraceUp = 4,
    Withdraw = 5,
}

public enum Phase : byte
{
    Idle = 0,
    Windup = 1,
    Release = 2,
    Travel = 3,
    Recovery = 4,
    MatchOver = 5,
}

public enum Outcome : byte
{
    None = 0,
    Hit = 1,
    BracedHit = 2,
    Read = 3,
    Whiff = 4,
    Foul = 5,
    FeintBeatsBrace = 6,
    Stall = 7,
}

/// <summary>
/// One match: two hands, alternating attacker, three chances each. A chance is
/// spent by whoever loses the exchange — the defender for a landed slap, the
/// defender for a foul, the attacker for a thirty-second stall. Inputs are
/// relative: ATTACK_* come from whoever is attacking, BRACE/WITHDRAW from the
/// defender. The resolver is analytical, so the rig below it never decides.
/// </summary>
public sealed class Sim
{
    public int Tick;
    public Phase Phase = Phase.Idle;
    public int Chances0 = Tuning.StartChances, Chances1 = Tuning.StartChances;
    public int RoundIndex;
    public int Attacker;
    public int RoundStartTick;

    public int WindupStartTick = -1;
    public int CommitTick = -1;
    public int ChargeTicks;
    public int ContactTickVal = -1;
    public int ResolvedTick = -1;
    public int DefenderWithdrawTick = -1;
    public int DefenderReleaseTick = -1;
    public bool DefenderBraced;
    public bool BraceHeld;
    public int BraceReleaseTick = -1;
    public bool BracedAtCommit;
    public bool BracedAtContact;
    public int PhaseUntilTick = -1;
    public int MatchWinner = -1;
    public Outcome LastOutcome = Outcome.None;

    public readonly List<string> Log = new();

    public Hand HandA = Hand.AtRest();
    public Hand HandB = Hand.AtRest();

    bool swapRoles = true;

    public int Defender => 1 - Attacker;
    public bool Running => Phase != Phase.MatchOver;

    public void Apply(InputAction action)
    {
        if (Phase == Phase.MatchOver) return;

        switch (action)
        {
            case InputAction.AttackDown:
                if (Phase == Phase.Idle) { Phase = Phase.Windup; WindupStartTick = Tick; }
                break;

            case InputAction.AttackUp:
                if (Phase != Phase.Windup) break;
                var held = Tick - WindupStartTick;
                if (held < Tuning.MinWindupTicks)
                {
                    // Feint: no commit. It beats a brace, because a braced hand cannot move.
                    Score(DefenderBraced ? Outcome.FeintBeatsBrace : Outcome.None,
                          defenderLoss: DefenderBraced ? 1 : 0,
                          recovery: Tuning.RecoveryFeintTicks,
                          swap: true);
                }
                else
                {
                    ChargeTicks = Math.Min(held, Tuning.MaxChargeTicks);
                    CommitTick = Tick;
                    ContactTickVal = Tuning.ContactTick(CommitTick, ChargeTicks);
                    BracedAtCommit = DefenderBraced;
                    Phase = Phase.Release;
                }
                break;

            case InputAction.BraceDown:
                // The guard is live until contact: raise it on the wrist snap and the
                // palm meets a braced hand, exactly as the player expects.
                if (Phase is Phase.Idle or Phase.Windup or Phase.Release or Phase.Travel)
                {
                    DefenderBraced = true;
                    BraceHeld = true;
                    BraceReleaseTick = -1;
                }
                break;

            case InputAction.BraceUp:
                // A released guard lingers: players tap the block key, and a two-frame
                // tap should still stop a palm that is already on its way.
                if (!BraceHeld) break;
                BraceHeld = false;
                BraceReleaseTick = Tick + Tuning.BraceLingerTicks;
                break;

            case InputAction.Withdraw:
                if (Phase is not (Phase.Windup or Phase.Release or Phase.Travel)) break;
                if (DefenderWithdrawTick >= 0) break;
                if (CommitTick < 0)
                {
                    // Pressed before the commit: a flinch. The flincher spends a chance.
                    Score(Outcome.Foul, defenderLoss: 1, recovery: Tuning.RecoverySlapTicks, swap: true);
                }
                else
                {
                    DefenderWithdrawTick = Tick;
                    DefenderReleaseTick = Tick + Tuning.WithdrawClearTicks;
                }
                break;
        }
    }

    public void Step(IReadOnlyList<InputAction> inputs)
    {
        if (Phase == Phase.MatchOver) { Tick++; return; }

        for (var i = 0; i < inputs.Count; i++) Apply(inputs[i]);
        if (DefenderBraced && !BraceHeld && BraceReleaseTick >= 0 && Tick >= BraceReleaseTick)
        {
            DefenderBraced = false;
            BraceReleaseTick = -1;
        }
        DriveRig();

        if (Phase is Phase.Idle or Phase.Windup && Tick - RoundStartTick >= Tuning.RoundClockTicks)
        {
            // Thirty seconds without a swing: the attacker forfeits the chance.
            Score(Outcome.Stall, defenderLoss: 0, recovery: Tuning.RecoverySlapTicks,
                  swap: true, attackerLoss: 1);
        }
        else if (Phase == Phase.Release && Tick >= CommitTick + Tuning.ReleaseLagTicks)
        {
            Phase = Phase.Travel;
        }
        else if (Phase == Phase.Travel && Tick >= ContactTickVal)
        {
            ResolveContact();
        }
        else if (Phase == Phase.Recovery && Tick >= PhaseUntilTick)
        {
            EndRound();
        }

        Tick++;
    }

    void ResolveContact()
    {
        var cleared = DefenderWithdrawTick >= 0 && DefenderReleaseTick <= ContactTickVal;
        if (cleared)
        {
            // A legal read costs nothing. A withdrawal inside the reaction floor
            // is too fast to count, and the palm still lands.
            var latency = DefenderWithdrawTick - CommitTick;
            var legal = latency >= Tuning.ReactionFloorTicks;
            Score(legal ? Outcome.Read : Outcome.Whiff,
                  defenderLoss: legal ? 0 : 1,
                  recovery: Tuning.RecoverySlapTicks, swap: true);
            return;
        }

        // A guard counts if it is up when the palm lands, not only if it happened to
        // be up at the commit. That is what makes blocking fair.
        var guardSolid = DefenderBraced;
        BracedAtContact = guardSolid;
        var loaded = ChargeTicks >= Tuning.MaxChargeTicks - 2;
        var loss = guardSolid ? 1 : loaded ? 2 : 1;
        Score(guardSolid ? Outcome.BracedHit : Outcome.Hit,
              defenderLoss: loss, recovery: Tuning.HitStopTicks + Tuning.RecoverySlapTicks, swap: true);
    }

    void Score(Outcome outcome, int defenderLoss, int recovery, bool swap, int attackerLoss = 0)
    {
        LastOutcome = outcome;
        ResolvedTick = Tick;
        if (Defender == 0) Chances0 -= defenderLoss; else Chances1 -= defenderLoss;
        if (Attacker == 0) Chances0 -= attackerLoss; else Chances1 -= attackerLoss;
        Chances0 = Math.Max(0, Chances0);
        Chances1 = Math.Max(0, Chances1);
        swapRoles = swap;

        Log.Add($"t{Tick} r{RoundIndex} {outcome} atk{Attacker} {Chances0}:{Chances1}");

        if (Chances0 <= 0) { MatchWinner = 1; Phase = Phase.MatchOver; return; }
        if (Chances1 <= 0) { MatchWinner = 0; Phase = Phase.MatchOver; return; }

        Phase = Phase.Recovery;
        PhaseUntilTick = Tick + recovery;
    }

    void EndRound()
    {
        if (swapRoles) Attacker = 1 - Attacker;
        swapRoles = true;
        RoundIndex++;
        RoundStartTick = Tick;
        WindupStartTick = -1;
        CommitTick = -1;
        ContactTickVal = -1;
        ResolvedTick = -1;
        DefenderWithdrawTick = -1;
        DefenderReleaseTick = -1;
        DefenderBraced = false;
        BraceHeld = false;
        BraceReleaseTick = -1;
        BracedAtCommit = false;
        BracedAtContact = false;
        ChargeTicks = 0;
        LastOutcome = Outcome.None;
        Phase = Phase.Idle;
    }

    void DriveRig()
    {
        var (a0, a1, a2) = AttackerPose();
        var (d0, d1, d2) = DefenderPose();
        if (Attacker == 0)
        {
            HandA.Drive(a0, a1, a2);
            HandB.Drive(d0, d1, d2);
        }
        else
        {
            HandB.Drive(a0, a1, a2);
            HandA.Drive(d0, d1, d2);
        }
    }

    (Fx, Fx, Fx) AttackerPose()
    {
        var p = Phase switch
        {
            Phase.Windup => (550, 350, -300),
            Phase.Release => (850, 150, 550),
            Phase.Travel => (1050, 50, 750),
            Phase.Recovery => LastOutcome is Outcome.Hit or Outcome.BracedHit
                ? (1100, 40, 700)
                : (300, 200, 100),
            _ => (50, 100, 20),
        };
        return (Fx.FromMilli(p.Item1), Fx.FromMilli(p.Item2), Fx.FromMilli(p.Item3));
    }

    (Fx, Fx, Fx) DefenderPose()
    {
        var p = DefenderBraced ? (300, 420, -120) : (50, 100, 20);
        return (Fx.FromMilli(p.Item1), Fx.FromMilli(p.Item2), Fx.FromMilli(p.Item3));
    }

    /// <summary>FNV-1a 64 over the quantised state. Must match the TS implementation.</summary>
    public ulong Hash()
    {
        Span<long> values = stackalloc long[12];
        values[0] = Tick;
        values[1] = (long)Phase;
        values[2] = Chances0;
        values[3] = Chances1;
        values[4] = Attacker;
        values[5] = RoundIndex;
        values[6] = HandA.A0.Raw; values[7] = HandA.A1.Raw; values[8] = HandA.A2.Raw;
        values[9] = HandB.A0.Raw; values[10] = HandB.A1.Raw; values[11] = HandB.A2.Raw;

        ulong h = 14695981039346656037UL;
        foreach (var v in values)
        {
            for (var shift = 56; shift >= 0; shift -= 8)
            {
                h ^= (byte)(v >> shift);
                h *= 1099511628211UL;
            }
        }
        return h;
    }
}
