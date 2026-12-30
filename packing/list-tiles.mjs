// Lists the city tiles in local-data/ with their level and size, for the other scripts: writes tiles.json.
import fs from 'node:fs';import path from 'node:path';import {fileOf,has} from '../scripts/local-data.mjs';
const P=new URL('../falco-i-foc/web/public/', import.meta.url).pathname;const idx=JSON.parse(fs.readFileSync(P+'cities/index.json'));
const tiles=[];
for(const t of idx){const from=`https://x/cities/${t.id}/`,to=new URL('.',t.source).href,fix=u=>u.startsWith(from)?to+u.slice(from.length):u;const later=[];
const visit=(n,base,depth,parent)=>{let uri=n.content?.uri??n.content?.url,me=parent;if(uri){const u=fix(new URL(uri,base).href);if(/\.json(\?|$)/.test(uri)){later.push([u,depth,parent]);return}
if(has(u)){me=tiles.length;tiles.push({t:t.id,u,f:fileOf(u),e:n.geometricError,s:n.boundingVolume.sphere,d:depth,p:parent,b:fs.statSync(fileOf(u)).size,k:0});if(parent>=0)tiles[parent].k++}else{if(parent>=0)tiles[parent].cut=1;return}}
for(const k of n.children??[])visit(k,base,depth+1,me)};
const j=JSON.parse(fs.readFileSync(P+t.tileset));visit(j.root,`https://x/${t.tileset}`,0,-1);
while(later.length){const[u,d,p]=later.pop();if(has(u))visit(JSON.parse(fs.readFileSync(fileOf(u))).root,u,d,p)}}
fs.writeFileSync(import.meta.dirname+'/tiles.json',JSON.stringify(tiles));
const g={};for(const x of tiles){const c=x.t.replace(/-\d/,''),k=c+' e<='+(2**Math.ceil(Math.log2(x.e||.001))).toFixed(3);const a=g[k]??=[0,0,0,0];a[0]++;a[1]+=x.b;if(!x.k){a[2]++;a[3]+=x.b}}
for(const[k,a]of Object.entries(g).sort())console.log(k.padEnd(28),a[0],(a[1]/1e9).toFixed(2)+'GB','leaves',a[2],(a[3]/1e9).toFixed(2));
console.log(tiles.length,tiles.reduce((s,x)=>s+x.b,0)/1e9);
// attributes
const seen={};for(const x of tiles.filter((_,i)=>i%2000==0)){const b=fs.readFileSync(x.f),o=28+b.readUInt32LE(12)+b.readUInt32LE(16)+b.readUInt32LE(20)+b.readUInt32LE(24),g=JSON.parse(b.toString('utf8',o+20,o+20+b.readUInt32LE(o+12)));const pr=g.meshes?.[0]?.primitives;const k=x.t+' '+pr?.length+' '+Object.keys(pr?.[0]?.attributes??{})+' idx'+(pr?.[0]?.indices!=null?g.accessors[pr[0].indices].componentType:'-')+' '+(g.extensionsUsed??[])+' '+(g.materials?.[0]?JSON.stringify(g.materials[0]).slice(0,120):'');seen[k]=(seen[k]??0)+1}console.log(seen)
