// What can be seen through: smoke, tracers, flames, lights, beams, rain, lightning, shadows, the fence. All of it is drawn
// in the last pass, which has no depth buffer: the fragments look up how far the solid scene is, and so fade softly into it.
let airMSL = #"""
/// Metres (along the axis) to the solid scene behind this pixel.
inline float solidAt(constant FrameU &U, depth2d<float> depth, float4 position) { return viewDepth(U, depth.read(uint2(position.xy))); }
inline float2 quadCorner(uint id) { return float2(id & 1 ? 1.0 : -1.0, id & 2 ? 1.0 : -1.0); }

// ---------- Smoke, fire, spray ----------
struct PuffV { float4 at; float4 look; float4 extra; };   // rel, radius; linear colour, alpha; glows, seed, -, -
struct PuffOut { float4 position [[position]]; float2 q; half3 top [[flat]]; half3 bottom [[flat]]; half alpha [[flat]]; float away [[flat]]; float soft [[flat]]; float2 seed [[flat]]; };
vertex PuffOut puffVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]], const device PuffV *puffs [[buffer(1)]], texture2d<float> veil [[texture(0)]], texture2d<float> veilFar [[texture(1)]]) {
    const device PuffV &p = puffs[instance];
    PuffOut o;
    float3 air, glow;
    atmAir(U, p.at.xyz, air, glow);
    // Smoke and dust need light; fire has its own.
    float3 seen = p.look.rgb * (p.extra.x > 0.5 ? 1.0 : DAYLIGHT + U.atm[3].x * 0.5);
    o.top = half3(encoded(seen * 1.18 * air + glow)); // lit from above
    o.bottom = half3(encoded(seen * 0.82 * air + glow));
    float3 v = (U.view * float4(p.at.xyz, 0.0)).xyz;
    float away = max(-v.z, 0.1), px = p.at.w * U.sun.w / away, size = p.at.w * max(1.0, 0.75 / px);
    o.q = quadCorner(id);
    // Seen from very near it would cover everything: it opens up instead.
    o.alpha = half(p.look.a * min(1.0, px / 0.75) * smoothstep(0.3 + p.at.w * 0.2, 1.0 + p.at.w * 1.5, -v.z));
    v.xy += o.q * size;
    o.position = float4(v.xy * U.proj.xy, U.skyUp.w, away);
    if (U.cloud[0].w > 0.5) o.alpha *= half(cloudVeil(veil, veilFar, screenUV(float4((v.xy - o.q * size) * U.proj.xy, 0, away)), away));
    if (-v.z < 0.3 || o.alpha <= 0.002h) o.position = float4(0, 0, -1, 1);
    o.away = away;
    o.soft = max(p.at.w * 0.7, 0.05);
    float a = p.extra.y * 6.2831853;
    o.seed = float2(cos(a), sin(a)) * min(1.0, px * 0.04);
    return o;
}
fragment half4 puffFragment(PuffOut in [[stage_in]], constant FrameU &U [[buffer(0)]], depth2d<float> depth [[texture(2)]], texture2d<float> dice [[texture(3)]]) {
    half r = half(dot(in.q, in.q));
    if (r >= 1.0h) discard_fragment();
    // Lumps, turned differently in every puff, that eat into its edge.
    float2 t = float2(in.q.x * in.seed.x - in.q.y * in.seed.y, in.q.x * in.seed.y + in.q.y * in.seed.x) * 1.9 + in.seed * 37.0;
    half lump = half(0.62 * dice.sample(repeatLinear, t / 256.0, level(0.0)).r + 0.38 * dice.sample(repeatLinear, t * (2.7 / 256.0), level(0.0)).r);
    half a = in.alpha * smoothstep(0.0h, 0.65h, 0.9h - r - 0.95h * (0.62h - lump)) * smoothstep(1.0h, 0.8h, r);
    a *= half(clamp((solidAt(U, depth, in.position) - in.away) / in.soft + 0.35, 0.0, 1.0));
    half up = clamp(half(in.q.y) * 0.5h + 0.1h + 0.8h * lump, 0.0h, 1.0h);
    return half4(mix(in.bottom, in.top, up), min(a, 1.0h));
}

