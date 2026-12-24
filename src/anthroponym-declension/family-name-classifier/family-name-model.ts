import { ALPHABET_SIZE } from '../../language';
import { ModelArtifacts } from './model-bundle-loader';

type Layer = ModelArtifacts['modelTopology']['config']['layers'][number];

const SUPPORTED_LAYERS: Layer[] = [
  { class_name: 'Embedding', config: { input_dim: ALPHABET_SIZE + 1, mask_zero: false } },
  {
    class_name: 'SimpleRNN',
    config: {
      activation: 'relu',
      use_bias: true,
      return_sequences: false,
      go_backwards: false,
      stateful: false,
    },
  },
  { class_name: 'Dense', config: { units: 1, activation: 'sigmoid', use_bias: true } },
];

export class FamilyNameModel {
  private readonly embeddingSize: number;
  private readonly units: number;
  private readonly embeddings: Float32Array;
  private readonly kernel: Float32Array;
  private readonly recurrentKernel: Float32Array;
  private readonly bias: Float32Array;
  private readonly outputKernel: Float32Array;
  private readonly outputBias: Float32Array;

  constructor(artifacts: ModelArtifacts) {
    const { layers } = artifacts.modelTopology.config;
    assertSupportedLayers(layers);

    const inputSize = layers[0].config.input_dim as number;
    this.embeddingSize = layers[0].config.output_dim as number;
    this.units = layers[1].config.units as number;

    [
      this.embeddings,
      this.kernel,
      this.recurrentKernel,
      this.bias,
      this.outputKernel,
      this.outputBias,
    ] = readWeights(artifacts, [
      ['embeddings', [inputSize, this.embeddingSize]],
      ['kernel', [this.embeddingSize, this.units]],
      ['recurrent_kernel', [this.units, this.units]],
      ['bias', [this.units]],
      ['kernel', [this.units, 1]],
      ['bias', [1]],
    ]);
  }

  predict(input: Uint8Array): Float32Array {
    let state = new Float32Array(this.units);

    for (let index = 0; index < input.length; index += 1) {
      const embedding = this.embeddings.subarray(
        input[index] * this.embeddingSize,
        (input[index] + 1) * this.embeddingSize,
      );
      const nextState = new Float32Array(this.units);
      for (let unit = 0; unit < this.units; unit += 1) {
        const inputSum = Math.fround(dotColumn(embedding, this.kernel, this.units, unit));
        const stateSum = Math.fround(dotColumn(state, this.recurrentKernel, this.units, unit));
        nextState[unit] = Math.max(0, Math.fround(inputSum + this.bias[unit]) + stateSum);
      }
      state = nextState;
    }

    const outputSum = Math.fround(dotColumn(state, this.outputKernel, 1, 0));
    const output = Math.fround(outputSum + this.outputBias[0]);

    return Float32Array.of(1 / (1 + Math.exp(-output)));
  }
}

function dotColumn(
  vector: Float32Array,
  matrix: Float32Array,
  columnCount: number,
  column: number,
): number {
  let sum = 0;
  for (let row = 0; row < vector.length; row += 1) {
    sum += vector[row] * matrix[row * columnCount + column];
  }
  return sum;
}

function assertSupportedLayers(layers: Layer[]): void {
  const expected = SUPPORTED_LAYERS.map((layer) => layer.class_name).join(', ');
  const actual = layers.map((layer) => layer.class_name).join(', ');
  if (actual !== expected) {
    throw new Error(`Unsupported family name model layers: expected ${expected}, got ${actual}.`);
  }

  SUPPORTED_LAYERS.forEach(({ class_name: className, config }, index) => {
    for (const [setting, expectedValue] of Object.entries(config)) {
      const value = layers[index].config[setting] ?? false;
      if (value !== expectedValue) {
        throw new Error(
          `Unsupported family name model: expected ${className}.${setting} to be ${expectedValue}, got ${value}.`,
        );
      }
    }
  });
}

function readWeights(
  { weightSpecs, weightData }: ModelArtifacts,
  expectedWeights: [name: string, shape: number[]][],
): Float32Array[] {
  const expected = expectedWeights.map(([name, shape]) => `${name} float32[${shape}]`).join(', ');
  const actual = weightSpecs
    .map(({ name, shape, dtype }) => `${name.split('/').pop()} ${dtype}[${shape}]`)
    .join(', ');
  if (actual !== expected) {
    throw new Error(`Unsupported family name model weights: expected ${expected}, got ${actual}.`);
  }

  const sizes = expectedWeights.map(([, shape]) => shape.reduce((size, length) => size * length));
  const byteLength = sizes.reduce((total, size) => total + size) * Float32Array.BYTES_PER_ELEMENT;
  if (weightData.byteLength !== byteLength) {
    throw new Error(
      `Invalid family name model weight data: expected ${byteLength} bytes, got ${weightData.byteLength}.`,
    );
  }

  let byteOffset = 0;
  return sizes.map((size) => {
    const weights = new Float32Array(weightData, byteOffset, size);
    byteOffset += weights.byteLength;
    return weights;
  });
}
