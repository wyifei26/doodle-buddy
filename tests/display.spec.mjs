import { test, expect } from '@playwright/test';

test('Display settings default to Chinese and follow the user across studios', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('我是小画家')).toBeVisible();
  await expect(page.getByText('我是家长')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('本地演示');
  const button = name => page.getByRole('button', { name, exact: true });
  await button('显示设置').click();
  await button('English').click();
  await button('Increase Interface size').click();
  await button('Increase Font size').click();
  await button('Done').click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await expect(page.locator('body')).toHaveCSS('zoom', '1.1');
  await expect(page.locator('html')).toHaveCSS('font-size', '17.6px');
  await expect(page.getByText("Who's here today?")).toBeVisible();
  await expect(page.getByText("I'm a parent")).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Local demo');
  await page.getByText("I'm an artist").click();
  await button('Display settings').click();
  await button('Reset').click();
  await button('完成').click();
  await page.goto('./parent/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.locator('body')).toHaveCSS('zoom', '1');
  await expect(page.locator('html')).toHaveCSS('font-size', '16px');
});

test('Language switching preserves custom invitations and local hints use Chinese', async ({ page }) => {
  await page.goto('./parent/');
  if (process.env.DOODLE_TEST_PAGES !== '1') {
    await page.getByLabel('家长密码').fill('isolated-test-family');
    await page.getByRole('button', { name: '登录' }).click();
  }
  await expect(page.getByLabel('活动名称')).toHaveValue('梦幻城堡');
  await page.getByLabel('活动名称').fill('Save');
  await page.locator('.message-field textarea').fill('Mom');
  await page.getByRole('button', { name: '显示设置' }).click();
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByLabel('Activity name')).toHaveValue('Save');
  await expect(page.locator('.message-field textarea')).toHaveValue('Mom');
  await page.getByRole('button', { name: 'Display settings' }).click();
  await page.getByRole('button', { name: '中文' }).click();
  await page.getByRole('button', { name: '完成' }).click();
  await expect(page.getByLabel('活动名称')).toHaveValue('Save');
  await expect(page.locator('.message-field textarea')).toHaveValue('Mom');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '画廊' }).click();
  await page.getByRole('button', { name: /我的第一幅画/ }).click();
  await page.getByRole('button', { name: /帮帮我/ }).click();
  await expect(page.locator('.guide p')).toContainText('曲线');
});
