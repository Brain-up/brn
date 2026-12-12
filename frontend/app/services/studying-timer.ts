import Service, { service } from '@ember/service';
import { action } from '@ember/object';
import config from 'brn/config/environment';
import { tracked } from '@glimmer/tracking';
import { isTesting } from '@embroider/macros';
import type IdleJs from 'idle-js';
import type AudioService from './audio';

export interface TimerInstance {
  isStarted: boolean;
  idleTimeout?: number;
  runTimer(): void;
  relaunchStartedTimer(): void;
}

export default class StudyingTimerService extends Service {
  @service('audio') declare audio: AudioService;
  willDestroy() {
    super.willDestroy();
    this.idleWatcher && this.idleWatcher.stop();
  }
  @tracked
  idleWatcher: IdleJs | null = null;
  @tracked
  countedSeconds = 0;
  @tracked
  isPaused = false;
  // A hold (e.g. the instructions dialog being open) keeps the timer paused
  // against the idle watcher's resume paths: onActive/onShow relaunch the
  // started timer, which would otherwise resume it behind an open dialog.
  pauseHold = false;
  @tracked
  timerInstance: TimerInstance | null = null;
  get isStarted() {
    return this.timerInstance && this.timerInstance.isStarted;
  }
  @action
  register(timer: TimerInstance) {
    this.countedSeconds = 0;
    this.timerInstance = timer;
    this.startIdleWatcher();
  }
  @action
  unregister(timer: TimerInstance) {
    if (this.timerInstance === timer) {
      this.timerInstance = null;
      this.countedSeconds = 0;
    }
  }
  @action
  runTimer() {
    this.resume();
    return this.timerInstance!.runTimer();
  }
  @action
  addTime(seconds: number) {
    this.countedSeconds += seconds;
  }
  @action
  togglePause() {
    this.isPaused = !this.isPaused;
  }
  @action
  pause() {
    this.isPaused = true;
  }
  @action
  resume() {
    this.isPaused = false;
  }
  @action
  beginHold() {
    this.pauseHold = true;
  }
  @action
  endHold() {
    this.pauseHold = false;
  }
  @action
  onWatcherActive() {
    // The idle watcher calls this when the user becomes active or the tab is
    // shown again; it relaunches the started timer, which resumes it. A hold
    // must survive those paths, so the relaunch is skipped while held.
    if (this.pauseHold) {
      return;
    }
    this.timerInstance?.relaunchStartedTimer();
  }
  @action
  maybeIdlePause() {
    // resetIdle() (invoked on every playAudio) is the primary mechanism that
    // keeps the watcher from firing mid-sequence. This guard is a defensive
    // backstop in case a single clip ever outruns the idle window: pause
    // cascades into audio.stop() via task-player.onPauseStateChanged, which
    // would interrupt exercises whenever the user stops moving the mouse.
    if (this.audio.isPlaying) {
      return;
    }
    this.pause();
  }
  @action
  resetIdle() {
    if (this.idleWatcher) {
      try {
        this.idleWatcher.stop();
        this.idleWatcher.start();
      } catch (_e) {
        // idle-js may not support stop/start cycle in some edge cases
      }
    }
  }
  @action
  async startIdleWatcher() {
    if (isTesting()) {
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const player = this;
    const timerInstance = player.timerInstance!;
    const { default: IdleJs } = await import('idle-js');
    /* eslint-disable no-undef */
    this.idleWatcher = new IdleJs({
      idle: timerInstance.idleTimeout || config.idleTimeout,
      onIdle() {
        player.maybeIdlePause();
      },
      onActive() {
        player.onWatcherActive();
      },
      onHide() {
        player.pause();
      },
      onShow() {
        player.onWatcherActive();
      },
    });
    this.idleWatcher.start();
  }
}

// DO NOT DELETE: this is how TypeScript knows how to look up your services.
declare module '@ember/service' {
  interface Registry {
    'studying-timer': StudyingTimerService;
  }
}
