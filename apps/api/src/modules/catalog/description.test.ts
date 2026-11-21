import { describe, expect, it } from 'vitest';
import { renderDescription } from './description';

describe('renderDescription', () => {
  it('turns paragraphs and bullet blocks into a small HTML subset', () => {
    const html = renderDescription(
      'Soft, safe and washable.\nMade for little hands.\n\n- BPA free\n- Ages 1–3\n\n\nGift-ready box.',
    );
    expect(html).toBe(
      '<p>Soft, safe and washable.<br>Made for little hands.</p><ul><li>BPA free</li><li>Ages 1–3</li></ul><p>Gift-ready box.</p>',
    );
  });

  it('escapes everything, so markup and scripts arrive as text', () => {
    expect(renderDescription('<script>alert(1)</script> & "quotes"')).toBe(
      '<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;</p>',
    );
    expect(renderDescription('- <img src=x onerror=alert(1)>')).toBe(
      '<ul><li>&lt;img src=x onerror=alert(1)&gt;</li></ul>',
    );
  });

  it('returns null for an empty description', () => {
    expect(renderDescription('  \n\n ')).toBeNull();
  });
});
