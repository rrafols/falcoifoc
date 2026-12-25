// Clouds with a volume, at low resolution: combat/src/clouds.ts. And a cheap version of three flat layers.
let cloudsMSL = #"""
constant bool FLAT_CLOUDS [[function_constant(0)]];

// ---------- Their shape, worked out once: r heaps, g the frayed edges. Both repeat. ----------
float3 hash33(float3 p) {
    uint3 q = uint3(p) * uint3(1597334673u, 3812015801u, 2798796415u);
    uint n = q.x ^ q.y ^ q.z;
    return float3((uint3(n) * uint3(1597334673u, 3812015801u, 2798796415u)) >> 8) / 16777215.0;
}
float3 wrapped(float3 v, float n) { return v - n * floor(v / n); }
float worley(float3 p, float n) {
    p *= n;
    float3 i = floor(p), f = p - i;
    float d = 1.0;
    for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) {
        float3 o = float3(x, y, z), v = o + hash33(wrapped(i + o + n, n) + 3.0) - f;
        d = min(d, dot(v, v));
    }
    return 1.0 - min(1.0, sqrt(d));
}
float knot(float3 i, float3 o, float3 f, float n) { return dot(hash33(wrapped(i + o, n) + 91.0) * 2.0 - 1.0, f - o); }
float perlin(float3 p, float n) {
    p *= n;
    float3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(knot(i, float3(0, 0, 0), f, n), knot(i, float3(1, 0, 0), f, n), u.x), mix(knot(i, float3(0, 1, 0), f, n), knot(i, float3(1, 1, 0), f, n), u.x), u.y),
               mix(mix(knot(i, float3(0, 0, 1), f, n), knot(i, float3(1, 0, 1), f, n), u.x), mix(knot(i, float3(0, 1, 1), f, n), knot(i, float3(1, 1, 1), f, n), u.x), u.y), u.z);
}
kernel void cloudNoise(uint3 id [[thread_position_in_grid]], texture3d<float, access::write> out [[texture(0)]]) {
    float3 p = (float3(id) + 0.5) / float(out.get_width());
    float smoke = 0.5 + 0.5 * (perlin(p, 4.0) + 0.5 * perlin(p, 8.0) + 0.25 * perlin(p, 16.0)) * 1.3;
    float heaps = 0.6 * worley(p, 5.0) + 0.27 * worley(p, 10.0) + 0.13 * worley(p, 20.0);
    float frayed = 0.6 * worley(p, 9.0) + 0.27 * worley(p, 18.0) + 0.13 * worley(p, 32.0);
    out.write(float4(clamp(mix(heaps, smoke, 0.35) * 1.5 - 0.3, 0.0, 1.0), frayed, 0.0, 1.0), id);
}

// ---------- Drawing ----------
constant float THICK_AIR = 0.03; // 1/m in the densest part
constant float CLOUD_FAR = 24000.0;

/// 0..1; h: height in the cloud; gap: m to the nearest cloud, at least.
float density(constant FrameU &U, texture2d<float> map, texture3d<float> shape, float3 p, float detail, thread float &h, thread float &gap) {
    float2 m = cloudOver(U, map, p.xy);
    h = (p.z - U.cloud[0].x - 260.0 * (1.0 - m.y) - 110.0 * (1.0 - m.x)) / (U.cloud[0].y * mix(0.4, 1.0, m.y) * mix(0.45, 1.0, m.x));
    gap = max(0.0, h - 1.0) * U.cloud[0].y * 0.2;
    if (m.x <= 0.0 || h <= 0.0 || h >= 1.0) return 0.0;
    float cover = m.x * smoothstep(0.0, 0.08, h) * (1.0 - h * h);
    float3 q = float3(p.xy - U.cloud[1].xy, p.z) / 1700.0;
    float d = shape.sample(repeatLinear, q, level(0.0)).r - 1.0 + cover;
    if (d <= 0.0) { gap = -d * 60.0; return 0.0; }
    d /= max(cover, 0.1);
    // The frayed edges fade with distance, before they get smaller than a pixel and flicker.
    if (detail > 0.0) d -= (1.0 - shape.sample(repeatLinear, q * 5.3 + float3(0.0, 0.0, -U.cloud[1].z * 0.0006), level(0.0)).g) * 0.55 * (1.0 - d) * detail;
    return clamp(d * 1.6, 0.0, 1.0);
}
inline float detailAt(float t) { return 1.0 - smoothstep(6000.0, 12000.0, t); }

