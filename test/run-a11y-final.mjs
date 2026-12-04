import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const BASE_URL = 'http://localhost:5173';

const LENSES = [
  { name: 'Today', id: 'today', tabIndex: 0 },
  { name: 'Twin', id: 'twin', tabIndex: 1 },
  { name: 'Ground', id: 'ground', tabIndex: 2 },
  { name: 'Power', id: 'power', tabIndex: 3 },
  { name: 'Move', id: 'move', tabIndex: 4 },
  { name: 'Find', id: 'find', tabIndex: 5 },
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
    
    // Click the lens tab
    const tabs = page.locator('[role="tab"]');
    await tabs.nth(lens.tabIndex).click();
    
    // Wait for content to update - use the panel section
    await page.waitForSelector('section.panel', { timeout: 5000 });
    await page.waitForTimeout(1500);
    
    // Run axe on the panel section (main content area)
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
  
  // Check initial focus
  const initiallyFocused = await page.evaluate(() => document.activeElement?.getAttribute('role') === 'tab');
  console.log(`  Initially focused tab: ${initiallyFocused}`);
  
  // Test arrow navigation
  await tabs.nth(0).focus();
  await tabs.nth(0).press('ArrowRight');
  await page.waitForTimeout(100);
  const focusedAfterRight = await page.evaluate(() => document.activeElement?.textContent?.trim());
  console.log(`  After ArrowRight: ${focusedAfterRight}`);
  
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(100);
  const focusedAfterLeft = await page.evaluate(() => document.activeElement?.textContent?.trim());
  console.log(`  After ArrowLeft: ${focusedAfterLeft}`);
  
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
  
  // Headings order test
  console.log('\n=== Headings Order ===');
  const headings = page.locator('h1, h2, h3, h4, h5, h6');
  const headingCount = await headings.count();
  let lastLevel = 0;
  let headingIssues = 0;
  for (let i = 0; i < headingCount; i++) {
    const tagName = await headings.nth(i).evaluate(el => el.tagName.toLowerCase());
    const level = parseInt(tagName.charAt(1));
    if (level > lastLevel + 1) {
      console.log(`  ❌ Heading level jump: ${lastLevel} -> ${level}`);
      headingIssues++;
    }
    lastLevel = level;
  }
  if (headingIssues === 0) console.log('  ✅ Headings follow logical order');
  
  // Focus indicator test
  console.log('\n=== Focus Indicators ===');
  await page.keyboard.press('Tab');
  const focused1 = await page.evaluate(() => document.activeElement?.tagName);
  await page.keyboard.press('Tab');
  const focused2 = await page.evaluate(() => document.activeElement?.tagName);
  console.log(`  First focus: ${focused1}, Second focus: ${focused2}`);
  if (focused1 !== 'BODY' && focused2 !== 'BODY') console.log('  ✅ Focus moves correctly');
  
  await browser.close();
  
  // Summary
  console.log('\n' + '='.repeat(60));
  console.log('ACCESSIBILITY AUDIT SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total violations: ${allViolations.length}`);
  
  const byImpact = {};
  for (const v of allViolations) {
    byImpact[v.impact] = (byImpact[v.impact] || 0) + 1;
  }
  for (const [impact, count] of Object.entries(byImpact)) {
    console.log(`  ${impact}: ${count}`);
  }
  
  if (allViolations.length > 0) {
    console.log('\nDetailed violations by lens:');
    const byLens = {};
    for (const v of allViolations) {
      byLens[v.lens] = (byLens[v.lens] || 0) + 1;
    }
    for (const [lens, count] of Object.entries(byLens)) {
      console.log(`  ${lens}: ${count}`);
    }
    
    console.log('\n--- ALL VIOLATIONS ---');
    for (const v of allViolations) {
      console.log(`\n[${v.impact.toUpperCase()}] ${v.lens}: ${v.id}`);
      console.log(`  ${v.description}`);
      console.log(`  ${v.helpUrl}`);
    }
  }
  
  // Exit code based on violations
  const criticalViolations = allViolations.filter(v => v.impact === 'critical' || v.impact === 'serious').length;
  process.exit(criticalViolations > 0 ? 1 : 0);
}

run().catch(e => {
  console.error('Audit failed:', e);
  process.exit(1);
});