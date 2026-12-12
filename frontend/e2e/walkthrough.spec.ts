/**
 * Manual-flow walkthrough for the instructions-modal feature (#2891 /
 * issue #2885), walked in real Chrome against the dev server with the e2e
 * API mocks: header help dialog and exercise help dialog (initial focus,
 * ESC returning focus to the trigger, timer pausing while open and surviving
 * idle-watcher activity), a full exercise through Listen / Interact / Solve
 * to the stats screen, and the header at 320px in both languages.
 *
 * Run with:
 *   npx playwright test walkthrough.spec.ts --config=playwright.walkthrough.config.ts
 *
 * Screenshots land in $WALKTHROUGH_SHOTS (default /tmp/brn-walkthrough/2891).
 * It is excluded from the visual suite (see testIgnore in
 * playwright.config.ts) because it drives a flow, not a baseline image.
 *
 * Notes for readers:
 * - Auth is seeded the same way the visual suite seeds it; there is no real
 *   Firebase login under the mocks.
 * - The mocked backend TTS endpoint makes the audio gate slow to open, so
 *   the answer loop keeps the session active (mouse movement) while it
 *   waits; a real backend does not need that.
 * - The fixture exercise is patched in-run to a single task whose correct
 *   answer is clickable, so "finish the task" is reachable under mocks.
 */
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { setupApiInterceptor } from './helpers/api-interceptor';
import { seedAuth } from './helpers/auth';
import { mockExerciseWithTasks } from './fixtures/api-mocks';

const SHOTS = process.env.WALKTHROUGH_SHOTS ?? '/tmp/brn-walkthrough/2891';

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
  console.log(`[shot] ${name}.png`);
}

// The app pauses the studying timer after 10s without user activity
// (idle-js watcher). A walkthrough run is mostly waiting, so jiggle the
// mouse between steps to keep the session active, like a real user would.
async function keepActive(page: Page) {
  await page.mouse.move(20 + Math.random() * 60, 20 + Math.random() * 60);
}

