// Post-build step for the web release. Vercel cannot run Cocos Creator, so
// the built game is committed: build/web-mobile (git-ignored) is mirrored
// into web/ (tracked), which the root vercel.json serves as-is.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../build/web-mobile', import.meta.url));
const dst = fileURLToPath(new URL('../web', import.meta.url));
if (!existsSync(`${src}/index.html`)) {
    console.error('no web build found at', src);
    process.exit(1);
}
rmSync(dst, { recursive: true, force: true });
cpSync(src, dst, {
    recursive: true,
    filter: (p) => !/vercel(\.[0-9a-f]+)?\.json$/.test(p),
});
console.log('synced web build ->', dst);
