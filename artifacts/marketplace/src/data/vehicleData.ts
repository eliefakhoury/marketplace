/** Vehicle makes and models common in West Africa (Francophone). */
export const VEHICLE_DATA: Record<string, string[]> = {
  Toyota: [
    'Auris', 'Avensis', 'Camry', 'Corolla', 'C-HR', 'Fortuner', 'HiAce',
    'Hilux', 'Innova', 'Land Cruiser', 'Land Cruiser Prado', 'Prius',
    'ProBox', 'RAV4', 'Rush', 'Starlet', 'Vitz', 'Yaris',
  ],
  Nissan: [
    'Almera', 'Frontier', 'Juke', 'Kicks', 'Micra', 'Navara', 'Note',
    'Pathfinder', 'Patrol', 'Qashqai', 'Sunny', 'Tiida', 'X-Trail',
  ],
  Honda: [
    'Accord', 'Civic', 'CR-V', 'Element', 'Fit', 'HR-V', 'Jazz',
    'Odyssey', 'Pilot', 'Stream',
  ],
  Hyundai: [
    'Accent', 'Creta', 'Elantra', 'Getz', 'Grand i10', 'i10', 'i20',
    'i30', 'Santa Fe', 'Sonata', 'Starex', 'Tucson',
  ],
  Kia: [
    'Carnival', 'Cerato', 'Picanto', 'Rio', 'Seltos', 'Sorento',
    'Soul', 'Sportage', 'Stinger',
  ],
  'Mercedes-Benz': [
    'Classe A', 'Classe C', 'Classe E', 'Classe S', 'GLA', 'GLC',
    'GLE', 'GLK', 'ML', 'Sprinter', 'Vito',
  ],
  BMW: [
    'Série 1', 'Série 3', 'Série 5', 'Série 7', 'X1', 'X3', 'X5', 'X6',
  ],
  Peugeot: [
    '106', '206', '207', '208', '2008', '301', '306', '307', '308',
    '3008', '405', '406', '407', '408', '5008', 'Expert', 'Partner',
  ],
  Renault: [
    'Captur', 'Clio', 'Dokker', 'Duster', 'Kadjar', 'Koleos', 'Logan',
    'Megane', 'Sandero', 'Scenic', 'Symbol',
  ],
  Volkswagen: [
    'Amarok', 'Golf', 'Passat', 'Polo', 'T-Roc', 'Tiguan', 'Touareg',
    'Touran',
  ],
  Ford: [
    'Escape', 'EcoSport', 'Explorer', 'F-150', 'Fiesta', 'Focus',
    'Kuga', 'Ranger', 'Transit',
  ],
  Mitsubishi: [
    'Eclipse Cross', 'Galant', 'L200', 'L300', 'Montero', 'Outlander',
    'Pajero', 'Space Star',
  ],
  Suzuki: ['Alto', 'Baleno', 'Ertiga', 'Grand Vitara', 'Jimny', 'Swift', 'Vitara'],
  Isuzu:  ['D-Max', 'MU-X', 'Trooper'],
  'Land Rover': ['Defender', 'Discovery', 'Freelander', 'Range Rover', 'Range Rover Sport'],
  Chevrolet: ['Aveo', 'Captiva', 'Cruze', 'Spark', 'Tahoe', 'Trailblazer'],
  Jeep: ['Cherokee', 'Commander', 'Compass', 'Grand Cherokee', 'Renegade', 'Wrangler'],
  Mazda: ['BT-50', 'CX-3', 'CX-5', 'CX-7', 'Mazda 2', 'Mazda 3', 'Mazda 6'],
  Subaru: ['Forester', 'Impreza', 'Legacy', 'Outback', 'XV'],
  Dacia: ['Duster', 'Logan', 'Sandero', 'Dokker', 'Lodgy'],
  Citroën: ['Berlingo', 'C3', 'C4', 'C5', 'Jumper', 'Jumpy', 'Xsara Picasso'],
  Opel: ['Astra', 'Corsa', 'Insignia', 'Mokka', 'Vectra', 'Vivaro', 'Zafira'],
  Fiat: ['500', 'Doblo', 'Ducato', 'Punto', 'Tipo'],
  Skoda: ['Fabia', 'Karoq', 'Kodiaq', 'Octavia', 'Superb'],
  Seat: ['Arona', 'Ateca', 'Ibiza', 'Leon', 'Tarraco'],
  Geely: ['Atlas', 'Coolray', 'Emgrand', 'Okavango'],
  Chery: ['Arrizo 5', 'Arrizo 8', 'Tiggo 4', 'Tiggo 7', 'Tiggo 8'],
  Haval: ['H1', 'H2', 'H6', 'Jolion'],
  BYD: ['Atto 3', 'Dolphin', 'Han', 'Song'],
  'Great Wall': ['Cannon', 'Florid', 'Steed', 'Wingle'],
  Dongfeng: ['AX4', 'AX7', 'Fengshen A60', 'Glory 580'],
  Autre: [],
};

export const MAKES = Object.keys(VEHICLE_DATA).sort((a, b) =>
  a === 'Autre' ? 1 : b === 'Autre' ? -1 : a.localeCompare(b)
);

export function modelsForMake(make: string): string[] {
  return VEHICLE_DATA[make] ?? [];
}