/// Light that comes out of a bit of cloud towards the eye.
float3 cloudLight(constant FrameU &U, texture2d<float> map, texture3d<float> shape, float3 p, float h, float k, float forward, int taps) {
    float shade = 0.0, hh, g, reach = 45.0, grow = taps > 3 ? 2.0 : taps > 2 ? 2.6 : 4.0, part = taps > 3 ? 0.75 : taps > 2 ? 0.9 : 1.2;
    for (int j = 0; j < taps; j++) {
        shade += density(U, map, shape, p + SUN_DIR * reach, 0.0, hh, g) * reach * part;
        reach *= grow;
    }
    shade *= THICK_AIR;
    // What comes straight through, and what has bounced about inside. Thin edges glow against the sun.
    float lit = 0.75 * exp(-shade) + 0.32 * exp(-shade * 0.22);
    float3 c = U.cloudSun.rgb * lit * (0.95 + 1.1 * forward * exp(-shade * 0.6)) + mix(U.cloudLow.rgb, U.cloudHigh.rgb, smoothstep(0.0, 0.8, h)) * (0.55 + 0.5 * h) * (1.12 - 0.5 * k * (1.0 - h));
    return c + float3(0.75, 0.8, 1.0) * U.atm[3].x * (0.5 + 0.8 * hash21(floor(p.xy / 900.0)));
}

