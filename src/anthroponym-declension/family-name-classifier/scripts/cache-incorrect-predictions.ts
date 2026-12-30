import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { parse as createCsvParser } from 'csv';
import { FamilyNameClassTransformer } from '../family-name-class-transformer';
import { ModelBundleLoader } from '../model-bundle-loader';
import { MODEL_INPUT_SIZE } from '../model-config';
import { WordTransformer } from '../word-transformer';

const TRAINING_DATASET_FILEPATH = path.join(__dirname, '../datasets/training.csv');
const INCORRECT_PREDICTIONS_FILEPATH = path.join(__dirname, '../cache/incorrect-predictions.json');

type IncorrectPredictions = Record<string, string>;

async function retrieveIncorrectPredictions(): Promise<IncorrectPredictions> {
  const dataParser = createCsvParser({ columns: true });
  createReadStream(TRAINING_DATASET_FILEPATH).pipe(dataParser);

  const model = new ModelBundleLoader().load();
  const wordTransformer = new WordTransformer(MODEL_INPUT_SIZE);
  const familyNameClassTransformer = new FamilyNameClassTransformer();

  const incorrectPredictions: IncorrectPredictions = {};
  let processedCount = 0;
  for await (const dataRow of dataParser) {
    const input = wordTransformer.encode(dataRow['Family Name']);
    const output = Float32Array.of(model.predict(input));
    const familyNameClass = familyNameClassTransformer.decode(output);
    if (familyNameClass.wordClass !== dataRow['Word Class']) {
      incorrectPredictions[dataRow['Family Name']] = dataRow['Word Class'];
    }
    processedCount++;
  }
  const incorrectCount = Object.keys(incorrectPredictions).length;
  console.log(`Processed ${processedCount} rows, ${incorrectCount} incorrect predictions`);

  return incorrectPredictions;
}

async function saveIncorrectPredictions(cache: IncorrectPredictions): Promise<void> {
  await fs.writeFile(INCORRECT_PREDICTIONS_FILEPATH, JSON.stringify(cache, null, 2), 'utf-8');
}

async function main(): Promise<void> {
  const incorrectPredictions = await retrieveIncorrectPredictions();
  await saveIncorrectPredictions(incorrectPredictions);
  console.log(`Saved incorrect predictions to ${INCORRECT_PREDICTIONS_FILEPATH}`);
}

void main();
