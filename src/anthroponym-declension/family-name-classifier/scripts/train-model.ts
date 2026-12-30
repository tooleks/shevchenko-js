import * as fs from 'node:fs';
import * as path from 'node:path';
import { parse as createCsvParser } from 'csv';
import { ALPHABET_SIZE, WordClass } from '../../../language';
import { FamilyNameClass } from '../family-name-class';
import { FamilyNameClassTransformer } from '../family-name-class-transformer';
import { MODEL_INPUT_SIZE } from '../model-config';
import { WordTransformer } from '../word-transformer';
import { saveModelBundle } from './model-bundle-saver';
import * as tf from './tfjs-node-compat';

const TRAINING_DATASET_FILEPATH = path.join(__dirname, '../datasets/training.csv');
const MODEL_ARTIFACTS_SOURCE = 'file://' + path.join(__dirname, '../artifacts');

const EPOCHS = 80;
const BATCH_SIZE = 500;

type DataItem = FamilyNameClass & {
  familyName: string;
};

type Dataset = {
  xs: tf.Tensor2D;
  ys: tf.Tensor2D;
};

async function loadDataset(): Promise<Dataset> {
  const data: DataItem[] = [];
  const dataParser = createCsvParser({ columns: true });
  fs.createReadStream(TRAINING_DATASET_FILEPATH).pipe(dataParser);

  for await (const dataRow of dataParser) {
    data.push({
      familyName: dataRow['Family Name'],
      wordClass: dataRow['Word Class'] as WordClass,
    });
  }

  const wordTransformer = new WordTransformer(MODEL_INPUT_SIZE);
  const familyNameClassTransformer = new FamilyNameClassTransformer();
  return {
    xs: tf.tensor2d(data.map((item) => Array.from(wordTransformer.encode(item.familyName)))),
    ys: tf.tensor2d(data.map((item) => Array.from(familyNameClassTransformer.encode(item)))),
  };
}

/**
 * Trains the model on the whole dataset for a fixed number of epochs, so no family names are held
 * out for validation.
 */
async function trainModel({ xs, ys }: Dataset): Promise<tf.LayersModel> {
  const model = tf.sequential({
    layers: [
      tf.layers.embedding({
        inputDim: ALPHABET_SIZE + 1,
        outputDim: 16,
        inputLength: MODEL_INPUT_SIZE,
      }),
      tf.layers.conv1d({ filters: 32, kernelSize: 3, padding: 'same', activation: 'relu' }),
      tf.layers.conv1d({ filters: 32, kernelSize: 3, padding: 'same', activation: 'relu' }),
      tf.layers.flatten(),
      tf.layers.dropout({ rate: 0.2 }),
      tf.layers.dense({ units: 1, activation: 'sigmoid' }),
    ],
  });

  model.compile({
    optimizer: tf.train.adam(0.001),
    loss: 'binaryCrossentropy',
    metrics: ['accuracy'],
  });

  model.summary();

  await model.fit(xs, ys, { epochs: EPOCHS, batchSize: BATCH_SIZE, shuffle: true });

  return model;
}

async function main(): Promise<void> {
  const dataset = await loadDataset();
  const model = await trainModel(dataset);
  await model.save(MODEL_ARTIFACTS_SOURCE);
  await saveModelBundle(model);
}

void main();
