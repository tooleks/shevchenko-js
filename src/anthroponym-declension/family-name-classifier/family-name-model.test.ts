import { describe, expect, it } from 'vitest';
import { FamilyNameModel, Tensor } from './family-name-model';

function tensor(shape: number[], values: number[]): Tensor {
  return { shape, values: Float32Array.from(values) };
}

const identityConvolutionKernel = tensor([1, 1, 1], [1]);
const zeroBias = tensor([1], [0]);

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

describe('FamilyNameModel', () => {
  describe('predict', () => {
    it('should replace the letter codes with their embeddings', () => {
      const model = new FamilyNameModel({
        embedding: tensor([3, 2], [0, 0, 1, 2, 3, 4]),
        firstConvolutionKernel: tensor([1, 2, 1], [1, 1]),
        firstConvolutionBias: zeroBias,
        secondConvolutionKernel: identityConvolutionKernel,
        secondConvolutionBias: zeroBias,
        outputKernel: tensor([2, 1], [1, 0.1]),
        outputBias: zeroBias,
      });

      expect(model.predict(Uint8Array.of(1, 2))).toBeCloseTo(sigmoid(3 + 0.7), 6);
      expect(model.predict(Uint8Array.of(2, 1))).toBeCloseTo(sigmoid(7 + 0.3), 6);
    });

    it('should convolve the neighbouring letters and pad the edges with zeros', () => {
      const model = new FamilyNameModel({
        embedding: tensor([4, 1], [0, 1, 2, 3]),
        firstConvolutionKernel: tensor([3, 1, 1], [1, 10, 100]),
        firstConvolutionBias: zeroBias,
        secondConvolutionKernel: identityConvolutionKernel,
        secondConvolutionBias: zeroBias,
        outputKernel: tensor([3, 1], [0.001, 0.01, -0.01]),
        outputBias: zeroBias,
      });

      // The convolution outputs are 10 + 200, 1 + 20 + 300 and 2 + 30.
      const expected = sigmoid(0.21 + 3.21 - 0.32);
      expect(model.predict(Uint8Array.of(1, 2, 3))).toBeCloseTo(expected, 6);
    });

    it('should replace negative convolution outputs with zeros', () => {
      const model = new FamilyNameModel({
        embedding: tensor([2, 1], [0, 1]),
        firstConvolutionKernel: tensor([1, 1, 2], [-1, 1]),
        firstConvolutionBias: tensor([2], [0.5, 0.5]),
        secondConvolutionKernel: tensor([1, 2, 1], [10, 1]),
        secondConvolutionBias: tensor([1], [-1]),
        outputKernel: tensor([1, 1], [2]),
        outputBias: tensor([1], [-0.5]),
      });

      expect(model.predict(Uint8Array.of(1))).toBeCloseTo(sigmoid(2 * 0.5 - 0.5), 6);
    });
  });
});
