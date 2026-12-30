import { describe, expect, it } from 'vitest';
import { ALPHABET_SIZE } from '../../language';
import modelBundle from './artifacts/model.bundle.json';
import { decodeTensor } from './model-bundle-loader';
import { MODEL_INPUT_SIZE } from './model-config';

describe('decodeTensor', () => {
  it('should decode little-endian 16-bit signed integers and scale them', () => {
    const data = Buffer.from([0x01, 0x00, 0xff, 0xff, 0x00, 0x01, 0xff, 0x7f]).toString('base64');

    const result = decodeTensor({ shape: [2, 2], scale: 0.5, data });

    expect(result.shape).toStrictEqual([2, 2]);
    expect(Array.from(result.values)).toStrictEqual([0.5, -0.5, 128, 16383.5]);
  });

  it.each(Object.entries(modelBundle))('should decode all weights of %s', (_, encodedTensor) => {
    const result = decodeTensor(encodedTensor);

    expect(result.values).toHaveLength(result.shape.reduce((size, length) => size * length, 1));
    expect(result.values.every(Number.isFinite)).toBe(true);
  });
});

describe('model bundle', () => {
  it('should match the encoding of family names', () => {
    expect(modelBundle.embedding.shape[0]).toBe(ALPHABET_SIZE + 1);
    expect(modelBundle.outputKernel.shape[0]).toBe(
      MODEL_INPUT_SIZE * modelBundle.secondConvolutionBias.shape[0],
    );
  });
});
