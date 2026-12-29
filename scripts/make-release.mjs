// Builds the package to upload to a Node.js host (cPanel "Setup Node.js App", a VPS, ...):
//
//   npm run release      →  release/  and  mevent-host.zip
//
// The server is bundled with every package it uses, so nothing has to be installed on the host:
// extract the zip into the app folder, start it, and open the site to see the setup page.
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { build } from 'esbuild';

const root = process.cwd();
const out = path.join(root, 'release');
const main = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'dist'), path.join(out, 'dist'), { recursive: true, filter: src => !/\.map$|server\.cjs$/.test(src) });
await build({
  entryPoints: ['server.ts'], outfile: path.join(out, 'dist', 'server.cjs'),
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', logLevel: 'warning',
  // vite is used only by the development server; pg-native is an optional part of pg.
  external: ['vite', 'pg-native'],
});
// The host's panel expects a package.json; there is nothing in it to install.
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify({
  name: main.name, version: main.version, private: true,
  scripts: { start: 'node app.js' }, engines: { node: '>=20.19.0' },
}, null, 2) + '\n');
// The startup file for the host ("Application startup file: app.js", cPanel's default). Written in
// old-style JavaScript so that even a very old Node.js can run it and explain what is wrong,
// instead of failing on the modern syntax of dist/server.cjs with a confusing error.
fs.writeFileSync(path.join(out, 'app.js'), `// Mevent startup file. Needs Node.js 20.19 or newer (22 recommended).
var v = process.versions.node.split('.').map(Number);
if (v[0] < 20 || (v[0] === 20 && v[1] < 19)) {
  console.error('Mevent needs Node.js 22 (at least 20.19), but this app runs on Node.js ' + process.version + '.');
  console.error('cPanel > Setup Node.js App > Edit > "Node.js version": choose 22, Save, then Restart.');
  process.exit(1);
}
process.env.NODE_ENV = 'production';
process.chdir(__dirname);
require('./dist/server.cjs');
`);
const zip = path.join(root, 'mevent-host.zip');
fs.rmSync(zip, { force: true });
// Windows has no "zip", but its "tar" writes zip files.
execSync(process.platform === 'win32' ? `tar -a -cf "${zip}" *` : `zip -qr "${zip}" .`, { cwd: out, stdio: 'inherit' });
console.log(`\nmevent-host.zip is ready (${(fs.statSync(zip).size / 1048576).toFixed(1)} MB).`);
