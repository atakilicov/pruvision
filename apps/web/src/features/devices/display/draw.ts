import { ICONS, type DisplayFace, type DisplayTone, type Glyph, type Ring, type WindowDots } from './faces';
import { BRAND, FAMILY } from './assets';

// Paints a DisplayFace the way the GC9A01 panel shows it, in its own 240 × 240
// pixel space (firmware/design/round-ui-spec.md and tools/build.py are the source
// of every number here). Used for the 3D model's screen texture and the small 2D
// displays.

/** The tokens as the RGB565 panel shows them (spec §3, column "Shown"). */
const COLOR = {
  text: '#FFFFFF',
  muted: '#8C8E94',
  faint: '#393839',
  busy: '#292C29',
  blue: '#0886FF',
  green: '#31D35A',
  orange: '#FF9E08',
  red: '#FF4539',
  indigo: '#5A5DE7',
} as const;

/** Ring tracks: the tone at 25 % over black; busy screens use a neutral track. */
const TRACK = {
  blue: '#002042',
  green: '#083410',
  orange: '#422800',
  red: '#421008',
  indigo: '#181439',
  neutral: '#181C18',
} as const;

const SIZE = 240;
const C = 120;
const RING_W = 12;
const RING_R = 114;

type FontToken = 'crown' | 'title' | 'body' | 'caption' | 'number' | 'code' | 'course';

const FONTS: Record<FontToken, { family: string; weight: number; px: number; tracking?: number }> = {
  crown: { family: FAMILY.text, weight: 600, px: 15 },
  title: { family: FAMILY.text, weight: 600, px: 18 },
  body: { family: FAMILY.text, weight: 500, px: 15 },
  caption: { family: FAMILY.text, weight: 500, px: 14 },
  number: { family: FAMILY.display, weight: 700, px: 56, tracking: -0.01 },
  code: { family: FAMILY.display, weight: 600, px: 44, tracking: 0.06 },
  course: { family: FAMILY.display, weight: 600, px: 32 },
};

/** Fixed text slots: centre y, maximum width, font (spec §6.2). */
const SLOTS = {
  'a.crown': [44, 100, 'crown'],
  'a.title': [146, 186, 'title'],
  'a.sub': [169, 160, 'body'],
  'a.caption': [191, 116, 'caption'],
  'b.label': [72, 156, 'crown'],
  'b.number': [112, 176, 'number'],
  'b.title': [158, 170, 'title'],
  'b.caption': [182, 136, 'body'],
  'c.label': [60, 140, 'crown'],
  'c.code1': [102, 176, 'code'],
  'c.code2': [150, 160, 'code'],
  'c.caption': [194, 110, 'caption'],
  'w.count': [76, 120, 'title'],
  'w.code': [120, 182, 'course'],
  'w.title': [152, 180, 'crown'],
  'w.instr': [172, 150, 'caption'],
  'i.serial': [166, 170, 'title'],
  'boot.version': [166, 140, 'caption'],
} as const satisfies Record<string, readonly [number, number, FontToken]>;

type Slot = keyof typeof SLOTS;
type Ctx = CanvasRenderingContext2D;

export interface DrawOptions {
  /** Milliseconds, for the spinner, ripple and breathing. */
  time?: number;
  /** Off: the reduced motion of the firmware's MINIMAL mode (no ripple, no breathing). */
  motion?: boolean;
  /** Fill the whole canvas black (a texture) instead of only the round panel. */
  square?: boolean;
}

/** Whether the face changes over time (then it is redrawn every frame while motion is on). */
export function faceMoves(face: DisplayFace): boolean {
  if (face.template === 'identify') return true;
  return (
    face.ring.kind === 'spinner' ||
    (face.template === 'symbol' && Boolean(face.disc.breathing || face.disc.ripple))
  );
}

