export type Tensor = {
  shape: number[];
  values: Float32Array;
};

export type FamilyNameModelWeights = {
  embedding: Tensor;
  firstConvolutionKernel: Tensor;
  firstConvolutionBias: Tensor;
  secondConvolutionKernel: Tensor;
  secondConvolutionBias: Tensor;
  outputKernel: Tensor;
  outputBias: Tensor;
};

/**
 * Convolutional neural network that predicts the word class of an encoded family name.
 */
export class FamilyNameModel {
  private readonly weights: FamilyNameModelWeights;

  constructor(weights: FamilyNameModelWeights) {
    this.weights = weights;
  }

  /**
   * Returns the probability from 0 to 1 that the encoded family name is a noun.
   */
  predict(input: Uint8Array): number {
    const { weights } = this;
    const embedded = embed(input, weights.embedding);
    const firstFeatures = convolve(
      embedded,
      weights.firstConvolutionKernel,
      weights.firstConvolutionBias,
    );
    const secondFeatures = convolve(
      firstFeatures,
      weights.secondConvolutionKernel,
      weights.secondConvolutionBias,
    );

    let output = weights.outputBias.values[0];
    for (let index = 0; index < secondFeatures.length; index += 1) {
      output += secondFeatures[index] * weights.outputKernel.values[index];
    }

    return 1 / (1 + Math.exp(-output));
  }
}

/**
 * Replaces each letter code with its embedding vector.
 */
function embed(input: Uint8Array, embedding: Tensor): Float32Array {
  const depth = embedding.shape[1];
  const output = new Float32Array(input.length * depth);

  input.forEach((code, position) => {
    output.set(embedding.values.subarray(code * depth, (code + 1) * depth), position * depth);
  });

  return output;
}

/**
 * Applies a one-dimensional convolution with zero padding, which keeps the length of the input, and
 * the ReLU activation.
 */
function convolve(input: Float32Array, kernel: Tensor, bias: Tensor): Float32Array {
  const [kernelSize, inputDepth, outputDepth] = kernel.shape;
  const length = input.length / inputDepth;
  const padding = Math.floor((kernelSize - 1) / 2);
  const output = new Float32Array(length * outputDepth);

  for (let position = 0; position < length; position += 1) {
    const outputIndex = position * outputDepth;
    const firstOffset = Math.max(0, padding - position);
    const lastOffset = Math.min(kernelSize, length + padding - position);

    output.set(bias.values, outputIndex);
    for (let offset = firstOffset; offset < lastOffset; offset += 1) {
      const inputIndex = (position + offset - padding) * inputDepth;
      for (let channel = 0; channel < inputDepth; channel += 1) {
        const value = input[inputIndex + channel];
        // ReLU leaves many zeros in the output of the previous convolution.
        if (value === 0) {
          continue;
        }
        const kernelIndex = (offset * inputDepth + channel) * outputDepth;
        for (let filter = 0; filter < outputDepth; filter += 1) {
          output[outputIndex + filter] += value * kernel.values[kernelIndex + filter];
        }
      }
    }
    for (let filter = 0; filter < outputDepth; filter += 1) {
      output[outputIndex + filter] = Math.max(0, output[outputIndex + filter]);
    }
  }

  return output;
}
