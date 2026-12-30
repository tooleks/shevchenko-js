import modelBundle from './artifacts/model.bundle.json';
import { FamilyNameModel, Tensor } from './family-name-model';
import { EncodedTensor, ModelBundle } from './model-bundle';

// Use Buffer on Node.js instead of atob
const useNodeBuffer = typeof Buffer !== 'undefined' && typeof atob === 'undefined';

/**
 * Decodes a base64 string as an ArrayBuffer.
 */
export function base64StringToArrayBuffer(str: string): ArrayBuffer {
  if (useNodeBuffer) {
    const buf = Buffer.from(str, 'base64');
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }

  const s = atob(str);
  const buffer = new Uint8Array(s.length);
  for (let i = 0; i < s.length; ++i) {
    buffer[i] = s.charCodeAt(i);
  }
  return buffer.buffer;
}

export function decodeTensor({ shape, scale, data }: EncodedTensor): Tensor {
  const view = new DataView(base64StringToArrayBuffer(data));
  const values = new Float32Array(view.byteLength / Int16Array.BYTES_PER_ELEMENT);
  for (let index = 0; index < values.length; index += 1) {
    values[index] = view.getInt16(index * Int16Array.BYTES_PER_ELEMENT, true) * scale;
  }
  return { shape, values };
}

export class ModelBundleLoader {
  /**
   * Creates the model from the bundle in the artifacts directory.
   */
  load(): FamilyNameModel {
    const bundle: ModelBundle = modelBundle;
    return new FamilyNameModel({
      embedding: decodeTensor(bundle.embedding),
      firstConvolutionKernel: decodeTensor(bundle.firstConvolutionKernel),
      firstConvolutionBias: decodeTensor(bundle.firstConvolutionBias),
      secondConvolutionKernel: decodeTensor(bundle.secondConvolutionKernel),
      secondConvolutionBias: decodeTensor(bundle.secondConvolutionBias),
      outputKernel: decodeTensor(bundle.outputKernel),
      outputBias: decodeTensor(bundle.outputBias),
    });
  }
}
