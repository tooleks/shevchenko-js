#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "quickjs.h"

#ifndef SHEVCHENKO_VERSION
#error "SHEVCHENKO_VERSION must be defined, e.g. -DSHEVCHENKO_VERSION=\"3.5.1\""
#endif

#define ABI_VERSION 1

#define EXPORT(name) __attribute__((export_name(#name)))

enum {
    STATUS_OK = 0,
    STATUS_INVALID_INPUT = 1,
    STATUS_INTERNAL_ERROR = 2,
};

extern const uint32_t shevchenko_bytecode_size;
extern const uint8_t shevchenko_bytecode[];

static JSRuntime *rt;
static JSContext *ctx;
static JSValue invoke_fn;
static JSValue load_extension_fn;
static JSValue library_module_source_fn;
static JSValue extension_error_fn;
static bool initialized;
static char *init_error;
static int extension_count;

static const char out_of_memory_error[] = "{\"name\":\"InternalError\",\"message\":\"Out of memory.\"}";
static char *result;
static size_t result_len;
static bool result_owned;

static void clear_result(void)
{
    if (result_owned)
        free(result);
    result = NULL;
    result_len = 0;
    result_owned = false;
}

static int32_t set_result(int32_t status, const char *data, size_t len)
{
    clear_result();
    char *copy = malloc(len ? len : 1);
    if (!copy) {
        result = (char *)out_of_memory_error;
        result_len = sizeof(out_of_memory_error) - 1;
        return STATUS_INTERNAL_ERROR;
    }
    memcpy(copy, data, len);
    result = copy;
    result_len = len;
    result_owned = true;
    return status;
}

static int32_t set_result_from_js_string(int32_t status, JSValueConst value)
{
    size_t len;
    const char *s = JS_ToCStringLen(ctx, &len, value);
    if (!s)
        return set_result(STATUS_INTERNAL_ERROR, out_of_memory_error, sizeof(out_of_memory_error) - 1);
    status = set_result(status, s, len);
    JS_FreeCString(ctx, s);
    return status;
}

/* Serializes {name, message, stack} of a thrown value into the result buffer. */
static int32_t set_error_from_js(int32_t status, JSValueConst error)
{
    JSValue obj = JS_NewObject(ctx);
    if (JS_IsError(error)) {
        JS_SetPropertyStr(ctx, obj, "name", JS_GetPropertyStr(ctx, error, "name"));
        JS_SetPropertyStr(ctx, obj, "message", JS_GetPropertyStr(ctx, error, "message"));
        JSValue stack = JS_GetPropertyStr(ctx, error, "stack");
        size_t stack_len = 0;
        if (JS_IsString(stack)) {
            const char *s = JS_ToCStringLen(ctx, &stack_len, stack);
            JS_FreeCString(ctx, s);
        }
        if (stack_len > 0)
            JS_SetPropertyStr(ctx, obj, "stack", stack);
        else
            JS_FreeValue(ctx, stack);
    } else {
        JS_SetPropertyStr(ctx, obj, "name", JS_NewString(ctx, "Error"));
        JS_SetPropertyStr(ctx, obj, "message", JS_ToString(ctx, error));
    }
    JSValue json = JS_JSONStringify(ctx, obj, JS_UNDEFINED, JS_UNDEFINED);
    status = JS_IsString(json)
        ? set_result_from_js_string(status, json)
        : set_result(STATUS_INTERNAL_ERROR, out_of_memory_error, sizeof(out_of_memory_error) - 1);
    JS_FreeValue(ctx, json);
    JS_FreeValue(ctx, obj);
    return status;
}

static int32_t set_error_from_exception(int32_t status)
{
    JSValue exception = JS_GetException(ctx);
    status = set_error_from_js(status, exception);
    JS_FreeValue(ctx, exception);
    return status;
}

static int32_t set_static_error(int32_t status, const char *json)
{
    return set_result(status, json, strlen(json));
}

static void run_pending_jobs(void)
{
    JSContext *job_ctx;
    while (JS_ExecutePendingJob(rt, &job_ctx) > 0) {
    }
}

