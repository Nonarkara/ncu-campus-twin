import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const BASE_URL = 'http://localhost:5173';

const LENSES = [
  { name: 'Today', id: 'today', tabIndex: 0 },
  { name: 'Twin', id: 'twin', tabIndex: 1 },
  { name: 'Power', id: 'power', tabIndex: 2 },
  { name: 'Move', id: 'move', tabIndex: 3 },
  { name: 'Find', id: 'find', tabIndex: 4 },
];

async function run() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  console.log('Navigating to', BASE_URL);
  await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('[role="tablist"]', { timeout: 10000 });
  await page.waitForTimeout(2000);

  let allViolations = [];

  for (const lens of LENSES) {
    console.log(`\n=== Testing ${lens.name} lens ===`);

    const tabs = page.locator('[role="tab"]');
    await tabs.nth(lens.tabIndex).click();

    await page.waitForSelector('section.panel', { timeout: 5000 });
    await page.waitForTimeout(1500);

    const results = await new AxeBuilder({ page })
      .include('section.panel')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      .analyze();

    if (results.violations.length > 0) {
      console.log(`  ❌ ${results.violations.length} violations found`);
      for (const violation of results.violations) {
        console.log(`    [${violation.impact}] ${violation.id}: ${violation.description}`);
        console.log(`      Help: ${violation.helpUrl}`);
        console.log(`      Nodes: ${violation.nodes.length}`);
        for (const node of violation.nodes.slice(0, 3)) {
          console.log(`      - ${node.target.join(' ')}`);
          console.log(`        ${node.failureSummary}`);
        }
        allViolations.push({ lens: lens.name, ...violation });
      }
    } else {
      console.log(`  ✅ No violations`);
    }
  }

  // Keyboard navigation test
  console.log('\n=== Keyboard Navigation Test ===');
  const tabs = page.locator('[role="tab"]');

  await tabs.nth(0).focus();
  await tabs.nth(0).press('ArrowRight');
  await page.waitForTimeout(100);
  const focusedAfterRight = await page.evaluate(() => document.activeElement?.textContent?.trim());
  console.log(`  After ArrowRight from first: ${focusedAfterRight}`);

  await tabs.nth(4).focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(100);
  const focusedAfterWrap = await page.evaluate(() => document.activeElement?.textContent?.trim());
  console.log(`  After ArrowRight from last (wrap): ${focusedAfterWrap}`);

  await page.keyboard.press('Home');
  await page.waitForTimeout(100);
  const focusedHome = await page.evaluate(() => document.activeElement?.textContent?.trim());
  console.log(`  After Home: ${focusedHome}`);

  await page.keyboard.press('End');
  await page.waitForTimeout(100);
  const focusedEnd = await page.evaluate(() => document.activeElement?.textContent?.trim());
  console.log(`  After End: ${focusedEnd}`);

  // Search input test
  console.log('\n=== Search Input Test ===');
  const searchInput = page.locator('[role="searchbox"]');
  const isVisible = await searchInput.isVisible();
  const ariaLabel = await searchInput.getAttribute('aria-label');
  console.log(`  Visible: ${isVisible}, aria-label: ${ariaLabel}`);
  if (isVisible && ariaLabel) console.log('  ✅ Search input accessible');

  // Buttons test
  console.log('\n=== Buttons Accessible Names ===');
  const buttons = page.locator('button');
  const buttonCount = await buttons.count();
  let unnamedButtons = 0;
  for (let i = 0; i < buttonCount; i++) {
    const btn = buttons.nth(i);
    const name = await btn.getAttribute('aria-label') ||
                 await btn.textContent() ||
                 await btn.getAttribute('title');
    if (!name?.trim()) unnamedButtons++;
  }
  console.log(`  Total buttons: ${buttonCount}, Unnamed: ${unnamedButtons}`);
  if (unnamedButtons === 0) console.log('  ✅ All buttons have accessible names');

  // Images test
  console.log('\n=== Images Alt Text ===');
  const images = page.locator('img');
  const imageCount = await images.count();
  let missingAlt = 0;
  for (let i = 0; i < imageCount; i++) {
    const alt = await images.nth(i).getAttribute('alt');
    if (alt === null) missingAlt++;
  }
  console.log(`  Total images: ${imageCount}, Missing alt: ${missingAlt}`);
  if (missingAlt === 0) console.log('  ✅ All images have alt text');

  // Focus indicator test
  console.log('\n=== Focus Indicators ===');
  await page.keyboard.press('Tab');
  const focused1 = await page.evaluate(() => document.activeElement?.tagName);
  await page.keyboard.press('Tab');
  const focused2 = await page.evaluate(() => document.activeElement?.tagName);
  console.log(`  First focus: ${focused1}, Second focus: ${focused2}`);
  if (focused1 !== 'BODY' && focused2 !== 'BODY') console.log('  ✅ Focus moves correctly');

  await browser.close();

  console.log('\n' + '='.repeat(60));
  console.log('ACCESSIBILITY AUDIT SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total violations: ${allViolations.length}`);

  if (allViolations.length > 0) {
    const byImpact = {};
    for (const v of allViolations) {
      byImpact[v.impact] = (byImpact[v.impact] || 0) + 1;
    }
    for (const [impact, count] of Object.entries(byImpact)) {
      console.log(`  ${impact}: ${count}`);
    }
    process.exit(1);
  } else {
    console.log('  ✅ Clean — 0 violations across all lenses');
    process.exit(0);
  }
}

run().catch(e => {
  console.error('Audit failed:', e);
  process.exit(1);
});
