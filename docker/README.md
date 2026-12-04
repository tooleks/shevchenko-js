# shevchenko.js Docker (HTTP API)

The `tooleks/shevchenko` image runs shevchenko.js as an HTTP service. Use it to decline Ukrainian personal names over HTTP from any language.

## Installation

Pull the image:

```bash
docker pull tooleks/shevchenko
```

Start the container:

```bash
docker run --name shevchenko -p 3000:3000 -d tooleks/shevchenko
```

Check that the API runs:

```bash
wget -qO- http://localhost:3000/
```

```json
{"name":"shevchenko","version":"X.X.X","extensions":[]}
```

The API uses port 3000. To use a different port, set `WEBAPI_PORT`:

```bash
docker run --name shevchenko -e WEBAPI_PORT=8080 -p 8080:8080 -d tooleks/shevchenko
```

## Public endpoints

```text
http://localhost:3000/nominative
http://localhost:3000/genitive
http://localhost:3000/dative
http://localhost:3000/accusative
http://localhost:3000/instrumental
http://localhost:3000/locative
http://localhost:3000/vocative
http://localhost:3000/gender
```

The request and response bodies follow the [JavaScript API](https://shevchenko-js.tooleks.com/api-spec/).

## Examples

### Name declension

Declines a name in the vocative case.

#### HTTP request

```http
POST /vocative HTTP/1.1
Host: localhost:3000
Content-Type: application/json

{
  "gender": "masculine",
  "givenName": "Тарас",
  "patronymicName": "Григорович",
  "familyName": "Шевченко"
}
```

#### HTTP response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{
  "givenName": "Тарасе",
  "patronymicName": "Григоровичу",
  "familyName": "Шевченку"
}
```

### Declension with gender detection

Declines a name without a grammatical gender in the request.

#### HTTP request

```http
POST /vocative HTTP/1.1
Host: localhost:3000
Content-Type: application/json

{
  "givenName": "Лариса",
  "patronymicName": "Петрівна",
  "familyName": "Косач-Квітка"
}
```

#### HTTP response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{
  "givenName": "Ларисо",
  "patronymicName": "Петрівно",
  "familyName": "Косач-Квітко"
}
```

### Grammatical gender detection

Detects the grammatical gender of a name.

#### HTTP request

```http
POST /gender HTTP/1.1
Host: localhost:3000
Content-Type: application/json

{
  "givenName": "Лариса",
  "patronymicName": "Петрівна",
  "familyName": "Косач-Квітка"
}
```

#### HTTP response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{
  "gender": "feminine"
}
```

If the API cannot detect the gender, `gender` is `null`.

## Errors

If the request is not valid, the API returns status 422. The `message` field gives the reason. If the API fails, for example because an extension throws an error, it returns status 500 with `{"message":"Internal Server Error"}`.

### Invalid request

Declines a name when the API cannot detect its grammatical gender.

#### HTTP request

```http
POST /vocative HTTP/1.1
Host: localhost:3000
Content-Type: application/json

{
  "familyName": "Шевченко"
}
```

#### HTTP response

```http
HTTP/1.1 422 Unprocessable Entity
Content-Type: application/json; charset=utf-8

{
  "message": "The \"gender\" parameter must be one of the following: \"masculine\", \"feminine\"."
}
```

## Extensions

An extension adds fields that the API declines together with the name.

An extension is a single JavaScript file in the same [format](https://github.com/tooleks/shevchenko-js/tree/main/wasm#extension-format) as for the WebAssembly module.

Put the `.mjs` files of your extensions into a directory, and mount this directory to `/app/extensions`. The API ignores all other files.

```bash
docker run --name shevchenko -p 3000:3000 -v "$PWD/extensions":/app/extensions:ro -d tooleks/shevchenko
```

The extensions load when the container starts, in the alphabetical order of their file names. If two extensions return the same field, the response has the value from the extension that loaded last. If an extension cannot load, the container stops with an error.

`GET /` lists the loaded extensions and their fields:

```json
{"name":"shevchenko","version":"X.X.X","extensions":[{"name":"custom-field-extension.mjs","fieldNames":["customField"]}]}
```

### Extension field declension

Declines a field that an extension adds.

#### HTTP request

```http
POST /instrumental HTTP/1.1
Host: localhost:3000
Content-Type: application/json

{
  "gender": "masculine",
  "givenName": "Тарас",
  "familyName": "Шевченко",
  "customField": "друг"
}
```

#### HTTP response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{
  "givenName": "Тарасом",
  "familyName": "Шевченком",
  "customField": "другом"
}
```
