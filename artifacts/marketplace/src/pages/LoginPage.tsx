import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '@/hooks/useAuth';
import { useRequestOtp, useVerifyOtp } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Phone, ShieldCheck, Loader2, ChevronLeft } from 'lucide-react';

const countries = [
  { code: '+225', name: "Côte d'Ivoire", flag: '🇨🇮' },
  { code: '+221', name: 'Sénégal', flag: '🇸🇳' },
  { code: '+233', name: 'Ghana', flag: '🇬🇭' },
  { code: '+223', name: 'Mali', flag: '🇲🇱' },
  { code: '+226', name: 'Burkina Faso', flag: '🇧🇫' },
  { code: '+229', name: 'Bénin', flag: '🇧🇯' },
  { code: '+228', name: 'Togo', flag: '🇹🇬' },
  { code: '+227', name: 'Niger', flag: '🇳🇪' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  
  const [step, setStep] = useState<1 | 2>(1);
  const [countryCode, setCountryCode] = useState('+225');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);

  const requestOtp = useRequestOtp();
  const verifyOtp = useVerifyOtp();

  const fullPhone = `${countryCode}${phoneNumber.replace(/\s+/g, '')}`;

  const handleRequestOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneNumber || phoneNumber.length < 8) {
      toast({ title: "Numéro invalide", description: "Veuillez entrer un numéro valide", variant: "destructive" });
      return;
    }
    
    requestOtp.mutate({ data: { phone: fullPhone } }, {
      onSuccess: () => {
        setStep(2);
        toast({ title: "Code envoyé", description: "Vérifiez votre WhatsApp ou SMS" });
      },
      onError: (err: any) => {
        toast({ title: "Erreur", description: err?.response?.data?.error || "Impossible d'envoyer le code", variant: "destructive" });
      }
    });
  };

  const handleOtpChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return;
    
    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    // Auto-advance
    if (value && index < 5) {
      const nextInput = document.getElementById(`otp-${index + 1}`);
      nextInput?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      const prevInput = document.getElementById(`otp-${index - 1}`);
      prevInput?.focus();
    }
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    const code = otp.join('');
    if (code.length !== 6) {
      toast({ title: "Code incomplet", description: "Veuillez entrer les 6 chiffres", variant: "destructive" });
      return;
    }

    verifyOtp.mutate({ data: { phone: fullPhone, otp: code } }, {
      onSuccess: (data) => {
        login(data.token, data.user);
        toast({ title: "Connexion réussie", description: "Bienvenue sur AutoMoto!" });
        // New users (no name yet) → onboarding to choose account type
        setLocation(!data.user.name ? '/onboarding' : '/');
      },
      onError: (err: any) => {
        toast({ title: "Erreur", description: err?.response?.data?.error || "Code invalide", variant: "destructive" });
      }
    });
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-muted/30 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md mb-3">
        <button onClick={() => setLocation('/')}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ChevronLeft className="w-4 h-4" /> Retour
        </button>
      </div>
      <div className="bg-card w-full max-w-md rounded-2xl shadow-xl border border-border overflow-hidden">
        <div className="bg-primary p-6 text-center text-primary-foreground">
          <h1 className="text-2xl font-bold mb-2">Bienvenue sur AutoMoto</h1>
          <p className="text-primary-foreground/80 text-sm">
            {step === 1 ? "Connectez-vous pour acheter et vendre" : "Vérification de sécurité"}
          </p>
        </div>

        <div className="p-8">
          {step === 1 ? (
            <form onSubmit={handleRequestOtp} className="space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Numéro de téléphone</label>
                <div className="flex gap-2">
                  <Select value={countryCode} onValueChange={setCountryCode}>
                    <SelectTrigger className="w-[120px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {countries.map(c => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.flag} {c.code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input 
                    placeholder="01 23 45 67 89" 
                    value={phoneNumber}
                    onChange={e => setPhoneNumber(e.target.value)}
                    type="tel"
                    className="flex-grow"
                  />
                </div>
              </div>

              <Button type="submit" className="w-full h-12 bg-accent text-accent-foreground hover:bg-accent/90" disabled={requestOtp.isPending}>
                {requestOtp.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                  <>
                    <Phone className="w-5 h-5 mr-2" />
                    Recevoir le code
                  </>
                )}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-6">
              <div className="text-center mb-6">
                <p className="text-sm text-muted-foreground mb-1">Code envoyé au</p>
                <p className="font-bold text-lg">{fullPhone}</p>
                <button type="button" onClick={() => setStep(1)} className="text-xs text-primary underline mt-2">
                  Modifier le numéro
                </button>
              </div>

              <div className="flex justify-between gap-2">
                {otp.map((digit, i) => (
                  <Input
                    key={i}
                    id={`otp-${i}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleOtpChange(i, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(i, e)}
                    className="w-12 h-14 text-center text-xl font-bold bg-muted"
                  />
                ))}
              </div>

              <Button type="submit" className="w-full h-12 bg-primary hover:bg-primary/90" disabled={verifyOtp.isPending}>
                {verifyOtp.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                  <>
                    <ShieldCheck className="w-5 h-5 mr-2" />
                    Vérifier
                  </>
                )}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
