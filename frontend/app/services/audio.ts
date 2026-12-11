import { isTesting } from '@embroider/macros';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { action } from '@ember/object';
import {
  task,
  enqueueTask,
  keepLatestTask,
  timeout,
  TaskInstance,
} from 'ember-concurrency';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { tracked } from '@glimmer/tracking';
import { getOwner } from '@ember/application';
import {
  createSource,
  createNoizeBuffer,
  loadAudioFiles,
  createAudioContext,
  audioBufferToWavBlob,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  toSeconds,
  toMilliseconds,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  TIMINGS,
  ISource,
  preloadAudioFile,
} from 'brn/utils/audio-api';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import Service, { service } from '@ember/service';
import TimerComponent from 'brn/components/timer';
import NetworkService from './network';
import StatsService, { StatEvents } from './stats';
import { ToneObject } from 'brn/components/audio-player';
import type { Signal as SignalModel } from 'brn/schemas/signal';
import Intl from 'ember-intl/services/intl';
import { PolySynth, Synth, SynthOptions } from 'tone';
import UserDataService from './user-data';
import StudyConfigService from './study-config';
import StudyingTimerService from './studying-timer';
import type { Exercise } from 'brn/schemas/exercise';

type ISourceCollection = (ISource | IToneSource | null)[];

// How a pitch-preserving clip finished. 'stopped' is our own stop/cancel;
// 'interrupted' is an outside pause (headphones unplugged, a phone call);
// 'blocked' / 'failed' mean it never played and the caller should fall back.
export type PitchPlaybackResult =
  | 'ended'
  | 'stopped'
  | 'interrupted'
  | 'blocked'
  | 'failed';

// 1 ms of 8 kHz mono silence, used to unlock the <audio> element.
const SILENT_WAV =
  'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA';

export interface IToneSource {
  source: {
    instance: PolySynth<Synth<SynthOptions>>;
    buffer: {
      duration: number;
    };
    start: () => void;
    stop: () => void;
  };
}
export default class AudioService extends Service {
  @service('network') declare network: NetworkService;
  @service('stats') declare stats: StatsService;
  @service('intl') declare intl: Intl;
  @service('user-data') declare userData: UserDataService;
  @service('studying-timer') declare studyingTimer: StudyingTimerService;
  @service('study-config') declare studyConfig: StudyConfigService;
  context!: AudioContext;

  // The stored preference applies only to exercise types that offer the
  // control; a hidden-but-stored rate must not slow anything else down.
  get playbackRate(): number {
    return this.studyConfig.allowSpeechRate
      ? this.userData.audioPlaybackRate
      : 1;
  }

  willDestroy(): void {
    super.willDestroy();
    this.stopPitchAudio();
    this.pitchAudio = null;
    if (this.context && this.context.state !== 'closed') {
      this.context.close();
    }
  }
  @tracked
  player: null | TimerComponent = null;
  register(player: TimerComponent) {
    this.player = player;
  }
  buffers: (AudioBuffer | null | ToneObject)[] = [];
  startTime: null | number = 0;
  totalDuration = 0;
  noiseNode!: ISource | null;
  sources!: ISourceCollection;
  // One <audio> element for pitch-preserving playback, reused for every clip.
  // WebKit lets an element play outside a user gesture only after it was
  // played inside one, so unlockPitchAudio() primes it from the Start click.
  pitchAudio: HTMLAudioElement | null = null;
  pitchPlayback: { finish: (result: PitchPlaybackResult) => void } | null =
    null;
  // Set when the browser refused to play; later clips go straight to the
  // Web Audio fallback until the next unlock instead of retrying each word.
  pitchAudioBlocked = false;
  noiseTaskInstance!: TaskInstance<void>;
  @tracked isPlaying = false;
  @tracked isProcessing = false;

  get isBusy() {
    return this.isPlaying || this.isProcessing;
  }

  @tracked audioPlayingProgress = 0;

  @tracked audioFileUrl: null | string | string[] | ToneObject = null;

