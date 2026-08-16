// Shared sale-document template model: structured templates stored as JSON in
// dealer_doc_templates.body; legacy raw-text bodies still supported by callers.
export interface DocTemplate { kind: 'invoice' | 'consent'; body: string; isCustom: boolean; updatedAt: string | null; }
export interface TplStruct { v: 1; title: string; intro: string; conditions: string; signature: string; }

export const parseTpl = (body: string | undefined): TplStruct | null => {
  if (!body) return null;
  try { const j = JSON.parse(body); return j && j.v === 1 && typeof j.title === 'string' ? j as TplStruct : null; } catch { return null; }
};

export const DEFAULT_STRUCT: Record<'invoice' | 'consent', TplStruct> = {
  invoice: {
    v: 1,
    title: 'FACTURE DE VENTE',
    intro: '',
    conditions: 'Véhicule vendu en l\u2019état, essayé et accepté par l\u2019acheteur. Aucune reprise après signature.',
    signature: 'Fait à ____________________, le {{date}}\n\nSignature du vendeur                    Signature de l\u2019acheteur',
  },
  consent: {
    v: 1,
    title: 'DÉCHARGE ET FORMULAIRE DE CONSENTEMENT',
    intro: 'Je soussigné(e) {{acheteur}}, joignable au {{acheteur_tel}}, reconnais avoir acheté ce jour, {{date}}, le véhicule décrit ci-dessous auprès de {{concession}}.\n\nJe déclare :\n- avoir inspecté le véhicule et l\u2019accepter dans l\u2019état où il se trouve ;\n- avoir pris connaissance des conditions de la vente ;\n- décharger le vendeur de toute responsabilité postérieure à la livraison, sauf vices cachés prévus par la loi.',
    conditions: '',
    signature: 'Fait à ____________________, le {{date}}\n\nSignature de l\u2019acheteur (précédée de « lu et approuvé »)',
  },
};

export const composeStruct = (st: TplStruct, kind: 'invoice' | 'consent') => [
  kind === 'invoice' ? `${st.title} N° {{numero}}` : st.title,
  '',
  'Date : {{date}}',
  '',
  'Client : {{acheteur}}',
  'Téléphone : {{acheteur_tel}}',
  'Pièce d\u2019identité : {{piece}}',
  '',
  kind === 'invoice' ? 'VÉHICULE VENDU' : 'VÉHICULE CONCERNÉ',
  'Désignation : {{vehicule}}',
  'Immatriculation : {{plaque}}',
  'N° de châssis (VIN) : {{vin}}',
  'Année : {{annee}} — Couleur : {{couleur}} — Kilométrage : {{kilometrage}} km',
  '',
  kind === 'invoice' ? '{{prix_detail}}' : 'Prix : {{prix}} FCFA',
  ...(st.intro.trim() ? ['', st.intro.trim()] : []),
  '',
  kind === 'invoice' ? 'CONDITIONS DE LA VENTE' : 'CONDITIONS PARTICULIÈRES',
  '{{conditions}}',
  '',
  st.signature,
  '',
].join('\n');
