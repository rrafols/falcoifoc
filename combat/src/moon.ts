// The moon: where it is, how much of it is lit and how much light it gives. Its phase is the real one of a
// date; its path keeps to the clock of weather.ts, like the sun's. The sky is that of early March, when the
// sun's path is the one weather.ts gives it, seen from the middle of Catalonia.
import * as THREE from 'three';

const RAD = Math.PI / 180, LATITUDE = 41.7 * RAD, TILT = 23.44 * RAD, SUN_LONGITUDE = -8 * RAD;
/** Days from one new moon to the next. */
const MONTH = 29.530589;
/** The celestial north pole, for the way up of the moon's face. */
export const POLE = new THREE.Vector3(0, Math.cos(LATITUDE), Math.sin(LATITUDE));

/** Degrees the moon is ahead of the sun at a date: 0 new, 90 first quarter, 180 full. Good to about half a degree (after Meeus). */
export function elongation(date: Date): number {
  const t = date.getTime() / 86_400_000 - 10957.5; // days since noon of 1 January 2000
  const d = 297.8502 + 12.19074912 * t, sun = (357.5291 + 0.98560028 * t) * RAD, moon = (134.9634 + 13.06499295 * t) * RAD, two = 2 * d * RAD;
  const e = d + 6.289 * Math.sin(moon) - 2.1 * Math.sin(sun) + 1.274 * Math.sin(two - moon) + 0.658 * Math.sin(two) + 0.214 * Math.sin(2 * moon) + 0.11 * Math.sin(d * RAD);
  return ((e % 360) + 360) % 360;
}
/** The one of the eight pictures of the moon that looks most like it. */
export const phaseIcon = (ahead: number): string => ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'][Math.round(ahead / 45) % 8];

/** How far the sun is past south, in degrees, at each hour of the clock: dawn, day, dusk, midnight and dawn again. */
const PAST_SOUTH = [-59, 23.5, 64.5, 180, 301];
/** Direction to a place on the ecliptic (radians), with the sun that far past south. */
function towards(longitude: number, sunPast: number, out: THREE.Vector3): THREE.Vector3 {
  const ascension = (l: number) => Math.atan2(Math.sin(l) * Math.cos(TILT), Math.cos(l));
  const up = Math.asin(Math.sin(TILT) * Math.sin(longitude)), past = sunPast * RAD + ascension(SUN_LONGITUDE) - ascension(longitude);
  const c = Math.cos(up), s = Math.sin(up);
  return out.set(-c * Math.sin(past), s * Math.cos(LATITUDE) - c * Math.cos(past) * Math.sin(LATITUDE), s * Math.sin(LATITUDE) + c * Math.cos(past) * Math.cos(LATITUDE));
}

export class Moon {
  /** Towards the moon, and towards the sun that lights it (below the horizon at night). */
  readonly dir = new THREE.Vector3(0, 0, -1);
  readonly sun = new THREE.Vector3(0, 0, 1);
  /** Its light on the ground, 0..1: 1 = full and well up. */
  light = 0;
  /** 1 = close to the horizon, where it turns orange. */
  low = 0;

  /**
   * `ahead`: its elongation at the start; `clock` as in weather.ts, and `passed` what has gone by since the start.
   * If the hour stands still at night, it is the one between nightfall and daybreak when the moon is best seen:
   * a waxing crescent has set by midnight and a waning one has yet to rise.
   */
  place(ahead: number, clock: number, passed: number, still: boolean): void {
    const longitude = SUN_LONGITUDE + (ahead + (passed / 4 / MONTH) * 360) * RAD, i = Math.floor(clock) % 4;
    let past = PAST_SOUTH[i] + (PAST_SOUTH[i + 1] - PAST_SOUTH[i]) * (clock - Math.floor(clock));
    // On the way to that hour or from it, in the menu, it gets there little by little.
    const near = still ? Math.max(0, 1 - Math.abs(clock - 3)) : 0;
    if (near > 0) {
      let best = Infinity, seen = past;
      for (let p = 105; p <= 255; p += 2) {
        const off = Math.abs(towards(longitude, p, this.dir).z - 0.5);
        if (off < best) [best, seen] = [off, p];
      }
      past += (seen - past) * near;
    }
    towards(longitude, past, this.dir);
    towards(SUN_LONGITUDE, past, this.sun);
    const lit = (1 - this.dir.dot(this.sun)) / 2;
    // Really a half moon gives a tenth of the light of a full one; eyes get used to it, so here it is four tenths.
    this.light = lit ** 1.3 * THREE.MathUtils.smoothstep(this.dir.z, 0, 0.3);
    this.low = 1 - THREE.MathUtils.smoothstep(this.dir.z, 0.03, 0.35);
  }
}
