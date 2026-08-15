// ── Storefront UI translations ────────────────────────────────────────────────
// The dealer picks "Langues parlées" in the dashboard (Informations de la
// concession). Languages that have a UI dictionary below become selectable in
// the storefront language switcher. French is ALWAYS available and is the
// default (Côte d'Ivoire). Dealer-authored content (descriptions, posts,
// custom pages…) is shown as written — only the storefront chrome translates.

export type SfLang = { code: string; label: string; short: string };

// languesParlees label → selector entry (only languages with a dictionary)
const SUPPORTED: Record<string, SfLang> = {
  'Français':  { code: 'fr', label: 'Français',   short: 'FR' },
  'Anglais':   { code: 'en', label: 'English',    short: 'EN' },
  // NOTE: 'Arabe' is intentionally not selectable — the storefront has no RTL
  // layout support yet. Add it back once dir="rtl" handling is implemented.
  'Espagnol':  { code: 'es', label: 'Español',    short: 'ES' },
  'Portugais': { code: 'pt', label: 'Português',  short: 'PT' },
  'Allemand':  { code: 'de', label: 'Deutsch',    short: 'DE' },
  'Chinois':   { code: 'zh', label: '中文',        short: 'ZH' },
};

/** Selectable storefront languages for a dealer, from displayOptions.languesParlees. French always first. */
export function storefrontLangs(disp: any): SfLang[] {
  let spoken: string[] = [];
  try { spoken = JSON.parse((disp as any)?.languesParlees || '[]'); } catch { /* ignore */ }
  if (!Array.isArray(spoken)) spoken = [];
  const out: SfLang[] = [SUPPORTED['Français']];
  for (const name of spoken) {
    const l = SUPPORTED[name as string];
    if (l && l.code !== 'fr' && !out.some(o => o.code === l.code)) out.push(l);
  }
  return out;
}

