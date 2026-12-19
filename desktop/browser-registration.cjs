const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);

const BROWSERS = {
  Chrome: { registry: 'Google\\Chrome', data: 'Google/Chrome/User Data', dataRoot: 'local',
    darwin: { data: 'Google/Chrome', hosts: 'Google/Chrome/NativeMessagingHosts' },
    linux: { data: '.config/google-chrome', hosts: '.config/google-chrome/NativeMessagingHosts' } },
  Edge: { registry: 'Microsoft\\Edge', data: 'Microsoft/Edge/User Data', dataRoot: 'local',
    darwin: { data: 'Microsoft Edge', hosts: 'Microsoft Edge/NativeMessagingHosts' },
    linux: { data: '.config/microsoft-edge', hosts: '.config/microsoft-edge/NativeMessagingHosts' } },
  Brave: { registry: 'BraveSoftware\\Brave-Browser', data: 'BraveSoftware/Brave-Browser/User Data', dataRoot: 'local',
    darwin: { data: 'BraveSoftware/Brave-Browser', hosts: 'BraveSoftware/Brave-Browser/NativeMessagingHosts' },
    linux: { data: '.config/BraveSoftware/Brave-Browser', hosts: '.config/BraveSoftware/Brave-Browser/NativeMessagingHosts' } },
  // Opera documents that its native host is registered under Chrome.
  Opera: { registry: 'Google\\Chrome', data: 'Opera Software/Opera Stable', dataRoot: 'roaming', rootProfile: true,
    darwin: { data: 'com.operasoftware.Opera', hosts: 'Google/Chrome/NativeMessagingHosts' },
    linux: { data: '.config/opera', hosts: '.config/google-chrome/NativeMessagingHosts' } },
  Firefox: { registry: 'Mozilla', data: 'Mozilla/Firefox/Profiles', dataRoot: 'roaming', firefox: true,
    darwin: { data: 'Firefox/Profiles', hosts: 'Mozilla/NativeMessagingHosts' },
    linux: { data: '.mozilla/firefox', hosts: '.mozilla/native-messaging-hosts' } }
};
const HOST = 'com.awesome.downloader';

// macOS keeps browser data under ~/Library/Application Support; Linux uses
// paths relative to the home folder. Windows uses %LOCALAPPDATA%/%APPDATA%.
function posixRoot(platform, home) {
  return platform === 'darwin' ? path.join(home, 'Library', 'Application Support') : home;
}
function posixSpec(spec, platform) { return spec[platform === 'darwin' ? 'darwin' : 'linux']; }
function profileRoot(browser, { platform = process.platform, home = os.homedir(), localAppData, roamingAppData } = {}) {
  const spec = browserSpec(browser);
  if (platform === 'win32') {
    const base = spec.dataRoot === 'roaming' ? roamingAppData : localAppData;
    return base ? path.join(base, spec.data) : null;
  }
  return path.join(posixRoot(platform, home), posixSpec(spec, platform).data);
}
function nativeHostManifestPath(browser, { platform = process.platform, home = os.homedir() } = {}) {
  if (platform === 'win32') return null;
  return path.join(posixRoot(platform, home), posixSpec(browserSpec(browser), platform).hosts, `${HOST}.json`);
}
function nativeHostExecutable(integrationRoot, platform = process.platform) {
  return path.join(integrationRoot, 'integration', platform === 'win32' ? 'native-host.exe' : 'native-host.sh');
}

function browserSpec(browser) {
  const spec = BROWSERS[browser];
  if (!spec) throw new Error('Choose Chrome, Edge, Brave, Opera, or Firefox.');
  return spec;
}

