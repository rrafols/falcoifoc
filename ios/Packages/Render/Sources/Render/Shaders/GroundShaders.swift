// The sea, the ground and the sky: combat/src/sea.ts, terrain/terrain.ts and sky.ts.
let groundMSL = #"""
// ---------- Sea ----------
constant float RING_LIFE = 9.0;
/// Swell: length (m), height (m), direction (radians).
constant float3 SWELL[4] = { float3(88, 0.5, 0.35), float3(61, 0.34, 0.95), float3(41, 0.22, -0.15), float3(27, 0.13, 0.6) };

/// Slope and height of the swell. Waves shorter than what can be seen are left out.
float3 seaSwell(constant FrameU &U, float2 p, float footprint) {
    float high = U.atm[3].w * U.atm[3].w * 0.9, time = U.cam.w;
    float3 s = 0.0;
    for (int i = 0; i < 4; i++) {
        float len = SWELL[i].x, k = 6.2831853 / len;
        float2 dir = float2(cos(SWELL[i].z), sin(SWELL[i].z));
        float seen = 1.0 - smoothstep(len * 0.1, len * 0.4, footprint);
        float co, si = sincos(dot(p, dir) * k - time * sqrt(9.81 * k), co);
        s += float3(dir * (SWELL[i].y * k * co), SWELL[i].y * si) * seen;
    }
    // They come in groups.
    return s * high * (0.62 + 0.38 * sin(p.x / 97.0 + 1.7 * sin(p.y / 143.0) - time * 0.06) * sin(p.y / 118.0 + 1.3 * sin(p.x / 171.0)));
}
/// Gradient of smooth noise, and its value.
float3 noiseSlope(texture2d<float> dice, float2 p) {
    float2 i = floor(p), f = p - i;
    float2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    float4 c = corners(dice, i);
    float k = c.x - c.y - c.z + c.w;
    return float3(du * (float2(c.y - c.x, c.z - c.x) + k * u.yx), c.x + (c.y - c.x) * u.x + (c.z - c.x) * u.y + k * u.x * u.y);
}
/// Slope of the small waves: layers running with the wind at the speed of real waves of their length.
/// Adds the variance of those too small to see to `rough`.
float2 seaWaves(constant FrameU &U, texture2d<float> dice, float2 p, float footprint, thread float &rough) {
    float2 slope = 0.0;
    float len = 26.0, dir = 0.5;
    for (int i = 0; i < 6; i++) {
        float seen = 1.0 - smoothstep(0.08, 0.35, footprint / len);
        if (seen > 0.0) {
            float2 d = float2(cos(dir), sin(dir)), s = float2(-d.y, d.x);
            float2 q = float2(dot(p, d) - sqrt(1.56 * len) * U.cam.w, dot(p, s) * 0.45) / len;
            float2 g = noiseSlope(dice, q + float(i) * 17.3).xy * 0.075 * seen;
            slope += g.x * d + g.y * 0.45 * s;
        }
        rough += 0.0011 * (1.0 - seen * seen);
        len *= 0.5; dir += i % 2 == 0 ? 0.7 : -1.1;
    }
    return slope;
}
/// Wakes of ships and rings of what has fallen in: slope and foam.
float3 seaMarks(constant SeaU &S, float2 p, float footprint) {
    float3 s = 0.0;
    for (int i = 0; i < 6; i++) {
        float4 w = S.wakes[i * 2], e = S.wakes[i * 2 + 1];
        if (e.x <= 0.0) break;
        float2 d = p - w.xy;
        float back = -dot(d, w.zw), side = dot(d, float2(-w.w, w.z)), y = abs(side), reach = e.x * 11.0;
        if (back < -e.x || back > reach || y > back * 0.4 + e.x) continue;
        float b = max(back, 0.0), fade = 1.0 - b / reach, wide = e.x * 0.11 + b * 0.035, arm = (y - max(back + e.x * 0.8, 0.0) * 0.32) / (1.5 + b * 0.05);
        float arms = exp(-arm * arm) * fade;
        s.z += (0.95 * exp(-(y * y) / (wide * wide)) * smoothstep(-e.x * 0.1, e.x * 0.1, back) * fade * fade + 0.5 * arms * fade) * smoothstep(0.0, 3.0, e.y);
        if (footprint < 5.0) s.xy += normalize(float2(-w.w, w.z) * sign(side) + w.zw) * arms * 0.16 * cos(6.2832 * (back * 0.5 + y) / (2.5 + e.y * 0.9));
    }
    for (int i = 0; i < 10; i++) {
        float4 o = S.rings[i];
        if (o.z < 0.0) continue;
        float2 d = p - o.xy;
        float r = length(d), at = o.w * 0.5 + o.z * (4.0 + o.w * 0.25), wide = 2.0 + o.w * 0.25, k = (r - at) / wide, fade = 1.0 - o.z / RING_LIFE;
        if (r > at + wide * 3.0) continue;
        s.xy += d / max(r, 0.5) * 0.3 * fade * exp(-k * k) * cos(k * 2.6);
        s.z += fade * (exp(-k * k * 2.0) * 0.45 * fade + smoothstep(o.w * (1.0 + 0.12 * o.z), o.w * 0.3, r));
    }
    return s;
}
/// `p` on the surface, `view` from there to the eye, `footprint` the size of a pixel on it (m).
float3 waterColor(constant FrameU &U, constant SeaU &S, texture2d<float> map, texture2d<float> dice, float2 p, float3 view, float footprint) {
    float rough = 0.004, time = U.cam.w, high = U.atm[3].w;
    float2 s = seaWaves(U, dice, p, footprint, rough);
    // Slow, broad patches of wind.
    float gust = (0.75 + 0.25 * sin(p.x / 610.0 + 2.0 * sin(p.y / 940.0)) * sin(p.y / 730.0 + time * 0.02)) * high;
    s *= gust;
    rough *= gust * gust;
    float3 swell = seaSwell(U, p, footprint), marks = seaMarks(S, p, footprint);
    s += swell.xy + marks.xy;
    // White crests: few on a fine day, many in a storm.
    float wind = smoothstep(0.85, 1.75, high);
    float crest = swell.z / (high * high) * 0.55 + noiseSlope(dice, p / 19.0 - float2(time * 0.21, time * 0.09)).z * 1.15, much = 1.5 - 0.6 * wind;
    float grain = footprint < 1.2 ? noiseSlope(dice, p * 1.3 + time * 0.35).z * 0.65 + noiseSlope(dice, p * 3.7).z * 0.35 : 0.5;
    grain = mix(grain, 0.5, smoothstep(0.3, 1.2, footprint));
    float foam = smoothstep(much - 0.28, much + 0.2, crest) * smoothstep(0.15, 0.8, grain) * (1.0 - smoothstep(6.0, 24.0, footprint)) + 0.05 * wind * smoothstep(6.0, 24.0, footprint);
    foam = clamp(foam * 0.9 + marks.z * smoothstep(0.12, 0.7, grain + marks.z * 0.4), 0.0, 1.0);
    float3 n = normalize(float3(-s, 1.0));
    float nv = max(dot(n, view), 0.02), shade = cloudShade(U, map, float3(p, 0.0));
    // Waves tilt towards the viewer at grazing angles, so distant water never becomes a mirror.
    float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * mix(1.0, 0.55, smoothstep(0.0, 0.03, rough));
    float3 r = reflect(-view, n);
    r.z = abs(r.z) + sqrt(rough) * 0.6;
    r = normalize(r);
    float3 sky = atmSky(U, r);
    if (U.cloud[0].w > 0.5) {
        // Their edges are softer than the clouds': ripples too small to draw blur them.
        float2 at = p + r.xy / max(r.z, 0.05) * U.cloud[0].x;
        float there = map.sample(repeatLinear, (at - U.cloud[1].xy) / 12000.0, level(0.0)).r;
        sky = mix(sky, U.cloud[2].rgb, 0.6 * smoothstep(0.85 - U.cloud[0].z, 1.5 - U.cloud[0].z, there) * smoothstep(0.03, 0.3, r.z));
    }
    // Light comes through the crests.
    float3 deep = float3(0.006, 0.035, 0.062) * (1.0 - 0.35 * shade) + float3(0.004, 0.05, 0.045) * smoothstep(0.1, 1.6, swell.z) * (0.35 + 0.65 * (1.0 - nv));
    float3 c = mix(deep * DAYLIGHT, sky, F);
    // Sun: the share of wave facets tilted exactly right (Cox-Munk).
    float3 h = normalize(view + SUN_DIR);
    float2 t = h.xy / max(h.z, 0.05) + s;
    float facets = exp(-dot(t, t) / (2.0 * rough)) / (6.2831853 * rough);
    float FS = 0.02 + 0.98 * pow(1.0 - max(dot(h, view), 0.0), 5.0), hz2 = max(h.z * h.z, 1e-3);
    c += U.atm[1].w * (1.0 - 0.85 * shade) * mix(SUN_GLOW, float3(1.0, 0.93, 0.8), DAYLIGHT) * min(facets * FS / (4.0 * max(nv, 0.08) * hz2 * hz2) * 0.9, 3.0);
    return mix(c, (U.atm[0].rgb * 0.55 + SUN_GLOW * U.atm[1].w * 0.42 * (1.0 - 0.6 * shade)) * (0.8 + 0.2 * grain), foam * 0.92);
}
/// Size of a pixel on a level sea. From the direction, not the position: skirts seen through the cracks between tiles are vertical.
inline float seaFootprint(float3 view, float dist) { return dist * length(fwidth(view)) / max(view.z, 0.003); }

