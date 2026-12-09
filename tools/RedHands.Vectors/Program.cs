using System.Text;
using RedHands.Game;

// Prints the golden-vector JSON. web/src/sim/vectors.ts must print byte-identical
// output; scripts/check-determinism.sh diffs the two.

var sb = new StringBuilder();
sb.Append("{\n  \"simHz\": ").Append(Tuning.SimHz).Append(",\n  \"scenarios\": [");

var scenarios = Scripts.All();
for (var i = 0; i < scenarios.Count; i++)
{
    var scenario = scenarios[i];
    var byTick = scenario.Steps
        .GroupBy(s => s.Tick)
        .ToDictionary(g => g.Key, g => (IReadOnlyList<InputAction>)g.Select(s => s.Action).ToList());

    var sim = new Sim();
    var hashes = new List<string>();
    for (var t = 0; t < scenario.Ticks; t++)
    {
        sim.Step(byTick.TryGetValue(t, out var acts) ? acts : Array.Empty<InputAction>());
        if ((t + 1) % 120 == 0) hashes.Add(sim.Hash().ToString("x16"));
    }

    sb.Append("\n    {");
    sb.Append("\"id\": \"").Append(scenario.Id).Append("\", ");
    sb.Append("\"hashes\": [").Append(string.Join(", ", hashes.Select(h => $"\"{h}\""))).Append("], ");
    sb.Append("\"chances\": [").Append(sim.Chances0).Append(", ").Append(sim.Chances1).Append("], ");
    sb.Append("\"winner\": ").Append(sim.MatchWinner).Append(", ");
    sb.Append("\"log\": [").Append(string.Join(", ", sim.Log.Select(l => $"\"{l}\""))).Append("]");
    sb.Append('}');
    if (i < scenarios.Count - 1) sb.Append(',');
}

sb.Append("\n  ]\n}");
Console.WriteLine(sb.ToString());
