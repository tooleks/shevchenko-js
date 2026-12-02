# shevchenko.js Docker (HTTP API)

`tooleks/shevchenko` runs shevchenko.js as an HTTP service, so any language can decline Ukrainian personal names over HTTP.

## Installation

Pull the image.

```bash
docker pull tooleks/shevchenko
```

Start the container.

```bash
docker run --name shevchenko -p 3000:3000 -d tooleks/shevchenko
```

Check that the API is running.

```bash
wget -qO- http://localhost:3000/
```

```json
{"name":"shevchenko","version":"X.X.X","extensions":[]}
```

The API listens on port 3000. Set `WEBAPI_PORT` to use another port.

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

Declines a name without giving its grammatical gender.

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

If the gender cannot be detected, `gender` is `null`.

## Errors

If the request is invalid, the API responds with status 422 and the reason in `message`. If the API fails, for example when an extension throws, it responds with status 500 and `{"message":"Internal Server Error"}`.

### Invalid request

Declines a name whose grammatical gender cannot be detected.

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

Extensions add fields that the API declines together with the name.

An extension is one file in the [format of the WebAssembly module](https://github.com/tooleks/shevchenko-js/tree/main/wasm#extension-format), so the same file works with both.

Put the `.mjs` files of your extensions into a directory and mount it to `/app/extensions`. Other files are ignored.

```bash
docker run --name shevchenko -p 3000:3000 -v "$PWD/extensions":/app/extensions:ro -d tooleks/shevchenko
```

The extensions load when the container starts, in alphabetical order of their file names. If two of them return the same field, the response has the value of the later one. If an extension cannot be loaded, the container stops with an error.

`GET /` lists the loaded extensions and their fields.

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