/// The surface near the camera, with the shape of the swell. Grid of S.grid.z points a side; the mask says where there is sea.
struct SeaOut { float4 position [[position]]; float3 rel; };
vertex SeaOut seaVertex(uint id [[vertex_id]], constant FrameU &U [[buffer(0)]], constant SeaU &S [[buffer(1)]], texture2d<float> mask [[texture(0)]]) {
    uint n = uint(S.grid.z);
    float half_ = (S.grid.z - 1.0) * 0.5;
    float2 q = (float2(id % n, id / n) - half_) * S.grid.w, p = S.grid.xy + q;
    float sea = smoothstep(0.75, 1.0, mask.sample(clampLinear, (p - S.mask.xy) / S.mask.z, level(0.0)).r), edge = 1.0 - smoothstep(0.6, 0.95, length(q) / (half_ * S.grid.w));
    float k = sea * edge, high = U.atm[3].w;
    // A little higher than the flat water there is under it, and well below the land.
    float z = k > 0.002 ? (seaSwell(U, p, 0.0).z + 0.8 * high * high) * k : -4.0;
    SeaOut o;
    o.rel = float3(p, z) - U.cam.xyz;
    o.position = U.viewProj * float4(o.rel, 1.0);
    return o;
}
fragment float4 seaFragment(SeaOut in [[stage_in]], constant FrameU &U [[buffer(0)]], constant SeaU &S [[buffer(1)]], texture2d<float> map [[texture(1)]], texture2d<float> dice [[texture(2)]]) {
    float far = length(in.rel);
    float3 view = -in.rel / far;
    float3 c = waterColor(U, S, map, dice, in.rel.xy + U.cam.xy, view, seaFootprint(view, far));
    return float4(encoded(atmHaze(U, c, in.rel)), 1.0);
}

