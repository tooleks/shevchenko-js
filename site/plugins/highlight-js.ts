import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import xml from 'highlight.js/lib/languages/xml';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('xml', xml);

export type HighlightJsOptions = {
  code: string;
  language?: string;
};

function highlight(element: HTMLElement, { code, language }: HighlightJsOptions) {
  element.querySelectorAll('code').forEach((target) => {
    target.textContent = code;
    target.className = language ? `language-${language}` : '';
    delete target.dataset.highlighted;
    hljs.highlightElement(target);
  });
}

export default defineNuxtPlugin(({ vueApp }) => {
  vueApp.directive<HTMLElement, HighlightJsOptions>('highlight-js', {
    beforeMount(element, binding) {
      if (import.meta.client) {
        highlight(element, binding.value);
      }
    },
    updated(element, { value, oldValue }) {
      const isChanged = value.code !== oldValue?.code || value.language !== oldValue?.language;
      if (import.meta.client && isChanged) {
        highlight(element, value);
      }
    },
  });
});
