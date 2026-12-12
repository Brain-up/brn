import Service, { service } from '@ember/service';
import Session from 'ember-simple-auth/services/session';
import Router from '@ember/routing/router-service';
import NetworkService, { UserDTO } from 'brn/services/network';
import IntlService from 'ember-intl/services/intl';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

// Selectable speech-playback multipliers, slowest → fastest, relative to the
// speed the audio arrives at. 1 leaves it unchanged.
// The backend already adapts TTS speed per user (0.8–1.2×, see
// UserAnalyticsServiceImpl.setSpeedForUser: slow 0.8, normal 1, fast 1.2)
// and the client cannot see which speed it chose, so the range stays narrow:
// the combined speed then stays within roughly 0.6–1.5×
// (0.75 × 0.8 = 0.6, 1.25 × 1.2 = 1.5).
export const AUDIO_PLAYBACK_RATES = [0.75, 1, 1.25] as const;
const DEFAULT_AUDIO_PLAYBACK_RATE = 1;
const PLAYBACK_RATE_STORAGE_KEY = 'brn-audio-playback-rate';

function isValidPlaybackRate(rate: number): boolean {
  return AUDIO_PLAYBACK_RATES.includes(
    rate as (typeof AUDIO_PLAYBACK_RATES)[number],
  );
}

function readStoredPlaybackRate(key: string): number {
  let stored = '';
  try {
    stored = localStorage.getItem(key) ?? '';
  } catch (_e) {
    // Storage can be blocked (lockdown / webview modes); use the default.
  }
  const raw = Number.parseFloat(stored);
  return isValidPlaybackRate(raw) ? raw : DEFAULT_AUDIO_PLAYBACK_RATE;
}

export default class UserDataService extends Service {
  @service('session') session!: Session;
  @service('router') router!: Router;
  @service('network') network!: NetworkService;
  @service('intl') intl!: IntlService;

  @tracked
  userModel!: UserDTO | undefined;

  @tracked roles: string[] = [];

  get isSpecialist(): boolean {
    return this.roles.some((r) => r === 'SPECIALIST' || r === 'ROLE_SPECIALIST');
  }

  get isAdmin(): boolean {
    return this.roles.some((r) => r === 'ADMIN' || r === 'ROLE_ADMIN');
  }

  get userAvatar(): string {
    return this.userModel?.avatar || '1';
  }

  get avatarUrl() {
    return `/pictures/avatars/avatar ${this.userAvatar}.png`;
  }

  @tracked selectedLocale: string | null = null;

  get user() {
    return this.session?.data?.user;
  }

  get activeLocale() {
    return this.selectedLocale || this.intl.primaryLocale;
  }

  get activeLocaleShort() {
    return this.activeLocale.split('-')[0];
  }

  shouldUpdateRoute() {
    const prefix = this.router.currentRouteName?.split('.')[0];

    return prefix === 'groups' || prefix === 'group';
  }

  // Per user, like gamification / audiometry history, so a shared device does
  // not carry one user's speed over to the next.
  get playbackRateStorageKey(): string {
    const userId = this.session?.data?.authenticated?.user?.uid;
    return userId
      ? `${PLAYBACK_RATE_STORAGE_KEY}:${userId}`
      : PLAYBACK_RATE_STORAGE_KEY;
  }

  // The last rate set in this session. Kept in memory as well so the choice
  // still applies when storage is unavailable, and keyed so it is ignored
  // once a different user signs in.
  @tracked private lastSetPlaybackRate: { key: string; rate: number } | null =
    null;

  get audioPlaybackRate(): number {
    const key = this.playbackRateStorageKey;
    if (this.lastSetPlaybackRate?.key === key) {
      return this.lastSetPlaybackRate.rate;
    }
    return readStoredPlaybackRate(key);
  }

  @action setAudioPlaybackRate(rate: number) {
    if (!isValidPlaybackRate(rate)) {
      console.error(`audioPlaybackRate: ignoring unsupported rate ${rate}`);
      return;
    }
    const key = this.playbackRateStorageKey;
    this.lastSetPlaybackRate = { key, rate };
    try {
      localStorage.setItem(key, String(rate));
    } catch (_e) {
      // Not persisted; still applies for this session.
    }
  }

  @action setLocale(localeName: string) {
    const name = localeName === 'ru' ? 'ru-ru' : 'en-us';
    this.intl.setLocale([name]);
    this.selectedLocale = name;
    localStorage.setItem('locale', name);

    if (this.shouldUpdateRoute()) {
      this.router.transitionTo('groups', { queryParams: { locale: name } });
    }
  }
}

// DO NOT DELETE: this is how TypeScript knows how to look up your services.
declare module '@ember/service' {
  // eslint-disable-next-line no-unused-vars
  interface Registry {
    'user-data': UserDataService;
  }
}
