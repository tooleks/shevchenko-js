import { WordClass } from 'shevchenko';

export default ({ wordInflector }) => ({
  fieldNames: ['occupation'],
  async afterInflect(grammaticalCase, input) {
    if (input.occupation == null) {
      return {};
    }
    const occupation = await wordInflector.inflect(input.occupation, {
      grammaticalCase,
      gender: input.gender,
      wordClass: WordClass.NOUN,
    });
    return { occupation };
  },
});
