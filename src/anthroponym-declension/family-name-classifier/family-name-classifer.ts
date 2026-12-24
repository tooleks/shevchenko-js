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
  private modelPromise: Promise<FamilyNameModel> | null;
  private readonly wordTransformer: WordTransformer;
  private readonly familyNameClassTransformer: FamilyNameClassTransformer;

  constructor(modelLoader: ModelBundleLoader) {
    this.modelLoader = modelLoader;
    this.modelPromise = null;
    this.wordTransformer = new WordTransformer(MODEL_INPUT_SIZE);
    this.familyNameClassTransformer = new FamilyNameClassTransformer();
  }

  /**
   * Classifies the word class of a given family name.
   */
  async classify(familyName: string): Promise<FamilyNameClass> {
    const familyNameClass = this.getCached(familyName);
    if (familyNameClass != null) {
      return familyNameClass;
    }

    const model = await this.loadModel();
    const input = this.wordTransformer.encode(familyName);

    return this.familyNameClassTransformer.decode(model.predict(input));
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
   * Loads the model from the storage. If called multiple times, resolves the same model instance.
   */
  private async loadModel(): Promise<FamilyNameModel> {
    if (this.modelPromise == null) {
      this.modelPromise = this.modelLoader
        .load()
        .then((artifacts) => new FamilyNameModel(artifacts));
    }
    return this.modelPromise;
  }
}
