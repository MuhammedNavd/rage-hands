import { Application, Container, Graphics } from 'pixi.js';
import { toNumber } from '../sim/fx';
import { Outcome, Phase, type Sim } from '../sim/sim';
import { MAX_CHARGE_TICKS, contactTick } from '../sim/tuning';
import { DEFAULT_HAND, DEFAULT_HAND_TWO, handById, type HandSkin } from './hands';

const RED = 0xd8342b;
const BRASS = 0xc8a24a;

const num = (hex: string): number => {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return Number.isFinite(value) ? value : 0xffffff;
};

interface Spark {
  node: Graphics;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
}

/** One hand: sleeve, forearm, palm, four two-segment fingers, a thumb. */
class HandRig {
  readonly root = new Container();
  private readonly fingers: { base: Container; mid: Container }[] = [];
  private readonly mitten: Container | null = null;
  private readonly shadow = new Graphics();
  private readonly glow = new Graphics();
  private readonly pocket: Container;
  private readonly c: Record<'base' | 'shade' | 'edge' | 'nail' | 'sleeve' | 'cuff' | 'accent', number>;
  private disp = { a0: 0, a1: 0, a2: 0 };

  constructor(private readonly seat: number, private readonly skin: HandSkin) {
    this.c = {
      base: num(skin.base),
      shade: num(skin.shade),
      edge: num(skin.edge),
      nail: num(skin.nail),
      sleeve: num(skin.sleeve),
      cuff: num(skin.cuff),
      accent: num(skin.accent),
    };

    this.pocket = new Container();
    this.pocket.addChild(this.shadow, this.glow);

    const sleeve = new Graphics();
    sleeve.roundRect(-300, -64, 150, 128, 26).fill({ color: this.c.sleeve, alpha: 0.97 });
    sleeve.roundRect(-300, -64, 150, 128, 26).stroke({ width: 2, color: 0x000000, alpha: 0.4 });
    sleeve.roundRect(-164, -54, 46, 108, 16).fill({ color: this.c.cuff });
    if (skin.style === 'glove') {
      for (let i = 0; i < 3; i++) {
        sleeve.roundRect(-148 + i * 13, -14, 8, 28, 4).fill({ color: this.c.edge, alpha: 0.3 });
      }
    }
    if (skin.style === 'crystal') {
      sleeve.roundRect(-300, -64, 150, 128, 26).stroke({ width: 2, color: this.c.accent, alpha: 0.35 });
    }

    const forearm = new Graphics();
    forearm.roundRect(-190, -50, 170, 100, 44).fill({ color: this.c.base, alpha: skin.style === 'crystal' ? 0.82 : 0.97 });
    forearm.roundRect(-190, -50, 170, 100, 44).stroke({ width: 2, color: 0x000000, alpha: 0.12 });
    if (skin.style === 'machine') {
      forearm.moveTo(-160, -30).lineTo(-52, -30).stroke({ width: 2, color: this.c.edge, alpha: 0.4 });
      forearm.moveTo(-160, 30).lineTo(-52, 30).stroke({ width: 2, color: this.c.edge, alpha: 0.28 });
    }
    if (skin.style === 'wrapped' || skin.style === 'bone') {
      for (let i = 0; i < 5; i++) {
        forearm.moveTo(-184 + i * 30, -44).lineTo(-198 + i * 30, 44)
          .stroke({ width: 7, color: this.c.edge, alpha: 0.16 });
      }
    }
    if (skin.style === 'paw') {
      for (let i = 0; i < 4; i++) {
        forearm.moveTo(-150 + i * 26, -48).lineTo(-170 + i * 26, -62)
          .stroke({ width: 8, color: this.c.shade, alpha: 0.5 });
      }
    }
    if (skin.style === 'rock') {
      forearm.moveTo(-172, -18).lineTo(-120, 4).lineTo(-86, -22).lineTo(-50, 12)
        .stroke({ width: 3, color: this.c.accent, alpha: 0.55 });
    }

    const palm = new Graphics();
    palm.roundRect(-52, -66, 150, 132, 46).fill({ color: this.c.base, alpha: skin.style === 'crystal' ? 0.86 : 1 });
    palm.roundRect(-52, -66, 150, 132, 46).stroke({ width: 3, color: this.c.edge, alpha: 0.3 });
    this.paintPalm(palm);

    const art = new Container();
    art.addChild(sleeve, forearm, palm);

    if (skin.style === 'glove') {
      this.mitten = this.buildGlove();
      art.addChild(this.mitten);
    } else {
      for (let i = 0; i < 4; i++) this.buildFinger(art, i);
      art.addChild(this.buildThumb());
    }

    this.pocket.addChild(art);
    this.root.addChild(this.pocket);
  }