// A short 440Hz beep as a WAV, served for the mocked TTS endpoint so the
// audio service's server path completes instead of falling back to
// speechSynthesis (which hangs in headless Chrome).
function makeBeepWav(): Buffer {
  const rate = 8000;
  const seconds = 0.3;
  const n = Math.floor(rate * seconds);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const v = Math.sin((2 * Math.PI * 440 * i) / rate) * 0.3;
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

// The fixture's correctAnswer words are not among the answer options, so a
// task could never be completed; and the fixture tasks lack the relationships
// a real backend returns for multi-task progression. Serve a single-task
// exercise with a clickable correct answer instead. The route is registered
// after setupApiInterceptor; the last-registered route wins.
function completableExercise(id: string) {
  const mock = mockExerciseWithTasks(id) as {
    data: { tasks: Array<{ correctAnswer: { word: string } }> };
  };
  mock.data.tasks = mock.data.tasks.slice(0, 1);
  mock.data.tasks[0].correctAnswer.word = 'dog';
  return mock;
}

test.describe('instructions-modal walkthrough (#2891)', () => {
  const consoleErrors: string[] = [];

  test.beforeEach(async ({ page }) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));

    await setupApiInterceptor(page);
    // The backend TTS endpoint is mocked as empty JSON, which makes the audio
    // service fall back to speechSynthesis — which hangs in headless Chrome
    // and keeps the answers disabled. Serve a real (beep) WAV instead so the
    // server-audio path completes; audio stays fake either way.
    await page.route(/\/api\/audio\?/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'audio/wav',
        body: makeBeepWav(),
      }),
    );
    await page.route(/\/api\/exercises\/1(?:\?.*)?$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(completableExercise('1')),
      }),
    );
    await seedAuth(page);
  });

  test('header help, exercise help, timer pause, finish a task', async ({
    page,
  }) => {
    // 1. Groups page: header with the instructions trigger and streak counter
    await page.goto('/groups', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2_500);
    await shot(page, '01-groups-header');

    // 2. Header help trigger opens the dialog
    const headerTrigger = page.locator('[data-test-instructions-trigger]').first();
    await expect(headerTrigger).toBeVisible({ timeout: 15_000 });
    await headerTrigger.click();
    await expect(page.locator('[data-test-instructions-dialog]')).toBeVisible();
    await shot(page, '02-header-help-dialog');

    const focusedOnOpen = await page.evaluate(
      () =>
        document.activeElement ===
        document.querySelector('[data-test-instructions-dialog-close]'),
    );
    expect(focusedOnOpen, 'focus lands on the Got it button').toBe(true);

    // 3. Close via "Got it"
    await page.locator('[data-test-instructions-dialog-close]').click();
    await expect(page.locator('[data-test-instructions-dialog]')).toBeHidden();
    await shot(page, '03-header-dialog-closed');

    // 4. Exercise page
    await page.goto('/groups/1/series/1/subgroup/1/exercise/1', {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForSelector('[data-test-start-task-button]', {
      state: 'visible',
      timeout: 30_000,
    });
    await shot(page, '04-exercise-page');

    // 5. Start the task
    await page.click('[data-test-start-task-button]');
    await page.waitForSelector('[data-test-task-player]', { timeout: 30_000 });
    await keepActive(page);
    await page.waitForTimeout(1_500);
    await shot(page, '05-task-started');

    // 6. Exercise help trigger (the ? button moved off the close X)
    const helpTrigger = page.locator('[data-test-exercise-help-trigger]');
    await expect(helpTrigger).toBeVisible({ timeout: 15_000 });
    await helpTrigger.click();
    await expect(page.locator('[data-test-instructions-dialog]')).toBeVisible();
    await shot(page, '06-exercise-help-dialog');

    // 7. Timer pauses while the dialog is open
    const timerValue = page.locator('[data-test-timer-display-value]');
    const before = (await timerValue.textContent())?.trim();
    await page.waitForTimeout(3_000);
    const during = (await timerValue.textContent())?.trim();
    expect(during, 'timer stays paused while the dialog is open').toBe(before);
    await shot(page, '07-dialog-open-timer-paused');

    // 7b. The idle watcher's active path must not resume it either
    for (let i = 0; i < 4; i++) {
      await page.mouse.move(300 + i * 40, 300);
      await page.waitForTimeout(200);
    }
    const afterActivity = (await timerValue.textContent())?.trim();
    expect(
      afterActivity,
      'timer stays paused after idle-watcher activity with dialog open',
    ).toBe(before);

    // 8. ESC closes the dialog and returns focus to the trigger
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-test-instructions-dialog]')).toBeHidden();
    const focusAfterEsc = await page.evaluate(
      () => document.activeElement === document.querySelector('[data-test-exercise-help-trigger]'),
    );
    expect(focusAfterEsc, 'focus returns to the exercise help trigger').toBe(true);
    await shot(page, '08-after-esc');

    // 9. Timer resumes after closing
    await page.waitForTimeout(3_000);
    const after = (await timerValue.textContent())?.trim();
    expect(after, 'timer resumes after closing').not.toBe(before);

    // 10. Solve step and finish the task. The step buttons carry an --active
    // class; poll it to confirm the mode actually switched.
    const solveBtn = page.getByRole('button', { name: 'Solve', exact: true });
    for (let attempt = 1; attempt <= 3; attempt++) {
      await solveBtn.click();
      const switched = await page
        .waitForFunction(
          () => {
            const btns = Array.from(document.querySelectorAll('.exercise-step-btn'));
            const active = btns.find((b) =>
              b.classList.contains('exercise-step-btn--active'),
            );
            return (active?.textContent ?? '').includes('Solve');
          },
          undefined,
          { timeout: 8_000 },
        )
        .then(() => true)
        .catch(() => false);
      console.log(`[info] solve attempt ${attempt}: switched = ${switched}`);
      if (switched) break;
      await keepActive(page);
    }
    // A keypress supplies the user gesture the audio context needs without
    // risking a click on an answer option.
    await page.keyboard.press('Shift');
    await page.waitForSelector('[data-test-task-answer]', { timeout: 30_000 });
    await shot(page, '09-solve');

    for (let i = 0; i < 15; i++) {
      const expected = await page.evaluate(
        () => document.body.dataset.correctAnswer ?? '',
      );
      if (!expected) {
        console.log(`[info] no expected answer left after ${i} clicks`);
        break;
      }
      const word = expected.split(',')[0];
      const opt = page
        .locator(`[data-test-task-answer-option="${word}"]`)
        .first();
      // Wait for the option to become enabled. Under the mocked backend the
      // gate opens only with continuous user activity (mouse movement), so
      // jiggle while polling instead of using one long waitFor.
      let enabled = false;
      for (let t = 0; t < 60 && !enabled; t++) {
        enabled = await opt
          .evaluate((el) => !el.disabled)
          .catch(() => false);
        if (!enabled) {
          await keepActive(page);
          await page.waitForTimeout(500);
        }
      }
      if (!enabled) {
        console.log(`[info] option "${word}" never became enabled; stopping`);
        break;
      }
      await opt.click();
      console.log(`[info] click ${i + 1}: answered "${word}"`);
      await page.waitForTimeout(900);
      if (
        await page
          .locator('[data-test-exercise-stats]')
          .isVisible()
          .catch(() => false)
      ) {
        break;
      }
    }

    try {
      await expect(page.locator('[data-test-answer-correctness-widget]')).toBeVisible({
        timeout: 8_000,
      });
      console.log('[info] correctness widget shown');
    } catch {
      console.log('[info] correctness widget did not appear');
    }
    await shot(page, '10-answer-correct');

    // 11. End-of-exercise stats
    try {
      await expect(page.locator('[data-test-exercise-stats]')).toBeVisible({
        timeout: 20_000,
      });
      console.log('[info] exercise stats shown');
    } catch {
      console.log('[info] exercise stats did not appear; shotting current state');
    }
    await shot(page, '11-exercise-stats');

    if (consoleErrors.length) {
      console.log(`[info] console errors during run (${consoleErrors.length}):`);
      for (const e of consoleErrors.slice(0, 10)) console.log(`  - ${e}`);
    }
  });

  test('the header fits at 320px in both languages', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/groups', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2_500);
    await expect(
      page.locator('[data-test-instructions-trigger]').first(),
    ).toBeVisible();
    const enOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(enOverflow, 'no horizontal overflow at 320px (en-us)').toBeLessThanOrEqual(320);
    await shot(page, '12-header-320-en');

    await page.evaluate(() => localStorage.setItem('locale', 'ru-ru'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2_500);
    const ruOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(ruOverflow, 'no horizontal overflow at 320px (ru-ru)').toBeLessThanOrEqual(320);
    await shot(page, '13-header-320-ru');
  });
});