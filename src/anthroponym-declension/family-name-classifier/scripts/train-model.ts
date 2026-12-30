import * as path from 'node:path';
import { saveModelBundle } from './model-bundle-saver';
import { createModel, loadDataset, trainModel } from './training';

const MODEL_ARTIFACTS_SOURCE = 'file://' + path.join(__dirname, '../artifacts');

/**
 * Trains the model on the whole dataset, so no family names are held out for validation. Use
 * cross-validate-model.ts to measure the accuracy on unseen family names.
 */
async function main(): Promise<void> {
  const dataset = await loadDataset();
  const model = createModel();
  model.summary();
  await trainModel(model, dataset);
  await model.save(MODEL_ARTIFACTS_SOURCE);
  await saveModelBundle(model);
}

void main();
