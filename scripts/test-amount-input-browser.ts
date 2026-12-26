import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 5193 } });
await server.listen();
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const url = server.resolvedUrls?.local[0];
    assert.ok(url);
    await page.goto(new URL('scripts/fixtures/amount-input.html', url).href);
    const amount = page.getByLabel('Amount', { exact: true });
    const override = page.getByLabel('Override', { exact: true });
    const required = page.getByLabel('Required', { exact: true });
    const blur = page.getByRole('button', { name: 'Blur' });
    assert.equal(await amount.inputValue(), '0');
    await amount.click();
    await amount.press('End');
    await amount.pressSequentially('20000');
    assert.equal(await amount.inputValue(), '20000');
    assert.equal(await page.getByTestId('amount-value').textContent(), '20000');
    await amount.fill('00035.50');
    assert.equal(await amount.inputValue(), '35.50');
    await blur.click();
    assert.equal(await amount.inputValue(), '35.5');
    await amount.fill('');
    assert.equal(await amount.inputValue(), '');
    assert.equal(await page.getByTestId('amount-value').textContent(), '0');
    await amount.pressSequentially('0.5');
    assert.equal(await amount.inputValue(), '0.5');
    assert.equal(await page.getByTestId('amount-value').textContent(), '0.5');
    await amount.fill('000.50');
    assert.equal(await amount.inputValue(), '0.50');
    await blur.click();
    assert.equal(await override.inputValue(), '250');
    await override.fill('0');
    await blur.click();
    assert.equal(await override.inputValue(), '0');
    assert.equal(await page.getByTestId('override-value').textContent(), '0');
    await override.fill('');
    assert.equal(await override.inputValue(), '');
    await blur.click();
    assert.equal(await override.inputValue(), '250');
    assert.equal(await page.getByTestId('override-value').textContent(), 'inherited');
    assert.equal(await required.evaluate((el: HTMLInputElement) => el.validity.valueMissing), true);
    await required.fill('-1');
    assert.equal(await required.evaluate((el: HTMLInputElement) => el.validity.rangeUnderflow), true);
    await required.fill('0.001');
    assert.equal(await required.evaluate((el: HTMLInputElement) => el.validity.stepMismatch), true);
    await required.fill('000.50');
    assert.equal(await required.inputValue(), '0.50');
    assert.equal(await required.evaluate((el: HTMLInputElement) => el.validity.valid), true);
    console.log('PASS: leading zeros, typing decimals, empty fields, inherited and explicit zero rates, native validation');
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
