import { t } from '../utils/i18n';
import React, { useMemo } from 'react';
import { F } from '../theme/typography';
import { StyleSheet, Text, View } from 'react-native';
import {
  Sun,
  Moon as MoonIcon,
  Droplets,
  Wind,
  Gauge,
  Eye,
  Umbrella,
  CalendarDays,
  Flower2,
  Snowflake,
  TrendingUp,
} from '../utils/uiIcons';
import { Card } from './Card';
import { WindCompass } from './WindCompass';
import { AqiGauge } from './AqiGauge';
import { SunArc } from './SunArc';
import { MoonPhaseVisual, RainGauge } from './MiniGauges';
import { WeatherIcon } from './WeatherIcon';
import type { AppTheme } from '../theme/palettes';
import { uvBand, humidityComfort , pollenLevel } from '../utils/aqi';
import { moonPhase, nextMoonMilestone } from '../utils/moon';
import {
  dewPointComfort,
  formatPressureTrend,
  formatPrecipValue,
  formatTemp,
  formatVisibility,
  precipUnitLabel,
  formatPressureValue,
  pressureUnitLabel,
} from '../utils/format';
import { beaufortText } from '../utils/beaufort';
import type { AqiScale } from '../utils/aqi';
import {
  findGoldenBlueHours,
  daylightDeltaMinutes,
  formatDateClock,
} from '../utils/sunCalc';
import { StormDistanceCard } from './StormDistanceCard';
import { BarometerCard } from './BarometerCard';
import { HealthCard } from './HealthCard';
import { SunTwilightCard } from './SunTwilightCard';
import { FEATURES } from '../config/features';
import {
  formatAltitude,
  formatSnowDepth,
  formatSnowfall,
  snowDepthNow,
  snowRelevant,
  snowfallNext24,
} from '../utils/winter';
import type { YearAgoState } from '../hooks/useYearAgo';
import type { PollenInfo , AqiInfo, CurrentConditions, DayPoint, GeoLocation, HourPoint } from '../api/types';
import { peakCape } from '../utils/storm';
import { DEFAULT_DETAIL_ORDER, isCardVisible } from '../config/dashboard';
import { useResponsive } from '../hooks/useResponsive';
import { seriesColor } from '../theme/tokens';

const POLLEN_TYPES: { key: keyof PollenInfo; label: string }[] = [
  { key: 'grass', label: 'Grass' },
  { key: 'birch', label: 'Birch' },
  { key: 'alder', label: 'Alder' },
  { key: 'mugwort', label: 'Mugwort' },
  { key: 'olive', label: 'Olive' },
  { key: 'ragweed', label: 'Ragweed' },
];

/** Row gap of the detail grid in dp; must match `styles.grid.gap`. */
const GRID_GAP = 12;
/**
 * `flexBasis` for one card in a `columns`-wide grid.
 *
 * The row wraps, so N basis widths plus the (N-1) gaps have to fit inside 100%
 * or the last card drops to its own line. Each gap is charged 2.4% of the row
 * (a 12 dp gap on a ~500 dp row) and 1.6% is left as an inset for rounding.
 * Two columns reproduce the 47.2% this grid shipped with.
 */
function cardBasis(columns: number): `${number}%` {
  const basis = (100 - (columns - 1) * 2.4) / columns - 1.6;
  return `${basis.toFixed(1)}%` as `${number}%`;
}

interface DetailCardsProps {
  onOpenTopic?: (topic: string) => void;
  theme: AppTheme;
  current: CurrentConditions;
  today: DayPoint | null;
  aqi: AqiInfo | null;
  aqiScale?: AqiScale;
  utcOffsetSeconds: number;
  location: GeoLocation;
  yearAgo: YearAgoState;
  hourly?: HourPoint[];
  hourlyAll?: HourPoint[];
  elevation?: number | null;
  hiddenTiles?: readonly string[];
  /** Saved order of the detail cards; unknown ids fall back to the default. */
  detailOrder?: readonly string[];
}

