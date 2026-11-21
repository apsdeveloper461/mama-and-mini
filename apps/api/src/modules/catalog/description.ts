const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );

const BULLET = /^\s*[-•*]\s+/;

/**
 * Product descriptions are typed as plain text; this turns them into the small HTML subset the
 * storefront renders. Every character of input is escaped, so no markup or script from the editor
 * (or an imported file) can reach a customer's browser (docs/PLAN.md §10.6).
 *
 * - Blank lines separate blocks.
 * - A block whose lines all start with "- ", "* " or "• " becomes a bulleted list.
 * - Other single line breaks inside a paragraph become <br>.
 */
export function renderDescription(text: string): string | null {
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
  if (blocks.length === 0) return null;

  return blocks
    .map((block) => {
      const lines = block.split('\n').map((line) => line.trim());
      if (lines.every((line) => BULLET.test(line))) {
        const items = lines.map((line) => `<li>${escapeHtml(line.replace(BULLET, ''))}</li>`);
        return `<ul>${items.join('')}</ul>`;
      }
      return `<p>${lines.map(escapeHtml).join('<br>')}</p>`;
    })
    .join('');
}
