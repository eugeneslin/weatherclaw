# OpenClaw Weather Plugin

OpenClaw plugin that exposes weather tools backed by the public [Open-Meteo](https://open-meteo.com/) APIs. It does not require an API key.

## Tools

- `weather_current` — current temperature, apparent temperature, precipitation, humidity, wind, cloud cover, and condition text.
- `weather_forecast` — 1-16 day daily forecast with high/low temperatures, precipitation totals/probability, wind, and condition text.

Both tools accept either:

- `location`: place name to geocode, such as `Seattle, WA`; or
- `latitude` and `longitude`: numeric coordinates to skip geocoding.

Optional parameters:

- `units`: `metric` or `imperial` (`metric` by default)
- `days`: forecast length for `weather_forecast`, clamped to 1-16 (`7` by default)

## Development

```sh
npm install
npm run verify
```

`npm run verify` cleans the repo, builds TypeScript, and runs the Node test suite.

## OpenClaw install from a local checkout

From this repository:

```sh
npm install
npm run build
```

Then install/enable the plugin using the current OpenClaw local plugin workflow for your environment, pointing OpenClaw at this package directory. The package advertises its entrypoint through:

```json
{
  "openclaw": {
    "extensions": ["./dist/index.js"]
  }
}
```

After installing, restart or reload OpenClaw if required, then verify:

```sh
openclaw status
openclaw plugins list
```

Look for the `weather` plugin and the `weather_current` / `weather_forecast` tool contracts.

## Example prompts

- "What's the weather in Seattle right now?"
- "Will it rain in San Francisco this weekend?"
- "Give me a 5-day forecast for 37.7749,-122.4194 in imperial units."

## Privacy and network access

The plugin sends requested location names to Open-Meteo's geocoding API. Direct latitude/longitude lookups avoid geocoding but still send coordinates to Open-Meteo for forecast data. No API keys or credentials are used.
