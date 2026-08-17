import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/hooks/useAuth';

// ── Book templates (mirrors web) ──────────────────────────────────────────────
const BOOK_TEMPLATES = [
  {
    id: 'libre',
    name: 'Libre',
    emoji: '📷',
    desc: 'Ajoutez vos photos librement, sans contrainte.',
    slots: null as string[] | null,
  },
  {
    id: 'essentiel',
    name: 'Essentiel',
    emoji: '⭐',
    desc: '6 clichés clés pour une annonce efficace.',
    slots: ['3/4 avant droit', 'Vue arrière', 'Profil gauche', 'Moteur', 'Tableau de bord', 'Habitacle'],
  },
  {
    id: 'standard',
    name: 'Standard',
    emoji: '✨',
    desc: '10 photos guidées, extérieur + intérieur.',
    slots: [
      '3/4 avant droit', 'Profil droit', '3/4 arrière droit', 'Vue arrière',
      '3/4 arrière gauche', 'Profil gauche', 'Vue de face', 'Moteur',
      'Tableau de bord', 'Habitacle',
    ],
  },
  {
    id: 'premium',
    name: 'Premium 360°',
    emoji: '🏆',
    desc: 'Book pro complet — 14 photos guidées.',
    slots: [
      '3/4 avant droit', 'Profil droit', '3/4 arrière droit', 'Vue arrière', 'Coffre',
      '3/4 arrière gauche', 'Profil gauche', '3/4 avant gauche', 'Vue de face', 'Moteur',
      'Tableau de bord', 'Habitacle', 'Intérieur avant', 'Intérieur arrière',
    ],
  },
] as const;
type BookTemplate = typeof BOOK_TEMPLATES[number];

const BOOK_TEMPLATE_KEY = 'automoto_book_template';

interface PhotoEntry {
  uri: string;
  objectPath: string | null;
  status: 'uploading' | 'done' | 'error';
}

// ── Auth screen ───────────────────────────────────────────────────────────────
function AuthScreen({ onSuccess }: { onSuccess: () => void }) {
  const colors = useColors();
  const { requestOtp, verifyOtp } = useAuth();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [busy, setBusy] = useState(false);

  const handleRequestOtp = async () => {
    if (!phone.trim()) return;
    setBusy(true);
    try {
      await requestOtp(phone.trim());
      setStep('otp');
    } catch (e: any) {
      Alert.alert('Erreur', e?.message ?? "Impossible d'envoyer le code");
    } finally { setBusy(false); }
  };

  const handleVerify = async () => {
    if (!otp.trim()) return;
    setBusy(true);
    try {
      await verifyOtp(phone.trim(), otp.trim());
      onSuccess();
    } catch (e: any) {
      Alert.alert('Code incorrect', e?.message ?? 'Vérifiez votre code et réessayez');
    } finally { setBusy(false); }
  };

  const s = makeAuthStyles(colors);
  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.inner} keyboardShouldPersistTaps="handled">
          <Text style={[s.logo, { color: colors.foreground }]}>AutoMoto</Text>
          <Text style={[s.title, { color: colors.foreground }]}>Connexion vendeur</Text>
          <Text style={[s.sub, { color: colors.mutedForeground }]}>
            {step === 'phone'
              ? 'Entrez votre numéro pour recevoir un code de connexion.'
              : `Code envoyé au ${phone}. Saisissez-le ci-dessous.`}
          </Text>

          {step === 'phone' ? (
            <>
              <TextInput
                style={[s.input, { backgroundColor: colors.muted, color: colors.foreground, borderColor: colors.border }]}
                placeholder="+225 07 00 00 00 00"
                placeholderTextColor={colors.mutedForeground}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                autoFocus
                returnKeyType="done"
                onSubmitEditing={handleRequestOtp}
              />
              <TouchableOpacity
                style={[s.btn, { backgroundColor: '#2d6a4f', opacity: busy ? 0.6 : 1 }]}
                onPress={handleRequestOtp}
                disabled={busy}
              >
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Envoyer le code</Text>}
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TextInput
                style={[s.input, { backgroundColor: colors.muted, color: colors.foreground, borderColor: colors.border }]}
                placeholder="123456"
                placeholderTextColor={colors.mutedForeground}
                value={otp}
                onChangeText={setOtp}
                keyboardType="number-pad"
                autoFocus
                returnKeyType="done"
                onSubmitEditing={handleVerify}
              />
              <TouchableOpacity
                style={[s.btn, { backgroundColor: '#2d6a4f', opacity: busy ? 0.6 : 1 }]}
                onPress={handleVerify}
                disabled={busy}
              >
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Confirmer</Text>}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { setStep('phone'); setOtp(''); }}>
                <Text style={[s.link, { color: colors.mutedForeground }]}>← Changer de numéro</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeAuthStyles = (colors: ReturnType<typeof useColors>) =>
  StyleSheet.create({
    container: { flex: 1 },
    inner: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 12 },
    logo: { fontSize: 28, fontWeight: '800', marginBottom: 4 },
    title: { fontSize: 22, fontWeight: '700' },
    sub: { fontSize: 14, lineHeight: 20, marginBottom: 8 },
    input: { borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 16 },
    btn: { borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 4 },
    btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
    link: { textAlign: 'center', marginTop: 8, fontSize: 13 },
  });

