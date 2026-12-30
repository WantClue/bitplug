#!/usr/bin/env node
// Checks every plugin in plugins/. With a file name, it also writes the index
// The limits are those of main/plugin_manifest.h in forge-os.
import { sign, verify } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const MAX_SOURCE_BYTES = 8192;
const MAX_MANIFEST_BYTES = 4096;
const MAX_HOSTS = 4;
const CATEGORIES = ['alerts', 'dashboard', 'tuning'];

const PERMISSIONS = ['stats', 'blocks', 'led', 'storage', 'fan', 'tuning', 'mining'];
const NETWORK = false;
const KEYS = ['id', 'name', 'version', 'author', 'description', 'permissions', 'categories', 'features'];

const bytes = text => new TextEncoder().encode(text).length;
const isText = (value, max) => typeof value === 'string' && value.trim() !== '' && bytes(value) <= max &&
  ![...value].some(c => c < ' ' || c === '\x7f');
const isList = value => Array.isArray(value) && new Set(value).size === value.length;
const isHost = host => host.length <= 63 && /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])?$/.test(host);

/** Returns what is wrong with a plugin, as a list of sentences. */
function problems(folder, manifest, source) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return ['plugin.json must contain an object'];
  const found = [];
  const need = (ok, message) => { if (!ok) found.push(message); };

  for (const key of Object.keys(manifest)) need(KEYS.includes(key), `unknown field "${key}"`);
  need(/^[a-z0-9_-]{1,24}$/.test(folder), 'the folder name must be 1 to 24 lower case letters, digits, - or _');
  need(folder !== 'install', 'the website uses "install" itself, choose another id');
  need(manifest.id === folder, '"id" must be the same as the folder name');
  need(isText(manifest.name, 32), '"name" must be 1 to 32 bytes of text');
  need(isText(manifest.version, 15) && /^\d+\.\d+\.\d+$/.test(manifest.version), '"version" must look like 1.0.0');
  need(isText(manifest.author, 32), '"author" must be 1 to 32 bytes of text');
  need(isText(manifest.description, 160), '"description" must be 1 to 160 bytes of text');

  if (isList(manifest.permissions)) {
    const hosts = manifest.permissions.filter(p => typeof p === 'string' && p.startsWith('net:'));
    need(hosts.length <= MAX_HOSTS, `at most ${MAX_HOSTS} net: permissions`);
    for (const permission of manifest.permissions) {
      const ok = hosts.includes(permission) ? NETWORK && isHost(permission.slice(4)) : PERMISSIONS.includes(permission);
      need(ok, `permission "${permission}" is not supported`);
    }
  } else {
    found.push('"permissions" must be a list without duplicates, [] if none are needed');
  }
  need(isList(manifest.categories) && manifest.categories.every(c => CATEGORIES.includes(c)),
    `"categories" must be a list of ${CATEGORIES.join(', ')}, or []`);
  need(isList(manifest.features) && manifest.features.length >= 1 && manifest.features.length <= 6 &&
    manifest.features.every(f => isText(f, 80)), '"features" must list 1 to 6 texts of up to 80 bytes');

  need(source.trim() !== '', 'main.lua is empty');
  need(bytes(source) <= MAX_SOURCE_BYTES, `main.lua is larger than ${MAX_SOURCE_BYTES} bytes`);
  need(!source.includes('\0'), 'main.lua contains a NUL byte');
  return found;
}

/** Hex ECDSA P-256 signature. main/plugin_signature.h in forge-os checks the same text. */
function signature(plugin, privateKey, publicKey) {
  const { id, name, version, author, description, permissions, source } = plugin;
  const text = Buffer.from(['forge-os plugin 1', id, name, version, author, description, permissions.join(), source].join('\n'));
  const signed = sign('sha256', text, { key: privateKey, dsaEncoding: 'ieee-p1363' });
  if (signed.length !== 64 || !verify('sha256', text, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signed)) {
    throw new Error('PLUGIN_SIGNING_KEY does not belong to signing-key.pub.pem');
  }
  return signed.toString('hex');
}

function read(path, limit) {
  const info = lstatSync(path);
  if (!info.isFile()) throw new Error(`${path} is not a regular file`);
  if (info.size > limit) throw new Error(`${path} is larger than ${limit} bytes`);
  return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
}

function main() {
  const root = new URL('../', import.meta.url);
  const plugins = [];
  let failed = false;
  for (const folder of readdirSync(new URL('plugins/', root)).filter(name => name !== '.DS_Store').sort()) {
    let found;
    try {
      const dir = new URL(`plugins/${encodeURIComponent(folder)}/`, root);
      const files = readdirSync(dir).filter(name => name !== '.DS_Store').sort();
      if (files.join() !== 'main.lua,plugin.json') throw new Error('the folder must contain exactly plugin.json and main.lua');
      const manifest = JSON.parse(read(new URL('plugin.json', dir), MAX_MANIFEST_BYTES));
      const source = read(new URL('main.lua', dir), MAX_SOURCE_BYTES);
      found = problems(folder, manifest, source);
      plugins.push({ ...manifest, source });
    } catch (error) {
      found = [error.message];
    }
    console.log(`${found.length ? 'FAIL' : 'ok  '} ${folder}`);
    for (const problem of found) console.log(`       ${problem}`);
    failed ||= found.length > 0;
  }
  if (failed) process.exit(1);
  const output = process.argv[2];
  if (output) {
    const privateKey = process.env.PLUGIN_SIGNING_KEY;
    if (privateKey) {
      const publicKey = readFileSync(new URL('signing-key.pub.pem', root), 'utf8');
      for (const plugin of plugins) plugin.signature = signature(plugin, privateKey, publicKey);
    }
    writeFileSync(output, JSON.stringify({ version: 1, plugins }, null, 2) + '\n');
    console.log(`${output}: ${plugins.length} plugins, ${privateKey ? 'signed' : 'not signed'}`);
  }
}

main();
