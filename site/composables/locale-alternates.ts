import { useAbsoluteUrl } from '~/composables/absolute-url';
import { DEFAULT_LOCALE, LOCALES, type LocaleName } from '~/utils/locale';

export function useLocaleAlternates(path: string) {
  const { getAbsoluteUrl } = useAbsoluteUrl();

  function getLocaleUrl(locale: LocaleName): string {
    return getAbsoluteUrl(locale === DEFAULT_LOCALE ? path : `/${locale}${path}`);
  }

  useHead({
    link: [
      ...LOCALES.map((locale) => ({
        rel: 'alternate' as const,
        hreflang: new Intl.Locale(locale).language,
        href: getLocaleUrl(locale),
      })),
      { rel: 'alternate' as const, hreflang: 'x-default', href: getLocaleUrl(DEFAULT_LOCALE) },
    ],
  });

  return { getLocaleUrl };
}
