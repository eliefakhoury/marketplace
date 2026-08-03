/**
 * Ivory Coast (Côte d'Ivoire) cities and their communes / quartiers.
 * Keys are the city/town names; values are the selectable sub-areas.
 */
export const CI_LOCATIONS: Record<string, string[]> = {
  Abidjan: [
    'Abobo',
    'Adjamé',
    'Attécoubé',
    'Bingerville',
    'Cocody',
    'Gonzagueville',
    'Koumassi',
    'Marcory',
    'Plateau',
    'Port-Bouët',
    'Treichville',
    'Yopougon',
  ],
  Yamoussoukro: ['Centre-ville', 'Dioulakro', 'Morofé', "N'Zuiénou", 'Habitat'],
  Bouaké: ['Air France', 'Bromakoté', 'Kennedy', 'Koko', 'N\'Gattakro', 'Sokoura'],
  'San-Pédro': ['Bardo', 'Cité', 'Séwéké', 'Zone Industrielle'],
  Daloa: ['Abattoir', 'Commerce', 'Lobia', 'Orly', 'Résidentiel'],
  Korhogo: ['Centre-ville', 'Koko', 'Miloko', 'Zone Industrielle'],
  Man: ['Centre-ville', 'Libreville', 'Sémien'],
  Gagnoa: ['Centre-ville', 'Dioulabougou', 'Dokoui'],
  Abengourou: ['Assikasso', 'Centre-ville', 'Kabilakro'],
  Divo: ['Centre-ville', 'Gnagbodougnoa'],
  'Grand-Bassam': ['Centre-ville', 'Impérial', 'Moossou', 'Quartier France'],
  Agboville: ['Centre-ville', 'Loviguié'],
  Bondoukou: ['Centre-ville', 'Sokoura'],
  Dimbokro: ['Centre-ville', 'Nimbo'],
  Ferkessédougou: ['Centre-ville', 'Nambonkaha'],
  Odienné: ['Centre-ville', 'Dioulabougou'],
  Séguéla: ['Centre-ville', 'Wouémé'],
  Soubré: ['Centre-ville', 'Konohio'],
  Sassandra: ['Centre-ville', 'Roc'],
  Touba: ['Centre-ville', 'Dioulabougou'],
  'Duekoué':  ['Centre-ville', 'Carrefour'],
  Issia: ['Centre-ville'],
  Lakota: ['Centre-ville'],
  Oumé: ['Centre-ville'],
  Bangolo: ['Centre-ville'],
  Guiglo: ['Centre-ville'],
  Danané: ['Centre-ville'],
  Tabou: ['Centre-ville'],
  'Grand-Lahou': ['Centre-ville', 'Lahou-Kpanda'],
  Tiassalé: ['Centre-ville', 'N\'Douci'],
  Adzopé: ['Centre-ville', 'Afféry'],
  Akoupé: ['Centre-ville'],
  Anyama: ['Centre-ville', 'Akandjé'],
  Bongouanou: ['Centre-ville', 'Ouéllé'],
  Bocanda: ['Centre-ville'],
  Daoukro: ['Centre-ville'],
  Toumodi: ['Centre-ville'],
  Tiébissou: ['Centre-ville'],
  Katiola: ['Centre-ville', 'Tafiré'],
  Niakara: ['Centre-ville'],
  Dabakala: ['Centre-ville'],
  Bouaflé: ['Centre-ville', 'Kononfla'],
  Sinfra: ['Centre-ville'],
  Vavoua: ['Centre-ville'],
  Zuénoula: ['Centre-ville'],
  Mankono: ['Centre-ville'],
  Séguélo: ['Centre-ville'],
  Minignan: ['Centre-ville'],
  Boundiali: ['Centre-ville'],
  Tengrela: ['Centre-ville'],
  Ouangolodougou: ['Centre-ville'],
  Kong: ['Centre-ville'],
  Bouna: ['Centre-ville'],
  Doropo: ['Centre-ville'],
  Tanda: ['Centre-ville'],
  Agnibilékrou: ['Centre-ville'],
  Bettié: ['Centre-ville'],
  Aboisso: ['Centre-ville', 'Maféré'],
  Adiaké: ['Centre-ville'],
  Jacqueville: ['Centre-ville'],
  Dabou: ['Centre-ville', 'Lopou'],
  Sikensi: ['Centre-ville'],
  Tiagba: ['Centre-ville'],
  Bonoua: ['Centre-ville'],
  Alépé: ['Centre-ville'],
  Autre: [],
};

