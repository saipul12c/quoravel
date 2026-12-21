import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoSeriousViolations(page: import('@playwright/test').Page, path: string) {
  await page.goto(path);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );

  expect(
    serious.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
}

test('beranda lolos axe WCAG 2.2 AA (tanpa pelanggaran serius)', async ({ page }) => {
  await expectNoSeriousViolations(page, '/');
});

test('halaman login lolos axe WCAG 2.2 AA (tanpa pelanggaran serius)', async ({ page }) => {
  await expectNoSeriousViolations(page, '/login');
});
