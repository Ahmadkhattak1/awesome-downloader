const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');

const DEFINITIONS = {
  Chrome: { url: 'chrome://extensions/', candidates: [
    ['LOCALAPPDATA', 'Google/Chrome/Application/chrome.exe'], ['ProgramFiles', 'Google/Chrome/Application/chrome.exe'], ['ProgramFiles(x86)', 'Google/Chrome/Application/chrome.exe']
  ] },
  Edge: { url: 'edge://extensions/', candidates: [
    ['ProgramFiles(x86)', 'Microsoft/Edge/Application/msedge.exe'], ['ProgramFiles', 'Microsoft/Edge/Application/msedge.exe'], ['LOCALAPPDATA', 'Microsoft/Edge/Application/msedge.exe']
  ] },
  Brave: { url: 'brave://extensions/', candidates: [
    ['LOCALAPPDATA', 'BraveSoftware/Brave-Browser/Application/brave.exe'], ['ProgramFiles', 'BraveSoftware/Brave-Browser/Application/brave.exe'], ['ProgramFiles(x86)', 'BraveSoftware/Brave-Browser/Application/brave.exe']
  ] },
  Opera: { url: 'opera://extensions/', candidates: [
    ['LOCALAPPDATA', 'Programs/Opera/launcher.exe'], ['LOCALAPPDATA', 'Programs/Opera GX/launcher.exe'], ['ProgramFiles', 'Opera/launcher.exe'], ['ProgramFiles(x86)', 'Opera/launcher.exe']
  ] },
  Firefox: { url: 'about:debugging#/runtime/this-firefox', firefox: true, candidates: [
    ['ProgramFiles', 'Mozilla Firefox/firefox.exe'], ['ProgramFiles(x86)', 'Mozilla Firefox/firefox.exe'], ['LOCALAPPDATA', 'Mozilla Firefox/firefox.exe']
  ] }
};

// macOS: application bundles. Linux: command names looked up on PATH.
const POSIX = {
  Chrome: { darwin: ['Google Chrome.app/Contents/MacOS/Google Chrome'], linux: ['google-chrome', 'google-chrome-stable'] },
  Edge: { darwin: ['Microsoft Edge.app/Contents/MacOS/Microsoft Edge'], linux: ['microsoft-edge', 'microsoft-edge-stable'] },
  Brave: { darwin: ['Brave Browser.app/Contents/MacOS/Brave Browser'], linux: ['brave-browser', 'brave', 'brave-browser-stable'] },
  Opera: { darwin: ['Opera.app/Contents/MacOS/Opera', 'Opera GX.app/Contents/MacOS/Opera'], linux: ['opera'] },
  Firefox: { darwin: ['Firefox.app/Contents/MacOS/firefox'], linux: ['firefox', 'firefox-esr'] }
};

function definitionFor(browser) {
  const definition = DEFINITIONS[browser];
  if (!definition) throw new Error('Choose Chrome, Edge, Brave, Opera, or Firefox.');
  return definition;
}

async function exists(file) {
  try { await fs.access(file); return true; } catch { return false; }
}
async function findBrowserExecutable(browser, environment = process.env, platform = process.platform) {
  const definition = definitionFor(browser);
  if (platform === 'darwin') {
    const roots = ['/Applications', environment.HOME && path.join(environment.HOME, 'Applications')].filter(Boolean);
    for (const root of roots) for (const relative of POSIX[browser].darwin) {
      const executable = path.join(root, relative);
      if (await exists(executable)) return executable;
    }
    return null;
  }
  if (platform !== 'win32') {
    const folders = [...String(environment.PATH || '').split(path.delimiter), '/usr/bin', '/usr/local/bin', '/snap/bin'].filter(Boolean);
    for (const name of POSIX[browser].linux) for (const folder of folders) {
      const executable = path.join(folder, name);
      if (await exists(executable)) return executable;
    }
    return null;
  }
  for (const [rootName, relative] of definition.candidates) {
    const root = environment[rootName];
    if (!root) continue;
    const executable = path.join(root, relative);
    try { await fs.access(executable); return executable; } catch { /* Try the next supported location. */ }
  }
  return null;
}

async function openBrowser(browser, environment = process.env) {
  definitionFor(browser);
  const executable = await findBrowserExecutable(browser, environment);
  if (!executable) throw new Error(`${browser} was not found.`);
  await new Promise((resolve, reject) => {
    const child = spawn(executable, [], { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
  return { browser };
}
async function openExtensionStore(browser, environment = process.env) {
  const { STORE_URL, storeBrowser } = require('./extension-store.cjs');
  if (!storeBrowser(browser)) throw new Error('No published store extension is configured for this browser.');
  const executable = await findBrowserExecutable(browser, environment);
  if (!executable) throw new Error(`${browser} was not found.`);
  await new Promise((resolve, reject) => {
    const child = spawn(executable, [STORE_URL], { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
  return { browser };
}
module.exports = { DEFINITIONS, POSIX, definitionFor, findBrowserExecutable, openBrowser, openExtensionStore };
