import { useEffect, useRef } from 'react';
import {
  Application,
  Container,
  Graphics,
  MeshPlane,
  Sprite,
  Text,
  Texture,
  type FederatedPointerEvent,
} from 'pixi.js';
import { getSpeciesSpec } from '../domain/species';
import { soundEngine } from '../audio/soundEffects';
import { loadHtmlImage } from '../scanner/canvasBridge';
import type { MarineCreature } from './collectionStore';
import { deformSpeciesMesh } from './meshDeformer';
import {
  createAquariumSimulation,
  dropFeed,
  stepAquariumSimulation,
  syncSimulationCreatures,
  tapCreature,
} from './simulation';

function isFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as unknown as { fullscreenElement?: Element; webkitFullscreenElement?: Element };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

function toggleFullscreen(): void {
  if (typeof document === 'undefined') return;
  const doc = document as unknown as {
    fullscreenElement?: Element;
    webkitFullscreenElement?: Element;
    exitFullscreen?: () => Promise<void>;
    webkitExitFullscreen?: () => Promise<void>;
  };
  const elem = document.documentElement as unknown as {
    requestFullscreen?: () => Promise<void>;
    webkitRequestFullscreen?: () => Promise<void>;
  };
  try {
    if (isFullscreen()) {
      if (typeof doc.exitFullscreen === 'function') {
        void doc.exitFullscreen().catch(() => {});
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        void doc.webkitExitFullscreen().catch(() => {});
      }
    } else {
      if (typeof elem.requestFullscreen === 'function') {
        void elem.requestFullscreen().catch(() => {});
      } else if (typeof elem.webkitRequestFullscreen === 'function') {
        void elem.webkitRequestFullscreen().catch(() => {});
      }
    }
  } catch {
    // Graceful fallback when browser restricts fullscreen
  }
}

interface AquariumCanvasProps {
  readonly creatures: readonly MarineCreature[];
  readonly collectionCount: number;
  readonly onOpenScanner: () => void;
  readonly onOpenCollection: () => void;
  readonly onOpenSheets: () => void;
}

interface CreatureVisual {
  readonly id: string;
  readonly isDemo: boolean;
  readonly container: Container;
  readonly plane: MeshPlane;
  readonly texWidth: number;
  readonly texHeight: number;
  readonly baseScale: number;
  readonly nameTag: Text;
  tagTimer: number;
}

interface GardenEelItem {
  readonly container: Container;
  readonly bodyGfx: Graphics;
  readonly baseX: number;
  readonly baseY: number;
  readonly maxHeight: number;
  readonly species: 'spotted' | 'striped';
  readonly phase: number;
  currentHeight: number;
  targetHeight: number;
  speed: number;
  stateTimer: number;
  isHiding: boolean;
}

type FeatureFishKind = 'scanner' | 'collection' | 'sheets' | 'fullscreen';

interface FeatureFishItem {
  readonly id: FeatureFishKind;
  readonly container: Container;
  readonly visualContainer: Container;
  readonly bodyGfx: Graphics;
  readonly haloGfx: Graphics;
  readonly tagBg: Graphics;
  readonly tagText: Text;
  x: number;
  y: number;
  baseYRatio: number;
  vx: number;
  facingSign: 1 | -1;
  phase: number;
  spinTimer: number;
}

interface BubbleParticle {
  readonly gfx: Graphics;
  x: number;
  y: number;
  vy: number;
  wobblePhase: number;
  life: number;
  maxLife: number;
}

interface RippleFx {
  readonly gfx: Graphics;
  radius: number;
  alpha: number;
}

interface SeaweedItem {
  readonly gfx: Graphics;
  baseX: number;
  baseY: number;
  height: number;
  hue: number;
  highlightHue: number;
  phase: number;
  exciteTimer: number;
}

interface AnemoneItem {
  readonly gfx: Graphics;
  baseX: number;
  baseY: number;
  radius: number;
  baseColor: number;
  tipColor: number;
  phase: number;
  exciteTimer: number;
}

interface SparkleParticle {
  readonly gfx: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  maxAlpha: number;
}

