import * as fs from 'node:fs';
import * as path from 'node:path';
import * as url from 'node:url';
import express from 'express';
import * as shevchenko from 'shevchenko';

const extensions = await loadExtensions();
const meta = { ...loadMeta(), extensions };
const app = express();
const port = process.env.WEBAPI_PORT ?? 3000;

app.use(express.json());

function loadMeta() {
  const fileName = path.join(import.meta.dirname, 'node_modules/shevchenko/package.json');
  const fileContents = fs.readFileSync(fileName);
  const pkg = JSON.parse(fileContents, 'utf-8');
  return { name: pkg.name, version: pkg.version };
}

// Loads every *.mjs file of the extensions directory, in alphabetical order, so a later one wins a shared field.
async function loadExtensions() {
  const dirName = path.join(import.meta.dirname, 'extensions');
  if (!fs.existsSync(dirName)) {
    return [];
  }
  const fileNames = fs
    .readdirSync(dirName)
    .filter((fileName) => fileName.endsWith('.mjs'))
    .sort();
  const extensions = [];
  for (const fileName of fileNames) {
    try {
      const module = await import(url.pathToFileURL(path.join(dirName, fileName)).href);
      if (typeof module.default !== 'function') {
        throw new TypeError('The default export must be the extension factory.');
      }
      let fieldNames = [];
      shevchenko.registerExtension((context) => {
        const extension = module.default(context);
        fieldNames = extension.fieldNames;
        return extension;
      });
      extensions.push({ name: fileName, fieldNames });
    } catch (err) {
      throw new Error(`Could not load the extension ${fileName}.`, { cause: err });
    }
  }
  return extensions;
}

async function resolveGender(anthroponym) {
  if (anthroponym.gender) {
    return anthroponym.gender;
  }
  return shevchenko.detectGender(anthroponym);
}

app.get('/', (req, res, next) => {
  try {
    res.status(200).send(meta);
  } catch (err) {
    next(err);
  }
});

app.post('/nominative', async (req, res, next) => {
  try {
    const output = await shevchenko.inNominative({
      ...req.body,
      gender: await resolveGender(req.body),
    });
    res.status(200).send(output);
  } catch (err) {
    next(err);
  }
});

app.post('/genitive', async (req, res, next) => {
  try {
    const output = await shevchenko.inGenitive({
      ...req.body,
      gender: await resolveGender(req.body),
    });
    res.status(200).send(output);
  } catch (err) {
    next(err);
  }
});

app.post('/dative', async (req, res, next) => {
  try {
    const output = await shevchenko.inDative({
      ...req.body,
      gender: await resolveGender(req.body),
    });
    res.status(200).send(output);
  } catch (err) {
    next(err);
  }
});

app.post('/accusative', async (req, res, next) => {
  try {
    const output = await shevchenko.inAccusative({
      ...req.body,
      gender: await resolveGender(req.body),
    });
    res.status(200).send(output);
  } catch (err) {
    next(err);
  }
});

app.post(['/instrumental', '/ablative'], async (req, res, next) => {
  try {
    const output = await shevchenko.inInstrumental({
      ...req.body,
      gender: await resolveGender(req.body),
    });
    res.status(200).send(output);
  } catch (err) {
    next(err);
  }
});

app.post('/locative', async (req, res, next) => {
  try {
    const output = await shevchenko.inLocative({
      ...req.body,
      gender: await resolveGender(req.body),
    });
    res.status(200).send(output);
  } catch (err) {
    next(err);
  }
});

app.post('/vocative', async (req, res, next) => {
  try {
    const output = await shevchenko.inVocative({
      ...req.body,
      gender: await resolveGender(req.body),
    });
    res.status(200).send(output);
  } catch (err) {
    next(err);
  }
});

app.post('/gender', async (req, res, next) => {
  try {
    const gender = await shevchenko.detectGender(req.body);
    res.status(200).send({ gender });
  } catch (err) {
    next(err);
  }
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof shevchenko.InputValidationError) {
    res.status(422).send({ message: err.message });
  } else {
    console.error(err);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

app.listen(port, () => {
  for (const { name, fieldNames } of extensions) {
    console.log(`Loaded the extension ${name} with the fields: ${fieldNames.join(', ')}.`);
  }
  console.log(`shevchenko.js HTTP API is running on port ${port}.`);
});
