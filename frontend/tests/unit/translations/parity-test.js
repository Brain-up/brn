import { module, test } from 'qunit';
import enUs from 'virtual:ember-intl/translations/en-us';
import ruRu from 'virtual:ember-intl/translations/ru-ru';

// Rendering tests only see `t:<key>` placeholders, so a typo in a key or a
// key missing in one locale would go unnoticed. This checks the translation
// files themselves.

function flatten(obj, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') {
      flatten(value, path, out);
    } else {
      out[path] = value;
    }
  }
  return out;
}

const en = flatten(enUs);
const ru = flatten(ruRu);

// Keys referenced by the instructions / exercise help UI.
const HELP_GROUPS = ['pictures', 'sequence', 'matrix', 'signals', 'prosody', 'generic'];
const REQUIRED_KEYS = [
  'instructions.trigger_label',
  'instructions.title',
  'instructions.intro',
  ...['step_1', 'step_2', 'step_3', 'step_4'].flatMap((step) => [
    `instructions.${step}.heading`,
    `instructions.${step}.body`,
  ]),
  'instructions.close',
  'exercise_help.trigger_aria',
  'exercise_help.title',
  'exercise_help.start',
  ...HELP_GROUPS.map((group) => `exercise_help.solve.${group}`),
  'exercise_help.retry',
  'exercise_help.next_tasks.full',
  'exercise_help.next_tasks.solve_only',
  'exercise_button.tooltip_available',
  'exercise_button.tooltip_locked',
];

module('Unit | Translations | parity', function () {
  test('en-us and ru-ru define the same keys', function (assert) {
    const enKeys = Object.keys(en);
    const ruKeys = Object.keys(ru);
    assert.ok(enKeys.length > 0, 'en-us translations loaded');
    assert.deepEqual(
      enKeys.filter((k) => !(k in ru)),
      [],
      'no keys missing from ru-ru',
    );
    assert.deepEqual(
      ruKeys.filter((k) => !(k in en)),
      [],
      'no keys missing from en-us',
    );
  });

  test('every instructions / exercise help key exists and is non-empty in both locales', function (assert) {
    for (const key of REQUIRED_KEYS) {
      assert.ok(
        typeof en[key] === 'string' && en[key].trim().length > 0,
        `en-us: ${key}`,
      );
      assert.ok(
        typeof ru[key] === 'string' && ru[key].trim().length > 0,
        `ru-ru: ${key}`,
      );
    }
  });
});
