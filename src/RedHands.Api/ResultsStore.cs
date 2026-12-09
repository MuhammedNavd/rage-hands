using Npgsql;

namespace RedHands.Api;

/// <summary>
/// Optional Neon/Postgres persistence. The duel itself never touches the
/// database — resolution is in memory and synchronous — so a database outage
/// can never stall a match. Results are drained from a queue on a background
/// task and written best-effort.
/// </summary>
public sealed class ResultsStore
{
    private readonly string? _connectionString;
    private readonly ILogger<ResultsStore> _log;
    private readonly Queue<MatchResult> _queue = new();
    private readonly SemaphoreSlim _signal = new(0);

    public ResultsStore(IConfiguration config, ILogger<ResultsStore> log)
    {
        _log = log;
        var raw = config["DATABASE_URL"] ?? config["NEON_DATABASE_URL"];
        _connectionString = string.IsNullOrWhiteSpace(raw) ? null : Normalise(raw);
        Enabled = _connectionString != null;
    }

    public bool Enabled { get; }

    /// <summary>Neon hands out a postgres:// URI; Npgsql wants key=value pairs.</summary>
    private static string Normalise(string raw)
    {
        if (!raw.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
            && !raw.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            return raw;
        }
        var uri = new Uri(raw);
        var user = Uri.UnescapeDataString(uri.UserInfo.Split(':')[0]);
        var pass = uri.UserInfo.Contains(':') ? Uri.UnescapeDataString(uri.UserInfo.Split(':')[1]) : "";
        var database = uri.AbsolutePath.TrimStart('/');
        var port = uri.Port > 0 ? uri.Port : 5432;
        return $"Host={uri.Host};Port={port};Database={database};Username={user};Password={pass};SSL Mode=Require;Trust Server Certificate=true";
    }

    public void Enqueue(MatchResult result)
    {
        if (!Enabled) return;
        lock (_queue) _queue.Enqueue(result);
        _signal.Release();
    }

    public async Task RunAsync(CancellationToken ct)
    {
        if (!Enabled)
        {
            _log.LogInformation("Results persistence disabled (no DATABASE_URL). Matches stay in memory.");
            return;
        }

        await EnsureSchemaAsync(ct);

        while (!ct.IsCancellationRequested)
        {
            try
            {
                await _signal.WaitAsync(TimeSpan.FromSeconds(1), ct);
            }
            catch (OperationCanceledException) { break; }

            MatchResult? next = null;
            lock (_queue) { if (_queue.Count > 0) next = _queue.Dequeue(); }
            if (next == null) continue;

            try
            {
                await using var conn = new NpgsqlConnection(_connectionString);
                await conn.OpenAsync(ct);
                await using var cmd = new NpgsqlCommand(
                    """
                    insert into matches (room_code, winner, chances0, chances1, rounds, duration_ticks)
                    values (@room, @winner, @m0, @m1, @rounds, @ticks)
                    """, conn);
                cmd.Parameters.AddWithValue("room", next.RoomCode);
                cmd.Parameters.AddWithValue("winner", next.Winner);
                cmd.Parameters.AddWithValue("m0", next.Chances0);
                cmd.Parameters.AddWithValue("m1", next.Chances1);
                cmd.Parameters.AddWithValue("rounds", next.Rounds);
                cmd.Parameters.AddWithValue("ticks", next.DurationTicks);
                await cmd.ExecuteNonQueryAsync(ct);
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "Could not persist match {Room}", next.RoomCode);
            }
        }
    }

    private async Task EnsureSchemaAsync(CancellationToken ct)
    {
        for (var attempt = 0; attempt < 3; attempt++)
        {
            try
            {
                await using var conn = new NpgsqlConnection(_connectionString);
                await conn.OpenAsync(ct);
                await using var cmd = new NpgsqlCommand(
                    """
                    create table if not exists matches (
                        id bigserial primary key,
                        room_code text not null,
                        winner int not null,
                        chances0 int not null,
                        chances1 int not null,
                        rounds int not null,
                        duration_ticks int not null,
                        finished_at timestamptz not null default now()
                    );
                    create index if not exists matches_finished_idx on matches (finished_at desc);
                    """, conn);
                await cmd.ExecuteNonQueryAsync(ct);
                _log.LogInformation("Neon schema ready.");
                return;
            }
            catch (Exception ex)
            {
                _log.LogWarning("Schema attempt {Attempt} failed: {Message}", attempt + 1, ex.Message);
                await Task.Delay(1500 * (attempt + 1), ct);
            }
        }
    }

    public async Task<object?> RecentAsync(int limit, CancellationToken ct)
    {
        if (!Enabled) return null;
        try
        {
            await using var conn = new NpgsqlConnection(_connectionString);
            await conn.OpenAsync(ct);
            await using var cmd = new NpgsqlCommand(
                """
                select room_code, winner, chances0, chances1, rounds,
                       to_char(finished_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
                from matches order by finished_at desc limit @limit
                """, conn);
            cmd.Parameters.AddWithValue("limit", limit);
            var rows = new List<object>();
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                rows.Add(new
                {
                    room = reader.GetString(0),
                    winner = reader.GetInt32(1),
                    chances0 = reader.GetInt32(2),
                    chances1 = reader.GetInt32(3),
                    rounds = reader.GetInt32(4),
                    at = reader.GetString(5),
                });
            }
            return rows;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Leaderboard read failed");
            return null;
        }
    }
}