  trackProgress = enqueueTask(async () => {
    try {
      this.startTime = Date.now();
      this.setProgress(0);
      while (this.isPlaying) {
        this.updatePlayingProgress();
        await timeout(32);
      }
      await timeout(100);
      this.setProgress(0);
    } catch (_e) {
      // NOP
    } finally {
      if (!this.isDestroyed && !this.isDestroying) {
        this.setProgress(0);
        this.startTime = null;
      }
    }
  });

  // for tests
  _lastText: null | string = null;

  audioUrlForText(text: string) {
    this._lastText = text;
    const exercise = this.currentExercise;
    return (
      window.location.protocol +
      '//' +
      window.location.host +
      `/api/audio?text=${encodeURIComponent(text)}&locale=${encodeURIComponent(
        this.intl.primaryLocale,
      )}&exerciseId=${encodeURIComponent(exercise?.id ?? '0')}`
    );
  }

  @action async startPlayTask(filesToPlay = this.filesToPlay) {
    if (this.isBusy) {
      return;
    }
    this.isProcessing = true;
    try {
      this.stats.addEvent(StatEvents.PlayAudio);
      await this.setAudioElements(filesToPlay as string[]);
      await this.playAudio();
    } catch (e) {
      // Log and swallow errors: callers invoke startPlayTask fire-and-forget
      // without awaiting, matching the pattern used in playAudio().
      console.error(e);
    } finally {
      if (!this.isDestroyed && !this.isDestroying) {
        this.isProcessing = false;
      }
    }
  }

  get currentExerciseNoiseUrl() {
    if (isTesting()) {
      return null;
    }
    return this.currentExercise?.noiseUrl ?? null;
  }
  get currentExercise(): Exercise | null {
    if (isTesting()) {
      return null;
    }
    const owner = getOwner(this)!;
    const route = owner.lookup('route:application') as { modelFor(name: string): unknown } | undefined;
    const model = route?.modelFor('group.series.subgroup.exercise');
    if (!model) {
      return null;
    }
    return model as Exercise;
  }
  get currentExerciseNoiseLevel() {
    if (isTesting()) {
      return 0;
    }
    return this.currentExercise?.noiseLevel ?? 0;
  }

  updatePlayingProgress() {
    this.setProgress(
      (100 / this.totalDuration) * (Date.now() - (this.startTime as number)),
    );
  }

  get filesToPlay() {
    return Array.isArray(this.audioFileUrl) ? this.audioFileUrl : [this.audioFileUrl];
  }

  @tracked audioElements: (string | ToneObject)[] = [];

  async setAudioElements(filesToPlay: Array<string | ToneObject>) {
    this.audioElements = filesToPlay;
    if (!this.context || this.context.state === 'closed') {
      this.context = createAudioContext();
    } else if (this.context.state === 'suspended' && !isTesting()) {
      await this.context.resume();
    }
    if (isTesting()) {
      this.buffers = [];
      return;
    }
    if (filesToPlay.filter((el) => typeof el === 'string').length) {
      this.buffers = await loadAudioFiles(
        this.context,
        filesToPlay as string[],
        () => this.network.token ?? '',
      );
    } else {
      this.buffers = filesToPlay as ToneObject[];
    }
  }

  @action
  startNoise() {
    this.noiseTaskInstance = this.startNoiseTask.perform();
  }

  @action
  stopNoise() {
    try {
      if (this.noiseNode) {
        this.noiseNode.source.stop();
      }
    } catch (_e) {
      // EOL
    }
    if (this.noiseTaskInstance) {
      this.noiseTaskInstance.cancel();
    }
  }

  // Resolves false only when playback was interrupted from outside (e.g. a
  // system pause); our own stop/cancel still counts as finished.
  @action
  async playAudio(): Promise<boolean> {
    this.studyingTimer.resetIdle();
    try {
      const completed = !isTesting()
        ? await this.playTask.perform()
        : await this.fakePlayTask.perform();
      return completed !== false;
    } catch (_e) {
      return true;
    }
  }

