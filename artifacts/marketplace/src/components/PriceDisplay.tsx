import React from 'react';
import { Badge } from '@/components/ui/badge';
import { TrendingDown } from 'lucide-react';
import { useCurrency } from '@/hooks/useCurrency';

interface PriceDisplayProps {
  price: number;
  originalPrice?: number | null;
  className?: string;
  /** Optional inline style (color, font, size…) — e.g. a dealer's global price style */
  style?: React.CSSProperties;
  /** Colour override applied to the current price when the listing is on offer (discounted) */
  offerColor?: string | null;
  /** Colour override for the crossed-out original price */
  oldPriceColor?: string | null;
}

export default function PriceDisplay({ price, originalPrice, className = '', style, offerColor, oldPriceColor }: PriceDisplayProps) {
  const { formatPrice } = useCurrency();
  const hasOffer = typeof originalPrice === 'number' && originalPrice > price;

  if (hasOffer) {
    const offerStyle: React.CSSProperties | undefined =
      style || offerColor ? { ...(style ?? {}), ...(offerColor ? { color: offerColor } : {}) } : undefined;
    return (
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-accent font-bold ${className}`} style={offerStyle}>{formatPrice(price)}</span>
          <Badge className="bg-red-500 hover:bg-red-500 text-white text-[10px] px-1.5 py-0 h-5 gap-0.5 flex-shrink-0">
            <TrendingDown className="w-3 h-3" />
            Réduction
          </Badge>
        </div>
        <span className="text-muted-foreground line-through text-sm leading-tight" style={oldPriceColor ? { color: oldPriceColor } : undefined}>{formatPrice(originalPrice)}</span>
      </div>
    );
  }

  return <span className={`text-accent font-bold ${className}`} style={style}>{formatPrice(price)}</span>;
}
