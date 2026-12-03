/**
 * Process-wide performance switches.
 *
 * Some native-facing code (the radar tile renderer, the animated sky, the
 * background task registration bridge) is called from places that do not have
 * the settings object: a widget task, a shared component, a config plugin.
 * Keeping tiny module-level mirrors here avoids threading a large settings blob
 * through every call site while still letting Settings apply changes instantly.
 *
 * The values are always written from `applySideEffects` in `useSettings`, so a
 * restored backup or a fresh install is reflected on the next settings load.
 */

let batterySaver = false;
let lowDataMode = false;
let weatherRefreshMinutes = 60;
let widgetDynamicColor = true;

export function setBatterySaver(value: boolean): void {
  batterySaver = value === true;
}

export function isBatterySaver(): boolean {
  return batterySaver;
}

export function setLowDataMode(value: boolean): void {
  lowDataMode = value === true;
}

export function isLowDataMode(): boolean {
  return lowDataMode;
}

export function setWeatherRefreshMinutes(value: number): void {
  weatherRefreshMinutes =
    Number.isFinite(value) && value >= 15 && value <= 360 ? Math.round(value) : 60;
}

export function getWeatherRefreshMinutes(): number {
  return weatherRefreshMinutes;
}

/** Dynamic colour in widgets; the widget task has no native module, so the
 *  foreground app mirrors this switch and writes the current palette to a small
 *  AsyncStorage cache the headless task can read. */
export function setWidgetDynamicColor(value: boolean): void {
  widgetDynamicColor = value === true;
}

export function isWidgetDynamicColor(): boolean {
  return widgetDynamicColor;
}

/** Test-only reset so unit tests cannot leak process state into each other. */
export function resetPerformanceSettings(): void {
  batterySaver = false;
  lowDataMode = false;
  weatherRefreshMinutes = 60;
  widgetDynamicColor = true;
}
