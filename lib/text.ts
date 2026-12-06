/**
 * Strip HTML tags, decode common entities, collapse whitespace,
 * and optionally truncate with an ellipsis.
 */
export function plainText(html: string | null | undefined, max?: number): string {
  if (!html) return "";
  const cleaned = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

  if (max != null && cleaned.length > max) {
    return `${cleaned.slice(0, max - 1).trimEnd()}…`;
  }
  return cleaned;
}
