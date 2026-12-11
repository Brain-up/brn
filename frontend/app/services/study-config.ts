import Service from '@ember/service';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { tracked } from '@glimmer/tracking';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { action } from '@ember/object';
import { getOwner } from '@ember/application';
import type { TaskBase as Task } from 'brn/schemas/task';
import { ExerciseMechanism } from 'brn/utils/exercise-types';

export default class StudyConfigService extends Service {
    @tracked
    _showImages = true;

    get task(): Task | undefined {
      return (getOwner(this)!.lookup('controller:group.series.subgroup.exercise.task') as { model?: Task } | undefined)?.model;
    }

    get allowImagesInTask() {
      return this.task?.shouldBeWithPictures ?? false;
    }

    get showImageToggler() {
      return this.allowImagesInTask;
    }

    // Speech speed is offered (and applied) only where the audio is spoken
    // words; phoneme pairs, prosody, sounds and signals keep their timing.
    get allowSpeechRate(): boolean {
      const mechanism = this.task?.exerciseMechanism;
      return (
        mechanism === ExerciseMechanism.WORDS ||
        mechanism === ExerciseMechanism.MATRIX
      );
    }

    get showImages() {
      return this._showImages && this.allowImagesInTask;
    }

    @action
    toggleImageVisibility() {
      this._showImages = !this._showImages;
    }
}


// DO NOT DELETE: this is how TypeScript knows how to look up your services.
declare module '@ember/service' {
    interface Registry {
      'study-config': StudyConfigService;
    }
  }
  