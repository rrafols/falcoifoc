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
vertex ModelOut modelVertex(uint id [[vertex_id]], uint instance [[instance_id]], constant FrameU &U [[buffer(0)]],
                            const device ModelV *v [[buffer(2)]], const device ushort *partOf [[buffer(3)]], constant PartU *parts [[buffer(4)]], const device InstU *insts [[buffer(5)]]) {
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
fragment half4 modelFragment(ModelOut in [[stage_in]], constant FrameU &U [[buffer(0)]], texture2d<half> livery [[texture(0)]], texture2d<float> dice [[texture(2)]]) {
    float3 V = normalize(-in.rel), N = normalize(in.normal);
    if (max3(in.color.r, in.color.g, in.color.b) > 1.0h) return half4(half3(encoded(min(float3(in.color.rgb), 1.0) * float3(in.air) + float3(in.glow))), in.color.a); // shines by itself
    half3 base = in.look.z > 0.5h ? livery.sample(skinSampler, in.uv).rgb : in.color.rgb;
    half rough = clamp(in.look.x, 0.08h, 1.0h), metal = in.look.y, damage = in.light.y;
    // Soot in patches that grow; all black when it is destroyed.
    if (damage > 0.02h) {
        float n = 0.6 * noise2(dice, in.body.xz * 1.7 + in.body.y * 0.6) + 0.4 * noise2(dice, in.body.xy * 4.3);
        half soot = half(smoothstep(1.02 - 0.75 * float(damage), 1.25 - 0.75 * float(damage), n + 0.35)) * 0.85h;
        soot = max(soot, half(smoothstep(0.93, 1.0, float(damage))) * 0.88h);
        base = mix(base, half3(0.02h, 0.018h, 0.016h), soot);
        rough = mix(rough, 0.9h, soot); metal *= 1.0h - soot;
    }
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
    c = c * float3(in.air) + float3(in.glow);
    if (alpha < 0.99h) alpha = half(min(1.0, float(alpha) + (alpha > 0.15h ? 0.5 * pow(1.0 - nv, 4.0) : 0.0))); // glass
    return half4(half3(encoded(c)), alpha);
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