// ── Main sell screen ──────────────────────────────────────────────────────────
export default function SellScreen() {
  const colors = useColors();
  const { isAuthenticated, loading, token, apiBase, logout } = useAuth();
  const [authKey, setAuthKey] = useState(0); // bump to re-check auth after login

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <AuthScreen onSuccess={() => setAuthKey(k => k + 1)} key={authKey} />;
  }

  return <SellForm token={token!} apiBase={apiBase} onLogout={logout} colors={colors} />;
}

// ── Multi-step sell form ──────────────────────────────────────────────────────
function SellForm({
  token,
  apiBase,
  onLogout,
  colors,
}: {
  token: string;
  apiBase: string;
  onLogout: () => void;
  colors: ReturnType<typeof useColors>;
}) {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  // Step 1 — vehicle details
  const [form, setForm] = useState({
    title: '', make: '', model: '', year: '', price: '',
    mileage: '', location: '', description: '',
  });
  const set = (k: keyof typeof form, v: string) => setForm(f => ({ ...f, [k]: v }));

  // Step 2 — book template + photos
  const [selectedTemplate, setSelectedTemplate] = useState<BookTemplate>(BOOK_TEMPLATES[0]);
  const [photos, setPhotos] = useState<(PhotoEntry | undefined)[]>([]);

  // Restore saved template preference
  useEffect(() => {
    AsyncStorage.getItem(BOOK_TEMPLATE_KEY).then(saved => {
      if (saved) {
        const tmpl = BOOK_TEMPLATES.find(t => t.id === saved);
        if (tmpl) setSelectedTemplate(tmpl);
      }
    });
  }, []);

  const saveTemplate = useCallback((tmpl: BookTemplate) => {
    setSelectedTemplate(tmpl);
    // Jump to first unfilled slot
    const slots = tmpl.slots ?? [];
    const firstEmpty = slots.findIndex((_, i) => !photos[i]);
    // No wizard jump needed on mobile — grid always visible
    AsyncStorage.setItem(BOOK_TEMPLATE_KEY, tmpl.id);
  }, [photos]);

  // Photo picker
  const pickPhoto = useCallback(async (slotIndex?: number) => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission refusée', "Autorisez l'accès à votre galerie dans les réglages.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets.length) return;
    const asset = result.assets[0];

    // Placeholder entry while uploading
    const idx = slotIndex ?? photos.length;
    const placeholder: PhotoEntry = { uri: asset.uri, objectPath: null, status: 'uploading' };
    setPhotos(prev => {
      const next = [...prev];
      next[idx] = placeholder;
      return next;
    });

    // Upload
    try {
      const filename = asset.uri.split('/').pop() ?? 'photo.jpg';
      const mime = asset.mimeType ?? 'image/jpeg';
      const urlRes = await fetch(`${apiBase}/api/storage/uploads/request-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: filename, size: asset.fileSize ?? 0, contentType: mime }),
      });
      if (!urlRes.ok) throw new Error();
      const { uploadURL, objectPath } = await urlRes.json();
      const blob = await fetch(asset.uri).then(r => r.blob());
      await fetch(uploadURL, { method: 'PUT', body: blob, headers: { 'Content-Type': mime } });
      setPhotos(prev => {
        const next = [...prev];
        next[idx] = { uri: asset.uri, objectPath, status: 'done' };
        return next;
      });
    } catch {
      setPhotos(prev => {
        const next = [...prev];
        next[idx] = { ...placeholder, status: 'error' };
        return next;
      });
      Alert.alert('Erreur upload', 'Impossible de téléverser cette photo.');
    }
  }, [photos, token, apiBase]);

  const removePhoto = useCallback((idx: number) => {
    setPhotos(prev => prev.filter((_, i) => i !== idx));
  }, []);

  // Submit
  const handleSubmit = async () => {
    if (!form.title.trim() || !form.make.trim() || !form.year || !form.price) {
      Alert.alert('Champs manquants', 'Titre, marque, année et prix sont obligatoires.');
      return;
    }
    const uploadedPhotos = photos.filter(p => p?.status === 'uploading');
    if (uploadedPhotos.length > 0) {
      Alert.alert('Photos en cours', 'Patientez que toutes les photos soient uploadées.');
      return;
    }
    setSubmitting(true);
    try {
      const images = photos.filter(p => p?.objectPath).map(p => p!.objectPath!);
      const res = await fetch(`${apiBase}/api/listings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: form.title.trim(),
          make: form.make.trim(),
          model: form.model.trim(),
          year: parseInt(form.year, 10) || undefined,
          price: parseInt(form.price, 10) || undefined,
          mileage: form.mileage ? parseInt(form.mileage, 10) : undefined,
          location: form.location.trim() || undefined,
          description: form.description.trim() || undefined,
          images,
          durationDays: 30,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error ?? 'Erreur lors de la publication');
      }
      setDone(true);
    } catch (e: any) {
      Alert.alert('Erreur', e?.message ?? 'Impossible de publier cette annonce.');
    } finally { setSubmitting(false); }
  };

  const s = makeSellStyles(colors);

  if (done) {
    return (
      <SafeAreaView style={[s.safe, { backgroundColor: colors.background }]}>
        <View style={s.doneWrap}>
          <Text style={s.doneEmoji}>✅</Text>
          <Text style={[s.doneTitle, { color: colors.foreground }]}>Annonce publiée !</Text>
          <Text style={[s.doneSub, { color: colors.mutedForeground }]}>
            Votre annonce est en ligne. Elle sera visible par les acheteurs dans quelques instants.
          </Text>
          <TouchableOpacity
            style={[s.btn, { backgroundColor: '#2d6a4f' }]}
            onPress={() => {
              setDone(false); setStep(1);
              setForm({ title: '', make: '', model: '', year: '', price: '', mileage: '', location: '', description: '' });
              setPhotos([]);
            }}
          >
            <Text style={s.btnText}>Déposer une autre annonce</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[s.safe, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[s.header, { borderBottomColor: colors.border }]}>
        <Text style={[s.headerTitle, { color: colors.foreground }]}>Déposer une annonce</Text>
        <TouchableOpacity onPress={onLogout}>
          <Text style={[s.headerLink, { color: colors.mutedForeground }]}>Déconnexion</Text>
        </TouchableOpacity>
      </View>

      {/* Step indicator */}
      <View style={s.stepRow}>
        {[1, 2, 3].map(n => (
          <View key={n} style={s.stepItem}>
            <View style={[s.stepDot, { backgroundColor: step >= n ? '#2d6a4f' : colors.muted }]}>
              <Text style={[s.stepNum, { color: step >= n ? '#fff' : colors.mutedForeground }]}>{n}</Text>
            </View>
            {n < 3 && <View style={[s.stepLine, { backgroundColor: step > n ? '#2d6a4f' : colors.border }]} />}
          </View>
        ))}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          {/* ── STEP 1: Vehicle details ── */}
          {step === 1 && (
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: colors.foreground }]}>Informations du véhicule</Text>
              {([
                ['Titre de l\'annonce *', 'title', 'Ex : Toyota Corolla 2019 — première main', 'default', false],
                ['Marque *', 'make', 'Toyota', 'default', false],
                ['Modèle', 'model', 'Corolla', 'default', false],
                ['Année *', 'year', '2019', 'numeric', false],
                ['Prix (FCFA) *', 'price', '8500000', 'numeric', false],
                ['Kilométrage', 'mileage', '45000', 'numeric', false],
                ['Localisation', 'location', 'Abidjan', 'default', false],
              ] as const).map(([label, key, placeholder, kbType, multi]) => (
                <View key={key} style={s.field}>
                  <Text style={[s.label, { color: colors.mutedForeground }]}>{label}</Text>
                  <TextInput
                    style={[s.input, { backgroundColor: colors.muted, color: colors.foreground, borderColor: colors.border }]}
                    placeholder={placeholder}
                    placeholderTextColor={colors.mutedForeground}
                    value={form[key as keyof typeof form]}
                    onChangeText={v => set(key as keyof typeof form, v)}
                    keyboardType={kbType as any}
                    returnKeyType="next"
                  />
                </View>
              ))}
              <View style={s.field}>
                <Text style={[s.label, { color: colors.mutedForeground }]}>Description</Text>
                <TextInput
                  style={[s.input, s.textarea, { backgroundColor: colors.muted, color: colors.foreground, borderColor: colors.border }]}
                  placeholder="Équipements, historique, état général…"
                  placeholderTextColor={colors.mutedForeground}
                  value={form.description}
                  onChangeText={v => set('description', v)}
                  multiline
                  numberOfLines={4}
                />
              </View>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#2d6a4f' }]} onPress={() => setStep(2)}>
                <Text style={s.btnText}>Suivant — Photos →</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ── STEP 2: Book template + photos ── */}
          {step === 2 && (
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: colors.foreground }]}>Photos &amp; Book de publication</Text>

              {/* Template strip */}
              <Text style={[s.sectionLabel, { color: colors.mutedForeground }]}>📚 BOOK DE PUBLICATION</Text>
              <View style={s.templateGrid}>
                {BOOK_TEMPLATES.map(tmpl => {
                  const isActive = selectedTemplate.id === tmpl.id;
                  return (
                    <TouchableOpacity
                      key={tmpl.id}
                      style={[
                        s.templateCard,
                        {
                          borderColor: isActive ? '#2d6a4f' : colors.border,
                          backgroundColor: isActive ? 'rgba(45,106,79,0.08)' : colors.card,
                        },
                      ]}
                      onPress={() => saveTemplate(tmpl)}
                      activeOpacity={0.75}
                    >
                      <Text style={s.templateEmoji}>{tmpl.emoji}</Text>
                      <Text style={[s.templateName, { color: isActive ? '#2d6a4f' : colors.foreground }]}>{tmpl.name}</Text>
                      <Text style={[s.templateCount, { color: colors.mutedForeground }]}>
                        {tmpl.slots ? `${tmpl.slots.length} photos` : 'Libre'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={[s.templateDesc, { color: colors.mutedForeground }]}>{selectedTemplate.desc}</Text>

              {/* Photo slots */}
              {selectedTemplate.slots ? (
                <>
                  <Text style={[s.sectionLabel, { color: colors.mutedForeground }]}>PHOTOS GUIDÉES</Text>
                  <View style={s.slotGrid}>
                    {selectedTemplate.slots.map((slotLabel, i) => {
                      const p = photos[i];
                      return (
                        <TouchableOpacity
                          key={i}
                          style={[
                            s.slot,
                            {
                              borderColor: p?.status === 'done' ? '#2d6a4f' : p?.status === 'error' ? '#ef4444' : colors.border,
                              backgroundColor: p ? 'transparent' : colors.muted,
                            },
                          ]}
                          onPress={() => pickPhoto(i)}
                          activeOpacity={0.75}
                        >
                          {p?.uri ? (
                            <>
                              <Image source={{ uri: p.uri }} style={s.slotImg} resizeMode="cover" />
                              {p.status === 'uploading' && (
                                <View style={s.slotOverlay}>
                                  <ActivityIndicator color="#fff" size="small" />
                                </View>
                              )}
                              <TouchableOpacity style={s.removeBtn} onPress={() => removePhoto(i)}>
                                <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>✕</Text>
                              </TouchableOpacity>
                            </>
                          ) : (
                            <Text style={{ fontSize: 20 }}>📷</Text>
                          )}
                          <Text style={[s.slotLabel, { color: colors.mutedForeground }]} numberOfLines={1}>{slotLabel}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Extra photos */}
                  <Text style={[s.sectionLabel, { color: colors.mutedForeground, marginTop: 12 }]}>PHOTOS SUPPLÉMENTAIRES</Text>
                  <View style={s.extraRow}>
                    {photos.slice(selectedTemplate.slots.length).map((p, ei) => (
                      p && <View key={ei} style={s.extraThumb}>
                        <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                        <TouchableOpacity style={s.removeBtn} onPress={() => removePhoto((selectedTemplate.slots?.length ?? 0) + ei)}>
                          <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                    <TouchableOpacity
                      style={[s.extraThumb, s.extraAdd, { borderColor: colors.border, backgroundColor: colors.muted }]}
                      onPress={() => pickPhoto()}
                    >
                      <Text style={{ fontSize: 22, color: colors.mutedForeground }}>＋</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                // Libre — free grid
                <>
                  <Text style={[s.sectionLabel, { color: colors.mutedForeground }]}>PHOTOS</Text>
                  <View style={s.freeGrid}>
                    {photos.filter(Boolean).map((p, i) => (
                      p && <View key={i} style={s.freeThumb}>
                        <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                        {p.status === 'uploading' && (
                          <View style={s.slotOverlay}><ActivityIndicator color="#fff" size="small" /></View>
                        )}
                        <TouchableOpacity style={s.removeBtn} onPress={() => removePhoto(i)}>
                          <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                    <TouchableOpacity
                      style={[s.freeThumb, s.freeAdd, { borderColor: colors.border, backgroundColor: colors.muted }]}
                      onPress={() => pickPhoto()}
                    >
                      <Text style={{ fontSize: 26, color: colors.mutedForeground }}>＋</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              <View style={s.navRow}>
                <TouchableOpacity style={[s.btnOutline, { borderColor: colors.border }]} onPress={() => setStep(1)}>
                  <Text style={[s.btnOutlineText, { color: colors.foreground }]}>← Retour</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#2d6a4f', flex: 1 }]} onPress={() => setStep(3)}>
                  <Text style={s.btnText}>Suivant — Réviser →</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* ── STEP 3: Review + submit ── */}
          {step === 3 && (
            <View style={s.section}>
              <Text style={[s.sectionTitle, { color: colors.foreground }]}>Récapitulatif</Text>

              <View style={[s.reviewCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {([
                  ['Titre', form.title || '—'],
                  ['Marque / Modèle', [form.make, form.model].filter(Boolean).join(' ') || '—'],
                  ['Année', form.year || '—'],
                  ['Prix', form.price ? `${parseInt(form.price).toLocaleString('fr-FR')} FCFA` : '—'],
                  ['Kilométrage', form.mileage ? `${parseInt(form.mileage).toLocaleString('fr-FR')} km` : '—'],
                  ['Localisation', form.location || '—'],
                  ['Book photos', `${selectedTemplate.emoji} ${selectedTemplate.name}`],
                  ['Photos', `${photos.filter(p => p?.status === 'done').length} uploadée(s)`],
                ] as const).map(([k, v]) => (
                  <View key={k} style={[s.reviewRow, { borderBottomColor: colors.border }]}>
                    <Text style={[s.reviewKey, { color: colors.mutedForeground }]}>{k}</Text>
                    <Text style={[s.reviewVal, { color: colors.foreground }]}>{v}</Text>
                  </View>
                ))}
              </View>

              <View style={s.navRow}>
                <TouchableOpacity style={[s.btnOutline, { borderColor: colors.border }]} onPress={() => setStep(2)}>
                  <Text style={[s.btnOutlineText, { color: colors.foreground }]}>← Retour</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.btn, { backgroundColor: '#2d6a4f', flex: 1, opacity: submitting ? 0.6 : 1 }]}
                  onPress={handleSubmit}
                  disabled={submitting}
                >
                  {submitting
                    ? <ActivityIndicator color="#fff" />
                    : <Text style={s.btnText}>Publier l'annonce ✓</Text>}
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeSellStyles = (colors: ReturnType<typeof useColors>) =>
  StyleSheet.create({
    safe: { flex: 1 },
    header: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1,
    },
    headerTitle: { fontSize: 17, fontWeight: '700' },
    headerLink: { fontSize: 13 },
    stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 16, gap: 0 },
    stepItem: { flexDirection: 'row', alignItems: 'center' },
    stepDot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    stepNum: { fontSize: 13, fontWeight: '700' },
    stepLine: { width: 40, height: 2, marginHorizontal: 4 },
    scroll: { padding: 16, paddingBottom: 40 },
    section: { gap: 12 },
    sectionTitle: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
    sectionLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginBottom: 4 },
    field: { gap: 4 },
    label: { fontSize: 12, fontWeight: '500' },
    input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 15 },
    textarea: { minHeight: 80, textAlignVertical: 'top' },
    btn: { borderRadius: 12, padding: 15, alignItems: 'center' },
    btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
    btnOutline: { borderWidth: 1.5, borderRadius: 12, padding: 15, alignItems: 'center', paddingHorizontal: 20 },
    btnOutlineText: { fontWeight: '600', fontSize: 14 },
    navRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
    templateGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
    templateCard: {
      width: '47%', borderWidth: 2, borderRadius: 14, padding: 12,
      alignItems: 'center', gap: 4,
    },
    templateEmoji: { fontSize: 24 },
    templateName: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
    templateCount: { fontSize: 10, textAlign: 'center' },
    templateDesc: { fontSize: 11, lineHeight: 16, marginBottom: 8 },
    slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    slot: {
      width: '30%', aspectRatio: 1, borderWidth: 2, borderStyle: 'dashed', borderRadius: 12,
      alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative',
    },
    slotImg: { ...StyleSheet.absoluteFillObject, borderRadius: 10 },
    slotLabel: { position: 'absolute', bottom: 3, left: 2, right: 2, fontSize: 7.5, textAlign: 'center' },
    slotOverlay: {
      ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)',
      alignItems: 'center', justifyContent: 'center',
    },
    removeBtn: {
      position: 'absolute', top: 3, right: 3, backgroundColor: 'rgba(0,0,0,0.65)',
      width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
    },
    extraRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    extraThumb: { width: 64, height: 64, borderRadius: 10, overflow: 'hidden', position: 'relative' },
    extraAdd: { borderWidth: 2, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
    freeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    freeThumb: { width: 80, height: 80, borderRadius: 12, overflow: 'hidden', position: 'relative' },
    freeAdd: { borderWidth: 2, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
    reviewCard: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
    reviewRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 12, borderBottomWidth: StyleSheet.hairlineWidth },
    reviewKey: { fontSize: 13, flex: 1 },
    reviewVal: { fontSize: 13, fontWeight: '600', flex: 2, textAlign: 'right' },
    doneWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
    doneEmoji: { fontSize: 56 },
    doneTitle: { fontSize: 24, fontWeight: '800', textAlign: 'center' },
    doneSub: { fontSize: 15, textAlign: 'center', lineHeight: 22 },
  });
