import {copyFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
await import('../server/preview-build.mjs');
const local=relative=>fileURLToPath(new URL(relative,import.meta.url));
await rm(local('../dist/preview-manifest.json'));
await copyFile(local('static-headers.txt'),local('../dist/_headers'));
