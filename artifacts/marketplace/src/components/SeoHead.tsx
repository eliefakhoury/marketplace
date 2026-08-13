import { Helmet } from 'react-helmet-async';

interface SeoHeadProps {
  title: string;
  description: string;
  canonicalPath?: string; // e.g. "/sell"
  ogType?: 'website' | 'article';
  ogImage?: string; // full URL
}

const BASE_URL = 'https://automoto.ci';
const SITE_NAME = 'AutoMoto';
const DEFAULT_OG_IMAGE = '/og-default.png';

export default function SeoHead({
  title,
  description,
  canonicalPath = '/',
  ogType = 'website',
  ogImage = DEFAULT_OG_IMAGE,
}: SeoHeadProps) {
  const fullTitle = `${title} — ${SITE_NAME}`;
  const canonical = `${BASE_URL}${canonicalPath}`;

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={canonical} />
      <meta property="og:type" content={ogType} />
      <meta property="og:url" content={canonical} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={ogImage} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={ogImage} />
    </Helmet>
  );
}
