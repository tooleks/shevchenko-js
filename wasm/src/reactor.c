#include <stdarg.h>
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

#define MAX_JSON_DEPTH 64

/*
 * QuickJS counts only the stack in linear memory, but the host's own stack grows too and runs out first at the default
 * 1 MiB, which traps. 256 KiB allows about 780 nested JavaScript calls and throws a RangeError on hosts with a 512 KiB
 * stack. Recursion in QuickJS's parsers and JSON uses no linear memory, so this limit does not stop it.
 */
#define JS_STACK_SIZE (256 * 1024)

#define STRINGIFY_(x) #x
#define STRINGIFY(x) STRINGIFY_(x)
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
static JSValue extension_error_fn;
static bool initialized;
static const char *init_error;
static int extension_count;

static const char out_of_memory_error[] = "{\"name\":\"InternalError\",\"message\":\"Out of memory.\"}";
static const char unreadable_value_message[] = "The thrown value could not be read.";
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

static void drop_exception(void)
{
    JS_FreeValue(ctx, JS_GetException(ctx));
}

/* Takes ownership of value. A getter or toString that throws gives the fallback instead. */
static JSValue to_string_or(JSValue value, const char *fallback)
{
    JSValue string = JS_IsException(value) ? JS_EXCEPTION : JS_ToString(ctx, value);
    JS_FreeValue(ctx, value);
    if (!JS_IsException(string))
        return string;
    drop_exception();
    return JS_NewString(ctx, fallback);
}

