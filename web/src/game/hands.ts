export type HandStyle =
  | 'skin'
  | 'glove'
  | 'bone'
  | 'paw'
  | 'machine'
  | 'wrapped'
  | 'crystal'
  | 'rock'
  | 'undead';

export interface HandSkin {
  id: string;
  name: string;
  tag: string;
  style: HandStyle;
  base: string;
  shade: string;
  edge: string;
  nail: string;
  sleeve: string;
  cuff: string;
  accent: string;
  claw?: 'short' | 'long';
}

/**
 * Cosmetics only: a skin never touches the simulation. Every hand is drawn by
 * the same articulated rig, so choosing a glove cannot change a timing.
 */
export const HAND_SKINS: HandSkin[] = [
  {
    id: 'classic',
    name: 'THE CLASSIC',
    tag: 'Warm skin. Old scars. Nothing to prove.',
    style: 'skin',
    base: '#f0d2b4', shade: '#daae8b', edge: '#8c5a3d', nail: '#fdf4ea',
    sleeve: '#241b1a', cuff: '#3a2b26', accent: '#e0342b',
  },
  {
    id: 'boxer',
    name: 'THE BOXER',
    tag: 'Ten ounces of leather. Zero mercy.',
    style: 'glove',
    base: '#c8232c', shade: '#8e1119', edge: '#4d070c', nail: '#f3e7d6',
    sleeve: '#161314', cuff: '#efe1cd', accent: '#ffd08a',
  },
  {
    id: 'skeleton',
    name: 'THE SKELETON',
    tag: 'Bone dry. Still slaps.',
    style: 'bone',
    base: '#efe9d8', shade: '#cfc6ad', edge: '#8f856f', nail: '#a89c82',
    sleeve: '#241b1a', cuff: '#3a2b26', accent: '#6d6553',
  },
  {
    id: 'cat',
    name: 'THE CAT',
    tag: 'Soft beans. Sharp claws.',
    style: 'paw',
    base: '#e9b877', shade: '#cf9455', edge: '#8c5a3d', nail: '#f6f1e6',
    sleeve: '#2a1c18', cuff: '#4a2c22', accent: '#ef8fa0', claw: 'short',
  },
  {
    id: 'robot',
    name: 'UNIT-7',
    tag: 'Steel knuckles. Cold logic.',
    style: 'machine',
    base: '#8d99a6', shade: '#6c7681', edge: '#3b434c', nail: '#d7e6f2',
    sleeve: '#1b1f24', cuff: '#2c343c', accent: '#6fe3ff',
  },
  {
    id: 'gold',
    name: 'THE TROPHY',
    tag: 'A statue that hits back.',
    style: 'machine',
    base: '#d8b25c', shade: '#b08a35', edge: '#7a5a1c', nail: '#fff0bd',
    sleeve: '#2a2118', cuff: '#6b4f22', accent: '#ffe9a3',
  },
  {
    id: 'zombie',
    name: 'THE ZOMBIE',
    tag: 'Rotten luck for you.',
    style: 'undead',
    base: '#93a86a', shade: '#748a4f', edge: '#4d5c33', nail: '#d9d3b0',
    sleeve: '#1e2220', cuff: '#33402c', accent: '#b33a3a',
  },
  {
    id: 'ninja',
    name: 'THE NINJA',
    tag: 'Wrapped tight. Strikes silent.',
    style: 'wrapped',
    base: '#3a3a42', shade: '#2a2a31', edge: '#14141a', nail: '#d8d2c6',
    sleeve: '#121216', cuff: '#b33a3a', accent: '#c9302c',
  },
  {
    id: 'mummy',
    name: 'THE MUMMY',
    tag: 'Three thousand years of backhand.',
    style: 'wrapped',
    base: '#d9c9a8', shade: '#bda883', edge: '#8a7550', nail: '#efe6cf',
    sleeve: '#2a241c', cuff: '#4b4033', accent: '#7d6b4a',
  },
  {
    id: 'frost',
    name: 'THE FROST',
    tag: 'Cold hand. Colder nerve.',
    style: 'crystal',
    base: '#9fd8e6', shade: '#6fb4c8', edge: '#4a7f92', nail: '#e7fbff',
    sleeve: '#16232a', cuff: '#2c4450', accent: '#d6f7ff',
  },
  {
    id: 'lava',
    name: 'THE LAVA',
    tag: 'Molten knuckles. Handle with care.',
    style: 'rock',
    base: '#3b2b26', shade: '#2a1d19', edge: '#140d0c', nail: '#ffb066',
    sleeve: '#161010', cuff: '#2a1a14', accent: '#ff6a1f',
  },
  {
    id: 'vampire',
    name: 'THE VAMPIRE',
    tag: 'Pale, patient, pointed.',
    style: 'undead',
    base: '#cfc6c8', shade: '#a9a0a4', edge: '#6b5f66', nail: '#7a1220',
    sleeve: '#1a1114', cuff: '#3a1c22', accent: '#a8161a', claw: 'long',
  },
];

export const DEFAULT_HAND = 'classic';
export const DEFAULT_HAND_TWO = 'skeleton';

export const handById = (id: string): HandSkin =>
  HAND_SKINS.find((skin) => skin.id === id) ?? HAND_SKINS[0];

/** Each computer keeps a signature hand so you can read it at a glance. */
export const PROFILE_HANDS: Record<string, string> = {
  bulldog: 'boxer',
  mirror: 'robot',
  gambler: 'vampire',
};

export const isKnownHand = (id: unknown): id is string =>
  typeof id === 'string' && HAND_SKINS.some((skin) => skin.id === id);
