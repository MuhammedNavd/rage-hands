import { useState } from 'react';
import { AI_PROFILES, type AiProfile } from '../game/ai';
import {
  DEFAULT_HAND_TWO, HAND_SKINS, PROFILE_HANDS, handById, type HandSkin,
} from '../game/hands';
import type { Mode } from './Match';

interface Props {
  mode: Mode;
  profile: AiProfile;
  hand: string;
  hand2: string;
  online: boolean;
  onConfirm: (hand: string, hand2: string) => void;
  onBack: () => void;
}

export default function HandSelect({ mode, profile, hand, hand2, online, onConfirm, onBack }: Props) {
  const [p1, setP1] = useState(hand);
  const [p2, setP2] = useState(hand2);
  const [picker, setPicker] = useState<0 | 1>(0);

  const aiHand = PROFILE_HANDS[profile] ?? DEFAULT_HAND_TWO;
  const pickingSecond = mode === 'local' && picker === 1;
  const activeId = pickingSecond ? p2 : p1;
  const active = handById(activeId);
  const pick = (id: string) => (pickingSecond ? setP2(id) : setP1(id));

  const who = mode === 'local' ? (pickingSecond ? 'PLAYER TWO' : 'PLAYER ONE') : 'YOUR HAND';
  const versus = mode === 'solo'
    ? `VS ${AI_PROFILES[profile].name} · ${handById(aiHand).name}`
    : online ? 'VS A STRANGER · THEIR HAND ARRIVES WITH THEM'
    : `VS PLAYER TWO · ${handById(p2).name}`;

  return (
    <div className="page hands-page">
      <header className="page-head">
        <button className="ghost-btn" onClick={onBack}>← BACK</button>
        <span className="eyebrow">TWELVE HANDS · ONE TABLE</span>
      </header>

      <h1 className="page-title">Pick the hand<br />you slap <em>with.</em></h1>

      {mode === 'local' ? (
        <div className="picker-tabs" role="tablist" aria-label="Choose a player">
          <button
            className={`picker-tab ${picker === 0 ? 'on' : ''}`}
            onClick={() => setPicker(0)}
            role="tab"
            aria-selected={picker === 0}
          >
            <b>PLAYER ONE</b><span>{handById(p1).name}</span>
          </button>
          <button
            className={`picker-tab ${picker === 1 ? 'on' : ''}`}
            onClick={() => setPicker(1)}
            role="tab"
            aria-selected={picker === 1}
          >
            <b>PLAYER TWO</b><span>{handById(p2).name}</span>
          </button>
        </div>
      ) : (
        <div className="picker-tabs static">
          <span className="picker-tab on"><b>YOUR HAND</b><span>{handById(p1).name}</span></span>
          <span className="picker-tab"><b>{online ? 'THEIR HAND' : 'COMPUTER'}</b><span>{online ? '● ● ●' : handById(aiHand).name}</span></span>
        </div>
      )}

      <div className="hands-layout">
        <aside className="hand-feature">
          <span className="panel-label">{who}</span>
          <div className="hand-big"><HandGlyph skin={active} /></div>
          <h2>{active.name}</h2>
          <p>{active.tag}</p>
          <span className="hand-versus">{versus}</span>
          <button className="btn primary wide" onClick={() => onConfirm(p1, p2)}>
            {online ? 'CONTINUE TO ROOM →' : 'START THE DUEL'}
          </button>
          <span className="hint-line">Every hand uses the same physics. Pick for the look, not the odds.</span>
        </aside>

        <div className="hand-grid" role="list">
          {HAND_SKINS.map((skin) => (
            <button
              key={skin.id}
              role="listitem"
              className={`hand-card ${activeId === skin.id ? 'on' : ''}`}
              onClick={() => pick(skin.id)}
              title={skin.tag}
              aria-pressed={activeId === skin.id}
            >
              <span className="hand-card-art"><HandGlyph skin={skin} /></span>
              <span className="hand-card-name">{skin.name}</span>
              {skin.id === aiHand && mode === 'solo' && <span className="hand-badge">AI</span>}
              {skin.id === p2 && mode === 'local' && <span className="hand-badge p2">P2</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function HandGlyph({ skin }: { skin: HandSkin }) {
  const gradient = `hand-${skin.id}`;
  const claw = skin.claw;

  return (
    <svg viewBox="0 0 100 132" aria-hidden className="hand-glyph">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0.45" y2="1">
          <stop offset="0%" stopColor={skin.base} />
          <stop offset="100%" stopColor={skin.shade} />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="128" rx="28" ry="4" fill="#000" opacity="0.45" />
      <rect x="37" y="112" width="26" height="18" rx="4" fill={skin.sleeve} />
      <rect x="35" y="104" width="30" height="11" rx="3" fill={skin.cuff} />

      {skin.style === 'glove' ? (
        <g>
          <rect x="26" y="22" width="48" height="82" rx="22" fill={`url(#${gradient})`} stroke={skin.edge} strokeWidth="1.6" />
          <rect x="33" y="16" width="34" height="16" rx="8" fill={skin.shade} opacity="0.55" />
          <path d="M28 70c-9 4-12 15-6 20 6 4 13 0 15-8z" fill={skin.base} stroke={skin.edge} strokeWidth="1.2" />
          <path d="M29 92h42" stroke={skin.cuff} strokeWidth="8" />
          <path d="M42 36v52M56 36v52" stroke={skin.edge} strokeWidth="1" opacity="0.3" />
        </g>
      ) : (
        <g>
          {[
            { x: 30, y: 30, w: 8, h: 48 },
            { x: 40, y: 20, w: 9, h: 58 },
            { x: 51, y: 24, w: 9, h: 54 },
            { x: 62, y: 36, w: 8, h: 42 },
          ].map((f) => (
            <g key={f.x}>
              <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={f.w / 2} fill={`url(#${gradient})`} stroke={skin.edge} strokeWidth="1.1" opacity="0.98" />
              {claw && (
                <path
                  d={`M${f.x} ${f.y + 1} L${f.x + f.w / 2} ${f.y - (claw === 'long' ? 10 : 6)} L${f.x + f.w} ${f.y + 1} Z`}
                  fill={skin.nail}
                />
              )}
            </g>
          ))}
          <rect x="28" y="58" width="44" height="52" rx="15" fill={`url(#${gradient})`} stroke={skin.edge} strokeWidth="1.4" />
          <path d="M29 76c-10 5-13 17-7 23 6 5 15-1 18-10z" fill={`url(#${gradient})`} stroke={skin.edge} strokeWidth="1.2" />

          {skin.style === 'paw' && (
            <g fill={skin.accent}>
              <ellipse cx="42" cy="94" rx="5.5" ry="7" />
              <ellipse cx="57" cy="99" rx="5.5" ry="6.5" />
              <ellipse cx="49" cy="84" rx="5" ry="6" />
            </g>
          )}
          {skin.style === 'machine' && (
            <g>
              <circle cx="59" cy="80" r="5" fill={skin.accent} />
              <circle cx="59" cy="80" r="9" fill={skin.accent} opacity="0.2" />
              <path d="M33 70h34M33 96h34" stroke={skin.edge} strokeWidth="1.4" opacity="0.55" />
            </g>
          )}
          {skin.style === 'wrapped' && (
            <g stroke={skin.edge} strokeWidth="2.4" opacity="0.4">
              <path d="M29 74l42-12M29 88l42-12M29 102l42-12" />
            </g>
          )}
          {skin.style === 'bone' && (
            <g fill="none" stroke={skin.edge} strokeWidth="2" opacity="0.4">
              <ellipse cx="49" cy="84" rx="16" ry="14" />
              <circle cx="39" cy="88" r="3" />
              <circle cx="59" cy="88" r="3" />
            </g>
          )}
          {skin.style === 'crystal' && (
            <g>
              <path d="M34 64l18-5 14 18-16 17-16-10z" fill={skin.nail} opacity="0.28" />
              <path d="M34 64l18-5 14 18" fill="none" stroke="#fff" strokeWidth="1.2" opacity="0.5" />
            </g>
          )}
          {skin.style === 'rock' && (
            <path d="M31 92l12-10 8 8 12-14" fill="none" stroke={skin.accent} strokeWidth="2.2" opacity="0.8" />
          )}
          {skin.style === 'undead' && (
            <g stroke={skin.edge} strokeWidth="1.4" opacity="0.5">
              <path d="M42 66v36M50 66v36M58 66v36" />
              <path d="M40 72h5M47 80h5M55 88h5M42 96h5M50 84h5" />
            </g>
          )}
          {skin.style === 'skin' && (
            <g fill="none" stroke={skin.edge} strokeWidth="1.6" opacity="0.28">
              <path d="M42 66c5 12 3 26-1 38" />
              <path d="M58 66c4 14 2 24-1 34" />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