async function registerBrowser({ browser, extensionId }, { dataDirectory, integrationRoot, platform = process.platform, home = os.homedir() }) {
  const spec=browserSpec(browser);
  if (typeof extensionId !== 'string' || !(spec.firefox ? /^[A-Za-z0-9@._{}-]{1,128}$/ : /^[a-p]{32}$/).test(extensionId)) throw new Error('Copy the extension ID from your browser’s extensions page.');
  const host = HOST;
  const key = `HKCU\\Software\\${spec.registry}\\NativeMessagingHosts\\${host}`;
  const folder = path.join(dataDirectory, 'NativeMessaging');
  // Opera and Chrome intentionally share the Chrome registry location and
  // therefore one allow-list manifest instead of replacing each other.
  const manifestName=browser==='Opera'?'Chrome':browser;
  const manifestPath = path.join(folder, `${manifestName}.json`);
  const manifest = { name: host, description: 'Awesome Downloader browser bridge', path: nativeHostExecutable(integrationRoot, platform), type: 'stdio' };
  if (spec.firefox) manifest.allowed_extensions = [extensionId];
  else manifest.allowed_origins = [`chrome-extension://${extensionId}/`];
  await fs.access(manifest.path);
  await fs.mkdir(folder, { recursive: true });
  let previous;
  try { previous = await fs.readFile(manifestPath, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if(previous&&!spec.firefox){
    try {
      const old=JSON.parse(previous);
      manifest.allowed_origins=[...new Set([...(old.allowed_origins||[]),...manifest.allowed_origins])].filter(value=>/^chrome-extension:\/\/[a-p]{32}\/$/.test(value));
    } catch { /* The invalid file is backed up and replaced below. */ }
  }
  const content = JSON.stringify(manifest, null, 2);
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
  if (previous && previous !== content) await fs.writeFile(`${manifestPath}.${stamp}.bak`, previous);
  if (platform === 'win32') {
    let registry = null;
    try { registry = (await exec('reg.exe', ['QUERY', key, '/ve'], { windowsHide: true })).stdout; }
    catch (error) { if (error.code !== 1) throw error; }
    const previousPath = registry?.match(/REG_SZ\s+(.+)\r?\n?/)?.[1]?.trim();
    if (registry && previousPath !== manifestPath) await fs.writeFile(path.join(folder, `${browser}.${stamp}.registry-backup.txt`), registry);
    if (previous !== content) await fs.writeFile(manifestPath, content, 'utf8');
    if (previousPath !== manifestPath) await exec('reg.exe', ['ADD', key, '/ve', '/t', 'REG_SZ', '/d', manifestPath, '/f'], { windowsHide: true });
  } else {
    // macOS and Linux browsers read the manifest from a fixed per-user folder.
    if (previous !== content) await fs.writeFile(manifestPath, content, 'utf8');
    const installed = nativeHostManifestPath(browser, { platform, home });
    let existing;
    try { existing = await fs.readFile(installed, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (existing !== content) {
      await fs.mkdir(path.dirname(installed), { recursive: true });
      if (existing) await fs.writeFile(path.join(folder, `${browser}.${stamp}.host-backup.json`), existing);
      await fs.writeFile(installed, content, 'utf8');
    }
  }
  let extensionPath = path.join(integrationRoot, 'extension');
  if (spec.firefox) {
    extensionPath = path.join(folder, 'firefox-extension');
    await fs.cp(path.join(integrationRoot, 'extension'), extensionPath, { recursive: true });
    await fs.copyFile(path.join(extensionPath, 'manifest.firefox.json'), path.join(extensionPath, 'manifest.json'));
  }
  return { ok: true, manifestPath, extensionPath };
}
// Read only extension registrations, never browser history, cookies, or page data.
async function connectInstalledBrowsers({ dataDirectory, integrationRoot, platform = process.platform, home = os.homedir(), localAppData = process.env.LOCALAPPDATA, roamingAppData = process.env.APPDATA }, { register = registerBrowser, includeSetupState = false } = {}) {
  const results = [];
  const roots = { platform, home, localAppData, roamingAppData };
  const expected = await fs.realpath(path.join(integrationRoot, 'extension'));
  for (const [browser, spec] of Object.entries(BROWSERS).filter(([,value])=>!value.firefox)) {
    const root = profileRoot(browser, roots);
    if(!root)continue;
    let profiles;
    try { profiles = await fs.readdir(root, { withFileTypes: true }); } catch { continue; }
    if(spec.rootProfile)profiles=[{name:'.',isDirectory:()=>true},...profiles];
    const ids = new Set(), matchedProfiles = new Set(), setupStates = [];
    for (const profile of profiles.filter(p => p.isDirectory() && (p.name==='.'||/^(Default|Profile \d+)$/.test(p.name)))) {
      const inspected = await require('./browser-extension-state.cjs').readProfile(path.join(root, profile.name));
      setupStates.push(inspected.state);
        try {
          const settings = inspected.settings;
          for (const [id, entry] of Object.entries(settings)) {
            if (id === require('./extension-store.cjs').EXTENSION_ID) {
              if (inspected.state === 'connected') {
                ids.add(id); matchedProfiles.add(profile.name);
              }
              continue;
            }
            if (require('./browser-extension-state.cjs').disabled(entry)) continue;
            if (!/^[a-p]{32}$/.test(id) || !entry.path || !path.isAbsolute(entry.path)) continue;
            const installed = await fs.realpath(entry.path).catch(() => null);
            let ownExtension=platform==='linux'?installed===expected:installed?.toLowerCase()===expected.toLowerCase();
            if(installed&&!ownExtension){
              const manifest=JSON.parse(await fs.readFile(path.join(installed,'manifest.json'),'utf8'));
              const background=await fs.readFile(path.join(installed,'background.js'),'utf8');
              ownExtension=manifest.name==='Awesome Downloader Integration'&&manifest.background?.service_worker==='background.js'&&background.includes("const HOST = 'com.awesome.downloader'");
            }
            if (ownExtension) { ids.add(id); matchedProfiles.add(profile.name); }
          }
        } catch { /* A running browser can temporarily replace a preference file. */ }
    }
    if (ids.size) {
      let result;
      for(const extensionId of ids)result=await register({ browser, extensionId }, { dataDirectory, integrationRoot });
      results.push({ browser, connected: true, profiles: matchedProfiles.size });
    } else if (includeSetupState) {
      const setupState = ['approval', 'disabled', 'removed'].find(value => setupStates.includes(value)) || 'missing';
      results.push({ browser, connected: false, profiles: 0, setupState });
    }
  }
  const firefoxRoot = profileRoot('Firefox', roots);
  if (firefoxRoot) {
    const matchedProfiles = [];
    let profiles = [];
    try { profiles = await fs.readdir(firefoxRoot, { withFileTypes: true }); } catch { /* Firefox is not installed or has no profile yet. */ }
    for (const profile of profiles.filter(entry => entry.isDirectory())) {
      try {
        const extensions = JSON.parse(await fs.readFile(path.join(firefoxRoot, profile.name, 'extensions.json'), 'utf8')).addons || [];
        if (extensions.some(addon => addon.id === 'awesome-downloader@morluto.local' && addon.active !== false && addon.appDisabled !== true)) matchedProfiles.push(profile.name);
      } catch { /* A running browser can temporarily replace its add-on database. */ }
    }
    if (matchedProfiles.length) {
      await register({ browser: 'Firefox', extensionId: 'awesome-downloader@morluto.local' }, { dataDirectory, integrationRoot });
      results.push({ browser: 'Firefox', connected: true, profiles: matchedProfiles.length });
    }
  }
  return results;
}
async function prepareNativeHost(integrationRoot, executable, platform = process.platform) {
  const folder = path.join(integrationRoot, 'integration');
  if (platform !== 'win32') {
    // Browsers start this script directly. It runs the bundled Electron as Node,
    // so no separate Node.js installation is needed.
    const script = '#!/bin/sh\n' +
      'DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\n' +
      'RUNTIME=$(cat "$DIR/runtime-path.txt")\n' +
      'ELECTRON_RUN_AS_NODE=1 exec "$RUNTIME" "$DIR/native-host.cjs"\n';
    const target = path.join(folder, 'native-host.sh');
    await fs.writeFile(target, script, { mode: 0o755 });
    await fs.chmod(target, 0o755);
    await fs.writeFile(path.join(folder, 'runtime-path.txt'), executable, 'utf8');
    return;
  }
  const target = path.join(folder, 'native-host.exe');
  try { await fs.access(target); }
  catch {
    const compiler = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    await exec(compiler, ['/nologo', '/target:exe', `/out:${target}`, path.join(folder, 'NativeHostLauncher.cs')], { windowsHide: true });
  }
  await fs.writeFile(path.join(folder, 'runtime-path.txt'), executable, 'utf8');
}
module.exports = { BROWSERS, browserSpec, profileRoot, nativeHostManifestPath, nativeHostExecutable, registerBrowser, connectInstalledBrowsers, prepareNativeHost };
