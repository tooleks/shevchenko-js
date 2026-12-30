import incorrectPredictionsCache from './cache/incorrect-predictions.json';
import { FamilyNameClass } from './family-name-class';
import { FamilyNameClassTransformer } from './family-name-class-transformer';
import { FamilyNameModel } from './family-name-model';
import { ModelBundleLoader } from './model-bundle-loader';
import { MODEL_INPUT_SIZE } from './model-config';
import { WordTransformer } from './word-transformer';

type IncorrectPredictionWord = keyof typeof incorrectPredictionsCache;

export class FamilyNameClassifier {
  private readonly modelLoader: ModelBundleLoader;
  private model: FamilyNameModel | null;
  private readonly wordTransformer: WordTransformer;
  private readonly familyNameClassTransformer: FamilyNameClassTransformer;

  constructor(modelLoader: ModelBundleLoader) {
    this.modelLoader = modelLoader;
    this.model = null;
    this.wordTransformer = new WordTransformer(MODEL_INPUT_SIZE);
    this.familyNameClassTransformer = new FamilyNameClassTransformer();
  }

  /**
   * Classifies the word class of a given family name.
   */
  async classify(familyName: string): Promise<FamilyNameClass> {
    const cachedFamilyNameClass = this.getCached(familyName);
    if (cachedFamilyNameClass != null) {
      return cachedFamilyNameClass;
    }

    const input = this.wordTransformer.encode(familyName);
    const output = this.loadModel().predict(input);

    return this.familyNameClassTransformer.decode(Float32Array.of(output));
  }

  /**
   * Returns a classified family name class from the cache if exists.
   */
  private getCached(familyName: string): FamilyNameClass | null {
    let familyNameClass: FamilyNameClass | null = null;

    const wordClass =
      incorrectPredictionsCache[familyName.toLowerCase() as IncorrectPredictionWord];
    if (wordClass) {
      familyNameClass = { wordClass } as FamilyNameClass;
    }

    return familyNameClass;
  }

  /**
   * Loads the model on the first call and returns the same instance afterwards.
   */
  private loadModel(): FamilyNameModel {
    if (this.model == null) {
      this.model = this.modelLoader.load();
    }
    return this.model;
  }
}
