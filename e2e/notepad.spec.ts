import { expect, test } from '@playwright/test';

// These flows run in local mode (no Firebase variables), so they need no network.

test('create, write, reload and find the note again', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /create a note/i }).click();
  await expect(page).toHaveURL(/\/n\/[a-z0-9]{10}$/);

  const content = page.getByRole('textbox', { name: 'Note' });
  await expect(content).toBeFocused();
  await content.pressSequentially('Line one');
  await content.press('Enter');
  await content.pressSequentially('Line two');
  await page.getByRole('textbox', { name: 'Title' }).fill('Release checklist');
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-state', 'saved');

  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Release checklist');
  await expect(content).toHaveValue('Line one\nLine two');
  await expect(page).toHaveTitle('Release checklist · Papyr');

  await page.goto('/');
  await page.getByRole('link', { name: /release checklist/i }).click();
  await expect(content).toHaveValue('Line one\nLine two');
});

test('syncs edits and presence between tabs', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /create a note/i }).click();
  await expect(page).toHaveURL(/\/n\//);

  const second = await context.newPage();
  await second.goto(page.url());
  await expect(page.getByRole('button', { name: /2 people here/ })).toBeVisible();

  await page.getByRole('textbox', { name: 'Note' }).pressSequentially('Hello from tab one');
  await expect(second.getByRole('textbox', { name: 'Note' })).toHaveValue('Hello from tab one');

  await second.close();
  await expect(page.getByRole('button', { name: /1 person here/ })).toBeVisible();
});

test('share link opens in view-only mode for guests and can be revoked', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /create a note/i }).click();
  await page.getByRole('textbox', { name: 'Note' }).fill('Shared plan');
  await page.getByRole('button', { name: 'Share' }).click();

  const dialog = page.getByRole('dialog', { name: 'Share' });
  await dialog.getByText('Can view').click();
  await expect(page.getByRole('status')).toContainText('can read');

  const [guest] = await Promise.all([context.waitForEvent('page'), dialog.getByRole('link', { name: /preview as guest/i }).click()]);
  await expect(guest.getByRole('textbox', { name: 'Note' })).toHaveValue('Shared plan');
  await expect(guest.getByRole('textbox', { name: 'Note' })).not.toBeEditable();
  await expect(guest.getByText('View only')).toBeVisible();

  await dialog.getByRole('button', { name: 'Reset link' }).click();
  await dialog.getByRole('button', { name: 'Reset link' }).click();
  await expect(guest.getByRole('heading', { name: 'This link was revoked' })).toBeVisible();
});

test('delete requires confirmation and the old URL reports deletion', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /create a note/i }).click();
  const url = page.url();
  await page.getByRole('textbox', { name: 'Note' }).fill('Temporary');
  await page.getByRole('button', { name: 'Note settings' }).click();
  await page.getByRole('button', { name: 'Delete note' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete note' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('status')).toContainText('Note deleted');

  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'This note was deleted' })).toBeVisible();
});

test('unknown notes explain the local-only limitation', async ({ page }) => {
  await page.goto('/n/unknownnote');
  await expect(page.getByRole('heading', { name: 'Note not found' })).toBeVisible();
  await expect(page.getByText(/links don’t open on other devices/)).toBeVisible();
});
