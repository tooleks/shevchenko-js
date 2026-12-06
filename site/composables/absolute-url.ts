import { getAbsoluteUrl } from '~/utils/absolute-url';

export function useAbsoluteUrl() {
  const runtimeConfig = useRuntimeConfig();
  const route = useRoute();

  /**
   * The absolute URL of the current page.
   */
  const absoluteUrl = computed(() => _getAbsoluteUrl(route.fullPath));

  function _getAbsoluteUrl(fullPath: string): string {
    return getAbsoluteUrl(fullPath, runtimeConfig.public.siteUrl);
  }

  return { getAbsoluteUrl: _getAbsoluteUrl, absoluteUrl };
}
