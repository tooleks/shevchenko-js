<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { composeUsageExample, type ModuleFormat } from '~/utils/usage-example';
import type { DocsStep } from '~/components/docs-steps.vue';
import type { Resource } from '~/components/resource-cards.vue';

const appConfig = useAppConfig();
const { t: $t } = useI18n();

const libraryName = appConfig.library.name;
const extensionName = appConfig.militaryExtension.name;

const npmInstallCommand = `npm install ${libraryName} ${extensionName}`;

const commonJsImport = `
const shevchenko = require('${libraryName}');
const { militaryExtension } = require('${extensionName}');

shevchenko.registerExtension(militaryExtension);
`.trim();

const esModulesImport = `
import * as shevchenko from '${libraryName}';
import { militaryExtension } from '${extensionName}';

shevchenko.registerExtension(militaryExtension);
`.trim();

const usageExample = `
const genitive = await shevchenko.inGenitive({
  gender: 'masculine',
  militaryAppointment: 'помічник гранатометника',
  militaryRank: 'солдат',
  familyName: 'Шевченко',
  givenName: 'Тарас',
  patronymicName: 'Григорович',
});

console.log(genitive); // { militaryAppointment: "помічника гранатометника", militaryRank: "солдата", familyName: "Шевченка", givenName: "Тараса", patronymicName: "Григоровича" }
`.trim();

const importFormat = ref<ModuleFormat>('commonjs');

const importCode = computed(() =>
  importFormat.value === 'es-modules' ? esModulesImport : commonJsImport,
);

const steps = computed<DocsStep[]>(() => [
  {
    id: 'installation',
    title: $t('documentation.installation'),
    description: $t('military.docs.installation.description'),
    code: npmInstallCommand,
  },
  {
    id: 'import',
    title: $t('home.docs.import'),
    tabs: [
      {
        id: 'commonjs',
        label: 'CommonJS',
        description: $t('military.docs.import.description'),
        code: commonJsImport,
      },
      {
        id: 'es-modules',
        label: 'ES Modules',
        description: $t('military.docs.import.description'),
        code: esModulesImport,
      },
    ],
    activeTabId: importFormat.value,
    onTabChange: (tabId) => (importFormat.value = tabId as ModuleFormat),
  },
  {
    id: 'usage-example',
    title: $t('documentation.usageExample'),
    description: $t('military.docs.usageExample.description'),
    code: composeUsageExample(importFormat.value, importCode.value, usageExample),
  },
]);

const resources = computed<Resource[]>(() => [
  {
    id: 'sourceCode',
    icon: 'fa-brands fa-github',
    title: $t('military.resources.sourceCode.title'),
    text: $t('military.resources.sourceCode.text'),
    to: appConfig.militaryExtension.gitHubUrl,
    isExternal: true,
  },
  {
    id: 'library',
    icon: 'fa-solid fa-signature',
    title: $t('military.resources.library.title'),
    text: $t('military.resources.library.text'),
    to: { name: 'index' },
    isExternal: false,
  },
]);
</script>

<template>
  <section id="documentation" class="site-section site-section-muted">
    <div class="container">
      <SectionHeading :title="$t('documentation')" :subtitle="$t('military.docs.subtitle')" />
      <DocsSteps :steps="steps" />
      <ResourceCards :resources="resources" />
    </div>
  </section>
</template>
