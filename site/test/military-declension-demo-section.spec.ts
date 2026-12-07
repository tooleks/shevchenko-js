import { mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import '~/init';
import MilitaryDeclensionDemoSection from '~/components/military/declension-demo-section.vue';

type Wrapper = Awaited<ReturnType<typeof mountSuspended<typeof MilitaryDeclensionDemoSection>>>;

let scrollIntoView: MockInstance<Element['scrollIntoView']>;

beforeEach(() => {
  scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
});

afterEach(() => {
  scrollIntoView.mockRestore();
});

function getResult(wrapper: Wrapper, grammaticalCase: string): string {
  return wrapper.get(`[data-grammatical-case="${grammaticalCase}"] .case-value`).text();
}

async function submitForm(wrapper: Wrapper): Promise<void> {
  const scrollCount = scrollIntoView.mock.calls.length;
  await wrapper.get('#declension-form').trigger('submit');
  await vi.waitFor(() => {
    expect(scrollIntoView.mock.calls.length).toBeGreaterThan(scrollCount);
  });
}

describe('military declension demo', () => {
  it('shows the demo military rank and appointment in every grammatical case', async () => {
    const wrapper = await mountSuspended(MilitaryDeclensionDemoSection);

    expect(getResult(wrapper, 'nominative')).toBe(
      'помічник гранатометника солдат Шевченко Тарас Григорович',
    );
    expect(getResult(wrapper, 'genitive')).toBe(
      'помічника гранатометника солдата Шевченка Тараса Григоровича',
    );
  });

  it('inflects the entered military rank and appointment', async () => {
    const wrapper = await mountSuspended(MilitaryDeclensionDemoSection);

    await wrapper.get('#gender-masculine').setValue(true);
    await wrapper.get('#military-appointment').setValue('командир відділення');
    await wrapper.get('#military-rank').setValue('сержант');
    await submitForm(wrapper);

    expect(getResult(wrapper, 'dative')).toBe('командиру відділення сержанту');
  });

  it('stores the filled form fields without the auto-detected gender in the query params', async () => {
    const wrapper = await mountSuspended(MilitaryDeclensionDemoSection);

    await wrapper.get('#military-rank').setValue('сержант');
    await wrapper.get('#given-name').setValue('Лариса');
    await submitForm(wrapper);

    expect(useRouter().currentRoute.value.query).toEqual({
      militaryRank: 'сержант',
      givenName: 'Лариса',
    });
  });

  it('clears the form, the query params, and the results', async () => {
    const wrapper = await mountSuspended(MilitaryDeclensionDemoSection);

    await wrapper.get('#gender-masculine').setValue(true);
    await wrapper.get('#military-appointment').setValue('командир відділення');
    await wrapper.get('#military-rank').setValue('сержант');
    await submitForm(wrapper);
    await wrapper.get('#clear-form-button').trigger('click');

    await vi.waitFor(() => expect(useRouter().currentRoute.value.query).toEqual({}));
    expect((wrapper.get('#gender-auto').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.get('#military-rank').element as HTMLInputElement).value).toBe('');
    expect(getResult(wrapper, 'dative')).toBe(
      'помічнику гранатометника солдату Шевченку Тарасу Григоровичу',
    );
  });

  it('shows the clear button only when the form is filled', async () => {
    const wrapper = await mountSuspended(MilitaryDeclensionDemoSection);
    const hasClearButton = () => wrapper.find('#clear-form-button').exists();

    expect(hasClearButton()).toBe(false);

    await wrapper.get('#military-rank').setValue('сержант');
    expect(hasClearButton()).toBe(true);

    await wrapper.get('#military-rank').setValue('');
    expect(hasClearButton()).toBe(false);
  });

  it('shows an error when the gender cannot be detected', async () => {
    const wrapper = await mountSuspended(MilitaryDeclensionDemoSection);

    await wrapper.get('#military-rank').setValue('сержант');
    await wrapper.get('#family-name').setValue('Шевченко');
    await submitForm(wrapper);

    expect(wrapper.find('#gender-detection-error').exists()).toBe(true);
    expect(getResult(wrapper, 'dative')).toBe(
      'помічнику гранатометника солдату Шевченку Тарасу Григоровичу',
    );
  });

  it('hides the gender detection error when the form changes', async () => {
    const wrapper = await mountSuspended(MilitaryDeclensionDemoSection);

    await wrapper.get('#family-name').setValue('Шевченко');
    await submitForm(wrapper);
    await wrapper.get('#military-rank').setValue('сержант');

    expect(wrapper.find('#gender-detection-error').exists()).toBe(false);
    expect(wrapper.find('#gender-auto-detection-hint').exists()).toBe(true);
  });

  it('hides the gender detection error after a successful declension', async () => {
    const wrapper = await mountSuspended(MilitaryDeclensionDemoSection);

    await wrapper.get('#family-name').setValue('Шевченко');
    await submitForm(wrapper);
    await wrapper.get('#gender-masculine').setValue(true);
    await submitForm(wrapper);

    expect(wrapper.find('#gender-detection-error').exists()).toBe(false);
    expect(getResult(wrapper, 'dative')).toBe('Шевченку');
  });

  it('autofills the form from the query params restored after the prerendered page hydration', async () => {
    const nuxtApp = useNuxtApp();
    const query = new URLSearchParams({
      gender: 'masculine',
      militaryAppointment: 'командир відділення',
      militaryRank: 'сержант',
    });
    nuxtApp.isHydrating = true;
    try {
      const wrapper = await mountSuspended(MilitaryDeclensionDemoSection, { route: '/military/' });
      await useRouter().replace(`/military/?${query}`);
      expect((wrapper.get('#military-rank').element as HTMLInputElement).value).toBe('');

      nuxtApp.isHydrating = false;
      await nuxtApp.callHook('app:suspense:resolve');

      await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
      expect(getResult(wrapper, 'dative')).toBe('командиру відділення сержанту');
      expect((wrapper.get('#military-rank').element as HTMLInputElement).value).toBe('сержант');
    } finally {
      nuxtApp.isHydrating = false;
    }
  });
});