export const CI_CITIES = Object.keys(CI_LOCATIONS).sort((a, b) =>
  a === 'Autre' ? 1 : b === 'Autre' ? -1 : a.localeCompare(b, 'fr'),
);

export function communesForCity(city: string): string[] {
  return CI_LOCATIONS[city] ?? [];
}

/** Approximate city centre coordinates [lat, lng] for nearest-city GPS matching */
export const CI_CITY_COORDS: Record<string, [number, number]> = {
  Abidjan:          [5.3600, -4.0083],
  Yamoussoukro:     [6.8276, -5.2893],
  Bouaké:           [7.6894, -5.0302],
  'San-Pédro':      [4.7485, -6.6363],
  Daloa:            [6.8774, -6.4502],
  Korhogo:          [9.4575, -5.6294],
  Man:              [7.4125, -7.5536],
  Gagnoa:           [6.1319, -5.9469],
  Abengourou:       [6.7287, -3.4947],
  Divo:             [5.8378, -5.3575],
  'Grand-Bassam':   [5.2000, -3.7500],
  Agboville:        [5.9278, -4.2167],
  Bondoukou:        [8.0403, -2.8003],
  Dimbokro:         [6.6500, -4.7000],
  Ferkessédougou:   [9.5936, -5.1972],
  Odienné:          [9.5086, -7.5686],
  Séguéla:          [7.9614, -6.6736],
  Soubré:           [5.7847, -6.5989],
  Sassandra:        [4.9500, -6.0833],
  Touba:            [8.2833, -7.6833],
  Duekoué:          [6.7411, -7.3514],
  Issia:            [6.4819, -6.5833],
  Lakota:           [5.8500, -5.6833],
  Oumé:             [6.3833, -5.4167],
  Bangolo:          [7.0100, -7.4850],
  Guiglo:           [6.5394, -7.4925],
  Danané:           [7.2667, -8.1500],
  Tabou:            [4.4233, -7.3572],
  'Grand-Lahou':    [5.1472, -5.0197],
  Tiassalé:         [5.8958, -4.8236],
  Adzopé:           [6.1119, -3.8681],
  Akoupé:           [6.3833, -3.8833],
  Anyama:           [5.4833, -4.0500],
  Bongouanou:       [6.6500, -4.2000],
  Bocanda:          [7.0544, -4.5197],
  Daoukro:          [7.0619, -3.9661],
  Toumodi:          [6.5500, -5.0167],
  Tiébissou:        [7.1500, -5.1167],
  Katiola:          [8.1333, -5.1000],
  Niakara:          [8.7000, -5.2833],
  Dabakala:         [8.3667, -4.4333],
  Bouaflé:          [6.9928, -5.7481],
  Sinfra:           [6.6167, -5.9167],
  Vavoua:           [7.3833, -6.4833],
  Zuénoula:         [7.4333, -6.0500],
  Mankono:          [8.0583, -6.1875],
  Boundiali:        [9.5167, -6.4833],
  Tengrela:         [10.4833, -6.4000],
  Ouangolodougou:   [9.9667, -5.1500],
  Kong:             [9.1500, -4.6167],
  Bouna:            [9.2686, -3.0000],
  Doropo:           [9.8333, -3.3000],
  Tanda:            [7.8000, -3.1667],
  Agnibilékrou:     [7.1233, -3.2069],
  Bettié:           [6.8833, -3.3167],
  Aboisso:          [5.4667, -3.2000],
  Adiaké:           [5.2833, -3.3000],
  Jacqueville:      [5.2056, -4.4167],
  Dabou:            [5.3253, -4.3761],
  Sikensi:          [5.6667, -4.5667],
  Bonoua:           [5.2667, -3.5833],
  Alépé:            [5.5000, -3.6667],
};

/** Returns the nearest CI city to given coordinates, or null if farther than 120 km */
export function nearestCity(lat: number, lng: number): string | null {
  let best: string | null = null;
  let bestDist = Infinity;
  for (const [city, [clat, clng]] of Object.entries(CI_CITY_COORDS)) {
    const d = haversine(lat, lng, clat, clng);
    if (d < bestDist) { bestDist = d; best = city; }
  }
  return bestDist <= 120 ? best : null;
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
