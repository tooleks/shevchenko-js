import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import * as tf from '@tensorflow/tfjs-core';
import { LayersModel, loadLayersModel } from '@tensorflow/tfjs-layers';
import '@tensorflow/tfjs-backend-cpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { FamilyNameModel } from './family-name-model';
import { ModelArtifacts, ModelBundleLoader } from './model-bundle-loader';
import { MODEL_INPUT_SIZE } from './model-config';
import { WordTransformer } from './word-transformer';

const BATCH_SIZE = 2_000;
const FAMILY_NAME_STEP = process.env.MODE === 'model' ? 1 : 20;

const wordTransformer = new WordTransformer(MODEL_INPUT_SIZE);

function readFamilyNames(filepath: string): string[] {
  return readFileSync(path.join(__dirname, filepath), 'utf-8')
    .split(/\r?\n/)
    .slice(1)
    .filter((row) => row.length > 0)
    .map((row) => row.split(',')[0]);
}

describe('FamilyNameModel', () => {
  let artifacts: ModelArtifacts;

  beforeAll(async () => {
    artifacts = await new ModelBundleLoader().load();
  });

  describe('predict', () => {
    let tfModel: LayersModel;
    let model: FamilyNameModel;

    beforeAll(async () => {
      tf.env().set('IS_NODE', false);
      await tf.setBackend('cpu');
      tfModel = await loadLayersModel(new ModelBundleLoader());
      model = new FamilyNameModel(artifacts);
    });

    function findMismatches(words: string[]): string[] {
      const mismatches: string[] = [];
      for (let start = 0; start < words.length; start += BATCH_SIZE) {
        const batch = words.slice(start, start + BATCH_SIZE);
        const inputs = batch.map((word) => wordTransformer.encode(word));
        const expected = tf.tidy(() => {
          const output = tfModel.predict(tf.tensor2d(inputs), { batchSize: BATCH_SIZE });
          return (output as tf.Tensor).dataSync();
        });
        mismatches.push(
          ...batch.filter((_, index) => model.predict(inputs[index])[0] !== expected[index]),
        );
      }
      return mismatches;
    }

    it('should return the same output as TensorFlow.js for the family names', () => {
      const familyNames = new Set([
        ...readFamilyNames('data/family-names.csv'),
        ...readFamilyNames('datasets/training.csv'),
      ]);
      const checkedNames = [...familyNames].filter((_, index) => index % FAMILY_NAME_STEP === 0);

      expect(checkedNames.length).toBeGreaterThan(100_000 / FAMILY_NAME_STEP);
      expect(findMismatches(checkedNames)).toStrictEqual([]);
    }, 60_000);

    it.each([
      ['an empty string', ''],
      ['a single letter', 'я'],
      ['a word longer than the model input', 'довгопрізвищенкоперебийнісський'],
      ['letters in upper case', 'ШЕВСЬКИЙ'],
      ['letters outside of the alphabet', 'Smithёэы'],
      ['a surrogate pair', '😀ський'],
      ['a hyphenated family name', 'Нечуй-Левицький'],
      ['an apostrophe', 'Дем’янчук'],
      ['an output right below the threshold', 'ничипуренко'],
      ['an output right above the threshold', 'голосюк'],
    ])('should return the same output as TensorFlow.js for %s', (_, word) => {
      expect(findMismatches([word])).toStrictEqual([]);
    });
  });

  describe('constructor', () => {
    function changeLayer(index: number, config: Record<string, unknown>): ModelArtifacts {
      const changed = structuredClone(artifacts);
      Object.assign(changed.modelTopology.config.layers[index].config, config);
      return changed;
    }

    it('should throw an error if the layers are not supported', () => {
      const changed = structuredClone(artifacts);
      changed.modelTopology.config.layers[1].class_name = 'LSTM';

      expect(() => new FamilyNameModel(changed)).toThrow(
        'Unsupported family name model layers: expected Embedding, SimpleRNN, Dense, got Embedding, LSTM, Dense.',
      );
    });

    it.each([
      { index: 0, config: { input_dim: 33 }, setting: 'Embedding.input_dim' },
      { index: 0, config: { mask_zero: true }, setting: 'Embedding.mask_zero' },
      { index: 1, config: { activation: 'tanh' }, setting: 'SimpleRNN.activation' },
      { index: 1, config: { use_bias: false }, setting: 'SimpleRNN.use_bias' },
      { index: 1, config: { go_backwards: true }, setting: 'SimpleRNN.go_backwards' },
      { index: 2, config: { units: 2 }, setting: 'Dense.units' },
      { index: 2, config: { activation: 'linear' }, setting: 'Dense.activation' },
    ])('should throw an error if $setting is not supported', ({ index, config, setting }) => {
      expect(() => new FamilyNameModel(changeLayer(index, config))).toThrow(
        `Unsupported family name model: expected ${setting} to be`,
      );
    });

    it('should throw an error if the weights do not match the layers', () => {
      expect(() => new FamilyNameModel(changeLayer(1, { units: 32 }))).toThrow(
        'Unsupported family name model weights: expected embeddings float32[34,16], kernel float32[16,32]',
      );
    });

    it('should throw an error if the weight data is incomplete', () => {
      const changed = { ...artifacts, weightData: artifacts.weightData.slice(4) };

      expect(() => new FamilyNameModel(changed)).toThrow(
        'Invalid family name model weight data: expected 4356 bytes, got 4352.',
      );
    });
  });
});
