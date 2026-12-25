// The shaders are Swift strings, compiled once when the renderer is made (ShaderLibrary.swift says why).
// This part comes first: the uniforms, the noise, the air, the map of the clouds.
let commonMSL = #"""
#include <metal_stdlib>
using namespace metal;

// The same as in Uniforms.swift. "rel" = world position minus the camera's: small numbers near the camera, so no jitter.
struct FrameU {
    float4x4 viewProj;      // rel -> clip, reversed and infinite: depth = near / distance
    float4x4 view;          // rel -> view (looks along -Z)
    float4 cam;             // eye in the world, seconds
    float4 atm[6];          // the air: combat/src/sky.ts, uAtm
    float4 cloud[3];        // combat/src/clouds.ts, uCloud
    float4 sun;             // light of the sun or the moon on white, pixels per metre at 1 m
    float4 skyUp;           // light of the sky from above, near plane
    float4 skyDown;         // and from below, night 0..1
    float4 screen;          // size of the 3D picture, 1 / size
    float4 proj;            // P00, P11, tan(half fov) across and up
    float4 veil;            // size of the picture of the clouds, steps, length of the steps
    float4 cloudSun, cloudHigh, cloudLow;
    float4 rain;            // colour, strength
    float4 shift;           // of the cube of drops, half width of a drop
    float4 streak;          // what a drop moves while seen, half a pixel at 1 m
    float4 fence;           // radius, seconds
};
struct SeaU { float4 rings[10]; float4 wakes[12]; float4 mask; float4 grid; };

#define SUN_DIR U.atm[5].xyz
#define SUN_GLOW U.atm[4].yzw
#define DAYLIGHT U.atm[4].x

constexpr sampler repeatLinear(filter::linear, mip_filter::linear, address::repeat);
constexpr sampler clampLinear(filter::linear, address::clamp_to_edge);
constexpr sampler gatherer(filter::nearest, address::repeat);
constexpr sampler photoSampler(filter::linear, mip_filter::linear, address::clamp_to_edge, max_anisotropy(4));
constexpr sampler skinSampler(filter::linear, mip_filter::linear, address::repeat, max_anisotropy(4));

float hash21(float2 p) {
    float3 q = fract(float3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
/// Random numbers at the corners of a cell, with a single fetch: (0,0) (1,0) (0,1) (1,1).
inline float4 corners(texture2d<float> dice, float2 i) {
    float4 g = dice.gather(gatherer, (i + 1.0) / 256.0);
    return g.wzxy;
}
float noise2(texture2d<float> dice, float2 p) {
    float2 i = floor(p), f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    float4 c = corners(dice, i);
    return mix(mix(c.x, c.y, f.x), mix(c.z, c.w, f.x), f.y);
}
float fbm(texture2d<float> dice, float2 p, int octaves) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < octaves; i++) { s += a * noise2(dice, p); p = float2(1.6 * p.x - 1.2 * p.y, 1.2 * p.x + 1.6 * p.y) + 7.3; a *= 0.5; }
    return s;
}

/// Pictures are stored and blended gamma-encoded, as in the web game: no banding in the darks, and the smoke was tuned like that.
inline float3 encoded(float3 c) {
    c = max(c, 0.0);
    return select(1.055 * pow(c, 1.0 / 2.4) - 0.055, 12.92 * c, c <= 0.0031308);
}
inline float3 decoded(float3 c) { return select(pow((c + 0.055) / 1.055, 2.4), c / 12.92, c <= 0.04045); }

