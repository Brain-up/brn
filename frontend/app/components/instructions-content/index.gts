import type { TOC } from '@ember/component/template-only';
import { t } from 'ember-intl';

// General "how to practice on the site" text, opened from the app header.
const InstructionsContent: TOC<{ Element: HTMLDivElement }> = <template>
  <div data-test-instructions-content ...attributes>
    <p data-test-instructions-intro class="mb-4">
      {{t "instructions.intro"}}
    </p>
    <ol class="space-y-5">
      <li>
        <h3 class="font-semibold text-gray-800 mb-1">
          {{t "instructions.step_1.heading"}}
        </h3>
        <p>{{t "instructions.step_1.body" htmlSafe=true}}</p>
      </li>
      <li>
        <h3 class="font-semibold text-gray-800 mb-1">
          {{t "instructions.step_2.heading"}}
        </h3>
        <p>{{t "instructions.step_2.body" htmlSafe=true}}</p>
      </li>
      <li>
        <h3 class="font-semibold text-gray-800 mb-1">
          {{t "instructions.step_3.heading"}}
        </h3>
        <p>{{t "instructions.step_3.body" htmlSafe=true}}</p>
      </li>
      <li>
        <h3 class="font-semibold text-gray-800 mb-1">
          {{t "instructions.step_4.heading"}}
        </h3>
        <p>{{t "instructions.step_4.body" htmlSafe=true}}</p>
      </li>
    </ol>
  </div>
</template>;

export default InstructionsContent;