  @action
  async stop() {
    if (!isTesting()) {
      await this.playTask.cancelAll();
    } else {
      await this.fakePlayTask.cancelAll();
    }
  }

  async preloadNoiseAudio() {
    const url = this.currentExerciseNoiseUrl;
    if (!url) {
      return;
    }
    await preloadAudioFile(url, this.network.token ?? '');
  }

  async getNoise(duration: number, level: number, url: null | string = null) {
    if (url !== null) {
      // Reuse this.context instead of creating a separate AudioContext
      // to avoid leaking an unclosed context.
      if (!this.context || this.context.state === 'closed') {
        this.context = createAudioContext();
      }
      const noiseBuffers = await loadAudioFiles(
        this.context,
        [url],
        () => this.network.token ?? '',
      );
      if (noiseBuffers.some((n) => n === null)) {
        throw new Error('Unable to resolve noise');
      }
      const source = await createSource(
        this.context,
        noiseBuffers[0] as AudioBuffer,
      );
      source.source.loop = true;
      source.gainNode.gain.value = level * 0.01;
      return source;
    } else {
      return await createSource(
        this.context,
        createNoizeBuffer(this.context, duration, level),
      );
    }
  }

  async createToneSources(items: SignalModel[]): Promise<IToneSource[]> {
    const Tone = await import('tone');
    return items.map((el) => {
      const { duration, frequency } = el;

      return {
        source: {
          instance: new Tone.PolySynth(Tone.Synth).toDestination(),
          buffer: {
            duration: duration / 100,
          },
          start() {
            this.instance.triggerAttack(frequency, Tone.now(), 0.5);
          },
          stop() {
            this.instance.dispose();
          },
        },
      };
    });
  }

  isToneObject(item: AudioBuffer | ToneObject | null): boolean {
    if (item === null) {
      return false;
    }
    if (this.isAudioBuffer(item)) {
      return false;
    }
    if (item.duration && 'frequency' in item) {
      return true;
    }
    return false;
  }
  isAudioBuffer(item: AudioBuffer | ToneObject | null) {
    return item instanceof AudioBuffer;
  }

  async createSources(
    context: AudioContext,
    buffers: (AudioBuffer | ToneObject | null)[],
  ): Promise<ISourceCollection> {
    const results: ISourceCollection = [];
    for (const buffer of buffers) {
      if (this.isAudioBuffer(buffer)) {
        results.push(createSource(context, buffer as AudioBuffer));
      } else if (this.isToneObject(buffer)) {

        results.push(
          (
            await this.createToneSources([buffer] as unknown as SignalModel[])
          )[0],
        );
      } else if (buffer === null) {
        // here is place for auto-generated sound using speech kit
        results.push(null);
      }
    }
    return results;
  }

  calcDurationForSources(sources: ISourceCollection, rate = 1) {
    return sources.reduce((result, item) => {
      if (item === null) {
        return result;
      }
      if (item.source.buffer) {
        // Only real audio buffers honour the playback-rate preference; tone /
        // signal sources play at their natural rate.
        const effectiveRate =
          item.source instanceof AudioBufferSourceNode ? rate : 1;
        return result + toMilliseconds(item.source.buffer.duration) / effectiveRate;
      } else {
        return result;
      }
    }, 0);
  }

  startNoiseTask = task(async () => {
    let noise = null;
    let started = false;
    const timeInSeconds = 10;
    try {
      const [level, url] = [
        this.currentExerciseNoiseLevel,
        this.currentExerciseNoiseUrl,
      ];
      if (!level) {
        return;
      }
      noise = await this.getNoise(timeInSeconds, level, url);
      // Mirror the word-playback path: a fresh AudioContext (e.g. right after a
      // page refresh) starts suspended under the browser autoplay policy, and
      // source.start(0) on a suspended context queues silently. Resume before
      // starting so background noise plays on first load — not only after a
      // lesson restart, which happened to reuse an already-resumed context.
      if (this.context && this.context.state === 'suspended' && !isTesting()) {
        await this.context.resume();
      }
      noise.source.start(0);
      started = true;
      this.noiseNode = noise;
      if (url) {
        await timeout(toMilliseconds(6000));
      } else {
        await timeout(toMilliseconds(timeInSeconds) - 3);
        this.startNoise();
      }
    } finally {
      // Only stop a source that actually started. The context.resume() above
      // adds an await between creating and starting the source, so a cancel
      // (e.g. stopNoise) or a resume rejection in that window would otherwise
      // call stop() on a never-started node and throw InvalidStateError.
      if (noise && started) {
        noise.source.stop();
      }
    }
  });

