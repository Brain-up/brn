import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { service } from '@ember/service';
import { on } from '@ember/modifier';
import { t } from 'ember-intl';
import { eq } from 'ember-truth-helpers';
import UiHelp from 'brn/components/ui/help';
import UiInstructionsDialog from 'brn/components/ui/instructions-dialog';
import type StudyingTimerService from 'brn/services/studying-timer';

interface InstructionsTriggerSignature {
  Args: {
    /**
     * `header` — for the purple app header: icon only, plus the text
     * label from `2xl` up (below that the label is screen-reader only —
     * the header has no room for it next to the nav links).
     * `icon` — round icon-only button (used inside an exercise).
     */
    variant: 'header' | 'icon';
    /** Translation key for the trigger's label / accessible name. */
    labelKey: string;
    /** Translation key for the dialog title. */
    titleKey: string;
    /**
     * Pause the training timer (and with it the task audio) while the
     * dialog is open. On close it resumes only if it was running before.
     */
    pauseTraining?: boolean;
  };
  Blocks: {
    default: [];
  };
  Element: HTMLButtonElement;
}

export default class InstructionsTriggerComponent extends Component<InstructionsTriggerSignature> {
  @service('studying-timer') declare studyingTimer: StudyingTimerService;

  @tracked isOpen = false;
  triggerElement: HTMLButtonElement | null = null;
  pausedByUs = false;
  heldByUs = false;

  @action
  open(event: Event) {
    this.triggerElement = event.currentTarget as HTMLButtonElement;
    if (this.args.pauseTraining) {
      // Hold the pause against the idle watcher's resume paths (mouse
      // movement or a shown tab would otherwise resume the timer behind the
      // still-open dialog). task-player stops the audio
      // (onPauseStateChanged) and its step loops wait (waitWhilePaused)
      // while the timer is paused.
      this.studyingTimer.beginHold();
      this.heldByUs = true;
      if (!this.studyingTimer.isPaused) {
        this.studyingTimer.pause();
        this.pausedByUs = true;
      }
    }
    this.isOpen = true;
  }

  @action
  close() {
    this.isOpen = false;
    this.endHoldIfHeld();
    this.resumeIfPausedByUs();
    // Restore focus to the trigger so keyboard users return to where they
    // were before the dialog opened.
    this.triggerElement?.focus();
  }

  endHoldIfHeld() {
    if (this.heldByUs) {
      this.heldByUs = false;
      this.studyingTimer.endHold();
    }
  }

  resumeIfPausedByUs() {
    if (this.pausedByUs) {
      this.pausedByUs = false;
      this.studyingTimer.resume();
    }
  }

  willDestroy(): void {
    super.willDestroy();
    this.endHoldIfHeld();
    this.resumeIfPausedByUs();
  }

  <template>
    {{#if (eq @variant "header")}}
      <button
        data-test-instructions-trigger
        type="button"
        aria-haspopup="dialog"
        class="btn-press inline-flex items-center justify-center shrink-0 gap-1.5 min-h-[44px] min-w-[44px] 2xl:px-3 py-2 text-white bg-white/10 hover:bg-white/20 rounded-full text-xs sm:text-sm font-semibold tracking-wider uppercase whitespace-nowrap"
        {{on "click" this.open}}
        ...attributes
      >
        <UiHelp @color="#ffffff" class="w-5 h-5 shrink-0" aria-hidden="true" />
        <span data-test-instructions-trigger-label class="sr-only 2xl:not-sr-only">
          {{t @labelKey}}
        </span>
      </button>
    {{else}}
      <button
        data-test-instructions-trigger
        type="button"
        aria-haspopup="dialog"
        aria-label={{t @labelKey}}
        class="btn-press inline-flex items-center justify-center shrink-0 min-h-[44px] min-w-[44px] rounded-full bg-white hover:bg-gray-100 shadow"
        {{on "click" this.open}}
        ...attributes
      >
        <UiHelp class="w-6 h-6" aria-hidden="true" />
      </button>
    {{/if}}
    {{#if this.isOpen}}
      <UiInstructionsDialog @titleKey={{@titleKey}} @onClose={{this.close}}>
        {{yield}}
      </UiInstructionsDialog>
    {{/if}}
  </template>
}
