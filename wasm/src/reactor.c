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
static bool initialized;
static char *init_error;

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
static int32_t set_error_from_js(JSValueConst error)
{
    JSValue obj = JS_NewObject(ctx);
    if (JS_IsError(error)) {
        JS_SetPropertyStr(ctx, obj, "name", JS_GetPropertyStr(ctx, error, "name"));
        JS_SetPropertyStr(ctx, obj, "message", JS_GetPropertyStr(ctx, error, "message"));
        JSValue stack = JS_GetPropertyStr(ctx, error, "stack");
        if (JS_IsString(stack))
            JS_SetPropertyStr(ctx, obj, "stack", stack);
        else
            JS_FreeValue(ctx, stack);
    } else {
        JS_SetPropertyStr(ctx, obj, "name", JS_NewString(ctx, "Error"));
        JS_SetPropertyStr(ctx, obj, "message", JS_ToString(ctx, error));
    }
    JSValue json = JS_JSONStringify(ctx, obj, JS_UNDEFINED, JS_UNDEFINED);
    int32_t status = JS_IsString(json)
        ? set_result_from_js_string(STATUS_INTERNAL_ERROR, json)
        : set_result(STATUS_INTERNAL_ERROR, out_of_memory_error, sizeof(out_of_memory_error) - 1);
    JS_FreeValue(ctx, json);
    JS_FreeValue(ctx, obj);
    return status;
}

static int32_t set_error_from_exception(void)
{
    JSValue exception = JS_GetException(ctx);
    int32_t status = set_error_from_js(exception);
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

static int32_t initialize(void)
{
    rt = JS_NewRuntime();
    ctx = rt ? JS_NewContext(rt) : NULL;
    if (!ctx)
        return set_static_error(STATUS_INTERNAL_ERROR,
                                "{\"name\":\"InternalError\",\"message\":\"Could not create the JavaScript runtime.\"}");

    JSValue module = JS_ReadObject(ctx, shevchenko_bytecode, shevchenko_bytecode_size, JS_READ_OBJ_BYTECODE);
    if (JS_IsException(module))
        return set_error_from_exception();
    if (JS_ResolveModule(ctx, module) < 0) {
        JS_FreeValue(ctx, module);
        return set_error_from_exception();
    }
    JSValue evaluated = JS_EvalFunction(ctx, module);
    if (JS_IsException(evaluated))
        return set_error_from_exception();
    run_pending_jobs();
    if (JS_PromiseState(ctx, evaluated) == JS_PROMISE_REJECTED) {
        JSValue reason = JS_PromiseResult(ctx, evaluated);
        int32_t status = set_error_from_js(reason);
        JS_FreeValue(ctx, reason);
        JS_FreeValue(ctx, evaluated);
        return status;
    }
    JS_FreeValue(ctx, evaluated);

    JSValue global = JS_GetGlobalObject(ctx);
    invoke_fn = JS_GetPropertyStr(ctx, global, "__shevchenkoInvoke");
    JS_FreeValue(ctx, global);
    if (!JS_IsFunction(ctx, invoke_fn))
        return set_static_error(STATUS_INTERNAL_ERROR,
                                "{\"name\":\"InternalError\",\"message\":\"The bundle did not register __shevchenkoInvoke.\"}");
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
        return set_error_from_exception();

    /* The library's API is async, so the call is complete only once the job queue is drained. */
    run_pending_jobs();

    JSPromiseStateEnum state = JS_PromiseState(ctx, promise);
    JSValue value = JS_PromiseResult(ctx, promise);
    if (state == JS_PROMISE_FULFILLED) {
        JSValue status_value = JS_GetPropertyUint32(ctx, value, 0);
        JSValue body = JS_GetPropertyUint32(ctx, value, 1);
        int32_t js_status;
        if (JS_ToInt32(ctx, &js_status, status_value) < 0 || !JS_IsString(body))
            status = set_static_error(STATUS_INTERNAL_ERROR,
                                      "{\"name\":\"InternalError\",\"message\":\"Malformed result from the bundle.\"}");
        else
            status = set_result_from_js_string(js_status, body);
        JS_FreeValue(ctx, status_value);
        JS_FreeValue(ctx, body);
    } else if (state == JS_PROMISE_REJECTED) {
        status = set_error_from_js(value);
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
