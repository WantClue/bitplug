# Contributing a plugin

1. Create `plugins/<id>/` with exactly two files, `plugin.json` and `main.lua`.
2. Try it on your own miner: **Plugins > Installed > Choose files**.
3. Run `node scripts/build-index.mjs` (needs Node.js, nothing to install).
4. Open a pull request that says what the plugin does and why it needs each permission.

Raise `version` with every change.
Contributions are licensed under the GPL-3.0, like the rest of this repository.

## plugin.json

```json
{
  "id": "block-party",
  "name": "Block Party",
  "version": "1.0.0",
  "author": "WantClue",
  "description": "Blinks the status LED for an hour when this miner finds a block.",
  "permissions": ["blocks", "led"],
  "categories": ["alerts"],
  "features": ["LED blinks for an hour after a block"]
}
```

| Field | Rules |
|---|---|
| `id` | Same as the folder: up to 24 lower case letters, digits, `-` or `_`. Never changes |
| `name`, `author` | Up to 32 bytes |
| `version` | Three numbers, such as `1.0.0` |
| `description` | Up to 160 bytes |
| `permissions` | Only what the plugin really uses, see below. `[]` if none |
| `categories` | Any of `alerts`, `dashboard`, `tuning`, or `[]` |
| `features` | 1 to 6 short points of up to 80 bytes |

## main.lua

Up to 8 KB of Lua 5.5. It runs once when the plugin starts. Whatever should
happen later has to be registered there with `forge.every` or `forge.on_block`.

| Function | Permission | What it does |
|---|---|---|
| `forge.log(text)` | none | Adds a line to the plugin's log, which keeps the latest 8 |
| `forge.every(seconds, fn)` | none | Calls `fn` regularly, 1 to 86400 seconds, up to 4 timers |
| `forge.time()` | none | Local time as a table with `year`, `month`, `day`, `hour`, `min`, `sec`, `wday` (1 is Sunday), or `nil` until the clock is set |
| `forge.setting(label, default, choices)`, `forge.setting(label, default, min, max)` | none | Lets the owner change a value in the web UI and returns it, see below |
| `forge.stats()` | `stats` | Table with `hashrate` (GH/s), `power` (W), `temp`, `vr_temp` (°C), `best_diff`, `shares_accepted`, `shares_rejected`, `blocks_found`, `uptime` (s), `frequency` (MHz), `voltage` (mV, as set), `fan` (%), `error_rate` (% of hashes the ASICs got wrong, averaged over about a minute, `nil` until measured) |
| `forge.on_block(fn)` | `blocks` | Calls `fn(count)` when the miner finds a block |
| `forge.blink()` | `led` | Blinks the status LED once, unless its owner turned the LED off |
| `forge.save(text)` | `storage` | Remembers up to 1024 bytes. Written at most once every five minute, so a power cut can lose the latest change |
| `forge.load()` | `storage` | Returns the saved text, or `nil` |
| `forge.fan(percent)` | `fan` | Sets the fan, 20 to 100. Without a number, the owner's fan setting applies again |
| `forge.tune(mhz, mv)` | `tuning` | Sets frequency and core voltage. Without numbers, the owner's settings apply again |
| `forge.pause()`, `forge.resume()` | `mining` | Powers the ASICs down and up again. The pool connection stays |

A miner runs two plugins at once. Each gets 64 KB of memory and, per call,
200,000 Lua instructions or 5 seconds. A plugin that goes over a limit or raises
an error is stopped until its owner starts it again.

`math` is complete. `string` and `table` leave out patterns, `string.rep` and
`table.move`, and `string.find` searches for plain text of up to 64 bytes. There
is no `require`, `load`, `print`, `os` or `io`.

Network access and dashboard cards are planned but not available yet.

## Settings

```lua
local MODE = forge.setting("Day mode", "balanced", {"performance", "balanced", "efficiency"})
local MAX_MHZ = forge.setting("Highest MHz", 525, 430, 610)
```

- Declare settings while `main.lua` starts, not in a timer. Up to 8 per plugin.
- A choice needs 2 to 8 texts of up to 24 bytes. A label has up to 32 bytes.
- If default, min and max are whole numbers, only whole numbers are accepted.
- The settings appear next to the plugin once it has been enabled. Saving restarts
  the plugin.
- Values are kept when the plugin is disabled or updated, as long as the label
  stays the same. A value that no longer fits is replaced by the default.

## Controlling the miner

- Nothing is written to the saved settings. When the plugin stops, fails or is
  turned off, the owner's settings apply again.
- Changes take effect within a few seconds.
- `forge.tune` allows 100 to 610 MHz and 1000 to 1200 mV. If the owner turned on
  overclock mode and saved higher values, those are the limit.
- `forge.fan` and `forge.tune` move values into the allowed range and return what
  they set: `local mhz, mv = forge.tune(700, 1300)` gives 610 and 1200.
- The miner speeds the fan up by itself above 60 °C (ASIC) or 80 °C (voltage
  regulator), whatever the plugin asked for. Overheat protection stays active.
- Only one plugin at a time can hold the fan, the tuning or the pause. For a
  second one the call raises an error.
- After a crash, overheating or a supply voltage drop, plugins stay off until
  the owner turns them on again.

## Review

A plugin has to be readable (no minified or generated code), do what its
description says and nothing else, and ask for no permission it doesn't use.