export function AquariumCanvas({
  creatures,
  collectionCount,
  onOpenScanner,
  onOpenCollection,
  onOpenSheets,
}: AquariumCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const creaturesRef = useRef<readonly MarineCreature[]>(creatures);
  creaturesRef.current = creatures;
  const syncTriggerRef = useRef<(() => void) | null>(null);

  const callbacksRef = useRef({ onOpenScanner, onOpenCollection, onOpenSheets });
  callbacksRef.current = { onOpenScanner, onOpenCollection, onOpenSheets };

  const collectionCountRef = useRef(collectionCount);
  collectionCountRef.current = collectionCount;

  const updateCollectionTagRef = useRef<((count: number) => void) | null>(null);

  useEffect(() => {
    syncTriggerRef.current?.();
  }, [creatures]);

  useEffect(() => {
    updateCollectionTagRef.current?.(collectionCount);
  }, [collectionCount]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let destroyed = false;
    const app = new Application();
    const textureCache = new Map<string, Texture>();
    const loadingUrls = new Set<string>();
    const visuals = new Map<string, CreatureVisual>();
    const bubbles: BubbleParticle[] = [];
    const ripples: RippleFx[] = [];
    const seaweeds: SeaweedItem[] = [];
    const anemones: AnemoneItem[] = [];
    const sparkles: SparkleParticle[] = [];
    const caustics: Graphics[] = [];

    let backdropSprite: Sprite | null = null;
    let backdropTex: Texture | null = null;

    let starfishGfx: Graphics | null = null;
    let starfishSpin = 0;
    let shellContainer: Container | null = null;
    let shellTopGfx: Graphics | null = null;
    let shellPearlGfx: Graphics | null = null;
    let shellOpenTimer = 0;

    const sim = createAquariumSimulation(host.clientWidth || 390, host.clientHeight || 700);

    const gardenEels: GardenEelItem[] = [];
    const featureFishList: FeatureFishItem[] = [];

    const backdropLayer = new Container();
    const decorLayer = new Container();
    const feedLayer = new Container();
    const creatureLayer = new Container();
    const uiFishLayer = new Container();
    const fxLayer = new Container();

    const waterBackdropGfx = new Graphics();
    const feedGfx = new Graphics();
    feedLayer.addChild(feedGfx);

    function spawnBubble(
      x: number,
      y: number,
      radius = 4 + Math.random() * 5,
      speed = 42,
      tintColor = 0xe0f2fe,
    ): void {
      if (bubbles.length > 72) return;
      const g = new Graphics();
      if (tintColor === 0x1e293b) {
        // Ink cloud puff for tapped squid
        g.circle(0, 0, radius).fill({ color: 0x0f172a, alpha: 0.45 });
      } else {
        g.circle(0, 0, radius).stroke({ width: 1.5, color: tintColor, alpha: 0.78 });
        g.circle(-radius * 0.3, -radius * 0.3, Math.max(1.2, radius * 0.28)).fill({
          color: 0xffffff,
          alpha: 0.65,
        });
      }
      g.position.set(x, y);
      fxLayer.addChild(g);
      bubbles.push({
        gfx: g,
        x,
        y,
        vy: speed + Math.random() * 24,
        wobblePhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 2.5 + Math.random() * 3.5,
      });
    }

    function spawnRipple(x: number, y: number): void {
      const g = new Graphics();
      g.position.set(x, y);
      fxLayer.addChild(g);
      ripples.push({ gfx: g, radius: 6, alpha: 0.9 });
    }

    function drawStarfish(g: Graphics, radius: number, color: number): void {
      g.clear();
      const pts: number[] = [];
      for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 === 0 ? radius : radius * 0.46;
        pts.push(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      // Cel-shaded bright tropical starfish
      g.poly(pts).fill(color).stroke({ width: 2.5, color: 0x9d174d, alpha: 0.85 });
      // Decorative sunny dots along arms
      for (let i = 0; i < 5; i++) {
        const angle = (i * Math.PI * 2) / 5 - Math.PI / 2;
        g.circle(Math.cos(angle) * radius * 0.52, Math.sin(angle) * radius * 0.52, 2.4).fill(0xfef08a);
      }
      // Cute rosy cheeks & glossy Disney eyes
      g.circle(-7.5, 1.5, 2.4).fill({ color: 0xfda4af, alpha: 0.75 });
      g.circle(7.5, 1.5, 2.4).fill({ color: 0xfda4af, alpha: 0.75 });
      g.circle(-4.2, -2.8, 3.2).fill(0xffffff).stroke({ width: 1, color: 0x4c1d95 });
      g.circle(4.2, -2.8, 3.2).fill(0xffffff).stroke({ width: 1, color: 0x4c1d95 });
      g.circle(-3.8, -2.8, 1.9).fill(0x1e1b4b);
      g.circle(4.6, -2.8, 1.9).fill(0x1e1b4b);
      g.circle(-4.5, -3.7, 0.9).fill(0xffffff);
      g.circle(3.9, -3.7, 0.9).fill(0xffffff);
    }

    function drawGardenEel(
      g: Graphics,
      height: number,
      sway: number,
      species: 'spotted' | 'striped',
    ): void {
      g.clear();
      if (height < 3) return;
      const segs = 6;
      const segH = height / segs;
      const pts: Array<{ x: number; y: number }> = [{ x: 0, y: 0 }];
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const curve = Math.sin(t * Math.PI * 0.9) * sway * t;
        pts.push({ x: curve, y: -s * segH });
      }

      const bodyWidth = 10.5;
      // 斑點花園鰻 (Heteroconger hassi): 潔白乳灰底色＋細密黑灰斑點與經典大黑斑
      // 橘白條紋花園鰻 (Gorgasia preclara): 亮橘底色＋鮮明純白環狀條紋
      const mainColor = species === 'spotted' ? 0xf8fafc : 0xf97316;
      const outlineColor = species === 'spotted' ? 0x64748b : 0xc2410c;

      // Subtle cel outline so eels pop cleanly on sunlit sand
      g.moveTo(pts[0]!.x, pts[0]!.y);
      for (let s = 1; s <= segs; s++) {
        g.lineTo(pts[s]!.x, pts[s]!.y);
      }
      g.stroke({ width: bodyWidth + 2.8, color: outlineColor, alpha: 0.78, cap: 'round', join: 'round' });

      // Main body fill
      g.moveTo(pts[0]!.x, pts[0]!.y);
      for (let s = 1; s <= segs; s++) {
        g.lineTo(pts[s]!.x, pts[s]!.y);
      }
      g.stroke({ width: bodyWidth, color: mainColor, cap: 'round', join: 'round' });

      if (species === 'striped') {
        // 橘白相間環狀條紋（沿著身體切線繪製俐落白色環帶）
        for (const idx of [1, 3, 5]) {
          const p0 = pts[idx - 1]!;
          const p1 = pts[idx]!;
          const mx0 = p0.x + (p1.x - p0.x) * 0.22;
          const my0 = p0.y + (p1.y - p0.y) * 0.22;
          const mx1 = p0.x + (p1.x - p0.x) * 0.78;
          const my1 = p0.y + (p1.y - p0.y) * 0.78;
          g.moveTo(mx0, my0)
            .lineTo(mx1, my1)
            .stroke({ width: bodyWidth - 0.6, color: 0xffffff, cap: 'butt' });
        }
      } else {
        // 哈氏斑點花園鰻：細密灰黑小斑點＋兩處經典大黑圓斑
        for (let s = 1; s < segs; s++) {
          const pt = pts[s]!;
          const offset = s % 2 === 0 ? -2.2 : 2.1;
          g.circle(pt.x + offset, pt.y + 1.4, 1.25).fill(0x475569);
          g.circle(pt.x - offset * 0.85, pt.y - 1.8, 1.1).fill(0x334155);
        }
        // 鰓部與中段標誌性大黑斑
        const ptGill = pts[4]!;
        g.ellipse(ptGill.x - 1.2, ptGill.y, 2.7, 2.1).fill(0x1e293b);
        const ptMid = pts[2]!;
        g.ellipse(ptMid.x + 1.4, ptMid.y, 2.6, 2.0).fill(0x1e293b);
      }

      const head = pts[segs]!;
      g.circle(head.x, head.y, bodyWidth * 0.58).fill(mainColor).stroke({ width: 1.5, color: outlineColor, alpha: 0.78 });
      const eyeOffset = 2.8;
      g.circle(head.x - eyeOffset, head.y - 1, 2.5).fill(0xffffff).stroke({ width: 0.8, color: outlineColor, alpha: 0.6 });
      g.circle(head.x + eyeOffset, head.y - 1, 2.5).fill(0xffffff).stroke({ width: 0.8, color: outlineColor, alpha: 0.6 });
      g.circle(head.x - eyeOffset, head.y - 1, 1.5).fill(0x0f172a);
      g.circle(head.x + eyeOffset, head.y - 1, 1.5).fill(0x0f172a);
      g.circle(head.x - eyeOffset - 0.5, head.y - 1.5, 0.75).fill(0xffffff);
      g.circle(head.x + eyeOffset - 0.5, head.y - 1.5, 0.75).fill(0xffffff);
    }

    function drawFeatureFishGfx(
      bodyGfx: Graphics,
      haloGfx: Graphics,
      kind: FeatureFishKind,
      phase: number,
    ): void {
      bodyGfx.clear();
      haloGfx.clear();

      const wag = Math.sin(phase * 4.2) * 5.5;
      const finWave = Math.sin(phase * 3.4) * 3;

      // Vibrant Disney "Under the Sea" tropical color palettes
      let bodyColor = 0xfde047; // Sunny Flounder gold
      let bellyColor = 0xfef9c3;
      let stripeColor = 0x06b6d4; // Turquoise tropical stripes
      let finColor = 0x38bdf8;
      let outlineColor = 0x0e7490;
      let haloColor = 0xfef08a;

      if (kind === 'scanner') {
        bodyColor = 0xfacc15;
        bellyColor = 0xfef9c3;
        stripeColor = 0x0ea5e9;
        finColor = 0x22d3ee;
        outlineColor = 0x0369a1;
        haloColor = 0xfde047;
      } else if (kind === 'collection') {
        bodyColor = 0x8b5cf6;
        bellyColor = 0xddd6fe;
        stripeColor = 0xfbbf24;
        finColor = 0xc084fc;
        outlineColor = 0x4c1d95;
        haloColor = 0xe879f9;
      } else if (kind === 'sheets') {
        bodyColor = 0x14b8a6;
        bellyColor = 0xa7f3d0;
        stripeColor = 0xfb7185;
        finColor = 0x34d399;
        outlineColor = 0x0f766e;
        haloColor = 0x5eead4;
      } else if (kind === 'fullscreen') {
        bodyColor = 0xf43f5e;
        bellyColor = 0xfecdd3;
        stripeColor = 0xfde047;
        finColor = 0xfb7185;
        outlineColor = 0x9f1239;
        haloColor = 0xfda4af;
      }

      // Soft magical sunlit halo
      haloGfx
        .ellipse(0, 0, 42, 26)
        .fill({ color: haloColor, alpha: 0.22 + 0.09 * Math.sin(phase * 2.6) });

      // Flowing translucent ribbon tail fin
      bodyGfx
        .moveTo(-20, 0)
        .bezierCurveTo(-30, -14 + wag, -40, -18 + wag, -37, -3 + wag * 0.6)
        .bezierCurveTo(-32, wag * 0.4, -32, wag * 0.4, -37, 5 + wag * 0.6)
        .bezierCurveTo(-40, 18 + wag, -30, 14 + wag, -20, 0)
        .closePath()
        .fill({ color: finColor, alpha: 0.9 })
        .stroke({ width: 1.8, color: outlineColor, alpha: 0.85 });

      // Crown-like tropical dorsal fin
      bodyGfx
        .moveTo(-12, -12)
        .bezierCurveTo(-6, -26 - finWave * 0.4, 8, -25, 14, -11)
        .closePath()
        .fill({ color: finColor, alpha: 0.92 })
        .stroke({ width: 1.8, color: outlineColor, alpha: 0.85 });

      // Ventral fin (bottom)
      bodyGfx
        .moveTo(-6, 11)
        .bezierCurveTo(-2, 21 + finWave * 0.4, 8, 20, 12, 10)
        .closePath()
        .fill({ color: finColor, alpha: 0.9 })
        .stroke({ width: 1.5, color: outlineColor, alpha: 0.8 });

      // Plump cel-animated tropical fish body
      bodyGfx
        .moveTo(-22, 0)
        .bezierCurveTo(-15, -17, 13, -17, 25, 0)
        .bezierCurveTo(13, 17, -15, 17, -22, 0)
        .closePath()
        .fill(bodyColor)
        .stroke({ width: 2.2, color: outlineColor, alpha: 0.9 });

      // Soft sunlit belly highlight
      bodyGfx
        .ellipse(2, 6, 14, 6.5)
        .fill({ color: bellyColor, alpha: 0.55 });

      // Twin vibrant tropical stripes (Flounder-inspired)
      bodyGfx
        .moveTo(-9, -12)
        .quadraticCurveTo(-2, 0, -9, 12)
        .stroke({ width: 4, color: stripeColor, cap: 'round' });
      bodyGfx
        .moveTo(1, -13)
        .quadraticCurveTo(8, 0, 1, 13)
        .stroke({ width: 4, color: stripeColor, cap: 'round' });

      // Top glossy cel sheen
      bodyGfx
        .ellipse(2, -9.5, 11, 2.8)
        .fill({ color: 0xffffff, alpha: 0.42 });

      // Fluttering pectoral fin
      bodyGfx
        .ellipse(1, 3 + finWave * 0.5, 8.5, 4.8)
        .fill({ color: finColor, alpha: 0.92 })
        .stroke({ width: 1.5, color: outlineColor, alpha: 0.75 });

      // Rosy cheek blush & cheerful little smile
      bodyGfx.ellipse(14.5, 4.5, 3.6, 2.2).fill({ color: 0xfb7185, alpha: 0.55 });
      bodyGfx
        .moveTo(19, 3)
        .quadraticCurveTo(21.5, 5.2, 23.5, 2.5)
        .stroke({ width: 1.5, color: outlineColor, cap: 'round' });

      // Big expressive Disney cartoon eye with double sparkle highlight
      bodyGfx.circle(14.5, -3.5, 6.2).fill(0xffffff).stroke({ width: 1.5, color: outlineColor });
      bodyGfx.circle(16, -3.5, 3.6).fill(0x0f172a);
      bodyGfx.circle(14.8, -5.0, 1.7).fill(0xffffff);
      bodyGfx.circle(17.2, -2.0, 0.9).fill(0xffffff);
    }

    function updateTagBadge(tagBg: Graphics, tagText: Text): void {
      tagBg.clear();
      const textWidth = tagText.width;
      const w = Math.max(54, textWidth + 20);
      const h = 23;
      tagBg
        .roundRect(-w / 2, -h / 2, w, h, 999)
        .fill({ color: 0x074b74, alpha: 0.86 })
        .stroke({ width: 1.8, color: 0xfef08a, alpha: 0.85 });
    }

    function layoutBackdropSprite(w: number, h: number): void {
      if (!backdropSprite || !backdropTex) return;
      const scale = Math.max(w / backdropTex.width, h / backdropTex.height);
      backdropSprite.scale.set(scale);
      // Anchor near bottom-center so the sunlit sandy seabed always frames the bottom cleanly
      backdropSprite.anchor.set(0.5, 0.92);
      backdropSprite.position.set(w * 0.5, h * 0.96);
    }

    function rebuildDecor(w: number, h: number): void {
      waterBackdropGfx.clear();
      caustics.forEach((c) => c.destroy());
      caustics.length = 0;
      seaweeds.forEach((s) => s.gfx.destroy());
      seaweeds.length = 0;
      anemones.forEach((a) => a.gfx.destroy());
      anemones.length = 0;
      sparkles.forEach((sp) => sp.gfx.destroy());
      sparkles.length = 0;
      decorLayer.removeChildren();

      // Vibrant tropical turquoise fallback gradient (visible while painted backdrop loads)
      const steps = 6;
      const colors = [0x22d3ee, 0x06b6d4, 0x0284c7, 0x0369a1, 0x075985, 0x1e3a8a];
      for (let i = 0; i < steps; i++) {
        waterBackdropGfx
          .rect(0, (h * i) / steps, w, h / steps + 2)
          .fill({ color: colors[i]!, alpha: 1 });
      }

      layoutBackdropSprite(w, h);

      // Animated golden-aqua sunbeams (god rays) streaming from the sunlit surface
      for (let i = 0; i < 5; i++) {
        const beam = new Graphics();
        const bx = w * (0.1 + i * 0.2);
        const topW = 44 + (i % 2) * 26;
        const spread = 110 + (i % 3) * 35;
        const tilt = (i - 2) * 36;
        beam
          .poly([bx, 0, bx + topW, 0, bx + topW + spread + tilt, h * 0.88, bx - 30 + tilt, h * 0.88])
          .fill({ color: i % 2 === 0 ? 0xfef9c3 : 0xa5f3fc, alpha: 0.085 });
        backdropLayer.addChild(beam);
        caustics.push(beam);
      }

      // Drifting magical underwater sparkles / plankton motes
      const sparkleCount = Math.min(26, Math.max(14, Math.floor(w / 42)));
      for (let i = 0; i < sparkleCount; i++) {
        const g = new Graphics();
        const r = 1.6 + Math.random() * 2.4;
        const col = i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xa5f3fc : 0xfbcfe8;
        g.circle(0, 0, r * 2.1).fill({ color: col, alpha: 0.25 });
        g.circle(0, 0, r).fill({ color: 0xffffff, alpha: 0.9 });
        const sx = Math.random() * w;
        const sy = Math.random() * h * 0.85;
        g.position.set(sx, sy);
        backdropLayer.addChild(g);
        sparkles.push({
          gfx: g,
          x: sx,
          y: sy,
          vx: (Math.random() - 0.5) * 10,
          vy: -4 - Math.random() * 9,
          phase: Math.random() * Math.PI * 2,
          maxAlpha: 0.45 + Math.random() * 0.45,
        });
      }

      const sandY = h * 0.86;

      // Swaying Leafy Tropical Seaweeds (clickable, framing left/right flanks)
      const weedConfigs = [
        { xRatio: 0.04, hBase: 92, hue: 0x059669, hi: 0x34d399 },
        { xRatio: 0.09, hBase: 74, hue: 0x10b981, hi: 0x6ee7b7 },
        { xRatio: 0.25, hBase: 64, hue: 0x16a34a, hi: 0x86efac },
        { xRatio: 0.75, hBase: 66, hue: 0x10b981, hi: 0x6ee7b7 },
        { xRatio: 0.91, hBase: 78, hue: 0x16a34a, hi: 0x86efac },
        { xRatio: 0.96, hBase: 96, hue: 0x059669, hi: 0x34d399 },
      ];
      for (let i = 0; i < weedConfigs.length; i++) {
        const cfg = weedConfigs[i]!;
        const g = new Graphics();
        g.eventMode = 'static';
        g.cursor = 'pointer';
        const item: SeaweedItem = {
          gfx: g,
          baseX: w * cfg.xRatio,
          baseY: sandY + 24,
          height: cfg.hBase * Math.max(0.72, Math.min(1.18, h / 650)),
          hue: cfg.hue,
          highlightHue: cfg.hi,
          phase: i * 1.15,
          exciteTimer: 0,
        };
        g.on('pointertap', (e: FederatedPointerEvent) => {
          e.stopPropagation();
          item.exciteTimer = 1.4;
          soundEngine.playBubble(560);
          for (let b = 0; b < 5; b++) {
            spawnBubble(
              item.baseX + (Math.random() - 0.5) * 20,
              item.baseY - item.height * 0.6,
              4 + Math.random() * 3,
              48,
              0x6ee7b7,
            );
          }
        });
        decorLayer.addChild(g);
        seaweeds.push(item);
      }

      // Interactive Glowing Sea Anemones (繽紛搖曳海葵)
      const anemoneConfigs = [
        { xRatio: 0.14, baseColor: 0xf43f5e, tipColor: 0xfef08a, radius: 22 },
        { xRatio: 0.86, baseColor: 0xa855f7, tipColor: 0x67e8f9, radius: 24 },
      ];
      for (let i = 0; i < anemoneConfigs.length; i++) {
        const cfg = anemoneConfigs[i]!;
        const g = new Graphics();
        g.eventMode = 'static';
        g.cursor = 'pointer';
        const item: AnemoneItem = {
          gfx: g,
          baseX: w * cfg.xRatio,
          baseY: sandY + 24,
          radius: cfg.radius * Math.max(0.75, Math.min(1.15, w / 640)),
          baseColor: cfg.baseColor,
          tipColor: cfg.tipColor,
          phase: i * 2.3,
          exciteTimer: 0,
        };
        g.on('pointertap', (e: FederatedPointerEvent) => {
          e.stopPropagation();
          item.exciteTimer = 1.5;
          soundEngine.playBubble(700);
          for (let b = 0; b < 5; b++) {
            spawnBubble(item.baseX + (Math.random() - 0.5) * 24, item.baseY - 22, 4.5, 52, cfg.tipColor);
          }
        });
        decorLayer.addChild(g);
        anemones.push(item);
      }

      // Interactive Vibrant Starfish
      const star = new Graphics();
      drawStarfish(star, 23, 0xfb7185);
      star.position.set(w * 0.36, sandY + 30);
      star.eventMode = 'static';
      star.cursor = 'pointer';
      star.on('pointertap', (e: FederatedPointerEvent) => {
        e.stopPropagation();
        starfishSpin = Math.PI * 2;
        soundEngine.playBubble(660);
        spawnBubble(star.x, star.y - 14, 6, 48, 0xfef08a);
      });
      decorLayer.addChild(star);
      starfishGfx = star;

      // Interactive Iridescent Clamshell with Glowing Pearl
      const shell = new Container();
      shell.position.set(w * 0.65, sandY + 28);
      shell.eventMode = 'static';
      shell.cursor = 'pointer';
      const baseShell = new Graphics();
      baseShell.ellipse(0, 5, 25, 10).fill(0xf9a8d4).stroke({ width: 2, color: 0x9d174d, alpha: 0.7 });
      const pearl = new Graphics();
      pearl.circle(0, -4, 11).fill({ color: 0xfef08a, alpha: 0.35 });
      pearl.circle(0, -4, 6.5).fill(0xffffff).stroke({ width: 1.5, color: 0xfde68a });
      pearl.circle(-2, -6, 2).fill(0xffffff);
      pearl.visible = false;
      const topShell = new Graphics();
      topShell
        .arc(0, 3, 23, Math.PI, 0)
        .closePath()
        .fill(0xe879f9)
        .stroke({ width: 2, color: 0x86198f, alpha: 0.75 });
      // Scallop ridge lines
      for (const angle of [-2.4, -1.9, -1.25, -0.75]) {
        topShell
          .moveTo(0, 3)
          .lineTo(Math.cos(angle) * 21, 3 + Math.sin(angle) * 21)
          .stroke({ width: 1.4, color: 0xfdf4ff, alpha: 0.55 });
      }
      shell.addChild(baseShell, pearl, topShell);
      shell.on('pointertap', (e: FederatedPointerEvent) => {
        e.stopPropagation();
        shellOpenTimer = 2.2;
        soundEngine.playBubble(780);
        for (let b = 0; b < 6; b++) {
          spawnBubble(shell.x + (Math.random() - 0.5) * 18, shell.y - 14, 4 + b * 0.8, 52, 0xfef08a);
        }
      });
      decorLayer.addChild(shell);
      shellContainer = shell;
      shellTopGfx = topShell;
      shellPearlGfx = pearl;

      // Interactive Garden Eels (花園鰻)
      gardenEels.forEach((e) => {
        decorLayer.removeChild(e.container);
        e.container.destroy({ children: true });
      });
      gardenEels.length = 0;

      const eelConfigs = [
        { xRatio: 0.18, species: 'spotted' as const, maxHeight: 62, phase: 0 },
        { xRatio: 0.46, species: 'spotted' as const, maxHeight: 72, phase: 1.4 },
        { xRatio: 0.52, species: 'striped' as const, maxHeight: 76, phase: 2.8 },
        { xRatio: 0.80, species: 'striped' as const, maxHeight: 60, phase: 4.2 },
      ];

      for (const cfg of eelConfigs) {
        const c = new Container();
        const startY = sandY + 16;
        c.position.set(w * cfg.xRatio, startY);
        c.eventMode = 'static';
        c.cursor = 'pointer';
        const bodyGfx = new Graphics();
        c.addChild(bodyGfx);

        const item: GardenEelItem = {
          container: c,
          bodyGfx,
          baseX: w * cfg.xRatio,
          baseY: startY,
          maxHeight: cfg.maxHeight * Math.max(0.75, Math.min(1.2, h / 600)),
          species: cfg.species,
          phase: cfg.phase,
          currentHeight: cfg.maxHeight * 0.45,
          targetHeight: cfg.maxHeight * 0.5,
          speed: 24,
          stateTimer: 1.5 + Math.random() * 2.5,
          isHiding: false,
        };

        c.on('pointertap', (e: FederatedPointerEvent) => {
          e.stopPropagation();
          item.targetHeight = 0;
          item.speed = 210;
          item.isHiding = true;
          item.stateTimer = 2.8 + Math.random() * 1.5;
          soundEngine.playBubble(780);
          for (let b = 0; b < 4; b++) {
            spawnBubble(item.baseX + (Math.random() - 0.5) * 12, sandY + 4, 3.5, 30);
          }
        });

        decorLayer.addChild(c);
        gardenEels.push(item);
      }
    }

    function updateFullscreenTag(): void {
      const fsFish = featureFishList.find((f) => f.id === 'fullscreen');
      if (fsFish) {
        fsFish.tagText.text = isFullscreen() ? '🗗 視窗' : '⛶ 全螢幕';
        updateTagBadge(fsFish.tagBg, fsFish.tagText);
      }
    }

    const onFullscreenChange = () => {
      updateFullscreenTag();
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);

    function setupFeatureFish(w: number, h: number): void {
      if (featureFishList.length > 0) return;

      const fishConfigs: Array<{
        id: FeatureFishKind;
        label: string;
        baseYRatio: number;
        vx: number;
        onActivate: () => void;
      }> = [
        {
          id: 'fullscreen',
          label: isFullscreen() ? '🗗 視窗' : '⛶ 全螢幕',
          baseYRatio: 0.16,
          vx: -40,
          onActivate: () => {
            toggleFullscreen();
            window.setTimeout(updateFullscreenTag, 80);
          },
        },
        {
          id: 'scanner',
          label: '📷 掃描',
          baseYRatio: 0.31,
          vx: 46,
          onActivate: () => callbacksRef.current.onOpenScanner(),
        },
        {
          id: 'collection',
          label: `📖 圖鑑 (${collectionCountRef.current})`,
          baseYRatio: 0.46,
          vx: -42,
          onActivate: () => callbacksRef.current.onOpenCollection(),
        },
        {
          id: 'sheets',
          label: '🖨️ 圖紙',
          baseYRatio: 0.61,
          vx: 44,
          onActivate: () => callbacksRef.current.onOpenSheets(),
        },
      ];

      for (let i = 0; i < fishConfigs.length; i++) {
        const cfg = fishConfigs[i]!;
        const c = new Container();
        const startX = w * (0.16 + i * 0.22);
        const startY = h * cfg.baseYRatio;
        c.position.set(startX, startY);
        c.eventMode = 'static';
        c.cursor = 'pointer';

        const haloGfx = new Graphics();
        c.addChild(haloGfx);

        const visualContainer = new Container();
        const bodyGfx = new Graphics();
        visualContainer.addChild(bodyGfx);
        c.addChild(visualContainer);

        const tagContainer = new Container();
        tagContainer.position.set(0, 24);
        const tagBg = new Graphics();
        const tagText = new Text({
          text: cfg.label,
          style: {
            fontFamily: '"Noto Sans TC", sans-serif',
            fontSize: 12,
            fontWeight: '700',
            fill: 0xf8fafc,
          },
        });
        tagText.anchor.set(0.5, 0.5);
        tagContainer.addChild(tagBg, tagText);
        c.addChild(tagContainer);
        updateTagBadge(tagBg, tagText);

        const item: FeatureFishItem = {
          id: cfg.id,
          container: c,
          visualContainer,
          bodyGfx,
          haloGfx,
          tagBg,
          tagText,
          x: startX,
          y: startY,
          baseYRatio: cfg.baseYRatio,
          vx: cfg.vx,
          facingSign: cfg.vx > 0 ? 1 : -1,
          phase: i * 2.1,
          spinTimer: 0,
        };

        c.on('pointertap', (e: FederatedPointerEvent) => {
          e.stopPropagation();
          item.spinTimer = 0.55;
          soundEngine.playCreatureTap();
          for (let b = 0; b < 5; b++) {
            spawnBubble(item.x + (Math.random() - 0.5) * 24, item.y - 12, 4 + b, 55, 0x7dd3fc);
          }
          cfg.onActivate();
        });

        uiFishLayer.addChild(c);
        featureFishList.push(item);
      }
    }

    function repositionFeatureFish(w: number, h: number): void {
      for (const fish of featureFishList) {
        fish.x = Math.max(50, Math.min(w - 50, fish.x));
        fish.y = h * fish.baseYRatio;
        fish.container.position.set(fish.x, fish.y);
      }
    }

    updateCollectionTagRef.current = (count: number) => {
      const colFish = featureFishList.find((f) => f.id === 'collection');
      if (colFish) {
        colFish.tagText.text = `📖 圖鑑 (${count})`;
        updateTagBadge(colFish.tagBg, colFish.tagText);
      }
    };

    async function ensureCreatureVisual(creature: MarineCreature): Promise<void> {
      if (destroyed || visuals.has(creature.id)) return;
      let tex = textureCache.get(creature.textureUrl);
      if (!tex) {
        if (loadingUrls.has(creature.textureUrl)) return;
        loadingUrls.add(creature.textureUrl);
        try {
          const img = await loadHtmlImage(creature.textureUrl);
          if (destroyed) return;
          tex = Texture.from(img);
          textureCache.set(creature.textureUrl, tex);
        } catch {
          loadingUrls.delete(creature.textureUrl);
          return;
        }
        loadingUrls.delete(creature.textureUrl);
      }

      if (destroyed || visuals.has(creature.id)) return;
      const stillActive = creaturesRef.current.some((c) => c.id === creature.id);
      if (!stillActive) return;

      const spec = getSpeciesSpec(creature.speciesId);
      const texW = tex.width;
      const texH = tex.height;
      const responsiveFactor = Math.max(0.68, Math.min(1.05, Math.min(sim.width, sim.height) / 560));
      const baseScale = (spec.baseDisplayWidth * responsiveFactor) / texW;

      const container = new Container();
      const plane = new MeshPlane({
        texture: tex,
        verticesX: 14,
        verticesY: 10,
      });
      plane.position.set(-texW / 2, -texH / 2);

      const nameTag = new Text({
        text: creature.isDemo ? `${creature.name} (範例)` : creature.name,
        style: {
          fontFamily: '"Noto Sans TC", sans-serif',
          fontSize: 13,
          fontWeight: '700',
          fill: 0xf8fafc,
          stroke: { color: 0x082f49, width: 3 },
        },
      });
      nameTag.anchor.set(0.5, 1);
      nameTag.position.set(0, -(texH * baseScale) / 2 - 8);
      nameTag.visible = creature.isDemo;
      nameTag.alpha = creature.isDemo ? 0.82 : 0;

      container.addChild(plane);
      container.addChild(nameTag);
      container.eventMode = 'static';
      container.cursor = 'pointer';
      container.on('pointertap', (e: FederatedPointerEvent) => {
        e.stopPropagation();
        const tapped = tapCreature(sim, creature.id);
        soundEngine.playCreatureTap();
        const vis = visuals.get(creature.id);
        if (vis) {
          vis.tagTimer = 2.4;
          const cx = vis.container.x;
          const cy = vis.container.y;
          if (tapped?.reactionKind === 'ink-dash') {
            for (let i = 0; i < 6; i++) {
              spawnBubble(cx + (Math.random() - 0.5) * 34, cy + 8, 6 + Math.random() * 5, 26, 0x1e293b);
            }
            for (let i = 0; i < 3; i++) {
              spawnBubble(cx + (Math.random() - 0.5) * 26, cy - 12, 4, 52);
            }
          } else if (tapped?.reactionKind === 'leap' || tapped?.reactionKind === 'glow') {
            spawnRipple(cx, cy);
            const tint = tapped.reactionKind === 'glow' ? 0x7dd3fc : 0xe0f2fe;
            for (let i = 0; i < 6; i++) {
              spawnBubble(cx + (Math.random() - 0.5) * 34, cy - 10, 5 + Math.random() * 3, 56, tint);
            }
          } else {
            for (let i = 0; i < 5; i++) {
              spawnBubble(cx + (Math.random() - 0.5) * 30, cy - 10, 4.5);
            }
          }
        }
      });

      const actor = sim.actors.find((a) => a.id === creature.id);
      if (actor && !creature.isDemo && actor.entryTimer > 0) {
        spawnRipple(actor.x, actor.y);
        for (let i = 0; i < 8; i++) {
          spawnBubble(actor.x + (Math.random() - 0.5) * 44, actor.y + (Math.random() - 0.5) * 18, 4 + Math.random() * 4, 52);
        }
      }

      creatureLayer.addChild(container);
      visuals.set(creature.id, {
        id: creature.id,
        isDemo: creature.isDemo,
        container,
        plane,
        texWidth: texW,
        texHeight: texH,
        baseScale,
        nameTag,
        tagTimer: creature.isDemo ? 0 : 2.6,
      });
    }

    function syncVisualsWithStore(): void {
      const active = creaturesRef.current;
      syncSimulationCreatures(sim, active);
      const activeIds = new Set(active.map((c) => c.id));

      for (const [id, vis] of visuals.entries()) {
        if (!activeIds.has(id)) {
          creatureLayer.removeChild(vis.container);
          vis.container.destroy({ children: true });
          visuals.delete(id);
        }
      }

      for (const creature of active) {
        if (!visuals.has(creature.id)) {
          void ensureCreatureVisual(creature);
        }
      }
    }

    syncTriggerRef.current = syncVisualsWithStore;

    let resizeObserver: ResizeObserver | null = null;
    let ambientBubbleTimer = 0;

    void app
      .init({
        resizeTo: host,
        backgroundAlpha: 0,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      })
      .then(() => {
        if (destroyed) {
          app.destroy(true);
          return;
        }
        host.appendChild(app.canvas);
        backdropLayer.addChild(waterBackdropGfx);
        app.stage.addChild(backdropLayer, decorLayer, feedLayer, creatureLayer, uiFishLayer, fxLayer);

        app.stage.eventMode = 'static';
        app.stage.hitArea = app.screen;
        app.stage.on('pointertap', (e: FederatedPointerEvent) => {
          const p = e.global;
          dropFeed(sim, p.x, p.y, 3);
          spawnRipple(p.x, p.y);
          soundEngine.playFeedDrop();
        });

        sim.width = app.screen.width;
        sim.height = app.screen.height;
        rebuildDecor(sim.width, sim.height);
        setupFeatureFish(sim.width, sim.height);
        syncVisualsWithStore();

        // Load vibrant Disney watercolor undersea backdrop asynchronously
        void loadHtmlImage('./bg/undersea-backdrop.jpg')
          .then((img) => {
            if (destroyed) return;
            const tex = Texture.from(img);
            backdropTex = tex;
            const sprite = new Sprite(tex);
            backdropSprite = sprite;
            // Insert right above fallback gradient and underneath animated god rays & sparkles
            backdropLayer.addChildAt(sprite, 1);
            layoutBackdropSprite(sim.width, sim.height);
          })
          .catch(() => {
            // Keep vibrant tropical fallback gradient if offline/missing
          });

        resizeObserver = new ResizeObserver(() => {
          if (destroyed) return;
          app.resize();
          sim.width = app.screen.width;
          sim.height = app.screen.height;
          app.stage.hitArea = app.screen;
          rebuildDecor(sim.width, sim.height);
          repositionFeatureFish(sim.width, sim.height);
        });
        resizeObserver.observe(host);

        app.ticker.add((ticker) => {
          if (destroyed) return;
          const dt = ticker.deltaMS / 1000;
          const elapsed = ticker.lastTime / 1000;

          const events = stepAquariumSimulation(sim, dt);
          for (const pos of events.eatenPositions) {
            spawnBubble(pos.x, pos.y, 5, 55, 0xfef08a);
            soundEngine.playBubble(690);
          }

          // Animate sunlit god rays
          for (let i = 0; i < caustics.length; i++) {
            const beam = caustics[i]!;
            beam.alpha = 0.55 + 0.45 * Math.sin(elapsed * 0.85 + i * 1.35);
            beam.x = Math.sin(elapsed * 0.35 + i * 1.1) * 14;
          }

          // Animate drifting magical underwater sparkles
          for (const sp of sparkles) {
            sp.x += (sp.vx + Math.sin(elapsed * 1.2 + sp.phase) * 8) * dt;
            sp.y += sp.vy * dt;
            if (sp.y < -10) {
              sp.y = sim.height * 0.86;
              sp.x = Math.random() * sim.width;
            }
            if (sp.x < -10) sp.x = sim.width + 10;
            if (sp.x > sim.width + 10) sp.x = -10;
            sp.gfx.position.set(sp.x, sp.y);
            const twinkle = 0.5 + 0.5 * Math.sin(elapsed * 3.2 + sp.phase);
            sp.gfx.alpha = sp.maxAlpha * twinkle;
            const s = 0.75 + 0.45 * twinkle;
            sp.gfx.scale.set(s);
          }

          // Animate lush leafy tropical seaweeds
          for (const sw of seaweeds) {
            sw.exciteTimer = Math.max(0, sw.exciteTimer - dt);
            const speed = sw.exciteTimer > 0 ? 5.8 : 1.65;
            const amp = sw.exciteTimer > 0 ? 22 : 11;
            const g = sw.gfx;
            g.clear();
            const segs = 6;
            const segH = sw.height / segs;
            const pts: Array<{ x: number; y: number }> = [{ x: sw.baseX, y: sw.baseY }];
            for (let s = 1; s <= segs; s++) {
              const t = s / segs;
              const sway = Math.sin(elapsed * speed + sw.phase + t * 2.2) * amp * t;
              pts.push({ x: sw.baseX + sway, y: sw.baseY - s * segH });
            }
            // Cel outline + rich emerald stem
            g.moveTo(pts[0]!.x, pts[0]!.y);
            for (let s = 1; s <= segs; s++) g.lineTo(pts[s]!.x, pts[s]!.y);
            g.stroke({ width: 9.5, color: 0x064e3b, alpha: 0.7, cap: 'round', join: 'round' });

            g.moveTo(pts[0]!.x, pts[0]!.y);
            for (let s = 1; s <= segs; s++) g.lineTo(pts[s]!.x, pts[s]!.y);
            g.stroke({ width: 6.5, color: sw.hue, cap: 'round', join: 'round' });

            // Alternating translucent tropical kelp leaf blades
            for (let s = 1; s <= segs; s++) {
              const pt = pts[s]!;
              const side = s % 2 === 0 ? 1 : -1;
              const leafLen = (15 - s * 1.1) * (sw.height / 80);
              const leafSway = Math.sin(elapsed * speed + sw.phase + s) * 3;
              const tipX = pt.x + side * leafLen;
              const tipY = pt.y - 6 + leafSway;
              g.moveTo(pt.x, pt.y)
                .quadraticCurveTo(pt.x + side * leafLen * 0.55, pt.y - 10, tipX, tipY)
                .quadraticCurveTo(pt.x + side * leafLen * 0.45, pt.y + 3, pt.x, pt.y)
                .closePath()
                .fill({ color: s % 2 === 0 ? sw.highlightHue : sw.hue, alpha: 0.9 })
                .stroke({ width: 1.2, color: 0x064e3b, alpha: 0.65 });
            }
          }

          // Animate glowing swaying sea anemones
          for (const an of anemones) {
            an.exciteTimer = Math.max(0, an.exciteTimer - dt);
            const speed = an.exciteTimer > 0 ? 6.5 : 2.1;
            const g = an.gfx;
            g.clear();
            // Soft cushion base
            g.ellipse(an.baseX, an.baseY, an.radius * 0.9, an.radius * 0.36)
              .fill(an.baseColor)
              .stroke({ width: 1.8, color: 0x4c1d95, alpha: 0.7 });
            // 9 undulating tentacles with glowing tips
            const count = 9;
            for (let t = 0; t < count; t++) {
              const frac = count > 1 ? t / (count - 1) : 0.5;
              const spread = (frac - 0.5) * 2; // -1..1
              const bx = an.baseX + spread * an.radius * 0.65;
              const by = an.baseY - 2;
              const len = an.radius * (1.05 + 0.35 * (1 - Math.abs(spread)));
              const sway = Math.sin(elapsed * speed + an.phase + t * 0.7) * (an.exciteTimer > 0 ? 11 : 5.5);
              const tx = bx + spread * an.radius * 0.55 + sway;
              const ty = by - len;
              const cx = (bx + tx) * 0.5 + sway * 0.5;
              const cy = (by + ty) * 0.5;
              g.moveTo(bx, by)
                .quadraticCurveTo(cx, cy, tx, ty)
                .stroke({ width: 5, color: an.baseColor, cap: 'round' });
              g.circle(tx, ty, 3.6).fill(an.tipColor);
              g.circle(tx, ty, 6.2).fill({ color: an.tipColor, alpha: 0.25 });
            }
          }

          // Animate starfish & clamshell
          if (starfishGfx && starfishSpin > 0) {
            const stepSpin = Math.min(starfishSpin, dt * 11);
            starfishGfx.rotation += stepSpin;
            starfishSpin -= stepSpin;
          }
          if (shellContainer && shellTopGfx && shellPearlGfx) {
            shellOpenTimer = Math.max(0, shellOpenTimer - dt);
            const openAmt = shellOpenTimer > 0 ? Math.sin(Math.min(1, shellOpenTimer) * Math.PI * 0.5) : 0;
            shellTopGfx.y = -openAmt * 10;
            shellTopGfx.rotation = -openAmt * 0.25;
            shellPearlGfx.visible = openAmt > 0.15;
          }

          // Animate garden eels (隨機上升下降 + 水流搖曳)
          for (const eel of gardenEels) {
            eel.stateTimer -= dt;
            if (eel.stateTimer <= 0) {
              if (eel.isHiding) {
                eel.isHiding = false;
                eel.targetHeight = eel.maxHeight * (0.3 + Math.random() * 0.35);
                eel.speed = 24 + Math.random() * 16;
                eel.stateTimer = 1.8 + Math.random() * 2.2;
              } else {
                const r = Math.random();
                if (r < 0.45) {
                  // 探出較高看熱鬧
                  eel.targetHeight = eel.maxHeight * (0.65 + Math.random() * 0.35);
                } else if (r < 0.75) {
                  // 中度高度悠閒搖曳
                  eel.targetHeight = eel.maxHeight * (0.3 + Math.random() * 0.3);
                } else {
                  // 縮回低處或躲進沙裡
                  eel.targetHeight = eel.maxHeight * (Math.random() < 0.5 ? 0 : 0.12);
                }
                eel.speed = 18 + Math.random() * 22;
                eel.stateTimer = 2.5 + Math.random() * 3.5;
              }
            }

            const diff = eel.targetHeight - eel.currentHeight;
            const step = Math.sign(diff) * Math.min(Math.abs(diff), eel.speed * dt);
            eel.currentHeight += step;

            const sway = Math.sin(elapsed * 1.6 + eel.phase) * (eel.currentHeight * 0.14);
            drawGardenEel(eel.bodyGfx, eel.currentHeight, sway, eel.species);
          }

          // Animate feature guide fish (功能小魚游動與互動)
          const padX = 48;
          for (const fish of featureFishList) {
            fish.phase += dt * 3.2;
            fish.x += fish.vx * dt;

            // 邊界折返
            if (fish.x < padX) {
              fish.x = padX;
              fish.vx = Math.abs(fish.vx);
              fish.facingSign = 1;
            } else if (fish.x > sim.width - padX) {
              fish.x = sim.width - padX;
              fish.vx = -Math.abs(fish.vx);
              fish.facingSign = -1;
            }

            // 平緩上下波浪起伏
            const bob = Math.sin(elapsed * 1.6 + fish.phase) * (sim.height * 0.028);
            fish.y = sim.height * fish.baseYRatio + bob;
            fish.container.position.set(fish.x, fish.y);

            // 魚身隨朝向翻轉，標籤文字保持正向便於閱讀
            fish.visualContainer.scale.x = fish.facingSign;

            // 點擊旋轉歡呼特效
            if (fish.spinTimer > 0) {
              fish.spinTimer = Math.max(0, fish.spinTimer - dt);
              const spinProgress = 1 - fish.spinTimer / 0.55;
              fish.visualContainer.rotation = spinProgress * Math.PI * 2 * fish.facingSign;
            } else {
              fish.visualContainer.rotation = 0;
            }

            drawFeatureFishGfx(fish.bodyGfx, fish.haloGfx, fish.id, fish.phase);
          }

          // Ambient bubbles
          ambientBubbleTimer -= dt;
          if (ambientBubbleTimer <= 0) {
            ambientBubbleTimer = 0.65 + Math.random() * 0.9;
            spawnBubble(Math.random() * sim.width, sim.height * 0.86, 3 + Math.random() * 4, 34);
          }

          // Update bubble particles
          for (let i = bubbles.length - 1; i >= 0; i--) {
            const b = bubbles[i]!;
            b.life += dt;
            b.y -= b.vy * dt;
            b.x += Math.sin(elapsed * 3 + b.wobblePhase) * 14 * dt;
            b.gfx.position.set(b.x, b.y);
            b.gfx.alpha = Math.max(0, 1 - b.life / b.maxLife);
            if (b.life >= b.maxLife || b.y < -16) {
              fxLayer.removeChild(b.gfx);
              b.gfx.destroy();
              bubbles.splice(i, 1);
            }
          }

          // Update water ripples
          for (let i = ripples.length - 1; i >= 0; i--) {
            const r = ripples[i]!;
            r.radius += dt * 75;
            r.alpha -= dt * 1.8;
            r.gfx.clear();
            r.gfx.circle(0, 0, r.radius).stroke({ width: 2, color: 0xbae6fd, alpha: Math.max(0, r.alpha) });
            if (r.alpha <= 0) {
              fxLayer.removeChild(r.gfx);
              r.gfx.destroy();
              ripples.splice(i, 1);
            }
          }

          // Render Fish Feed pellets
          feedGfx.clear();
          for (const pellet of sim.pellets) {
            const fade = pellet.age > pellet.maxAge - 1.5 ? Math.max(0, (pellet.maxAge - pellet.age) / 1.5) : 1;
            feedGfx.circle(pellet.x, pellet.y, 5).fill({ color: 0xfbbf24, alpha: fade });
            feedGfx.circle(pellet.x - 1.5, pellet.y - 1.5, 1.8).fill({ color: 0xfef3c7, alpha: fade });
          }

          // Update creature MeshPlane deformations & transforms
          for (const actor of sim.actors) {
            const vis = visuals.get(actor.id);
            if (!vis) continue;

            const spec = getSpeciesSpec(actor.speciesId);
            vis.container.position.set(actor.x, actor.y);

            let flipX = 1;
            if (spec.defaultFacing === 'left') {
              flipX = actor.facingSign > 0 ? -1 : 1;
            } else if (spec.defaultFacing === 'right') {
              flipX = actor.facingSign < 0 ? -1 : 1;
            }

            const entryScale =
              actor.entryTimer > 0
                ? 1 + Math.sin((1 - actor.entryTimer / 1.4) * Math.PI) * 0.22
                : 1;
            const reactPulse = actor.reactionTimer > 0 ? 1 + Math.sin(actor.reactionTimer * 18) * 0.08 : 1;

            vis.plane.scale.set(flipX * vis.baseScale * entryScale * reactPulse, vis.baseScale * entryScale * reactPulse);
            vis.plane.position.set(
              (-flipX * vis.texWidth * vis.baseScale * entryScale * reactPulse) / 2,
              (-vis.texHeight * vis.baseScale * entryScale * reactPulse) / 2,
            );

            let baseRot: number;
            if (spec.defaultFacing === 'front') {
              baseRot = Math.max(-0.18, Math.min(0.18, actor.vx * 0.0022));
            } else {
              const tilt = Math.max(-0.24, Math.min(0.24, actor.vy * 0.0028));
              baseRot = actor.facingSign > 0 ? tilt : -tilt;
            }
            if (actor.reactionTimer > 0 && actor.reactionKind === 'leap') {
              const spinProgress = 1 - Math.min(1, actor.reactionTimer / 1.3);
              vis.container.rotation = baseRot + spinProgress * Math.PI * 2 * actor.facingSign;
            } else {
              vis.container.rotation = baseRot;
            }

            if (actor.reactionTimer > 0 && actor.reactionKind === 'glow') {
              vis.plane.tint = Math.sin(actor.reactionTimer * 16) > 0 ? 0xa5f3fc : 0xfbcfe8;
            } else if (vis.plane.tint !== 0xffffff) {
              vis.plane.tint = 0xffffff;
            }

            const posAttr = vis.plane.geometry.getAttribute('aPosition');
            if (posAttr?.buffer?.data instanceof Float32Array) {
              deformSpeciesMesh(
                posAttr.buffer.data,
                {
                  verticesX: 14,
                  verticesY: 10,
                  baseWidth: vis.texWidth,
                  baseHeight: vis.texHeight,
                },
                actor.speciesId,
                actor.phase,
                actor.reactionTimer > 0,
              );
              posAttr.buffer.update();
            }

            if (vis.tagTimer > 0) {
              vis.tagTimer = Math.max(0, vis.tagTimer - dt);
              vis.nameTag.visible = vis.isDemo || vis.tagTimer > 0;
              vis.nameTag.alpha = vis.isDemo ? Math.max(0.82, Math.min(1, vis.tagTimer)) : Math.min(1, vis.tagTimer);
            } else {
              vis.nameTag.visible = vis.isDemo;
              vis.nameTag.alpha = vis.isDemo ? 0.82 : 0;
            }
          }
        });
      });

    return () => {
      destroyed = true;
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      syncTriggerRef.current = null;
      updateCollectionTagRef.current = null;
      resizeObserver?.disconnect();
      if (backdropTex) {
        backdropTex.destroy(true);
        backdropTex = null;
      }
      for (const tex of textureCache.values()) {
        tex.destroy(true);
      }
      textureCache.clear();
      app.destroy(true, { children: true });
    };
  }, []);

  return <div ref={hostRef} className="aquarium-stage no-print" />;
}
