/** Do not reinterpret Traditional Chinese as Simplified. */
export function isSimplifiedChineseLocale(locale: string): boolean {
  const [language, qualifier] = locale.toLowerCase().split(/[-_]/);
  if (language !== 'zh') return false;
  return qualifier === undefined || ['hans', 'cn', 'sg', 'my', 'u', 'x'].includes(qualifier);
}