struct CloudOut { float4 color [[color(0)]]; float4 far [[color(1)]]; };   // premultiplied, linear; distance / 24 km
fragment CloudOut cloudFragment(FullOut in [[stage_in]], constant FrameU &U [[buffer(0)]], depth2d<float> depth [[texture(0)]], texture2d<float> map [[texture(1)]], texture3d<float> shape [[texture(3)]]) {
    CloudOut o = { float4(0.0), float4(1.0) };
    float3 v = viewRay(U, in.uv), eye = U.cam.xyz;
    float along = length(v);
    float3 d = v / along;
    float solid = viewDepth(U, depth.read(uint2(in.uv * U.screen.xy))) * along, bottom = U.cloud[0].x, top = bottom + U.cloud[0].y;
    float dz = abs(d.z) < 1e-4 ? 1e-4 : d.z, a = (bottom - eye.z) / dz, b = (top - eye.z) / dz;
    float from = max(min(a, b), 0.0), to = min(min(max(a, b), solid), CLOUD_FAR);
    float limit = min(CLOUD_FAR, 4.0 / max(U.atm[0].w, 1e-5)); // the fog hides the rest
    to = min(to, limit);
    if (to <= from) return o;
    float noise = fract(52.9829189 * fract(dot(in.position.xy, float2(0.06711056, 0.00583715))));
    float through = 1.0, far = 0.0, weight = 0.0, h, gap;
    float3 sum = 0.0;
    float forward = pow(max(dot(d, SUN_DIR), 0.0), 8.0);

    if (FLAT_CLOUDS) {
        // Fog around the camera if it is inside one, then three sheets, front to back. Without noise: with so few steps it would
        // show as a pattern of dots.
        float before = 0.0;
        for (int i = 0; i < 4 && from < 1.0; i++) {
            float t = (i == 0 ? 20.0 : i == 1 ? 60.0 : i == 2 ? 140.0 : 280.0), dt = t * 1.4 - before;
            if (t > to) break;
            before = t * 1.4;
            float3 p = eye + d * t;
            float k = density(U, map, shape, p, 0.0, h, gap) * 0.7;
            if (k <= 0.0) continue;
            float stay = exp(-k * THICK_AIR * dt), part = through * (1.0 - stay);
            sum += cloudLight(U, map, shape, p, h, k, forward, 1) * part;
            far += t * part; weight += part; through *= stay;
        }
        for (int i = 0; i < 3 && through > 0.02; i++) {
            int j = d.z > 0.0 ? i : 2 - i;
            float up = j == 0 ? 0.20 : j == 1 ? 0.36 : 0.54, t = (bottom + up * U.cloud[0].y - eye.z) / dz;
            if (t <= 0.0 || t >= to) continue;
            float3 p = eye + d * t;
            float k = density(U, map, shape, p, 1.0 - smoothstep(2500.0, 7000.0, t), h, gap);
            if (k <= 0.0) continue;
            // Soft edges, and the softer the more of the sheet there is in a pixel, or it would break up into dashes far away.
            float blur = t / U.sun.w * U.screen.y / U.veil.y / max(abs(d.z), 0.02), soft = smoothstep(0.0, 0.25 + 0.5 * smoothstep(20.0, 300.0, blur), k);
            float stay = exp(-k * THICK_AIR * min(130.0 / max(abs(d.z), 0.12), 500.0)), part = through * (1.0 - stay) * soft * smoothstep(0.0, 300.0, t);
            sum += cloudLight(U, map, shape, p, h, k, forward, 1) * part;
            far += t * part; weight += part; through -= part;
        }
    } else {
        float inside = 0.0, last = from, t = from;
        bool coarse = true;
        int steps = int(U.veil.z);
        float fine = U.veil.w;
        for (int i = 0; i < steps + 40; i++) {
            if (t >= to) break;
            // Long steps through clear air, looking only at the map; short ones inside, longer the farther away.
            float dt = clamp(t * fine, 12.0, 120.0);
            // Few steps left: longer ones, or the clouds at the back would be cut off.
            if (i * 2 > steps) dt = max(dt, (to - t) / float(max(steps - i, 1)) * 0.6);
            if (coarse) {
                if (cloudOver(U, map, eye.xy + d.xy * (t + dt * 3.0)).x <= 0.0 && cloudOver(U, map, eye.xy + d.xy * (t + dt * 1.5)).x <= 0.0) { t += dt * 3.5; continue; }
                coarse = false;
                t += dt * noise;
            }
            float3 p = eye + d * t;
            float k = density(U, map, shape, p, detailAt(t), h, gap);
            if (k > 0.0) {
                if (inside <= 0.0) {
                    // Just come in: back to the very edge, or the steps would show as slices. Then short ones, longer and longer.
                    float lo = max(last, t - 400.0), hi = t, g;
                    for (int j = 0; j < 5; j++) {
                        float mid = 0.5 * (lo + hi);
                        if (density(U, map, shape, eye + d * mid, detailAt(mid), h, g) > 0.0) hi = mid; else lo = mid;
                    }
                    t = hi;
                    p = eye + d * t;
                    k = density(U, map, shape, p, detailAt(t), h, g);
                    inside = 8.0;
                }
                dt = min(min(dt, inside), 0.5 / (THICK_AIR * max(k, 0.02)));
                inside *= 1.25;
            } else {
                inside = 0.0;
                last = t;
            }
            t += dt;
            if (k <= 0.0) {
                if (cloudOver(U, map, p.xy).x <= 0.0) { coarse = true; t -= dt * noise; }
                else t += min(gap, 250.0);
                continue;
            }
            float3 c = cloudLight(U, map, shape, p, h, k, forward, int(U.cloudSun.w));
            float stay = exp(-k * THICK_AIR * dt), part = through * (1.0 - stay);
            sum += c * part;
            far += t * part;
            weight += part;
            through *= stay;
            if (through < 0.015) { through = 0.0; break; }
        }
    }
    if (weight < 0.002) return o;
    far /= weight;
    float alpha = (1.0 - through) * (1.0 - smoothstep(limit * 0.55, limit * 0.95, far));
    float3 air, glow;
    atmAir(U, d * far, air, glow);
    o.color = float4((sum / weight * air + glow) * (1.0 + (noise - 0.5) * 0.02), 1.0) * alpha;
    o.far = far / CLOUD_FAR;
    return o;
}

