// Paint of the aircraft, compressed by the GPU when it is loaded: ETC2, which every Apple GPU reads, 4 bits a pixel instead of 32.
// (Metal has no compressor of its own.) Blocks of 4 x 4: two halves, each with one colour and four steps of brightness.
let squeezeMSL = #"""
struct SqueezeU { uint width, height, across, level; };
constant int2 STEPS_OF[8] = { int2(2, 8), int2(5, 17), int2(9, 29), int2(13, 42), int2(18, 60), int2(24, 80), int2(33, 106), int2(47, 183) };
struct Half { uint table; uint high; uint low; int error; };
/// The best table and steps for the eight pixels of a half around `c`.
Half bestHalf(thread const int3 *px, int3 c, bool flip, int which) {
    Half best = { 0, 0, 0, INT_MAX };
    for (uint t = 0; t < 8; t++) {
        Half h = { t, 0, 0, 0 };
        for (int k = 0; k < 8; k++) {
            int x = flip ? k & 3 : which * 2 + (k & 1), y = flip ? which * 2 + (k >> 2) : k >> 1;
            int3 p = px[y * 4 + x];
            int least = INT_MAX; uint pick = 0;
            for (uint m = 0; m < 4; m++) {
                int step = (m & 1 ? STEPS_OF[t].y : STEPS_OF[t].x) * (m & 2 ? -1 : 1);
                int3 d = clamp(c + step, 0, 255) - p;
                int e = d.x * d.x * 3 + d.y * d.y * 6 + d.z * d.z; // the eye sees green best
                if (e < least) { least = e; pick = m; }
            }
            h.error += least;
            uint bit = uint(x * 4 + y);
            h.high |= (pick >> 1) << bit;
            h.low |= (pick & 1) << bit;
        }
        if (h.error < best.error) best = h;
    }
    return best;
}
inline uint turnedBytes(uint v) { return v << 24 | (v & 0xff00u) << 8 | (v >> 8 & 0xff00u) | v >> 24; }
kernel void squeeze(uint2 id [[thread_position_in_grid]], constant SqueezeU &S [[buffer(0)]], device uint2 *out [[buffer(1)]], texture2d<float> from [[texture(0)]]) {
    int3 px[16];
    for (uint i = 0; i < 16; i++) px[i] = int3(from.read(min(id * 4 + uint2(i & 3, i >> 2), uint2(S.width, S.height) - 1), S.level).rgb * 255.0 + 0.5);
    uint2 best = 0;
    int least = INT_MAX;
    for (int f = 0; f < 2; f++) {
        bool flip = f == 1;
        float3 a = 0.0, b = 0.0;
        for (int i = 0; i < 16; i++) { if ((flip ? i >> 2 : i & 3) < 2) a += float3(px[i]); else b += float3(px[i]); }
        a /= 8.0; b /= 8.0;
        // Five bits and a small difference if they are alike, or four bits each.
        int3 p = int3(a * 31.0 / 255.0 + 0.5), q = int3(b * 31.0 / 255.0 + 0.5), d = q - p, ca, cb;
        bool close = all(d >= -4) && all(d <= 3);
        uint word;
        if (close) {
            ca = p << 3 | p >> 2; cb = q << 3 | q >> 2;
            uint3 u = uint3(p), v = uint3(d & 7);
            word = u.x << 27 | v.x << 24 | u.y << 19 | v.y << 16 | u.z << 11 | v.z << 8 | 2u;
        } else {
            p = int3(a * 15.0 / 255.0 + 0.5); q = int3(b * 15.0 / 255.0 + 0.5);
            ca = p << 4 | p; cb = q << 4 | q;
            uint3 u = uint3(p), v = uint3(q);
            word = u.x << 28 | v.x << 24 | u.y << 20 | v.y << 16 | u.z << 12 | v.z << 8;
        }
        Half g = bestHalf(px, ca, flip, 0), h = bestHalf(px, cb, flip, 1);
        if (g.error + h.error >= least) continue;
        least = g.error + h.error;
        word |= g.table << 5 | h.table << 2 | uint(flip);
        best = uint2(turnedBytes(word), turnedBytes((g.high | h.high) << 16 | g.low | h.low));
    }
    out[id.y * S.across + id.x] = best;
}
"""#