// ---------- Lights of the towns ----------
/// What the nearest lamps throw on the street and on the walls beside it. `lamps`: one per cell of 20 m, its place in the cell and its height.
inline float3 lampLight(texture2d<half> lamps, float3 p) {
    float2 q = p.xy / 20.0 + 200.0, corner = floor(q);
    if (lamps.get_width() < 400 || corner.x < 1.0 || corner.y < 1.0 || corner.x > 398.0 || corner.y > 398.0) return 0.0;
    float2 in = (q - corner) * 20.0;
    float sum = 0.0;
    for (int i = 0; i < 9; i++) {
        int2 o = int2(i % 3 - 1, i / 3 - 1);
        float4 l = float4(lamps.read(uint2(int2(corner) + o)));
        float2 d = in - float2(o) * 20.0 - l.xy;
        float r2 = dot(d, d);
        sum += l.w * exp(-r2 / 70.0) * smoothstep(400.0, 100.0, r2) * smoothstep(13.0, 3.0, abs(p.z - l.z));
    }
    return float3(1.0, 0.66, 0.34) * sum * 0.3;
}
/// Windows with someone at home, on the walls and not on the trees, which are part of the same mesh.
inline float3 cityWindows(float3 p, float3 n, float3 paint, float2 dx, float2 dy, float dz) {
    float wall = smoothstep(0.4, 0.25, abs(n.z)) * smoothstep(1.12, 1.0, paint.g / max(max(paint.r, paint.b), 1e-3));
    if (wall <= 0.0) return 0.0;
    // The streets of the Eixample, and so most walls, run at 45 degrees.
    const float s = 0.70710678;
    float2 along = abs(dot(n.xy, float2(s))) > abs(dot(n.xy, float2(s, -s))) ? float2(s, -s) : float2(s);
    float2 q = float2(dot(p.xy, along) / 3.4, p.z / 3.3), cell = floor(q), f = abs(fract(q) - 0.5);
    float wide = max(max(abs(dot(dx, along)), abs(dot(dy, along))) / 3.4, dz / 3.3);
    float3 h = fract(float3((cell + floor(dot(p.xy, float2(along.y, -along.x)) / 9.0) * 7.0).xyx) * 0.1031);
    h += dot(h, h.yzx + 33.33);
    float pick = fract((h.x + h.y) * h.z);
    float2 soft = float2(0.03 + wide * 0.5), pane = 1.0 - smoothstep(float2(0.2, 0.24) - soft, float2(0.2, 0.24) + soft, f);
    float lit = step(0.8, pick) * pane.x * pane.y * (0.3 + 0.7 * fract(pick * 91.7));
    float3 tint = mix(float3(1.0, 0.62, 0.28), float3(0.9, 0.92, 1.0), step(0.95, pick));
    return wall * mix(lit * tint, float3(1.0, 0.66, 0.34) * 0.035, smoothstep(0.35, 0.9, wide)) * 0.6;
}

