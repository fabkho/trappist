import { expect, test } from '@playwright/test'

test('the app starts and reports its backend', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Trappist' })).toBeVisible()
  await expect(page.getByTestId('root.configStatus')).toContainText('Backend: 127.0.0.1:54321')
})
