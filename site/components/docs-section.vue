<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAbsoluteUrl } from '~/composables/absolute-url';
import { composeUsageExample, type ModuleFormat } from '~/utils/usage-example';
import type { CodeTab } from '~/components/code-tabs.vue';
import type { DocsStep } from '~/components/docs-steps.vue';
import type { Resource } from '~/components/resource-cards.vue';

const appConfig = useAppConfig();
const { t: $t } = useI18n();
const { getAbsoluteUrl } = useAbsoluteUrl();

const apiSpecUrl = computed(() => getAbsoluteUrl(appConfig.library.apiSpecPath));

const npmInstallCommand = `npm install ${appConfig.library.name}`;

const importCodes: Record<ModuleFormat, string> = {
  'commonjs': `const shevchenko = require('${appConfig.library.name}');`,
  'es-modules': `import * as shevchenko from '${appConfig.library.name}';`,
  'browser': `\x3Cscript type="text/javascript" src="${appConfig.library.umdBundlePath}">\x3C/script>`,
};

const importFormat = ref<ModuleFormat>('commonjs');

const importTabs = computed<CodeTab[]>(() => [
  {
    id: 'commonjs',
    label: 'CommonJS',
    description: $t('home.docs.import.commonJs'),
    code: importCodes.commonjs,
    language: 'javascript',
  },
  {
    id: 'es-modules',
    label: 'ES Modules',
    description: $t('home.docs.import.esModules'),
    code: importCodes['es-modules'],
    language: 'javascript',
  },
  {
    id: 'browser',
    label: $t('browser'),
    description: $t('home.docs.import.browser', { var: appConfig.library.name }),
    code: importCodes.browser,
    language: 'html',
  },
]);

const declensionExample = `
const name = {
  givenName: 'Тарас',
  patronymicName: 'Григорович',
  familyName: 'Шевченко'
};

const vocative = await shevchenko.inVocative({ ...name, gender: 'masculine' });

console.log(vocative); // { givenName: "Тарасе", patronymicName: "Григоровичу", familyName: "Шевченку" }
`;

const genderDetectionExample = `
const name = {
  givenName: 'Лариса',
  patronymicName: 'Петрівна',
  familyName: 'Косач-Квітка'
};

const gender = await shevchenko.detectGender(name); // "feminine"
if (gender == null) {
  throw new Error('Failed to detect grammatical gender.');
}

const vocative = await shevchenko.inVocative({ ...name, gender });

console.log(vocative); // { givenName: "Ларисо", patronymicName: "Петрівно", familyName: "Косач-Квітко" }
`;

function composeExample(body: string): string {
  return composeUsageExample(importFormat.value, importCodes[importFormat.value], body.trim());
}

const exampleLanguage = computed(() => (importFormat.value === 'browser' ? 'html' : 'javascript'));

const exampleTabs = computed<CodeTab[]>(() => [
  {
    id: 'declension-example',
    label: $t('home.docs.declensionExample'),
    description: $t('home.docs.declensionExample.description'),
    code: composeExample(declensionExample),
    language: exampleLanguage.value,
  },
  {
    id: 'gender-detection-example',
    label: $t('home.docs.genderDetectionExample'),
    description: $t('home.docs.genderDetectionExample.description'),
    code: composeExample(genderDetectionExample),
    language: exampleLanguage.value,
  },
]);

const steps = computed<DocsStep[]>(() => [
  {
    id: 'installation',
    title: $t('documentation.installation'),
    description: $t('home.docs.installation.description'),
    code: npmInstallCommand,
  },
  {
    id: 'import',
    title: $t('home.docs.import'),
    tabs: importTabs.value,
    activeTabId: importFormat.value,
    onTabChange: (tabId) => (importFormat.value = tabId as ModuleFormat),
  },
  { id: 'usage-example', title: $t('documentation.usageExample'), tabs: exampleTabs.value },
]);

const resources = computed<Resource[]>(() => [
  {
    id: 'apiSpec',
    icon: 'fa-solid fa-book-open',
    title: $t('documentation.apiSpec'),
    text: $t('home.resources.apiSpec.text'),
    to: apiSpecUrl.value,
    isExternal: true,
  },
  {
    id: 'sourceCode',
    icon: 'fa-brands fa-github',
    title: $t('home.resources.sourceCode.title'),
    text: $t('home.resources.sourceCode.text'),
    to: appConfig.library.gitHubUrl,
    isExternal: true,
  },
  {
    id: 'httpApi',
    icon: 'fa-brands fa-docker',
    title: $t('home.resources.httpApi.title'),
    text: $t('home.resources.httpApi.text'),
    to: appConfig.library.dockerHubUrl,
    isExternal: true,
  },
  {
    id: 'military',
    icon: 'fa-solid fa-shield-halved',
    title: $t('home.resources.military.title'),
    text: $t('home.resources.military.text'),
    to: { name: 'military' },
    isExternal: false,
    badge: $t('beta'),
  },
]);
</script>

<template>
  <section id="documentation" class="site-section site-section-muted">
    <div class="container">
      <SectionHeading :title="$t('documentation')" :subtitle="$t('home.docs.subtitle')" />
      <DocsSteps :steps="steps" />
      <ResourceCards :resources="resources" />
    </div>
  </section>
</template>
