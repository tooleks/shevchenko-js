import { WordClass } from 'shevchenko';

export default ({ wordInflector }) => ({
  fieldNames: ['customField'],
  async afterInflect(grammaticalCase, input) {
    if (input.customField == null) {
      return {};
    }
    const customField = await wordInflector.inflect(input.customField, {
      grammaticalCase,
      gender: input.gender,
      wordClass: WordClass.NOUN,
    });
    return { customField };
  },
});
