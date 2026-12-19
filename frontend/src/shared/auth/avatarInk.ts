// Pick the higher-contrast text color for an arbitrary #rrggbb avatar.
export function avatarInk(color?: string | null) {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return "#fff";
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
}
