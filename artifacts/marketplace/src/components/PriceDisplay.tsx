import React from 'react';
import { Badge } from '@/components/ui/badge';
import { TrendingDown } from 'lucide-react';
import { useCurrency } from '@/hooks/useCurrency';

interface PriceDisplayProps {
  price: number;
  originalPrice?: number | null;
  className?: string;
}

export default function PriceDisplay({ price, originalPrice, className = '' }: PriceDisplayProps) {
  const { formatPrice } = useCurrency();
  const hasOffer = typeof originalPrice === 'number' && originalPrice > price;

  if (hasOffer) {
    return (
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-accent font-bold ${className}`}>{formatPrice(price)}</span>
          <Badge className="bg-red-500 hover:bg-red-500 text-white text-[10px] px-1.5 py-0 h-5 gap-0.5 flex-shrink-0">
            <TrendingDown className="w-3 h-3" />
            Réduction
          </Badge>
        </div>
        <span className="text-muted-foreground line-through text-sm leading-tight">{formatPrice(originalPrice)}</span>
      </div>
    );
  }

  return <span className={`text-accent font-bold ${className}`}>{formatPrice(price)}</span>;
}
