// Aircraft and everything else made of a Model: one draw call for all of a kind. The parts of a model are in one
// buffer; each vertex knows its part, and moves or disappears with it.
let modelsMSL = #"""
struct ModelV { packed_float3 p; packed_float3 n; packed_float2 uv; };
struct PartU {
    float4 pivot;   // motion: 0 fixed, 1 propeller, 2 disc, 3 pitch, 4 roll, 5 yaw, 6 gas cell
    float4 axis;    // largest angle
    float4 color;   // opacity
    float4 look;    // roughness, metallic, textured, number of the engine or cell
    int4 ids;       // section + 1, or 0
};
struct InstU {
    float4 row0, row1, row2;  // body -> rel
    float4 controls;          // pitch, roll, yaw, angle of the propellers
    float4 light;             // share of the sun, damage 0..1, light of a searchlight, how fast the propellers turn 0..1
    uint4 bits;               // missing sections, dead engines, burnt cells, only these sections (0 = all)
};
struct ModelOut {
    float4 position [[position]];
    float3 rel; float3 normal; float2 uv; float3 body;
    half3 air; half3 glow;
    half4 color [[flat]]; half4 look [[flat]]; half4 light [[flat]];
};
inline float3 turned(float3 v, float3 axis, float angle) {
    float c, s = sincos(angle, c);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}