/// Radiance of the clear sky towards a unit direction, without the sun's disc.
float3 atmSky(constant FrameU &U, float3 d) {
    float h = max(d.z, 0.0);
    float3 c = mix(U.atm[0].rgb, U.atm[1].rgb, 1.0 - exp(-3.4 * h));
    float m = max(dot(d, SUN_DIR), 0.0), m2 = m * m, m8 = m2 * m2 * m2 * m2;
    return c + SUN_GLOW * U.atm[1].w * (0.10 * m2 * m2 + 0.16 * m8 * m8 * m8) + float3(0.55, 0.6, 0.75) * U.atm[3].x;
}
/// What the air between the eye and `rel` lets through and what it adds. Haze is densest low down; the blue goes first.
void atmAir(constant FrameU &U, float3 rel, thread float3 &T, thread float3 &glow) {
    const float H = 1900.0;
    float dist = max(length(rel), 0.01), k = rel.z / H;
    float avg = abs(k) < 1e-3 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k;
    float od = exp(-max(U.cam.z, 0.0) / H) * avg * dist;
    T = exp(-float3(1.3e-5, 1.8e-5, 2.9e-5) * od) * (1.0 - smoothstep(80000.0, 165000.0, dist)) * exp(-U.atm[0].w * dist);
    float3 d = rel / dist;
    glow = atmSky(U, normalize(float3(d.xy, max(d.z, 0.0)) + float3(0, 0, 1e-5))) * (1.0 - T);
}
float3 atmHaze(constant FrameU &U, float3 color, float3 rel) {
    float3 T, glow;
    atmAir(U, rel, T, glow);
    return color * T + glow;
}

/// How much cloud there is over a place (0..1), and how tall.
inline float2 cloudOver(constant FrameU &U, texture2d<float> map, float2 p) {
    float4 m = map.sample(repeatLinear, (p - U.cloud[1].xy) / 12000.0, level(0.0));
    return float2(smoothstep(1.0 - U.cloud[0].z, 1.3 - U.cloud[0].z, m.r), m.g);
}
/// Share of the sun's light that they keep from a place below them.
float cloudShade(constant FrameU &U, texture2d<float> map, float3 p) {
    float up = U.cloud[0].x + 0.2 * U.cloud[0].y - p.z;
    if (U.cloud[0].w < 0.5 || up < 0.0) return 0.0;
    return smoothstep(0.1, 0.75, cloudOver(U, map, p.xy + SUN_DIR.xy / max(SUN_DIR.z, 0.25) * up).x) * U.atm[1].w;
}
/// How much of something `far` away gets through the clouds that have been drawn, given where it is on the screen.
inline float cloudVeil(texture2d<float> veil, texture2d<float> veilFar, float2 uv, float far) {
    float a = veil.sample(clampLinear, uv, level(0.0)).a;
    float at = veilFar.sample(clampLinear, uv, level(0.0)).r * 24000.0;
    return 1.0 - a * smoothstep(at * 0.85, at * 1.05 + 20.0, far);
}
inline float2 screenUV(float4 clip) { return clamp(float2(clip.x, -clip.y) / max(clip.w, 0.01) * 0.5 + 0.5, 0.0, 1.0); }
/// Metres along the camera's axis, from what the depth buffer holds.
inline float viewDepth(constant FrameU &U, float d) { return d <= 0.0 ? 1e7 : U.skyUp.w / d; }
/// From the eye through a point of the picture (0..1, y down), 1 m deep; rel frame.
inline float3 viewRay(constant FrameU &U, float2 uv) {
    float3 v = float3((uv.x * 2.0 - 1.0) * U.proj.z, (1.0 - uv.y * 2.0) * U.proj.w, -1.0);
    return v * float3x3(U.view[0].xyz, U.view[1].xyz, U.view[2].xyz); // transposed = back
}

struct FullOut { float4 position [[position]]; float2 uv; };
/// One triangle over the whole picture, as far away as it gets.
vertex FullOut fullVertex(uint id [[vertex_id]]) {
    FullOut o;
    float2 p = float2(id == 1 ? 3.0 : -1.0, id == 2 ? 3.0 : -1.0);
    o.position = float4(p, 0.0, 1.0);
    o.uv = float2(p.x, -p.y) * 0.5 + 0.5;
    return o;
}
"""#
