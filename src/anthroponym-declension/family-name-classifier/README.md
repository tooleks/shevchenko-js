# Family Name Classifier Module

This module implements part of speech (also known as word class) recognition of Ukrainian family names.

The word class recognition is performed by a small convolutional neural network trained on more than 40K Ukrainian family names. The dataset consists of feminine family names ending in `-a`, `-я` and masculine family names ending in `-их`, `-ой`, `-ий`, `-ій`.

The network is trained with [TensorFlow.js](https://www.tensorflow.org/js). The library itself does not depend on TensorFlow.js: [family-name-model.ts](family-name-model.ts) runs the trained network in plain JavaScript.

## Dataset

[datasets/training.csv](datasets/training.csv) has the following columns:

| Column | Contents |
| --- | --- |
| `Family Name` | The family name in lower case |
| `Word Class` | `noun` or `adjective`. The class that the library uses |
| `Alternative Word Class` | The other class if the family name is used with both, empty otherwise. The scripts do not read it |

## Update the model

Run the following commands from the repository root.

Measure the accuracy on unseen family names. The script splits the dataset into five parts, trains the model on four of them and checks it on the fifth, once for each part. It does not change any files:

```
npx ts-node --transpile-only src/anthroponym-declension/family-name-classifier/scripts/cross-validate-model.ts
```

Add a list of epochs, for example `65,80,100`, to see the accuracy after each of them. Run the script before and after a change in the model or its training. The number of errors differs by up to about 40 between runs of the same model, so a smaller difference means nothing.

Train the model on the whole dataset and save it to [artifacts](artifacts), both for TensorFlow.js (`model.json`, `weights.bin`) and for the library (`model.bundle.json`):

```
npx ts-node --transpile-only src/anthroponym-declension/family-name-classifier/scripts/train-model.ts
```

Check that the library predicts the same as TensorFlow.js. The script runs both on all known family names and prints the differences and the time per family name:

```
npx ts-node --transpile-only src/anthroponym-declension/family-name-classifier/scripts/compare-models.ts
```

Save the family names from the dataset that the model classifies incorrectly to [cache/incorrect-predictions.json](cache/incorrect-predictions.json). The library takes their word class from this file:

```
npx ts-node --transpile-only src/anthroponym-declension/family-name-classifier/scripts/cache-incorrect-predictions.ts
```

After a change in the dataset, the last command is enough to update the word classes of the family names in it.
