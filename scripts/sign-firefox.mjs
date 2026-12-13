import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const REPO = 'PascalLuginbuehl/youtube-blocker';
const SOURCE_DIR = '.output/firefox-mv2';
const ARTIFACTS_DIR = '.output/signed';

function run(command, args) {
  execFileSync(command, args, { stdio: 'inherit', env: process.env });
}

if (!process.env.WEB_EXT_API_KEY || !process.env.WEB_EXT_API_SECRET) {
  console.error('Missing WEB_EXT_API_KEY or WEB_EXT_API_SECRET in environment.');
  process.exit(1);
}

run('npx', ['wxt', 'build', '--browser', 'firefox']);

const manifest = JSON.parse(readFileSync(path.join(SOURCE_DIR, 'manifest.json'), 'utf8'));
const version = manifest.version;
const addonId = manifest.browser_specific_settings?.gecko?.id;
if (!version || !addonId) {
  console.error('Built manifest is missing version or browser_specific_settings.gecko.id.');
  process.exit(1);
}

rmSync(ARTIFACTS_DIR, { recursive: true, force: true });
mkdirSync(ARTIFACTS_DIR, { recursive: true });

run('npx', [
  'web-ext',
  'sign',
  '--source-dir',
  SOURCE_DIR,
  '--artifacts-dir',
  ARTIFACTS_DIR,
  '--channel',
  'unlisted',
  '--no-input',
]);

const xpis = readdirSync(ARTIFACTS_DIR).filter((name) => name.endsWith('.xpi'));
if (xpis.length !== 1) {
  console.error(`Expected 1 signed .xpi in ${ARTIFACTS_DIR}, found ${xpis.length}.`);
  process.exit(1);
}

const xpiFilename = `purposetube-${version}.xpi`;
const xpiPath = path.join(ARTIFACTS_DIR, xpiFilename);
if (xpis[0] !== xpiFilename) {
  renameSync(path.join(ARTIFACTS_DIR, xpis[0]), xpiPath);
}

const sha256 = createHash('sha256').update(readFileSync(xpiPath)).digest('hex');
const updates = {
  addons: {
    [addonId]: {
      updates: [
        {
          version,
          update_link: `https://github.com/${REPO}/releases/download/v${version}/${xpiFilename}`,
          update_hash: `sha256:${sha256}`,
        },
      ],
    },
  },
};

const updatesPath = path.join(ARTIFACTS_DIR, 'updates.json');
writeFileSync(updatesPath, `${JSON.stringify(updates, null, 2)}\n`);

console.log(`Signed XPI: ${xpiPath}`);
console.log(`Update manifest: ${updatesPath}`);
