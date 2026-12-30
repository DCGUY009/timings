import { button, expect, test } from './app';

test('create a routine: errors, drag to reorder, no rest between sets', async ({ page, open, calls }) => {
  await open('/routines/new');
  await button(page, 'Save').click();
  await expect(page.getByText('Give your routine a name.')).toBeVisible();

  await page.getByLabel('Name', { exact: true }).fill('Morning');
  await page.getByLabel('Step name').fill('One');
  await button(page, 'Add step').click();
  await page.getByLabel('Step name').fill('Two');
  await page.getByText('Reps', { exact: true }).first().click();
  await page.getByLabel('Rest after set (sec)').fill('0');
  await button(page, 'Add step').click();
  await page.getByLabel('Step name').fill('Three');
  await button(page, /^Three/).click(); // close it, so all rows are the same height

  // Drag the last step above the first by its handle.
  const handles = page.getByTitle('Drag to reorder');
  await page.waitForTimeout(500); // adding a step scrolls smoothly
  await handles.nth(1).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const last = (await handles.nth(2).boundingBox())!;
  const first = (await handles.nth(0).boundingBox())!;
  const x = last.x + last.width / 2;
  await page.mouse.move(x, last.y + last.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, first.y + 5, { steps: 10 });
  await expect(page.locator('[data-dragging]')).toContainText('Three');
  await page.waitForTimeout(150); // a few frames for the rows to follow
  await page.mouse.up();

  await button(page, 'Save').click();
  await expect(page).toHaveURL(/\/routines$/);
  const saved = calls.find((c) => c.method === 'PUT')!.body;
  expect(saved.steps.map((s: any) => s.name)).toEqual(['Three', 'One', 'Two']);
  expect(saved.steps[2]).toMatchObject({ stepFormat: 'reps', sets: 3, duration: 0 });
});

test('leaving with unsaved changes asks first', async ({ page, open, calls }) => {
  await open('/routines/r1/edit');
  await page.getByLabel('Name', { exact: true }).fill('Changed');
  await page.goBack();
  await expect(page.getByRole('dialog')).toContainText('Leave without saving?');
  await button(page, 'Keep editing').click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Changed');
  expect(calls.some((c) => c.method === 'PUT')).toBe(false);
});

test('record a voice step', async ({ page, open }) => {
  await open('/routines/new');
  await page.getByText('My voice', { exact: true }).click();
  await button(page, /^Record/).click();
  await page.waitForTimeout(1200); // something to record
  await button(page, /^Stop/).click();
  await expect(page.getByText(/Drag the ends to trim/)).toBeVisible();
  await expect(button(page, 'Listen')).toBeEnabled();
});

test('delete a routine only after confirming', async ({ page, open, calls }) => {
  await open('/routines');
  await button(page, 'More for Evening flow').click();
  await page.getByText('Delete', { exact: true }).click();
  await button(page, 'Cancel').click();
  expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  await button(page, 'More for Evening flow').click();
  await page.getByText('Delete', { exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Evening flow')).toHaveCount(0);
  await expect.poll(() => calls.find((c) => c.method === 'DELETE')?.path).toBe('/v1/routines/r1');
});