  private paintPalm(palm: Graphics): void {
    const { shade, edge, nail, accent } = this.c;
    switch (this.skin.style) {
      case 'skin':
        palm.ellipse(34, 4, 54, 44).fill({ color: shade, alpha: 0.45 });
        palm.moveTo(10, -40).quadraticCurveTo(44, -10, 30, 46).stroke({ width: 4, color: edge, alpha: 0.18 });
        break;
      case 'paw':
        palm.ellipse(36, 2, 62, 50).fill({ color: shade, alpha: 0.34 });
        palm.ellipse(56, -24, 15, 13).fill({ color: accent, alpha: 0.95 });
        palm.ellipse(80, -2, 14, 12).fill({ color: accent, alpha: 0.95 });
        palm.ellipse(56, 24, 15, 13).fill({ color: accent, alpha: 0.95 });
        for (let i = 0; i < 3; i++) {
          palm.moveTo(-46, -40 + i * 34).lineTo(-20, -48 + i * 34).stroke({ width: 6, color: shade, alpha: 0.35 });
        }
        break;
      case 'machine':
        palm.roundRect(-24, -44, 108, 88, 28).fill({ color: shade, alpha: 0.55 });
        palm.roundRect(-24, -44, 108, 88, 28).stroke({ width: 2, color: edge, alpha: 0.55 });
        palm.circle(72, 0, 24).fill({ color: accent, alpha: 0.16 });
        palm.circle(72, 0, 12).fill({ color: accent, alpha: 0.92 });
        for (const [x, y] of [[-10, -30], [78, -30], [-10, 30], [78, 30]]) {
          palm.circle(x, y, 3.4).fill({ color: nail, alpha: 0.6 });
        }
        if (this.skin.id === 'gold') {
          palm.moveTo(-30, -48).lineTo(70, -48).stroke({ width: 8, color: 0xffffff, alpha: 0.16 });
        }
        break;
      case 'bone':
        palm.ellipse(20, 0, 54, 40).fill({ color: 0x000000, alpha: 0.10 });
        palm.ellipse(20, 0, 46, 32).stroke({ width: 3, color: edge, alpha: 0.32 });
        palm.circle(-30, -50, 8).fill({ color: edge, alpha: 0.35 });
        palm.circle(-30, 50, 8).fill({ color: edge, alpha: 0.35 });
        break;
      case 'wrapped':
        for (let i = 0; i < 6; i++) {
          palm.moveTo(-46 + i * 28, 66).lineTo(-24 + i * 28, -66)
            .stroke({ width: 9, color: edge, alpha: 0.2 });
        }
        break;
      case 'crystal':
        palm.poly([-30, -40, 30, -58, 58, -10, 20, 44, -30, 28]).fill({ color: nail, alpha: 0.26 });
        palm.poly([20, -58, 78, -30, 60, 20]).fill({ color: 0xffffff, alpha: 0.16 });
        palm.moveTo(-30, -40).lineTo(58, -10).lineTo(-30, 28).stroke({ width: 2, color: 0xffffff, alpha: 0.34 });
        break;
      case 'rock':
        palm.ellipse(20, 0, 46, 34).fill({ color: accent, alpha: 0.2 });
        palm.moveTo(-34, -30).lineTo(-2, -4).lineTo(18, -22).lineTo(52, 16).lineTo(72, -6)
          .stroke({ width: 4, color: accent, alpha: 0.75 });
        palm.moveTo(52, 16).lineTo(66, 44).stroke({ width: 3, color: accent, alpha: 0.6 });
        break;
      case 'undead':
        for (let i = 0; i < 4; i++) {
          const x = -18 + i * 24;
          palm.moveTo(x, -22).lineTo(x, 22).stroke({ width: 2, color: edge, alpha: 0.35 });
          for (let j = -18; j <= 20; j += 10) {
            palm.moveTo(x - 6, j).lineTo(x + 6, j).stroke({ width: 2, color: edge, alpha: 0.3 });
          }
        }
        break;
      default:
        break;
    }
  }

