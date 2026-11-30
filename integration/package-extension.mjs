import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

// Builds the browser-extension submission archives without PowerShell so the
// same packages can be produced on Windows, macOS, Linux or CI.
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extensionRoot = path.join(projectRoot, 'extension');
const outputDirectory = path.join(projectRoot, 'release-extension');

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value;
  }
  return table;
})();
const crc32 = buffer => {
  let crc = -1;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
};

// A fixed DOS timestamp keeps rebuilds byte-identical.
const DOS_TIME = 0, DOS_DATE = 0x21;

async function collectFiles(directory, relative = '') {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const name = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await collectFiles(path.join(directory, entry.name), name));
    else files.push({ name, file: path.join(directory, entry.name) });
  }
  return files;
}

function createArchive(entries) {
  const localParts = [], centralParts = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const compressed = deflateRawSync(data);
    const nameBytes = Buffer.from(name, 'utf8');
    const checksum = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBytes, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);

    offset += local.length + nameBytes.length + compressed.length;
  }
  const directory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, directory, end]);
}

async function build({ manifestName, archiveName, keepManifest }) {
  const files = (await collectFiles(extensionRoot))
    .filter(entry => !entry.name.endsWith('.test.cjs'))
    .filter(entry => entry.name !== (keepManifest === 'manifest.json' ? 'manifest.firefox.json' : 'manifest.json'))
    .sort((left, right) => left.name.localeCompare(right.name));
  const entries = await Promise.all(files.map(async entry => ({
    name: entry.name === 'manifest.firefox.json' ? manifestName : entry.name,
    data: await fs.readFile(entry.file)
  })));
  const archivePath = path.join(outputDirectory, archiveName);
  await fs.writeFile(archivePath, createArchive(entries));
  return archivePath;
}

const chromeManifest = JSON.parse(await fs.readFile(path.join(extensionRoot, 'manifest.json'), 'utf8'));
const firefoxManifest = JSON.parse(await fs.readFile(path.join(extensionRoot, 'manifest.firefox.json'), 'utf8'));
await fs.mkdir(outputDirectory, { recursive: true });

const packages = [
  await build({ manifestName: 'manifest.json', archiveName: `Awesome-Downloader-Extension-${chromeManifest.version}.zip`, keepManifest: 'manifest.json' }),
  await build({ manifestName: 'manifest.json', archiveName: `Awesome-Downloader-Firefox-${firefoxManifest.version}.zip`, keepManifest: 'manifest.firefox.json' })
];
const sums = [];
for (const archivePath of packages) {
  const digest = createHash('sha256').update(await fs.readFile(archivePath)).digest('hex');
  sums.push(`${digest}  ${path.basename(archivePath)}`);
  process.stdout.write(`${path.basename(archivePath)} ${digest}\n`);
}
await fs.writeFile(path.join(outputDirectory, 'SHA256SUMS-extension.txt'), `${sums.join('\n')}\n`);
process.stdout.write(`Extension packages written to ${outputDirectory}\n`);
