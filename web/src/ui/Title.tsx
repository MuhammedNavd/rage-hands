import { sfx, unlockAudio } from '../audio/sfx';
import type { AiProfile } from '../game/ai';
import { AI_PROFILES } from '../game/ai';
import { handById, type HandSkin } from '../game/hands';

export type Screen = 'title' | 'rules' | 'lobby' | 'hands' | 'solo' | 'local' | 'online';

interface Props {
  onSolo: (profile: AiProfile) => void;
  onLocal: () => void;
  onOnline: () => void;
  onRules: () => void;
  sound: boolean;
  onSound: (value: boolean) => void;
  hand: string;
}

export default function Title({ onSolo, onLocal, onOnline, onRules, sound, onSound, hand }: Props) {
  const go = (fn: () => void) => () => { unlockAudio(); sfx.ui(); fn(); };
  const skin = handById(hand);

  return (
    <div className="title">
      <div className="title-hero">
        <span className="eyebrow">A REAL-TIME SLAP DUEL</span>
        <h1 className="wordmark">
          <span>RAGE</span>
          <span className="outline">HANDS</span>
        </h1>
        <p className="lede">
          Two hands. One table. Three chances each and thirty seconds on the clock. Every swing
          telegraphs, every flinch costs you, and the only thing that saves you is reading the
          moment the hand commits.
        </p>

        <HandArt skin={skin} />

        <div className="hero-foot">
          <span><b>{AI_PROFILES.bulldog.level}</b> to <b>{AI_PROFILES.gambler.level}</b> computer opponents</span>
          <span className="dot" />
          <span>12 hands to choose</span>
          <span className="dot" />
          <span>Private rooms by code</span>
        </div>

        <p className="copyright">© 2026 Naveeduuu. All rights reserved.</p>
      </div>

      <div className="title-panel">
        <div className="panel-label">CHOOSE A DUEL</div>

        <div className="modes">
          <button className="mode primary-mode" onClick={go(() => onSolo('mirror'))}>
            <span className="mode-kicker">SINGLE PLAYER</span>
            <span className="mode-title">THE MIRROR</span>
            <span className="mode-desc">A computer that reads your telegraph. Learn the game here.</span>
            <span className="mode-go">PLAY →</span>
          </button>

          <button className="mode" onClick={go(onLocal)}>
            <span className="mode-kicker">TWO PLAYERS · ONE KEYBOARD</span>
            <span className="mode-title">SPLIT HANDS</span>
            <span className="mode-desc">A / S for player one, J / K for player two. Roles swap every round.</span>
            <span className="mode-go">PLAY →</span>
          </button>

          <button className="mode" onClick={go(onOnline)}>
            <span className="mode-kicker">ONLINE · PRIVATE ROOM</span>
            <span className="mode-title">BY CODE</span>
            <span className="mode-desc">Create a room, send four characters, duel in real time.</span>
            <span className="mode-go">CONNECT →</span>
          </button>
        </div>

        <div className="difficulty">
          <span className="panel-label">COMPUTER DIFFICULTY</span>
          <div className="chips">
            {(Object.keys(AI_PROFILES) as AiProfile[]).map((key) => (
              <button
                key={key}
                className={`chip ${key === 'mirror' ? 'on' : ''}`}
                onClick={go(() => onSolo(key))}
              >
                <b>{AI_PROFILES[key].name}</b>
                <span>{AI_PROFILES[key].level}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="panel-foot">
          <button className="link-btn" onClick={go(onRules)}>HOW TO PLAY</button>
          <button className="link-btn" onClick={() => onSound(!sound)} aria-pressed={sound}>
            SOUND {sound ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </div>
  );
}

function HandArt({ skin }: { skin: HandSkin }) {
  return (
    <div className="hand-art" aria-hidden>
      <svg viewBox="0 0 420 520" role="presentation">
        <defs>
          <linearGradient id="skin" x1="0" y1="0" x2="0.6" y2="1">
            <stop offset="0%" stopColor={skin.base} />
            <stop offset="58%" stopColor={skin.shade} />
            <stop offset="100%" stopColor={skin.edge} />
          </linearGradient>
          <linearGradient id="sleeve" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={skin.sleeve} />
            <stop offset="100%" stopColor="#120e0e" />
          </linearGradient>
        </defs>
        <ellipse cx="210" cy="492" rx="150" ry="18" fill="#000" opacity="0.45" />
        <g className="hand-shape">
          <rect x="148" y="404" width="132" height="132" rx="16" fill="url(#sleeve)" />
          <rect x="148" y="404" width="132" height="9" fill={skin.cuff} opacity="0.7" />
          {skin.style === 'glove' ? (
            <>
              <rect x="86" y="196" width="248" height="240" rx="104" fill="url(#skin)" />
              <rect x="86" y="196" width="248" height="240" rx="104" fill="none" stroke={skin.edge} strokeWidth="5" opacity="0.5" />
              <rect x="148" y="380" width="132" height="44" rx="12" fill={skin.cuff} />
              <path d="M92 330c-34 22-44 66-18 84 21 14 50-2 62-32z" fill={`url(#skin)`} stroke={skin.edge} strokeWidth="3" opacity="0.9" />
              <path d="M176 300c10 60 72 60 84 0" fill="none" stroke={skin.edge} strokeWidth="5" opacity="0.35" />
            </>
          ) : (
            <>
              <rect x="96" y="176" width="46" height="192" rx="23" fill="url(#skin)" />
              <rect x="150" y="140" width="48" height="228" rx="24" fill="url(#skin)" />
              <rect x="206" y="152" width="46" height="216" rx="23" fill="url(#skin)" />
              <rect x="258" y="196" width="42" height="172" rx="21" fill="url(#skin)" />
              <path
                d="M92 300h208a26 26 0 0 1 26 26v54c0 52-40 94-92 94h-76c-52 0-92-42-92-94v-54a26 26 0 0 1 26-26z"
                fill="url(#skin)"
              />
              <path d="M98 320c-32 20-44 58-26 84 13 20 40 23 54 6l32-38z" fill="url(#skin)" />
              <ellipse cx="198" cy="396" rx="64" ry="50" fill={skin.shade} opacity="0.32" />
              {skin.style === 'paw' && (
                <g fill={skin.accent}>
                  <ellipse cx="160" cy="400" rx="20" ry="24" />
                  <ellipse cx="210" cy="412" rx="20" ry="22" />
                  <ellipse cx="250" cy="388" rx="18" ry="22" />
                </g>
              )}
              {skin.style === 'machine' && (
                <g>
                  <circle cx="216" cy="384" r="26" fill={skin.accent} opacity="0.9" />
                  <circle cx="216" cy="384" r="46" fill={skin.accent} opacity="0.16" />
                </g>
              )}
              <g fill="none" stroke={skin.edge} strokeWidth="3" strokeLinecap="round" opacity="0.28">
                <path d="M152 352c16 38 12 74 2 94" />
                <path d="M232 346c13 42 11 74 1 96" />
              </g>
            </>
          )}
        </g>
        <g className="stamp-mark" opacity="0.9">
          <path
            d="M250 268c-14-4-24 6-24 20 0 16 12 28 28 28 18 0 30-14 30-30 0-12-8-20-18-22z"
            fill="#d8342b" opacity="0.28"
          />
          <g fill="#d8342b" opacity="0.55">
            <rect x="238" y="252" width="12" height="42" rx="6" />
            <rect x="256" y="244" width="12" height="52" rx="6" />
            <rect x="274" y="252" width="12" height="44" rx="6" />
            <rect x="292" y="264" width="11" height="34" rx="5" />
          </g>
        </g>
      </svg>
    </div>
  );
}
