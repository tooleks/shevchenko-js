import { createI18n } from 'vue-i18n';
import enUS from '~/locales/en-US.json';
import ukUA from '~/locales/uk-UA.json';
import { DEFAULT_LOCALE, type LocaleName } from '~/utils/locale';

declare module '#app' {
  interface PageMeta {
    locale?: LocaleName;
  }
}

type MessageSchema = typeof enUS & typeof ukUA;
type MessageDictionary = Partial<Record<string, string>>;

const FALLBACK_LOCALE: LocaleName = 'en-US';

export default defineNuxtPlugin(({ vueApp }) => {
  const i18n = createI18n<MessageSchema, LocaleName, false>({
    legacy: false,
    globalInjection: true,
    messageResolver: (dict, path) => {
      const message = (dict as MessageDictionary)[path];
      return message ?? null;
    },
    locale: DEFAULT_LOCALE,
    fallbackLocale: FALLBACK_LOCALE,
    messages: {
      'en-US': enUS,
      'uk-UA': ukUA,
    },
  });

  vueApp.use(i18n);

  // Overrides to auto-include the locale prefix.

  const router = useRouter();
  const originalResolve = router.resolve.bind(router);

  // @ts-expect-error -- vue-router's typed resolve() overloads do not accept a plain function
  router.resolve = function (to, current, append) {
    // @ts-expect-error -- forwards the legacy third argument to the original resolve()
    const resolved = originalResolve(to, current, append);
    resolved.href = getI18nPath(i18n.global.locale.value, resolved.href);
    return resolved;
  };

  router.beforeEach((to, from, next) => {
    if (from == null) {
      next();
      return;
    }

    const fullPath = getI18nPath(i18n.global.locale.value, to.fullPath);
    if (fullPath !== to.fullPath) {
      next(fullPath);
      return;
    }

    next();
  });

  // Runs before the first render, so the layout is rendered in the page locale too.
  router.beforeEach((to) => {
    i18n.global.locale.value = to.meta.locale ?? DEFAULT_LOCALE;
  });
});

/**
 * Returns the full path with a locale prefix.
 */
function getI18nPath(locale: LocaleName, fullPath: string): string {
  if (locale === DEFAULT_LOCALE) {
    return fullPath;
  }

  const localePrefix = `/${locale}`;
  if (fullPath.startsWith(localePrefix)) {
    return fullPath;
  }

  return `${localePrefix}${fullPath}`;
}
