import type { TOC } from '@ember/component/template-only';
import RouteTemplate from 'ember-route-template';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { t } from 'ember-intl';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { eq } from 'ember-truth-helpers';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { and, not } from 'ember-truth-helpers';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import didInsert from '@ember/render-modifiers/modifiers/did-insert';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import willDestroy from '@ember/render-modifiers/modifiers/will-destroy';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { LinkTo } from '@ember/routing';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import ModalDialog from 'ember-modal-dialog/components/modal-dialog';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import InstructionsTrigger from 'brn/components/instructions-trigger';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import ExerciseHelp from 'brn/components/exercise-help';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import AnswerCorrectnessWidget from 'brn/components/answer-correctness-widget';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import ExerciseStats from 'brn/components/exercise-stats';
import type GroupSeriesSubgroupExerciseController from 'brn/controllers/group/series/subgroup/exercise';
import type { Exercise } from 'brn/schemas/exercise';

interface Signature {
  Args: {
    model: Exercise;
    controller: GroupSeriesSubgroupExerciseController & { target: { currentRouteName: string } };
  };
}

const tpl: TOC<Signature> = <template>
    <ModalDialog
      @overlayClass="z-50 fixed inset-0 bg-blue-400 flex overflow-hidden"
      @containerClass="w-full flex bg-white sm:p-2 p-2 rounded-lg text-2xl justify-center overflow-hidden"
    >
      <div
        class="series-page--canvas flex flex-col flex-grow max-w-screen-xl min-h-0"
        {{didInsert @controller.disableBodyScroll}}
        {{willDestroy @controller.enableBodyScroll}}
        {{didInsert @controller.startStatsTracking @model}}
        {{willDestroy @controller.stopStatsTracking @model}}
      >
        <div class="fixed" id="modal-close-button">
          <LinkTo @route="group.series.subgroup" title={{t "navigation.come_back"}}>
            <svg
              width="32"
              height="32"
              viewBox="0 0 32 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M23 23L9 9"
                stroke="black"
                stroke-linecap="round"
                stroke-linejoin="round"
              ></path>
              <path
                d="M23 9L9 23"
                stroke="black"
                stroke-linecap="round"
                stroke-linejoin="round"
              ></path>
            </svg>
          </LinkTo>
        </div>
        {{#if
          (eq @controller.target.currentRouteName "group.series.subgroup.exercise.task")
        }}
          <div class="flex items-center justify-between">
            {{! Help sits on the left so it never covers the close × or the
                timer/config controls on the right. }}
            <div class="sm:w-32 shrink-0 w-11 flex items-center">
              <InstructionsTrigger
                @variant="icon"
                @labelKey="exercise_help.trigger_aria"
                @titleKey="exercise_help.title"
                @pauseTraining={{true}}
                data-test-exercise-help-trigger
              >
                <ExerciseHelp @mechanism={{@model.exerciseMechanism}} />
              </InstructionsTrigger>
            </div>
            <div class="sm:mr-4 flex-1 min-w-0 mr-2" id="progress-slot"></div>
            <div class="shrink-0" id="exercise-config-slot"></div>
            <div class="shrink-0" id="exercise-timer-slot"></div>
          </div>
        {{/if}}
        <div class="exercise-container relative">
          {{#if
            (and
              @controller.exerciseIsCompletedInCurrentCycle (not @controller.showExerciseStats)
            )
          }}
            <AnswerCorrectnessWidget
              @isCorrect={{true}}
              {{didInsert @controller.greedOnCompletedExercise}}
            />
          {{else if @controller.showExerciseStats}}
            <ExerciseStats
              @stats={{@controller.modelStats}}
              @onComplete={{@controller.afterCompleted}}
            />
          {{else}}
            {{outlet}}
          {{/if}}
        </div>
      </div>
    </ModalDialog>
  </template>;

export default RouteTemplate(tpl);