  private buildFinger(art: Container, i: number): void {
    const base = new Container();
    base.position.set(92, -46 + i * 31);
    const len = 58 - Math.abs(i - 1.4) * 7;

    const seg = new Graphics();
    seg.roundRect(0, -12, len, 24, 12).fill({ color: this.c.base });
    seg.roundRect(0, -12, len, 24, 12).stroke({ width: 2, color: this.c.edge, alpha: 0.2 });
    if (this.skin.style === 'wrapped' || this.skin.style === 'bone') {
      for (let k = 0; k < 2; k++) {
        seg.moveTo(12 + k * 22, -10).lineTo(22 + k * 22, 10)
          .stroke({ width: 4, color: this.c.edge, alpha: 0.24 });
      }
    }
    if (this.skin.style === 'machine') {
      seg.circle(len - 14, 0, 3).fill({ color: this.c.nail, alpha: 0.55 });
    }

    const mid = new Container();
    mid.position.set(len - 4, 0);
    const len2 = len * 0.82;
    const seg2 = new Graphics();
    seg2.roundRect(0, -11, len2, 22, 11).fill({ color: this.c.base });
    seg2.roundRect(0, -11, len2, 22, 11).stroke({ width: 2, color: this.c.edge, alpha: 0.2 });
    const claw = this.skin.claw === 'long' ? 26 : this.skin.claw === 'short' ? 13 : 0;
    if (claw > 0) {
      seg2.poly([len2 - 10, -8, len2 + claw, 0, len2 - 10, 8]).fill({ color: this.c.nail });
    } else if (this.skin.style === 'bone') {
      seg2.circle(len2 - 10, 0, 7).fill({ color: this.c.edge, alpha: 0.35 });
      seg2.circle(len2 - 10, 0, 3.4).fill({ color: this.c.base });
    } else {
      seg2.roundRect(len2 - 16, -7, 14, 14, 7).fill({ color: this.c.nail, alpha: 0.85 });
    }
    if (this.skin.style === 'machine') {
      seg2.roundRect(4, -4, len2 - 18, 3, 2).fill({ color: this.c.nail, alpha: 0.25 });
    }
    mid.addChild(seg2);
    base.addChild(seg, mid);

    if (this.skin.style !== 'bone' && this.skin.style !== 'glove') {
      const knuckle = new Graphics();
      knuckle.circle(2, 0, 13).fill({ color: this.c.shade, alpha: 0.5 });
      base.addChildAt(knuckle, 0);
    }

    this.fingers.push({ base, mid });
    art.addChild(base);
  }

  private buildThumb(): Container {
    const thumbBase = new Container();
    thumbBase.position.set(6, 52);
    thumbBase.rotation = 0.62;
    const thumb = new Graphics();
    thumb.roundRect(0, -17, 62, 34, 17).fill({ color: this.c.base });
    thumb.roundRect(0, -17, 62, 34, 17).stroke({ width: 2, color: this.c.edge, alpha: 0.2 });
    const thumbTip = new Graphics();
    thumbTip.roundRect(54, -15, 46, 30, 15).fill({ color: this.c.base });
    const claw = this.skin.claw === 'long' ? 20 : this.skin.claw === 'short' ? 10 : 0;
    if (claw > 0) {
      thumbTip.poly([94, -12, 94 + claw, 0, 94, 12]).fill({ color: this.c.nail });
    } else {
      thumbTip.roundRect(76, -8, 18, 16, 8).fill({ color: this.c.nail, alpha: 0.8 });
    }
    if (this.skin.style === 'wrapped') {
      for (let i = 0; i < 2; i++) {
        thumb.moveTo(16 + i * 24, -15).lineTo(28 + i * 24, 15)
          .stroke({ width: 4, color: this.c.edge, alpha: 0.22 });
      }
    }
    thumbBase.addChild(thumb, thumbTip);
    return thumbBase;
  }

