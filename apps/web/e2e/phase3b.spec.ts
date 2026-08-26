import { expect, test, type Locator, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const apiBaseUrl = process.env.PHASE3A_API_URL ?? 'http://127.0.0.1:8100';
const workspaceRoot = path.resolve(__dirname, '../../..');
const fixtureDir = path.join(workspaceRoot, 'test-runtime', 'fixtures');
const screenshotDir = path.join(workspaceRoot, 'test-runtime', 'browser', 'screenshots');

async function drag(page: Page, source: Locator, deltaX: number, target?: Locator, release = true) {
  await expect(source).toBeVisible();
  if (target) await expect(target).toBeVisible();
  const sourceBox = await source.boundingBox(); const targetBox = target ? await target.boundingBox() : null;
  if (!sourceBox) throw new Error('Drag source has no bounding box');
  const startX = sourceBox.x + sourceBox.width / 2; const startY = sourceBox.y + sourceBox.height / 2;
  await page.mouse.move(startX, startY); await page.mouse.down();
  await page.mouse.move(startX + deltaX, targetBox ? targetBox.y + targetBox.height / 2 : startY, { steps: 4 });
  if (release) await page.mouse.up();
}

test('Phase 3B move, trim, split, delete, snap, overlap, and persistence', async ({ page, request }) => {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const consoleErrors: string[] = []; const failedResponses: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('response', (response) => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`); });

  await page.goto('/');
  const projectName = `Phase 3B Acceptance ${Date.now()}`;
  await page.getByPlaceholder('Project name').fill(projectName); await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText(projectName, { exact: true })).toHaveCount(2);
  const projects = await expect.poll(async () => (await (await request.get(`${apiBaseUrl}/api/projects`)).json())).toContainEqual(expect.objectContaining({ name: projectName })).then(async () => await (await request.get(`${apiBaseUrl}/api/projects`)).json());
  const projectId = projects.find((project: { name: string }) => project.name === projectName).id as string;

  await page.locator('input[type="file"]').setInputFiles([path.join(fixtureDir, 'phase3a-video.mp4'), path.join(fixtureDir, 'phase3a-audio.wav'), path.join(fixtureDir, 'phase3a-image.png')]);
  await expect.poll(async () => (await (await request.get(`${apiBaseUrl}/api/projects/${projectId}/media`)).json()).length, { timeout: 60_000 }).toBe(3);
  const addButtons = page.getByRole('button', { name: 'Add', exact: true }); await expect(addButtons).toHaveCount(3);
  for (let index = 0; index < 3; index += 1) await addButtons.nth(index).click();
  await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  let persisted = await (await request.get(`${apiBaseUrl}/api/projects/${projectId}/timeline`)).json();
  persisted.tracks.push({ id: 'video-secondary', type: 'video', items: [] }, { id: 'audio-secondary', type: 'audio', items: [] });
  const seeded = await request.put(`${apiBaseUrl}/api/projects/${projectId}/timeline`, { data: { schema_version: 1, tracks: persisted.tracks, settings: persisted.settings, expected_version: persisted.timeline_version } });
  expect(seeded.ok()).toBe(true);
  await page.reload(); await page.getByRole('button', { name: new RegExp(projectName) }).click();
  await expect(page.locator('[data-testid^="timeline-clip-"]')).toHaveCount(3);
  const ruler = page.getByRole('slider', { name: /Timeline ruler/ }); const rulerBox = await ruler.boundingBox(); if (!rulerBox) throw new Error('Ruler has no box');

  const videoTrack = page.getByTestId(/track-content-video-track/); const videoSecondary = page.getByTestId('track-content-video-secondary'); const audioTrack = page.getByTestId(/track-content-audio-track/);
  const videoClip = page.locator('[data-testid^="timeline-clip-"][aria-label*="phase3a-video"]').first();
  const audioClip = page.locator('[data-testid^="timeline-clip-"][aria-label*="phase3a-audio"]').first();
  const imageClip = page.locator('[data-testid^="timeline-clip-"][aria-label*="phase3a-image"]').first();

  await drag(page, videoClip, 100, videoSecondary); await expect(videoSecondary.locator('[data-testid^="timeline-clip-"]')).toHaveCount(1);
  await drag(page, audioClip, 50, videoTrack); await expect(audioTrack.locator('[data-testid^="timeline-clip-"]')).toHaveCount(1);

  const movedVideo = videoSecondary.locator('[data-testid^="timeline-clip-"]').first();
  await drag(page, movedVideo, 30, undefined, false); await expect(movedVideo).toHaveClass(/opacity-70/);
  await page.screenshot({ path: path.join(screenshotDir, 'phase3b-01-drag-candidate.png'), fullPage: true }); await page.keyboard.press('Escape'); await page.mouse.up();
  await page.mouse.click(rulerBox.x + 80 + 3 * 50, rulerBox.y + 20);
  await drag(page, movedVideo, 53, undefined, false); await expect(page.getByTestId('snap-guide')).toBeVisible();
  await page.screenshot({ path: path.join(screenshotDir, 'phase3b-02-snap-guide.png'), fullPage: true }); await page.keyboard.press('Escape'); await page.mouse.up();

  const startHandle = movedVideo.getByRole('button', { name: /Trim start/ }); await drag(page, startHandle, 25);
  const endHandle = movedVideo.getByRole('button', { name: /Trim end/ }); await drag(page, endHandle, -25);
  await page.screenshot({ path: path.join(screenshotDir, 'phase3b-03-trim.png'), fullPage: true });

  const imageStart = imageClip.getByRole('button', { name: /Trim start/ }); await drag(page, imageStart, 20);
  const audioEnd = audioClip.getByRole('button', { name: /Trim end/ }); await drag(page, audioEnd, -20);

  await movedVideo.click(); await page.mouse.click(rulerBox.x + 80 + 3 * 50, rulerBox.y + 20); await page.keyboard.press('s');
  await expect(videoSecondary.locator('[data-testid^="timeline-clip-"]')).toHaveCount(2);
  await page.screenshot({ path: path.join(screenshotDir, 'phase3b-04-split-result.png'), fullPage: true });

  await audioClip.click(); await page.mouse.click(rulerBox.x + 80 + 2 * 50, rulerBox.y + 20); await page.getByRole('button', { name: 'Split selected clip' }).click();
  await expect(audioTrack.locator('[data-testid^="timeline-clip-"]')).toHaveCount(2);
  await imageClip.click(); await page.keyboard.press('Delete'); await expect(page.locator('[aria-label*="phase3a-image"]')).toHaveCount(0);

  const rightVideo = videoSecondary.locator('[data-testid^="timeline-clip-"]').last(); const beforeBox = await rightVideo.boundingBox();
  await drag(page, rightVideo, -1000); const afterBox = await rightVideo.boundingBox(); expect(afterBox?.x).toBe(beforeBox?.x);

  await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  persisted = await (await request.get(`${apiBaseUrl}/api/projects/${projectId}/timeline`)).json();
  const serialized = JSON.stringify(persisted); expect(serialized).not.toMatch(/candidateClip|pointerStart|snapGuide|invalidReason|hoverTrackId/);
  const itemCount = persisted.tracks.flatMap((track: { items: unknown[] }) => track.items).length;
  expect(itemCount).toBe(4);

  await page.reload(); await page.getByRole('button', { name: new RegExp(projectName) }).click(); await expect(page.locator('[data-testid^="timeline-clip-"]')).toHaveCount(4);
  await page.screenshot({ path: path.join(screenshotDir, 'phase3b-05-reloaded-timeline.png'), fullPage: true });
  expect(failedResponses).toEqual([]); expect(consoleErrors).toEqual([]);
});
