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

  // ── About tab chrome ──
  'Vidéo de présentation': { en: 'Promo video', es: 'Vídeo de presentación', pt: 'Vídeo de apresentação', de: 'Vorstellungsvideo', zh: '介绍视频' },
  'Paiements acceptés': { en: 'Accepted payments', es: 'Pagos aceptados', pt: 'Pagamentos aceitos', de: 'Akzeptierte Zahlungen', zh: '接受的付款方式' },
  'Marques représentées': { en: 'Brands represented', es: 'Marcas representadas', pt: 'Marcas representadas', de: 'Vertretene Marken', zh: '代理品牌' },
  'Statistiques':      { en: 'Statistics', es: 'Estadísticas', pt: 'Estatísticas', de: 'Statistiken', zh: '统计数据' },
  'Annonces actives':  { en: 'Active listings', es: 'Anuncios activos', pt: 'Anúncios ativos', de: 'Aktive Anzeigen', zh: '在售车辆' },
  'Vues totales':      { en: 'Total views', es: 'Vistas totales', pt: 'Visualizações totais', de: 'Aufrufe insgesamt', zh: '总浏览量' },
  'Total annonces':    { en: 'Total listings', es: 'Total de anuncios', pt: 'Total de anúncios', de: 'Anzeigen insgesamt', zh: '总车辆数' },
  "Ans d'expérience":  { en: 'Years of experience', es: 'Años de experiencia', pt: 'Anos de experiência', de: 'Jahre Erfahrung', zh: '经验年数' },
  'Fermé aujourd\u2019hui': { en: 'Closed today', es: 'Cerrado hoy', pt: 'Fechado hoje', de: 'Heute geschlossen', zh: '今日休息' },
  'Langues parlées':   { en: 'Languages spoken', es: 'Idiomas hablados', pt: 'Idiomas falados', de: 'Gesprochene Sprachen', zh: '使用语言' },
  'Certifications':    { en: 'Certifications', es: 'Certificaciones', pt: 'Certificações', de: 'Zertifizierungen', zh: '认证' },
  'Manager':           { en: 'Manager', es: 'Gerente', pt: 'Gerente', de: 'Manager', zh: '经理' },
  'Vendeur':           { en: 'Salesperson', es: 'Vendedor', pt: 'Vendedor', de: 'Verkäufer', zh: '销售员' },
  'Appeler':           { en: 'Call', es: 'Llamar', pt: 'Ligar', de: 'Anrufen', zh: '拨打电话' },
  'Erreur':            { en: 'Error', es: 'Error', pt: 'Erro', de: 'Fehler', zh: '错误' },
  "Impossible d'ouvrir la conversation.": { en: 'Unable to open the conversation.', es: 'No se puede abrir la conversación.', pt: 'Não foi possível abrir a conversa.', de: 'Konversation kann nicht geöffnet werden.', zh: '无法打开对话。' },

  // ── Blog / Guide tab chrome ──
  'Aucun article pour le moment.': { en: 'No articles yet.', es: 'Aún no hay artículos.', pt: 'Nenhum artigo por enquanto.', de: 'Noch keine Artikel.', zh: '暂无文章。' },
  'Les articles de blog apparaîtront ici dès leur publication.': { en: 'Blog posts will appear here once published.', es: 'Los artículos del blog aparecerán aquí una vez publicados.', pt: 'As publicações do blog aparecerão aqui após serem publicadas.', de: 'Blogbeiträge erscheinen hier, sobald sie veröffentlicht werden.', zh: '博客文章发布后将显示在此处。' },
  'Aucun guide pour le moment.': { en: 'No guides yet.', es: 'Aún no hay guías.', pt: 'Nenhum guia por enquanto.', de: 'Noch keine Ratgeber.', zh: '暂无指南。' },
  'Les guides et conseils apparaîtront ici dès leur publication.': { en: 'Guides and tips will appear here once published.', es: 'Las guías y consejos aparecerán aquí una vez publicados.', pt: 'Guias e dicas aparecerão aqui após serem publicados.', de: 'Ratgeber und Tipps erscheinen hier, sobald sie veröffentlicht werden.', zh: '指南和建议发布后将显示在此处。' },
  'sur':               { en: 'of', es: 'de', pt: 'de', de: 'von', zh: '/' },
  'article':           { en: 'article', es: 'artículo', pt: 'artigo', de: 'Artikel', zh: '篇文章' },
  'articles':          { en: 'articles', es: 'artículos', pt: 'artigos', de: 'Artikel', zh: '篇文章' },
  'guide':             { en: 'guide', es: 'guía', pt: 'guia', de: 'Ratgeber', zh: '篇指南' },
  'guides':            { en: 'guides', es: 'guías', pt: 'guias', de: 'Ratgeber', zh: '篇指南' },
  'photo':             { en: 'photo', es: 'foto', pt: 'foto', de: 'Foto', zh: '张照片' },
  'photos':            { en: 'photos', es: 'fotos', pt: 'fotos', de: 'Fotos', zh: '张照片' },
  'Lire':              { en: 'Read', es: 'Leer', pt: 'Ler', de: 'Lesen', zh: '阅读' },
  'Rechercher un article…': { en: 'Search an article…', es: 'Buscar un artículo…', pt: 'Buscar um artigo…', de: 'Artikel suchen…', zh: '搜索文章…' },
  'Rechercher un guide…': { en: 'Search a guide…', es: 'Buscar una guía…', pt: 'Buscar um guia…', de: 'Ratgeber suchen…', zh: '搜索指南…' },
  'Aucun article pour': { en: 'No article for', es: 'Ningún artículo para', pt: 'Nenhum artigo para', de: 'Kein Artikel für', zh: '没有相关文章' },
  'Aucun guide pour':  { en: 'No guide for', es: 'Ninguna guía para', pt: 'Nenhum guia para', de: 'Kein Ratgeber für', zh: '没有相关指南' },
  'Effacer la recherche': { en: 'Clear search', es: 'Borrar búsqueda', pt: 'Limpar pesquisa', de: 'Suche zurücksetzen', zh: '清除搜索' },

  // ── Vehicles tab chrome ──
  'Filtrer':           { en: 'Filter', es: 'Filtrar', pt: 'Filtrar', de: 'Filtern', zh: '筛选' },
  'Toutes marques':    { en: 'All makes', es: 'Todas las marcas', pt: 'Todas as marcas', de: 'Alle Marken', zh: '所有品牌' },
  'Toutes années':     { en: 'All years', es: 'Todos los años', pt: 'Todos os anos', de: 'Alle Jahre', zh: '所有年份' },
  'Prix min':          { en: 'Min price', es: 'Precio mín.', pt: 'Preço mín.', de: 'Min. Preis', zh: '最低价格' },
  'Prix max':          { en: 'Max price', es: 'Precio máx.', pt: 'Preço máx.', de: 'Max. Preis', zh: '最高价格' },
  'Tous km':           { en: 'Any mileage', es: 'Cualquier km', pt: 'Qualquer km', de: 'Beliebige km', zh: '所有里程' },
  'Trier par':         { en: 'Sort by', es: 'Ordenar por', pt: 'Ordenar por', de: 'Sortieren nach', zh: '排序方式' },
  'Prix croissant':    { en: 'Price: low to high', es: 'Precio ascendente', pt: 'Preço crescente', de: 'Preis aufsteigend', zh: '价格从低到高' },
  'Prix décroissant':  { en: 'Price: high to low', es: 'Precio descendente', pt: 'Preço decrescente', de: 'Preis absteigend', zh: '价格从高到低' },
  'Plus récent':       { en: 'Newest', es: 'Más reciente', pt: 'Mais recente', de: 'Neueste', zh: '最新' },
  'Plus ancien':       { en: 'Oldest', es: 'Más antiguo', pt: 'Mais antigo', de: 'Älteste', zh: '最早' },
  'Neuf':              { en: 'New', es: 'Nuevo', pt: 'Novo', de: 'Neu', zh: '全新' },
  'Occasion':          { en: 'Used', es: 'Usado', pt: 'Usado', de: 'Gebraucht', zh: '二手' },
  'Première main':     { en: 'First owner', es: 'Primera mano', pt: 'Primeiro dono', de: 'Erstbesitz', zh: '一手车' },
  'Sous garantie':     { en: 'Under warranty', es: 'Con garantía', pt: 'Com garantia', de: 'Mit Garantie', zh: '保修期内' },
  'Automatique':       { en: 'Automatic', es: 'Automático', pt: 'Automático', de: 'Automatik', zh: '自动挡' },
  'Manuelle':          { en: 'Manual', es: 'Manual', pt: 'Manual', de: 'Schaltgetriebe', zh: '手动挡' },
  'Semi-auto':         { en: 'Semi-auto', es: 'Semiautomático', pt: 'Semiautomático', de: 'Halbautomatik', zh: '半自动' },
  'Voiture':           { en: 'Car', es: 'Coche', pt: 'Carro', de: 'Auto', zh: '轿车' },
  'Van / Camion':      { en: 'Van / Truck', es: 'Furgoneta / Camión', pt: 'Van / Caminhão', de: 'Transporter / LKW', zh: '厢式车 / 卡车' },
  'Moto':              { en: 'Motorbike', es: 'Moto', pt: 'Moto', de: 'Motorrad', zh: '摩托车' },
  'Électrique':        { en: 'Electric', es: 'Eléctrico', pt: 'Elétrico', de: 'Elektro', zh: '电动' },
  'Camion':            { en: 'Truck', es: 'Camión', pt: 'Caminhão', de: 'LKW', zh: '卡车' },
  'Pickup':            { en: 'Pickup', es: 'Pickup', pt: 'Picape', de: 'Pick-up', zh: '皮卡' },
  'Minivan':           { en: 'Minivan', es: 'Monovolumen', pt: 'Minivan', de: 'Minivan', zh: '小型客车' },
  'Essence':           { en: 'Petrol', es: 'Gasolina', pt: 'Gasolina', de: 'Benzin', zh: '汽油' },
  'Diesel':            { en: 'Diesel', es: 'Diésel', pt: 'Diesel', de: 'Diesel', zh: '柴油' },
  'Hybride':           { en: 'Hybrid', es: 'Híbrido', pt: 'Híbrido', de: 'Hybrid', zh: '混合动力' },
  'GPL':               { en: 'LPG', es: 'GLP', pt: 'GPL', de: 'Autogas', zh: '液化石油气' },
  'Effacer':           { en: 'Clear', es: 'Borrar', pt: 'Limpar', de: 'Löschen', zh: '清除' },
  'Titre, marque…':    { en: 'Title, make…', es: 'Título, marca…', pt: 'Título, marca…', de: 'Titel, Marke…', zh: '标题、品牌…' },
  'véhicule':          { en: 'vehicle', es: 'vehículo', pt: 'veículo', de: 'Fahrzeug', zh: '辆车' },
  'véhicules':         { en: 'vehicles', es: 'vehículos', pt: 'veículos', de: 'Fahrzeuge', zh: '辆车' },
  'Vue grille':        { en: 'Grid view', es: 'Vista de cuadrícula', pt: 'Visualização em grade', de: 'Rasteransicht', zh: '网格视图' },
  'Vue liste':         { en: 'List view', es: 'Vista de lista', pt: 'Visualização em lista', de: 'Listenansicht', zh: '列表视图' },
  'Impossible de charger les annonces.': { en: 'Unable to load listings.', es: 'No se pueden cargar los anuncios.', pt: 'Não foi possível carregar os anúncios.', de: 'Anzeigen können nicht geladen werden.', zh: '无法加载车辆。' },
  'Km N/A':            { en: 'Mileage N/A', es: 'Km N/D', pt: 'Km N/D', de: 'km k. A.', zh: '里程未知' },
  'Précédent':         { en: 'Previous', es: 'Anterior', pt: 'Anterior', de: 'Zurück', zh: '上一页' },
  'Suivant':           { en: 'Next', es: 'Siguiente', pt: 'Próximo', de: 'Weiter', zh: '下一页' },
  'Aucun véhicule ne correspond à ces critères.': { en: 'No vehicle matches these criteria.', es: 'Ningún vehículo coincide con estos criterios.', pt: 'Nenhum veículo corresponde a estes critérios.', de: 'Kein Fahrzeug entspricht diesen Kriterien.', zh: '没有符合这些条件的车辆。' },
  'Aucune annonce active pour le moment.': { en: 'No active listings at the moment.', es: 'No hay anuncios activos por el momento.', pt: 'Nenhum anúncio ativo no momento.', de: 'Derzeit keine aktiven Anzeigen.', zh: '目前没有在售车辆。' },
  'Effacer les filtres': { en: 'Clear filters', es: 'Borrar filtros', pt: 'Limpar filtros', de: 'Filter zurücksetzen', zh: '清除筛选' },
  'Contacter le concessionnaire': { en: 'Contact the dealer', es: 'Contactar al concesionario', pt: 'Contatar a concessionária', de: 'Händler kontaktieren', zh: '联系经销商' },
  'Voir toutes les annonces sur AutoMoto': { en: 'See all listings on AutoMoto', es: 'Ver todos los anuncios en AutoMoto', pt: 'Ver todos os anúncios na AutoMoto', de: 'Alle Anzeigen auf AutoMoto ansehen', zh: '在 AutoMoto 上查看所有车辆' },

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
