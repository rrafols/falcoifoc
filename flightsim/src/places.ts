// Spawn points in and around Catalonia: position (degrees), heading (° from north), altitude (m above sea level).
import { type Lighthouse, LIGHTHOUSES } from '../../shared/lighthouses';

export interface Place {
  name: string;
  lat: number;
  lon: number;
  heading: number;
  alt: number;
}

export const PLACES: Place[] = [
  { name: 'Pedraforca (LiDAR detail)', lat: 42.23001, lon: 1.74704, heading: 288, alt: 2505 },
  { name: 'Vilanova i la Geltrú (3D buildings)', lat: 41.20057, lon: 1.72983, heading: 0, alt: 180 },
  { name: 'Montserrat', lat: 41.555, lon: 1.79, heading: 25, alt: 1350 },
  { name: 'Barcelona from the sea', lat: 41.33, lon: 2.2, heading: 330, alt: 600 },
  { name: 'Montseny', lat: 41.71, lon: 2.37, heading: 45, alt: 1800 },
  { name: 'Vall de Núria · Puigmal', lat: 42.33, lon: 2.12, heading: 0, alt: 2700 },
  { name: "Pica d'Estats", lat: 42.6, lon: 1.36, heading: 20, alt: 3400 },
  { name: 'Aigüestortes', lat: 42.55, lon: 0.94, heading: 70, alt: 2800 },
  { name: 'Cap de Creus', lat: 42.27, lon: 3.24, heading: 50, alt: 450 },
  { name: 'Girona (3D city)', lat: 41.979, lon: 2.821, heading: 25, alt: 190 },
  { name: 'Tarragona (3D city)', lat: 41.103, lon: 1.255, heading: 20, alt: 200 },
  { name: "Delta de l'Ebre", lat: 40.66, lon: 0.62, heading: 100, alt: 400 },
  { name: 'Lleida (3D city)', lat: 41.605, lon: 0.627, heading: 0, alt: 330 },
  { name: 'Barcelona · Sagrada Família (3D city)', lat: 41.393, lon: 2.185, heading: 330, alt: 260 },
  { name: 'Olot (3D city)', lat: 42.17, lon: 2.48, heading: 0, alt: 650 },
  { name: 'Reus (3D city)', lat: 41.145, lon: 1.098, heading: 30, alt: 320 },
  { name: 'Figueres · Dalí museum (3D city)', lat: 42.262, lon: 2.955, heading: 40, alt: 260 },
  // Outside Catalonia.
  { name: 'Andorra la Vella', lat: 42.47, lon: 1.49, heading: 35, alt: 1700 },
  { name: 'Aneto', lat: 42.60, lon: 0.62, heading: 40, alt: 3300 },
  { name: 'Ordesa · Monte Perdido', lat: 42.635, lon: -0.09, heading: 70, alt: 2300 },
  { name: 'Zaragoza · El Pilar', lat: 41.64, lon: -0.862, heading: 325, alt: 500 },
  { name: 'Canigou', lat: 42.545, lon: 2.40, heading: 125, alt: 2700 },
  { name: 'Carcassonne · La Cité', lat: 43.197, lon: 2.355, heading: 40, alt: 330 },
  { name: 'Peníscola', lat: 40.345, lon: 0.415, heading: 340, alt: 180 },
  { name: 'València · City of Arts', lat: 39.443, lon: -0.335, heading: 325, alt: 300 },
  { name: 'Mallorca · Sa Calobra', lat: 39.865, lon: 2.775, heading: 110, alt: 700 },
  { name: 'Palma · cathedral', lat: 39.555, lon: 2.645, heading: 20, alt: 250 },
];

/** Where each lighthouse is seen from, if not from the south-east: degrees from it. */
const FROM: Record<string, number> = { sarenella: 60, creus: 60, nans: 90, roses: 190, meda: 110, palamos: 190, vilanova: 180, salou: 200, tarragona: 160, garxal: 60, fangar: 20, banya: 200, rapita: 170, corballera: 200 };
/** In front of each lighthouse, over the sea and a little above its lamp. */
export const LIGHTS: Place[] = (Object.entries(LIGHTHOUSES) as [string, Lighthouse][])
  .map(([key, { name, at: [lat, lon], ground, lamp }]) => {
    const from = FROM[key] ?? 140, a = (from * Math.PI) / 180;
    return { name, lat: lat + (Math.cos(a) * 650) / 110_950, lon: lon + (Math.sin(a) * 650) / (111_320 * Math.cos((lat * Math.PI) / 180)), heading: (from + 180) % 360, alt: Math.round(ground + lamp + 30) };
  })
  .sort((a, b) => b.lat - a.lat);
