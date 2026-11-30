import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import DocsSection from '~/components/docs-section.vue';
import MilitaryDocsSection from '~/components/military/docs-section.vue';

type Wrapper = Awaited<ReturnType<typeof mountSuspended<typeof DocsSection>>>;

function getUsageExamples(wrapper: Wrapper): string[] {
  return wrapper.findAll('#usage-example code').map((code) => code.text());
}

async function selectImport(wrapper: Wrapper, label: string) {
  const button = wrapper
    .findAll('#import button.segmented-option')
    .find((option) => option.text() === label);
  await button!.trigger('click');
}

describe('docs section', () => {
  it('uses require in the usage examples by default', async () => {
    const wrapper = await mountSuspended(DocsSection);
    const examples = getUsageExamples(wrapper);

    expect(examples).toHaveLength(2);
    for (const example of examples) {
      expect(example.startsWith("const shevchenko = require('shevchenko');")).toBe(true);
      expect(example).toContain('async function main()');
    }
  });

  it('uses import in the usage examples after ES Modules is selected', async () => {
    const wrapper = await mountSuspended(DocsSection);

    await selectImport(wrapper, 'ES Modules');

    for (const example of getUsageExamples(wrapper)) {
      expect(example.startsWith("import * as shevchenko from 'shevchenko';")).toBe(true);
      expect(example).toContain('async function main()');
    }
  });

  it('uses the bundle script in the usage examples after the browser is selected', async () => {
    const wrapper = await mountSuspended(DocsSection);

    await selectImport(wrapper, 'Браузер');

    for (const example of getUsageExamples(wrapper)) {
      expect(example).toMatch(/^<script type="text\/javascript" src="[^"]+"><\/script>\n/);
      expect(example).toContain('<script type="text/javascript">\n  async function main()');
    }
  });
});

describe('military docs section', () => {
  it('uses the selected import in the usage example', async () => {
    const wrapper = await mountSuspended(MilitaryDocsSection);

    expect(getUsageExamples(wrapper)[0]).toContain("require('shevchenko-ext-military')");

    await selectImport(wrapper, 'ES Modules');

    const [example] = getUsageExamples(wrapper);
    expect(example).toContain("import { militaryExtension } from 'shevchenko-ext-military';");
    expect(example).toContain('async function main()');
  });
});
