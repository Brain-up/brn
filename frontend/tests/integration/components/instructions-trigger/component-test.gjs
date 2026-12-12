import { module, test } from 'qunit';
import { setupIntl } from 'ember-intl/test-support';
import { setupRenderingTest } from 'ember-qunit';
import { render, click, find, settled, waitUntil } from '@ember/test-helpers';
import InstructionsTrigger from 'brn/components/instructions-trigger';

// ember-intl returns the `t:<key>` placeholder in this test env (see
// doctor-feedback/component-test.gjs for the same pattern). Assertions
// target the key bindings, not translated strings; the keys themselves are
// checked in tests/unit/translations/parity-test.js.

module('Integration | Component | instructions-trigger', function (hooks) {
  setupRenderingTest(hooks);
  setupIntl(hooks, 'en-us');

  test('the trigger is rendered but the dialog stays closed by default', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="header"
          @labelKey="instructions.trigger_label"
          @titleKey="instructions.title"
        >
          <p data-test-body>body</p>
        </InstructionsTrigger>
      </template>,
    );

    assert.dom('[data-test-instructions-trigger]').exists();
    assert.dom('[data-test-instructions-dialog]').doesNotExist();
    assert.dom('[data-test-body]').doesNotExist();
  });

  test('clicking the trigger opens the dialog with the yielded body', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="header"
          @labelKey="instructions.trigger_label"
          @titleKey="instructions.title"
        >
          <p data-test-body>body</p>
        </InstructionsTrigger>
      </template>,
    );

    await click('[data-test-instructions-trigger]');

    assert.dom('[data-test-instructions-dialog]').exists('dialog is rendered');
    assert.true(find('[data-test-instructions-dialog]').open, 'dialog is open');
    assert
      .dom('[data-test-instructions-dialog-title]')
      .hasText('t:instructions.title');
    assert.dom('[data-test-instructions-dialog] [data-test-body]').exists();
  });

  test('the dialog is labelled by its title via a generated id', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="header"
          @labelKey="instructions.trigger_label"
          @titleKey="instructions.title"
        />
      </template>,
    );

    await click('[data-test-instructions-trigger]');

    const titleId = find('[data-test-instructions-dialog-title]').id;
    assert.ok(titleId, 'title has an id');
    assert.notStrictEqual(titleId, 'instructions-dialog-title', 'id is not hard-coded');
    assert
      .dom('[data-test-instructions-dialog]')
      .hasAttribute('aria-labelledby', titleId);
    assert.dom('[data-test-instructions-dialog]').doesNotHaveAttribute('aria-modal');
  });

  test('on open, focus lands on the "Got it" button', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="header"
          @labelKey="instructions.trigger_label"
          @titleKey="instructions.title"
        />
      </template>,
    );

    await click('[data-test-instructions-trigger]');

    assert.dom('[data-test-instructions-dialog-close]').isFocused();
  });

  test('the footer button closes the dialog and returns focus to the trigger', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="header"
          @labelKey="instructions.trigger_label"
          @titleKey="instructions.title"
        />
      </template>,
    );

    await click('[data-test-instructions-trigger]');
    await click('[data-test-instructions-dialog-close]');

    assert.dom('[data-test-instructions-dialog]').doesNotExist();
    assert.dom('[data-test-instructions-trigger]').isFocused();
  });

  test('the header × closes the dialog and returns focus to the trigger', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="header"
          @labelKey="instructions.trigger_label"
          @titleKey="instructions.title"
        />
      </template>,
    );

    await click('[data-test-instructions-trigger]');
    await click('[data-test-instructions-dialog-close-x]');

    assert.dom('[data-test-instructions-dialog]').doesNotExist();
    assert.dom('[data-test-instructions-trigger]').isFocused();
  });

  test('ESC (native dialog close event) closes the dialog and returns focus', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="header"
          @labelKey="instructions.trigger_label"
          @titleKey="instructions.title"
        />
      </template>,
    );

    await click('[data-test-instructions-trigger]');
    // Pressing ESC on a modal <dialog> closes it natively and fires 'close'
    // asynchronously; calling close() directly exercises the same path, so
    // wait for the component to react to that event.
    find('[data-test-instructions-dialog]').close();
    await waitUntil(() => !find('[data-test-instructions-dialog]'));
    await settled();

    assert.dom('[data-test-instructions-dialog]').doesNotExist();
    assert.dom('[data-test-instructions-trigger]').isFocused();
  });

  test('the dialog can be reopened after an ESC close', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="header"
          @labelKey="instructions.trigger_label"
          @titleKey="instructions.title"
        />
      </template>,
    );

    await click('[data-test-instructions-trigger]');
    find('[data-test-instructions-dialog]').close();
    await waitUntil(() => !find('[data-test-instructions-dialog]'));
    await settled();
    await click('[data-test-instructions-trigger]');

    assert.dom('[data-test-instructions-dialog]').exists();
    assert.true(find('[data-test-instructions-dialog]').open);
  });

  test('header variant: icon is decorative, label is the accessible name and is only visible from 2xl', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="header"
          @labelKey="instructions.trigger_label"
          @titleKey="instructions.title"
        />
      </template>,
    );

    const trigger = '[data-test-instructions-trigger]';
    assert.dom(trigger).hasAttribute('aria-haspopup', 'dialog');
    assert.dom(trigger).doesNotHaveAttribute('aria-expanded');
    assert.dom(trigger).doesNotHaveAttribute('aria-controls');
    // No aria-label: the name comes from the label text, so it always
    // matches what sighted users see once the label is shown.
    assert.dom(trigger).doesNotHaveAttribute('aria-label');
    assert.dom(trigger).hasText('t:instructions.trigger_label');
    assert
      .dom(`${trigger} [data-test-instructions-trigger-label]`)
      .hasClass('sr-only', 'label is screen-reader only on smaller screens')
      .hasClass('2xl:not-sr-only', 'label is visible from 2xl up');
    assert.dom(`${trigger} svg`).hasAttribute('aria-hidden', 'true');
    assert.dom(trigger).hasClass('min-h-[44px]');
    assert.dom(trigger).hasClass('min-w-[44px]');
  });

  test('icon variant: accessible name comes from aria-label', async function (assert) {
    await render(
      <template>
        <InstructionsTrigger
          @variant="icon"
          @labelKey="exercise_help.trigger_aria"
          @titleKey="exercise_help.title"
        />
      </template>,
    );

    const trigger = '[data-test-instructions-trigger]';
    assert.dom(trigger).hasAttribute('aria-label', 't:exercise_help.trigger_aria');
    assert.dom(trigger).hasAttribute('aria-haspopup', 'dialog');
    assert.dom(trigger).doesNotHaveAttribute('aria-expanded');
    assert.dom(trigger).doesNotHaveAttribute('aria-controls');
    assert.dom(`${trigger} [data-test-instructions-trigger-label]`).doesNotExist();
    assert.dom(`${trigger} svg`).hasAttribute('aria-hidden', 'true');
  });

  module('@pauseTraining', function () {
    test('pauses the training timer while open and resumes on close', async function (assert) {
      const timer = this.owner.lookup('service:studying-timer');
      timer.resume();

      await render(
        <template>
          <InstructionsTrigger
            @variant="icon"
            @labelKey="exercise_help.trigger_aria"
            @titleKey="exercise_help.title"
            @pauseTraining={{true}}
          />
        </template>,
      );

      await click('[data-test-instructions-trigger]');
      assert.true(timer.isPaused, 'paused while the help is open');

      await click('[data-test-instructions-dialog-close]');
      assert.false(timer.isPaused, 'resumed after closing');
    });

    test('resumes after an ESC close too', async function (assert) {
      const timer = this.owner.lookup('service:studying-timer');
      timer.resume();

      await render(
        <template>
          <InstructionsTrigger
            @variant="icon"
            @labelKey="exercise_help.trigger_aria"
            @titleKey="exercise_help.title"
            @pauseTraining={{true}}
          />
        </template>,
      );

      await click('[data-test-instructions-trigger]');
      find('[data-test-instructions-dialog]').close();
      await waitUntil(() => !find('[data-test-instructions-dialog]'));
      await settled();

      assert.false(timer.isPaused);
    });

    test('keeps the timer paused on close if it was already paused before opening', async function (assert) {
      const timer = this.owner.lookup('service:studying-timer');
      timer.pause();

      await render(
        <template>
          <InstructionsTrigger
            @variant="icon"
            @labelKey="exercise_help.trigger_aria"
            @titleKey="exercise_help.title"
            @pauseTraining={{true}}
          />
        </template>,
      );

      await click('[data-test-instructions-trigger]');
      assert.true(timer.isPaused);

      await click('[data-test-instructions-dialog-close]');
      assert.true(timer.isPaused, 'user pause is not undone by the help dialog');
    });

    test('the idle watcher\'s active path does not resume the timer while open', async function (assert) {
      const timer = this.owner.lookup('service:studying-timer');
      timer.resume();
      let relaunched = 0;
      timer.register({
        isStarted: true,
        relaunchStartedTimer() {
          relaunched++;
        },
      });

      await render(
        <template>
          <InstructionsTrigger
            @variant="icon"
            @labelKey="exercise_help.trigger_aria"
            @titleKey="exercise_help.title"
            @pauseTraining={{true}}
          />
        </template>,
      );

      await click('[data-test-instructions-trigger]');
      assert.true(timer.isPaused, 'paused while the help is open');

      // The idle watcher reaches the timer through onActive/onShow, both of
      // which now go through onWatcherActive; a hold must survive them.
      timer.onWatcherActive();
      assert.true(timer.isPaused, 'still paused after an idle-watcher active event');
      assert.strictEqual(relaunched, 0, 'the started timer was not relaunched');

      await click('[data-test-instructions-dialog-close]');
      assert.false(timer.isPaused, 'resumed after closing');

      // With the hold released the watcher path relaunches again.
      timer.onWatcherActive();
      assert.strictEqual(relaunched, 1, 'relaunched after the hold was released');
    });

    test('without @pauseTraining the timer is left alone', async function (assert) {
      const timer = this.owner.lookup('service:studying-timer');
      timer.resume();

      await render(
        <template>
          <InstructionsTrigger
            @variant="header"
            @labelKey="instructions.trigger_label"
            @titleKey="instructions.title"
          />
        </template>,
      );

      await click('[data-test-instructions-trigger]');
      assert.false(timer.isPaused);
    });
  });
});
