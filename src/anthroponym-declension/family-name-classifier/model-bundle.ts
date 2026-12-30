import { FamilyNameModelWeights } from './family-name-model';

export type EncodedTensor = {
  shape: number[];
  /**
   * The number by which the encoded integers are multiplied to get the values.
   */
  scale: number;
  /**
   * Little-endian 16-bit signed integers encoded as a base64 string.
   */
  data: string;
};

export type ModelBundle = Record<keyof FamilyNameModelWeights, EncodedTensor>;
