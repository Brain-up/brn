import Component from '@glimmer/component';
import { t } from 'ember-intl';
import { ExerciseMechanism } from 'brn/utils/exercise-types';

/**
 * Which help text an exercise gets, keyed by `exercise.exerciseMechanism`
 * (the same value task-player uses to pick its player component).
 *
 * - `pictures` — WORDS (task-player/single-simple-words), PHONEME_PAIRS,
 *   ENVIRONMENTAL_SOUNDS: hear a word or sound, tap the matching card.
 * - `sequence` — AUDITORY_SEQUENCE: tap the cards in the order heard.
 * - `matrix`   — MATRIX (task-player/words-sequences): build the phrase by
 *   picking one word per column.
 * - `signals`  — SIGNALS (task-player/signal): tone buttons, no pictures.
 * - `prosody`  — PROSODY: the same phrase with different intonation.
 * - `generic`  — anything else / not loaded yet.
 */
export type ExerciseHelpGroup =
  | 'pictures'
  | 'sequence'
  | 'matrix'
  | 'signals'
  | 'prosody'
  | 'generic';

export function exerciseHelpGroup(mechanism?: string | null): ExerciseHelpGroup {
  switch (mechanism) {
    case ExerciseMechanism.WORDS:
    case ExerciseMechanism.PHONEME_PAIRS:
    case ExerciseMechanism.ENVIRONMENTAL_SOUNDS:
      return 'pictures';
    case ExerciseMechanism.AUDITORY_SEQUENCE:
      return 'sequence';
    case ExerciseMechanism.MATRIX:
      return 'matrix';
    case ExerciseMechanism.SIGNALS:
      return 'signals';
    case ExerciseMechanism.PROSODY:
      return 'prosody';
    default:
      return 'generic';
  }
}

interface ExerciseHelpSignature {
  Args: {
    mechanism?: string | null;
  };
  Element: HTMLDivElement;
}

export default class ExerciseHelpComponent extends Component<ExerciseHelpSignature> {
  get group(): ExerciseHelpGroup {
    return exerciseHelpGroup(this.args.mechanism);
  }

  get solveKey(): string {
    return `exercise_help.solve.${this.group}`;
  }

  /**
   * task-player re-runs Listen → Interact on every new task except for
   * MATRIX and SIGNALS, which stay on Solve (see `onTaskChanged`).
   */
  get nextTasksKey(): string | null {
    if (this.group === 'generic') {
      return null;
    }
    return this.group === 'matrix' || this.group === 'signals'
      ? 'exercise_help.next_tasks.solve_only'
      : 'exercise_help.next_tasks.full';
  }

  <template>
    <div data-test-exercise-help data-test-exercise-help-group={{this.group}} ...attributes>
      <p class="mb-3">{{t "exercise_help.start" htmlSafe=true}}</p>
      <p data-test-exercise-help-solve class="mb-3">
        {{t this.solveKey htmlSafe=true}}
      </p>
      <p class="mb-3">{{t "exercise_help.retry" htmlSafe=true}}</p>
      {{#if this.nextTasksKey}}
        <p data-test-exercise-help-next-tasks>
          {{t this.nextTasksKey htmlSafe=true}}
        </p>
      {{/if}}
    </div>
  </template>
}
