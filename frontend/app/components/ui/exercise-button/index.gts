import './index.css';
import Component from '@glimmer/component';
import type { Exercise } from 'brn/schemas/exercise';
import { LinkTo } from '@ember/routing';
import { guidFor } from '@ember/object/internals';

import { t } from 'ember-intl';
import UiIconCheck from 'brn/components/ui/icon/check';

interface UiExerciseButtonSignature {
  Args: {
    title?: string | number;
    exercise: Exercise;
    isAvailable: boolean;
  };
  Element: HTMLAnchorElement;
}

export default class UiExerciseButtonComponent extends Component<UiExerciseButtonSignature> {
  get classes() {
    const items = ['focus:outline-hidden'];
    if (this.mode) {
      items.push(this.mode);
    }
    return items.join(' ');
  }
  get mode() {
    if (this.isDisabled) {
      return 'disabled';
    }
    if (this.isCompleted) {
      return 'completed';
    }
    if (this.isLocked) {
      return 'locked';
    }
    return 'active';
  }
  get isDisabled() {
    if (this.args.isAvailable === false) {
      return true;
    } else {
      return false;
    }
  }

  get isCompleted() {
    return this.args.exercise.isCompleted;
  }

  get isActive() {
    return this.mode === 'active';
  }

  get isLocked() {
    return !this.args.isAvailable;
  }

  // `title` is not shown on touch devices and screen readers announce it
  // unreliably, so the locked reason is also exposed via aria-describedby.
  reasonId = `${guidFor(this)}-reason`;

  get tooltipKey(): string {
    return this.args.isAvailable
      ? 'exercise_button.tooltip_available'
      : 'exercise_button.tooltip_locked';
  }

  get titleClasses() {
    if (this.mode === 'locked') {
      return 'c-exercise-button__title c-exercise-button__title-locked';
    }

    if (this.mode === 'disabled') {
      return 'c-exercise-button__title c-exercise-button__title-disabled';
    }
    return 'c-exercise-button__title';
  }

  <template>
    <LinkTo
      class="c-exercise-button {{this.classes}}"
      aria-disabled={{unless @isAvailable "true"}}
      aria-describedby={{if this.isLocked this.reasonId}}
      @route="group.series.subgroup.exercise"
      @model={{@exercise.id}}
      title={{t this.tooltipKey}}
      ...attributes
    >
      <div class={{this.titleClasses}}>
        {{@title}}
      </div>
      <div class="c-exercise-button__check-container">
        <UiIconCheck
          @isCompleted={{this.isCompleted}}
          @isLocked={{this.isLocked}}
          @isDisabled={{this.isDisabled}}
          @isActive={{this.isActive}}
        />
      </div>
      {{#if this.isLocked}}
        {{! aria-hidden keeps it out of the link's name; aria-describedby
            still reads hidden elements. }}
        <span
          id={{this.reasonId}}
          data-test-exercise-button-locked-reason
          class="sr-only"
          aria-hidden="true"
        >
          {{t "exercise_button.tooltip_locked"}}
        </span>
      {{/if}}
    </LinkTo>
  </template>
}