// ---------- Streaks: tracers, flames ----------
struct StreakV { float4 at; float4 axis; float4 core; float4 glow; };   // rel, half width; direction, length; colour, alpha; colour, seen from behind = longer (0) or as it is (1)
struct StreakOut { float4 position [[position]]; float2 q; half3 core [[flat]]; half3 glow [[flat]]; half alpha [[flat]]; float ratio [[flat]]; float away; };
vertex StreakOut streakVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]], const device StreakV *streaks [[buffer(1)]], texture2d<float> veil [[texture(0)]], texture2d<float> veilFar [[texture(1)]]) {
    const device StreakV &s = streaks[instance];
    float dist = max(length(s.at.xyz), 1e-3);
    float3 view = s.at.xyz / dist, axis = s.axis.xyz - view * dot(s.axis.xyz, view);
    // Always facing the camera; seen from behind, the streak shortens to a dot.
    float across = length(axis), len = s.axis.w * across + s.at.w;
    axis = across > 1e-3 ? axis / across : normalize(float3(view.y, -view.x, 1e-4));
    float3 side = cross(view, axis);
    StreakOut o;
    o.q = quadCorner(id);
    float3 p = s.at.xyz + axis * (o.q.x * 0.5 * len) + side * (o.q.y * 0.5 * s.at.w);
    o.position = U.viewProj * float4(p, 1.0);
    o.ratio = len / s.at.w;
    o.core = half3(encoded(s.core.rgb)); o.glow = half3(encoded(s.glow.rgb));
    float4 middle = U.viewProj * float4(s.at.xyz, 1.0);
    o.alpha = half(s.core.a * exp(-U.atm[0].w * dist * 0.6));
    if (U.cloud[0].w > 0.5) o.alpha *= half(cloudVeil(veil, veilFar, screenUV(middle), middle.w));
    o.away = o.position.w;
    return o;
}
fragment half4 streakFragment(StreakOut in [[stage_in]], constant FrameU &U [[buffer(0)]], depth2d<float> depth [[texture(2)]]) {
    // Distance from the middle line of a capsule, in half-widths.
    float r = length(float2(max(abs(in.q.x) * in.ratio - (in.ratio - 1.0), 0.0), in.q.y));
    if (r >= 1.0 || solidAt(U, depth, in.position) < in.away - 0.3) discard_fragment();
    half tail = half(mix(0.25, 1.0, smoothstep(-1.0, 0.5, in.q.x))); // brightest at the front
    // Only a pixel or two wide: its average colour, or the core would break up into dashes.
    float thin = clamp(fwidth(in.q.y) * 1.6 - 0.4, 0.0, 1.0);
    half edge = half(mix(smoothstep(0.12, 0.5, r), 0.6, thin)), body = half(mix(1.0 - smoothstep(0.35, 1.0, r), 0.75, thin));
    return half4(mix(in.core, in.glow, edge), in.alpha * tail * body);
}

