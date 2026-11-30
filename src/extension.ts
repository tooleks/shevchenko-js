import { DeclensionInput, DeclensionOutput } from './contracts';
import { GrammaticalCase } from './language';
import { WordInflector } from './word-declension';
import { wordInflector } from './word-declension/bootstrap';

export type FieldName = keyof Omit<DeclensionInput, 'gender'>;

/**
 * Inflects the extension fields of the input in the given grammatical case.
 * The output is merged into the output of the declension function.
 *
 * Compare the grammatical case with the {@link GrammaticalCase} members, not with string literals.
 */
export type AfterInflectHook = <T extends DeclensionInput>(
  grammaticalCase: GrammaticalCase,
  input: T,
) => Promise<DeclensionOutput<T>>;

/**
 * An extension that inflects additional fields of the declension input.
 */
export type ShevchenkoExtension = {
  /** The names of the input fields the extension inflects. */
  fieldNames: FieldName[];
  /** Inflects the extension fields after the personal name is inflected. */
  afterInflect?: AfterInflectHook;
};

/**
 * Creates an extension.
 */
export type ExtensionFactory = (context: ExtensionContext) => ShevchenkoExtension;

/**
 * The context an extension is created with.
 */
export type ExtensionContext = {
  /** The word inflector with the built-in declension rules. */
  wordInflector: WordInflector;
};

const registeredExtensions: ShevchenkoExtension[] = [];

/**
 * Registers an extension that inflects additional fields of the declension input.
 * The extension applies to all declension function calls made after the registration.
 */
export function registerExtension(extensionFactory: ExtensionFactory): void {
  const extension = extensionFactory({ wordInflector });
  registeredExtensions.push(extension);
}

export function getCustomFieldNames(): FieldName[] {
  const fieldNames: FieldName[] = [];
  for (const extension of registeredExtensions) {
    fieldNames.push(...extension.fieldNames);
  }
  return fieldNames;
}

export async function afterInflect<T extends DeclensionInput>(
  grammaticalCase: GrammaticalCase,
  input: T,
): Promise<DeclensionOutput<T>> {
  const output = {} as DeclensionOutput<T>;
  for (const extension of registeredExtensions) {
    const customOutput = await extension.afterInflect?.(grammaticalCase, input);
    if (customOutput != null) {
      Object.assign(output, customOutput);
    }
  }
  return output;
}