  private buildGlove(): Container {
    const glove = new Container();
    const g = new Graphics();
    g.roundRect(52, -98, 192, 196, 86).fill({ color: this.c.base });
    g.roundRect(52, -98, 192, 196, 86).stroke({ width: 3, color: this.c.edge, alpha: 0.6 });
    g.ellipse(198, 0, 54, 76).fill({ color: this.c.base });
    g.ellipse(198, 0, 54, 76).stroke({ width: 3, color: this.c.edge, alpha: 0.45 });
    g.moveTo(94, -94).quadraticCurveTo(118, 0, 94, 94).stroke({ width: 3, color: this.c.edge, alpha: 0.4 });
    g.ellipse(170, 0, 40, 54).fill({ color: this.c.shade, alpha: 0.35 });
    g.roundRect(-10, -92, 78, 184, 24).fill({ color: this.c.cuff });
    g.roundRect(-10, -92, 78, 184, 24).stroke({ width: 3, color: this.c.edge, alpha: 0.4 });
    for (let i = 0; i < 3; i++) {
      g.roundRect(-2, -64 + i * 46, 62, 8, 4).fill({ color: this.c.edge, alpha: 0.32 });
    }

    const thumb = new Container();
    thumb.position.set(38, 76);
    thumb.rotation = 0.55;
    const t = new Graphics();
    t.roundRect(0, -28, 108, 56, 28).fill({ color: this.c.base });
    t.roundRect(0, -28, 108, 56, 28).stroke({ width: 3, color: this.c.edge, alpha: 0.5 });
    t.circle(88, 0, 15).fill({ color: this.c.shade, alpha: 0.4 });
    thumb.addChild(t);
    glove.addChild(g, thumb);
    return glove;
  }

  /** a0 swings the whole hand, a1 curls the fingers, a2 fans them. */
  pose(a0: number, a1: number, a2: number): void {
    this.disp.a0 += (a0 - this.disp.a0) * 0.42;
    this.disp.a1 += (a1 - this.disp.a1) * 0.34;
    this.disp.a2 += (a2 - this.disp.a2) * 0.34;

    if (this.mitten) {
      this.mitten.rotation = -0.03 - clamp01(this.disp.a1 / 1.15) * 0.2;
      return;
    }
    if (!this.fingers.length) return;

    // A relaxed hand is never flat: keep a little resting curl so the rig reads
    // as a hand rather than a paddle, and let the spring add the rest.
    const curl = 0.16 + 0.84 * clamp01(this.disp.a1 / 1.15);
    const fan = this.disp.a2 / 900;
    for (let i = 0; i < this.fingers.length; i++) {
      const f = this.fingers[i];
      f.base.rotation = curl * 1.02 + fan * (i - 1.5) * 0.22;
      f.mid.rotation = curl * 1.24;
    }
  }

  glowAt(alpha: number, radius: number): void {
    this.glow.clear();
    if (alpha <= 0.001) return;
    this.glow.ellipse(30, 0, radius, radius * 0.8).fill({ color: this.c.accent, alpha: alpha * 0.2 });
  }

  shadowAt(alpha: number, radius: number): void {
    this.shadow.clear();
    this.shadow.ellipse(20, 96, radius, radius * 0.26).fill({ color: 0x000000, alpha });
  }

  get seatIndex(): number { return this.seat; }
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const easeIn = (t: number): number => t * t;

export class Stage {
  private app = new Application();
  private scene = new Container();
  private backdrop = new Graphics();
  private trails = new Graphics();
  private effects = new Graphics();
  private dust = new Graphics();
  private guards = new Graphics();
  private veil = new Graphics();
  private motes: { x: number; y: number; vx: number; vy: number; r: number; a: number }[] = [];
  private hands: [HandRig, HandRig] | null = null;
  private skins: [string, string] = [DEFAULT_HAND, DEFAULT_HAND_TWO];
  private sparks: Spark[] = [];
  private ready = false;
  private shake = 0;
  private shakeSeed = Math.random() * 1000;
  private flash = 0;
  private lastFxTick = -1;
  private lastRound = -1;
  private trailPoints: { x: number; y: number; life: number }[] = [];
  private time = 0;

  async init(host: HTMLElement, skins: [string, string] = [DEFAULT_HAND, DEFAULT_HAND_TWO]): Promise<void> {
    await this.app.init({
      background: 0x0c0a09,
      resizeTo: host,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      powerPreference: 'high-performance',
    });
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.scene);

    this.scene.addChild(this.backdrop, this.dust, this.trails);
    this.buildHands(skins);
    this.scene.addChild(this.guards, this.effects, this.veil);