/// The solid scene with the clouds over it.
fragment float4 joinFragment(FullOut in [[stage_in]], constant FrameU &U [[buffer(0)]], texture2d<float> scene [[texture(0)]], depth2d<float> depth [[texture(1)]], texture2d<float> veil [[texture(2)]]) {
    uint2 px = uint2(in.position.xy);
    float4 base = scene.read(px);
    if (U.cloud[0].w < 0.5) return float4(base.rgb, 1.0);
    // The four nearest pixels, those at the same distance above all: sharp edges against aircraft and mountains.
    float2 at = in.uv * U.veil.xy - 0.5, i = floor(at), f = at - i;
    float here = min(viewDepth(U, depth.read(px)), 3e4), sum = 1e-5;
    float4 c = 0.0;
    for (int k = 0; k < 4; k++) {
        float2 o = float2(k & 1, k >> 1), uv = clamp((i + o + 0.5) / U.veil.xy, 0.5 / U.veil.xy, 1.0 - 0.5 / U.veil.xy);
        float there = min(viewDepth(U, depth.read(uint2(uv * U.screen.xy))), 3e4), w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 1e-3;
        w /= 1.0 + 60.0 * abs(here - there) / min(here, there);
        c += veil.sample(clampLinear, uv, level(0.0)) * w;
        sum += w;
    }
    c /= sum;
    if (c.a < 0.003) return float4(base.rgb, 1.0);
    return float4(encoded(decoded(base.rgb) * (1.0 - c.a) + c.rgb) + (hash21(in.position.xy) - 0.5) / 255.0, 1.0);
}

/// To the screen, when the 3D picture is smaller: sharper than plain bilinear (Catmull-Rom with 5 fetches).
struct FinishU { float4 size; float4 linear; };
fragment float4 finishFragment(FullOut in [[stage_in]], constant FinishU &F [[buffer(0)]], texture2d<float> scene [[texture(0)]]) {
    float3 c;
    if (F.linear.y > 0.5) c = scene.sample(clampLinear, in.uv, level(0.0)).rgb;
    else {
        float2 p = in.uv * F.size.xy, i = floor(p - 0.5) + 0.5, f = p - i;
        float2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
        float2 w12 = w1 + w2, u12 = (i + w2 / w12) * F.size.zw, u0 = (i - 1.0) * F.size.zw, u3 = (i + 2.0) * F.size.zw;
        float4 s = float4(scene.sample(clampLinear, u12, level(0.0)).rgb, 1.0) * w12.x * w12.y
                 + float4(scene.sample(clampLinear, float2(u12.x, u0.y), level(0.0)).rgb, 1.0) * w12.x * w0.y
                 + float4(scene.sample(clampLinear, float2(u0.x, u12.y), level(0.0)).rgb, 1.0) * w0.x * w12.y
                 + float4(scene.sample(clampLinear, float2(u3.x, u12.y), level(0.0)).rgb, 1.0) * w3.x * w12.y
                 + float4(scene.sample(clampLinear, float2(u12.x, u3.y), level(0.0)).rgb, 1.0) * w12.x * w3.y;
        c = clamp(s.rgb / s.a, 0.0, 1.0);
    }
    if (F.linear.x > 0.5) c = decoded(c); // the screen's texture encodes by itself
    return float4(c, 1.0);
}
"""#