// ---------- Lights: added to what is behind ----------
struct GlowV { float4 at; float4 color; };   // rel, radius (m); colour, smallest radius (pixels)
struct GlowOut { float4 position [[position]]; float2 q; half3 color [[flat]]; float away [[flat]]; };
vertex GlowOut glowVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]], const device GlowV *glows [[buffer(1)]], texture2d<float> veil [[texture(0)]], texture2d<float> veilFar [[texture(1)]]) {
    const device GlowV &g = glows[instance];
    float3 air, unused, v = (U.view * float4(g.at.xyz, 0.0)).xyz;
    atmAir(U, g.at.xyz, air, unused);
    float away = max(-v.z, 0.1), px = g.at.w * U.sun.w / away, shown = max(px, g.color.w);
    GlowOut o;
    o.q = quadCorner(id);
    float4 middle = float4(v.xy * U.proj.xy, U.skyUp.w, away);
    o.position = middle + float4(o.q * shown * away * 2.0 * U.screen.zw, 0, 0);
    // Too small to fill its pixels: dimmer, though less than it should be, as the eye sees them.
    float dim = pow(min(1.0, px / g.color.w), 0.7);
    if (U.cloud[0].w > 0.5) dim *= cloudVeil(veil, veilFar, screenUV(middle), away);
    o.color = half3(encoded(g.color.rgb * air * dim));
    o.away = away;
    if (-v.z < 0.5) o.position = float4(0, 0, -1, 1);
    return o;
}
/// Street lamps: they stay in one buffer, so their places are in the world and not relative to the camera.
vertex GlowOut lampVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]], const device GlowV *lamps [[buffer(1)]], texture2d<float> veil [[texture(0)]], texture2d<float> veilFar [[texture(1)]]) {
    GlowV g = lamps[instance];
    float3 air, unused, rel = g.at.xyz - U.cam.xyz, v = (U.view * float4(rel, 0.0)).xyz;
    atmAir(U, rel, air, unused);
    float away = max(-v.z, 0.1), px = g.at.w * U.sun.w / away, shown = max(px, g.color.w);
    GlowOut o;
    o.q = quadCorner(id);
    float4 middle = float4(v.xy * U.proj.xy, U.skyUp.w, away);
    o.position = middle + float4(o.q * shown * away * 2.0 * U.screen.zw, 0, 0);
    float dim = pow(min(1.0, px / g.color.w), 0.8) * U.skyDown.w;
    if (U.cloud[0].w > 0.5) dim *= cloudVeil(veil, veilFar, screenUV(middle), away);
    o.color = half3(encoded(g.color.rgb * air * dim));
    o.away = away;
    if (-v.z < 0.5 || dim < 0.01) o.position = float4(0, 0, -1, 1);
    return o;
}
fragment half4 glowFragment(GlowOut in [[stage_in]], constant FrameU &U [[buffer(0)]], depth2d<float> depth [[texture(2)]]) {
    half r = max(0.0h, 1.0h - half(dot(in.q, in.q)));
    r *= half(clamp((solidAt(U, depth, in.position) - in.away) * 0.5 + 1.5, 0.0, 1.0));
    return half4(in.color * r * (0.4h + 0.6h * r) * r, 0.0h);
}

// ---------- Searchlights ----------
struct BeamV { float4 at; float4 dir; };   // rel, reach; direction, tan of half the width
struct BeamOut { float4 position [[position]]; float x; float along; float away; half veil; };
vertex BeamOut beamVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]], const device BeamV *beams [[buffer(1)]], texture2d<float> veil [[texture(0)]], texture2d<float> veilFar [[texture(1)]]) {
    const device BeamV &b = beams[instance];
    BeamOut o;
    o.along = pow(float(id / 2) / 24.0, 1.7);   // strip of 24 pieces, shorter near the lamp
    o.x = id & 1 ? 1.0 : -1.0;
    float s = o.along * b.at.w, wide = 0.6 + s * b.dir.w;
    float3 p = b.at.xyz + b.dir.xyz * s, side = cross(b.dir.xyz, p);
    float l = length(side);
    p += (l > 1e-3 ? side / l : float3(1, 0, 0)) * wide * o.x;
    o.position = U.viewProj * float4(p, 1.0);
    o.away = o.position.w;
    o.veil = U.cloud[0].w > 0.5 ? half(cloudVeil(veil, veilFar, screenUV(o.position), max(o.away, 0.1))) : 1.0h;
    // From inside the beam a ribbon makes no sense.
    o.veil *= half(smoothstep(1.0, 3.0, l / wide) * exp(-U.atm[0].w * length(p) * 0.5) * U.skyDown.w);
    return o;
}
fragment half4 beamFragment(BeamOut in [[stage_in]], constant FrameU &U [[buffer(0)]], depth2d<float> depth [[texture(2)]]) {
    float middle = 1.0 - in.x * in.x;
    float a = 0.26 * float(in.veil) * middle * (1.0 - smoothstep(0.25, 1.0, in.along)) * smoothstep(20.0, 160.0, in.away);
    a *= clamp((solidAt(U, depth, in.position) - in.away) / 40.0 + 0.5, 0.0, 1.0);
    return half4(half3(0.89h, 0.94h, 1.0h) * half(a) + half((hash21(in.position.xy) - 0.5) / 255.0), 0.0h);
}

