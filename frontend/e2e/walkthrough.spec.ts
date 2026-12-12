/**
 * Manual-flow walkthrough for the speech-speed feature (#2927), walked in
 * real Chrome against the dev server with the e2e API mocks: open an
 * exercise, change the speech speed, step through Listen / Interact / Solve,
 * answer the task and reach the end-of-exercise stats.
 *
 * Run with:
 *   npx playwright test walkthrough.spec.ts --config=playwright.walkthrough.config.ts
 *
 * Screenshots land in $WALKTHROUGH_SHOTS (default /tmp/brn-walkthrough/2927).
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

const SHOTS = process.env.WALKTHROUGH_SHOTS ?? '/tmp/brn-walkthrough/2927';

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

test.describe('speech-speed walkthrough (#2927)', () => {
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

  test('open exercise, change speed, Listen/Repeat/Solve, finish the task', async ({
    page,
  }) => {
    // 1. Open the exercise (auth is seeded, same as the project's e2e suite)
    await page.goto('/groups/1/series/1/subgroup/1/exercise/1', {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForSelector('[data-test-start-task-button]', {
      state: 'visible',
      timeout: 30_000,
    });
    await shot(page, '01-exercise-page');

    // 2. Start the task
    await page.click('[data-test-start-task-button]');
    await page.waitForSelector('[data-test-task-player]', { timeout: 30_000 });
    await keepActive(page);
    await page.waitForTimeout(1_500);
    await shot(page, '02-task-started');

    // 3. Speech speed selector: the three rates, with 1x marked as normal
    const rate = page.locator('[data-test-speech-rate]');
    await expect(rate).toBeVisible({ timeout: 10_000 });
    const labels = (await rate.locator('option').allTextContents()).map((l) =>
      l.trim(),
    );
    expect(labels, 'the offered speech speeds').toEqual([
      '0.75×',
      '1× (normal)',
      '1.25×',
    ]);
    await shot(page, '03-speed-select');

    await rate.selectOption('0.75');
    await expect(rate).toHaveValue('0.75');
    await keepActive(page);
    await page.waitForTimeout(500);
    await shot(page, '04-speed-075');

    await rate.selectOption('1.25');
    await expect(rate).toHaveValue('1.25');
    await keepActive(page);
    await page.waitForTimeout(500);
    await shot(page, '05-speed-125');

    await rate.selectOption('1');
    await expect(rate).toHaveValue('1');
    await keepActive(page);
    await page.waitForTimeout(500);

    // 4. Listen step
    await page.getByRole('button', { name: 'Listen', exact: true }).click();
    await keepActive(page);
    await page.waitForTimeout(2_000);
    await shot(page, '06-listen');

    // 5. Repeat step (button label is "Interact")
    await page.getByRole('button', { name: 'Interact', exact: true }).click();
    await keepActive(page);
    await page.waitForTimeout(2_000);
    await shot(page, '07-repeat');

    // 6. Solve step. The step buttons carry an --active class; poll it to
    // confirm the mode actually switched (with mocked TTS the first click
    // can race the audio setup), retrying a couple of times if not.
    const activeStepIncludes = (needle: string) =>
      page.waitForFunction(
        (n: string) => {
          const btns = Array.from(document.querySelectorAll('.exercise-step-btn'));
          const active = btns.find((b) =>
            b.classList.contains('exercise-step-btn--active'),
          );
          return (active?.textContent ?? '').includes(n);
        },
        needle,
        { timeout: 8_000 },
      );
    const solveBtn = page.getByRole('button', { name: 'Solve', exact: true });
    let switched = false;
    for (let attempt = 1; attempt <= 3 && !switched; attempt++) {
      await solveBtn.click();
      switched = await activeStepIncludes('Solve')
        .then(() => true)
        .catch(() => false);
      console.log(`[info] solve attempt ${attempt}: switched = ${switched}`);
      if (!switched) await keepActive(page);
    }
    expect(switched, 'the Solve step becomes active').toBe(true);
    // A keypress supplies the user gesture the audio context needs without
    // risking a click on an answer option.
    await page.keyboard.press('Shift');
    await page.waitForSelector('[data-test-task-answer]', { timeout: 30_000 });
    await shot(page, '08-solve');

    // 7. Solve the task. The WORDS mechanism asks for the shuffled words one
    // by one and publishes the word it currently expects to
    // document.body.dataset.correctAnswer (the app's own test hook), so click
    // through them until the exercise completes.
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

    // 8. The exercise completes: correctness widget, then stats.
    await expect(
      page.locator('[data-test-answer-correctness-widget]'),
      'the correctness widget is shown after the last answer',
    ).toBeVisible({ timeout: 8_000 });
    await shot(page, '09-answer-correct');

    await expect(
      page.locator('[data-test-exercise-stats]'),
      'the end-of-exercise stats are shown',
    ).toBeVisible({ timeout: 20_000 });
    await shot(page, '10-exercise-stats');

    if (consoleErrors.length) {
      console.log(`[info] console errors during run (${consoleErrors.length}):`);
      for (const e of consoleErrors.slice(0, 10)) console.log(`  - ${e}`);
    }
  });
});