    this.paintDesk();
    this.seedMotes();
    window.addEventListener('resize', this.onResize);
    this.app.ticker.add(this.tick);
    this.ready = true;
  }

  /** Swap cosmetics without touching the simulation or the layout. */
  setHands(skins: [string, string]): void {
    if (!this.ready) { this.skins = skins; return; }
    if (skins[0] === this.skins[0] && skins[1] === this.skins[1]) return;
    this.buildHands(skins);
    this.placeHands();
  }

  private buildHands(skins: [string, string]): void {
    this.skins = skins;
    if (this.hands) {
      for (const hand of this.hands) hand.root.destroy({ children: true });
    }
    this.hands = [new HandRig(0, handById(skins[0])), new HandRig(1, handById(skins[1]))];
    this.scene.addChildAt(this.hands[0].root, 2);
    this.scene.addChildAt(this.hands[1].root, 3);
    this.placeHands();
  }

  private onResize = (): void => { this.paintDesk(); this.seedMotes(); };

  /** Slow motes of dust in the key light: cheap, but it makes the room feel real. */
  private seedMotes(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.motes = Array.from({ length: 30 }, () => ({
      x: Math.random() * w,
      y: h * 0.22 + Math.random() * h * 0.68,
      vx: 3 + Math.random() * 12,
      vy: -2 - Math.random() * 9,
      r: 0.7 + Math.random() * 1.7,
      a: 0.05 + Math.random() * 0.15,
    }));
  }

  /** The desk is drawn once per resize: it is a static, lit surface. */
  private paintDesk(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const g = this.backdrop;
    g.clear();

    g.rect(0, 0, w, h).fill(0x0c0a09);

    // warm light pooling from above the table
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      g.ellipse(w * 0.5, h * 0.34, w * (0.34 + t * 0.42), h * (0.3 + t * 0.4))
        .fill({ color: 0x2a1512, alpha: 0.10 });
    }

    const skew = Math.max(60, w * 0.09);
    const top = h * 0.30;
    const bottom = h * 1.02;
    g.moveTo(skew, top).lineTo(w - skew, top).lineTo(w + skew * 0.5, bottom).lineTo(-skew * 0.5, bottom).closePath()
      .fill(0x6a3a25);

