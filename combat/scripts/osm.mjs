// Shared by the scripts that read OpenStreetMap: build-roads.mjs and build-rails.mjs.
/** UTM zone 31N, enough terms for a few centimetres. */
export function utm(lat, lon) {
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), n = f / (2 - f), rad = Math.PI / 180;
  const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64), al = [n / 2 - (2 / 3) * n ** 2 + (5 / 16) * n ** 3, (13 / 48) * n ** 2 - (3 / 5) * n ** 3, (61 / 240) * n ** 3];
  const s = Math.sin(lat * rad), e = Math.sqrt(e2), t = Math.sinh(Math.atanh(s) - e * Math.atanh(e * s)), l = (lon - 3) * rad;
  const xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let E = eta, N = xi;
  al.forEach((k, i) => {
    E += k * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta);
    N += k * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta);
  });
  return [500000 + 0.9996 * A * E, 0.9996 * A * N];
}
/** Douglas-Peucker: the same line with fewer points, never farther than `off` metres. */
export function simpler(line, off) {
  if (line.length < 3) return line;
  const [ax, ay] = line[0], [bx, by] = line[line.length - 1], long = Math.hypot(bx - ax, by - ay);
  let far = 0, at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i], d = long < 0.1 ? Math.hypot(x - ax, y - ay) : Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / long;
    if (d > far) [far, at] = [d, i];
  }
  return far <= off ? [line[0], line[line.length - 1]] : [...simpler(line.slice(0, at + 1), off).slice(0, -1), ...simpler(line.slice(at), off)];
}
