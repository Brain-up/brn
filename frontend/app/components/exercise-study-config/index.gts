import Component from '@glimmer/component';
import { service } from '@ember/service';
import StudyConfigService from 'brn/services/study-config';
import UserDataService, { AUDIO_PLAYBACK_RATES } from 'brn/services/user-data';
import type IntlService from 'ember-intl/services/intl';
import { action } from '@ember/object';
import { on } from '@ember/modifier';
import { eq } from 'ember-truth-helpers';
import { t } from 'ember-intl';
import FaIcon from '@fortawesome/ember-fontawesome/components/fa-icon';

export default class ExerciseStudyConfigComponent extends Component {
  @service('study-config') studyConfig!: StudyConfigService;
  @service('user-data') userData!: UserDataService;
  @service('intl') intl!: IntlService;

  get playbackRate() {
    return this.userData.audioPlaybackRate;
  }

  get rateOptions() {
    // Localized label ("0,75×" in ru-ru); the option value stays machine-readable.
    return AUDIO_PLAYBACK_RATES.map((rate) => {
      const formatted = `${this.intl.formatNumber(rate, {})}×`;
      return {
        rate,
        label:
          rate === 1
            ? this.intl.t('study_config.speech_rate_normal', { rate: formatted })
            : formatted,
      };
    });
  }

  @action
  onPlaybackRateChange(e: Event & { target: HTMLSelectElement }) {
    this.userData.setAudioPlaybackRate(Number.parseFloat(e.target.value));
  }

  <template>
    {{#if this.studyConfig.showImageToggler}}
      <div class="mt-2 mb-2 ml-2 mr-2">
        <button
          data-test-toggle-image-visibility
          type="button"
          class="btn-press hover:bg-blue-700 hover:text-white focus:ring-4 focus:outline-none focus:ring-blue-300 dark:border-blue-500 dark:text-blue-500 dark:hover:text-white dark:focus:ring-blue-800 inline-flex items-center mt-2 text-sm font-medium text-center text-blue-700 border border-blue-700 rounded-full"
          {{on "click" this.studyConfig.toggleImageVisibility}}
        >

          <FaIcon
            {{! template-lint-disable no-inline-styles }}
            style="width:24px;height:24px;padding:4px"
            @icon={{if this.studyConfig.showImages "align-justify" "image"}}
          />
        </button>
      </div>
    {{/if}}

    {{#if this.studyConfig.allowSpeechRate}}
      <div class="mt-2 mb-2 ml-2 mr-2 flex items-center gap-2">
        <label
          data-test-speech-rate-label
          for="exercise-speech-rate"
          class="flex items-center gap-1 text-sm font-medium text-gray-700"
        >
          <FaIcon
            aria-hidden="true"
            class="w-4 h-4 text-blue-700"
            @icon="gauge-high"
          />
          {{! Screen-reader only on small screens to keep the header compact. }}
          <span class="sr-only md:not-sr-only">{{t "study_config.speech_rate"}}</span>
        </label>
        <select
          data-test-speech-rate
          id="exercise-speech-rate"
          class="focus:ring-blue-300 focus:border-blue-500 min-h-[44px] py-2 pl-3 pr-8 text-sm text-blue-700 bg-white border border-blue-700 rounded-full cursor-pointer"
          {{on "change" this.onPlaybackRateChange}}
        >
          {{#each this.rateOptions as |rateOption|}}
            <option
              value={{rateOption.rate}}
              selected={{eq this.playbackRate rateOption.rate}}
            >
              {{rateOption.label}}
            </option>
          {{/each}}
        </select>
      </div>
    {{/if}}
  </template>
}