/** Draws the face over the whole canvas, which should be square. */
export function drawFace(ctx: Ctx, face: DisplayFace, { time = 0, motion = true, square = false }: DrawOptions = {}) {
  const scale = ctx.canvas.width / SIZE;
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, SIZE, SIZE);
  const t = motion ? time : 0;
  // Identify: white for half of every second, the normal screen in between; still, the white face stays.
  if (face.template === 'identify') {
    if (!motion || t % 1000 < 500) {
      ctx.fillStyle = '#fff';
      if (square) ctx.fillRect(0, 0, SIZE, SIZE);
      else circle(ctx, C, C, C);
      glyph(ctx, { icon: 'hand-waving', weight: 'bold', tone: 'black' }, 64, C, 100);
      text(ctx, 'i.serial', face.serial, '#000');
      ctx.restore();
      return;
    }
    ctx.restore();
    drawFace(ctx, face.base, { time, motion, square });
    return;
  }
  ctx.fillStyle = '#000';
  if (square) ctx.fillRect(0, 0, SIZE, SIZE);
  else circle(ctx, C, C, C);

  ring(ctx, face.ring, t);
  switch (face.template) {
    case 'boot':
      // The mark 64 px at (120, 90), its floor at 35 %; the wordmark 16 px high at y 142 (spec §6.3).
      if (BRAND.mark) ctx.drawImage(BRAND.mark, C - 32, 90 - 32, 64, 64);
      if (BRAND.word) {
        const width = (16 * BRAND.word.width) / BRAND.word.height;
        ctx.drawImage(BRAND.word, C - width / 2, 142 - 8, width, 16);
      }
      if (face.version) text(ctx, 'boot.version', face.version, COLOR.muted);
      break;
    case 'symbol':
      if (face.crown) text(ctx, 'a.crown', face.crown);
      disc(ctx, face.disc, t, motion);
      if (face.title) text(ctx, 'a.title', face.title);
      if (face.sub) text(ctx, 'a.sub', face.sub, COLOR.muted);
      if (face.caption) text(ctx, 'a.caption', face.caption, COLOR.muted);
      break;
    case 'number':
      if (face.crown) crownRow(ctx, 46, face.crown);
      if (face.label) text(ctx, 'b.label', face.label.text, COLOR[face.label.tone]);
      text(ctx, 'b.number', face.number, COLOR.text, { shrink: true });
      if (face.title) text(ctx, 'b.title', face.title);
      if (face.caption) text(ctx, 'b.caption', face.caption, COLOR.muted);
      if (face.windows) arcDots(ctx, face.windows, ringTone(face.ring));
      break;
    case 'pairing':
      text(ctx, 'c.label', face.label, COLOR.indigo);
      text(ctx, 'c.code1', face.code.slice(0, 4));
      text(ctx, 'c.code2', face.code.slice(4, 8));
      if (face.caption) text(ctx, 'c.caption', face.caption, COLOR.muted);
      break;
    case 'window':
      glyph(ctx, face.top, 20, C, 44);
      if (face.count) text(ctx, 'w.count', face.count);
      // The course code drops to 26 px when it is wider than its slot at 32 px.
      text(ctx, 'w.code', face.code, COLOR.text, { fallbackPx: 26 });
      if (face.title) text(ctx, 'w.title', face.title);
      if (face.instructor) text(ctx, 'w.instr', face.instructor, COLOR.muted);
      arcDots(ctx, face.windows, ringTone(face.ring));
      break;
  }
  ctx.restore();
}

function ringTone(r: Ring): DisplayTone {
  return r.kind === 'none' || r.tone === 'white' ? 'blue' : r.tone;
}

