/**
 * Dependency-free Material 3 role vocabulary.
 *
 * This file deliberately imports nothing. `theme/palettes.ts` needs only the
 * `Material3Roles` type to type the optional `m3` field on `AppTheme`, and the
 * previous inline type import pulled in `theme/material3.ts` -> the reactive
 * palette builder -> `utils/materialYou.ts`, which contains a lazy `require`
 * (the Expo Go fallback). Standalone TypeScript harnesses that compile the NWS
 * graph then failed with TS2591 even though they never touch Material You.
 * Keeping the vocabulary here cuts that type edge without changing runtime
 * behaviour or the guarded native import.
 */

/** The complete role set. Also the test contract: no role may be omitted. */
export const MATERIAL3_ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'surface', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerLowest',
  'onSurface', 'onSurfaceVariant', 'outline', 'outlineVariant',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'inverseSurface', 'inverseOnSurface',
] as const;

export type Material3Role = (typeof MATERIAL3_ROLES)[number];

/** Every role is an opaque #RRGGBB string - never rgba(), never a token name. */
export type Material3Roles = Record<Material3Role, string>;
