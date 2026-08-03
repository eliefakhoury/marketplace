export interface VehicleOption {
  key: string;
  label: string;
}

export const VEHICLE_OPTIONS: { group: string; options: VehicleOption[] }[] = [
  {
    group: 'Confort',
    options: [
      { key: 'aircon', label: 'Climatisation' },
      { key: 'heated_seats', label: 'Sièges chauffants' },
      { key: 'leather_seats', label: 'Sièges en cuir' },
      { key: 'sunroof', label: 'Toit ouvrant' },
      { key: 'electric_windows', label: 'Vitres électriques' },
      { key: 'electric_mirrors', label: 'Rétroviseurs électriques' },
      { key: 'keyless_entry', label: 'Accès sans clé' },
      { key: 'start_stop', label: 'Démarrage sans clé' },
      { key: 'spare_key', label: 'Clé de rechange' },
    ],
  },
  {
    group: 'Multimédia',
    options: [
      { key: 'bluetooth', label: 'Bluetooth' },
      { key: 'usb', label: 'Port USB' },
      { key: 'gps', label: 'GPS / Navigation' },
      { key: 'screen', label: 'Écran tactile' },
      { key: 'camera_rear', label: 'Caméra de recul' },
      { key: 'camera_360', label: 'Caméra 360°' },
      { key: 'parking_sensors', label: 'Radar de recul' },
    ],
  },
  {
    group: 'Sécurité',
    options: [
      { key: 'abs', label: 'ABS' },
      { key: 'airbags', label: 'Airbags' },
      { key: 'esp', label: 'ESP' },
      { key: 'lane_assist', label: 'Aide au maintien de voie' },
      { key: 'cruise_control', label: 'Régulateur de vitesse' },
      { key: 'adaptive_cruise', label: 'Régulateur adaptatif' },
    ],
  },
  {
    group: 'Motorisation & Transmission',
    options: [
      { key: 'automatic', label: 'Boîte automatique' },
      { key: '4wd', label: '4x4 / 4WD' },
      { key: 'awd', label: 'Transmission intégrale' },
      { key: 'turbo', label: 'Turbo' },
      { key: 'hybrid', label: 'Hybride' },
    ],
  },
  {
    group: 'Extérieur',
    options: [
      { key: 'alloy_wheels', label: 'Jantes alliage' },
      { key: 'tow_bar', label: 'Attelage remorque' },
      { key: 'roof_rack', label: 'Barres de toit' },
      { key: 'led_lights', label: 'Phares LED / Xénon' },
      { key: 'fog_lights', label: 'Feux anti-brouillard' },
    ],
  },
  {
    group: 'Documents',
    options: [
      { key: 'carte_grise', label: 'Carte grise présente et en règle' },
      { key: 'vignette', label: 'Vignette présente et en date' },
    ],
  },
];
