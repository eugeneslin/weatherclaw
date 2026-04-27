import { Type } from "typebox";
import {
  definePluginEntry,
  jsonResult,
  readNumberParam,
  readStringParam,
  type AnyAgentTool,
} from "openclaw/plugin-sdk/core";

type FetchLike = typeof fetch;

type Coordinates = {
  latitude: number;
  longitude: number;
  name?: string;
  country?: string;
  admin1?: string;
  timezone?: string;
};

type GeocodeResult = {
  results?: Array<{
    name?: string;
    latitude?: number;
    longitude?: number;
    country?: string;
    admin1?: string;
    timezone?: string;
  }>;
};

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

const CurrentWeatherParams = Type.Object(
  {
    location: Type.Optional(Type.String({ description: "Place name, address, or city to geocode, e.g. 'Seattle, WA'." })),
    latitude: Type.Optional(Type.Number({ description: "Latitude. Provide with longitude to skip geocoding." })),
    longitude: Type.Optional(Type.Number({ description: "Longitude. Provide with latitude to skip geocoding." })),
    units: Type.Optional(Type.Union([Type.Literal("metric"), Type.Literal("imperial")], { description: "Unit system. Defaults to metric." })),
  },
  { additionalProperties: false },
);

const ForecastParams = Type.Object(
  {
    location: Type.Optional(Type.String({ description: "Place name, address, or city to geocode, e.g. 'Seattle, WA'." })),
    latitude: Type.Optional(Type.Number({ description: "Latitude. Provide with longitude to skip geocoding." })),
    longitude: Type.Optional(Type.Number({ description: "Longitude. Provide with latitude to skip geocoding." })),
    days: Type.Optional(Type.Number({ description: "Forecast days, 1-16. Defaults to 7." })),
    units: Type.Optional(Type.Union([Type.Literal("metric"), Type.Literal("imperial")], { description: "Unit system. Defaults to metric." })),
  },
  { additionalProperties: false },
);

function clampForecastDays(value: number | undefined): number {
  if (value === undefined) return 7;
  if (!Number.isFinite(value)) return 7;
  return Math.max(1, Math.min(16, Math.trunc(value)));
}

function unitParams(units: string | undefined): Record<string, string> {
  return units === "imperial"
    ? { temperature_unit: "fahrenheit", wind_speed_unit: "mph", precipitation_unit: "inch" }
    : { temperature_unit: "celsius", wind_speed_unit: "kmh", precipitation_unit: "mm" };
}

function weatherCodeDescription(code: number | undefined): string {
  const descriptions: Record<number, string> = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snow fall",
    73: "Moderate snow fall",
    75: "Heavy snow fall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
  };
  return code === undefined ? "Unknown" : descriptions[code] ?? `Weather code ${code}`;
}

async function fetchJson(fetchImpl: FetchLike, url: URL): Promise<unknown> {
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`Weather API request failed with HTTP ${response.status}: ${response.statusText}`);
  }
  return response.json();
}

async function resolveCoordinates(params: Record<string, unknown>, fetchImpl: FetchLike): Promise<Coordinates> {
  const latitude = readNumberParam(params, "latitude", { strict: true });
  const longitude = readNumberParam(params, "longitude", { strict: true });
  const location = readStringParam(params, "location", { trim: true });

  if (latitude !== undefined || longitude !== undefined) {
    if (latitude === undefined || longitude === undefined) {
      throw new Error("Provide both latitude and longitude, or provide location.");
    }
    return { latitude, longitude, name: location };
  }

  if (!location) {
    throw new Error("Provide either location or both latitude and longitude.");
  }

  const url = new URL(GEOCODING_URL);
  url.searchParams.set("name", location);
  url.searchParams.set("count", "1");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");

  const data = (await fetchJson(fetchImpl, url)) as GeocodeResult;
  const first = data.results?.[0];
  if (!first || typeof first.latitude !== "number" || typeof first.longitude !== "number") {
    throw new Error(`No weather location found for '${location}'. Try a more specific place name or coordinates.`);
  }

  return {
    latitude: first.latitude,
    longitude: first.longitude,
    name: first.name,
    country: first.country,
    admin1: first.admin1,
    timezone: first.timezone,
  };
}

function locationLabel(coordinates: Coordinates): string {
  return [coordinates.name, coordinates.admin1, coordinates.country].filter(Boolean).join(", ") || `${coordinates.latitude},${coordinates.longitude}`;
}

