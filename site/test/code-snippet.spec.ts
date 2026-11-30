import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import CodeSnippet from '~/components/code-snippet.vue';

const scriptCode = [
  '<script type="text/javascript">',
  '  const shevchenko = window.shevchenko;',
  '</script>',
].join('\n');

describe('code snippet', () => {
  it('highlights the inline script of an HTML snippet as JavaScript', async () => {
    const wrapper = await mountSuspended(CodeSnippet, {
      props: { code: scriptCode, language: 'html' },
    });
    const code = wrapper.get('code');

    expect(code.classes()).toContain('hljs');
    expect(code.find('.hljs-tag').exists()).toBe(true);
    expect(code.get('.language-javascript .hljs-keyword').text()).toBe('const');
  });

  it('highlights the new code after the code changes', async () => {
    const wrapper = await mountSuspended(CodeSnippet, {
      props: { code: 'const a = 1;', language: 'javascript' },
    });

    await wrapper.setProps({ code: 'let b = 2;' });

    const code = wrapper.get('code');
    expect(code.text()).toBe('let b = 2;');
    expect(code.classes()).toContain('hljs');
    expect(code.get('.hljs-keyword').text()).toBe('let');
  });

  it('highlights the code again after only the language changes', async () => {
    const wrapper = await mountSuspended(CodeSnippet, {
      props: { code: scriptCode, language: 'javascript' },
    });

    await wrapper.setProps({ language: 'html' });

    const code = wrapper.get('code');
    expect(code.classes()).toEqual(expect.arrayContaining(['hljs', 'language-html']));
    expect(code.get('.language-javascript .hljs-keyword').text()).toBe('const');
  });
});
