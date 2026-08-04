import { Helmet } from 'react-helmet-async';

interface SeoHeadProps {
  title: string;
  description: string;
  canonicalPath?: string; // e.g. "/sell"
  ogType?: 'website' | 'article';
}

const BASE_URL = 'https://automoto.ci';
const SITE_NAME = 'AutoMoto';

export default function SeoHead({
  title,
  description,
  canonicalPath = '/',
  ogType = 'website',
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
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
    </Helmet>
  );
}
