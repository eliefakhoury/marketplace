import React, { useState } from 'react';
import { useParams } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { Loader2, CheckCircle2, FileSignature } from 'lucide-react';
import { customFetch } from '@workspace/api-client-react';
import SignaturePad from './dealer/SignaturePad';

interface SignRequest {
  status: 'pending' | 'signed';
  signedAt: string | null;
  buyerName: string | null;
  content: string;
  dealer: { name: string; logoUrl: string | null; address: string } | null;
}

/**
 * Public signing page: the buyer opens the link received on WhatsApp, reads the
 * document, draws their signature and returns it digitally to the dealer.
 */
export default function SignDocumentPage() {
  const { token } = useParams<{ token: string }>();
  const [signature, setSignature] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const { data, isLoading, error: loadError } = useQuery<SignRequest>({
    queryKey: ['sign-request', token],
    queryFn: () => customFetch(`/api/sign/${token}`),
    retry: false,
  });

  const submit = async () => {
    if (!signature) { setError('Dessinez votre signature dans le cadre ci-dessous.'); return; }
    setError('');
    setSubmitting(true);
    try {
      await customFetch(`/api/sign/${token}`, { method: 'POST', body: JSON.stringify({ signature }) });
      setDone(true);
    } catch {
      setError('Impossible d\u2019envoyer la signature. Le lien a peut-être déjà été utilisé.');
    }
    setSubmitting(false);
  };

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>;
  }
  if (loadError || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-center">
        <div>
          <p className="text-lg font-bold">Lien de signature introuvable</p>
          <p className="text-sm text-muted-foreground mt-1">Ce lien est invalide ou a expiré. Contactez le vendeur pour en recevoir un nouveau.</p>
        </div>
      </div>
    );
  }

  const signed = done || data.status === 'signed';

  return (
    <div className="min-h-screen bg-muted/30 py-6 px-4">
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="bg-card border border-border rounded-2xl p-5">
          <div className="flex items-center gap-3 border-b border-border pb-3 mb-3">
            {data.dealer?.logoUrl && <img src={data.dealer.logoUrl} alt="" className="w-12 h-12 object-contain" />}
            <div>
              <p className="font-bold">{data.dealer?.name ?? 'Document de vente'}</p>
              {data.dealer?.address && <p className="text-[11px] text-muted-foreground">{data.dealer.address}</p>}
            </div>
            <FileSignature className="w-5 h-5 text-muted-foreground ml-auto" />
          </div>
          <p className="text-xs text-muted-foreground mb-2">
            {data.buyerName ? `Bonjour ${data.buyerName}, veuillez` : 'Veuillez'} lire le document ci-dessous puis signer dans le cadre en bas de page.
          </p>
          <div className="border border-border rounded-lg bg-background p-4 max-h-[50vh] overflow-y-auto">
            <pre className="whitespace-pre-wrap font-serif text-xs leading-5">{data.content}</pre>
          </div>
        </div>

        {signed ? (
          <div className="bg-card border border-border rounded-2xl p-6 text-center">
            <CheckCircle2 className="w-10 h-10 text-green-600 mx-auto mb-2" />
            <p className="font-bold">Document signé ✓</p>
            <p className="text-sm text-muted-foreground mt-1">Votre signature a bien été transmise au vendeur. Vous pouvez fermer cette page.</p>
          </div>
        ) : (
          <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
            <SignaturePad label="Votre signature" onChange={setSignature} />
            {error && <p className="text-xs text-destructive">{error}</p>}
            <button onClick={submit} disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin inline" /> : 'Signer et renvoyer le document'}
            </button>
            <p className="text-[10px] text-muted-foreground text-center">En signant, vous confirmez avoir lu et accepté le contenu du document ci-dessus.</p>
          </div>
        )}
      </div>
    </div>
  );
}
