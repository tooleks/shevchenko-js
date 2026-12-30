import { createReadStream } from 'node:fs';
import * as path from 'node:path';
import { parse as createCsvParser } from 'csv';
import { ModelBundleLoader } from '../model-bundle-loader';
import { MODEL_INPUT_SIZE } from '../model-config';
import { WordTransformer } from '../word-transformer';
import { TensorflowModel } from './tensorflow-model';

const FAMILY_NAMES_FILEPATHS = [
  path.join(__dirname, '../datasets/training.csv'),
  path.join(__dirname, '../data/family-names.csv'),
];
const MAX_PROBABILITY_DIFFERENCE = 0.01;
const TIMED_CALL_COUNT = 1000;

async function loadFamilyNames(): Promise<string[]> {
  const familyNames = new Set<string>();
  for (const filepath of FAMILY_NAMES_FILEPATHS) {
    const dataParser = createCsvParser({ columns: true });
    createReadStream(filepath).pipe(dataParser);
    for await (const dataRow of dataParser) {
      familyNames.add(dataRow['Family Name']);
    }
  }
  return Array.from(familyNames);
}

function measureCallTime(inputs: Uint8Array[], predict: (input: Uint8Array) => number): string {
  const timedInputs = inputs.slice(0, TIMED_CALL_COUNT);
  timedInputs.forEach(predict);
  const startedAt = performance.now();
  timedInputs.forEach(predict);
  return `${((performance.now() - startedAt) / timedInputs.length).toFixed(3)} ms`;
}

async function main(): Promise<void> {
  const familyNames = await loadFamilyNames();
  const wordTransformer = new WordTransformer(MODEL_INPUT_SIZE);
  const inputs = familyNames.map((familyName) => wordTransformer.encode(familyName));

  const model = new ModelBundleLoader().load();
  const tensorflowModel = await TensorflowModel.load();
  const probabilities = inputs.map((input) => model.predict(input));
  const tensorflowProbabilities = tensorflowModel.predictBatch(inputs);

  let maxDifference = 0;
  const differentClasses: string[] = [];
  familyNames.forEach((familyName, index) => {
    const probability = probabilities[index];
    const tensorflowProbability = tensorflowProbabilities[index];
    maxDifference = Math.max(maxDifference, Math.abs(probability - tensorflowProbability));
    if (probability >= 0.5 !== tensorflowProbability >= 0.5) {
      differentClasses.push(
        `${familyName}: ${probability.toFixed(5)}, TensorFlow ${tensorflowProbability.toFixed(5)}`,
      );
    }
  });

  console.log(`Family names: ${familyNames.length}`);
  console.log(`Largest probability difference: ${maxDifference.toExponential(1)}`);
  console.log(`Different word classes: ${differentClasses.length}`);
  differentClasses.forEach((line) => console.log(`  ${line}`));
  console.log(`Time per family name: ${measureCallTime(inputs, (input) => model.predict(input))}`);
  console.log(
    `Time per family name, TensorFlow: ` +
      measureCallTime(inputs, (input) => tensorflowModel.predict(input)),
  );

  if (maxDifference > MAX_PROBABILITY_DIFFERENCE) {
    throw new Error('The library predicts differently from TensorFlow.');
  }
}

void main();
