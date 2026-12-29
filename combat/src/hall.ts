// The hangar: aircraft (hangar.html?plane=i16, or all of them), cars (?car=taxi) and trains (?train=coast) and ships
// (?ship=destroyer), buildings (?building=nuria) and objects (?object=tank) in one page, each kind with its own scene (hangar.ts, cars/garage.ts, trains/show.ts, ships/show.ts, things.ts) and its own panel (the templates of the page).
const params = new URLSearchParams(location.search), kind = params.has('car') ? 'cars' : params.has('train') ? 'trains' : params.has('ship') ? 'ships' : params.has('building') ? 'buildings' : params.has('object') ? 'objects' : 'planes';
document.getElementById('kinds')!.innerHTML = [['planes', '?plane=i16', 'Aircraft'], ['cars', '?car=taxi', 'Cars'], ['trains', '?train=coast', 'Trains'], ['ships', '?ship=destroyer', 'Ships'], ['buildings', '?building=nuria', 'Buildings'], ['objects', '?object=tank', 'Objects']]
  .map(([k, to, name]) => `<a href="${to}"${k === kind ? ' class="on" aria-current="page"' : ''}>${name}</a>`).join('');
document.getElementById('tries')!.append((document.getElementById(kind === 'buildings' || kind === 'objects' ? 'things' : kind) as HTMLTemplateElement).content.cloneNode(true));
// For the scripts that take pictures: nothing over the models.
if (params.has('plain')) document.body.classList.add('plain');
const scene = kind === 'cars' ? import('./cars/garage') : kind === 'trains' ? import('./trains/show') : kind === 'ships' ? import('./ships/show') : kind === 'buildings' || kind === 'objects' ? import('./things') : import('./hangar');
void scene.then(() => document.querySelector('#list .on')?.scrollIntoView({ block: 'nearest', inline: 'center' }));
export {};
