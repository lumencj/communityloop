import { test, expect } from '@playwright/test';

// The sample flyers are dated December 11 to 20, 2026, so tests pin the clock to just before them.
const TODAY = new Date('2026-12-06T10:00:00');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(TODAY);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => localStorage.clear()); // start every test from the sample data
  await page.reload();
});

test.afterEach(async ({ page }) => {
  expect(page.errors, 'no JavaScript errors on the page').toEqual([]);
});

test('Flyer Board shows the sample flyers', async ({ page }) => {
  await expect(page).toHaveTitle(/CommunityLoop/);
  await expect(page.locator('#rnotes .pinf').first()).toBeVisible();
  expect(await page.locator('.pinf').count()).toBeGreaterThanOrEqual(5);
});

test('every screen opens without errors', async ({ page }) => {
  for (const view of ['board', 'plans', 'calendar', 'create', 'hub', 'chat', 'rewards', 'alerts', 'prefs']) {
    await page.evaluate((v) => { location.hash = v; }, view);
    await page.waitForTimeout(150);
  }
});

test('flyer detail shows the safety notice and RSVP works', async ({ page }) => {
  await page.locator('#rnotes .pinf').first().click();
  await expect(page.locator('.disclose')).toBeVisible();
  await page.locator('[data-rsvp=going]').click();
  await expect(page.locator('[data-rsvp=going]')).toHaveClass(/\bon\b/);
});

test('LoopGuard requires the honesty check and blocks a made-up location', async ({ page }) => {
  await page.evaluate(() => { location.hash = 'create'; });
  await page.fill('#cf [data-f=title]', 'Winter Coat Drive');
  await page.fill('#cf [data-f=date]', '2026-12-12');
  await page.fill('#cf [data-f=time]', '10:00');
  await page.fill('#cf [data-f=place]', 'xkqzvbt plmrrrt');
  await page.fill('#cf [data-f=org]', 'Milpitas Rotary');

  await page.click('#cf button[type=submit]');
  await expect(page.locator('#cguard .guardbox')).toHaveCount(0); // the required checkbox stops the post

  await page.check('#cf [name=attest]');
  await page.click('#cf button[type=submit]');
  await expect(page.locator('#cguard .guardbox')).toHaveClass(/\bblocked\b/);
});

test('a new post waits in the review queue until all checks are ticked', async ({ page }) => {
  await page.evaluate(() => { location.hash = 'create'; });
  await page.fill('#cf [data-f=title]', 'Winter Coat Drive');
  await page.fill('#cf [data-f=date]', '2026-12-12');
  await page.fill('#cf [data-f=time]', '10:00');
  await page.fill('#cf [data-f=place]', 'Milpitas Library');
  await page.fill('#cf [data-f=org]', 'Milpitas Rotary');
  await page.check('#cf [name=attest]');
  await page.click('#cf button[type=submit]');

  await page.evaluate(() => { location.hash = 'hub'; });
  await page.click('[data-htab=review]');
  const approve = page.locator('[data-approve]').first();
  await expect(approve).toBeDisabled();
  const checks = page.locator('.verifybox').first().locator('[data-vchk]');
  for (let i = 0; i < 4; i++) await checks.nth(i).check();
  await expect(approve).toBeEnabled();
});

test('switching to Spanish changes the menus', async ({ page }) => {
  const nav = page.locator('nav').first();
  const before = await nav.innerText();
  await page.evaluate(() => { location.hash = 'prefs'; });
  await page.click('[data-lang=es]');
  await expect.poll(() => nav.innerText()).not.toBe(before);
});