  // playTask passes its own snapshot so one pass uses a single rate.
  nativePlayText(txt: string, rate = this.playbackRate) {
    const lang = this.userData.activeLocale;
    const voices = speechSynthesis.getVoices().filter((e) => e.lang.toLowerCase() === lang);
    const voicesToPlay: SpeechSynthesisVoice[] = [
      voices.find(el => el.default === true), // default
      voices.find(el => el.localService === false), // cloud
      ...voices,
    ].filter((el) => el !== undefined) as SpeechSynthesisVoice[];

    const v = new SpeechSynthesisUtterance(txt);
    v.voice = voicesToPlay[0];
    // SpeechSynthesis accepts a rate of 0.1–10; our presets sit well inside it.
    v.rate = rate;
    const p = new Promise((resolve) => {
      v.onend = resolve;
      // A synthesis error ('not-allowed', 'interrupted', …) never fires
      // onend; without this the awaiting playTask hangs forever, isBusy
      // stays true and the whole exercise wedges with disabled buttons.
      v.onerror = resolve;
    });
    speechSynthesis.speak(v);
    return p;
  }

  // Encoded-WAV cache for pitch-preserved playback, keyed by source URL.
  // Decoded AudioBuffers are re-created on every play (only raw bytes are
  // cached), so without this the O(samples) PCM encode would run on the main
  // thread for every click of every word. Bounded; Map preserves insertion
  // order, so eviction drops the oldest entry.
  wavBlobCache = new Map<string, Blob>();
  static WAV_CACHE_LIMIT = 32;

  wavBlobFor(buffer: AudioBuffer, cacheKey?: string): Blob {
    if (!cacheKey) {
      return audioBufferToWavBlob(buffer);
    }
    const cached = this.wavBlobCache.get(cacheKey);
    if (cached) {
      return cached;
    }
    const blob = audioBufferToWavBlob(buffer);
    if (this.wavBlobCache.size >= AudioService.WAV_CACHE_LIMIT) {
      const oldest = this.wavBlobCache.keys().next().value;
      if (oldest !== undefined) {
        this.wavBlobCache.delete(oldest);
      }
    }
    this.wavBlobCache.set(cacheKey, blob);
    return blob;
  }

