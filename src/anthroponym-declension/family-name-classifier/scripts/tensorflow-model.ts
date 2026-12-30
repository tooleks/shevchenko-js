import * as path from 'node:path';
import * as tf from './tfjs-node-compat';

const MODEL_FILEPATH = path.join(__dirname, '../artifacts/model.json');

/**
 * Runs the trained model with TensorFlow. The library does not use it: it runs FamilyNameModel.
 */
export class TensorflowModel {
  private readonly model: tf.LayersModel;

  constructor(model: tf.LayersModel) {
    this.model = model;
  }

  static async load(): Promise<TensorflowModel> {
    return new TensorflowModel(await tf.loadLayersModel(`file://${MODEL_FILEPATH}`));
  }

  /**
   * Returns the probability from 0 to 1 that the encoded family name is a noun.
   */
  predict(input: Uint8Array): number {
    return this.predictBatch([input])[0];
  }

  predictBatch(inputs: Uint8Array[]): Float32Array {
    return tf.tidy(() => {
      const output = this.model.predict(
        tf.tensor2d(inputs.map((input) => Array.from(input))),
      ) as tf.Tensor;
      return output.dataSync<'float32'>();
    });
  }
}
