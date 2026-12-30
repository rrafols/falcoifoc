import{a as e,i as t,o as n,r}from"./output-6B5sSSSg.js";import{Do as i,It as a,Nr as o,Ot as s,_a as c,_r as l,at as u,br as d,en as f,er as p,ga as m,h,hi as ee,ka as g,ma as _,oa as v,qr as te,sn as y,uo as ne,vo as b,wo as re,xr as x,yo as S,yr as ie}from"./coat-BWqY0udH.js";var C=Math.PI/180,w=41.7*C,T=23.44*C,E=-8*C,ae=29.530589,oe=new S(0,Math.cos(w),Math.sin(w));function se(e){let t=e.getTime()/864e5-10957.5,n=297.8502+12.19074912*t,r=(357.5291+.98560028*t)*C,i=(134.9634+13.06499295*t)*C,a=2*n*C;return((n+6.289*Math.sin(i)-2.1*Math.sin(r)+1.274*Math.sin(a-i)+.658*Math.sin(a)+.214*Math.sin(2*i)+.11*Math.sin(n*C))%360+360)%360}var ce=e=>[`🌑`,`🌒`,`🌓`,`🌔`,`🌕`,`🌖`,`🌗`,`🌘`][Math.round(e/45)%8],D=[-59,23.5,64.5,180,301];function O(e,t,n){let r=e=>Math.atan2(Math.sin(e)*Math.cos(T),Math.cos(e)),i=Math.asin(Math.sin(T)*Math.sin(e)),a=t*C+r(E)-r(e),o=Math.cos(i),s=Math.sin(i);return n.set(-o*Math.sin(a),s*Math.cos(w)-o*Math.cos(a)*Math.sin(w),s*Math.sin(w)+o*Math.cos(a)*Math.cos(w))}var k=class{dir=new S(0,0,-1);sun=new S(0,0,1);light=0;low=0;place(e,t,n,r){let i=E+(e+n/4/ae*360)*C,a=Math.floor(t)%4,o=D[a]+(D[a+1]-D[a])*(t-Math.floor(t)),s=r?Math.max(0,1-Math.abs(t-3)):0;if(s>0){let e=1/0,t=o;for(let n=105;n<=255;n+=2){let r=Math.abs(O(i,n,this.dir).z-.5);r<e&&([e,t]=[r,n])}o+=(t-o)*s}O(i,o,this.dir),O(E,o,this.sun);let c=(1-this.dir.dot(this.sun))/2;this.light=c**1.3*l.smoothstep(this.dir.z,0,.3),this.low=1-l.smoothstep(this.dir.z,.03,.35)}},A=new u(`#c3d3e2`),j=new u(`#3a6eaa`),M=new S(-.4,-.6,.7).normalize(),N=M.clone(),P={value:0},F={value:new Float32Array([...A.toArray(),0,...j.toArray(),1,.6,.63,.67,0,0,0,0,1,1,1,.86,.66,...M.toArray(),0,0,0,0,0,1,1,1,0])},I={value:new Float32Array(8)},L=.0135,R=`
#ifndef ATMOSPHERE
#define ATMOSPHERE
uniform vec4 uAtm[8];
#define SUN_DIR uAtm[5].xyz
#define SUN_GLOW uAtm[4].yzw
#define DAYLIGHT uAtm[4].x
vec3 atmSky(vec3 d) {
float h = max(d.z, 0.0);
vec3 c = mix(uAtm[0].rgb, uAtm[1].rgb, 1.0 - exp(-3.4 * h));
float m = max(dot(d, SUN_DIR), 0.0), m2 = m * m, m8 = m2 * m2 * m2 * m2;
return c + SUN_GLOW * uAtm[1].w * (0.10 * m2 * m2 + 0.16 * m8 * m8 * m8) + vec3(0.55, 0.6, 0.75) * uAtm[3].x;
}
float mistWaves(vec2 p) {
p = (p - uAtm[6].z) / 520.0;
float s = 0.0, a = 0.5;
for (int i = 0; i < 4; i++) {
p += 0.7 * sin(p.yx * 0.8 + float(i) * 1.7);
s += a * sin(p.x) * sin(p.y + 0.6);
p = mat2(1.5, 1.2, -1.2, 1.5) * p + 2.3;
a *= 0.55;
}
return s;
}
float mistBelow(float z, float top) {
float x = (z - top) / 14.0;
return x > 20.0 ? top : x < -20.0 ? z : z - 14.0 * log(1.0 + exp(x));
}
void atmMist(vec3 cam, vec3 pos, out float through, out float begins, out vec3 color) {
through = 1.0; begins = 0.0; color = uAtm[7].rgb;
if (uAtm[6].y <= 0.0) return;
float top = uAtm[6].x, dz = pos.z - cam.z, dist = length(pos - cam);
if (cam.z > top && dz < 0.0) {
begins = min((top - cam.z) / dz, 1.0);
float waves = mistWaves(cam.xy + (pos.xy - cam.xy) * begins) * exp(-dist * begins / 12000.0) * smoothstep(0.0, 120.0, cam.z - top);
top += 24.0 * waves;
color *= 1.0 + 0.16 * waves;
}
float thick = abs(dz) < 0.5 ? 1.0 / (1.0 + exp(clamp((cam.z - top) / 14.0, -20.0, 20.0))) : (mistBelow(pos.z, top) - mistBelow(cam.z, top)) / dz;
through = exp(-uAtm[6].y * max(thick, 0.0) * dist);
}
vec3 atmBow(vec3 d) {
float a = degrees(acos(clamp(-dot(d, SUN_DIR), -1.0, 1.0)));
if (uAtm[7].w <= 0.0 || a > 56.0) return vec3(0.0);
vec3 one = (a - vec3(42.2, 41.4, 40.5)) / vec3(0.75, 0.7, 0.75), two = (a - vec3(50.7, 51.9, 53.2)) / 1.1;
return uAtm[7].w * mix(SUN_GLOW, vec3(0.9), 0.65) * (vec3(0.17, 0.15, 0.2) * exp(-one * one) + 0.035 * exp(-two * two) + 0.025 * smoothstep(42.0, 39.0, a));
}
void atmAir(vec3 cam, vec3 pos, out vec3 T, out vec3 glow) {
const float H = 1900.0;
vec3 v = pos - cam;
float dist = max(length(v), 0.01);
float k = v.z / H;
float avg = abs(k) < 1e-3 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k;
float od = exp(-max(cam.z, 0.0) / H) * avg * dist;
T = exp(-vec3(1.3e-5, 1.8e-5, 2.9e-5) * od) * (1.0 - smoothstep(80000.0, 165000.0, dist)) * exp(-uAtm[0].w * dist);
vec3 d = v / dist;
vec3 sky = atmSky(normalize(vec3(d.xy, max(d.z, 0.0))));
glow = sky * (1.0 - T);
if (uAtm[7].w > 0.0) glow += atmBow(d) * (1.0 - exp(-dist / 2500.0));
if (uAtm[6].y > 0.0) {
float through, begins;
vec3 color;
atmMist(cam, pos, through, begins, color);
vec3 before = pow(max(T, 1e-6), vec3(begins));
glow = glow * through + (color * before + sky * (1.0 - before)) * (1.0 - through);
T *= through;
}
}
vec3 atmHaze(vec3 color, vec3 cam, vec3 pos) {
vec3 T, glow;
atmAir(cam, pos, T, glow);
return color * T + glow;
}
#endif
`;function le(){let t=e;for(let e of Object.values(n))e.uniforms.uAtm=F;t.fog_pars_vertex=`#ifdef USE_FOG
  varying vec3 vHazePos;
#endif`,t.fog_vertex=`#ifdef USE_FOG
vec4 hazePos = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
hazePos = instanceMatrix * hazePos;
#endif
vHazePos = (modelMatrix * hazePos).xyz;
#endif`,t.fog_pars_fragment=`#ifdef USE_FOG
  varying vec3 vHazePos;
${R}
#endif`,t.fog_fragment=`#ifdef USE_FOG
  gl_FragColor.rgb = atmHaze(gl_FragColor.rgb, cameraPosition, vHazePos);
#endif`}var z=null;function ue(e){let n=new m,r=new x(new g(50,48,32),new c({uniforms:{uAtm:F},side:1,depthTest:!1,depthWrite:!1,vertexShader:`varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,fragmentShader:`varying vec3 vDir;
${R}
void main() {
vec3 d = normalize(vDir);
vec3 c = mix(atmSky(vec3(d.xy, max(d.z, 0.0))), vec3(0.12, 0.13, 0.09) * DAYLIGHT, smoothstep(0.02, -0.12, d.z));
c += SUN_GLOW * 14.0 * uAtm[1].w * smoothstep(0.9965, 0.999, dot(d, SUN_DIR));
gl_FragColor = vec4(c, 1.0);
}`}));n.add(r);let i=new t(e);return z?.dispose(),z=i.fromScene(n,0,1,100),i.dispose(),r.geometry.dispose(),r.material.dispose(),z.texture}function de(){let e=new c({uniforms:{uTime:P,uAtm:F,uMoon:I},vertexShader:`
varying vec3 vDir;
void main() {
vDir = position;
gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
#ifdef USE_REVERSED_DEPTH_BUFFER
gl_Position.z = 0.0;
#else
gl_Position.z = gl_Position.w;
#endif
}`,fragmentShader:`
uniform float uTime;
uniform vec4 uMoon[2];
varying vec3 vDir;
${R}
float hash(vec2 p) {
vec3 q = fract(vec3(p.xyx) * 0.1031);
q += dot(q, q.yzx + 33.33);
return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
vec2 i = floor(p), f = fract(p);
f = f * f * (3.0 - 2.0 * f);
return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
float s = 0.0, a = 0.5;
for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
return s;
}
float mare(vec2 p, vec2 at, vec2 size) {
p = (p - at) / size;
return smoothstep(1.45, 0.75, length(p));
}
vec4 moonDisc(vec3 d) {
vec3 to = uMoon[0].xyz;
float soft = max(length(fwidth(d)) / ${L}, 0.01);
if (uMoon[0].w < 0.5 || dot(d, to) < 0.999) return vec4(0.0);
vec3 right = normalize(cross(to, vec3(${oe.toArray().map(e=>e.toFixed(5)).join(`, `)}))), up = cross(right, to);
vec2 p = vec2(dot(d, right), dot(d, up)) / ${L};
float r = length(p), cover = smoothstep(1.0 + soft, 1.0 - soft, r) * smoothstep(-0.02, 0.0, d.z);
if (cover <= 0.0) return vec4(0.0);
vec3 n = right * p.x + up * p.y - to * sqrt(max(1.0 - r * r, 0.0));
float lit = smoothstep(-0.03, 0.3, dot(n, uMoon[1].xyz));
vec2 q = p + 0.12 * (vec2(noise(p * 6.0), noise(p * 6.0 + 31.0)) - 0.5);
float land = 1.0;
land *= 1.0 - mare(q, vec2(-0.28, 0.5), vec2(0.32, 0.28));
land *= 1.0 - mare(q, vec2(0.27, 0.45), vec2(0.19, 0.17));
land *= 1.0 - mare(q, vec2(0.46, 0.14), vec2(0.25, 0.2));
land *= 1.0 - mare(q, vec2(0.8, 0.29), vec2(0.08, 0.12));
land *= 1.0 - mare(q, vec2(0.72, -0.1), vec2(0.11, 0.2));
land *= 1.0 - mare(q, vec2(0.5, -0.27), vec2(0.1, 0.1));
land *= 1.0 - mare(q, vec2(-0.68, 0.2), vec2(0.22, 0.42));
land *= 1.0 - mare(q, vec2(-0.56, -0.41), vec2(0.11, 0.11));
land *= 1.0 - mare(q, vec2(-0.26, -0.3), vec2(0.26, 0.17));
float face = (0.4 + 0.55 * land) * (0.86 + 0.28 * noise(p * 11.0)) + 0.25 * smoothstep(0.16, 0.02, length(p - vec2(-0.14, -0.68)));
vec3 air = exp(-vec3(0.02, 0.055, 0.12) / (max(d.z, 0.0) + 0.05));
vec3 light = vec3(1.0, 0.97, 0.9) * face * air * (lit * mix(0.85, 0.45, smoothstep(0.1, 0.6, DAYLIGHT)) + 0.012);
return vec4(light, 1.0) * cover;
}
void main() {
vec3 d = normalize(vDir);
vec4 moon = moonDisc(d);
vec3 c = atmSky(d) + moon.rgb;
float m = max(dot(d, SUN_DIR), 0.0);
if (d.z > 0.015) {
vec2 p = (cameraPosition.xy + d.xy / d.z * (11000.0 - cameraPosition.z) + uTime * vec2(14.0, 5.0)) / 9000.0;
float warp = fbm(p * 0.7 + 3.1);
float n = fbm(vec2(p.x * 0.7 + warp, p.y * 1.7 - warp));
float cover = smoothstep(0.42, 0.62, fbm(p * 0.22 + 11.0));
float a = smoothstep(0.38, 0.85, n) * cover * smoothstep(0.015, 0.16, d.z) * 0.8 * (1.0 - uAtm[2].w);
c = mix(c, vec3(0.86, 0.89, 0.93) * DAYLIGHT + SUN_GLOW * uAtm[1].w * 0.3 * pow(m, 12.0), a);
}
float over = uAtm[2].w;
if (over > 0.0 && d.z > 0.01) {
vec2 p = (cameraPosition.xy + d.xy / d.z * (5200.0 - cameraPosition.z) + uTime * vec2(26.0, 11.0)) / 3400.0;
float n = fbm(p + 0.6 * fbm(p * 1.7 + 4.0)), a = smoothstep(0.72 - 0.75 * over, 1.0 - 0.75 * over, n) * smoothstep(0.02, 0.22, d.z);
vec3 cloud = uAtm[2].rgb * (0.62 + 0.85 * n) + SUN_GLOW * uAtm[1].w * 0.35 * pow(m, 8.0) + vec3(0.7, 0.75, 0.95) * uAtm[3].x * (0.4 + n);
c = mix(c, cloud, a);
m *= 1.0 - 0.0006 * a;
}
float dark = smoothstep(0.3, 0.08, DAYLIGHT) * (1.0 - over) * smoothstep(0.05, 0.35, d.z) * (1.0 - moon.a);
if (dark > 0.0) {
vec3 q = d * 210.0, cell = floor(q);
float pick = hash(cell.xy + cell.z * 17.3);
vec3 at = fract(q) - 0.5 - 0.3 * (vec3(hash(cell.yz), hash(cell.zx), hash(cell.xy + 5.0)) - 0.5);
c += vec3(0.85, 0.92, 1.0) * dark * step(0.988, pick) * (0.15 + 0.85 * fract(pick * 977.0)) * smoothstep(0.16, 0.03, length(at));
}
c += uAtm[1].w * mix(SUN_GLOW, vec3(1.0, 0.95, 0.85), 0.6 * DAYLIGHT) * (smoothstep(0.99985, 0.99995, m) * 4.0 * smoothstep(0.26, 0.33, DAYLIGHT) + 0.5 * pow(m, 1500.0));
c += atmBow(d);
float through, begins;
vec3 mist;
atmMist(cameraPosition, cameraPosition + d * 60000.0, through, begins, mist);
c = mix(mist, c, through);
c += (hash(gl_FragCoord.xy) - 0.5) / 400.0;
gl_FragColor = vec4(max(c, 0.0), 1.0);
#include <colorspace_fragment>
}`,side:1,depthWrite:!1}),t=new x(new g(1e3,32,16),e);return t.renderOrder=100,t.frustumCulled=!1,t}var B=12e3,V=128,H=24e3,et=900,U=260,W=110,tt=.3,G=h?64:128,K=new Uint8Array(65536);{let e=11,t=()=>(e=e*16807%0x7fffffff)/0x7fffffff,n=Array.from({length:150},()=>({x:t()*V,y:t()*V,r:3.5+8*t()**2,k:.5+.5*t(),tall:t()})),r=e=>e-V*Math.round(e/V);for(let e=0;e<V;e++)for(let t=0;t<V;t++){let i=0,a=0,o=1e-6;for(let s of n){let n=Math.hypot(r(t-s.x),r(e-s.y))/s.r;if(n>2)continue;let c=s.k*Math.exp(-n*n*.9);i=1-(1-i)*(1-c*.8),a+=c*s.tall,o+=c}K.set([Math.min(255,i*255),Math.min(255,a/o*255),0,255],(e*V+t)*4)}}var q=new s(K,V,V,ee,ne);q.wrapS=q.wrapT=v,q.minFilter=q.magFilter=p,q.needsUpdate=!0;var J={value:new Float32Array(12)},Y={uCloud:J,uCloudMap:{value:q}},X=`
#ifndef CLOUD_MAP
#define CLOUD_MAP
uniform vec4 uCloud[3];
uniform sampler2D uCloudMap;
vec2 cloudOver(vec2 p) {
vec4 m = texture2D(uCloudMap, (p - uCloud[1].xy) / ${B.toFixed(1)});
return vec2(smoothstep(1.0 - uCloud[0].z, ${1.3.toFixed(2)} - uCloud[0].z, m.r), m.g);
}
float cloudShade(vec3 p) {
float up = uCloud[0].x + 0.2 * uCloud[0].y - p.z;
if (uCloud[0].w < 0.5 || up < 0.0) return 0.0;
return smoothstep(0.1, 0.75, cloudOver(p.xy + SUN_DIR.xy / max(SUN_DIR.z, 0.25) * up).x) * uAtm[1].w;
}
#endif`,Z=new s(new Uint8Array(4),1,1);Z.needsUpdate=!0;var Q={uVeil:{value:Z},uVeilFar:{value:Z}},nt=`
#ifndef CLOUD_VEIL
#define CLOUD_VEIL
uniform sampler2D uVeil, uVeilFar;
float cloudVeil(vec4 clip, float far) {
vec2 uv = clamp(clip.xy / max(clip.w, 0.01) * 0.5 + 0.5, 0.0, 1.0);
float a = texture2D(uVeil, uv).a;
vec4 d = texture2D(uVeilFar, uv);
float at = (d.r * 255.0 * 256.0 + d.g * 255.0) / 65535.0 * ${H.toFixed(1)};
return 1.0 - a * smoothstep(at * 0.85, at * 1.05 + 20.0, far);
}
#endif`;function rt(e){let t=new re(G,G,G,{depthBuffer:!1}),{texture:n}=t;n.wrapS=n.wrapT=n.wrapR=v,n.minFilter=n.magFilter=p;let i=new r(new c({uniforms:{uSlice:{value:0}},depthTest:!1,depthWrite:!1,vertexShader:`varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,fragmentShader:`
varying vec2 vUv; uniform float uSlice;
vec3 hash3(vec3 p) {
uvec3 q = uvec3(p) * uvec3(1597334673u, 3812015801u, 2798796415u);
uint n = q.x ^ q.y ^ q.z;
return vec3((uvec3(n) * uvec3(1597334673u, 3812015801u, 2798796415u)) >> 8) / 16777215.0;
}
float worley(vec3 p, float n) {
p *= n;
vec3 i = floor(p), f = p - i;
float d = 1.0;
for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) {
vec3 o = vec3(x, y, z), v = o + hash3(mod(i + o + n, n) + 3.0) - f;
d = min(d, dot(v, v));
}
return 1.0 - min(1.0, sqrt(d));
}
float corner(vec3 i, vec3 o, vec3 f, float n) { return dot(hash3(mod(i + o, n) + 91.0) * 2.0 - 1.0, f - o); }
float perlin(vec3 p, float n) {
p *= n;
vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
vec2 e = vec2(0.0, 1.0);
return mix(mix(mix(corner(i, e.xxx, f, n), corner(i, e.yxx, f, n), u.x), mix(corner(i, e.xyx, f, n), corner(i, e.yyx, f, n), u.x), u.y),
mix(mix(corner(i, e.xxy, f, n), corner(i, e.yxy, f, n), u.x), mix(corner(i, e.xyy, f, n), corner(i, e.yyy, f, n), u.x), u.y), u.z);
}
void main() {
vec3 p = vec3(vUv, uSlice);
float smoke = 0.5 + 0.5 * (perlin(p, 4.0) + 0.5 * perlin(p, 8.0) + 0.25 * perlin(p, 16.0)) * 1.3;
float heaps = 0.6 * worley(p, 5.0) + 0.27 * worley(p, 10.0) + 0.13 * worley(p, 20.0);
float frayed = 0.6 * worley(p, 9.0) + 0.27 * worley(p, 18.0) + 0.13 * worley(p, 32.0);
gl_FragColor = vec4(clamp(mix(heaps, smoke, 0.35) * 1.5 - 0.3, 0.0, 1.0), frayed, 0.0, 1.0);
}`})),a=e.getRenderTarget();for(let n=0;n<G;n++)i.material.uniforms.uSlice.value=(n+.5)/G,e.setRenderTarget(t,n),i.render(e);return e.setRenderTarget(a),i.material.dispose(),i.dispose(),t}var $=`
uniform highp sampler2D uDepth; uniform mat4 uProjection; uniform float uLogFar;
float viewDepth(vec2 uv) {
float d = textureLod(uDepth, uv, 0.0).r;
#ifdef USE_REVERSED_DEPTH_BUFFER
return d <= 0.0 ? 1e7 : uProjection[3][2] / (d + uProjection[2][2]);
#else
return d >= 1.0 ? 1e7 : exp2(d * uLogFar) - 1.0;
#endif
}`,it=class extends x{quality=1;noise=null;depth=new i(4,4,{samples:0,depthTexture:new a(4,4,f)});drawn=new i(4,4,{count:2,depthBuffer:!1});drift=new b;march;light={sun:new u,high:new u,low:new u};constructor(){let e={uDepth:{value:null},uProjection:{value:new d},uLogFar:{value:1}},t={value:new b};super(new te(2,2),new c({uniforms:{...Q,...e,uSmall:t},vertexShader:`varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.5, 1.0); }`,fragmentShader:`
varying vec2 vUv; uniform sampler2D uVeil; uniform vec2 uSmall;
${$}
void main() {
vec2 at = vUv * uSmall - 0.5, i = floor(at), f = at - i;
float here = min(viewDepth(vUv), 3e4), sum = 1e-5;
vec4 c = vec4(0.0);
for (int k = 0; k < 4; k++) {
vec2 o = vec2(k & 1, k >> 1), uv = (i + o + 0.5) / uSmall;
float there = min(viewDepth(uv), 3e4), w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 1e-3;
w /= 1.0 + 60.0 * abs(here - there) / min(here, there);
c += textureLod(uVeil, uv, 0.0) * w;
sum += w;
}
gl_FragColor = c / sum;
if (gl_FragColor.a < 0.003) discard;
}`,transparent:!0,depthTest:!1,depthWrite:!1,blending:5,blendSrc:201,blendDst:205,premultipliedAlpha:!0})),this.frustumCulled=!1,this.renderOrder=-1e3;for(let e of this.drawn.textures)e.generateMipmaps=!1;this.drawn.textures[0].colorSpace=_,this.drawn.textures[1].minFilter=this.drawn.textures[1].magFilter=o,e.uDepth.value=this.depth.depthTexture,this.march=new r(new c({glslVersion:y,uniforms:{...Y,...e,uAtm:F,uNoise:{value:null},uEye:{value:new S},uTurn:{value:new ie},uSteps:{value:48},uFine:{value:.01},uSun:{value:this.light.sun},uHigh:{value:this.light.high},uLow:{value:this.light.low}},depthTest:!1,depthWrite:!1,vertexShader:`out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,fragmentShader:`
precision highp sampler3D;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outFar;
uniform sampler3D uNoise; uniform vec3 uEye, uSun, uHigh, uLow; uniform mat3 uTurn; uniform int uSteps; uniform float uFine;
${R}
${X}
${$}
const float THICK_AIR = 0.03;
float gap;
float density(vec3 p, bool fine, out float h) {
vec2 m = cloudOver(p.xy);
h = (p.z - uCloud[0].x - ${U.toFixed(1)} * (1.0 - m.y) - ${W.toFixed(1)} * (1.0 - m.x)) / (uCloud[0].y * mix(0.4, 1.0, m.y) * mix(0.45, 1.0, m.x));
gap = max(0.0, h - 1.0) * uCloud[0].y * 0.2;
if (m.x <= 0.0 || h <= 0.0 || h >= 1.0) return 0.0;
float cover = m.x * smoothstep(0.0, 0.08, h) * (1.0 - h * h);
vec3 q = vec3(p.xy - uCloud[1].xy, p.z) / 1700.0;
float d = textureLod(uNoise, q, 0.0).r - 1.0 + cover;
if (d <= 0.0) { gap = -d * 60.0; return 0.0; }
d /= max(cover, 0.1);
if (fine) d -= (1.0 - textureLod(uNoise, q * 5.3 + vec3(0.0, 0.0, -uCloud[1].z * 0.0006), 0.0).g) * 0.55 * (1.0 - d);
return clamp(d * 1.6, 0.0, 1.0);
}
void main() {
outColor = vec4(0.0);
outFar = vec4(1.0);
vec3 v = vec3((vUv * 2.0 - 1.0 + vec2(uProjection[2][0], uProjection[2][1])) / vec2(uProjection[0][0], uProjection[1][1]), -1.0);
float along = length(v);
vec3 d = uTurn * v / along;
float solid = viewDepth(vUv) * along, bottom = uCloud[0].x, top = bottom + uCloud[0].y;
float dz = abs(d.z) < 1e-4 ? 1e-4 : d.z, a = (bottom - uEye.z) / dz, b = (top - uEye.z) / dz;
float from = max(min(a, b), 0.0), to = min(min(max(a, b), solid), ${H.toFixed(1)});
to = min(to, 4.0 / max(uAtm[0].w, 1e-5));
if (to <= from) return;
float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
float inside = 0.0, last = from, through = 1.0, far = 0.0, weight = 0.0, t = from, coarse = 1.0;
vec3 sum = vec3(0.0);
bool known = false;
float shade = 0.0;
float m = dot(d, SUN_DIR), forward = pow(max(m, 0.0), 8.0);
for (int i = 0; i < uSteps + 40; i++) {
if (t >= to) break;
float dt = clamp(t * uFine, 12.0, 120.0);
if (i * 2 > uSteps) dt = max(dt, (to - t) / float(max(uSteps - i, 1)) * 0.6);
if (coarse > 0.5) {
vec3 p = uEye + d * (t + dt * 3.0);
if (cloudOver(p.xy).x <= 0.0 && cloudOver(uEye.xy + d.xy * (t + dt * 1.5)).x <= 0.0) { t += dt * 3.5; continue; }
coarse = 0.0;
t += dt * noise;
}
vec3 p = uEye + d * t;
float h, k = density(p, t < 12000.0, h);
if (k > 0.0) {
if (inside <= 0.0) {
float lo = max(last, t - 400.0), hi = t;
for (int j = 0; j < 5; j++) {
float mid = 0.5 * (lo + hi);
if (density(uEye + d * mid, mid < 12000.0, h) > 0.0) hi = mid; else lo = mid;
}
t = hi;
p = uEye + d * t;
k = density(p, t < 12000.0, h);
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
known = false;
if (cloudOver(p.xy).x <= 0.0) { coarse = 1.0; t -= dt * noise; }
else t += min(gap, 250.0);
continue;
}
if (!known) { shade = 0.0; float hh, reach = 45.0;
for (int j = 0; j < ${h?2:4}; j++) {
shade += density(p + SUN_DIR * reach, false, hh) * reach * ${h?`1.2`:`0.75`};
reach *= ${h?`4.0`:`2.0`};
}
shade *= THICK_AIR; }
known = !known;
float lit = 0.75 * exp(-shade) + 0.32 * exp(-shade * 0.22);
vec3 c = uSun * lit * (0.95 + 1.1 * forward * exp(-shade * 0.6)) + mix(uLow, uHigh, smoothstep(0.0, 0.8, h)) * (0.55 + 0.5 * h) * (1.12 - 0.5 * k * (1.0 - h));
c += vec3(0.75, 0.8, 1.0) * uAtm[3].x * (0.5 + 0.8 * hash21(floor(p.xy / 900.0)));
float stay = exp(-k * THICK_AIR * dt), part = through * (1.0 - stay);
sum += c * part;
far += t * part;
weight += part;
through *= stay;
if (through < 0.015) { through = 0.0; break; }
}
if (weight < 0.002) return;
far /= weight;
float alpha = (1.0 - through) * (1.0 - smoothstep(${(H*.55).toFixed(1)}, ${(H*.95).toFixed(1)}, far));
vec3 air, glow;
atmAir(uEye, uEye + d * far, air, glow);
vec3 c = sum / weight * air + glow;
outColor = vec4(c * (1.0 + (noise - 0.5) * 0.02), 1.0) * alpha;
float e = far / ${H.toFixed(1)} * 65535.0;
outFar = vec4(floor(e / 256.0) / 255.0, mod(e, 256.0) / 255.0, 0.0, 1.0);
}`.replace(`const float THICK_AIR`,`float hash21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        const float THICK_AIR`)})),this.onBeforeRender=(e,t,n)=>this.paint(e,n)}set base(e){J.value[0]=e,J.value[1]=et}update(e,t,n,r,i,a,o,s,c,l){let u=J.value;this.drift.x=(this.drift.x+t.x*e)%B,this.drift.y=(this.drift.y+t.y*e)%B,this.visible=this.quality>0&&n>.01,u.set([n,+!!this.visible,this.drift.x,this.drift.y,(u[6]+e)%3e3],2);let{light:d}=this;d.sun.copy(r).multiplyScalar(o),d.high.copy(i).lerp(a,.45).multiplyScalar(.95),d.low.copy(a).lerp(c,l).multiplyScalar(.63+.1*(1-s)+.2*l),d.high.lerp(c,l*.6);let f=d.sun.g*.42;u[8]=f+d.low.r*.9,u[9]=f+d.low.g*.9,u[10]=f+d.low.b*.9,this.visible||(Q.uVeil.value=Q.uVeilFar.value=Z)}paint(e,t){let n=e.getRenderTarget();if(!n)return;let{depth:r,drawn:i}=this,{width:a,height:o}=n;(r.width!==a||r.height!==o)&&r.setSize(a,o);let s=Math.max(120,Math.round(Math.min(o/2,h?300:560)*(.55+.45*this.quality))),c=Math.round(s*a/o);(i.width!==c||i.height!==s)&&i.setSize(c,s),this.noise??=rt(e),e.initRenderTarget(r);let l=e.getContext(),{state:u}=e,d=e.properties.get(n),f=n.samples>0&&d.__webglMultisampledFramebuffer?d.__webglMultisampledFramebuffer:d.__webglFramebuffer;u.bindFramebuffer(l.READ_FRAMEBUFFER,f),u.bindFramebuffer(l.DRAW_FRAMEBUFFER,e.properties.get(r).__webglFramebuffer),l.blitFramebuffer(0,0,a,o,0,0,a,o,l.DEPTH_BUFFER_BIT,l.NEAREST);let p=this.march.material.uniforms;p.uNoise.value=this.noise.texture,p.uEye.value.setFromMatrixPosition(t.matrixWorld),p.uTurn.value.setFromMatrix4(t.matrixWorld),p.uProjection.value.copy(t.projectionMatrix),p.uLogFar.value=Math.log2(t.far+1),p.uSteps.value=Math.round((h?80:190)*(.5+.5*this.quality)),p.uFine.value=(h?.017:.008)/(.4+.6*this.quality),this.material.uniforms.uSmall.value.set(c,s);let{autoUpdate:m}=e.shadowMap;e.shadowMap.autoUpdate=!1,e.setRenderTarget(i),this.march.render(e),e.shadowMap.autoUpdate=m,e.setRenderTarget(n),Q.uVeil.value=i.textures[0],Q.uVeilFar.value=i.textures[1]}fog={top:0,thick:0};fogged(e,t){let{top:n,thick:r}=this.fog,i=Math.min(e.z,t.z),a=Math.max(e.z,t.z);return r<=0||i>=n?!1:r*e.distanceTo(t)*(a<=n?1:(n-i)/(a-i))>2.4}over(e,t){let n=J.value,r=e=>(e/B*V-.5+1024)%V,i=r(e-n[4]),a=r(t-n[5]),o=Math.floor(i),s=Math.floor(a),c=i-o,u=a-s,d=e=>{let t=(t,n)=>K[((s+n)%V*V+(o+t)%V)*4+e]/255;return(t(0,0)*(1-c)+t(1,0)*c)*(1-u)+(t(0,1)*(1-c)+t(1,1)*c)*u};return[l.smoothstep(d(0),1-n[2],1-n[2]+tt),d(1)]}at(e){let t=J.value;if(t[3]<.5||e.z<t[0]||e.z>t[0]+t[1])return 0;let[n,r]=this.over(e.x,e.y),i=(e.z-t[0]-U*(1-r)-W*(1-n))/(t[1]*(.4+.6*r)*(.45+.55*n));if(n<=0||i<=0||i>=1)return 0;let a=n*l.smoothstep(i,0,.08)*(1-i*i);return l.clamp((a-.42)/Math.max(a,.1)*2,0,1)}between(e,t){if(this.fogged(e,t))return!0;let n=J.value;if(n[3]<.5||Math.max(e.z,t.z)<n[0]||Math.min(e.z,t.z)>n[0]+n[1])return!1;let r=e.distanceTo(t),i=Math.min(12,Math.ceil(r/90)),a=0;for(let n=0;n<=i;n++)a+=this.at(at.lerpVectors(e,t,n/i));return a*r/(i+1)>110}shadeAt(e){let t=J.value,n=t[0]+.2*t[1]-e.z;if(t[3]<.5)return 0;if(n<0)return this.at(e);let r=n/Math.max(N.z,.25);return l.smoothstep(this.over(e.x+N.x*r,e.y+N.y*r)[0],.1,.75)}},at=new S;export{k as _,Q as a,A as c,de as d,le as f,I as g,F as h,Y as i,N as l,P as m,it as n,R as o,ue as p,nt as r,M as s,X as t,j as u,se as v,ce as y};