/// The vertex in the body frame, moved with its part; false = the part isn't there.
bool posed(const device ModelV &v, constant PartU &part, const device InstU &inst, thread float3 &p, thread float3 &n) {
    p = float3(v.p); n = float3(v.n);
    uint section = uint(part.ids.x), number = uint(part.look.w);
    if (section > 0 && (inst.bits.x >> (section - 1) & 1)) return false;
    if (inst.bits.w > 0 && (section == 0 || !(inst.bits.w >> (section - 1) & 1))) return false;
    int motion = int(part.pivot.w);
    if (motion == 0) return true;
    bool dead = number < 32 && (inst.bits.y >> number & 1);
    float angle = 0.0;
    switch (motion) {
        case 1: angle = dead ? 0.7 + float(number) : inst.controls.w * (number % 2 ? -1.0 : 1.0); break;
        case 2: return !dead && inst.light.w > 0.02;
        case 3: angle = inst.controls.x * part.axis.w; break;
        case 4: angle = inst.controls.y * part.axis.w; break;
        case 5: angle = inst.controls.z * part.axis.w; break;
        case 6: return !(number < 32 && (inst.bits.z >> number & 1));
    }
    p = turned(p - part.pivot.xyz, part.axis.xyz, angle) + part.pivot.xyz;
    n = turned(n, part.axis.xyz, angle);
    return true;
}
ModelOut modelPoint(uint id, uint instance, constant FrameU &U, const device ModelV *v, const device ushort *partOf, constant PartU *parts, const device InstU *insts) {
    constant PartU &part = parts[partOf[id]];
    const device InstU &inst = insts[instance];
    ModelOut o;
    float3 p, n;
    if (!posed(v[id], part, inst, p, n)) { o = ModelOut(); o.position = float4(0, 0, -1, 1); return o; } // behind the far plane: cut off
    o.rel = float3(dot(inst.row0, float4(p, 1)), dot(inst.row1, float4(p, 1)), dot(inst.row2, float4(p, 1)));
    o.normal = float3(dot(inst.row0.xyz, n), dot(inst.row1.xyz, n), dot(inst.row2.xyz, n));
    o.position = U.viewProj * float4(o.rel, 1.0);
    o.uv = float2(v[id].uv);
    o.body = p;
    float3 T, glow;
    atmAir(U, o.rel, T, glow);
    o.air = half3(T); o.glow = half3(glow);
    o.color = half4(part.color); o.look = half4(part.look); o.light = half4(inst.light);
    if (int(part.pivot.w) == 2) o.color.a *= smoothstep(0.02h, 0.3h, o.light.w);
    return o;
}
vertex ModelOut modelVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]],
                            const device ModelV *v [[buffer(2)]], const device ushort *partOf [[buffer(3)]], constant PartU *parts [[buffer(4)]], const device InstU *insts [[buffer(5)]]) {
    return modelPoint(id, instance, U, v, partOf, parts, insts);
}
/// Soot in patches that grow; all black when it is destroyed.
inline void sooted(ModelOut in, texture2d<float> dice, thread half3 &base, thread half &rough, thread half &metal) {
    half damage = in.light.y;
    if (damage > 0.02h) {
        float n = 0.6 * noise2(dice, in.body.xz * 1.7 + in.body.y * 0.6) + 0.4 * noise2(dice, in.body.xy * 4.3);
        half soot = half(smoothstep(1.02 - 0.75 * float(damage), 1.25 - 0.75 * float(damage), n + 0.35)) * 0.85h;
        soot = max(soot, half(smoothstep(0.93, 1.0, float(damage))) * 0.88h);
        base = mix(base, half3(0.02h, 0.018h, 0.016h), soot);
        rough = mix(rough, 0.9h, soot); metal *= 1.0h - soot;
    }
}
/// `dim`: how much of the light reaches it.
half4 lit(ModelOut in, constant FrameU &U, float3 N, float3 V, half3 base, half rough, half metal, float dim) {
    float nl = max(dot(N, SUN_DIR), 0.0), nv = max(dot(N, V), 0.05), r = float(rough);
    float3 sun = U.sun.rgb * float(in.light.x), paint = float3(base);
    float3 mean = 0.5 * (U.atm[0].rgb + U.atm[1].rgb), under = float3(0.12, 0.13, 0.09) * DAYLIGHT;
    float3 around = mix(U.skyDown.rgb, U.skyUp.rgb, 0.5 + 0.5 * N.z) + 0.55 * mix(under, mean, 0.5 + 0.5 * N.z);
    float3 c = paint * (1.0 - float(metal)) * (sun * nl + around);
    // What it mirrors: the sun, the sky above and the ground below, more blurred the rougher it is.
    float3 f0 = mix(float3(0.04), paint, float(metal)), h = normalize(V + SUN_DIR), R = reflect(-V, N);
    float nh = max(dot(N, h), 0.0), a2 = pow(r, 4.0), k = (r + 1.0) * (r + 1.0) / 8.0;
    float D = a2 / max(pow(nh * nh * (a2 - 1.0) + 1.0, 2.0), 1e-5), G = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
    float3 F = f0 + (1.0 - f0) * pow(1.0 - max(dot(h, V), 0.0), 5.0);
    c += min(sun * nl * D * G * F, 4.0);
    float blur = 0.04 + 0.7 * r;
    float3 mirrored = mix(mix(under, mean, smoothstep(-blur, blur, R.z)), mix(under, atmSky(U, normalize(float3(R.xy, max(R.z, 0.0)) + float3(0, 0, 1e-4))), smoothstep(-blur, blur, R.z)), 1.0 - r);
    float3 Fe = f0 + (max(float3((1.0 - r) * (1.0 - 0.7 * r)), f0) - f0) * pow(1.0 - nv, 5.0);
    c += mirrored * Fe * (1.0 - 0.35 * r);
    // In the beam of a searchlight.
    c += (paint + 0.04) * float3(0.78, 0.88, 1.0) * float(in.light.z) * (0.35 + 0.65 * max(-N.z, 0.0));
    half alpha = in.color.a;
    c *= dim;
    c = c * float3(in.air) + float3(in.glow);
    if (alpha < 0.99h) alpha = half(min(1.0, float(alpha) + (alpha > 0.15h ? 0.5 * pow(1.0 - nv, 4.0) : 0.0))); // glass
    return half4(half3(encoded(c)), alpha);
}

fragment half4 modelFragment(ModelOut in [[stage_in]], constant FrameU &U [[buffer(0)]], texture2d<half> livery [[texture(0)]], texture2d<float> dice [[texture(2)]]) {
    float3 V = normalize(-in.rel), N = normalize(in.normal);
    if (max3(in.color.r, in.color.g, in.color.b) > 1.0h) return half4(half3(encoded(min(float3(in.color.rgb), 1.0) * float3(in.air) + float3(in.glow))), in.color.a); // shines by itself
    half3 base = in.look.z > 0.5h ? livery.sample(skinSampler, in.uv).rgb : in.color.rgb;
    half rough = clamp(in.look.x, 0.08h, 1.0h), metal = in.look.y;
    sooted(in, dice, base, rough, metal);
    return lit(in, U, N, V, base, rough, metal, 1.0);
}

