using System.Diagnostics;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using RedHands.Game;

namespace RedHands.Api;

public sealed class Player
{
    public required WebSocket Socket { get; init; }
    public int Seat { get; set; }
    public string Name { get; init; } = "Player";
    public SemaphoreSlim SendGate { get; } = new(1, 1);

    public async Task SendAsync(string json, CancellationToken ct)
    {
        if (Socket.State != WebSocketState.Open) return;
        var bytes = Encoding.UTF8.GetBytes(json);
        await SendGate.WaitAsync(ct);
        try
        {
            await Socket.SendAsync(bytes, WebSocketMessageType.Text, true, ct);
        }
        catch (Exception) { /* the socket died between the check and the send */ }
        finally { SendGate.Release(); }
    }
}

/// <summary>
/// One duel table. The loop is the only writer to <see cref="Sim"/>: inputs
/// arrive as (tick, action) pairs, get folded into the next step, and every
/// client renders the same authoritative state. There is no client-side
/// resolution and therefore nothing to desync.
/// </summary>
public sealed class Room : IAsyncDisposable
{
    public const int SimHz = 120;
    private const double StepMs = 1000.0 / SimHz;
    private const int BroadcastEveryTicks = 6;   // ~20 Hz state stream
    private const int MaxCatchUpSteps = 6;

    private readonly object _gate = new();
    private readonly List<(int Tick, InputAction Action)> _inputs = new();
    private readonly HashSet<int> _rematchVotes = new();
    private readonly CancellationTokenSource _cts = new();
    private Task? _loop;
    private bool _recorded;

    public string Code { get; }
    public DateTime CreatedUtc { get; } = DateTime.UtcNow;
    public DateTime LastActivityUtc { get; private set; } = DateTime.UtcNow;

    public void Touch() => LastActivityUtc = DateTime.UtcNow;
    public Sim Sim { get; private set; } = new();
    public Player?[] Seats { get; } = new Player?[2];

    /// <summary>Cosmetic hand ids by seat. Never read by the simulation.</summary>
    public string[] Hands { get; } = { "classic", "classic" };

    public bool Started => Seats[0] != null && Seats[1] != null;

    public Room(string code) => Code = code;

    /// <summary>Returns the seat index, or -1 when the table is full.</summary>
    public int Claim(Player player)
    {
        lock (_gate)
        {
            var free = Array.IndexOf(Seats, null);
            if (free < 0) return -1;
            Seats[free] = player;
            LastActivityUtc = DateTime.UtcNow;
            return free;
        }
    }

    public Player? Release(int seat)
    {
        lock (_gate)
        {
            var player = Seats[seat];
            Seats[seat] = null;
            _rematchVotes.Remove(seat);
            LastActivityUtc = DateTime.UtcNow;
            return player;
        }
    }

    public void Enqueue(InputAction action, int tick)
    {
        lock (_gate)
        {
            // A client may run a few ticks ahead of the server; anything wilder
            // than ~250 ms either way is a bug or a cheat and is dropped.
            if (tick < Sim.Tick - 30 || tick > Sim.Tick + 30) return;
            _inputs.Add((Math.Max(tick, Sim.Tick), action));
            LastActivityUtc = DateTime.UtcNow;
        }
    }

    /// <summary>Seat-scoped appearance update. Ids are sanitised to [a-z0-9-].</summary>
    public bool SetHand(int seat, string hand)
    {
        var clean = new string(hand.ToLowerInvariant()
            .Where(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '-').ToArray());
        if (clean.Length is 0 or > 24) return false;
        lock (_gate) Hands[seat] = clean;
        return true;
    }

    public void VoteRematch(int seat)
    {
        lock (_gate)
        {
            if (Sim.MatchWinner < 0) return;
            _rematchVotes.Add(seat);
            if (_rematchVotes.Count < 2) return;
            _rematchVotes.Clear();
            Sim = new Sim();
            _inputs.Clear();
            _recorded = false;
        }
        _ = BroadcastStateAsync(CancellationToken.None);
    }

    public void Start()
    {
        _loop ??= Task.Run(() => RunAsync(_cts.Token));
    }

