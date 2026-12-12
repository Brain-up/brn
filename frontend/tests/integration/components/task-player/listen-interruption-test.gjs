import { module, test } from 'qunit';
import { setupIntl } from 'ember-intl/test-support';
import { setupRenderingTest } from 'ember-qunit';
import { render, waitUntil } from '@ember/test-helpers';
import TaskPlayerComponent from 'brn/components/task-player';

// The real TaskPlayerComponent, rendered for real. Glimmer components cannot
// be constructed manually (the base constructor asserts on the manager-created
// args proxy), so a capturing subclass hands the test the live instance
// (same pattern as interact-replay-test.gjs).
let lastInstance = null;
class CapturingTaskPlayer extends TaskPlayerComponent {
  constructor(owner, args) {
    super(owner, args);
    lastInstance = this;
  }
}

function makeTask(words) {
  return {
    exerciseMechanism: 'WORDS',
    usePreGeneratedAudio: false,
    pauseExecution: false,
    normalizedAnswerOptions: words.map((word) => ({
      word,
      wordPronounce: word,
    })),
    // columnNumber -1 → sortedAnswerOptions skips column grouping entirely
    answerOptions: words.map((word) => ({
      word,
      wordPronounce: word,
      columnNumber: -1,
    })),
    tasksToSolve: words.map((word, order) => ({
      order,
      answer: [{ word, wordPronounce: word }],
    })),
    exercise: {
      wordsColumns: Math.max(words.length, 1),
      isStarted: true,
      trackTime() {},
    },
  };
}

module('Integration | Component | task-player | listen stops on interruption', function (hooks) {
  // These tests drive the REAL listenModeTask, so walking the playlist past
  // an interrupted word (the behaviour this test guards against) fails them.
  setupRenderingTest(hooks);
  setupIntl(hooks, 'en-us');

  // Words the listen loop actually sent to playback; patching the audio
  // service is the established observation pattern in the audio tests.
  let playedWords;

  hooks.beforeEach(function () {
    lastInstance = null;
    playedWords = [];
    const audio = this.owner.lookup('service:audio');
    // playAudio is an @action — a getter-only accessor on the prototype — so
    // plain assignment throws; defineProperty shadows it with an own value.
    Object.defineProperty(audio, 'setAudioElements', {
      configurable: true,
      value: async (elements) => {
        const text = new URL(String(elements[0])).searchParams.get('text');
        if (text) {
          playedWords.push(text);
        }
      },
    });
    // An outside interruption (headphones unplugged, phone call): the clip
    // did not play, so playAudio resolves false.
    Object.defineProperty(audio, 'playAudio', {
      configurable: true,
      value: async () => false,
    });
  });

  test('the listen playlist stops after an interrupted word', async function (assert) {
    const task = makeTask(['cat', 'dog']);
    await render(<template><CapturingTaskPlayer @task={{task}} /></template>);
    const component = lastInstance;
    assert.ok(component, 'captured the real component instance');

    component.listenModeTask.perform();
    await waitUntil(() => playedWords.length > 0, { timeout: 5000 });
    await waitUntil(() => !component.listenModeTask.isRunning, { timeout: 5000 });

    assert.deepEqual(
      playedWords,
      ['cat'],
      'the playlist stopped after the interrupted word instead of walking the rest',
    );
    assert.false(component.listenModeTask.isRunning, 'the listen run ended');
  });
});