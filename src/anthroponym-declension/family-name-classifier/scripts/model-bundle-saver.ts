import { writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { EncodedTensor, ModelBundle } from '../model-bundle';
import * as tf from './tfjs-node-compat';

const MODEL_BUNDLE_FILEPATH = path.join(__dirname, '../artifacts/model.bundle.json');
const MAX_INTEGER = 0x7fff;

export function encodeTensor(tensor: tf.Tensor): EncodedTensor {
  const values = tensor.dataSync<'float32'>();
  const scale = values.reduce((max, value) => Math.max(max, Math.abs(value)), 0) / MAX_INTEGER;
  const buffer = Buffer.alloc(values.length * Int16Array.BYTES_PER_ELEMENT);
  values.forEach((value, index) => {
    buffer.writeInt16LE(Math.round(value / scale), index * Int16Array.BYTES_PER_ELEMENT);
  });
  return { shape: tensor.shape, scale, data: buffer.toString('base64') };
}

/**
 * Saves the weights of a trained model to the artifacts directory in JSON format.
 */
export async function saveModelBundle(model: tf.LayersModel): Promise<void> {
  const [
    embedding,
    firstConvolutionKernel,
    firstConvolutionBias,
    secondConvolutionKernel,
    secondConvolutionBias,
    outputKernel,
    outputBias,
  ] = model.getWeights().map(encodeTensor);

  const modelBundle: ModelBundle = {
    embedding,
    firstConvolutionKernel,
    firstConvolutionBias,
    secondConvolutionKernel,
    secondConvolutionBias,
    outputKernel,
    outputBias,
  };

  await writeFile(MODEL_BUNDLE_FILEPATH, JSON.stringify(modelBundle, null, 2), 'utf-8');
}
