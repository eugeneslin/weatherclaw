import assert from "node:assert/strict";
import { test } from "node:test";
import plugin, { getCurrentWeather, getWeatherForecast } from "../src/index.js";

type MockResponse = {
  ok: boolean;
  status: number;
  statusText: string;
  text: () => Promise<string>;
};

function mockFetch(handler: (url: URL, init?: RequestInit) => string): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const raw = input instanceof Request ? input.url : String(input);
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => handler(new URL(raw), init),
    } as MockResponse;
  }) as typeof fetch;
}

function mockFetchResponse(status: number, statusText: string, body = ""): typeof fetch {
  return (async () => ({
    ok: status >= 200 && status < 300,
    status,
    statusText,
    text: async () => body,
  } as MockResponse)) as unknown as typeof fetch;
}

test("getCurrentWeather fetches a current wttr.in report for a named location", async () => {
  const fetchImpl = mockFetch((url, init) => {
    assert.equal(url.hostname, "wttr.in");
    assert.equal(url.pathname, "/Seattle%2C%20WA");
    assert.equal(url.search, "?ATu0");
    assert.equal((init?.headers as Record<string, string>)["User-Agent"], "openclaw-weather-plugin/0.1");
    return "Weather report: Seattle: ☁️ +58°F\n";
  });

  const result = await getCurrentWeather({ location: "Seattle, WA", units: "imperial" }, fetchImpl);
  assert.equal(result.source, "wttr.in");
  assert.equal(result.location, "Seattle, WA");
  assert.equal(result.units, "imperial");
  assert.equal(result.summary, "Weather report: Seattle: ☁️ +58°F");
  assert.equal(result.report, "Weather report: Seattle: ☁️ +58°F");
});

test("getWeatherForecast clamps forecast days and accepts direct coordinates", async () => {
  const fetchImpl = mockFetch((url) => {
    assert.equal(url.hostname, "wttr.in");
    assert.equal(url.pathname, "/37.7749%2C-122.4194");
    assert.equal(url.search, "?ATm");
    return "San Francisco forecast\nDay 1\nDay 2\nDay 3";
  });

  const result = await getWeatherForecast({ latitude: 37.7749, longitude: -122.4194, days: 99 }, fetchImpl);
  assert.equal(result.days, 3);
  assert.equal(result.summary, "San Francisco forecast");
  assert.equal(result.report, "San Francisco forecast\nDay 1\nDay 2\nDay 3");
});

test("getWeatherForecast maps one and two day requests to wttr.in report options", async () => {
  const oneDayFetch = mockFetch((url) => {
    assert.equal(url.search, "?ATm1");
    return "one day";
  });
  const twoDayFetch = mockFetch((url) => {
    assert.equal(url.search, "?ATm2");
    return "two days";
  });

  assert.equal((await getWeatherForecast({ location: "Paris", days: 1 }, oneDayFetch)).days, 1);
  assert.equal((await getWeatherForecast({ location: "Paris", days: 2 }, twoDayFetch)).days, 2);
});

test("weather tools require either a location or coordinate pair", async () => {
  await assert.rejects(
    () => getCurrentWeather({ latitude: 47.6 }, mockFetch(() => "unused")),
    /Provide both latitude and longitude/,
  );

  await assert.rejects(
    () => getCurrentWeather({}, mockFetch(() => "unused")),
    /Provide either location/,
  );
});

test("weather tools reject invalid units and empty reports", async () => {
  await assert.rejects(
    () => getCurrentWeather({ location: "Seattle", units: "kelvin" }, mockFetch(() => "unused")),
    /units must be either/,
  );

  await assert.rejects(
    () => getCurrentWeather({ location: "Seattle" }, mockFetch(() => "\n\n")),
    /empty weather report/,
  );
});

test("weather tools return a clear rate limit error", async () => {
  await assert.rejects(
    () => getCurrentWeather({ location: "Seattle" }, mockFetchResponse(429, "Too Many Requests")),
    /rate-limited/,
  );
});

test("plugin registers expected OpenClaw tool contracts", () => {
  const names: string[] = [];
  plugin.register({
    registerTool(tool: { name: string }) {
      names.push(tool.name);
    },
  } as never);

  assert.deepEqual(names, ["weather_current", "weather_forecast"]);
});
