import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const apiBaseUrl = process.env.PHASE3A_API_URL ?? 'http://127.0.0.1:8100';
const workspaceRoot = path.resolve(__dirname, '../../..');
const fixtureDir = path.join(workspaceRoot, 'test-runtime', 'fixtures');
const screenshotDir = path.join(workspaceRoot, 'test-runtime', 'browser', 'screenshots');

test('Phase 3A media, timeline, playback, coordinates, and persistence', async ({ page, request }) => {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const consoleErrors: string[] = [];
  const failedResponses: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const location = message.location();
      consoleErrors.push(`${location.url || 'unknown'}:${location.lineNumber ?? 0} ${message.text()}`);
    }
  });
  page.on('response', (response) => {
    if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
  });

  await page.goto('/');
  const projectName = `Phase 3A Acceptance ${Date.now()}`;
  await page.getByPlaceholder('Project name').fill(projectName);
  await page.getByRole('button', { name: 'Create' }).click();

  const projectId = await expect.poll(async () => {
    const response = await request.get(`${apiBaseUrl}/api/projects`);
    const projects = await response.json();
    return projects.find((project: { name: string }) => project.name === projectName)?.id ?? null;
  }).not.toBeNull().then(async () => {
    const response = await request.get(`${apiBaseUrl}/api/projects`);
    const projects = await response.json();
    return projects.find((project: { name: string }) => project.name === projectName).id as string;
  });

  await expect(page.getByText(projectName, { exact: true })).toHaveCount(2);
  await expect(page.getByText('No media yet. Upload to begin.')).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles([
    path.join(fixtureDir, 'phase3a-video.mp4'),
    path.join(fixtureDir, 'phase3a-audio.wav'),
    path.join(fixtureDir, 'phase3a-image.png'),
  ]);

  const media = await expect.poll(async () => {
    const response = await request.get(`${apiBaseUrl}/api/projects/${projectId}/media`);
    return await response.json();
  }, { timeout: 60_000 }).toHaveLength(3).then(async () => {
    const response = await request.get(`${apiBaseUrl}/api/projects/${projectId}/media`);
    return await response.json() as Array<Record<string, unknown>>;
  });

  const video = media.find((asset) => asset.media_type === 'video');
  const audio = media.find((asset) => asset.media_type === 'audio');
  const image = media.find((asset) => asset.media_type === 'image');
  expect(video).toMatchObject({ width: 640, height: 360, fps: 30, video_codec: 'h264', audio_codec: 'aac' });
  expect(Number(video?.duration)).toBeCloseTo(5, 1);
  expect(video?.thumbnail_path).toBeTruthy();
  expect(Number(audio?.duration)).toBeCloseTo(5, 1);
  expect(image).toMatchObject({ width: 640, height: 360 });

  await page.getByRole('button', { name: 'phase3a-audi' }).click();
  await expect(page.locator('audio')).toBeVisible();
  await page.getByRole('button', { name: 'phase3a-imag' }).click();
  await expect(page.locator('img[alt="phase3a-image.png"]')).toBeVisible();
  await page.getByRole('button', { name: 'phase3a-vide' }).click();
  await expect(page.locator('video')).toBeVisible();
  await page.screenshot({ path: path.join(screenshotDir, '01-media-library.png'), fullPage: true });

  const addButtons = page.getByRole('button', { name: 'Add', exact: true });
  await expect(addButtons).toHaveCount(3);
  for (let index = 0; index < 3; index += 1) await addButtons.nth(index).click();
  await expect(page.getByTestId('timeline-clip-' + String(video?.id)).or(page.locator('[data-testid^="timeline-clip-"]')).first()).toBeVisible();
  await expect(page.locator('[data-testid^="timeline-clip-"]')).toHaveCount(3);
  await expect(page.locator('[data-testid^="track-header-"]')).toHaveCount(2);
  await page.screenshot({ path: path.join(screenshotDir, '02-timeline-clips.png'), fullPage: true });

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  const ruler = page.getByRole('slider', { name: /Timeline ruler/ });
  const rulerBox = await ruler.boundingBox();
  expect(rulerBox).not.toBeNull();
  await page.mouse.click((rulerBox?.x ?? 0) + 80 + 2 * 50, (rulerBox?.y ?? 0) + 20);
  await expect(page.locator('video')).toBeVisible();
  await expect.poll(() => page.locator('video').evaluate((element) => (element as HTMLVideoElement).currentTime)).toBeCloseTo(2, 1);
  await page.screenshot({ path: path.join(screenshotDir, '03-video-paused-seek.png'), fullPage: true });

  await page.mouse.click((rulerBox?.x ?? 0) + 80 + 6 * 50, (rulerBox?.y ?? 0) + 20);
  await expect(page.locator('img[alt="phase3a-image.png"]')).toBeVisible();
  await page.mouse.click((rulerBox?.x ?? 0) + 80 + 10.5 * 50, (rulerBox?.y ?? 0) + 20);
  await expect(page.getByText('Empty preview')).toBeVisible();

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByLabel('Playback rate').selectOption('0.5');
  await page.getByLabel('Playback rate').selectOption('1');
  await page.getByLabel('Playback rate').selectOption('2');

  const firstClip = page.locator('[data-testid^="timeline-clip-"]').first();
  await firstClip.click();
  await expect(firstClip).toHaveClass(/border-white/);
  await page.locator('[data-testid^="track-content-"]').first().click({ position: { x: 780, y: 50 } });
  await expect(firstClip).not.toHaveClass(/border-white/);
  await firstClip.focus();
  await page.keyboard.press('Enter');
  await expect(firstClip).toHaveClass(/border-white/);
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  for (let index = 0; index < 6; index += 1) await page.getByRole('button', { name: 'Zoom in' }).click();
  const viewport = page.getByTestId('timeline-scroll-viewport');
  await viewport.evaluate((element) => { element.scrollLeft = 500; element.dispatchEvent(new Event('scroll')); });
  await expect(page.locator('[data-testid^="track-header-"]').first()).toHaveCSS('position', 'sticky');
  await page.screenshot({ path: path.join(screenshotDir, '04-timeline-scrolled.png'), fullPage: true });

  await page.setViewportSize({ width: 1700, height: 1000 });
  await page.getByRole('button', { name: 'Fit timeline to view' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1700);
  const zoomPercent = Number.parseInt((await page.getByText(/^\d+%$/).textContent()) ?? '', 10);
  expect(zoomPercent).toBeLessThan(350);
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const tickPositions = await page.locator('[data-ruler-tick]').evaluateAll((ticks) => ticks.map((tick) => Number((tick as HTMLElement).style.left.replace('px', ''))));
  expect(Math.max(...tickPositions)).toBeGreaterThan(1200);
  await page.screenshot({ path: path.join(screenshotDir, '05-timeline-wide.png'), fullPage: true });
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(page.getByRole('slider', { name: /Timeline ruler/ })).toBeVisible();

  const timelineResponse = await request.get(`${apiBaseUrl}/api/projects/${projectId}/timeline`);
  const persistedTimeline = await timelineResponse.json();
  expect(persistedTimeline).not.toHaveProperty('currentTime');
  expect(persistedTimeline).not.toHaveProperty('selectedClipId');
  expect(persistedTimeline).not.toHaveProperty('pixelsPerSecond');
  expect(persistedTimeline.tracks.flatMap((track: { items: unknown[] }) => track.items)).toHaveLength(3);

  await page.reload();
  await page.getByRole('button', { name: new RegExp(projectName) }).click();
  await expect(page.locator('[data-testid^="timeline-clip-"]')).toHaveCount(3);
  await expect(page.getByText(/^00:00 \/ /)).toBeVisible();

  expect(failedResponses).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
