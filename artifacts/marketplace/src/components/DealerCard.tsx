import React, { useState } from 'react';
import { Link } from 'wouter';
import { Dealer } from '@workspace/api-client-react';
import { MapPin, ShieldCheck, Car, Star, ChevronDown, Award } from 'lucide-react';

interface DealerCardProps {
  dealer: Dealer & { listingsCount?: number };
}

type Branch = { id: string; name: string; city: string; address?: string; phone?: string };

export default function DealerCard({ dealer }: DealerCardProps) {
  const logoUrl = dealer.logoUrl
    || `https://ui-avatars.com/api/?name=${encodeURIComponent(dealer.name)}&background=1a3a2a&color=fff&size=200`;
  const coverUrl = dealer.coverUrl
    || null;

  const isApproved = dealer.status === 'approved';
  const isPremium  = dealer.plan   === 'premium';
  const certLevel  = (dealer as any).certificationLevel as string | undefined;
  const count      = dealer.listingsCount ?? dealer.totalListings;

  const branches: Branch[] = (() => {
    try {
      const raw = (dealer as any).branches;
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (b): b is Branch =>
          b !== null && typeof b === 'object' &&
          typeof b.name === 'string' && b.name.trim() !== '' &&
          typeof b.city === 'string' && b.city.trim() !== ''
      );
    } catch { return []; }
  })();
  const [showBranches, setShowBranches] = useState(false);

  // Concession type — stored in displayOptions JSON (e.g. "Indépendant", "Importateur")
  const dealerType: string = (() => {
    try {
      const raw = (dealer as any).displayOptions;
      if (!raw) return '';
      const t = JSON.parse(raw)?.dealerType;
      return typeof t === 'string' ? t.trim() : '';
    } catch { return ''; }
  })();

  return (
    <div className="group bg-card rounded-2xl border border-border overflow-hidden hover:shadow-xl transition-all duration-300 hover:-translate-y-0.5 cursor-pointer h-full flex flex-col">

      <Link href={`/dealers/${(dealer as any).slug ?? dealer.id}`} className="flex flex-col flex-grow">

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
            <div className="flex items-center gap-1 flex-shrink-0 mt-0.5">
              {certLevel === 'verified' && (
                <span title="Vérifié" className="flex items-center gap-0.5 bg-blue-50 text-blue-600 border border-blue-200 text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                  <ShieldCheck className="w-3 h-3" />Vérifié
                </span>
              )}
              {certLevel === 'premium' && (
                <span title="Premium" className="flex items-center gap-0.5 bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                  <Award className="w-3 h-3" />Premium
                </span>
              )}
              {certLevel === 'elite' && (
                <span title="Élite" className="flex items-center gap-0.5 bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                  <Award className="w-3 h-3" />Élite
                </span>
              )}
              {isApproved && !certLevel && (
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
              )}
            </div>
          </div>

          {/* Concession type badge */}
          {dealerType && (
            <div>
              <span className="inline-flex items-center gap-1 bg-muted text-muted-foreground text-[10px] font-semibold px-2 py-0.5 rounded-full border border-border">
                <Car className="w-3 h-3" />
                {dealerType}
              </span>
            </div>
          )}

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
      </Link>

      {/* Multi-location expand — outside the Link to avoid nested-anchor issues */}
      {branches.length > 0 && (
        <div className="px-4 pb-4 -mt-2">
          <button
            type="button"
            onClick={() => setShowBranches(s => !s)}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors w-full text-left"
          >
            <MapPin className="w-3 h-3 flex-shrink-0" />
            <span>+{branches.length} succursale{branches.length > 1 ? 's' : ''}</span>
            <ChevronDown className={`w-3 h-3 ml-auto transition-transform ${showBranches ? 'rotate-180' : ''}`} />
          </button>
          {showBranches && (
            <div className="mt-2 space-y-1 pl-3 border-l-2 border-border">
              {dealer.city && (
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">Siège</span> — {dealer.city}
                </p>
              )}
              {branches.map(b => (
                <p key={b.id} className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{b.name}</span> — {b.city}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
