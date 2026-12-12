import { module, test } from 'qunit';
import { setupIntl } from 'ember-intl/test-support';
import { setupRenderingTest } from 'ember-qunit';
import { render } from '@ember/test-helpers';
import InstructionsContent from 'brn/components/instructions-content';

module('Integration | Component | instructions-content', function (hooks) {
  setupRenderingTest(hooks);
  setupIntl(hooks, 'en-us');

  test('renders the intro and the four steps', async function (assert) {
    await render(<template><InstructionsContent /></template>);

    assert.dom('[data-test-instructions-intro]').hasText('t:instructions.intro');
    assert.dom('[data-test-instructions-content] ol > li').exists({ count: 4 });
    for (const step of ['step_1', 'step_2', 'step_3', 'step_4']) {
      assert
        .dom('[data-test-instructions-content]')
        .includesText(`t:instructions.${step}.heading`);
      assert
        .dom('[data-test-instructions-content]')
        .includesText(`t:instructions.${step}.body`);
    }
  });
});
