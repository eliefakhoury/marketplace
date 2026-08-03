export interface PaymentMethod {
  key: string;
  label: string;
  available: boolean; // false = coming soon
}

export const PAYMENT_METHODS: PaymentMethod[] = [
  { key: 'wave',          label: 'Wave',                 available: false },
  { key: 'orange_money',  label: 'Orange Money',         available: false },
  { key: 'mtn_momo',      label: 'MTN Mobile Money',     available: false },
  { key: 'moov_money',    label: 'Moov Money',           available: false },
  { key: 'free_money',    label: 'Free Money',           available: false },
  { key: 'airtel_money',  label: 'Airtel Money',         available: false },
  { key: 'prepaid_visa',  label: 'Visa / Mastercard prépayée', available: false },
];
