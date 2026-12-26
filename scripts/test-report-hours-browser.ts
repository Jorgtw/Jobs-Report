import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { calculateReportHours } from '../src/utils/reportHours.ts';

assert.equal(calculateReportHours('08:00', '17:00', 1), 8);
assert.equal(calculateReportHours('08:15', '17:00', 0.75), 8);
assert.equal(calculateReportHours('22:00', '06:00', 0.5), 7.5);
assert.equal(calculateReportHours('08:00', '17:00', 1, 7), 7);
assert.equal(calculateReportHours('08:00', '17:00', 1, 0), 0);
assert.equal(calculateReportHours('08:00', '08:00', 0), 0);
assert.equal(calculateReportHours('08:00', '09:00', 2), 0);
assert.equal(calculateReportHours('', '', 0), 0);
assert.equal(calculateReportHours('invalid', '17:00', 1), 0);

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 5194 } });
await server.listen();
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const url = server.resolvedUrls?.local[0];
    assert.ok(url);
    await page.goto(new URL('scripts/fixtures/report-hours.html', url).href);
    const main = page.getByLabel('Main total', { exact: true });
    const helper = page.getByLabel('Helper total', { exact: true });
    const pause = page.getByLabel('Pause', { exact: true });
    const extra = page.getByLabel('Extra', { exact: true });
    const team = page.getByTestId('team-total');
    const blur = page.getByRole('button', { name: 'Blur', exact: true });
    assert.equal(await main.inputValue(), '8');
    assert.equal(await helper.inputValue(), '8');
    assert.equal(await team.textContent(), '16');
    await main.fill('007');
    assert.equal(await main.inputValue(), '7');
    assert.equal(await team.textContent(), '15');
    await page.getByRole('button', { name: 'Reset main total' }).click();
    assert.equal(await main.inputValue(), '8');
    assert.equal(await page.getByTestId('manual').textContent(), 'auto');
    await pause.fill('00.5');
    await blur.click();
    assert.equal(await pause.inputValue(), '0.5');
    assert.equal(await main.inputValue(), '8.5');
    await extra.click();
    await extra.press('End');
    await extra.pressSequentially('2');
    assert.equal(await extra.inputValue(), '2');
    assert.equal(await main.inputValue(), '8.5');
    assert.equal(await page.getByTestId('ordinary').textContent(), '6.5');
    await helper.fill('0');
    await blur.click();
    assert.equal(await helper.inputValue(), '0');
    assert.equal(await team.textContent(), '8.5');
    await page.getByRole('button', { name: 'Reset helper total' }).click();
    assert.equal(await helper.inputValue(), '8');
    assert.equal(await team.textContent(), '16.5');
    await main.fill('');
    await blur.click();
    assert.equal(await main.inputValue(), '8.5');
    await page.getByLabel('Start', { exact: true }).fill('22:00');
    await page.getByLabel('End', { exact: true }).fill('06:00');
    assert.equal(await main.inputValue(), '7.5');
    assert.equal(await helper.inputValue(), '7');
    assert.equal(await team.textContent(), '14.5');
    console.log('PASS: automatic and manual totals, reset, leading zeros, pauses, extra classification, team aggregation, midnight');
  } finally { await browser.close(); }
} finally { await server.close(); }
