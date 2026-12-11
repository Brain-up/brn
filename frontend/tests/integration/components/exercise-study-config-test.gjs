import { module, test } from 'qunit';
import { setupIntl } from 'ember-intl/test-support';
import { setupRenderingTest } from 'ember-qunit';
import { render, click, fillIn } from '@ember/test-helpers';
import ExerciseStudyConfig from 'brn/components/exercise-study-config';

module('Integration | Component | exercise-study-config', function(hooks) {
  setupRenderingTest(hooks);
  setupIntl(hooks, 'en-us');

  hooks.afterEach(function () {
    localStorage.removeItem('brn-audio-playback-rate');
  });

  test('it renders', async function(assert) {
    // Set any properties with this.set('myProperty', 'value');
    // Handle any actions with this.set('myAction', function(val) { ... });

    const controller = this.owner.lookup('controller:group.series.subgroup.exercise.task');

    controller.set('model', {
      shouldBeWithPictures: true,
    });

    await render(<template><ExerciseStudyConfig /></template>);

    assert.dom('button').exists();

    await click('[data-test-toggle-image-visibility]');

    assert.dom('button').exists();
  });

  test('it not renders without flag', async function(assert) {
    // Set any properties with this.set('myProperty', 'value');
    // Handle any actions with this.set('myAction', function(val) { ... });

    const controller = this.owner.lookup('controller:group.series.subgroup.exercise.task');

    controller.set('model', {
      shouldBeWithPictures: false,
    });

    assert.dom('button').doesNotExist();
  });

  test('it renders a speech-rate selector that updates the user preference', async function (assert) {
    const controller = this.owner.lookup('controller:group.series.subgroup.exercise.task');
    controller.set('model', { exerciseMechanism: 'WORDS' });
    const userData = this.owner.lookup('service:user-data');
    userData.setAudioPlaybackRate(1);

    await render(<template><ExerciseStudyConfig /></template>);

    assert.dom('[data-test-speech-rate]').exists('speech-rate selector is shown');
    assert.dom('[data-test-speech-rate]').hasValue('1', 'reflects the current preference');

    await fillIn('[data-test-speech-rate]', '0.75');

    assert.strictEqual(
      userData.audioPlaybackRate,
      0.75,
      'selecting a rate updates the user preference',
    );
  });

  test('the speech-rate selector has one accessible name, relative to normal', async function (assert) {
    const controller = this.owner.lookup('controller:group.series.subgroup.exercise.task');
    controller.set('model', { exerciseMechanism: 'WORDS' });

    await render(<template><ExerciseStudyConfig /></template>);

    assert
      .dom('[data-test-speech-rate-label]')
      .hasAttribute('for', 'exercise-speech-rate')
      .hasText('t:study_config.speech_rate');
    assert
      .dom('[data-test-speech-rate]')
      .doesNotHaveAttribute('aria-label')
      .doesNotHaveAttribute('title');
    assert
      .dom('[data-test-speech-rate] option[value="1"]')
      .hasText('t:study_config.speech_rate_normal', '1× is marked as normal');
    assert
      .dom('[data-test-speech-rate] option')
      .exists({ count: 3 }, '0.75×, 1× and 1.25× only');
    assert.dom('[data-test-speech-rate] option[value="0.75"]').hasText('0.75×');
    assert.true(
      document.querySelector('[data-test-speech-rate]').offsetHeight >= 44,
      'touch target is at least 44px tall',
    );
  });

  test('it shows the speech-rate selector for MATRIX exercises', async function (assert) {
    const controller = this.owner.lookup('controller:group.series.subgroup.exercise.task');
    controller.set('model', { exerciseMechanism: 'MATRIX' });

    await render(<template><ExerciseStudyConfig /></template>);

    assert.dom('[data-test-speech-rate]').exists();
  });

  for (const exerciseMechanism of [
    'SIGNALS',
    'PHONEME_PAIRS',
    'AUDITORY_SEQUENCE',
    'PROSODY',
    'ENVIRONMENTAL_SOUNDS',
  ]) {
    test(`it hides the speech-rate selector for ${exerciseMechanism} exercises`, async function (assert) {
      const controller = this.owner.lookup('controller:group.series.subgroup.exercise.task');
      controller.set('model', { exerciseMechanism });

      await render(<template><ExerciseStudyConfig /></template>);

      assert.dom('[data-test-speech-rate]').doesNotExist();
    });
  }
});