function circle(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function ring(ctx: Ctx, r: Ring, time: number) {
  if (r.kind === 'none') return;
  const neutral = r.kind === 'spinner' && r.tone === 'white';
  ctx.lineWidth = RING_W;
  ctx.strokeStyle = neutral ? TRACK.neutral : TRACK[r.tone as DisplayTone];
  ctx.beginPath();
  ctx.arc(C, C, RING_R, 0, Math.PI * 2);
  ctx.stroke();

  const top = -Math.PI / 2;
  ctx.strokeStyle = r.tone === 'white' ? COLOR.text : COLOR[r.tone];
  if (r.kind === 'full' || (r.kind === 'progress' && r.value >= 0.999)) {
    ctx.beginPath();
    ctx.arc(C, C, RING_R, 0, Math.PI * 2);
    ctx.stroke();
  } else if (r.kind === 'progress' && r.value > 0) {
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(C, C, RING_R, top, top + Math.PI * 2 * r.value);
    ctx.stroke();
    ctx.lineCap = 'butt';
  } else if (r.kind === 'spinner') {
    // 22 % of the ring, one turn per 1.2 s (lv_spinner_set_anim_params(…, 1200, …)).
    const start = -Math.PI / 6 + ((time % 1200) / 1200) * Math.PI * 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(C, C, RING_R, start, start + Math.PI * 2 * 0.22);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
}

function disc(
  ctx: Ctx,
  d: Extract<DisplayFace, { template: 'symbol' }>['disc'],
  time: number,
  motion: boolean,
) {
  const y = 96;
  const color = d.tone === 'busy' ? COLOR.busy : COLOR[d.tone];
  if (d.ripple && motion) {
    // 72 → 86 px and fading over 1.6 s, then 0.8 s still (spec §8).
    const phase = Math.min(1, (time % 2400) / 1600);
    ctx.globalAlpha = 0.9 * (1 - phase);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(C, y, 36 + 7 * phase - 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Safe Hold breathes: 255 ↔ 140 opacity over 2 s each way.
  ctx.globalAlpha = d.breathing && motion ? 0.775 + 0.225 * Math.cos((time / 2000) * Math.PI) : 1;
  ctx.fillStyle = color;
  circle(ctx, C, y, 36);
  ctx.globalAlpha = 1;
  glyph(ctx, d.glyph, 40, C, y);
  if (d.offline) {
    // A black cut-out ring around an orange disc with the black cloud-slash (spec §6.1).
    ctx.fillStyle = '#000';
    circle(ctx, C + 26, y - 26, 19);
    ctx.fillStyle = COLOR.orange;
    circle(ctx, C + 26, y - 26, 16);
    glyph(ctx, { icon: 'cloud-slash', weight: 'bold', tone: 'black' }, 20, C + 26, y - 26);
  }
}

/** Vertical position of a baseline that centres the font's line box on `y`, like the CSS mock-ups. */
function baseline(ctx: Ctx, y: number) {
  const m = ctx.measureText('Hg');
  return y + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
}

function glyph(ctx: Ctx, g: Glyph, px: number, x: number, y: number) {
  ctx.font = `${px}px "${g.weight === 'fill' ? FAMILY.iconFill : FAMILY.iconBold}"`;
  ctx.fillStyle = g.tone === 'white' ? COLOR.text : g.tone === 'black' ? '#000' : COLOR[g.tone];
  ctx.textAlign = 'center';
  ctx.fillText(String.fromCodePoint(ICONS[g.icon]), x, baseline(ctx, y));
}

function setFont(ctx: Ctx, token: FontToken, px = FONTS[token].px) {
  const f = FONTS[token];
  ctx.font = `${f.weight} ${px}px "${f.family}"`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(f.tracking ?? 0) * px}px`;
}

/** One line in a fixed slot, centred; too long → cut with "…" (LVGL's LONG_MODE_DOTS). */
function text(
  ctx: Ctx,
  slot: Slot,
  value: string,
  color: string = COLOR.text,
  { shrink = false, fallbackPx }: { shrink?: boolean; fallbackPx?: number } = {},
) {
  const [y, max, token] = SLOTS[slot];
  setFont(ctx, token);
  if (fallbackPx && ctx.measureText(value).width > max) setFont(ctx, token, fallbackPx);
  // Numbers are not cut: a fleet larger than the firmware's slots takes a smaller size.
  for (let px = FONTS[token].px; shrink && px > 24 && ctx.measureText(value).width > max; px -= 2)
    setFont(ctx, token, px - 2);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText(fit(ctx, value, max), C, baseline(ctx, y));
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

function fit(ctx: Ctx, value: string, max: number) {
  if (ctx.measureText(value).width <= max) return value;
  let low = 0;
  let high = value.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(`${value.slice(0, mid).trimEnd()}…`).width <= max) low = mid;
    else high = mid - 1;
  }
  return `${value.slice(0, low).trimEnd()}…`;
}

/** Template B's crown: a 20 px icon, 6 px, and the crown text, centred as one group. */
function crownRow(ctx: Ctx, y: number, crown: { glyph?: Glyph; text?: string }) {
  setFont(ctx, 'crown');
  const label = crown.text ? fit(ctx, crown.text, crown.glyph ? 104 - 26 : 104) : '';
  const width = (crown.glyph ? 20 : 0) + (crown.glyph && label ? 6 : 0) + (label ? ctx.measureText(label).width : 0);
  let x = C - width / 2;
  if (crown.glyph) {
    glyph(ctx, crown.glyph, 20, x + 10, y);
    x += 26;
  }
  if (label) {
    setFont(ctx, 'crown');
    ctx.fillStyle = COLOR.text;
    ctx.textAlign = 'left';
    ctx.fillText(label, x, baseline(ctx, y));
  }
}

/**
 * The windows as dots inside the ring, window 1 on the left (firmware add_arc_dots):
 * the current one larger in the ring's colour (outlined when it is the next one),
 * done ones grey, later ones faint.
 */
function arcDots(ctx: Ctx, { count, current, outlined }: WindowDots, tone: DisplayTone) {
  for (let i = 1; i <= count; i++) {
    const deg = 90 + ((count + 1) / 2 - i) * 13;
    const x = C + 98 * Math.cos((deg * Math.PI) / 180);
    const y = C + 98 * Math.sin((deg * Math.PI) / 180);
    if (i === current && outlined) {
      ctx.strokeStyle = COLOR[tone];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = i === current ? COLOR[tone] : i < current ? COLOR.muted : COLOR.faint;
    circle(ctx, x, y, i === current ? 6 : 4);
  }
}
