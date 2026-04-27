import assert from "node:assert/strict";
import { test } from "node:test";
import { getCurrentWeather, getWeatherForecast } from "../src/index.js";

type MockResponse = {
  ok: boolean;
  status: number;
  statusText: string;
  json: () => Promise<unknown>;
};

function mockFetch(handler: (url: URL) => unknown): typeof fetch {
  return (async (input: string | URL | Request) => {
    const raw = input instanceof Request ? input.url : String(input);
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => handler(new URL(raw)),
    } as MockResponse;
  }) as typeof fetch;
}

test("getCurrentWeather geocodes a location and returns current conditions", async () => {
  const seen: string[] = [];
  const fetchImpl = mockFetch((url) => {
    seen.push(url.hostname);
    if (url.hostname === "geocoding-api.open-meteo.com") {
      assert.equal(url.searchParams.get("name"), "Seattle, WA");
      return { results: [{ name: "Seattle", admin1: "Washington", country: "United States", latitude: 47.6062, longitude: -122.3321, timezone: "America/Los_Angeles" }] };
    }
    assert.equal(url.searchParams.get("latitude"), "47.6062");
    assert.equal(url.searchParams.get("temperature_unit"), "fahrenheit");
    return {
      timezone: "America/Los_Angeles",
      current: { temperature_2m: 58, weather_code: 61, wind_speed_10m: 7 },
      current_units: { temperature_2m: "°F" },
    };
  });

  const result = await getCurrentWeather({ location: "Seattle, WA", units: "imperial" }, fetchImpl);
  assert.deepEqual(seen, ["geocoding-api.open-meteo.com", "api.open-meteo.com"]);
  assert.equal(result.location, "Seattle, Washington, United States");
  assert.equal(result.conditions, "Slight rain");
  assert.equal(result.current.temperature_2m, 58);
});

test("getWeatherForecast clamps forecast days and accepts direct coordinates", async () => {
  const fetchImpl = mockFetch((url) => {
    assert.equal(url.hostname, "api.open-meteo.com");
    assert.equal(url.searchParams.get("forecast_days"), "16");
    assert.equal(url.searchParams.get("latitude"), "37.7749");
    return {
      timezone: "America/Los_Angeles",
      daily: {
        time: ["2026-04-27", "2026-04-28"],
        weather_code: [0, 80],
        temperature_2m_max: [22, 18],
        temperature_2m_min: [12, 11],
        precipitation_sum: [0, 3],
        precipitation_probability_max: [0, 75],
        wind_speed_10m_max: [10, 20],
      },
      daily_units: { temperature_2m_max: "°C" },
    };
  });

  const result = await getWeatherForecast({ latitude: 37.7749, longitude: -122.4194, days: 99 }, fetchImpl);
  assert.equal(result.days, 16);
  assert.equal(result.forecast.length, 2);
  assert.equal(result.forecast[0].conditions, "Clear sky");
  assert.equal(result.forecast[1].conditions, "Slight rain showers");
});

test("getCurrentWeather requires either a location or coordinate pair", async () => {
  await assert.rejects(
    () => getCurrentWeather({ latitude: 47.6 }, mockFetch(() => ({}))),
    /Provide both latitude and longitude/,
  );

  await assert.rejects(
    () => getCurrentWeather({}, mockFetch(() => ({}))),
    /Provide either location/,
  );
});