// ---------- Rain and snow: a cube of drops that moves with the camera and wraps round ----------
struct RainOut { float4 position [[position]]; float2 q; half alpha; float away; };
vertex RainOut rainVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]]) {
    const float BOX = 56.0;
    uint n = instance * 747796405u + 2891336453u;
    n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u;
    float3 seed = float3(n & 1023u, (n >> 10) & 1023u, (n >> 20) & 1023u) / 1023.0 + float3(instance % 97u, instance % 89u, instance % 83u) * 1e-5;
    float3 p = (fract(seed + U.shift.xyz) - 0.5) * BOX;
    float3 a = (U.view * float4(p, 0.0)).xyz, b = (U.view * float4(p + U.streak.xyz, 0.0)).xyz;
    float2 q = quadCorner(id);
    float3 at = q.x > 0.0 ? b : a, along = b - a;
    float d = max(length(at), 0.1), thin = d * U.streak.w, w = max(U.shift.w, thin);
    float3 side = cross(along, at);
    float s = length(side);
    at += (s > 1e-5 ? side / s : float3(1, 0, 0)) * q.y * w + normalize(along + 1e-5) * q.x * w;
    RainOut o;
    o.q = q;
    o.alpha = half((1.0 - smoothstep(0.3, 0.5, length(p) / BOX)) * smoothstep(0.6, 2.5, d) * min(1.0, 0.35 + U.shift.w / thin));
    o.position = float4(at.xy * U.proj.xy, U.skyUp.w, -at.z);
    o.away = -at.z;
    return o;
}
fragment half4 rainFragment(RainOut in [[stage_in]], constant FrameU &U [[buffer(0)]], depth2d<float> depth [[texture(2)]]) {
    if (solidAt(U, depth, in.position) < in.away) discard_fragment();
    half x2 = half(in.q.x * in.q.x);
    return half4(half3(encoded(U.rain.rgb)), half(U.rain.a) * in.alpha * half(1.0 - in.q.y * in.q.y) * (1.0h - x2 * x2 * x2));
}

// ---------- Lightning ----------
struct BoltOut { float4 position [[position]]; half alpha; float away; };
vertex BoltOut boltVertex(uint id [[vertex_id]], constant FrameU &U [[buffer(0)]], const device packed_float3 *v [[buffer(1)]], constant float4 &at [[buffer(2)]], texture2d<float> veil [[texture(0)]], texture2d<float> veilFar [[texture(1)]]) {
    BoltOut o;
    float3 rel = float3(v[id]) + at.xyz;
    o.position = U.viewProj * float4(rel, 1.0);
    o.away = o.position.w;
    // It shines through a good part of the clouds and the rain.
    float seen = U.cloud[0].w > 0.5 ? cloudVeil(veil, veilFar, screenUV(o.position), max(o.away, 0.1)) : 1.0;
    o.alpha = half(at.w * (0.25 + 0.75 * seen) * exp(-U.atm[0].w * length(rel) * 0.35));
    return o;
}
fragment half4 boltFragment(BoltOut in [[stage_in]], constant FrameU &U [[buffer(0)]], depth2d<float> depth [[texture(2)]]) {
    if (solidAt(U, depth, in.position) < in.away) discard_fragment();
    return half4(half3(0.93h, 0.96h, 1.0h) * in.alpha, 0.0h);
}