/* Serializes {name, message, stack} of a thrown value into the result buffer. */
static int32_t set_error_from_js(int32_t status, JSValueConst error)
{
    /* Without a prototype, setters and toJSON that an extension adds to Object.prototype do not run here. */
    JSValue obj = JS_NewObjectProto(ctx, JS_NULL);
    if (JS_IsError(error)) {
        JS_SetPropertyStr(ctx, obj, "name", to_string_or(JS_GetPropertyStr(ctx, error, "name"), "Error"));
        JS_SetPropertyStr(ctx, obj, "message",
                          to_string_or(JS_GetPropertyStr(ctx, error, "message"), unreadable_value_message));
        JSValue stack = JS_GetPropertyStr(ctx, error, "stack");
        if (JS_IsException(stack))
            drop_exception();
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
        JS_SetPropertyStr(ctx, obj, "message", to_string_or(JS_DupValue(ctx, error), unreadable_value_message));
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
    int ret;
    while ((ret = JS_ExecutePendingJob(rt, &job_ctx)) != 0) {
        /* A failed job leaves its exception in the context: drop it and run the rest of the queue. */
        if (ret < 0)
            JS_FreeValue(job_ctx, JS_GetException(job_ctx));
    }
}

__attribute__((format(printf, 2, 3)))
static void throw_extension_error(JSContext *error_ctx, const char *format, ...)
{
    char message[512];
    va_list args;
    va_start(args, format);
    vsnprintf(message, sizeof(message), format, args);
    va_end(args);
    JSValue arg = JS_NewString(error_ctx, message);
    JSValue error = JS_Call(error_ctx, extension_error_fn, JS_UNDEFINED, 1, &arg);
    JS_FreeValue(error_ctx, arg);
    if (!JS_IsException(error))
        JS_Throw(error_ctx, error);
}

/*
 * QuickJS looks the normalized name up among the loaded modules before it calls load_module, and they include
 * the bundle and earlier extensions, so every import but 'shevchenko' is rejected here.
 * The specifier is kept as written, so an error names the import the extension's author can find.
 */
static char *normalize_module_name(JSContext *module_ctx, const char *base_name, const char *module_name,
                                   void *opaque)
{
    (void)base_name;
    (void)opaque;
    if (strcmp(module_name, "shevchenko") != 0) {
        throw_extension_error(
            module_ctx, "An extension can import only 'shevchenko', not '%s'. Bundle its other modules into one file.",
            module_name);
        return NULL;
    }
    return js_strdup(module_ctx, module_name);
}

/* 'shevchenko' is loaded at initialization, so this runs only for an import of it with import attributes. */
static JSModuleDef *load_module(JSContext *module_ctx, const char *module_name, void *opaque)
{
    (void)opaque;
    throw_extension_error(module_ctx, "Import '%s' without import attributes.", module_name);
    return NULL;
}

/* Links and runs a compiled module. On failure, the error is in the result buffer. */
static int32_t run_module(JSValue module, int32_t error_status, const char *pending_error)
{
    if (JS_ResolveModule(ctx, module) < 0) {
        JS_FreeValue(ctx, module);
        return set_error_from_exception(error_status);
    }
    JSValue evaluated = JS_EvalFunction(ctx, module);
    if (JS_IsException(evaluated))
        return set_error_from_exception(error_status);
    run_pending_jobs();
    JSPromiseStateEnum state = JS_PromiseState(ctx, evaluated);
    int32_t status = STATUS_OK;
    if (state == JS_PROMISE_REJECTED) {
        JSValue reason = JS_PromiseResult(ctx, evaluated);
        status = set_error_from_js(error_status, reason);
        JS_FreeValue(ctx, reason);
    } else if (state == JS_PROMISE_PENDING) {
        status = set_static_error(error_status, pending_error);
    }
    JS_FreeValue(ctx, evaluated);
    return status;
}

/*
 * Evaluates the 'shevchenko' module that extensions import, then removes the global it reads, so extensions
 * reach neither the bundle's internals nor the library's registerExtension.
 */
static int32_t load_library_module(JSValueConst library_module_source_fn)
{
    JSValue source = JS_Call(ctx, library_module_source_fn, JS_UNDEFINED, 0, NULL);
    if (JS_IsException(source))
        return set_error_from_exception(STATUS_INTERNAL_ERROR);
    size_t len;
    const char *s = JS_ToCStringLen(ctx, &len, source);
    JS_FreeValue(ctx, source);
    if (!s)
        return set_error_from_exception(STATUS_INTERNAL_ERROR);
    JSValue module = JS_Eval(ctx, s, len, "shevchenko", JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
    JS_FreeCString(ctx, s);
    if (JS_IsException(module))
        return set_error_from_exception(STATUS_INTERNAL_ERROR);
    int32_t status = run_module(
        module, STATUS_INTERNAL_ERROR,
        "{\"name\":\"InternalError\",\"message\":\"The 'shevchenko' module did not finish loading.\"}");
    if (status != STATUS_OK)
        return status;

    JSValue global = JS_GetGlobalObject(ctx);
    JSAtom name = JS_NewAtom(ctx, "__shevchenko");
    int deleted = JS_DeleteProperty(ctx, global, name, 0);
    JS_FreeAtom(ctx, name);
    JS_FreeValue(ctx, global);
    return deleted < 0 ? set_error_from_exception(STATUS_INTERNAL_ERROR) : STATUS_OK;
}

static int32_t initialize(void)
{
    rt = JS_NewRuntime();
    ctx = rt ? JS_NewContext(rt) : NULL;
    if (!ctx)
        return set_static_error(STATUS_INTERNAL_ERROR,
                                "{\"name\":\"InternalError\",\"message\":\"Could not create the JavaScript runtime.\"}");
    JS_SetMaxStackSize(rt, JS_STACK_SIZE);

    JSValue module = JS_ReadObject(ctx, shevchenko_bytecode, shevchenko_bytecode_size, JS_READ_OBJ_BYTECODE);
    if (JS_IsException(module))
        return set_error_from_exception(STATUS_INTERNAL_ERROR);
    int32_t status = run_module(
        module, STATUS_INTERNAL_ERROR,
        "{\"name\":\"InternalError\",\"message\":\"The bundle did not finish loading.\"}");
    if (status != STATUS_OK)
        return status;

    JSValue global = JS_GetGlobalObject(ctx);
    JSValue bundle = JS_GetPropertyStr(ctx, global, "__shevchenko");
    JS_FreeValue(ctx, global);
    invoke_fn = JS_GetPropertyStr(ctx, bundle, "invoke");
    load_extension_fn = JS_GetPropertyStr(ctx, bundle, "loadExtension");
    extension_error_fn = JS_GetPropertyStr(ctx, bundle, "extensionError");
    JSValue library_module_source_fn = JS_GetPropertyStr(ctx, bundle, "libraryModuleSource");
    JS_FreeValue(ctx, bundle);
    if (!JS_IsFunction(ctx, invoke_fn) || !JS_IsFunction(ctx, load_extension_fn) ||
        !JS_IsFunction(ctx, library_module_source_fn) || !JS_IsFunction(ctx, extension_error_fn)) {
        JS_FreeValue(ctx, library_module_source_fn);
        return set_static_error(STATUS_INTERNAL_ERROR,
                                "{\"name\":\"InternalError\",\"message\":\"The bundle did not register __shevchenko.\"}");
    }

    status = load_library_module(library_module_source_fn);
    JS_FreeValue(ctx, library_module_source_fn);
    if (status != STATUS_OK)
        return status;

    JS_SetModuleLoaderFunc(rt, normalize_module_name, load_module, NULL);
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
        char *copy = malloc(result_len + 1);
        if (copy) {
            memcpy(copy, result, result_len);
            copy[result_len] = '\0';
        }
        init_error = copy ? copy : out_of_memory_error;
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

/*
 * JSON.parse recurses once per level of nesting on the host's stack only, so JS_STACK_SIZE does not stop it and deep
 * input traps. The input is a flat object, so deeper input is rejected before it is parsed.
 */
static bool exceeds_json_depth(const uint8_t *s, size_t len)
{
    size_t depth = 0;
    bool in_string = false;
    for (size_t i = 0; i < len; i++) {
        uint8_t c = s[i];
        if (in_string) {
            if (c == '\\')
                i++;
            else if (c == '"')
                in_string = false;
        } else if (c == '"') {
            in_string = true;
        } else if (c == '[' || c == '{') {
            if (++depth > MAX_JSON_DEPTH)
                return true;
        } else if ((c == ']' || c == '}') && depth > 0) {
            depth--;
        }
    }
    return false;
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
    if (exceeds_json_depth(input, len))
        return set_static_error(STATUS_INVALID_INPUT,
                                "{\"name\":\"InputValidationError\",\"message\":\"The input is nested deeper than "
                                STRINGIFY(MAX_JSON_DEPTH) " levels.\"}");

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
    char json[sizeof(SHEVCHENKO_VERSION) + 2];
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
    status = run_module(
        module, STATUS_INVALID_INPUT,
        "{\"name\":\"ExtensionError\",\"message\":\"The extension module did not finish loading.\"}");
    if (status != STATUS_OK)
        return status;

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