// Dictionary keyed by the French source string.
const D: Record<string, Record<string, string>> = {
  'Home':              { en: 'Home', ar: 'الرئيسية', es: 'Inicio', pt: 'Início', de: 'Start', zh: '首页' },
  'Nos véhicules':     { en: 'Our vehicles', ar: 'مركباتنا', es: 'Nuestros vehículos', pt: 'Nossos veículos', de: 'Unsere Fahrzeuge', zh: '我们的车辆' },
  'À propos':          { en: 'About', ar: 'من نحن', es: 'Acerca de', pt: 'Sobre', de: 'Über uns', zh: '关于我们' },
  'Contact':           { en: 'Contact', ar: 'اتصل بنا', es: 'Contacto', pt: 'Contato', de: 'Kontakt', zh: '联系我们' },
  'Avis':              { en: 'Reviews', ar: 'التقييمات', es: 'Opiniones', pt: 'Avaliações', de: 'Bewertungen', zh: '评价' },
  'Accueil':           { en: 'Home', ar: 'الرئيسية', es: 'Inicio', pt: 'Início', de: 'Start', zh: '首页' },
  'Concessionnaires':  { en: 'Dealers', ar: 'الوكلاء', es: 'Concesionarios', pt: 'Concessionárias', de: 'Händler', zh: '经销商' },
  'Téléphone':         { en: 'Phone', ar: 'الهاتف', es: 'Teléfono', pt: 'Telefone', de: 'Telefon', zh: '电话' },
  'Adresse':           { en: 'Address', ar: 'العنوان', es: 'Dirección', pt: 'Endereço', de: 'Adresse', zh: '地址' },
  "Horaires d'ouverture": { en: 'Opening hours', ar: 'ساعات العمل', es: 'Horario de apertura', pt: 'Horário de funcionamento', de: 'Öffnungszeiten', zh: '营业时间' },
  'Horaires':          { en: 'Hours', ar: 'الساعات', es: 'Horario', pt: 'Horário', de: 'Zeiten', zh: '营业时间' },
  'Ouvert maintenant': { en: 'Open now', ar: 'مفتوح الآن', es: 'Abierto ahora', pt: 'Aberto agora', de: 'Jetzt geöffnet', zh: '正在营业' },
  'Fermé':             { en: 'Closed', ar: 'مغلق', es: 'Cerrado', pt: 'Fechado', de: 'Geschlossen', zh: '休息' },
  'Réseaux sociaux':   { en: 'Social media', ar: 'وسائل التواصل', es: 'Redes sociales', pt: 'Redes sociais', de: 'Soziale Medien', zh: '社交媒体' },
  'Rendez-vous':       { en: 'Book now', es: 'Cita', pt: 'Agendar', de: 'Termin', zh: '预约' },
  'Prendre un rendez-vous': { en: 'Book an appointment', ar: 'احجز موعدًا', es: 'Pedir una cita', pt: 'Agendar uma visita', de: 'Termin vereinbaren', zh: '预约' },
  'Être rappelé':      { en: 'Request a callback', ar: 'اطلب معاودة الاتصال', es: 'Solicitar llamada', pt: 'Pedir retorno de chamada', de: 'Rückruf anfordern', zh: '请求回电' },
  'Envoyer un message': { en: 'Send a message', ar: 'أرسل رسالة', es: 'Enviar un mensaje', pt: 'Enviar uma mensagem', de: 'Nachricht senden', zh: '发送消息' },
  'Se connecter':      { en: 'Sign in', ar: 'تسجيل الدخول', es: 'Iniciar sesión', pt: 'Entrar', de: 'Anmelden', zh: '登录' },
  'Connectez-vous pour prendre un rendez-vous.': { en: 'Sign in to book an appointment.', ar: 'سجّل الدخول لحجز موعد.', es: 'Inicia sesión para pedir una cita.', pt: 'Entre para agendar uma visita.', de: 'Melden Sie sich an, um einen Termin zu vereinbaren.', zh: '登录以预约。' },
  'Nos autres points de vente': { en: 'Our other locations', ar: 'فروعنا الأخرى', es: 'Nuestras otras sucursales', pt: 'Nossas outras lojas', de: 'Unsere weiteren Standorte', zh: '我们的其他门店' },
  'Voir sur la carte': { en: 'View on map', ar: 'عرض على الخريطة', es: 'Ver en el mapa', pt: 'Ver no mapa', de: 'Auf Karte ansehen', zh: '在地图上查看' },
  'Aucune information de contact renseignée.': { en: 'No contact information provided.', ar: 'لم يتم إدخال معلومات اتصال.', es: 'No hay información de contacto.', pt: 'Nenhuma informação de contato.', de: 'Keine Kontaktinformationen hinterlegt.', zh: '暂无联系信息。' },
  'Navigation':        { en: 'Navigation', ar: 'التنقل', es: 'Navegación', pt: 'Navegação', de: 'Navigation', zh: '导航' },
  'Pages':             { en: 'Pages', ar: 'الصفحات', es: 'Páginas', pt: 'Páginas', de: 'Seiten', zh: '页面' },
  'Blog':              { en: 'Blog', ar: 'المدونة', es: 'Blog', pt: 'Blog', de: 'Blog', zh: '博客' },
  'Guide':             { en: 'Guide', ar: 'الدليل', es: 'Guía', pt: 'Guia', de: 'Ratgeber', zh: '指南' },
  // Days (short)
  'Dim': { en: 'Sun', ar: 'الأحد', es: 'Dom', pt: 'Dom', de: 'So', zh: '周日' },
  'Lun': { en: 'Mon', ar: 'الاثنين', es: 'Lun', pt: 'Seg', de: 'Mo', zh: '周一' },
  'Mar': { en: 'Tue', ar: 'الثلاثاء', es: 'Mar', pt: 'Ter', de: 'Di', zh: '周二' },
  'Mer': { en: 'Wed', ar: 'الأربعاء', es: 'Mié', pt: 'Qua', de: 'Mi', zh: '周三' },
  'Jeu': { en: 'Thu', ar: 'الخميس', es: 'Jue', pt: 'Qui', de: 'Do', zh: '周四' },
  'Ven': { en: 'Fri', ar: 'الجمعة', es: 'Vie', pt: 'Sex', de: 'Fr', zh: '周五' },
  'Sam': { en: 'Sat', ar: 'السبت', es: 'Sáb', pt: 'Sáb', de: 'Sa', zh: '周六' },
};

/** Returns a translate function for the given language code. French returns strings unchanged; unknown strings fall back to French. */
export function makeSfT(lang: string): (s: string) => string {
  if (lang === 'fr') return (s: string) => s;
  return (s: string) => D[s]?.[lang] ?? s;
}