  ensurePitchAudio(): HTMLAudioElement {
    if (!this.pitchAudio) {
      const el = new Audio();
      el.preload = 'auto';
      // Time-stretch instead of pitch-shift; prefixed flags for older engines.
      el.preservesPitch = true;
      const legacyEl = el as unknown as {
        mozPreservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      legacyEl.mozPreservesPitch = true;
      legacyEl.webkitPreservesPitch = true;
      this.pitchAudio = el;
    }
    return this.pitchAudio;
  }

  // Call synchronously from a click handler: plays silence on the shared
  // element so later clips may start without a gesture, and resumes a
  // suspended AudioContext (background noise) while the gesture is active.
  @action
  unlockPitchAudio() {
    this.pitchAudioBlocked = false;
    if (this.context?.state === 'suspended' && !isTesting()) {
      this.context.resume().catch(() => {
        // resumed again before each clip in playTask
      });
    }
    if (this.pitchPlayback) {
      return; // already playing a clip, so already unlocked
    }
    const el = this.ensurePitchAudio();
    el.src = SILENT_WAV;
    el.play().catch(() => {
      // Still locked; playback falls back to Web Audio.
    });
  }

  stopPitchAudio() {
    const playback = this.pitchPlayback;
    if (!playback) {
      return;
    }
    this.pitchPlayback = null;
    // Settle first, so the 'pause' event below is not taken as an interruption.
    playback.finish('stopped');
    try {
      this.pitchAudio?.pause();
    } catch (_e) {
      // nothing to stop
    }
  }

  // Play a decoded clip at `rate` with its natural pitch through the shared
  // <audio> element (AudioBufferSourceNode.playbackRate would pitch-shift).
  // The buffer is re-encoded to WAV so any browser can decode it.
  async playBufferAtRate(
    buffer: AudioBuffer,
    rate: number,
    cacheKey?: string,
  ): Promise<PitchPlaybackResult> {
    if (this.pitchAudioBlocked) {
      return 'blocked';
    }
    this.stopPitchAudio();
    const el = this.ensurePitchAudio();
    const url = URL.createObjectURL(this.wavBlobFor(buffer, cacheKey));

    let settled = false;
    let resolveDone!: (result: PitchPlaybackResult) => void;
    const done = new Promise<PitchPlaybackResult>((resolve) => {
      resolveDone = resolve;
    });
    const finish = (result: PitchPlaybackResult) => {
      if (!settled) {
        settled = true;
        resolveDone(result);
      }
    };
    const playback = { finish };
    this.pitchPlayback = playback;

    // Guards drop events left over from the previous clip on this element.
    const onEnded = () => {
      if (el.ended) {
        finish('ended');
      }
    };
    const onPause = () => {
      if (el.paused) {
        finish(el.ended ? 'ended' : 'interrupted');
      }
    };
    const onError = () => finish('failed');
    el.addEventListener('ended', onEnded);
    el.addEventListener('pause', onPause);
    el.addEventListener('error', onError);

    let safetyTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      el.src = url;
      // Loading resets playbackRate to defaultPlaybackRate (Safari), so set both.
      el.defaultPlaybackRate = rate;
      el.playbackRate = rate;
      el.play().then(
        () => {
          if (!settled) {
            // Backstop for a missing 'ended'; +1s mirrors the buffer path.
            const safety = toMilliseconds(buffer.duration) / rate + 1000;
            safetyTimer = setTimeout(() => finish('ended'), safety);
          }
        },
        (e: unknown) => {
          const name = (e as DOMException | null)?.name;
          if (name === 'NotAllowedError') {
            // Autoplay policy: expected on gesture-strict browsers.
            this.pitchAudioBlocked = true;
            finish('blocked');
          } else if (name === 'AbortError') {
            // Our own stops settle before pausing, so this one came from outside.
            finish('interrupted');
          } else {
            console.error('pitch-preserving audio playback failed', e);
            finish('failed');
          }
        },
      );
      return await done;
    } finally {
      clearTimeout(safetyTimer);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('error', onError);
      if (this.pitchPlayback === playback) {
        this.pitchPlayback = null;
        el.pause();
      }
      URL.revokeObjectURL(url);
    }
  }

