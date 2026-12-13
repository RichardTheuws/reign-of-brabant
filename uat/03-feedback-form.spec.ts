import { expect, test } from '@playwright/test';

// Het feedbackvenster stond binnen #game-hud en was vanuit het hoofdmenu onzichtbaar (13-12-2026).
test.describe('UAT-03 feedbackformulier', () => {
  test('opent vanuit het hoofdmenu, bovenop het menu, en meldt eerlijk als de dienst niet antwoordt', async ({ page }) => {
    // De dev-server heeft geen feedback-dienst: laat de route zelf een 503 geven.
    await page.route('**/api/feedback/report', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false}' }));

    await page.goto('/play/');
    await expect(page.locator('#btn-menu-feedback')).toBeVisible();
    await page.click('#btn-menu-feedback');

    const modal = page.locator('#feedback-modal');
    await expect(modal).toBeVisible();
    const onTop = await page.evaluate(() => {
      const el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      return !!el && !!el.closest('#feedback-modal');
    });
    expect(onTop).toBe(true);

    await page.click('.feedback-cat[data-cat="bug"]');
    await page.fill('#feedback-title-input', 'UAT-melding');
    await page.fill('#feedback-desc-input', 'Wordt niet verstuurd: de route is onderschept.');
    await page.click('#feedback-submit');
    await expect(page.locator('#feedback-confirm-text')).toContainText('niet aangekomen');

    await page.click('#feedback-done');
    await expect(modal).toBeHidden();
  });
});
