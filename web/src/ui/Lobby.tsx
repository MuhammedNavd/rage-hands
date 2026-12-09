import { useEffect, useState } from 'react';

interface Props {
  onStart: (room: string, seat: number) => void;
  onBack: () => void;
}

export default function Lobby({ onStart, onBack }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' } });
      if (!res.ok) throw new Error('The game server is not answering.');
      const body = (await res.json()) as { code: string };
      onStart(body.code, 0);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const join = async () => {
    const cleaned = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (cleaned.length !== 4) { setError('A room code is four characters.'); return; }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleaned)}/join`, { method: 'POST' });
      if (res.status === 404) throw new Error('No room with that code.');
      if (res.status === 409) throw new Error('That room is already full.');
      if (!res.ok) throw new Error(`Could not join (${res.status}).`);
      onStart(cleaned, 1);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  useEffect(() => { setBusy(false); }, []);

  return (
    <div className="page lobby-page">
      <header className="page-head">
        <button className="ghost-btn" onClick={onBack}>← BACK</button>
        <span className="eyebrow">PRIVATE ROOM</span>
      </header>

      <h1 className="page-title">Send four<br />characters.<br /><em>Same table.</em></h1>

      <div className="lobby-grid">
        <section className="lobby-card">
          <span className="panel-label">HOST A DUEL</span>
          <p>Create a room and share the code. You take the first hand and wait in the arena.</p>
          <button className="btn primary wide" onClick={() => void create()} disabled={busy}>
            {busy ? 'CREATING…' : 'CREATE ROOM'}
          </button>
          <span className="hint-line">The room lives on the game server, not in this tab.</span>
        </section>

        <section className="lobby-card">
          <span className="panel-label">JOIN A DUEL</span>
          <p>Type the four characters you were given. You take the second hand.</p>
          <div className="code-input">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
              onKeyDown={(e) => { if (e.key === 'Enter' && code.length === 4) void join(); }}
              placeholder="ABCD"
              maxLength={4}
              spellCheck={false}
              autoComplete="off"
              aria-label="Room code"
              disabled={busy}
            />
            <button className="btn" onClick={() => void join()} disabled={busy || code.length !== 4}>
              JOIN
            </button>
          </div>
          <span className="hint-line">Codes are not case sensitive.</span>
        </section>
      </div>

      {error && (
        <div className="notice">
          <strong>NO CONNECTION</strong>
          <span>{error}</span>
          <span className="notice-sub">
            Online duels need the authoritative server: <code>dotnet run --project src/RedHands.Api</code>.
            Solo and local play work without it.
          </span>
        </div>
      )}

      <div className="lobby-art" aria-hidden>
        <span className="lobby-glyph">ROOM</span>
        <span className="lobby-glyph outline">CODE</span>
      </div>
    </div>
  );
}