  playTask = keepLatestTask({ maxConcurrency: 1 }, async (noizeSeconds = 0) => {
    const startedSources = [];
    const hasNoize = false;
    if (hasNoize) {
      noizeSeconds = 0.3;
    }
    let completed = true;
    try {
      const playbackRate = this.playbackRate;
      this.sources = await this.createSources(this.context, this.buffers || []);
      this.totalDuration =
        this.calcDurationForSources(this.sources, playbackRate) +
        toMilliseconds(noizeSeconds);
      this.isPlaying = true;
      this.trackProgress.perform();
      if (hasNoize) {
        const noize = await this.getNoise(
          noizeSeconds ? toSeconds(this.totalDuration) : 0,
          this.currentExerciseNoiseLevel,
        );
        noize.source.start(0);
        startedSources.push(noize);
        await timeout(toMilliseconds(noizeSeconds / 2));
      }
      let index = -1;
      for (const item of this.sources) {
        index++;
        if (item) {
          if (item.source.buffer) {
            // Browsers (Safari, and Chrome under throttling) suspend idle
            // AudioContexts. source.start(0) on a suspended context queues
            // playback instead of playing it — without this resume, later
            // words fall silent until a user gesture wakes the context.
            if (this.context.state === 'suspended' && !isTesting()) {
              await this.context.resume();
            }
            const rawSource = item.source as unknown;
            // At a non-default speed, real audio buffers go through the
            // pitch-preserving <audio> path; tone sources keep their rate.
            let sourceRate = 1;
            if (
              rawSource instanceof AudioBufferSourceNode &&
              playbackRate !== 1 &&
              rawSource.buffer
            ) {
              const element = this.audioElements[index];
              const result = await this.playBufferAtRate(
                rawSource.buffer,
                playbackRate,
                typeof element === 'string' ? element : undefined,
              );
              if (result !== 'blocked' && result !== 'failed') {
                // The pre-built Web Audio nodes for this clip were bypassed.
                (item as ISource).gainNode.disconnect();
                if (result === 'interrupted') {
                  completed = false;
                  break;
                }
                continue;
              }
              // Never started: fall back to Web Audio at the same rate.
              // Pitch-shifted, but audible.
              sourceRate = playbackRate;
              rawSource.playbackRate.value = playbackRate;
            }
            const duration =
              toMilliseconds(item.source.buffer.duration) / sourceRate;
            // Prefer onended over wall-clock timeout: setTimeout keeps
            // ticking when the context suspends mid-clip, so a timer-only
            // loop would advance over silent words instead of waiting
            // for real playback to finish.
            const ended = rawSource instanceof AudioBufferSourceNode
              ? new Promise<void>((resolve) => {
                  rawSource.onended = () => resolve();
                })
              : null;
            let startFailed = false;
            try {
              item.source.start(0);
              startedSources.push(item);
            } catch (e) {
              // A sync throw (closed context, source already started, etc.)
              // would otherwise strand the loop in the safety-net timeout.
              startFailed = true;
              console.error('source.start failed', e);
            }
            if (startFailed) {
              // nothing playing — move on immediately
            } else if (ended) {
              await Promise.race([ended, timeout(duration + 1000)]);
            } else {
              await timeout(duration);
            }
          } else {
            console.error('there is no buffer for source');
          }
        } else {
          // experimental branch to use browser audio api
          if (typeof this.audioElements[index] === 'string') {
            // likely we have to move it into method
            const text = new URL(
              this.audioElements[index] as string,
            ).searchParams.get('text');
            if (text) {
              await this.nativePlayText(text, playbackRate);
            } else {
              // wrong url;
            }
          }

          // here is place for await of end of speech
        }
      }
      if (hasNoize) {
        await timeout(toMilliseconds(noizeSeconds / 2));
      }
      await timeout(10);
      this.isPlaying = false;
    } catch (e) {
      console.error(e);
      // NOP
    } finally {
      startedSources.forEach(({ source }) => {
        source.stop(0);
      });
      // On cancellation this task unwinds before the awaited clip does.
      this.stopPitchAudio();
      if (!this.isDestroyed && !this.isDestroying) {
        this.isPlaying = false;
        this.totalDuration = 0;
      }
    }
    return completed;
  });

  fakePlayTask = enqueueTask(async () => {
    this.totalDuration = TIMINGS.FAKE_AUDIO;
    this.isPlaying = true;
    this.trackProgress.perform();
    await timeout(TIMINGS.FAKE_AUDIO);
    this.isPlaying = false;
    this.totalDuration = 0;
  });

  setProgress(progress: number) {
    this.audioPlayingProgress = progress;
    if (progress !== 100 && (progress >= 99 || isTesting())) {
      this.setProgress(100);
      return;
    }
  }
}

// DO NOT DELETE: this is how TypeScript knows how to look up your services.
declare module '@ember/service' {
  interface Registry {
    audio: AudioService;
  }
}