export function DetailCards({
  onOpenTopic,
  theme,
  current,
  today,
  aqi,
  aqiScale,
  utcOffsetSeconds,
  location,
  yearAgo,
  hourly,
  hourlyAll,
  elevation,
  hiddenTiles,
  detailOrder,
}: DetailCardsProps) {
  const show = (key: string) => isCardVisible(hiddenTiles ?? [], key);
  const { gridColumns } = useResponsive();
  // Phones stay two-up; tablets and landscape get 3–4 columns.
  const halfStyle = useMemo(
    () => ({ flexGrow: 1, flexBasis: cardBasis(gridColumns) }),
    [gridColumns],
  );
  const uv = today?.uvIndexMax ?? null;
  const uvInfo = uvBand(uv);
  const uvFraction = uv === null ? 0 : Math.min(uv / 11, 1);
  const moon = moonPhase();
  const milestone = nextMoonMilestone(moon.ageDays);
  const trend = formatPressureTrend(current.pressureTrend);

  const sunExtras = useMemo(
    () => ({
      hours: findGoldenBlueHours(location.latitude, location.longitude),
      delta: daylightDeltaMinutes(location.latitude, location.longitude),
    }),
    [location.latitude, location.longitude],
  );

  const stormRisk = useMemo(() => (hourly ? peakCape(hourly) : null), [hourly]);

  /** Snow stats, or null when the tile is hidden or snow is irrelevant here. */
  const snow = useMemo(() => {
    // Prefer the full 16-day series so the 72h relevance window sees past hour
    // 24; `hourlyAll` starts at local midnight, so cut to "now" via isNow.
    const series = hourlyAll ?? hourly ?? [];
    const nowIdx = series.findIndex((h) => h.isNow);
    const hours = nowIdx > 0 ? series.slice(nowIdx) : series;
    if (!snowRelevant(hours)) return null;
    const freezingHour = hours.find((h) => h.freezingLevelM !== null) ?? null;
    return {
      depthCm: snowDepthNow(hours),
      snowfallCm: snowfallNext24(hours),
      freezingM: freezingHour?.freezingLevelM ?? null,
    };
  }, [hourly, hourlyAll]);

  const snowRows: { label: string; value: string }[] = snow
    ? [
        {
          label: t('snow_depth'),
          value: snow.depthCm === null ? '--' : formatSnowDepth(snow.depthCm),
        },
        { label: t('snowfall_24h'), value: formatSnowfall(snow.snowfallCm) },
        {
          label: t('freezing_level'),
          value:
            snow.freezingM === null
              ? '--'
              : `${formatAltitude(snow.freezingM).value} ${formatAltitude(snow.freezingM).unit}`,
        },
      ]
    : [];

  const snowAbove =
    snow && snow.freezingM !== null && elevation !== null && elevation !== undefined && snow.freezingM > elevation
      ? `+${formatAltitude(snow.freezingM - elevation).value} ${formatAltitude(snow.freezingM - elevation).unit} ${t('snow_above_you')}`
      : null;

  const snowA11yLabel = snowRows.length
    ? `${t('card_snow')}. ${snowRows.map((row) => `${row.label}: ${row.value}`).join(', ')}${snowAbove ? `, ${snowAbove}` : ''}.`
    : '';

  const yearAgoDateLabel = yearAgo.info
    ? new Date(`${yearAgo.info.date}T12:00:00`).toLocaleDateString([], {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '';
  const yearAgoDelta =
    yearAgo.info && today ? Math.round(yearAgo.info.tMax - today.tMax) : null;

  // v1.6.0: the grid renders in the user's saved order. Storm distance and
  // the barometer stay last because the dashboard editor does not list them.
  const cards: Record<string, React.ReactNode> = {
    wind: show('wind') ? (<Card revealDelay={0} theme={theme} title={t('card_wind')} icon={Wind} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('wind') : undefined}>
      <WindCompass
        theme={theme}
        speed={current.windSpeed}
        gusts={current.windGusts}
        direction={current.windDirection}
      />
      {beaufortText(current.windSpeed) ? (
        <Text style={[styles.caption, { color: theme.textTertiary }]} numberOfLines={1}>
          {beaufortText(current.windSpeed)}
        </Text>
      ) : null}
    </Card>) : null,

    aqi: show('aqi') ? (<Card revealDelay={60} theme={theme} title={t('card_aqi')} icon={Gauge} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('aqi') : undefined}>
      <AqiGauge
        theme={theme}
        scale={aqiScale ?? 'us'}
        usAqi={aqi?.usAqi ?? null}
        euAqi={aqi?.euAqi ?? null}
        pm2_5={aqi?.pm2_5 ?? null}
        pm10={aqi?.pm10 ?? null}
        ozone={aqi?.ozone ?? null}
        no2={aqi?.no2 ?? null}
        so2={aqi?.so2 ?? null}
      />
    </Card>) : null,

    uv: show('uv') ? (<Card revealDelay={120} theme={theme} title={t('card_uv')} icon={Sun} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('uv') : undefined}>
      <View style={styles.stack}>
        <Text style={[styles.bigValue, { color: theme.textPrimary }]}>
          {uv === null ? '--' : Math.round(uv)}
        </Text>
        <Text style={[styles.bandLabel, { color: uvInfo ? uvInfo.color : theme.textTertiary }]}>
          {uvInfo ? uvInfo.label : t('unavailable')}
        </Text>
        <View style={[styles.uvTrack, { backgroundColor: theme.trackColor }]}>
          <View
            style={[
              styles.uvFill,
              {
                width: `${uvFraction * 100}%`,
                backgroundColor: uvInfo ? uvInfo.color : theme.trackColor,
              },
            ]}
          />
        </View>
        <Text style={[styles.caption, { color: theme.textTertiary }]}>
          {t('max_today')} · {uv !== null && uv >= 6 ? t('uv_advice_sunscreen') : t('uv_advice_low')}
        </Text>
      </View>
    </Card>) : null,

    humidity: show('humidity') ? (<Card revealDelay={180} theme={theme} title={t('card_humidity')} icon={Droplets} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('humidity') : undefined}>
      <View style={styles.stack}>
        <Text style={[styles.bigValue, { color: theme.textPrimary }]}>
          {Math.round(current.humidity)}%
        </Text>
        <Text style={[styles.bandLabel, { color: theme.textSecondary }]}>
          {humidityComfort(current.humidity)}
        </Text>
        <View style={[styles.uvTrack, { backgroundColor: theme.trackColor }]}>
          <View
            style={[
              styles.uvFill,
              {
                width: `${Math.min(current.humidity, 100)}%`,
                backgroundColor: seriesColor('precipLight', theme),
              },
            ]}
          />
        </View>
        <Text style={[styles.caption, { color: theme.textTertiary }]}>
          {t('dew_point')}{' '}
          {current.dewPoint !== null ? `${Math.round(current.dewPoint)}°` : '--'} ·{' '}
          {current.dewPoint !== null
            ? dewPointComfort(current.temperature, current.dewPoint)
            : 'n/a'}
        </Text>
      </View>
    </Card>) : null,

    visibility: show('visibility') ? (<Card revealDelay={240} theme={theme} title={t('card_visibility')} icon={Eye} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('visibility') : undefined}>
      <View style={styles.stack}>
        <Text style={[styles.bigValue, { color: theme.textPrimary }]}>
          {formatVisibility(current.visibility)}
        </Text>
        <Text style={[styles.bandLabel, { color: theme.textSecondary }]}>
          {current.visibility === null
            ? t('no_data')
            : current.visibility >= 20000
              ? t('vis_crystal')
              : current.visibility >= 10000
              ? t('vis_clear')
                : current.visibility >= 4000
              ? t('vis_haze')
                  : t('vis_poor')}
        </Text>
        <Text style={[styles.caption, { color: theme.textTertiary }]}>
          {t('visibility_hint')}
        </Text>
      </View>
    </Card>) : null,

    pressure: show('pressure') ? (<Card revealDelay={300} theme={theme} title={t('card_pressure')} icon={Gauge} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('pressure') : undefined}>
      <View style={styles.stack}>
        <Text style={[styles.bigValue, { color: theme.textPrimary }]} numberOfLines={1}>
          {formatPressureValue(current.pressure)}
          <Text style={[styles.unitText, { color: theme.textSecondary }]}> {pressureUnitLabel()}</Text>
        </Text>
        <Text style={[styles.bandLabel, { color: theme.textSecondary }]}>{trend}</Text>
        <Text style={[styles.caption, { color: theme.textTertiary }]}>
          {trend === 'Falling'
            ? 'Weather may worsen soon'
            : trend === 'Rising'
              ? 'Conditions settling down'
              : 'Sea-level adjusted · 3h change'}
        </Text>
      </View>
    </Card>) : null,

    precipitation: show('precipitation') ? (<Card revealDelay={360} theme={theme} title={t('card_precipitation')} icon={Umbrella} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('precipitation') : undefined}>
      <View style={styles.stack}>
        <Text style={[styles.bigValue, { color: theme.textPrimary }]}>
          {formatPrecipValue(current.precipitation)}
          <Text style={[styles.unitText, { color: theme.textSecondary }]}> {precipUnitLabel()}</Text>
        </Text>
        <Text style={[styles.bandLabel, { color: theme.textSecondary }]}>
          {current.precipitation > 0 ? 'Falling right now' : 'None right now'}
        </Text>
        <Text style={[styles.caption, { color: theme.textTertiary }]}>
          {today ? `${Math.round(today.precipProbabilityMax)}% chance of rain today` : 'Live accumulation'}
        </Text>
      </View>
    </Card>) : null,

    rainToday: show('rainToday') ? (<Card revealDelay={390} theme={theme} title={t('card_rain_today')} icon={Umbrella} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('precipitation') : undefined}>
      <View style={styles.visualRow}>
        <View style={styles.stack}>
          <Text style={[styles.bigValue, { color: theme.textPrimary }]}>
            {formatPrecipValue(today?.precipSum ?? 0)}
            <Text style={[styles.unitText, { color: theme.textSecondary }]}> {precipUnitLabel()}</Text>
          </Text>
          <Text style={[styles.bandLabel, { color: theme.textSecondary }]}>
            {t('total_rain_today')}
          </Text>
          <Text style={[styles.caption, { color: theme.textTertiary }]}>
            {today && today.precipSum >= 10
              ? 'A very wet day'
              : today && today.precipSum >= 2
                ? 'Keep an umbrella handy'
                : 'Little to no rain expected'}
          </Text>
        </View>
        {/* Gauge scale stays in mm (fills at 10 mm) in every unit. */}
        <RainGauge fraction={(today?.precipSum ?? 0) / 10} />
      </View>
    </Card>) : null,

    moon: show('moon') ? (<Card revealDelay={420} theme={theme} title={t('card_moon')} icon={MoonIcon} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('moon') : undefined}>
      <View style={styles.visualRow}>
        <View style={styles.stack}>
          <Text style={[styles.moonPhaseText, { color: theme.textPrimary }]}>
            {moon.phaseName}
          </Text>
          <Text style={[styles.bandLabel, { color: theme.textSecondary }]}>
            {milestone.kind === 'full'
              ? t('full_moon_in_days').replace('{n}', String(milestone.days))
              : t('new_moon_in_days').replace('{n}', String(milestone.days))}
          </Text>
          <Text style={[styles.caption, { color: theme.textTertiary }]}>
            {t('moon_illum_day')
              .replace('{n}', String(moon.illumination))
              .replace('{d}', String(Math.round(moon.ageDays)))}
          </Text>
        </View>
        <MoonPhaseVisual fraction={moon.illumination / 100} waxing={moon.ageDays < 14.77} />
      </View>
    </Card>) : null,

    health: show('health') ? (
      <HealthCard
        theme={theme}
        current={current}
        usAqi={aqi?.usAqi ?? null}
        style={halfStyle}
        revealDelay={450}
      />
    ) : null,

    sun: show('sun') ? (<Card revealDelay={480} theme={theme} title={t('card_sun')} style={styles.full}>
      <SunArc
        theme={theme}
        sunrise={today?.sunrise ?? ''}
        sunset={today?.sunset ?? ''}
        utcOffsetSeconds={utcOffsetSeconds}
      />
      <View style={styles.sunExtras}>
        <View style={styles.sunExtraRow}>
          <Text style={[styles.sunExtraLabel, { color: theme.textTertiary }]}>{t('sun_golden')}</Text>
          <Text style={[styles.sunExtraValue, { color: theme.textSecondary }]}>
            {sunExtras.hours.goldenMorning
              ? `${formatDateClock(sunExtras.hours.goldenMorning.start)} – ${formatDateClock(sunExtras.hours.goldenMorning.end)}`
              : '--'}
            {'  ·  '}
            {sunExtras.hours.goldenEvening
              ? `${formatDateClock(sunExtras.hours.goldenEvening.start)} – ${formatDateClock(sunExtras.hours.goldenEvening.end)}`
              : '--'}
          </Text>
        </View>
        <View style={styles.sunExtraRow}>
          <Text style={[styles.sunExtraLabel, { color: theme.textTertiary }]}>{t('sun_blue')}</Text>
          <Text style={[styles.sunExtraValue, { color: theme.textSecondary }]}>
            {sunExtras.hours.blueMorning
              ? `${formatDateClock(sunExtras.hours.blueMorning.start)} – ${formatDateClock(sunExtras.hours.blueMorning.end)}`
              : '--'}
            {'  ·  '}
            {sunExtras.hours.blueEvening
              ? `${formatDateClock(sunExtras.hours.blueEvening.start)} – ${formatDateClock(sunExtras.hours.blueEvening.end)}`
              : '--'}
          </Text>
        </View>
        {sunExtras.delta !== null ? (
          <Text style={[styles.daylightDelta, { color: theme.textTertiary }]}>
            {sunExtras.delta >= 0
              ? `+${sunExtras.delta}`
              : `${sunExtras.delta}`}{' '}
            {t('f_daylight_delta')}
          </Text>
        ) : null}
      </View>
    </Card>) : null,

    yearAgo: show('yearAgo') ? (<Card revealDelay={540} theme={theme} title={t('card_yearago')} icon={CalendarDays} style={halfStyle}>
      <View style={styles.stack}>
        {yearAgo.status === 'ok' && yearAgo.info ? (
          <>
            <View style={styles.yearAgoRow}>
              <WeatherIcon code={yearAgo.info.weatherCode} isDay size={26} themeColor={theme.textPrimary} />
              <Text style={[styles.bigValue, { color: theme.textPrimary, fontSize: 30 }]}>
                {Math.round(yearAgo.info.tMax)}°
              </Text>
            </View>
            <Text style={[styles.bandLabel, { color: theme.textSecondary }]}>
              {t('year_ago_low')
                .replace('{date}', yearAgoDateLabel)
                .replace('{t}', formatTemp(yearAgo.info.tMin))}
            </Text>
            {yearAgoDelta !== null ? (
              <Text
                style={[
                  styles.caption,
                  {
                    color:
                      yearAgoDelta > 1
                        ? seriesColor('accent', theme)
                        : yearAgoDelta < -1
                          ? seriesColor('dewPoint', theme)
                          : theme.textTertiary,
                  },
                ]}
              >
                {yearAgoDelta > 0
                  ? `${yearAgoDelta}° warmer than today`
                  : yearAgoDelta < 0
                    ? `${Math.abs(yearAgoDelta)}° cooler than today`
                    : 'Same high as today'}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <Text style={[styles.bigValue, { color: theme.textTertiary }]}>--</Text>
            <Text style={[styles.caption, { color: theme.textTertiary }]}>
              {yearAgo.status === 'error'
                ? 'Historical data unavailable'
                : t('detail_loading')}
            </Text>
          </>
        )}
      </View>
    </Card>) : null,

    pollen: show('pollen') && aqi?.pollen ? (
      <Card revealDelay={600} theme={theme} title={t('card_pollen')} icon={Flower2} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('pollen') : undefined}>
        <View style={styles.stack}>
          {POLLEN_TYPES.map((type) => {
            const value = aqi.pollen?.[type.key];
            if (value === null || value === undefined) return null;
            const level = pollenLevel(value);
            return (
              <View key={type.key} style={styles.pollenRow}>
                <Text style={[styles.pollenName, { color: theme.textSecondary }]}>{type.label}</Text>
                <View style={[styles.pollenTrack, { backgroundColor: theme.trackColor }]}>
                  <View
                    style={[
                      styles.pollenFill,
                      {
                        width: `${Math.min((value / 100) * 100, 100)}%`,
                        backgroundColor: level.color,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.pollenValue, { color: theme.textPrimary }]}>
                  {Math.round(value)}
                </Text>
              </View>
            );
          })}
          <Text style={[styles.caption, { color: theme.textTertiary }]}>
            {t('card_pollen_sub')}
          </Text>
        </View>
      </Card>
    ) : null,

    snow: show('snow') && snow ? (
      <Card revealDelay={630} theme={theme} title={t('card_snow')} icon={Snowflake} style={halfStyle}>
        <View
          style={styles.stack}
          accessible={true}
          accessibilityRole="text"
          accessibilityLabel={snowA11yLabel}
        >
          {snowRows.map((row) => (
            <View key={row.label} style={styles.snowRow}>
              <Text style={[styles.snowLabel, { color: theme.textSecondary }]} numberOfLines={1}>
                {row.label}
              </Text>
              <Text style={[styles.snowValue, { color: theme.textPrimary }]}>{row.value}</Text>
            </View>
          ))}
          {snowAbove ? (
            <Text style={[styles.caption, { color: theme.textTertiary }]}>{snowAbove}</Text>
          ) : null}
          <Text style={[styles.caption, { color: theme.textTertiary }]}>
            {t('card_snow_sub')}
          </Text>
        </View>
      </Card>
    ) : null,

    graphs: show('graphs') ? (<Card revealDelay={660} theme={theme} title={t('card_graphs')} icon={TrendingUp} style={halfStyle} onPress={onOpenTopic ? () => onOpenTopic('graphs') : undefined}>
      <View style={styles.stack}>
        <Text style={[styles.bigValue, { color: theme.textPrimary }]} numberOfLines={1}>
          {formatTemp(current.temperature)}
        </Text>
        <Text style={[styles.caption, { color: theme.textTertiary }]}>{t('gx_card_caption')}</Text>
      </View>
    </Card>) : null,

    sunTwilight: show('sunTwilight') ? (
      <SunTwilightCard
        theme={theme}
        latitude={location.latitude}
        longitude={location.longitude}
        style={halfStyle}
        revealDelay={690}
      />
    ) : null,
  };

  return (
    <View style={styles.grid}>
      {(detailOrder ?? DEFAULT_DETAIL_ORDER).map((key) => (
        <React.Fragment key={key}>{cards[key] ?? null}</React.Fragment>
      ))}

      <StormDistanceCard theme={theme} stormRisk={stormRisk} />

      {FEATURES.barometer ? (
        <BarometerCard
          theme={theme}
          forecastPressure={current.pressure}
          revealDelay={660}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },
  full: {
    flexGrow: 1,
    flexBasis: '100%',
  },
  stack: {
    gap: 9,
  },
  visualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  moonPhaseText: {
    fontSize: 30,
    fontFamily: F.semibold,
    includeFontPadding: false,
    flexShrink: 1,
  },
  bigValue: {
    fontSize: 40,
    fontFamily: F.semibold,
    includeFontPadding: false,
  },
  unitText: {
    fontSize: 17,
    fontFamily: F.medium,
  },
  bandLabel: {
    fontSize: 13.5,
    fontFamily: F.semibold,
    marginTop: -4,
  },
  uvTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  uvFill: {
    height: 6,
    borderRadius: 3,
  },
  caption: {
    fontSize: 12,
  },
  sunExtras: {
    marginTop: 12,
    gap: 7,
  },
  sunExtraRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sunExtraLabel: {
    fontSize: 10,
    fontFamily: F.bold,
    letterSpacing: 1.2,
    width: 52,
  },
  sunExtraValue: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: F.medium,
  },
  daylightDelta: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 2,
  },
  yearAgoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pollenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pollenName: {
    fontSize: 12.5,
    width: 58,
  },
  pollenTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  pollenFill: {
    height: 5,
    borderRadius: 3,
  },
  pollenValue: {
    fontSize: 12,
    fontFamily: F.semibold,
    width: 26,
    textAlign: 'right',
  },
  snowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  snowLabel: {
    fontSize: 12.5,
    flexShrink: 1,
  },
  snowValue: {
    fontSize: 14,
    fontFamily: F.semibold,
  },
});
