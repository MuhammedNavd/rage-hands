import { useEffect, useState } from 'react';
import { setMuted, unlockAudio } from './audio/sfx';
import type { AiProfile } from './game/ai';
import { DEFAULT_HAND, DEFAULT_HAND_TWO, PROFILE_HANDS, isKnownHand } from './game/hands';
import HandSelect from './ui/HandSelect';
import Lobby from './ui/Lobby';
import Match, { type MatchConfig } from './ui/Match';
import Rules from './ui/Rules';
import Title from './ui/Title';

type Screen = 'title' | 'rules' | 'lobby' | 'hands' | 'match';
type Mode = 'solo' | 'local' | 'online';

const readSound = (): boolean => {
  try { return localStorage.getItem('redhands.sound') !== 'off'; } catch { return true; }
};

const readHand = (key: string, fallback: string): string => {
  try {
    const value = localStorage.getItem(key);
    return isKnownHand(value) ? value : fallback;
  } catch {
    return fallback;
  }
};

const remember = (key: string, value: string): void => {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
};

export default function App() {
  const [screen, setScreen] = useState<Screen>('title');
  const [mode, setMode] = useState<Mode>('solo');
  const [profile, setProfile] = useState<AiProfile>('mirror');
  const [room, setRoom] = useState<string | undefined>(undefined);
  const [seat, setSeat] = useState(0);
  const [sound, setSound] = useState(readSound);
  const [runKey, setRunKey] = useState(0);
  const [hand, setHand] = useState(() => readHand('redhands.hand', DEFAULT_HAND));
  const [hand2, setHand2] = useState(() => readHand('redhands.hand2', DEFAULT_HAND_TWO));
  const [pending, setPending] = useState<{ mode: Mode; profile: AiProfile; online: boolean }>({
    mode: 'solo', profile: 'mirror', online: false,
  });

  useEffect(() => {
    setMuted(!sound);
    try { localStorage.setItem('redhands.sound', sound ? 'on' : 'off'); } catch { /* private mode */ }
  }, [sound]);

  const chooseHands = (nextMode: Mode, nextProfile: AiProfile, online: boolean) => {
    unlockAudio();
    setPending({ mode: nextMode, profile: nextProfile, online });
    setScreen('hands');
  };

  const confirmHands = (p1: string, p2: string) => {
    setHand(p1);
    setHand2(p2);
    remember('redhands.hand', p1);
    remember('redhands.hand2', p2);
    if (pending.online) {
      setMode('online');
      setScreen('lobby');
      return;
    }
    setMode(pending.mode);
    setProfile(pending.profile);
    setRoom(undefined);
    setRunKey((k) => k + 1);
    setScreen('match');
  };

  const startOnline = (code: string, seatIndex: number) => {
    unlockAudio();
    setMode('online');
    setRoom(code);
    setSeat(seatIndex);
    setRunKey((k) => k + 1);
    setScreen('match');
  };

  const toTitle = () => setScreen('title');

  let body;
  if (screen === 'rules') {
    body = <Rules onBack={() => setScreen('title')} />;
  } else if (screen === 'lobby') {
    body = <Lobby onStart={startOnline} onBack={() => setScreen('hands')} />;
  } else if (screen === 'hands') {
    body = (
      <HandSelect
        mode={pending.mode}
        profile={pending.profile}
        hand={hand}
        hand2={hand2}
        online={pending.online}
        onConfirm={confirmHands}
        onBack={toTitle}
      />
    );
  } else if (screen === 'match') {
    const opponentHand = mode === 'solo' ? (PROFILE_HANDS[profile] ?? hand2) : hand2;
    const config: MatchConfig = {
      mode,
      profile,
      room,
      seat,
      hands: mode === 'online'
        ? (seat === 0 ? [hand, DEFAULT_HAND_TWO] : [DEFAULT_HAND_TWO, hand])
        : [hand, opponentHand],
    };
    body = <Match key={runKey} config={config} onExit={toTitle} />;
  } else {
    body = (
      <Title
        onSolo={(next) => chooseHands('solo', next, false)}
        onLocal={() => chooseHands('local', profile, false)}
        onOnline={() => chooseHands('online', profile, true)}
        onRules={() => setScreen('rules')}
        sound={sound}
        onSound={setSound}
        hand={hand}
      />
    );
  }

  return (
    <>
      {body}
      <div className="grain" aria-hidden />
    </>
  );
}
