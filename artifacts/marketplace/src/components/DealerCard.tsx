import React from 'react';
import { Link } from 'wouter';
import { Dealer } from '@workspace/api-client-react';
import { MapPin, ShieldCheck, Car, Star } from 'lucide-react';

interface DealerCardProps {
  dealer: Dealer & { listingsCount?: number };
}

export default function DealerCard({ dealer }: DealerCardProps) {
  const logoUrl = dealer.logoUrl
    || `https://ui-avatars.com/api/?name=${encodeURIComponent(dealer.name)}&background=1a3a2a&color=fff&size=200`;
  const coverUrl = dealer.coverUrl
    || null;

  const isApproved = dealer.status === 'approved';
  const isPremium  = dealer.plan   === 'premium';
  const count      = dealer.listingsCount ?? dealer.totalListings;

  return (
    <Link href={`/dealers/${(dealer as any).slug ?? dealer.id}`}>
      <div className="group bg-card rounded-2xl border border-border overflow-hidden hover:shadow-xl transition-all duration-300 hover:-translate-y-0.5 cursor-pointer h-full flex flex-col">

        {/* ── Cover banner ── */}
        <div className="relative h-36 bg-gradient-to-br from-slate-700 to-slate-900 overflow-hidden flex-shrink-0">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          ) : (
            /* Subtle branded placeholder when no cover is set */
            <div className="absolute inset-0 bg-gradient-to-br from-emerald-950 to-slate-900" />
          )}

          {/* Bottom gradient so logo stays readable */}
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />

          {/* Featured badge — top right */}
          {dealer.isFeatured && (
            <div className="absolute top-3 right-3 flex items-center gap-1 bg-amber-400 text-amber-950 text-[10px] font-bold px-2 py-0.5 rounded-full shadow">
              <Star className="w-2.5 h-2.5 fill-amber-950" />
              Mis en avant
            </div>
          )}

          {/* Premium plan badge — top left */}
          {isPremium && !dealer.isFeatured && (
            <div className="absolute top-3 left-3 bg-white/15 backdrop-blur-sm text-white text-[10px] font-semibold px-2 py-0.5 rounded-full border border-white/20">
              Premium
            </div>
          )}

          {/* Logo — overlapping the cover at bottom-left */}
          <div className="absolute -bottom-6 left-4 w-14 h-14 rounded-xl border-2 border-card bg-background overflow-hidden shadow-md z-10 flex-shrink-0">
            <img src={logoUrl} alt={dealer.name} className="w-full h-full object-cover" />
          </div>
        </div>

        {/* ── Card body ── */}
        <div className="pt-9 pb-4 px-4 flex flex-col flex-grow gap-2">

          {/* Name + verified */}
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-bold text-foreground text-base leading-snug line-clamp-2">
              {dealer.name}
            </h3>
            {isApproved && (
              <ShieldCheck className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
            )}
          </div>

          {/* Description — 2-line clamp */}
          {dealer.description && (
            <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
              {dealer.description}
            </p>
          )}

          {/* Stats row */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-auto pt-2 text-xs text-muted-foreground">
            {dealer.city && (
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {dealer.city}
              </span>
            )}
            {count !== undefined && count > 0 && (
              <span className="flex items-center gap-1">
                <Car className="w-3.5 h-3.5" />
                {count} véhicule{count > 1 ? 's' : ''}
              </span>
            )}
          </div>

          {/* CTA */}
          <div className="mt-3 pt-3 border-t border-border text-xs font-semibold text-primary group-hover:text-accent transition-colors flex items-center gap-1">
            Voir la vitrine
            <span className="transition-transform group-hover:translate-x-1 inline-block">→</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
