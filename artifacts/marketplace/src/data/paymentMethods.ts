export interface PaymentMethod {
  key: string;
  label: string;
  available: boolean; // false = coming soon
}

// CinetPay supports Wave, Orange Money, MTN MoMo, Moov Money, and Airtel Money
// in West Africa. Free Money and prepaid Visa are not yet wired to CinetPay.
export const PAYMENT_METHODS: PaymentMethod[] = [
  { key: 'wave',          label: 'Wave',                      available: true  },
  { key: 'orange_money',  label: 'Orange Money',              available: true  },
  { key: 'mtn_momo',      label: 'MTN Mobile Money',          available: true  },
  { key: 'moov_money',    label: 'Moov Money',                available: true  },
  { key: 'airtel_money',  label: 'Airtel Money',              available: true  },
  { key: 'free_money',    label: 'Free Money',                available: false },
  { key: 'prepaid_visa',  label: 'Visa / Mastercard prépayée', available: false },
];

// Payment modes a seller can indicate they accept from buyers (includes cash).
export const BUYER_PAYMENT_METHODS: PaymentMethod[] = [
  { key: 'cash',          label: 'Espèces',                   available: true  },
  { key: 'wave',          label: 'Wave',                      available: true  },
  { key: 'orange_money',  label: 'Orange Money',              available: true  },
  { key: 'mtn_momo',      label: 'MTN Mobile Money',          available: true  },
  { key: 'moov_money',    label: 'Moov Money',                available: true  },
  { key: 'airtel_money',  label: 'Airtel Money',              available: true  },
  { key: 'free_money',    label: 'Free Money',                available: false },
  { key: 'prepaid_visa',  label: 'Visa / Mastercard prépayée', available: false },
];
