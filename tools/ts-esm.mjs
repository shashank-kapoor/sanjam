// Node ESM hooks: let tools import the TS core directly (extensionless
// specifiers like `from './Board'` resolve to './Board.ts'; Node's type
// stripping handles the syntax). Register with:
//   node --import ./tools/ts-esm.mjs tools/gen-levels.mjs
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

register(pathToFileURL(new URL('./ts-hooks.mjs', import.meta.url).pathname));