// ---------- Ground ----------
struct TerrainV { packed_float3 p; packed_float3 n; packed_float2 uv; };
// Metres further from the eye for the depth test only: the finest of what overlaps wins, and the ground comes last.
inline float pushed(float w, float metres) { float d = max(w, 1.0); return d / (d + metres); }
struct TileU { float4 origin; float4 uv; float4 push; };   // origin relative to the camera, has a photo; scale, offset
struct TerrainOut { float4 position [[position]]; float3 rel; float3 normal; float2 uv; };
vertex TerrainOut terrainVertex(uint id [[vertex_id]], const device TerrainV *v [[buffer(2)]], constant FrameU &U [[buffer(0)]], constant TileU &tile [[buffer(3)]]) {
    TerrainOut o;
    o.rel = tile.origin.xyz + float3(v[id].p);
    o.position = U.viewProj * float4(o.rel, 1.0);
    o.position.z *= pushed(o.position.w, tile.push.x);
    o.normal = float3(v[id].n);
    o.uv = float2(v[id].uv) * tile.uv.xy + tile.uv.zw;
    return o;
}
fragment float4 terrainFragment(TerrainOut in [[stage_in]], constant FrameU &U [[buffer(0)]], constant SeaU &S [[buffer(1)]], constant TileU &tile [[buffer(3)]],
                                texture2d<float> photo [[texture(0)]], texture2d<float> map [[texture(1)]], texture2d<float> dice [[texture(2)]], texture2d<half> lamps [[texture(3)]]) {
    float3 toEye = -in.rel;
    float dist = length(toEye);
    float3 view = toEye / dist;
    float footprint = seaFootprint(view, dist); // here, not in the branch: derivatives need all pixels
    bool has = tile.origin.w > 0.5;
    float3 paint = has ? photo.sample(photoSampler, in.uv).rgb : float3(0.159, 0.195, 0.112);
    // Judged on a blurred photo, so foam, glitter and boats don't punch holes in the sea.
    float3 smoothed = has ? photo.sample(photoSampler, in.uv, bias(3.0)).rgb : paint;
    float z = in.rel.z + U.cam.z;
    float luma = dot(smoothed, float3(0.2126, 0.7152, 0.0722));
    float blue = smoothstep(1.3, 1.8, smoothed.b / max(smoothed.r, 1e-3)), darkest = mix(0.055, 0.16, blue);
    // Terrain models are noisy over shallow water: sea-coloured ground counts up to 2 m, anything greener only at sea level.
    float top = mix(0.7, 2.2, smoothstep(0.8, 1.0, smoothed.b / max(smoothed.g, 1e-3)));
    float water = (1.0 - smoothstep(top * 0.5, top, z)) * max(1.0 - smoothstep(darkest, darkest * 1.35, luma), has ? 0.0 : 1.0);
    float3 c = 0.0;
    float2 at = in.rel.xy + U.cam.xy;
    // Rivers near the sea are nearly as low as it: there, only what the photo shows.
    if (U.atm[5].w > 0.0) water *= smoothstep(U.atm[5].w, U.atm[5].w * 1.2, length(at));
    if (water < 1.0) {
        float3 n = normalize(in.normal);
        // Snow lies where it is flat, in patches; rain darkens the ground.
        paint *= 1.0 - 0.28 * U.atm[3].z;
        if (U.atm[3].y > 0.0) {
            float patchy = mix(noise2(dice, at * 0.6), noise2(dice, at * 0.021), smoothstep(150.0, 900.0, dist)) - 0.5;
            float lies = smoothstep(0.5, 0.85, n.z + 0.14 * patchy) * (0.72 + 0.28 * smoothstep(0.02, 0.12, luma));
            paint = mix(paint, float3(0.78, 0.82, 0.88), U.atm[3].y * lies * 0.85);
        }
        float shade = cloudShade(U, map, in.rel + U.cam.xyz);
        c = paint * (U.sun.rgb * max(dot(n, SUN_DIR), 0.0) + mix(U.skyDown.rgb, U.skyUp.rgb, 0.5 + 0.5 * n.z)) * (1.0 - 0.58 * shade);
        if (U.skyDown.w > 0.0) c += U.skyDown.w * lampLight(lamps, float3(at, z)) * (0.35 + 1.6 * paint);
        // Puddles and wet leaves give back some of the sky.
        if (U.atm[3].z > 0.0) c += U.atm[3].z * 0.10 * pow(1.0 - max(view.z, 0.0), 4.0) * atmSky(U, normalize(float3(-view.xy, abs(view.z) + 0.15)));
    }
    if (water > 0.0) c = mix(c, waterColor(U, S, map, dice, at, view, footprint), water);
    return float4(encoded(atmHaze(U, c, in.rel)), 1.0);
}