    // lacquer sheen across the table
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      g.moveTo(skew + (w - skew * 2) * (0.06 + t * 0.12), top + (bottom - top) * (0.1 + t * 0.12))
        .lineTo(w - skew * 0.2, top + (bottom - top) * (0.16 + t * 0.13))
        .stroke({ width: 26 - t * 20, color: 0x8c5434, alpha: 0.35 - t * 0.28 });
    }

    // grain
    for (let i = 0; i < 34; i++) {
      const y = top + (bottom - top) * (0.02 + i / 34);
      const wobble = (i % 5) * 6;
      g.moveTo(-skew, y).lineTo(w * 0.5, y - wobble).lineTo(w + skew, y + wobble * 0.5)
        .stroke({ width: 1 + (i % 3) * 0.5, color: 0x3d1f14, alpha: 0.22 });
    }

    // brass inlay across the centre line
    g.moveTo(skew, top + 8).lineTo(w - skew, top + 8).stroke({ width: 2, color: BRASS, alpha: 0.5 });
    g.moveTo(0, h * 0.60).lineTo(w, h * 0.60).stroke({ width: 1, color: BRASS, alpha: 0.10 });

    // two key lights raking down onto the hands
    for (const x of [0.30, 0.70]) {
      g.moveTo(w * x - 46, 0).lineTo(w * x + 46, 0)
        .lineTo(w * x + 240, h * 0.74).lineTo(w * x - 240, h * 0.74).closePath()
        .fill({ color: 0xffe7c4, alpha: 0.032 });
      g.ellipse(w * x, h * 0.585, w * 0.18, h * 0.16).fill({ color: 0xffe2bd, alpha: 0.05 });
    }

    // brass emblem burnt into the table between the hands
    g.ellipse(w * 0.5, h * 0.60, w * 0.075, h * 0.036).stroke({ width: 2, color: BRASS, alpha: 0.16 });
    g.ellipse(w * 0.5, h * 0.60, w * 0.048, h * 0.023).stroke({ width: 1, color: BRASS, alpha: 0.1 });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      g.moveTo(w * 0.5 + Math.cos(ang) * w * 0.052, h * 0.60 + Math.sin(ang) * h * 0.025)
        .lineTo(w * 0.5 + Math.cos(ang) * w * 0.070, h * 0.60 + Math.sin(ang) * h * 0.034)
        .stroke({ width: 1, color: BRASS, alpha: 0.08 });
    }

    // table edge shadow
    g.moveTo(skew, top).lineTo(w - skew, top).lineTo(w - skew, top + 26).lineTo(skew, top + 26).closePath()
      .fill({ color: 0x000000, alpha: 0.35 });

    this.placeHands();
  }

  private placeHands(): void {
    if (!this.hands) return;
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    // Both hands are drawn facing +X; seat 1 is mirrored so the fingers of each
    // hand point at the other. That also keeps the swing maths identical.
    const s = Math.min(w, h * 1.6) / 1240;
    for (let seat = 0; seat < 2; seat++) {
      const hand = this.hands[seat];
      const depth = seat === 0 ? 1 : 0.97;
      hand.root.scale.set(seat === 0 ? s * depth : -s * depth, s * depth);
      hand.root.position.set(seat === 0 ? w * 0.30 : w * 0.70, h * 0.585);
    }
  }

  /** How far the striking hand must travel for its fingers to reach the other palm. */
  private reach(): number {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const s = Math.min(w, h * 1.6) / 1240;
    return Math.max(60, w * 0.40 - 223 * s);
  }

  update(sim: Sim): void {
    if (!this.ready || !this.hands) return;

    if (sim.roundIndex !== this.lastRound) {
      this.lastRound = sim.roundIndex;
      this.effects.clear();
      this.sparks.forEach((s) => s.node.destroy());
      this.sparks = [];
      this.trailPoints = [];
    }

    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const s = this.hands[0].root.scale.y;
    const reach = this.reach();

    for (let seat = 0; seat < 2; seat++) {
      const hand = this.hands[seat];
      const model = seat === 0 ? sim.handA : sim.handB;
      const attacking = sim.attacker === seat;
      const braced = !attacking && sim.defenderBraced;

      const a0 = toNumber(model.a0);
      const a1 = toNumber(model.a1) + (braced ? 0.55 : 0);
      const a2 = toNumber(model.a2) + (braced ? 0.3 : 0);
      hand.pose(a0, a1, a2);

      const lunge = this.lunge(sim, seat);
      const dir = seat === 0 ? 1 : -1;
      const withdraw = !attacking && sim.defenderWithdrawTick >= 0 ? 34 : 0;
      const sinceHit = !attacking && sim.phase === Phase.Recovery && sim.resolvedTick >= 0
        ? sim.tick - sim.resolvedTick : 99;
      const sting = sinceHit < 16 ? Math.sin((sinceHit / 16) * Math.PI) * 24 : 0;
      const baseX = seat === 0 ? w * 0.30 : w * 0.70;
      const baseY = h * 0.585;
      hand.root.position.set(
        baseX + dir * lunge * reach - dir * (withdraw + sting),
        baseY - lunge * h * 0.022 - sting * 0.3,
      );

      // the wrist follows the swing so the arm never looks pinned to a point
      hand.root.rotation = -a0 * 0.55 - lunge * 0.12;
      hand.root.alpha = attacking ? 1 : 0.94;
      hand.glowAt(attacking && (sim.phase === Phase.Windup || sim.phase === Phase.Release) ? 1 : 0.32, 180);
      hand.shadowAt(0.34 - lunge * 0.1, 150 + lunge * 40);
    }

    this.drawTrail(sim, s);
    this.drawGuard(sim);
    this.drawDust();
    this.tickEffects();
    this.maybeExplode(sim);
    this.applyShake();
    this.drawVeil();
    this.time += 1 / 60;
  }

  /** 0 = at rest, 1 = fingers on the other palm. Driven straight from the phase. */
  private lunge(sim: Sim, seat: number): number {
    const attacking = sim.attacker === seat;
    if (!attacking) {
      if (sim.defenderWithdrawTick >= 0) return 0;
      return sim.defenderBraced ? 0.10 : 0;
    }
    switch (sim.phase) {
      case Phase.Windup: {
        const held = sim.tick - sim.windupStartTick;
        return -0.16 * Math.min(1, held / MAX_CHARGE_TICKS);
      }
      case Phase.Release: return -0.16;
      case Phase.Travel: {
        const span = Math.max(1, sim.contactTickVal - sim.commitTick);
        const p = clamp01((sim.tick - sim.commitTick) / span);
        return -0.16 + easeIn(p) * 1.16;
      }
      case Phase.Recovery:
        return sim.lastOutcome === Outcome.Hit || sim.lastOutcome === Outcome.BracedHit
          ? 0.94 : 0.30;
      default: return 0;
    }
  }

  private drawTrail(sim: Sim, scale: number): void {
    const g = this.trails;
    g.clear();
    if (this.hands && (sim.phase === Phase.Travel || sim.phase === Phase.Release)) {
      const seat = sim.attacker;
      const hand = this.hands[seat];
      const dir = seat === 0 ? -1 : 1;
      const tipX = hand.root.position.x + dir * 210 * scale;
      const tipY = hand.root.position.y - 10;
      this.trailPoints.push({ x: tipX, y: tipY, life: 1 });
    }
    for (const p of this.trailPoints) p.life -= 0.09;
    this.trailPoints = this.trailPoints.filter((p) => p.life > 0).slice(-18);
    if (this.trailPoints.length < 2) return;
    for (let i = 1; i < this.trailPoints.length; i++) {
      const a = this.trailPoints[i - 1];
      const b = this.trailPoints[i];
      g.moveTo(a.x, a.y).lineTo(b.x, b.y)
        .stroke({ width: 2 + i * 1.4, color: 0xffffff, alpha: b.life * 0.10 });
    }
  }

  /** A visible guard ring on the defending hand, so a block never feels invisible. */
  private drawGuard(sim: Sim): void {
    this.guards.clear();
    if (!this.hands || !sim.defenderBraced) return;
    if (sim.phase === Phase.Recovery || sim.phase === Phase.MatchOver) return;

    const seat = sim.defender;
    const hand = this.hands[seat];
    const s = this.hands[0].root.scale.y;
    const dir = seat === 0 ? 1 : -1;
    const pulse = 0.86 + 0.14 * Math.sin(this.time * 9);
    const base = 0.5 * pulse;
    const cx = hand.root.position.x + dir * 104 * s;
    const cy = hand.root.position.y - 4;
    const mid = seat === 0 ? 0 : Math.PI;

    for (let i = 0; i < 3; i++) {
      const r = (146 + i * 11) * s;
      const from = mid - 1.02;
      this.guards.moveTo(cx + Math.cos(from) * r, cy + Math.sin(from) * r)
        .arc(cx, cy, r, from, mid + 1.02)
        .stroke({ width: i === 0 ? 8 : 2, color: 0xa8e6f5, alpha: base * (i === 0 ? 1 : 0.5) });
    }
    {
      const r = 178 * s;
      const from = mid - 0.5;
      this.guards.moveTo(cx + Math.cos(from) * r, cy + Math.sin(from) * r)
        .arc(cx, cy, r, from, mid + 0.5)
        .stroke({ width: 2, color: 0xffffff, alpha: 0.16 * pulse });
    }
  }

  private drawDust(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const g = this.dust;
    g.clear();
    for (const m of this.motes) {
      m.x += m.vx / 60;
      m.y += m.vy / 60;
      if (m.x > w + 14) m.x = -14;
      if (m.y < h * 0.18) {
        m.y = h * 0.9;
        m.x = Math.random() * w;
      }
      g.circle(m.x, m.y, m.r).fill({ color: 0xffe6c4, alpha: m.a });
    }
  }

  private drawVeil(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.veil.clear();
    if (this.flash <= 0.002) return;
    this.veil.rect(0, 0, w, h).fill({ color: 0xfff3e4, alpha: this.flash * 0.34 });
  }

  private maybeExplode(sim: Sim): void {
    if (sim.lastOutcome === Outcome.None) return;
    if (sim.resolvedTick !== sim.tick || sim.resolvedTick === this.lastFxTick) return;
    this.lastFxTick = sim.resolvedTick;
    if (!this.hands) return;

    const s = this.hands[0].root.scale.y;
    const seat = sim.attacker;
    const hand = this.hands[seat];
    const dir = seat === 0 ? 1 : -1;
    const x = hand.root.position.x + dir * 200 * s;
    const y = hand.root.position.y;
    const outcome = sim.lastOutcome;

    if (outcome === Outcome.Hit || outcome === Outcome.BracedHit) {
      const loaded = sim.chargeTicks >= MAX_CHARGE_TICKS - 2;
      const power = loaded ? 1.35 : 1;
      this.burst(x, y, outcome === Outcome.BracedHit ? BRASS : 0xfff1e0, Math.round(18 * power), power);
      this.ring(x, y, outcome === Outcome.BracedHit ? BRASS : 0xffffff, 0.7);
      this.flash = Math.min(1, 0.55 * power);
      this.shake = 10 * power;
      this.stamp(x, y, outcome === Outcome.BracedHit ? BRASS : RED);
      this.trailPoints = [];
    } else if (outcome === Outcome.Read || outcome === Outcome.Whiff) {
      this.burst(x, y, 0x9fb6c4, 8, 0.6);
      this.shake = 2;
    } else if (outcome === Outcome.Foul) {
      this.burst(this.app.screen.width * 0.5, this.app.screen.height * 0.5, RED, 12, 0.8);
      this.shake = 7;
    } else if (outcome === Outcome.FeintBeatsBrace) {
      this.ring(this.app.screen.width * 0.5, this.app.screen.height * 0.5, BRASS, 0.5);
      this.shake = 3;
    }
  }

  private burst(x: number, y: number, color: number, count: number, power: number): void {
    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const size = 2 + Math.random() * 4 * power;
      g.circle(0, 0, size).fill({ color, alpha: 0.95 });
      g.position.set(x, y);
      this.effects.addChild(g);
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 380 * power;
      this.sparks.push({
        node: g, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 60,
        life: 1, max: 0.5 + Math.random() * 0.4, size,
      });
    }
  }

  private ring(x: number, y: number, color: number, power: number): void {
    const g = new Graphics();
    g.circle(0, 0, 20).stroke({ width: 6, color, alpha: 0.9 });
    g.position.set(x, y);
    this.effects.addChild(g);
    this.sparks.push({ node: g, vx: 0, vy: 0, life: 1, max: 0.42, size: -1 });
    void power;
  }

  private stamp(x: number, y: number, color: number): void {
    const g = new Graphics();
    g.roundRect(-26, -32, 52, 62, 18).fill({ color, alpha: 0.16 });
    for (let i = 0; i < 4; i++) g.roundRect(-16, -30 + i * 15, 26, 8, 4).fill({ color, alpha: 0.18 });
    g.position.set(x, y);
    g.rotation = (Math.random() - 0.5) * 0.4;
    this.effects.addChild(g);
    this.sparks.push({ node: g, vx: 0, vy: -18, life: 1, max: 1.4, size: -2 });
  }

  private tickEffects(): void {
    const dt = 1 / 60;
    for (const s of this.sparks) {
      s.life -= dt / s.max;
      if (s.life <= 0) { s.node.destroy(); continue; }
      if (s.size === -1) {
        const grow = 1 + (1 - s.life) * 26;
        s.node.scale.set(grow);
        s.node.alpha = s.life * 0.8;
      } else if (s.size === -2) {
        s.node.alpha = s.life * 0.9;
        s.node.position.y += s.vy * dt;
      } else {
        s.vy += 900 * dt;
        s.vx *= 0.965;
        s.node.position.x += s.vx * dt;
        s.node.position.y += s.vy * dt;
        s.node.alpha = Math.min(1, s.life * 1.6);
        s.node.scale.set(0.6 + s.life * 0.7);
      }
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4.2);
  }

  private applyShake(): void {
    if (!this.hands) return;
    this.shake *= 0.86;
    if (this.shake < 0.15) this.shake = 0;
    const jitter = this.shake;
    this.scene.position.set(
      Math.sin(this.time * 71 + this.shakeSeed) * jitter,
      Math.cos(this.time * 53 + this.shakeSeed) * jitter,
    );
    if (this.scene.alpha !== 1) this.scene.alpha = 1;
  }

  private tick = (): void => {
    this.effects.alpha = 1;
  };

  destroy(): void {
    window.removeEventListener('resize', this.onResize);
    this.app.ticker.remove(this.tick);
    this.app.destroy(true, { children: true });
  }
}

export { contactTick };
