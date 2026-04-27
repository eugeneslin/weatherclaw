import { Type } from "typebox";
import {
  definePluginEntry,
  jsonResult,
  readNumberParam,
  readStringParam,
  type AnyAgentTool,
} from "openclaw/plugin-sdk/core";

type FetchLike = typeof fetch;

const WTTR_BASE_URL = "https://wttr.in";
const REQUEST_TIMEOUT_MS = 10_000;

const CurrentWeatherParams = Type.Object(
  {
    location: Type.Optional(Type.String({ description: "Place name, airport code, or address, e.g. 'Seattle, WA'." })),
    latitude: Type.Optional(Type.Number({ description: "Latitude. Provide with longitude to use coordinates." })),
    longitude: Type.Optional(Type.Number({ description: "Longitude. Provide with latitude to use coordinates." })),
    units: Type.Optional(Type.Union([Type.Literal("metric"), Type.Literal("imperial")], { description: "Unit system. Defaults to metric." })),
  },
  { additionalProperties: false },
);

const ForecastParams = Type.Object(
  {
    location: Type.Optional(Type.String({ description: "Place name, airport code, or address, e.g. 'Seattle, WA'." })),
    latitude: Type.Optional(Type.Number({ description: "Latitude. Provide with longitude to use coordinates." })),
    longitude: Type.Optional(Type.Number({ description: "Longitude. Provide with latitude to use coordinates." })),
    days: Type.Optional(Type.Number({ description: "Forecast days, 1-3. wttr.in supports up to 3 text forecast days. Defaults to 3." })),
    units: Type.Optional(Type.Union([Type.Literal("metric"), Type.Literal("imperial")], { description: "Unit system. Defaults to metric." })),
  },
  { additionalProperties: false },
);

function readUnits(params: Record<string, unknown>): "metric" | "imperial" {
  const units = readStringParam(params, "units") ?? "metric";
  if (units !== "metric" && units !== "imperial") {
    throw new Error("units must be either 'metric' or 'imperial'.");
  }
  return units;
}

function clampWttrDays(value: number | undefined): 1 | 2 | 3 {
  if (value === undefined || !Number.isFinite(value)) return 3;
  const days = Math.trunc(value);
  if (days <= 1) return 1;
  if (days === 2) return 2;
  return 3;
}

function resolveWttrLocation(params: Record<string, unknown>): string {
  const latitude = readNumberParam(params, "latitude", { strict: true });
  const longitude = readNumberParam(params, "longitude", { strict: true });
  const location = readStringParam(params, "location", { trim: true });

  if (latitude !== undefined || longitude !== undefined) {
    if (latitude === undefined || longitude === undefined) {
      throw new Error("Provide both latitude and longitude, or provide location.");
    }
    return `${latitude},${longitude}`;
  }

  if (!location) {
    throw new Error("Provide either location or both latitude and longitude.");
  }

  return location;
}

function buildWttrUrl(location: string, options: string[]): URL {
  const encodedLocation = location
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return new URL(`/${encodedLocation}?${options.join("")}`, WTTR_BASE_URL);
}

function reportSummary(report: string): string {
  const withoutAnsi = report.replace(/\u001b\[[0-9;]*m/g, "");
  return withoutAnsi.split("\n").map((line) => line.trim()).find(Boolean) ?? "Weather report from wttr.in";
}

async function fetchWttrReport(fetchImpl: FetchLike, url: URL, signal?: AbortSignal): Promise<string> {
  const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetchImpl(url, {
    headers: {
      "User-Agent": "openclaw-weather-plugin/0.1",
    },
    signal: signal ?? timeoutSignal,
  });

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error("wttr.in rate-limited the weather request. Try again later or request fewer weather checks.");
    }
    throw new Error(`wttr.in request failed with HTTP ${response.status}: ${response.statusText}`);
  }

  const report = (await response.text()).trimEnd();
  if (!report.trim()) {
    throw new Error("wttr.in returned an empty weather report.");
  }
  return report;
}

export async function getCurrentWeather(params: Record<string, unknown>, fetchImpl: FetchLike = fetch, signal?: AbortSignal) {
  const location = resolveWttrLocation(params);
  const units = readUnits(params);
  const unitOption = units === "imperial" ? "u" : "m";
  const url = buildWttrUrl(location, ["A", "T", unitOption, "0"]);
  const report = await fetchWttrReport(fetchImpl, url, signal);

  return {
    location,
    units,
    summary: reportSummary(report),
    report,
    source: "wttr.in",
    url: url.toString(),
  };
}

export async function getWeatherForecast(params: Record<string, unknown>, fetchImpl: FetchLike = fetch, signal?: AbortSignal) {
  const location = resolveWttrLocation(params);
  const units = readUnits(params);
  const days = clampWttrDays(readNumberParam(params, "days", { integer: true, strict: true }));
  const unitOption = units === "imperial" ? "u" : "m";
  const dayOption = days === 1 ? "1" : days === 2 ? "2" : "";
  const url = buildWttrUrl(location, ["A", "T", unitOption, dayOption]);
  const report = await fetchWttrReport(fetchImpl, url, signal);

  return {
    location,
    units,
    days,
    summary: reportSummary(report),
    report,
    source: "wttr.in",
    url: url.toString(),
  };
}

function createCurrentWeatherTool(): AnyAgentTool {
  return {
    name: "weather_current",
    label: "Current Weather",
    description: "Get a concise current weather report from wttr.in for a location or latitude/longitude.",
    parameters: CurrentWeatherParams,
    execute: async (_toolCallId, rawParams, signal) => jsonResult(await getCurrentWeather(rawParams as Record<string, unknown>, fetch, signal)),
  };
}

function createForecastTool(): AnyAgentTool {
  return {
    name: "weather_forecast",
    label: "Weather Forecast",
    description: "Get a text weather forecast report from wttr.in for a location or latitude/longitude. Supports 1-3 forecast days.",
    parameters: ForecastParams,
    execute: async (_toolCallId, rawParams, signal) => jsonResult(await getWeatherForecast(rawParams as Record<string, unknown>, fetch, signal)),
  };
}

export default definePluginEntry({
  id: "weather",
  name: "Weather",
  description: "Weather reports using wttr.in.",
  register(api) {
    api.registerTool(createCurrentWeatherTool());
    api.registerTool(createForecastTool());
  },
});