// ---------- Buildings that have come down: combat/src/ruins.ts ----------
// The city is a hollow shell with photos on it: a hole takes away what is above an uneven bowl, and a mesh in the shape of
// that bowl fills it with rubble and what is left of the floors. Both use the same formula, so they fit. A small picture of
// the heights, taken from above, tells the mesh where there was a building and where only a street.
constant int MOST_RUINS = 12;
struct RuinsU { float4 count; float4 holes[MOST_RUINS]; float4 tops[MOST_RUINS]; };
struct RuinU { float4 hole; float4 top; float4 eye; int4 me; };
float ruinNoise(float2 p) {
    float2 i = floor(p), f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + float2(1, 0)), f.x), mix(hash21(i + float2(0, 1)), hash21(i + float2(1, 1)), f.x), f.y);
}
/// `h`: x, y, radius, height of the rubble; `t`: height of the roofs, seed.
float bowlAt(float2 p, float4 h, float4 t) {
    float2 d = p - h.xy;
    float r = length(d) / h.z;
    if (r >= 1.0) return 1e5;
    r += 0.3 * (ruinNoise(d * 0.16 + t.y) - 0.5) + 0.07 * (ruinNoise(d * 0.9 + t.y) - 0.5);
    float z = mix(h.w + (ruinNoise(d * 0.3 + t.y) - 0.35) * 3.2 + (ruinNoise(d * 1.1 + t.y) - 0.5) * 1.5, t.x + 3.0, smoothstep(0.7, 0.93, r));
    // What is left of each floor sticks out.
    float storey = (z - h.w) / 3.2, level = floor(storey);
    return z > h.w + 3.0 ? h.w + 3.2 * (level + smoothstep(0.6, 0.95, storey - level)) : z;
}
bool ruined(constant RuinsU &R, float3 at) {
    for (int i = 0; i < int(R.count.x); i++) {
        float2 d = at.xy - R.holes[i].xy;
        if (dot(d, d) < R.holes[i].z * R.holes[i].z && at.z > bowlAt(at.xy, R.holes[i], R.tops[i]) + 0.12) return true;
    }
    return false;
}
struct RuinOut { float4 position [[position]]; float3 at; float3 rel; };
constant int RUIN_AROUND = 60, RUIN_OUT = 22;
/// A disc of rings, without a buffer.
vertex RuinOut ruinVertex(uint id [[vertex_id]], constant FrameU &U [[buffer(0)]], constant RuinU &M [[buffer(1)]]) {
    const int2 corner[6] = { int2(0, 0), int2(1, 0), int2(1, 1), int2(0, 0), int2(1, 1), int2(0, 1) };
    int cell = int(id) / 6;
    int2 q = int2(cell % RUIN_AROUND, cell / RUIN_AROUND) + corner[id % 6];
    float a = float(q.x % RUIN_AROUND) / float(RUIN_AROUND) * 6.2831853, r = float(q.y) / float(RUIN_OUT);
    float2 p = M.hole.xy + float2(cos(a), sin(a)) * r * M.hole.z * 0.999;
    RuinOut o;
    o.at = float3(p, min(M.top.x + 3.0, bowlAt(p, M.hole, M.top)));
    o.rel = o.at - U.cam.xyz;
    o.position = U.viewProj * float4(o.rel, 1.0);
    // As far back in depth as the city, or it would show through its walls.
    o.position.z *= pushed(o.position.w, 1.0 + 0.004 * max(o.position.w, 1.0));
    return o;
}
fragment float4 ruinFragment(RuinOut in [[stage_in]], constant FrameU &U [[buffer(0)]], constant RuinU &M [[buffer(1)]], constant RuinsU &R [[buffer(4)]],
                             texture2d_array<float> relief [[texture(0)]], texture2d<float> map [[texture(1)]]) {
    constexpr sampler s(filter::linear, address::clamp_to_edge);
    float3 rel = in.rel;
    float3 face = normalize(cross(dfdx(rel), dfdy(rel)));
    face *= dot(face, rel) > 0.0 ? -1.0 : 1.0;
    float2 off = (in.at.xy - M.hole.xy) / M.hole.z, spot = float2(off.x, -off.y) / 2.04 + 0.5, t = float2(1.2 / 96.0, 0.0);
    // Only where the shell has gone.
    uint slot = uint(M.me.x);
    float roof = max(relief.sample(s, spot, slot).r, max(max(relief.sample(s, spot + t, slot).r, relief.sample(s, spot - t, slot).r), max(relief.sample(s, spot + t.yx, slot).r, relief.sample(s, spot - t.yx, slot).r)));
    if (roof <= 0.0 || roof + M.eye.x < in.at.z + 0.05 || dot(off, off) >= 0.998) discard_fragment();
    for (int i = 0; i < int(R.count.x); i++) {
        if (i != M.me.y && distance(in.at.xy, R.holes[i].xy) < R.holes[i].z && in.at.z > bowlAt(in.at.xy, R.holes[i], R.tops[i]) + 0.3) discard_fragment();
    }
    float steep = 1.0 - smoothstep(0.45, 0.75, abs(face.z)), big = ruinNoise(in.at.xy * 0.35 + 7.0), fine = ruinNoise(in.at.xy * 2.3 + in.at.z), grit = ruinNoise(in.at.xy * 7.0 - in.at.z * 3.0);
    // Bricks, plaster and dust.
    float3 rubble = mix(float3(0.33, 0.17, 0.115), float3(0.42, 0.37, 0.31), smoothstep(0.25, 0.7, big * 0.6 + fine * 0.5)) * (0.45 + 0.75 * grit) * (0.75 + 0.5 * fine);
    // The rooms that have been cut open, each with its own paint, under the edge of a floor.
    float up = (in.at.z - M.hole.w) / 3.2, storey = fract(up), along = atan2(off.y, off.x) * M.hole.z / 4.2;
    float2 cell = float2(floor(along), floor(up));
    float room = hash21(cell + M.top.y), door = hash21(cell * 1.7 + M.top.y + 5.0), side = fract(along);
    float3 paint = room < 0.4 ? float3(0.5, 0.46, 0.38) : room < 0.6 ? float3(0.37, 0.43, 0.45) : room < 0.75 ? float3(0.5, 0.41, 0.26) : room < 0.88 ? float3(0.4, 0.45, 0.36) : float3(0.47, 0.34, 0.3);
    paint *= 0.62 + 0.38 * smoothstep(1.0, 0.45, storey);
    if (door < 0.55 && abs(side - 0.3 - door * 0.7) < 0.12 && storey < 0.62) paint *= 0.12; // a way through to the dark
    paint = mix(paint, float3(0.13, 0.12, 0.11), step(side, 0.06)); // the walls between them, end on
    paint = mix(paint, float3(0.34, 0.32, 0.29), step(0.88, storey)); // the edge of the floor above
    paint *= 0.75 + 0.35 * fine;
    float3 c = mix(rubble, paint, steep);
    // Less light the deeper it is.
    c *= mix(0.55, 1.0, smoothstep(M.hole.w - 1.0, M.top.x, in.at.z)) * mix(1.0, 0.5, smoothstep(0.55, 0.9, ruinNoise(in.at.xy * 0.18 + 31.0)));
    c *= (U.sun.rgb * max(dot(face, SUN_DIR), 0.0) + mix(U.skyDown.rgb, U.skyUp.rgb, 0.5 + 0.5 * face.z)) * (1.0 - 0.58 * cloudShade(U, map, in.at));
    return float4(encoded(atmHaze(U, c, rel)), 1.0);
}
/// The heights of the city from above, over `uBase`; the highest wins.
struct ReliefOut { float4 position [[position]]; float high; };
vertex ReliefOut reliefVertex(uint id [[vertex_id]], const device packed_float3 *raw [[buffer(2)]], constant float4 &origin [[buffer(3)]], constant RuinU &M [[buffer(1)]]) {
    // Vertices of 20 bytes: three floats of place, two of the picture.
    const device float *v = (const device float *)raw + id * 5;
    float3 p = float3(v[0], v[1], v[2]) + origin.xyz;
    ReliefOut o;
    o.position = float4((p.xy - M.hole.xy) / (M.hole.z * 1.02), 0.5, 1.0);
    o.high = max(0.0, p.z - M.eye.x);
    return o;
}
fragment float4 reliefFragment(ReliefOut in [[stage_in]]) { return float4(in.high); }

