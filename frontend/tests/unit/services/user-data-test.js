import { module, test } from 'qunit';
import { setupTest } from 'ember-qunit';
import Service from '@ember/service';

const ANON_KEY = 'brn-audio-playback-rate';

function clearPlaybackRateKeys() {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(ANON_KEY))
    .forEach((key) => localStorage.removeItem(key));
}

function signInAs(owner, uid) {
  class FakeSession extends Service {
    data = { authenticated: { user: { uid } } };
  }
  owner.unregister('service:session');
  owner.register('service:session', FakeSession);
}

module('Unit | Service | user-data', function (hooks) {
  setupTest(hooks);

  hooks.beforeEach(function () {
    clearPlaybackRateKeys();
  });

  hooks.afterEach(function () {
    clearPlaybackRateKeys();
  });

  test('it exists', function (assert) {
    let service = this.owner.lookup('service:user-data');
    assert.ok(service);
  });

  test('audioPlaybackRate defaults to 1 when nothing is stored', function (assert) {
    const service = this.owner.lookup('service:user-data');
    assert.strictEqual(service.audioPlaybackRate, 1, 'default rate is 1');
  });

  test('setAudioPlaybackRate updates the value and persists it', function (assert) {
    const service = this.owner.lookup('service:user-data');
    service.setAudioPlaybackRate(1.25);
    assert.strictEqual(service.audioPlaybackRate, 1.25, 'value updated');
    assert.strictEqual(
      localStorage.getItem(ANON_KEY),
      '1.25',
      'value persisted under the signed-out key',
    );
  });

  test('a persisted rate is restored on the next service instance', function (assert) {
    localStorage.setItem(ANON_KEY, '0.75');
    const service = this.owner.factoryFor('service:user-data').create();
    assert.strictEqual(service.audioPlaybackRate, 0.75, 'restored from storage');
  });

  test('setAudioPlaybackRate rejects values outside the preset list', function (assert) {
    const service = this.owner.lookup('service:user-data');
    service.setAudioPlaybackRate(1.25);

    service.setAudioPlaybackRate(3); // not a preset
    assert.strictEqual(service.audioPlaybackRate, 1.25, 'unknown rate is ignored');

    service.setAudioPlaybackRate(NaN);
    assert.strictEqual(service.audioPlaybackRate, 1.25, 'NaN is ignored');

    service.setAudioPlaybackRate(0);
    assert.strictEqual(service.audioPlaybackRate, 1.25, 'zero is ignored');

    // 0.5 and 1.5 would stack with the backend's adaptive speed past 0.5–1.5×.
    service.setAudioPlaybackRate(0.5);
    assert.strictEqual(service.audioPlaybackRate, 1.25, '0.5 is not offered');

    service.setAudioPlaybackRate(1.5);
    assert.strictEqual(service.audioPlaybackRate, 1.25, '1.5 is not offered');

    assert.strictEqual(
      localStorage.getItem(ANON_KEY),
      '1.25',
      'rejected values are not persisted either',
    );
  });

  test('an invalid/unknown persisted rate falls back to 1', function (assert) {
    localStorage.setItem(ANON_KEY, 'not-a-number');
    const service = this.owner.factoryFor('service:user-data').create();
    assert.strictEqual(service.audioPlaybackRate, 1, 'falls back to default');

    localStorage.setItem(ANON_KEY, '3'); // not one of the presets
    const service2 = this.owner.factoryFor('service:user-data').create();
    assert.strictEqual(
      service2.audioPlaybackRate,
      1,
      'unknown preset falls back to default',
    );

    localStorage.setItem(ANON_KEY, '0.5'); // outside the narrowed range
    const service3 = this.owner.factoryFor('service:user-data').create();
    assert.strictEqual(
      service3.audioPlaybackRate,
      1,
      'a rate outside the range falls back to default',
    );
  });

  test('the rate is stored per signed-in user', function (assert) {
    signInAs(this.owner, 'user-a');
    const service = this.owner.lookup('service:user-data');

    assert.strictEqual(
      service.playbackRateStorageKey,
      `${ANON_KEY}:user-a`,
      'key includes the user id',
    );

    service.setAudioPlaybackRate(0.75);
    assert.strictEqual(
      localStorage.getItem(`${ANON_KEY}:user-a`),
      '0.75',
      'persisted under the user key',
    );
    assert.strictEqual(
      localStorage.getItem(ANON_KEY),
      null,
      'the signed-out key is untouched',
    );
  });

  test('another user on the same device does not inherit the rate', function (assert) {
    localStorage.setItem(`${ANON_KEY}:user-a`, '0.75');
    signInAs(this.owner, 'user-b');
    const service = this.owner.lookup('service:user-data');

    assert.strictEqual(service.audioPlaybackRate, 1, 'user-b gets the default');
  });

  test('a rate set in memory is ignored after the user changes', function (assert) {
    const service = this.owner.lookup('service:user-data');
    const session = { data: { authenticated: { user: { uid: 'user-a' } } } };
    Object.defineProperty(service, 'session', {
      configurable: true,
      value: session,
    });

    service.setAudioPlaybackRate(1.25);
    assert.strictEqual(service.audioPlaybackRate, 1.25, 'user-a sees their rate');

    session.data.authenticated.user.uid = 'user-b';
    assert.strictEqual(service.audioPlaybackRate, 1, 'user-b sees the default');

    session.data.authenticated.user.uid = 'user-a';
    assert.strictEqual(service.audioPlaybackRate, 1.25, 'user-a still has theirs');
  });

  test('the rate still applies for the session when storage throws', function (assert) {
    const service = this.owner.lookup('service:user-data');
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    try {
      service.setAudioPlaybackRate(0.75);
    } finally {
      Storage.prototype.setItem = originalSetItem;
    }
    assert.strictEqual(service.audioPlaybackRate, 0.75, 'in-memory value used');
  });
});
