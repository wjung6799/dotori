const light = (color) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

/**
 * White or a dark color, whichever reads better on a color. The dark one is the site's own ink when
 * that is given. Large bold words may stay white on a color that is only light enough: `least` is the
 * contrast white needs for that.
 */
export function readableOn(color, ink = '#111111', least = Infinity) {
  const white = contrast(color, '#ffffff');
  return white >= least || white >= contrast(color, ink) ? '#ffffff' : ink;
}