// ---------- The city in 3D ----------
struct CityV { packed_float3 p; packed_float2 uv; };
struct CityOut { float4 position [[position]]; float3 rel; float2 uv; };
constexpr sampler citySampler(filter::linear, mip_filter::linear, address::repeat, max_anisotropy(4));
vertex CityOut cityVertex(uint id [[vertex_id]], const device CityV *v [[buffer(2)]], constant FrameU &U [[buffer(0)]], constant TileU &tile [[buffer(3)]]) {
    CityOut o;
    o.rel = tile.origin.xyz + float3(v[id].p);
    o.position = U.viewProj * float4(o.rel, 1.0);
    o.position.z *= pushed(o.position.w, tile.push.x + 0.004 * max(o.position.w, 1.0));
    o.uv = float2(v[id].uv);
    return o;
}
fragment float4 cityFragment(CityOut in [[stage_in]], constant FrameU &U [[buffer(0)]], constant RuinsU &R [[buffer(4)]], texture2d<float> photo [[texture(0)]], texture2d<float> map [[texture(1)]], texture2d<half> lamps [[texture(3)]]) {
    float2 dx = dfdx(in.rel.xy), dy = dfdy(in.rel.xy);
    float dz = fwidth(in.rel.z);
    // Patches of sea come with the model: the real one is better.
    if (in.rel.z + U.cam.z < 1.1 || ruined(R, in.rel + U.cam.xyz)) discard_fragment();
    float3 c = photo.sample(citySampler, in.uv).rgb;
    c = c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); // to linear
    float3 n = normalize(cross(dfdx(in.rel), dfdy(in.rel)));
    n *= dot(n, in.rel) > 0.0 ? -1.0 : 1.0;
    c *= 1.0 - 0.28 * U.atm[3].z;
    c = mix(c, float3(0.78, 0.82, 0.88), U.atm[3].y * smoothstep(0.55, 0.9, n.z) * 0.78);
    float3 paint = c, face = n;
    // The photos have the light and shade of their day: nearly as level ground.
    n = normalize(mix(float3(0.0, 0.0, 1.0), n, 0.2));
    c *= (U.sun.rgb * max(dot(n, SUN_DIR), 0.0) + mix(U.skyDown.rgb, U.skyUp.rgb, 0.5 + 0.5 * n.z)) * (1.0 - 0.58 * cloudShade(U, map, in.rel + U.cam.xyz));
    if (U.skyDown.w > 0.0) {
        float3 p = in.rel + U.cam.xyz;
        c += U.skyDown.w * (lampLight(lamps, p) * (0.35 + 1.6 * paint) + cityWindows(p, face, paint, dx, dy, dz));
    }
    return float4(encoded(atmHaze(U, c, in.rel)), 1.0);
}