/* Extensions may import 'shevchenko', which resolves to the library bundled into this module. */
static JSModuleDef *load_module(JSContext *module_ctx, const char *module_name, void *opaque)
{
    (void)opaque;
    if (strcmp(module_name, "shevchenko") != 0) {
        char message[512];
        snprintf(message, sizeof(message),
                 "An extension can import only 'shevchenko', not '%s'. Bundle its other modules into one file.",
                 module_name);
        JSValue arg = JS_NewString(module_ctx, message);
        JSValue error = JS_Call(module_ctx, extension_error_fn, JS_UNDEFINED, 1, &arg);
        JS_FreeValue(module_ctx, arg);
        if (!JS_IsException(error))
            JS_Throw(module_ctx, error);
        return NULL;
    }

    JSValue source = JS_Call(module_ctx, library_module_source_fn, JS_UNDEFINED, 0, NULL);
    if (JS_IsException(source))
        return NULL;
    size_t len;
    const char *s = JS_ToCStringLen(module_ctx, &len, source);
    JS_FreeValue(module_ctx, source);
    if (!s)
        return NULL;
    JSValue module = JS_Eval(module_ctx, s, len, "shevchenko", JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
    JS_FreeCString(module_ctx, s);
    if (JS_IsException(module))
        return NULL;
    JSModuleDef *m = JS_VALUE_GET_PTR(module);
    JS_FreeValue(module_ctx, module);
    return m;
}

static int32_t initialize(void)
{
    rt = JS_NewRuntime();
    ctx = rt ? JS_NewContext(rt) : NULL;
    if (!ctx)
        return set_static_error(STATUS_INTERNAL_ERROR,
                                "{\"name\":\"InternalError\",\"message\":\"Could not create the JavaScript runtime.\"}");

    JSValue module = JS_ReadObject(ctx, shevchenko_bytecode, shevchenko_bytecode_size, JS_READ_OBJ_BYTECODE);
    if (JS_IsException(module))
        return set_error_from_exception(STATUS_INTERNAL_ERROR);
    if (JS_ResolveModule(ctx, module) < 0) {
        JS_FreeValue(ctx, module);
        return set_error_from_exception(STATUS_INTERNAL_ERROR);
    }
    JSValue evaluated = JS_EvalFunction(ctx, module);
    if (JS_IsException(evaluated))
        return set_error_from_exception(STATUS_INTERNAL_ERROR);
    run_pending_jobs();
    if (JS_PromiseState(ctx, evaluated) == JS_PROMISE_REJECTED) {
        JSValue reason = JS_PromiseResult(ctx, evaluated);
        int32_t status = set_error_from_js(STATUS_INTERNAL_ERROR, reason);
        JS_FreeValue(ctx, reason);
        JS_FreeValue(ctx, evaluated);
        return status;
    }
    JS_FreeValue(ctx, evaluated);

    JSValue global = JS_GetGlobalObject(ctx);
    JSValue bundle = JS_GetPropertyStr(ctx, global, "__shevchenko");
    JS_FreeValue(ctx, global);
    invoke_fn = JS_GetPropertyStr(ctx, bundle, "invoke");
    load_extension_fn = JS_GetPropertyStr(ctx, bundle, "loadExtension");
    library_module_source_fn = JS_GetPropertyStr(ctx, bundle, "libraryModuleSource");
    extension_error_fn = JS_GetPropertyStr(ctx, bundle, "extensionError");
    JS_FreeValue(ctx, bundle);
    if (!JS_IsFunction(ctx, invoke_fn) || !JS_IsFunction(ctx, load_extension_fn) ||
        !JS_IsFunction(ctx, library_module_source_fn) || !JS_IsFunction(ctx, extension_error_fn))
        return set_static_error(STATUS_INTERNAL_ERROR,
                                "{\"name\":\"InternalError\",\"message\":\"The bundle did not register __shevchenko.\"}");

    JS_SetModuleLoaderFunc(rt, NULL, load_module, NULL);
    return STATUS_OK;
}

/* Initialization runs once; a failure is kept and reported by every later call. */
static int32_t ensure_initialized(void)
{
    if (initialized)
        return init_error ? set_static_error(STATUS_INTERNAL_ERROR, init_error) : STATUS_OK;
    initialized = true;
    int32_t status = initialize();
    if (status != STATUS_OK) {
        init_error = malloc(result_len + 1);
        if (init_error) {
            memcpy(init_error, result, result_len);
            init_error[result_len] = '\0';
        }
    }
    return status;
}

static bool is_valid_utf8(const uint8_t *s, size_t len)
{
    size_t i = 0;
    while (i < len) {
        uint8_t c = s[i];
        if (c < 0x80) {
            i += 1;
            continue;
        }
        size_t n;
        uint32_t code;
        uint32_t min;
        if ((c & 0xe0) == 0xc0) {
            n = 1, code = c & 0x1f, min = 0x80;
        } else if ((c & 0xf0) == 0xe0) {
            n = 2, code = c & 0x0f, min = 0x800;
        } else if ((c & 0xf8) == 0xf0) {
            n = 3, code = c & 0x07, min = 0x10000;
        } else {
            return false;
        }
        if (len - i <= n)
            return false;
        for (size_t k = 1; k <= n; k++) {
            if ((s[i + k] & 0xc0) != 0x80)
                return false;
            code = (code << 6) | (s[i + k] & 0x3f);
        }
        if (code < min || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
            return false;
        i += n + 1;
    }
    return true;
}

/* Reads the [status, body] pair that the bundle's functions return into the result buffer. */
static int32_t set_result_from_pair(JSValueConst pair)
{
    JSValue status_value = JS_GetPropertyUint32(ctx, pair, 0);
    JSValue body = JS_GetPropertyUint32(ctx, pair, 1);
    int32_t status;
    if (JS_ToInt32(ctx, &status, status_value) < 0 || !JS_IsString(body))
        status = set_static_error(STATUS_INTERNAL_ERROR,
                                  "{\"name\":\"InternalError\",\"message\":\"Malformed result from the bundle.\"}");
    else
        status = set_result_from_js_string(status, body);
    JS_FreeValue(ctx, status_value);
    JS_FreeValue(ctx, body);
    return status;
}

static int32_t invoke(const char *function_name, const uint8_t *input, size_t len)
{
    int32_t status = ensure_initialized();
    if (status != STATUS_OK)
        return status;
    if (!is_valid_utf8(input, len))
        return set_static_error(STATUS_INVALID_INPUT,
                                "{\"name\":\"EncodingError\",\"message\":\"The input is not valid UTF-8.\"}");

    JSValue args[2] = {
        JS_NewString(ctx, function_name),
        JS_NewStringLen(ctx, (const char *)input, len),
    };
    JSValue promise = JS_Call(ctx, invoke_fn, JS_UNDEFINED, 2, args);
    JS_FreeValue(ctx, args[0]);
    JS_FreeValue(ctx, args[1]);
    if (JS_IsException(promise))
        return set_error_from_exception(STATUS_INTERNAL_ERROR);

    /* The library's API is async, so the call is complete only once the job queue is drained. */
    run_pending_jobs();

    JSPromiseStateEnum state = JS_PromiseState(ctx, promise);
    JSValue value = JS_PromiseResult(ctx, promise);
    if (state == JS_PROMISE_FULFILLED) {
        status = set_result_from_pair(value);
    } else if (state == JS_PROMISE_REJECTED) {
        status = set_error_from_js(STATUS_INTERNAL_ERROR, value);
    } else {
        status = set_static_error(STATUS_INTERNAL_ERROR,
                                  "{\"name\":\"InternalError\",\"message\":\"The call did not settle.\"}");
    }
    JS_FreeValue(ctx, value);
    JS_FreeValue(ctx, promise);
    return status;
}

EXPORT(alloc)
void *shevchenko_alloc(size_t size)
{
    return malloc(size ? size : 1);
}

EXPORT(free)
void shevchenko_free(void *ptr)
{
    free(ptr);
}

EXPORT(result_ptr)
const char *shevchenko_result_ptr(void)
{
    return result;
}

EXPORT(result_len)
size_t shevchenko_result_len(void)
{
    return result_len;
}

EXPORT(abi_version)
int32_t shevchenko_abi_version(void)
{
    return ABI_VERSION;
}

EXPORT(version)
int32_t shevchenko_version(void)
{
    char json[64];
    int len = snprintf(json, sizeof(json), "\"%s\"", SHEVCHENKO_VERSION);
    return set_result(STATUS_OK, json, (size_t)len);
}

EXPORT(init)
int32_t shevchenko_init(void)
{
    int32_t status = ensure_initialized();
    if (status == STATUS_OK)
        clear_result();
    return status;
}

/* Errors here come from the extension, so they are invalid input. */
EXPORT(load_extension)
int32_t shevchenko_load_extension(const uint8_t *source, size_t len)
{
    int32_t status = ensure_initialized();
    if (status != STATUS_OK)
        return status;
    if (!is_valid_utf8(source, len))
        return set_static_error(STATUS_INVALID_INPUT,
                                "{\"name\":\"EncodingError\",\"message\":\"The input is not valid UTF-8.\"}");

    /* JS_Eval reads the source up to a terminating zero byte, which the host's buffer does not have. */
    char *code = malloc(len + 1);
    if (!code)
        return set_result(STATUS_INTERNAL_ERROR, out_of_memory_error, sizeof(out_of_memory_error) - 1);
    memcpy(code, source, len);
    code[len] = '\0';
    char module_name[32];
    snprintf(module_name, sizeof(module_name), "extension-%d.js", ++extension_count);
    JSValue module = JS_Eval(ctx, code, len, module_name, JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
    free(code);
    if (JS_IsException(module))
        return set_error_from_exception(STATUS_INVALID_INPUT);
    JSModuleDef *m = JS_VALUE_GET_PTR(module);
    if (JS_ResolveModule(ctx, module) < 0) {
        JS_FreeValue(ctx, module);
        return set_error_from_exception(STATUS_INVALID_INPUT);
    }
    JSValue evaluated = JS_EvalFunction(ctx, module);
    if (JS_IsException(evaluated))
        return set_error_from_exception(STATUS_INVALID_INPUT);
    run_pending_jobs();
    JSPromiseStateEnum state = JS_PromiseState(ctx, evaluated);
    if (state == JS_PROMISE_REJECTED) {
        JSValue reason = JS_PromiseResult(ctx, evaluated);
        status = set_error_from_js(STATUS_INVALID_INPUT, reason);
        JS_FreeValue(ctx, reason);
        JS_FreeValue(ctx, evaluated);
        return status;
    }
    JS_FreeValue(ctx, evaluated);
    if (state == JS_PROMISE_PENDING)
        return set_static_error(STATUS_INVALID_INPUT,
                                "{\"name\":\"ExtensionError\",\"message\":\"The extension module did not finish loading.\"}");

    JSValue namespace = JS_GetModuleNamespace(ctx, m);
    if (JS_IsException(namespace))
        return set_error_from_exception(STATUS_INTERNAL_ERROR);
    JSValue factory = JS_GetPropertyStr(ctx, namespace, "default");
    JS_FreeValue(ctx, namespace);
    JSValue pair = JS_Call(ctx, load_extension_fn, JS_UNDEFINED, 1, &factory);
    JS_FreeValue(ctx, factory);
    if (JS_IsException(pair))
        return set_error_from_exception(STATUS_INTERNAL_ERROR);
    status = set_result_from_pair(pair);
    JS_FreeValue(ctx, pair);
    return status;
}

#define DECLENSION_FUNCTION(name)                                   \
    EXPORT(name)                                                    \
    int32_t shevchenko_##name(const uint8_t *input, size_t len)     \
    {                                                               \
        return invoke(#name, input, len);                           \
    }

DECLENSION_FUNCTION(in_nominative)
DECLENSION_FUNCTION(in_genitive)
DECLENSION_FUNCTION(in_dative)
DECLENSION_FUNCTION(in_accusative)
DECLENSION_FUNCTION(in_instrumental)
DECLENSION_FUNCTION(in_locative)
DECLENSION_FUNCTION(in_vocative)
DECLENSION_FUNCTION(detect_gender)
