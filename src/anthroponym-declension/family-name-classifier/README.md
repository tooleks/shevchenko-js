# Family Name Classifier Module

This module implements part of speech (also known as word class) recognition of Ukrainian family names.

The word class recognition is performed by [TensorFlow](https://www.tensorflow.org/js) model trained on more than 40K Ukrainian family names. The dataset consists of feminine family names ending in `-a`, `-я` and masculine family names ending in `-их`, `-ой`, `-ий`, `-ій`.

TensorFlow.js is used only to train the model. The library runs the model with `FamilyNameModel`, which reads the weights from `artifacts/model.bundle.json`. It rounds the intermediate results to float32 in the same places as TensorFlow.js, so the output is the same.

## Update the model

After training the model, compare `FamilyNameModel` with TensorFlow.js on all the family names from the datasets.

```
npm run test:model
```

New weights and layer sizes up to 48 need no code changes. TensorFlow.js sums larger layers in blocks of 48, so the outputs differ in the last digit: compare them with a tolerance in `family-name-model.test.ts`. If the layers or their settings change, `FamilyNameModel` throws an error until it supports them.
