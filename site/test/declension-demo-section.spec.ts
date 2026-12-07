import { mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import DeclensionDemoSection from '~/components/declension-demo-section.vue';
import { useStatusAnnouncer } from '~/composables/announcer';

type Wrapper = Awaited<ReturnType<typeof mountSuspended<typeof DeclensionDemoSection>>>;

type AnthroponymFields = {
  familyName?: string;
  givenName?: string;
  patronymicName?: string;
};

const DEMO_RESULTS = {
  nominative: 'Шевченко Тарас Григорович',
  genitive: 'Шевченка Тараса Григоровича',
  dative: 'Шевченку Тарасу Григоровичу',
  accusative: 'Шевченка Тараса Григоровича',
  instrumental: 'Шевченком Тарасом Григоровичем',
  locative: 'Шевченкові Тарасові Григоровичу',
  vocative: 'Шевченку Тарасе Григоровичу',
};

const LARYSA_KOSACH: AnthroponymFields = {
  familyName: 'Косач-Квітка',
  givenName: 'Лариса',
  patronymicName: 'Петрівна',
};

let scrollIntoView: MockInstance<Element['scrollIntoView']>;

beforeEach(() => {
  scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function getResult(wrapper: Wrapper, grammaticalCase: string): string {
  return wrapper.get(`[data-grammatical-case="${grammaticalCase}"] .case-value`).text();
}

async function fillForm(wrapper: Wrapper, fields: AnthroponymFields): Promise<void> {
  await wrapper.get('#family-name').setValue(fields.familyName ?? '');
  await wrapper.get('#given-name').setValue(fields.givenName ?? '');
  await wrapper.get('#patronymic-name').setValue(fields.patronymicName ?? '');
}

async function submitForm(wrapper: Wrapper): Promise<void> {
  const scrollCount = scrollIntoView.mock.calls.length;
  await wrapper.get('#declension-form').trigger('submit');
  await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(scrollCount + 1));
}

function getLastScrollTarget(): unknown {
  return scrollIntoView.mock.contexts.at(-1);
}

function waitForIdle(): Promise<void> {
  return new Promise((resolve) => requestIdleCallback(() => resolve()));
}

describe('declension form', () => {
  it('inflects the entered anthroponym with the auto-detected gender', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, LARYSA_KOSACH);
    await submitForm(wrapper);

    expect(getResult(wrapper, 'genitive')).toBe('Косач-Квітки Лариси Петрівни');
    expect(getResult(wrapper, 'vocative')).toBe('Косач-Квітко Ларисо Петрівно');
    expect(wrapper.get('label[for="gender-auto"]').text()).toContain('Жіночий');
  });

  it('keeps the auto-detected gender label when the gender is selected', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await wrapper.get('#gender-feminine').setValue(true);
    await fillForm(wrapper, { familyName: 'Шевченко' });
    await submitForm(wrapper);

    expect(wrapper.get('label[for="gender-auto"]').text()).toContain('Чоловічий');
  });

  it('inflects the entered anthroponym with the selected gender', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await wrapper.get('#gender-feminine').setValue(true);
    await fillForm(wrapper, { familyName: 'Шевченко' });
    await submitForm(wrapper);

    expect(getResult(wrapper, 'genitive')).toBe('Шевченко');
    expect(getResult(wrapper, 'dative')).toBe('Шевченко');
  });

  it('inflects the demo anthroponym when the form is empty', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, LARYSA_KOSACH);
    await submitForm(wrapper);
    await fillForm(wrapper, {});
    await submitForm(wrapper);

    expect(getResult(wrapper, 'genitive')).toBe(DEMO_RESULTS.genitive);
  });

  it('stores the filled form fields without the auto-detected gender in the query params', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, LARYSA_KOSACH);
    await submitForm(wrapper);

    expect(useRouter().currentRoute.value.query).toEqual(LARYSA_KOSACH);
  });

  it('stores the selected gender in the query params', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await wrapper.get('#gender-feminine').setValue(true);
    await fillForm(wrapper, { familyName: 'Шевченко' });
    await submitForm(wrapper);

    expect(useRouter().currentRoute.value.query).toEqual({
      gender: 'feminine',
      familyName: 'Шевченко',
    });
  });

  it('clears the query params when the form is empty', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, LARYSA_KOSACH);
    await submitForm(wrapper);
    await fillForm(wrapper, {});
    await submitForm(wrapper);

    expect(useRouter().currentRoute.value.query).toEqual({});
  });

  it('autofills the form with the auto-detected gender when the query params have no gender', async () => {
    const query = new URLSearchParams(LARYSA_KOSACH);
    const wrapper = await mountSuspended(DeclensionDemoSection, { route: `/?${query}` });

    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect((wrapper.get('#gender-auto').element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.get('label[for="gender-auto"]').text()).toContain('Жіночий');
    expect(getResult(wrapper, 'genitive')).toBe('Косач-Квітки Лариси Петрівни');
  });

  it('ignores the query params with a repeated form field', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection, {
      route: '/?familyName=Косач-Квітка&familyName=Шевченко',
    });

    await waitForIdle();
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect((wrapper.get('#family-name').element as HTMLInputElement).value).toBe('');
    expect(getResult(wrapper, 'genitive')).toBe(DEMO_RESULTS.genitive);
  });

  it('autofills the form from the query params and scrolls to the results', async () => {
    const query = new URLSearchParams({ gender: 'feminine', ...LARYSA_KOSACH });
    const wrapper = await mountSuspended(DeclensionDemoSection, { route: `/?${query}` });

    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(getResult(wrapper, 'genitive')).toBe('Косач-Квітки Лариси Петрівни');
    expect((wrapper.get('#family-name').element as HTMLInputElement).value).toBe('Косач-Квітка');
    expect((wrapper.get('#gender-feminine').element as HTMLInputElement).checked).toBe(true);
    expect(getLastScrollTarget()).toBe(wrapper.get('#declension-results').element);
  });

  it('autofills the form from the query params restored after the prerendered page hydration', async () => {
    const nuxtApp = useNuxtApp();
    const query = new URLSearchParams({ gender: 'feminine', ...LARYSA_KOSACH });
    nuxtApp.isHydrating = true;
    try {
      const wrapper = await mountSuspended(DeclensionDemoSection, { route: '/' });
      await useRouter().replace(`/?${query}`);
      expect((wrapper.get('#family-name').element as HTMLInputElement).value).toBe('');

      nuxtApp.isHydrating = false;
      await nuxtApp.callHook('app:suspense:resolve');

      await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
      expect(getResult(wrapper, 'genitive')).toBe('Косач-Квітки Лариси Петрівни');
      expect((wrapper.get('#family-name').element as HTMLInputElement).value).toBe('Косач-Квітка');
    } finally {
      nuxtApp.isHydrating = false;
    }
  });

  it('clears the form, the query params, and the results', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await wrapper.get('#gender-feminine').setValue(true);
    await fillForm(wrapper, LARYSA_KOSACH);
    await submitForm(wrapper);
    await wrapper.get('#clear-form-button').trigger('click');

    await vi.waitFor(() => expect(useRouter().currentRoute.value.query).toEqual({}));
    expect((wrapper.get('#gender-auto').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.get('#family-name').element as HTMLInputElement).value).toBe('');
    expect(wrapper.get('label[for="gender-auto"]').text()).toContain('Чоловічий');
    expect(getResult(wrapper, 'genitive')).toBe(DEMO_RESULTS.genitive);
  });

  it('splits the full name pasted into the family name field across the fields', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);
    const familyNameInput = wrapper.get('#family-name');

    await familyNameInput.trigger('paste', {
      clipboardData: { getData: () => '  Косач  Лариса Петрівна ' },
    });

    expect((familyNameInput.element as HTMLInputElement).value).toBe('Косач');
    expect((wrapper.get('#given-name').element as HTMLInputElement).value).toBe('Лариса');
    expect((wrapper.get('#patronymic-name').element as HTMLInputElement).value).toBe('Петрівна');
  });

  it('describes the family name field with the full name paste hint', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    const hintId = wrapper.get('#family-name').attributes('aria-describedby');
    const hint = wrapper.get(`#${hintId}`);
    expect(hint.attributes('role')).toBe('tooltip');
    expect(hint.text()).toBe("Можна вставити ПІБ одним рядком: прізвище, ім'я по батькові потраплять у свої поля.");
    expect(
      wrapper.get(`[aria-describedby="${hintId}"][type="button"]`).attributes('aria-label'),
    ).toBe('Підказка: вставлення ПІБ');
  });

  it('keeps the default paste into the family name field for a single word', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await wrapper.get('#family-name').trigger('paste', {
      clipboardData: { getData: () => 'Косач-Квітка' },
    });

    expect((wrapper.get('#given-name').element as HTMLInputElement).value).toBe('');
  });

  it('keeps the default paste into the family name field when it replaces only a part of the value', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);
    const familyNameInput = wrapper.get('#family-name');

    await familyNameInput.setValue('Косач');
    (familyNameInput.element as HTMLInputElement).setSelectionRange(5, 5);
    await familyNameInput.trigger('paste', {
      clipboardData: { getData: () => 'Лариса Петрівна' },
    });

    expect((wrapper.get('#given-name').element as HTMLInputElement).value).toBe('');
  });

  it('shows the clear button only when the form is filled', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);
    const hasClearButton = () => wrapper.find('#clear-form-button').exists();

    expect(hasClearButton()).toBe(false);

    await wrapper.get('#gender-feminine').setValue(true);
    expect(hasClearButton()).toBe(true);

    await wrapper.get('#gender-auto').setValue(true);
    await wrapper.get('#given-name').setValue('Лариса');
    expect(hasClearButton()).toBe(true);

    await wrapper.get('#given-name').setValue('');
    expect(hasClearButton()).toBe(false);
  });

  it('hides the gender detection error when the form is cleared', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, { familyName: 'Шевченко' });
    await submitForm(wrapper);
    await wrapper.get('#clear-form-button').trigger('click');

    expect(wrapper.find('#gender-detection-error').exists()).toBe(false);
  });

  it('shows an error when the gender cannot be detected', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, { familyName: 'Шевченко' });
    await submitForm(wrapper);

    expect(wrapper.find('#gender-detection-error').exists()).toBe(true);
    expect(getResult(wrapper, 'genitive')).toBe(DEMO_RESULTS.genitive);
  });

  it('describes the gender options with the hint or the error', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);
    const getDescriptionId = () => wrapper.get('#gender-masculine').attributes('aria-describedby');

    expect(getDescriptionId()).toBe('gender-auto-detection-hint');
    expect(wrapper.find('#gender-auto-detection-hint').exists()).toBe(true);

    await fillForm(wrapper, { familyName: 'Шевченко' });
    await submitForm(wrapper);

    expect(getDescriptionId()).toBe('gender-detection-error');
  });

  it('hides the gender detection error after a successful declension', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, { familyName: 'Шевченко' });
    await submitForm(wrapper);
    await wrapper.get('#gender-masculine').setValue(true);
    await submitForm(wrapper);

    expect(wrapper.find('#gender-detection-error').exists()).toBe(false);
    expect(getResult(wrapper, 'genitive')).toBe('Шевченка');
  });

  it('hides the gender detection error when the form changes', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, { familyName: 'Шевченко' });
    await submitForm(wrapper);
    await wrapper.get('#given-name').setValue('Тарас');

    expect(wrapper.find('#gender-detection-error').exists()).toBe(false);
    expect(wrapper.find('#gender-auto-detection-hint').exists()).toBe(true);
  });

  it('applies the suggested patronymic name spelling', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, {
      familyName: 'Петренко',
      givenName: 'Олег',
      patronymicName: 'Ігорович',
    });
    const scrollCount = scrollIntoView.mock.calls.length;
    await wrapper.get('.btn-anchor').trigger('click');
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(scrollCount + 1));

    expect((wrapper.get('#patronymic-name').element as HTMLInputElement).value).toBe('Ігорьович');
    expect(getResult(wrapper, 'genitive')).toBe('Петренка Олега Ігорьовича');
  });

  it('scrolls to the results after a successful declension', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, LARYSA_KOSACH);
    await submitForm(wrapper);

    expect(getLastScrollTarget()).toBe(wrapper.get('#declension-results').element);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'smooth', block: 'start' });
  });

  it('scrolls to the error when the gender cannot be detected', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await fillForm(wrapper, { familyName: 'Шевченко' });
    await submitForm(wrapper);

    expect(getLastScrollTarget()).toBe(wrapper.get('#gender-detection-error').element);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'smooth', block: 'center' });
  });

  it('moves the focus to the results after a successful declension', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection, { attachTo: document.body });

    await fillForm(wrapper, LARYSA_KOSACH);
    await submitForm(wrapper);

    expect(document.activeElement).toBe(wrapper.get('.demo-results-title').element);
    wrapper.unmount();
  });

  it('keeps the focus when the form is autofilled from the query params', async () => {
    const query = new URLSearchParams({ gender: 'feminine', ...LARYSA_KOSACH });
    const wrapper = await mountSuspended(DeclensionDemoSection, {
      route: `/?${query}`,
      attachTo: document.body,
    });

    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(document.activeElement).not.toBe(wrapper.get('.demo-results-title').element);
    wrapper.unmount();
  });
});

describe('declension results', () => {
  it('shows the demo anthroponym in every grammatical case', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    for (const [grammaticalCase, result] of Object.entries(DEMO_RESULTS)) {
      expect(getResult(wrapper, grammaticalCase)).toBe(result);
    }
  });

  it('copies the declension result in the selected grammatical case', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);

    await wrapper.get('#copy-genitive-case-button').trigger('click');

    await vi.waitFor(async () => {
      expect(await navigator.clipboard.readText()).toBe(DEMO_RESULTS.genitive);
    });
  });

  it('announces that the declension result was copied', async () => {
    const wrapper = await mountSuspended(DeclensionDemoSection);
    const { message } = useStatusAnnouncer();

    await wrapper.get('#copy-genitive-case-button').trigger('click');

    await vi.waitFor(() => expect(message.value).toBe('Скопійовано'));
  });
});
