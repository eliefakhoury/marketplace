/**
 * @module lib/slugify
 *
 * Generates an SEO-friendly URL slug for a listing.
 */

/**
 * Returns a URL-safe slug combining make, model, year and id.
 * Example: "toyota-corolla-2020-42"
 */
export function slugify(make: string, model: string, year: number, id: number): string {
  const base = `${make}-${model}-${year}`
    .toLowerCase()
    .replace(/[àáâãäå]/g, 'a')
    .replace(/[èéêë]/g, 'e')
    .replace(/[ìíîï]/g, 'i')
    .replace(/[òóôõö]/g, 'o')
    .replace(/[ùúûü]/g, 'u')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base}-${id}`;
}
