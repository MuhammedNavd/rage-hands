namespace RedHands.Game;

/// <summary>
/// One hand as three joints (shoulder, elbow, wrist) driven by damped springs
/// toward a pose target. Deliberately tiny for M0: it exists to prove the rig is
/// deterministic across runtimes, not to be the final 26-bone hand.
/// </summary>
public struct Hand
{
    public static readonly Fx Dt = Fx.Ratio(1, Tuning.SimHz);
    static readonly Fx Stiffness = Fx.From(2400);
    static readonly Fx Damping = Fx.From(38);

    public Fx A0, A1, A2;   // angles, radians
    public Fx V0, V1, V2;   // angular velocity

    public void Drive(Fx t0, Fx t1, Fx t2)
    {
        Spring(ref A0, ref V0, t0);
        Spring(ref A1, ref V1, t1);
        Spring(ref A2, ref V2, t2);
    }

    static void Spring(ref Fx angle, ref Fx velocity, Fx target)
    {
        var accel = Stiffness * (target - angle) - Damping * velocity;
        velocity += Dt * accel;
        angle += Dt * velocity;
    }

    public static Hand AtRest() => new()
    {
        A0 = Fx.FromMilli(50), A1 = Fx.FromMilli(100), A2 = Fx.FromMilli(20),
    };
}
