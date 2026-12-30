# Bitplug

Plugins for miners running [ForgeOS](https://github.com/WantClue/forge-os).
A plugin is a small Lua script that runs in a sandbox on the miner and can only
use what its owner approved.

**[Browse the plugins](https://wantclue.github.io/bitplug/)**

| Plugin | What it does |
|---|---|
| [Block Party](plugins/block-party) | Blinks the status LED for an hour when the miner finds a block |
| [Heartbeat](plugins/heartbeat) | Logs hashrate, temperature and shares, and counts its own starts |
| [Night Tuner](plugins/night-tuner) | By day the most hashrate below a target temperature, at night slow and quiet |

## Install a plugin

Plugins need a ForgeOS version with plugin support, which is still in
development. Download `plugin.json` and `main.lua` from the website, open
**Plugins > Installed** on your miner and choose both files.

## Write a plugin

See [CONTRIBUTING.md](CONTRIBUTING.md). Every plugin is reviewed before it is added.

## How it works

Every push to `main` checks the plugins and publishes `site/` to GitHub Pages,
together with a generated `index.json` that lists all plugins including their
source. The plugins in it are signed, and miners check that with the public key
in `signing-key.pub.pem`. To see the website locally:

```
node scripts/build-index.mjs site/index.json
python3 -m http.server -d site
```
