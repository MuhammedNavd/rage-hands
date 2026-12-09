using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.FileProviders;
using RedHands.Api;
using RedHands.Game;

var builder = WebApplication.CreateBuilder(args);
if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("ASPNETCORE_URLS")))
{
    builder.WebHost.UseUrls("http://127.0.0.1:5099");
}

builder.Services.AddSingleton<ResultsStore>();
builder.Services.AddCors(options => options.AddPolicy("web", policy =>
{
    var origins = (Environment.GetEnvironmentVariable("CORS_ORIGINS")
        ?? "http://127.0.0.1:5173,http://localhost:5173")
        .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod();
}));

var app = builder.Build();
var results = app.Services.GetRequiredService<ResultsStore>();
MatchSink.Store = results;

var rooms = new ConcurrentDictionary<string, Room>(StringComparer.OrdinalIgnoreCase);
app.Lifetime.ApplicationStarted.Register(() =>
{
    _ = Task.Run(() => results.RunAsync(app.Lifetime.ApplicationStopping));
    _ = Task.Run(async () =>
    {
        // Reap abandoned tables so a long-lived container does not leak rooms.
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        while (await timer.WaitForNextTickAsync())
        {
            foreach (var (code, room) in rooms)
            {
                var idle = DateTime.UtcNow - room.LastActivityUtc;
                if (idle > TimeSpan.FromMinutes(20) && !room.Started)
                {
                    if (rooms.TryRemove(code, out var dead)) await dead.DisposeAsync();
                }
            }
        }
    });
});

app.UseCors("web");

var webDist = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "web", "dist"));
if (Directory.Exists(webDist))
{
    var files = new PhysicalFileProvider(webDist);
    app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = files });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = files });
}

app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20) });

app.MapGet("/api/health", () => Results.Ok(new
{
    ok = true,
    rooms = rooms.Count,
    simHz = Room.SimHz,
    results = results.Enabled ? "neon" : "memory",
}));

app.MapPost("/api/rooms", () =>
{
    // Guard the in-memory table: a script could otherwise open rooms forever.
    if (rooms.Count >= 400) return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
    string code;
    do { code = NewCode(); } while (!rooms.TryAdd(code, new Room(code)));
    return Results.Ok(new { code });
});

app.MapGet("/api/rooms/{code}", (string code) =>
{
    if (!rooms.TryGetValue(code, out var room)) return Results.NotFound(new { error = "no-room" });
    return Results.Ok(new { code = room.Code, full = room.Started, tick = room.Sim.Tick });
});

app.MapPost("/api/rooms/{code}/join", (string code) =>
{
    if (!rooms.TryGetValue(code, out var room)) return Results.NotFound(new { error = "no-room" });
    if (room.Started) return Results.Conflict(new { error = "full" });
    room.Touch();
    return Results.Ok(new { code = room.Code, seat = 1 });
});

app.MapGet("/api/leaderboard", async (int? limit, CancellationToken ct) =>
{
    var rows = await results.RecentAsync(Math.Clamp(limit ?? 12, 1, 50), ct);
    return Results.Ok(new { source = results.Enabled ? "neon" : "memory", rows = rows ?? Array.Empty<object>() });
});

app.Map("/api/rooms/{code}/socket", async (HttpContext context, string code) =>
{
    if (!context.WebSockets.IsWebSocketRequest)
    {
        context.Response.StatusCode = StatusCodes.Status400BadRequest;
        return;
    }
    if (!rooms.TryGetValue(code, out var room))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }

    using var socket = await context.WebSockets.AcceptWebSocketAsync();
    var player = new Player { Socket = socket, Seat = -1, Name = "Player" };
    var seat = room.Claim(player);
    if (seat < 0)
    {
        await player.SendAsync("""{"t":"error","message":"That room is already full."}""", CancellationToken.None);
        await socket.CloseAsync(WebSocketCloseStatus.PolicyViolation, "full", CancellationToken.None);
        return;
    }
    player.Seat = seat;

    room.Start();
    await player.SendAsync(JsonSerializer.Serialize(new
    {
        t = "welcome",
        seat,
        code = room.Code,
        started = room.Started,
        state = room.StateOf(room.Sim),
        hands = room.Hands,
    }, WireJson.Options), context.RequestAborted);

    await room.BroadcastAsync(new { t = "peer", joined = room.Started }, context.RequestAborted);
    await room.BroadcastStateAsync(context.RequestAborted);

    var buffer = new byte[2048];
    try
    {
        while (socket.State == WebSocketState.Open && !context.RequestAborted.IsCancellationRequested)
        {
            var received = await socket.ReceiveAsync(buffer, context.RequestAborted);
            if (received.MessageType == WebSocketMessageType.Close) break;
            if (received.Count == 0) continue;

            using var doc = JsonDocument.Parse(Encoding.UTF8.GetString(buffer, 0, received.Count));
            var root = doc.RootElement;
            if (!root.TryGetProperty("t", out var type)) continue;

            switch (type.GetString())
            {
                case "input":
                {
                    var action = (InputAction)root.GetProperty("a").GetInt32();
                    var tick = root.TryGetProperty("tick", out var t) ? t.GetInt32() : room.Sim.Tick;
                    if (action is >= InputAction.AttackDown and <= InputAction.Withdraw) room.Enqueue(action, tick);
                    break;
                }
                case "hand":
                {
                    var hand = root.TryGetProperty("hand", out var h) ? h.GetString() : null;
                    if (hand != null && room.SetHand(seat, hand))
                    {
                        await room.BroadcastAsync(new { t = "hands", hands = room.Hands }, context.RequestAborted);
                    }
                    break;
                }
                case "rematch":
                    room.VoteRematch(seat);
                    break;
            }
        }
    }
    catch (OperationCanceledException) { /* the tab closed */ }
    catch (WebSocketException) { /* the wire dropped */ }
    catch (JsonException) { /* malformed frame */ }
    finally
    {
        room.Release(seat);
        await room.BroadcastAsync(new { t = "peer", joined = false }, CancellationToken.None);
    }
});

app.Run();

static string NewCode()
{
    const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    Span<char> chars = stackalloc char[4];
    for (var i = 0; i < chars.Length; i++) chars[i] = alphabet[Random.Shared.Next(alphabet.Length)];
    return new string(chars);
}

public static class MatchSink
{
    public static ResultsStore? Store { get; set; }
    public static void Enqueue(MatchResult result) => Store?.Enqueue(result);
}

public static class WireJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);
}
