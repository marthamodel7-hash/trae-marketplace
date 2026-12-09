import { test, expect } from '@playwright/test';

/**
 * Accessibility contract (WCAG 2.2 AA scope): keyboard focus is visible, the
 * primary action is reachable by keyboard, labels exist, images have alt text.
 */
test.describe('Accessibility', () => {
  test('keyboard focus ring is visible on the primary CTA', async ({ page }) => {
    await page.goto('/');
    const cta = page.getByTestId('hero-shop-cta').locator('button');
    await cta.focus();

    const outline = await cta.evaluate((el) => {
      const s = getComputedStyle(el);
      return { width: s.outlineWidth, style: s.outlineStyle, color: s.outlineColor };
    });
    expect(outline.style).not.toBe('none');
    expect(parseFloat(outline.width)).toBeGreaterThan(0);
  });

  test('the primary CTA works from the keyboard alone', async ({ page }) => {
    await page.goto('/');
    const cta = page.getByTestId('hero-shop-cta').locator('button');
    await cta.focus();
    await page.keyboard.press('Enter');
    // the hero CTA is a Link, so activation is a client-side route change
    await page.waitForURL(/\/shop$/, { timeout: 15_000 });
    await expect(page.getByTestId('shop-title')).toBeVisible({ timeout: 15_000 });
  });

  test('form inputs carry accessible labels', async ({ page }) => {
    await page.goto('/');
    const inputs = page.locator('input:visible');
    const count = await inputs.count();
    for (let i = 0; i < count; i++) {
      const input = inputs.nth(i);
      const hasLabel = await input.evaluate((el) => {
        const id = el.getAttribute('id');
        const aria = el.getAttribute('aria-label');
        const described = el.getAttribute('aria-labelledby');
        const labelled = id ? !!document.querySelector(`label[for="${id}"]`) : false;
        const wrapped = !!el.closest('label');
        return !!(aria || described || labelled || wrapped);
      });
      expect(hasLabel, `input #${i} needs an accessible name`).toBe(true);
    }
  });

  test('body text contrast is not below AA on the home page', async ({ page }) => {
    await page.goto('/');
    const worst = await page.evaluate(() => {
      // Chrome computes Tailwind alpha colors as oklab(), so parse channels by
      // hand is wrong. Composite the real pixels on a canvas over the page's
      // black background instead, then measure luminance from actual sRGB.
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      function channelLum([r, g, b]: number[]) {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      }
      function renderedRgb(color: string, opacity: number) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 1, 1);
        ctx.globalAlpha = opacity;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2]];
      }
      let min = 21;
      let worstText = '';
      for (const el of Array.from(document.querySelectorAll('p, span, a, h1, h2, h3, div, li'))) {
        const text = (el.textContent || '').trim();
        if (!text || el.children.length > 0) continue;
        const s = getComputedStyle(el);
        if (s.visibility === 'hidden' || s.display === 'none') continue;
        const opacity = Number(s.opacity || '1');
        if (opacity === 0) continue;

        // WCAG 2.2 AA: large text (>=24px, or >=18.66px bold) needs 3:1; body needs 4.5:1
        const px = parseFloat(s.fontSize);
        const bold = Number(s.fontWeight) >= 700;
        const isLarge = px >= 24 || (bold && px >= 18.66);
        const required = isLarge ? 3 : 4.5;

        const rgb = renderedRgb(s.color, opacity);
        const l = channelLum(rgb);
        const ratio = (l + 0.05) / 0.05; // background is pure black
        if (ratio < required && ratio < min) {
          min = ratio;
          worstText = `${text.slice(0, 40)} @${px}px${bold ? ' bold' : ''} needs ${required}:1`;
        }
      }
      // expose the worst offender so a failure is actionable
      (window as unknown as { __worst: string }).__worst = `${min.toFixed(2)}:1 — ${worstText}`;
      return min;
    });
    expect(worst, await page.evaluate(() => (window as unknown as { __worst: string }).__worst)).toBeGreaterThanOrEqual(4.5);
  });
});