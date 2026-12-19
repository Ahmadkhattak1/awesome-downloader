// electron-builder afterPack hook.
//
// ffmpeg-static downloads one FFmpeg binary for the machine running `npm ci`.
// The macOS release builds Intel and Apple Silicon apps on one runner, so the
// app being packed may need a different FFmpeg than the one in node_modules.
// Replace it with the matching official ffmpeg-static release binary.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');

const ARCH_NAMES = { 0: 'ia32', 1: 'x64', 2: 'arm', 3: 'arm64' };

function unpackedFfmpeg(context) {
  const { electronPlatformName: platform, appOutDir, packager } = context;
  const resources = platform === 'darwin'
    ? path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : path.join(appOutDir, 'resources');
  return path.join(resources, 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
}

exports.default = async function afterPack(context) {
  const platform = context.electronPlatformName;
  const arch = ARCH_NAMES[context.arch];
  if (!arch) throw new Error(`Unsupported architecture ${context.arch} for FFmpeg.`);
  if (platform === process.platform && arch === os.arch()) return;
  const target = unpackedFfmpeg(context);
  await fs.access(target);
  const pkg = require('ffmpeg-static/package.json');
  const tag = process.env.FFMPEG_BINARY_RELEASE || pkg['ffmpeg-static']['binary-release-tag'];
  const url = `https://github.com/eugeneware/ffmpeg-static/releases/download/${tag}/ffmpeg-${platform}-${arch}.gz`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download FFmpeg for ${platform}-${arch}: HTTP ${response.status} from ${url}`);
  const binary = await promisify(zlib.gunzip)(Buffer.from(await response.arrayBuffer()));
  await fs.writeFile(target, binary, { mode: 0o755 });
  await fs.chmod(target, 0o755);
  console.log(`  • replaced FFmpeg with ${platform}-${arch} build (${tag})`);
};
