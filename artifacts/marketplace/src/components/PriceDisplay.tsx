import React from 'react';

interface PriceDisplayProps {
  price: number;
  className?: string;
}

export default function PriceDisplay({ price, className = '' }: PriceDisplayProps) {
  const formattedPrice = new Intl.NumberFormat('fr-FR').format(price) + ' FCFA';
  return <span className={`text-accent font-bold ${className}`}>{formattedPrice}</span>;
}
