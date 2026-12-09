namespace RedHands.Game;

public sealed record ScriptStep(int Tick, InputAction Action);

public sealed record Scenario(string Id, int Ticks, IReadOnlyList<ScriptStep> Steps);

/// <summary>
/// The M0 golden scripts. These are the contract between the C# and TS sims:
/// both must produce the same per-120-tick hashes and the same outcome log.
/// </summary>
public static class Scripts
{
    static int At(int ms) => Tuning.Ticks(ms);

    // Commit at tick 72 (600 ms), charge 72, travel 14, contact at 104.
    const int S3Commit = 72;

    public static IReadOnlyList<Scenario> All()
    {
        return new List<Scenario>
        {
            new("A-honest-slap", 180, new ScriptStep[]
            {
                new(0, InputAction.AttackDown),
                new(At(400), InputAction.AttackUp),
            }),

            new("B-flinch-foul", 180, new ScriptStep[]
            {
                new(0, InputAction.AttackDown),
                new(At(100), InputAction.Withdraw),
                new(At(400), InputAction.AttackUp),
            }),

            new("C-legal-read-whiff", 240, new ScriptStep[]
            {
                new(0, InputAction.AttackDown),
                new(S3Commit, InputAction.AttackUp),
                new(S3Commit + 20, InputAction.Withdraw),   // 167 ms after the commit
            }),

            new("D-brace-halves-loaded", 240, new ScriptStep[]
            {
                new(0, InputAction.AttackDown),
                new(At(100), InputAction.BraceDown),
                new(At(800), InputAction.AttackUp),          // charge caps at 74
            }),

            new("E-loaded-vs-stay", 240, new ScriptStep[]
            {
                new(0, InputAction.AttackDown),
                new(At(800), InputAction.AttackUp),
                new(At(900), InputAction.BraceUp),
            }),

            new("F-feint-beats-brace", 180, new ScriptStep[]
            {
                new(0, InputAction.AttackDown),
                new(At(100), InputAction.BraceDown),
                new(At(100), InputAction.AttackUp),          // 12 ticks: below the 22-tick floor
            }),

            new("G-stall", 3800, Array.Empty<ScriptStep>()),

            new("H-long-run", 1200, new ScriptStep[]
            {
                new(0, InputAction.AttackDown), new(At(300), InputAction.AttackUp),
                new(At(500), InputAction.AttackDown), new(At(900), InputAction.AttackUp),
                new(At(1100), InputAction.AttackDown), new(At(1200), InputAction.Withdraw),
                new(At(1400), InputAction.AttackUp),
                new(At(1600), InputAction.AttackDown), new(At(1700), InputAction.BraceDown),
                new(At(2000), InputAction.AttackUp),
                new(At(2400), InputAction.AttackDown), new(At(2700), InputAction.AttackUp),
                new(At(3000), InputAction.AttackDown), new(At(3100), InputAction.AttackUp),
                new(At(3500), InputAction.AttackDown), new(At(3900), InputAction.AttackUp),
                new(At(4300), InputAction.AttackDown), new(At(4500), InputAction.BraceUp),
                new(At(4700), InputAction.AttackUp),
            }),
        };
    }

    public static Sim Run(Scenario scenario)
    {
        var sim = new Sim();
        var byTick = new Dictionary<int, List<InputAction>>();
        foreach (var step in scenario.Steps)
        {
            if (!byTick.TryGetValue(step.Tick, out var list)) byTick[step.Tick] = list = new List<InputAction>();
            list.Add(step.Action);
        }

        for (var t = 0; t < scenario.Ticks; t++)
        {
            var inputs = byTick.TryGetValue(t, out var actions) ? actions : (IReadOnlyList<InputAction>)Array.Empty<InputAction>();
            sim.Step(inputs);
        }
        return sim;
    }
}
