// The display's fonts (spec §4–5): Inter 4.1 and Phosphor 2.1.2 subsets with the
// firmware's OpenType features frozen in (scripts/freeze-display-fonts.py), because
// Canvas 2D cannot turn features on. Loaded once, only where a display is drawn.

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

let loading: Promise<void> | null = null;

/** Resolves when every display font can be drawn; never rejects (a fallback font is used). */
export function loadDisplayFonts(): Promise<void> {
  loading ??= Promise.all(
    FACES.map(([family, file, weight]) => {
      const face = new FontFace(family, `url(/models/fonts/${file}.woff2) format('woff2')`, { weight });
      document.fonts.add(face);
      return face.load();
    }),
  ).then(
    () => undefined,
    () => undefined,
  );
  return loading;
}