// ---------- Shadows and scorch marks: volumes that darken the solid scene inside them ----------
struct DecalV {
    float4 at;       // rel, radius of the volume
    float4 origin;   // rel: what casts it; nothing above this height gets any (.w, rel)
    float4 right;    // of the sun's frame over half the size; softness (part of the size)
    float4 up;       // strength
    float4 slot;     // in the picture of the shapes: corner, size; kind: 0 shadow, 1 soot
};
struct DecalOut { float4 position [[position]]; uint which [[flat]]; };
vertex DecalOut decalVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]], const device DecalV *decals [[buffer(1)]]) {
    const device DecalV &d = decals[instance];
    DecalOut o;
    o.which = instance;
    float2 q = quadCorner(id);
    float3 v = (U.view * float4(d.at.xyz, 0.0)).xyz;
    float dist = length(v), r = d.at.w;
    if (dist < r * 1.6) o.position = float4(q, 0.5, 1.0);   // inside: the whole picture
    else if (-v.z < -r) o.position = float4(0, 0, -1, 1);
    else {
        // A square around the sphere, facing the eye.
        float3 f = v / dist, x = normalize(cross(f, abs(f.y) < 0.9 ? float3(0, 1, 0) : float3(1, 0, 0))), y = cross(x, f);
        float wide = r * dist / sqrt(dist * dist - r * r);
        v += (x * q.x + y * q.y) * wide;
        o.position = float4(v.xy * U.proj.xy, U.skyUp.w, -v.z);
    }
    return o;
}
fragment half4 decalFragment(DecalOut in [[stage_in]], constant FrameU &U [[buffer(0)]], const device DecalV *decals [[buffer(1)]], texture2d<float> veil [[texture(0)]], texture2d<float> veilFar [[texture(1)]],
                             depth2d<float> depth [[texture(2)]], texture2d<float> dice [[texture(3)]], texture2d<half> shapes [[texture(4)]]) {
    const device DecalV &d = decals[in.which];
    float away = solidAt(U, depth, in.position);
    float2 uv = in.position.xy * U.screen.zw;
    float3 p = viewRay(U, uv) * away;
    if (away > 1e6 || p.z > d.origin.w || distance(p, d.at.xyz) > d.at.w) discard_fragment();
    float dark = 0.0;
    if (d.slot.w > 0.5) {
        float3 q = (p - d.at.xyz) / d.at.w;
        float2 w = p.xy + U.cam.xy;
        float r = length(q) + 0.5 * (0.65 * noise2(dice, w * 0.5) + 0.35 * noise2(dice, w * 1.7) - 0.5);
        dark = d.up.w * (1.0 - smoothstep(0.2, 0.75, r));
    } else {
        float3 q = p - d.origin.xyz;
        float2 s = float2(dot(q, d.right.xyz), dot(q, d.up.xyz));
        if (max(abs(s.x), abs(s.y)) > 1.0) discard_fragment();
        // Eight looks in a spiral, turned differently in each pixel: soft edges, softer the higher it flies.
        float turn = fract(52.9829189 * fract(dot(in.position.xy, float2(0.06711056, 0.00583715)))) * 6.2831853, got = 0.0;
        for (int i = 0; i < 8; i++) {
            float a = turn + float(i) * 2.39996, r = d.right.w * sqrt((float(i) + 0.5) / 8.0);
            float2 at = clamp((s + r * float2(cos(a), sin(a))) * float2(0.5, -0.5) + 0.5, 0.01, 0.99);
            got += float(shapes.sample(clampLinear, d.slot.xy + at * d.slot.z, level(0.0)).r);
        }
        dark = d.up.w * got / 8.0;
        if (p.z + U.cam.z < 0.4) dark *= 0.45; // hardly any on water
    }
    float3 air, unused;
    atmAir(U, p, air, unused);
    dark *= air.g;
    if (U.cloud[0].w > 0.5) dark *= cloudVeil(veil, veilFar, uv, away);
    return half4(0.0h, 0.0h, 0.0h, half(1.0 - pow(max(1.0 - dark, 0.0), 1.0 / 2.2)));
}

// ---------- The edge of the area: a faint grid in the air, only from nearby ----------
struct FenceOut { float4 position [[position]]; float3 rel; float2 grid; };
vertex FenceOut fenceVertex(uint id [[vertex_id]], constant FrameU &U [[buffer(0)]]) {
    const float R = U.fence.x;
    // An arc of the circle near the camera, 96 pieces.
    float middle = atan2(U.cam.y, U.cam.x), arc = min(3.14159, 1100.0 / R), a = middle + (float(id / 2) / 96.0 * 2.0 - 1.0) * arc;
    float z = clamp(U.cam.z + (id & 1 ? 900.0 : -900.0), -50.0, 12000.0);
    FenceOut o;
    o.rel = float3(R * cos(a), R * sin(a), z) - U.cam.xyz;
    o.grid = float2(a * R, z) / 50.0;
    o.position = U.viewProj * float4(o.rel, 1.0);
    return o;
}
fragment half4 fenceFragment(FenceOut in [[stage_in]], constant FrameU &U [[buffer(0)]], depth2d<float> depth [[texture(2)]]) {
    float2 e = abs(fract(in.grid) - 0.5) / fwidth(in.grid);
    float line = 1.0 - min(min(e.x, e.y) / 1.6, 1.0), dist = length(in.rel);
    float a = (1.0 - smoothstep(150.0, 850.0, dist)) * (0.75 + 0.25 * sin(U.fence.y * 4.0 - in.grid.y)) * (0.07 + 0.5 * line);
    a *= clamp((solidAt(U, depth, in.position) - in.position.w * 0.0 - dot(in.rel, -float3(U.view[0].z, U.view[1].z, U.view[2].z))) / 6.0 + 0.5, 0.0, 1.0);
    return half4(1.0h, 0.6h, 0.51h, half(a));
}
"""#
