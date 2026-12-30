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
| `forge.stats()` | `stats` | Table with `hashrate` (GH/s), `power` (W), `temp`, `vr_temp` (°C), `best_diff`, `shares_accepted`, `shares_rejected`, `blocks_found`, `uptime` (s) |
| `forge.on_block(fn)` | `blocks` | Calls `fn(count)` when the miner finds a block |
| `forge.blink()` | `led` | Blinks the status LED once, unless its owner turned the LED off |
| `forge.save(text)` | `storage` | Remembers up to 1024 bytes. Written at most once every five minute, so a power cut can lose the latest change |
| `forge.load()` | `storage` | Returns the saved text, or `nil` |

A miner runs two plugins at once. Each gets 64 KB of memory and, per call,
200,000 Lua instructions or 5 seconds. A plugin that goes over a limit or raises
an error is stopped until its owner starts it again.

`math` is complete. `string` and `table` leave out patterns, `string.rep` and
`table.move`, and `string.find` searches for plain text of up to 64 bytes. There
is no `require`, `load`, `print`, `os` or `io`.

Network access, dashboard cards, and fan, tuning and mining control are planned
but not available yet.

## Review

A plugin has to be readable (no minified or generated code), do what its
description says and nothing else, and ask for no permission it doesn't use.