function baseForecastUrl(coordinates: Coordinates, units: string | undefined): URL {
  const url = new URL(FORECAST_URL);
  url.searchParams.set("latitude", String(coordinates.latitude));
  url.searchParams.set("longitude", String(coordinates.longitude));
  url.searchParams.set("timezone", "auto");
  for (const [key, value] of Object.entries(unitParams(units))) {
    url.searchParams.set(key, value);
  }
  return url;
}

export async function getCurrentWeather(params: Record<string, unknown>, fetchImpl: FetchLike = fetch) {
  const units = readStringParam(params, "units") ?? "metric";
  const coordinates = await resolveCoordinates(params, fetchImpl);
  const url = baseForecastUrl(coordinates, units);
  url.searchParams.set("current", [
    "temperature_2m",
    "relative_humidity_2m",
    "apparent_temperature",
    "precipitation",
    "rain",
    "showers",
    "snowfall",
    "weather_code",
    "cloud_cover",
    "wind_speed_10m",
    "wind_direction_10m",
  ].join(","));

  const data = await fetchJson(fetchImpl, url) as { current?: Record<string, unknown>; current_units?: Record<string, string>; timezone?: string };
  const current = data.current ?? {};
  const code = typeof current.weather_code === "number" ? current.weather_code : undefined;

  return {
    location: locationLabel(coordinates),
    coordinates: { latitude: coordinates.latitude, longitude: coordinates.longitude },
    timezone: data.timezone ?? coordinates.timezone,
    units,
    conditions: weatherCodeDescription(code),
    current,
    current_units: data.current_units,
    source: "Open-Meteo",
  };
}

export async function getWeatherForecast(params: Record<string, unknown>, fetchImpl: FetchLike = fetch) {
  const units = readStringParam(params, "units") ?? "metric";
  const days = clampForecastDays(readNumberParam(params, "days", { integer: true, strict: true }));
  const coordinates = await resolveCoordinates(params, fetchImpl);
  const url = baseForecastUrl(coordinates, units);
  url.searchParams.set("forecast_days", String(days));
  url.searchParams.set("daily", [
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_sum",
    "precipitation_probability_max",
    "wind_speed_10m_max",
  ].join(","));

  const data = await fetchJson(fetchImpl, url) as { daily?: Record<string, unknown[]>; daily_units?: Record<string, string>; timezone?: string };
  const daily = data.daily ?? {};
  const times = Array.isArray(daily.time) ? daily.time : [];
  const forecast = times.map((time, index) => {
    const code = Array.isArray(daily.weather_code) && typeof daily.weather_code[index] === "number" ? daily.weather_code[index] as number : undefined;
    return {
      date: time,
      conditions: weatherCodeDescription(code),
      weather_code: code,
      temperature_2m_max: Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[index] : undefined,
      temperature_2m_min: Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[index] : undefined,
      precipitation_sum: Array.isArray(daily.precipitation_sum) ? daily.precipitation_sum[index] : undefined,
      precipitation_probability_max: Array.isArray(daily.precipitation_probability_max) ? daily.precipitation_probability_max[index] : undefined,
      wind_speed_10m_max: Array.isArray(daily.wind_speed_10m_max) ? daily.wind_speed_10m_max[index] : undefined,
    };
  });

  return {
    location: locationLabel(coordinates),
    coordinates: { latitude: coordinates.latitude, longitude: coordinates.longitude },
    timezone: data.timezone ?? coordinates.timezone,
    units,
    days,
    forecast,
    daily_units: data.daily_units,
    source: "Open-Meteo",
  };
}

function createCurrentWeatherTool(): AnyAgentTool {
  return {
    name: "weather_current",
    label: "Current Weather",
    description: "Get current weather for a location or latitude/longitude using Open-Meteo. Use for current temperature, precipitation, wind, humidity, and conditions.",
    parameters: CurrentWeatherParams,
    execute: async (_toolCallId, rawParams) => jsonResult(await getCurrentWeather(rawParams as Record<string, unknown>)),
  };
}

function createForecastTool(): AnyAgentTool {
  return {
    name: "weather_forecast",
    label: "Weather Forecast",
    description: "Get a 1-16 day weather forecast for a location or latitude/longitude using Open-Meteo. Use for travel planning and upcoming rain/temperature checks.",
    parameters: ForecastParams,
    execute: async (_toolCallId, rawParams) => jsonResult(await getWeatherForecast(rawParams as Record<string, unknown>)),
  };
}

export default definePluginEntry({
  id: "weather",
  name: "Weather",
  description: "Current weather and forecasts using Open-Meteo public APIs.",
  register(api) {
    api.registerTool(createCurrentWeatherTool());
    api.registerTool(createForecastTool());
  },
});
