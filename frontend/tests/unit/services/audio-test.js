import { module, test } from 'qunit';
import { setupTest } from 'ember-qunit';
import AudioService from 'brn/services/audio';

module('Unit | Service | audio', function (hooks) {
  setupTest(hooks);

  test('registers objects', function (assert) {
    const testObject = {
      a: 1,
      testFunc() {
        assert.ok(true, "can call registered object's methods");
      },
    };
    let service = this.owner.lookup('service:audio');
    service.register(testObject);

    service.player.testFunc();
  });

  test('isBusy is false when idle', function (assert) {
    let service = this.owner.lookup('service:audio');
    assert.false(service.isBusy, 'isBusy is false when neither playing nor loading');
  });

  test('isBusy is true when isPlaying', function (assert) {
    let service = this.owner.lookup('service:audio');
    service.isPlaying = true;
    assert.true(service.isBusy, 'isBusy is true when isPlaying');
  });

  test('isBusy is true when isProcessing', function (assert) {
    let service = this.owner.lookup('service:audio');
    service.isProcessing = true;
    assert.true(service.isBusy, 'isBusy is true when isProcessing');
  });

  test('startPlayTask sets isProcessing during execution', async function (assert) {
    const loadingStates = [];

    class TestAudioService extends AudioService {
      async setAudioElements() {
        loadingStates.push(this.isProcessing);
      }
      async playAudio() {
        loadingStates.push(this.isProcessing);
      }
    }
    this.owner.register('service:audio', TestAudioService);

    let service = this.owner.lookup('service:audio');
    await service.startPlayTask(['http://example.com/audio.mp3']);

    assert.true(loadingStates[0], 'isProcessing is true during setAudioElements');
    assert.true(loadingStates[1], 'isProcessing is true during playAudio');
    assert.false(service.isProcessing, 'isProcessing is false after completion');
  });

  test('startPlayTask resets isProcessing on error', async function (assert) {
    class TestAudioService extends AudioService {
      async setAudioElements() {
        throw new Error('network error');
      }
    }
    this.owner.register('service:audio', TestAudioService);

    let service = this.owner.lookup('service:audio');
    try {
      await service.startPlayTask(['http://example.com/audio.mp3']);
    } catch (_e) {
      // expected
    }

    assert.false(service.isProcessing, 'isProcessing is reset after error');
  });

  test('startPlayTask is blocked when isBusy', async function (assert) {
    let callCount = 0;

    class TestAudioService extends AudioService {
      async setAudioElements() {
        callCount++;
      }
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      async playAudio() {}
    }
    this.owner.register('service:audio', TestAudioService);

    let service = this.owner.lookup('service:audio');

    // Simulate already loading
    service.isProcessing = true;
    await service.startPlayTask(['http://example.com/audio.mp3']);
    assert.strictEqual(callCount, 0, 'does not proceed when isProcessing is true');

    // Simulate already playing
    service.isProcessing = false;
    service.isPlaying = true;
    await service.startPlayTask(['http://example.com/audio.mp3']);
    assert.strictEqual(callCount, 0, 'does not proceed when isPlaying is true');

    // Normal case
    service.isPlaying = false;
    await service.startPlayTask(['http://example.com/audio.mp3']);
    assert.strictEqual(callCount, 1, 'proceeds when idle');
  });

  test('setAudioElements reuses existing AudioContext', async function (assert) {
    let service = this.owner.lookup('service:audio');

    // First call creates a context
    await service.setAudioElements(['http://example.com/audio.mp3']);
    const firstContext = service.context;
    assert.ok(firstContext, 'context is created on first call');

    // Stub resume to prevent Chrome's suspended-state hang in tests
    firstContext.resume = () => Promise.resolve();

    // Second call reuses the same context
    await service.setAudioElements(['http://example.com/audio2.mp3']);
    const secondContext = service.context;
    assert.strictEqual(secondContext, firstContext, 'context is reused on second call');
  });

  test('setAudioElements creates new context if previous was closed', async function (assert) {
    let service = this.owner.lookup('service:audio');

    await service.setAudioElements(['http://example.com/audio.mp3']);
    const firstContext = service.context;

    await firstContext.close();
    assert.strictEqual(firstContext.state, 'closed', 'context is closed');

    await service.setAudioElements(['http://example.com/audio2.mp3']);
    const secondContext = service.context;
    assert.notStrictEqual(secondContext, firstContext, 'new context is created when old one was closed');
    assert.notStrictEqual(secondContext.state, 'closed', 'new context is not closed');
  });

  test('startPlayTask finally block guards against destroyed service', async function (assert) {
    let resolveSetAudioElements;

    class TestAudioService extends AudioService {
      setAudioElements() {
        return new Promise((resolve) => {
          resolveSetAudioElements = resolve;
        });
      }
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      async playAudio() {}
    }
    this.owner.register('service:audio', TestAudioService);

    let service = this.owner.lookup('service:audio');

    // Start the task but don't await - it will block on setAudioElements
    const taskPromise = service.startPlayTask(['http://example.com/audio.mp3']);
    assert.true(service.isProcessing, 'isProcessing is true while waiting');

    // Simulate service destruction while startPlayTask is in-flight
    service.willDestroy();

    // Now let the async work complete after destruction
    resolveSetAudioElements();
    await taskPromise;

    // The guard should have prevented setting isProcessing on the destroyed service.
    // If the guard were missing, Ember would throw an error on setting a tracked
    // property on a destroyed object. The fact we get here without error is the assertion.
    assert.ok(true, 'no error thrown when finally block runs on destroyed service');
  });

  test('willDestroy closes the AudioContext', async function (assert) {
    let service = this.owner.lookup('service:audio');

    await service.setAudioElements(['http://example.com/audio.mp3']);
    const ctx = service.context;
    assert.notStrictEqual(ctx.state, 'closed', 'context is open before destroy');

    service.willDestroy();

    assert.strictEqual(ctx.state, 'closed', 'context is closed after destroy');
  });

  module('playTask onended handling', function () {
    // Build a plain object that satisfies `rawSource instanceof
    // AudioBufferSourceNode` via prototype injection. Avoids real
    // AudioContext, which in headless CI is created in the suspended
    // state and makes stop()/onended timing unreliable.
    function fakeNativeSource(durationSec, options = {}) {
      const { autoEndAfterMs = null, suppressOnended = false } = options;
      const source = {
        buffer: { duration: durationSec },
        _onended: null,
        get onended() {
          return this._onended;
        },
        set onended(fn) {
          if (suppressOnended) return;
          this._onended = fn;
        },
        start() {
          if (autoEndAfterMs !== null) {
            setTimeout(() => this._onended && this._onended(), autoEndAfterMs);
          }
        },
        stop() {
          if (this._onended) this._onended();
        },
      };
      Object.setPrototypeOf(source, AudioBufferSourceNode.prototype);
      return source;
    }

    function stubContext(service) {
      service.context = {
        state: 'running',
        resume: () => Promise.resolve(),
        close: () => Promise.resolve(),
      };
    }

    test('awaits onended and advances on the event, not a wall-clock timer', async function (assert) {
      const service = this.owner.lookup('service:audio');
      stubContext(service);
      // 5-second nominal duration, onended fires after 50ms. A timer-only
      // loop would have waited ~5s; onended should release it in ~50ms.
      const source = fakeNativeSource(5, { autoEndAfterMs: 50 });
      service.createSources = async () => [{ source, gainNode: {} }];
      service.buffers = [{}];

      const t0 = Date.now();
      await service.playTask.perform();
      const elapsed = Date.now() - t0;

      assert.ok(source instanceof AudioBufferSourceNode, 'prototype satisfies instanceof');
      assert.true(
        elapsed < 2000,
        `advanced on onended at ~50ms, not wall-clock 5s (${elapsed}ms)`,
      );
      assert.false(service.isPlaying, 'isPlaying is reset after completion');
    });

    test('falls back to duration + 1s when onended never fires', async function (assert) {
      const service = this.owner.lookup('service:audio');
      stubContext(service);
      // 50ms duration, onended assignment is swallowed → safety net must
      // release after duration + 1000ms. Assert against the full 1050 so
      // shrinking the margin in the future is caught.
      const source = fakeNativeSource(0.05, { suppressOnended: true });
      service.createSources = async () => [{ source, gainNode: {} }];
      service.buffers = [{}];

      const t0 = Date.now();
      await service.playTask.perform();
      const elapsed = Date.now() - t0;

      assert.true(
        elapsed >= 1050,
        `safety net waited at least duration + 1s (${elapsed}ms)`,
      );
      assert.true(
        elapsed < 3000,
        `safety net did not hang (${elapsed}ms)`,
      );
    });

    test('swallowed synchronous source.start error does not strand the loop', async function (assert) {
      const service = this.owner.lookup('service:audio');
      stubContext(service);
      const source = fakeNativeSource(5);
      source.start = () => {
        throw new Error('closed context');
      };
      service.createSources = async () => [{ source, gainNode: {} }];
      service.buffers = [{}];

      const t0 = Date.now();
      await service.playTask.perform();
      const elapsed = Date.now() - t0;

      // If the start-failure branch were absent, the loop would hang on
      // the safety-net timeout (≥1050ms). It should exit nearly instantly.
      assert.true(
        elapsed < 500,
        `loop bails out on sync start throw (${elapsed}ms)`,
      );
    });
  });

  module('startNoiseTask', function () {
    test('does not create or start noise when the exercise has no noise level', async function (assert) {
      class TestAudioService extends AudioService {
        get currentExerciseNoiseLevel() {
          return 0;
        }
        get currentExerciseNoiseUrl() {
          return null;
        }
        async getNoise() {
          assert.step('getNoise');
          return { source: { start() {}, stop() {} }, gainNode: {} };
        }
      }
      this.owner.register('service:audio', TestAudioService);
      const service = this.owner.lookup('service:audio');

      await service.startNoiseTask.perform();

      assert.verifySteps([], 'no noise is created when the level is 0');
    });

    test('creates and starts the noise source when the exercise has a noise level', async function (assert) {
      class TestAudioService extends AudioService {
        get currentExerciseNoiseLevel() {
          return 50;
        }
        get currentExerciseNoiseUrl() {
          return 'http://example.com/noise.mp3';
        }
        async getNoise() {
          assert.step('getNoise');
          return {
            source: {
              start() {
                assert.step('start');
              },
              stop() {
                assert.step('stop');
              },
            },
            gainNode: {},
          };
        }
      }
      this.owner.register('service:audio', TestAudioService);
      const service = this.owner.lookup('service:audio');
      // A running context is the post-restart case; the suspended-context
      // resume is production-only (guarded by !isTesting()). close() is needed
      // because the service's willDestroy() closes the context on teardown.
      service.context = {
        state: 'running',
        resume: () => Promise.resolve(),
        close: () => Promise.resolve(),
      };

      const instance = service.startNoiseTask.perform();
      // The task loops on timeout(6000) after starting; cancel once started.
      await new Promise((resolve) => setTimeout(resolve, 20));
      instance.cancel();
      try {
        await instance;
      } catch (_e) {
        // cancellation is expected
      }

      // Ordered: the source is created, then started, then stopped on cancel.
      assert.verifySteps(
        ['getNoise', 'start', 'stop'],
        'noise is created before it is started, and stopped on cancellation',
      );
    });
  });

  module('playback rate (speech speed)', function (hooks) {
    function setMechanism(owner, exerciseMechanism) {
      owner
        .lookup('controller:group.series.subgroup.exercise.task')
        .set('model', { exerciseMechanism });
    }

    hooks.beforeEach(function () {
      setMechanism(this.owner, 'WORDS');
    });

    hooks.afterEach(function () {
      localStorage.removeItem('brn-audio-playback-rate');
    });

    function fakeBufferSource(durationSec) {
      const source = {
        buffer: { duration: durationSec },
        playbackRate: { value: 1 },
        _onended: null,
        get onended() {
          return this._onended;
        },
        set onended(fn) {
          this._onended = fn;
        },
        start() {
          setTimeout(() => this._onended && this._onended(), 5);
        },
        stop() {
          if (this._onended) this._onended();
        },
      };
      Object.setPrototypeOf(source, AudioBufferSourceNode.prototype);
      return source;
    }

    function stubContext(service) {
      service.context = {
        state: 'running',
        resume: () => Promise.resolve(),
        close: () => Promise.resolve(),
      };
    }

    test('calcDurationForSources scales audio-buffer duration by the rate', function (assert) {
      const service = this.owner.lookup('service:audio');
      const sources = [{ source: fakeBufferSource(2), gainNode: {} }];

      assert.strictEqual(
        service.calcDurationForSources(sources, 1),
        2000,
        'rate 1 → nominal duration',
      );
      assert.strictEqual(
        service.calcDurationForSources(sources, 0.5),
        4000,
        'rate 0.5 → playback takes twice as long',
      );
      assert.strictEqual(
        service.calcDurationForSources(sources, 2),
        1000,
        'rate 2 → playback takes half as long',
      );
    });

    test('calcDurationForSources leaves tone/signal sources at their natural rate', function (assert) {
      const service = this.owner.lookup('service:audio');
      // A tone source is a plain object, not an AudioBufferSourceNode.
      const toneSources = [{ source: { buffer: { duration: 2 } } }];

      assert.strictEqual(
        service.calcDurationForSources(toneSources, 0.5),
        2000,
        'tone duration is unaffected by the speech rate',
      );
    });

    test('playTask routes through the pitch-preserving path when rate != 1', async function (assert) {
      const service = this.owner.lookup('service:audio');
      stubContext(service);
      service.userData.setAudioPlaybackRate(0.5);

      const calls = [];
      service.playBufferAtRate = async (buffer, rate) => {
        calls.push({ buffer, rate });
        return true; // playback went through the <audio> element
      };

      const source = fakeBufferSource(0.01);
      let started = false;
      source.start = () => {
        started = true;
      };
      let disconnected = false;
      const gainNode = {
        disconnect() {
          disconnected = true;
        },
      };
      service.createSources = async () => [{ source, gainNode }];
      service.buffers = [{}];

      await service.playTask.perform();

      assert.strictEqual(calls.length, 1, 'pitch-preserving playback was used');
      assert.strictEqual(calls[0].rate, 0.5, 'forwarded the user rate');
      assert.strictEqual(calls[0].buffer, source.buffer, 'forwarded the decoded buffer');
      assert.false(started, 'web-audio source.start is skipped at a non-default rate');
      assert.true(disconnected, 'bypassed web-audio nodes are dropped from the graph');
      assert.strictEqual(
        source.playbackRate.value,
        1,
        'web-audio playbackRate is left untouched (pitch preserved via <audio>)',
      );
    });

    test('playTask falls back to pitch-shifted Web Audio when <audio> playback fails', async function (assert) {
      const service = this.owner.lookup('service:audio');
      stubContext(service);
      service.userData.setAudioPlaybackRate(0.5);

      // Simulate a gesture-strict browser rejecting <audio>.play()
      service.playBufferAtRate = async () => false;

      const source = fakeBufferSource(0.01);
      let started = false;
      source.start = () => {
        started = true;
        setTimeout(() => source._onended && source._onended(), 5);
      };
      service.createSources = async () => [
        { source, gainNode: { disconnect() {} } },
      ];
      service.buffers = [{}];

      await service.playTask.perform();

      assert.true(started, 'web-audio fallback is started so the word is audible');
      assert.strictEqual(
        source.playbackRate.value,
        0.5,
        'the fallback applies the user rate (pitch-shifted, but not silent)',
      );
    });

    test('playTask uses the web-audio path (no diversion) at the default rate', async function (assert) {
      const service = this.owner.lookup('service:audio');
      stubContext(service);
      service.userData.setAudioPlaybackRate(1);

      let diverted = false;
      service.playBufferAtRate = async () => {
        diverted = true;
        return true;
      };

      const source = fakeBufferSource(0.01);
      let started = false;
      source.start = () => {
        started = true;
        setTimeout(() => source._onended && source._onended(), 5);
      };
      service.createSources = async () => [{ source, gainNode: {} }];
      service.buffers = [{}];

      await service.playTask.perform();

      assert.false(diverted, 'no pitch-preserving diversion at rate 1');
      assert.true(started, 'web-audio source.start is used at rate 1');
      assert.strictEqual(source.playbackRate.value, 1, 'playbackRate untouched');
    });

    test('playbackRate applies the stored rate only to WORDS and MATRIX', function (assert) {
      const service = this.owner.lookup('service:audio');
      service.userData.setAudioPlaybackRate(0.5);

      for (const mechanism of ['WORDS', 'MATRIX']) {
        setMechanism(this.owner, mechanism);
        assert.strictEqual(service.playbackRate, 0.5, `${mechanism} uses the rate`);
      }
      for (const mechanism of [
        'SIGNALS',
        'PHONEME_PAIRS',
        'AUDITORY_SEQUENCE',
        'PROSODY',
        'ENVIRONMENTAL_SOUNDS',
      ]) {
        setMechanism(this.owner, mechanism);
        assert.strictEqual(service.playbackRate, 1, `${mechanism} ignores the rate`);
      }
    });

    test('playTask ignores a stored rate for exercise types without the control', async function (assert) {
      const service = this.owner.lookup('service:audio');
      stubContext(service);
      service.userData.setAudioPlaybackRate(0.5);
      setMechanism(this.owner, 'PHONEME_PAIRS');

      let diverted = false;
      service.playBufferAtRate = async () => {
        diverted = true;
        return true;
      };
      const source = fakeBufferSource(0.01);
      let started = false;
      source.start = () => {
        started = true;
        setTimeout(() => source._onended && source._onended(), 5);
      };
      service.createSources = async () => [{ source, gainNode: {} }];
      service.buffers = [{}];

      await service.playTask.perform();

      assert.false(diverted, 'no pitch-preserving diversion');
      assert.true(started, 'played through Web Audio');
      assert.strictEqual(source.playbackRate.value, 1, 'natural speed');
    });

    test('wavBlobFor caches encoded blobs by key and encodes uncached buffers once', function (assert) {
      const service = this.owner.lookup('service:audio');
      const buffer = new AudioBuffer({ length: 8, sampleRate: 8000 });

      const first = service.wavBlobFor(buffer, 'http://example.com/a.mp3');
      const second = service.wavBlobFor(buffer, 'http://example.com/a.mp3');
      assert.strictEqual(first, second, 'same key returns the cached blob');

      const uncachedA = service.wavBlobFor(buffer);
      const uncachedB = service.wavBlobFor(buffer);
      assert.notStrictEqual(uncachedA, uncachedB, 'no key → no caching');
    });
  });
});