// ---------- Aircraft with holes in their skin (Torn.swift) ----------
struct HoleU {
    float4 at;      // middle, radius
    float4 out;     // way out of the skin, how deep it cuts
    float4 edge;    // seed, raggedness, material (0 metal, 1 fabric, 2 wood), how far the soot reaches
    float4 inside;  // colour of the inside
};
struct TornOut {
    float4 position [[position]];
    float3 rel; float3 normal; float2 uv; float3 body; float3 rest;
    half3 air; half3 glow;
    half4 color [[flat]]; half4 look [[flat]]; half4 light [[flat]];
    uint2 range [[flat]];
    float3 row0 [[flat]]; float3 row1 [[flat]]; float3 row2 [[flat]];
};
/// Uneven, with a few narrow cracks running outwards; the same as `jag` in Torn.swift.
inline float jagged(float a, float s) {
    float c = 1.0 - abs(sin(2.5 * a + s * 1.3 + 0.35 * sin(2.0 * a + s))), k = 1.0 - abs(sin(5.5 * a + s * 2.9 + 0.3 * sin(3.0 * a)));
    return 0.42 * sin(2.0 * a + s) + 0.3 * sin(3.0 * a + s * 1.7) + 0.22 * sin(7.0 * a + s * 2.3) + 0.12 * sin(17.0 * a + s * 3.1) + 1.5 * c * c * c * c + 0.7 * k * k * k - 0.4;
}
vertex TornOut tornVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]],
                          const device ModelV *v [[buffer(2)]], const device ushort *partOf [[buffer(3)]], constant PartU *parts [[buffer(4)]], const device InstU *insts [[buffer(5)]],
                          const device uint2 *ranges [[buffer(6)]]) {
    ModelOut m = modelPoint(id, instance, U, v, partOf, parts, insts);
    const device InstU &inst = insts[instance];
    TornOut o;
    o.position = m.position; o.rel = m.rel; o.normal = m.normal; o.uv = m.uv; o.body = m.body; o.air = m.air; o.glow = m.glow; o.color = m.color; o.look = m.look; o.light = m.light;
    o.rest = float3(v[id].p);
    o.range = partOf[id] < 128 ? ranges[partOf[id]] : uint2(0);
    o.row0 = inst.row0.xyz; o.row1 = inst.row1.xyz; o.row2 = inst.row2.xyz;
    return o;
}
fragment half4 tornFragment(TornOut t [[stage_in]], bool front [[front_facing]], constant FrameU &U [[buffer(0)]], const device HoleU *holes [[buffer(6)]],
                            texture2d<half> livery [[texture(0)]], texture2d<float> dice [[texture(2)]]) {
    float to = 1e3, near = 1e3, soot = 0.0;
    uint by = t.range.x;
    float3 away = 0.0;
    for (uint i = t.range.x; i < t.range.x + t.range.y; i++) {
        float3 v = t.rest - holes[i].at.xyz, n = holes[i].out.xyz;
        float whole = length(v), r = holes[i].at.w;
        if (whole - r < near) { near = whole - r; by = i; }
        float h = dot(v, n);
        if (abs(h) > holes[i].out.w || whole > r * 2.0 + 1.6) continue;
        float3 q = v - n * h, u = normalize(cross(n, abs(n.x) < 0.8 ? float3(1, 0, 0) : float3(0, 1, 0)));
        float l = length(q), e = l - r * (1.0 + holes[i].edge.y * jagged(atan2(dot(q, cross(n, u)), dot(q, u)), holes[i].edge.x));
        soot = max(soot, 1.0 - e / max(holes[i].edge.w, 0.001));
        if (e < to) away = q / max(l, 1e-4);
        float k = r * 0.3, m = max(k - abs(to - e), 0.0) / k;
        to = min(to, e) - m * m * k * 0.25;
    }
    if (to < 0.0) discard_fragment();
    ModelOut in;
    in.position = t.position; in.rel = t.rel; in.normal = t.normal; in.uv = t.uv; in.body = t.body; in.air = t.air; in.glow = t.glow; in.color = t.color; in.look = t.look; in.light = t.light;
    if (max3(in.color.r, in.color.g, in.color.b) > 1.0h) return half4(half3(encoded(min(float3(in.color.rgb), 1.0) * float3(in.air) + float3(in.glow))), in.color.a);
    float3 V = normalize(-in.rel), N = normalize(in.normal) * (front ? 1.0 : -1.0);
    half3 base = in.look.z > 0.5h ? livery.sample(skinSampler, in.uv).rgb : in.color.rgb;
    half rough = clamp(in.look.x, 0.08h, 1.0h), metal = in.look.y;
    float dim = 1.0;
    if (t.range.y > 0 && !front) {
        base = half3(holes[by].inside.rgb) * half(0.72 + 0.4 * noise2(dice, t.rest.xz * 9.0 + t.rest.y * 5.0));
        rough = 0.75h; metal = 0.0h; dim = 0.3;
    } else if (front && t.range.y > 0 && (soot > 0.0 || to < 0.12)) {
        float n = noise2(dice, t.rest.xz * 34.0 + t.rest.y * 21.0), wide = noise2(dice, t.rest.xz * 7.0 + t.rest.y * 4.3), style = holes[by].edge.z;
        half bare = half(smoothstep(0.004, 0.0, to - 0.045 * n * n * n * (0.3 + 1.6 * wide)));
        half3 under = style < 0.5 ? half3(0.42h, 0.44h, 0.46h) : style < 1.5 ? half3(0.42h, 0.34h, 0.22h) : half3(0.42h, 0.27h, 0.13h);
        base = mix(base, under * half(0.75 + 0.5 * n), bare);
        float s = clamp(soot, 0.0, 1.0);
        half burnt = half(clamp(s * s * (0.35 + 1.1 * wide), 0.0, 0.88)) * (1.0h - 0.6h * bare);
        base = mix(base, half3(0.014h, 0.012h, 0.01h), burnt);
        rough = mix(mix(rough, style < 0.5 ? 0.38h : 0.9h, bare), 0.92h, burnt);
        metal = mix(metal, style < 0.5 ? 0.85h : 0.0h, bare) * (1.0h - burnt);
        // The skin sinks towards the hole.
        if (to < 0.12) N = normalize(N - float3(dot(t.row0, away), dot(t.row1, away), dot(t.row2, away)) * 0.7 * smoothstep(0.1, 0.0, to));
    }
    sooted(in, dice, base, rough, metal);
    return lit(in, U, N, V, base, rough, metal, dim);
}
/// What the holes uncover: `uv` is how bright it is and the number of its colour.
fragment half4 boneFragment(ModelOut in [[stage_in]], bool front [[front_facing]], constant FrameU &U [[buffer(0)]], constant float4 *tints [[buffer(6)]], texture2d<float> dice [[texture(2)]]) {
    float3 N = normalize(in.normal) * (front ? 1.0 : -1.0);
    half3 base = half3(tints[int(in.uv.y + 0.5)].rgb * in.uv.x);
    half rough = 0.55h, metal = 0.35h;
    sooted(in, dice, base, rough, metal);
    in.color.a = 1.0h;
    return lit(in, U, N, normalize(-in.rel), base, rough, metal, 1.0);
}

// ---------- Their shape as the sun sees it, for the shadows ----------
struct ShapeU { float4 right, up; };   // sun's frame, divided by half the size; .w: offset of the middle
struct ShapeOut { float4 position [[position]]; };
vertex ShapeOut shapeVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant ShapeU &S [[buffer(1)]],
                            const device ModelV *v [[buffer(2)]], const device ushort *partOf [[buffer(3)]], constant PartU *parts [[buffer(4)]], const device InstU *insts [[buffer(5)]]) {
    constant PartU &part = parts[partOf[id]];
    const device InstU &inst = insts[instance];
    ShapeOut o;
    float3 p, n;
    if (!posed(v[id], part, inst, p, n) || part.color.w < 0.3) { o.position = float4(0, 0, -1, 1); return o; }
    float3 w = float3(dot(inst.row0.xyz, p), dot(inst.row1.xyz, p), dot(inst.row2.xyz, p)); // about its own centre
    o.position = float4(dot(w, S.right.xyz), dot(w, S.up.xyz), 0.5, 1.0);
    return o;
}
fragment half4 shapeFragment() { return half4(1.0h); }
"""#
