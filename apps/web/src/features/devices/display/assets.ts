// What the display draws with, loaded once and only where a display is drawn:
// - the fonts (spec §4–5): Inter 4.1 and Phosphor 2.1.2 subsets with the firmware's
//   OpenType features frozen in (scripts/freeze-display-fonts.py), because Canvas 2D
//   cannot turn features on;
// - the brand for the starting screen (01), copied from brand/ by `make web-model`
//   and turned white here, like the firmware's alpha images (main/pv_brand.c).

export const FAMILY = {
  text: 'PV Inter',
  display: 'PV Inter Display',
  iconBold: 'PV Phosphor Bold',
  iconFill: 'PV Phosphor Fill',
} as const;

const FACES: [family: string, file: string, weight: string][] = [
  [FAMILY.text, 'inter-medium', '500'],
  [FAMILY.text, 'inter-semibold', '600'],
  [FAMILY.display, 'inter-display-semibold', '600'],
  [FAMILY.display, 'inter-display-bold', '700'],
  [FAMILY.iconBold, 'phosphor-bold', '400'],
  [FAMILY.iconFill, 'phosphor-fill', '400'],
];

/** The mark and the wordmark in white, at a resolution sharp at any display size. */
export const BRAND: { mark?: HTMLCanvasElement; word?: HTMLCanvasElement } = {};

/** `aspect`: width ÷ height of the SVG's viewBox (it has no intrinsic size of its own). */
async function whiteImage(url: string, height: number, aspect: number): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.height = height;
  canvas.width = Math.round(height * aspect);
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  // Keep the artwork's alpha (the mark's floor is 35 %), paint it white.
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

let loading: Promise<void> | null = null;

/** Resolves when the fonts and the brand can be drawn; never rejects (fallbacks are used). */
export function loadDisplayAssets(): Promise<void> {
  loading ??= Promise.all([
    ...FACES.map(([family, file, weight]) => {
      const face = new FontFace(family, `url(/models/fonts/${file}.woff2) format('woff2')`, { weight });
      document.fonts.add(face);
      return face.load();
    }),
    whiteImage('/models/brand/pruvision-mark.svg', 256, 1).then((canvas) => (BRAND.mark = canvas)),
    whiteImage('/models/brand/pruvision-wordmark.svg', 64, 901.14 / 100).then((canvas) => (BRAND.word = canvas)),
  ]).then(
    () => undefined,
    () => undefined,
  );
  return loading;
}
