import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as os from 'node:os';
import { FamilyNameClassTransformer } from '../family-name-class-transformer';
import { MODEL_INPUT_SIZE } from '../model-config';
import { WordTransformer } from '../word-transformer';
import { TensorflowModel } from './tensorflow-model';
import { createModel, DataItem, EPOCHS, loadDataset, trainModel } from './training';

const FOLD_COUNT = 5;

type FoldResult = {
  familyNameCount: number;
  /**
   * The number of incorrect predictions after each of the checked epochs.
   */
  errorCounts: number[];
};

/**
 * The fold depends only on the family name, so it stays the same when the dataset changes.
 */
function getFold({ familyName }: DataItem): number {
  return createHash('sha256').update(familyName).digest().readUInt32BE(0) % FOLD_COUNT;
}

async function validateFold(fold: number, checkedEpochs: number[]): Promise<FoldResult> {
  const dataset = await loadDataset();
  const trainingData = dataset.filter((item) => getFold(item) !== fold);
  const testData = dataset.filter((item) => getFold(item) === fold);

  const wordTransformer = new WordTransformer(MODEL_INPUT_SIZE);
  const familyNameClassTransformer = new FamilyNameClassTransformer();
  const testInputs = testData.map(({ familyName }) => wordTransformer.encode(familyName));

  const model = createModel();
  const tensorflowModel = new TensorflowModel(model);
  const errorCounts: number[] = [];
  await trainModel(model, trainingData, {
    epochs: Math.max(...checkedEpochs),
    verbose: 0,
    callbacks: {
      onEpochEnd: async (epoch) => {
        if (!checkedEpochs.includes(epoch + 1)) {
          return;
        }
        const probabilities = tensorflowModel.predictBatch(testInputs);
        const errors = testData.filter(({ wordClass }, index) => {
          const prediction = familyNameClassTransformer.decode(
            Float32Array.of(probabilities[index]),
          );
          return prediction.wordClass !== wordClass;
        });
        errorCounts.push(errors.length);
      },
    },
  });

  return { familyNameCount: testData.length, errorCounts };
}

function validateFoldInChildProcess(fold: number, checkedEpochs: number[]): Promise<FoldResult> {
  const threadCount = Math.max(1, Math.floor(os.cpus().length / FOLD_COUNT));
  const childProcess = fork(__filename, [checkedEpochs.join(), String(fold)], {
    env: {
      ...process.env,
      TF_CPP_MIN_LOG_LEVEL: '2',
      TF_NUM_INTRAOP_THREADS: String(threadCount),
      TF_NUM_INTEROP_THREADS: '1',
    },
  });

  return new Promise((resolve, reject) => {
    childProcess.on('message', (result) => resolve(result as FoldResult));
    childProcess.on('error', reject);
    childProcess.on('exit', (code) => reject(new Error(`Fold ${fold} exited with code ${code}.`)));
  });
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function formatAccuracy(errorCount: number, familyNameCount: number): string {
  return `${((1 - errorCount / familyNameCount) * 100).toFixed(2)}%`;
}

async function main(): Promise<void> {
  const [epochsArgument = String(EPOCHS), foldArgument] = process.argv.slice(2);
  const checkedEpochs = Array.from(new Set(epochsArgument.split(',').map(Number)));
  if (!checkedEpochs.every((epoch) => Number.isInteger(epoch) && epoch > 0)) {
    throw new Error(`Invalid epochs: "${epochsArgument}".`);
  }
  checkedEpochs.sort((a, b) => a - b);

  if (foldArgument != null) {
    process.send?.(await validateFold(Number(foldArgument), checkedEpochs));
    return;
  }

  const results = await Promise.all(
    Array.from({ length: FOLD_COUNT }, (_, fold) =>
      validateFoldInChildProcess(fold, checkedEpochs),
    ),
  );
  const familyNameCount = sum(results.map((result) => result.familyNameCount));
  checkedEpochs.forEach((epoch, index) => {
    const errorCount = sum(results.map((result) => result.errorCounts[index]));
    const foldAccuracies = results.map((result) =>
      formatAccuracy(result.errorCounts[index], result.familyNameCount),
    );
    console.log(
      `Epoch ${epoch}: ${formatAccuracy(errorCount, familyNameCount)}, ` +
        `${errorCount} errors of ${familyNameCount} (folds: ${foldAccuracies.join(', ')})`,
    );
  });
}

void main();