// ---------- Sky ----------
fragment float4 skyFragment(FullOut in [[stage_in]], constant FrameU &U [[buffer(0)]], texture2d<float> dice [[texture(2)]]) {
    float3 d = normalize(viewRay(U, in.uv)), c = atmSky(U, d);
    float m = max(dot(d, SUN_DIR), 0.0), over = U.atm[2].w, time = U.cam.w;
    // Thin high clouds at 11 km, always above the aircraft.
    if (d.z > 0.015 && over < 1.0) {
        float2 p = (U.cam.xy + d.xy / d.z * (11000.0 - U.cam.z) + time * float2(14.0, 5.0)) / 9000.0;
        float cover = smoothstep(0.42, 0.62, fbm(dice, p * 0.22 + 11.0, 4)); // patches of cloud and clear sky
        if (cover > 0.0) {
            float warp = fbm(dice, p * 0.7 + 3.1, 4), n = fbm(dice, float2(p.x * 0.7 + warp, p.y * 1.7 - warp), 5); // stretched into streaks
            float a = smoothstep(0.38, 0.85, n) * cover * smoothstep(0.015, 0.16, d.z) * 0.8 * (1.0 - over);
            c = mix(c, float3(0.86, 0.89, 0.93) * DAYLIGHT + SUN_GLOW * U.atm[1].w * 0.3 * pow(m, 12.0), a);
        }
    }
    // The low ones of bad weather. The horizon stays clear of them: the haze hides it.
    if (over > 0.0 && d.z > 0.01) {
        float2 p = (U.cam.xy + d.xy / d.z * (max(5200.0 - U.cam.z, 300.0)) + time * float2(26.0, 11.0)) / 3400.0;
        float n = fbm(dice, p + 0.6 * fbm(dice, p * 1.7 + 4.0, 4), 5), a = smoothstep(0.72 - 0.75 * over, 1.0 - 0.75 * over, n) * smoothstep(0.02, 0.22, d.z);
        float3 cloud = U.atm[2].rgb * (0.62 + 0.85 * n) + SUN_GLOW * U.atm[1].w * 0.35 * pow(m, 8.0) + float3(0.7, 0.75, 0.95) * U.atm[3].x * (0.4 + n);
        c = mix(c, cloud, a);
        m *= 1.0 - 0.0006 * a; // no sun's disc through them
    }
    // Stars, where neither clouds nor haze hide them.
    float dark = smoothstep(0.3, 0.08, DAYLIGHT) * (1.0 - over) * smoothstep(0.05, 0.35, d.z);
    if (dark > 0.0) {
        float3 q = d * 210.0, cell = floor(q);
        float pick = hash21(cell.xy + cell.z * 17.3);
        float3 at = fract(q) - 0.5 - 0.3 * (float3(hash21(cell.yz), hash21(cell.zx), hash21(cell.xy + 5.0)) - 0.5);
        c += float3(0.85, 0.92, 1.0) * dark * step(0.988, pick) * (0.15 + 0.85 * fract(pick * 977.0)) * smoothstep(0.16, 0.03, length(at));
    }
    c += U.atm[1].w * mix(SUN_GLOW, float3(1.0, 0.95, 0.85), 0.6 * DAYLIGHT) * (smoothstep(0.99985, 0.99995, m) * 4.0 + 0.5 * pow(m, 1500.0));
    return float4(encoded(c) + (hash21(in.position.xy) - 0.5) / 255.0, 1.0); // dither: no banding
}
"""#
