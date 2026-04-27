# OpenClaw Weather Plugin

OpenClaw plugin that exposes weather report tools backed by [wttr.in](https://wttr.in/). It does not require an API key.

## Tools

- `weather_current` — concise current weather report from wttr.in.
- `weather_forecast` — text forecast report from wttr.in, 1-3 days.

Both tools accept either:

- `location`: place name, airport code, or address, such as `Seattle, WA`; or
- `latitude` and `longitude`: numeric coordinates.

Optional parameters:

- `units`: `metric` or `imperial` (`metric` by default)
- `days`: forecast length for `weather_forecast`, clamped to 1-3 (`3` by default; wttr.in text reports support up to 3 days)

The tools return a structured payload containing the requested location, unit system, source, wttr.in URL, and the raw text `report`.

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
- "Give me a 2-day forecast for 37.7749,-122.4194 in imperial units."

## Privacy and network access

The plugin sends requested location names or coordinates to wttr.in. No API keys or credentials are used.
