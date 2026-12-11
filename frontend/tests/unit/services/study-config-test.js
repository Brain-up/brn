import { module, test } from 'qunit';
import { setupTest } from 'ember-qunit';

module('Unit | Service | study-config', function(hooks) {
  setupTest(hooks);

  // TODO: Replace this with your real tests.
  test('it exists', function(assert) {
    let service = this.owner.lookup('service:study-config');
    assert.ok(service);
  });

  test('it toggles image visibility', function(assert) {
    const controller = this.owner.lookup('controller:group.series.subgroup.exercise.task');
    
    controller.set('model', {
      shouldBeWithPictures: true,
    });
    let service = this.owner.lookup('service:study-config');
    assert.true(service.showImages);
    service.toggleImageVisibility();
    assert.false(service.showImages);
    service.toggleImageVisibility();
    assert.true(service.showImages);
  });

  test('speech speed is offered only for WORDS and MATRIX exercises', function (assert) {
    const controller = this.owner.lookup('controller:group.series.subgroup.exercise.task');
    const service = this.owner.lookup('service:study-config');
    const expected = {
      WORDS: true,
      MATRIX: true,
      SIGNALS: false,
      PHONEME_PAIRS: false,
      AUDITORY_SEQUENCE: false,
      PROSODY: false,
      ENVIRONMENTAL_SOUNDS: false,
    };
    for (const [exerciseMechanism, allowed] of Object.entries(expected)) {
      controller.set('model', { exerciseMechanism });
      assert.strictEqual(service.allowSpeechRate, allowed, exerciseMechanism);
    }
    controller.set('model', undefined);
    assert.false(service.allowSpeechRate, 'no task → not offered');
  });
});
