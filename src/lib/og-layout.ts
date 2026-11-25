// The share card's layout, in pixels of the 1200×630 image. Shared by the build-time renderer
// (og-image.ts) and the config builder's preview, so the preview can't drift from the real card.
// No Node imports: the builder runs this in the browser.

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_PADDING = 96;
export const OG_AVATAR = 220;
export const OG_GAP = 64;
export const OG_TEXT_WIDTH = OG_WIDTH - OG_PADDING * 2 - OG_AVATAR - OG_GAP;
export const OG_BACKGROUND = '#fbfbfd';
export const OG_TEXT = '#1d1d1f';
export const OG_MUTED = '#6e6e73';

/** Long names step down in size so they fit in two lines beside the avatar. */
export function nameFontSize(name: string): number {
  const length = [...name].length;
  return length <= 18 ? 76 : length <= 28 ? 64 : 52;
}

/** The accent tinted toward white, matching the page's emoji avatar background. */
export function mixWithWhite(hex: string, amount: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const channel = (i: number) => {
    const v = parseInt(full.slice(i, i + 2), 16);
    return Math.round(255 - (255 - v) * amount);
  };
  return `rgb(${channel(0)}, ${channel(2)}, ${channel(4)})`;
}

export function cardInitials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
