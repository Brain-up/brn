import { module, test } from 'qunit';
import { setupIntl } from 'ember-intl/test-support';
import { setupRenderingTest } from 'ember-qunit';
import { render, click } from '@ember/test-helpers';
import {
  authenticateSession,
  invalidateSession,
} from 'ember-simple-auth/test-support';
import Header from 'brn/components/header';

module('Integration | Component | header', function (hooks) {
  setupRenderingTest(hooks);
  setupIntl(hooks, 'en-us');

  test('it renders', async function (assert) {
    this.owner.setupRouter();
    await authenticateSession();
    await render(<template><Header /></template>);

    assert
      .dom('[data-test-group-link]')
      .hasAttribute('href', /^\/groups\?locale=(?:en-us|ru-ru)$/);
    assert.dom('[data-test-logo]').hasAttribute('href', '/');
  });

  test('it renders the instructions trigger with an accessible name', async function (assert) {
    this.owner.setupRouter();
    await authenticateSession();
    await render(<template><Header /></template>);

    const trigger = '[data-test-instructions-trigger]';
    assert.dom(trigger).exists();
    // Icon-only on most widths: the label stays in the accessibility tree.
    assert.dom(trigger).hasText('t:instructions.trigger_label');
    assert.dom(`${trigger} [data-test-instructions-trigger-label]`).hasClass('sr-only');

    await click(trigger);
    assert
      .dom('[data-test-instructions-dialog-title]')
      .hasText('t:instructions.title');
    assert.dom('[data-test-instructions-dialog] [data-test-instructions-content]').exists();
  });

  test('it does not render group link if user is not authorized', async function (assert) {
    this.owner.setupRouter();
    await invalidateSession();
    await render(<template><Header /></template>);

    assert.dom('[data-test-group-link]').doesNotExist();
    assert.dom('[data-test-logo]').hasAttribute('href', '/');
  });
});
