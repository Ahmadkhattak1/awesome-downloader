import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DownloadEngine } from '../core/engine.mjs';
import { startBridge } from '../core/bridge.mjs';

const require = createRequire(import.meta.url);
const { submitDownload, sanitizeRequest } = require('../integration/native-host.cjs');

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'awesome-preference-test-'));
  const engine = await new DownloadEngine({ dataDirectory: path.join(root, 'state'), downloadDirectory: path.join(root, 'downloads') }).init();
  const bridge = await startBridge(engine, { dataDirectory: path.join(root, 'state'), port: 0 });
  t.after(async () => { await bridge.close(); await fs.rm(root, { recursive: true, force: true }); });
  const config = JSON.parse(await fs.readFile(path.join(root, 'state', 'bridge.json'), 'utf8'));
  return { root, engine, config };
}

test('browser downloads are asked about by default and only accept known choices', async t => {
  const { engine, root } = await setup(t);
  assert.equal(engine.settings.browserDownloads, 'ask');
  assert.throws(() => engine.updateSettings({ browserDownloads: 'always' }), /Invalid browserDownloads/);
  await engine.updateSettings({ browserDownloads: 'app' });
  const reloaded = await new DownloadEngine({ dataDirectory: path.join(root, 'state'), downloadDirectory: path.join(root, 'downloads') }).init();
  assert.equal(reloaded.settings.browserDownloads, 'app');
});

test('the extension reads and saves the choice through the native host and bridge', async t => {
  const { engine, config } = await setup(t);
  assert.deepEqual(await submitDownload(sanitizeRequest({ action: 'getPreferences' }), config), { ok: true, browserDownloads: 'ask' });
  assert.deepEqual(await submitDownload(sanitizeRequest({ action: 'setPreferences', browserDownloads: 'browser' }), config), { ok: true, browserDownloads: 'browser' });
  assert.equal(engine.settings.browserDownloads, 'browser');
  // Only the one preference is writable from the browser.
  assert.deepEqual(sanitizeRequest({ action: 'setPreferences', browserDownloads: 'app', defaultDirectory: '/tmp' }), { action: 'setPreferences', browserDownloads: 'app' });
  assert.throws(() => sanitizeRequest({ action: 'setPreferences', browserDownloads: 'sometimes' }), /Invalid browser download preference/);
  const response = await fetch(`http://127.0.0.1:${config.port}/preferences`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${config.token}` }, body: JSON.stringify({ browserDownloads: 'app', defaultDirectory: '/' }) });
  assert.equal(response.status, 200);
  assert.equal(engine.settings.browserDownloads, 'app');
  assert.notEqual(engine.settings.defaultDirectory, '/');
  assert.equal((await fetch(`http://127.0.0.1:${config.port}/preferences`)).status, 401);
});
