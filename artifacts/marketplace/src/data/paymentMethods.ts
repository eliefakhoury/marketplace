export interface PaymentMethod {
  key: string;
  label: string;
  logo?: string; // future: brand logo URL
  available: boolean; // false = coming soon
}

export const PAYMENT_METHODS: PaymentMethod[] = [
  { key: 'cash',          label: 'Espèces',             available: true },
  { key: 'bank_transfer', label: 'Virement bancaire',   available: true },
  { key: 'wave',          label: 'Wave',                available: false },
  { key: 'orange_money',  label: 'Orange Money',        available: false },
  { key: 'mtn_momo',      label: 'MTN Mobile Money',    available: false },
  { key: 'moov_money',    label: 'Moov Money',          available: false },
  { key: 'free_money',    label: 'Free Money',          available: false },
  { key: 'airtel_money',  label: 'Airtel Money',        available: false },
];
