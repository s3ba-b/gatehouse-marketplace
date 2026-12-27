import { createHmac } from 'node:crypto';

import { Page, expect, test } from '@playwright/test';

const KRATOS_URL = 'http://kratos.gatehouse.test:4433';
const GATEWAY_URL = 'http://gateway.gatehouse.test:4455';
const PASSWORD = 'correct-horse-battery-staple';

// What an authenticator app does with the enrolled secret (RFC 6238: SHA-1, 30 s
// steps, 6 digits). stepOffset picks an earlier code, e.g. -10 is 5 minutes old.
function totpCode(base32Secret: string, stepOffset = 0): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...base32Secret]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));

  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset));

  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const value = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, '0');
}

async function register(page: Page, email: string): Promise<void> {
  await page.goto('/registration');
  await page.locator('[data-kratos-node="traits.email"]').fill(email);
  await page.locator('[data-kratos-node="method:profile"]').click();

  await page.locator('[data-kratos-node="password"]').waitFor();
  await page.locator('[data-kratos-node="password"]').fill(PASSWORD);
  await page.locator('[data-kratos-node="method:password"]').click();

  await page.waitForURL('**/products');
}

async function submitPassword(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.locator('[data-kratos-node="identifier"]').fill(email);
  await page.locator('[data-kratos-node="password"]').fill(PASSWORD);
  await page.locator('[data-kratos-node="method:password"]').click();
}

async function submitCode(page: Page, code: string): Promise<void> {
  await page.locator('[data-kratos-node="totp_code"]').fill(code);
  await page.locator('[data-kratos-node="method:totp"]').click();
}

// End-to-end payoff of issue #28: a customer adds an authenticator app in account
// settings, and from then on a password alone opens nothing, neither in Kratos nor
// at the gateway, until the code raises the session to AAL2.
test('enroll TOTP, log in with the second factor, and turn it off again', async ({ page }) => {
  const email = `totp-${Date.now()}@example.test`;
  const totpSection = page.locator('[data-kratos-group="totp"]');
  let secret = '';

  await test.step('enroll from account settings, after one rejected code', async () => {
    await register(page, email);
    await page.goto('/settings');

    await expect(totpSection.locator('[data-kratos-node="totp_qr"]')).toBeVisible();
    secret = await totpSection.locator('[data-kratos-node="totp_secret_key"]').innerText();

    await submitCode(page, totpCode(secret, -10));
    await expect(totpSection.getByText(/code is invalid/i)).toBeVisible();

    await submitCode(page, totpCode(secret));
    await expect(page.getByText('Your changes have been saved!')).toBeVisible();
    await expect(totpSection.locator('[data-kratos-node="totp_unlink:true"]')).toBeVisible();
  });

  await test.step('the password alone is not enough', async () => {
    // Drops the session, as the other specs do (there is no logout button yet).
    await page.context().clearCookies();

    await submitPassword(page, email);
    await expect(page.locator('[data-kratos-node="totp_code"]')).toBeVisible();

    const gatewayResponse = await page.request.get(`${GATEWAY_URL}/products`);
    expect(gatewayResponse.status()).toBe(401);
  });

  await test.step('leaving the second step and coming back resumes it', async () => {
    await page.goto('/login');
    await expect(page.locator('[data-kratos-node="totp_code"]')).toBeVisible();
  });

  await test.step('an expired code is rejected with a clear message', async () => {
    await submitCode(page, totpCode(secret, -10));
    await expect(page.getByText(/code is invalid/i)).toBeVisible();
  });

  await test.step('the current code raises the session to AAL2', async () => {
    await submitCode(page, totpCode(secret));
    await page.waitForURL('**/products');
    await expect(page.getByRole('listitem')).not.toHaveCount(0);

    const whoami = await page.request.get(`${KRATOS_URL}/sessions/whoami`);
    expect((await whoami.json()).authenticator_assurance_level).toBe('aal2');
  });

  await test.step('after turning it off, the password is enough again', async () => {
    await page.goto('/settings');
    await totpSection.locator('[data-kratos-node="totp_unlink:true"]').click();
    await expect(totpSection.locator('[data-kratos-node="totp_qr"]')).toBeVisible();

    await page.context().clearCookies();
    await submitPassword(page, email);
    await page.waitForURL('**/products');
  });
});
