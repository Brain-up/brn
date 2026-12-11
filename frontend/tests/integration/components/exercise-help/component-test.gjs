import { module, test } from 'qunit';
import { setupIntl } from 'ember-intl/test-support';
import { setupRenderingTest } from 'ember-qunit';
import { render } from '@ember/test-helpers';
import ExerciseHelp, { exerciseHelpGroup } from 'brn/components/exercise-help';

// Rendered strings are `t:<key>` placeholders in this env; see
// tests/unit/translations/parity-test.js for the key coverage check.

module('Integration | Component | exercise-help', function (hooks) {
  setupRenderingTest(hooks);
  setupIntl(hooks, 'en-us');

  test('maps every exercise mechanism to a help group', function (assert) {
    assert.strictEqual(exerciseHelpGroup('WORDS'), 'pictures');
    assert.strictEqual(exerciseHelpGroup('PHONEME_PAIRS'), 'pictures');
    assert.strictEqual(exerciseHelpGroup('ENVIRONMENTAL_SOUNDS'), 'pictures');
    assert.strictEqual(exerciseHelpGroup('AUDITORY_SEQUENCE'), 'sequence');
    assert.strictEqual(exerciseHelpGroup('MATRIX'), 'matrix');
    assert.strictEqual(exerciseHelpGroup('SIGNALS'), 'signals');
    assert.strictEqual(exerciseHelpGroup('PROSODY'), 'prosody');
    assert.strictEqual(exerciseHelpGroup('SOMETHING_NEW'), 'generic');
    assert.strictEqual(exerciseHelpGroup(undefined), 'generic');
    assert.strictEqual(exerciseHelpGroup(null), 'generic');
  });

  const cases = [
    { mechanism: 'WORDS', solve: 'pictures', next: 'full' },
    { mechanism: 'PHONEME_PAIRS', solve: 'pictures', next: 'full' },
    { mechanism: 'ENVIRONMENTAL_SOUNDS', solve: 'pictures', next: 'full' },
    { mechanism: 'AUDITORY_SEQUENCE', solve: 'sequence', next: 'full' },
    { mechanism: 'PROSODY', solve: 'prosody', next: 'full' },
    // MATRIX and SIGNALS skip Listen/Interact on later tasks
    // (task-player onTaskChanged).
    { mechanism: 'MATRIX', solve: 'matrix', next: 'solve_only' },
    { mechanism: 'SIGNALS', solve: 'signals', next: 'solve_only' },
  ];

  cases.forEach(({ mechanism, solve, next }) => {
    test(`${mechanism}: shows the ${solve} solve text and the ${next} next-task text`, async function (assert) {
      await render(<template><ExerciseHelp @mechanism={{mechanism}} /></template>);

      assert.dom('[data-test-exercise-help]').hasAttribute('data-test-exercise-help-group', solve);
      assert.dom('[data-test-exercise-help]').includesText('t:exercise_help.start');
      assert
        .dom('[data-test-exercise-help-solve]')
        .hasText(`t:exercise_help.solve.${solve}`);
      assert.dom('[data-test-exercise-help]').includesText('t:exercise_help.retry');
      assert
        .dom('[data-test-exercise-help-next-tasks]')
        .hasText(`t:exercise_help.next_tasks.${next}`);
    });
  });

  test('unknown mechanism falls back to the generic text without the next-task note', async function (assert) {
    await render(<template><ExerciseHelp @mechanism="SOMETHING_NEW" /></template>);

    assert
      .dom('[data-test-exercise-help-solve]')
      .hasText('t:exercise_help.solve.generic');
    assert.dom('[data-test-exercise-help-next-tasks]').doesNotExist();
  });
});