    private async Task RunAsync(CancellationToken ct)
    {
        var clock = Stopwatch.StartNew();
        long produced = 0;
        while (!ct.IsCancellationRequested)
        {
            // Catch-up scheduling: if the host timer is coarse we simply run the
            // ticks that are due, so wall-clock time and simulation time agree.
            var due = (long)Math.Floor(clock.Elapsed.TotalMilliseconds / StepMs);
            var steps = 0;
            while (produced < due && steps < MaxCatchUpSteps)
            {
                await StepAsync(ct);
                produced++;
                steps++;
            }
            if (produced < due) produced = due;

            try { await Task.Delay(2, ct); }
            catch (OperationCanceledException) { break; }
        }
    }

    private async Task StepAsync(CancellationToken ct)
    {
        InputAction[] due;
        bool reset;
        lock (_gate)
        {
            due = _inputs.Where(i => i.Tick <= Sim.Tick).Select(i => i.Action).Take(8).ToArray();
            if (due.Length > 0) _inputs.RemoveAll(i => i.Tick <= Sim.Tick);
            reset = _recorded && Sim.MatchWinner >= 0;
        }

        if (reset) return;

        var before = Sim.LastOutcome;
        var beforeMarks = Sim.Chances0 + Sim.Chances1;
        Sim.Step(due);

        var resolved = (Sim.LastOutcome != before && Sim.LastOutcome != Outcome.None)
            || Sim.Chances0 + Sim.Chances1 != beforeMarks;
        if (resolved)
        {
            await BroadcastAsync(new
            {
                t = "resolve",
                outcome = (int)Sim.LastOutcome,
                chances0 = Sim.Chances0,
                chances1 = Sim.Chances1,
                tick = Sim.Tick,
            }, ct);
        }

        if (Sim.MatchWinner >= 0 && !_recorded)
        {
            _recorded = true;
            MatchSink.Enqueue(new MatchResult(Code, Sim.MatchWinner, Sim.Chances0, Sim.Chances1, Sim.RoundIndex + 1, Sim.Tick));
        }

        if (Sim.Tick % BroadcastEveryTicks == 0 || resolved)
        {
            await BroadcastStateAsync(ct);
        }
    }

    public Task BroadcastStateAsync(CancellationToken ct) => BroadcastAsync(new
    {
        t = "state",
        state = StateOf(Sim),
    }, ct);

    public async Task BroadcastAsync(object message, CancellationToken ct)
    {
        var json = JsonSerializer.Serialize(message, WireJson.Options);
        foreach (var player in Seats)
        {
            if (player != null) await player.SendAsync(json, ct);
        }
    }

    /// <summary>Wire shape shared with web/src/sim/snapshot.ts.</summary>
    public object StateOf(Sim sim) => new
    {
        tick = sim.Tick,
        phase = (int)sim.Phase,
        chances0 = sim.Chances0,
        chances1 = sim.Chances1,
        hands = Hands,
        roundIndex = sim.RoundIndex,
        attacker = sim.Attacker,
        roundStartTick = sim.RoundStartTick,
        windupStartTick = sim.WindupStartTick,
        commitTick = sim.CommitTick,
        chargeTicks = sim.ChargeTicks,
        contactTickVal = sim.ContactTickVal,
        resolvedTick = sim.ResolvedTick,
        defenderWithdrawTick = sim.DefenderWithdrawTick,
        defenderReleaseTick = sim.DefenderReleaseTick,
        defenderBraced = sim.DefenderBraced,
        bracedAtCommit = sim.BracedAtCommit,
        phaseUntilTick = sim.PhaseUntilTick,
        matchWinner = sim.MatchWinner,
        lastOutcome = (int)sim.LastOutcome,
        a = new[]
        {
            Milli(sim.HandA.A0), Milli(sim.HandA.A1), Milli(sim.HandA.A2),
            Milli(sim.HandB.A0), Milli(sim.HandB.A1), Milli(sim.HandB.A2),
        },
    };

    private static double Milli(Fx value) => Math.Round(value.Raw / 4294967296.0 * 1000);

    public async ValueTask DisposeAsync()
    {
        try { _cts.Cancel(); } catch { /* already disposed */ }
        if (_loop != null)
        {
            try { await _loop.WaitAsync(TimeSpan.FromSeconds(2)); }
            catch { /* the loop is abandoned on shutdown */ }
        }
        _cts.Dispose();
    }
}

public sealed record MatchResult(string RoomCode, int Winner, int Chances0, int Chances1, int Rounds, int DurationTicks);
