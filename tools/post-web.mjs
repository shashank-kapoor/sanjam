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

// Guard: a .gitignore rule once dropped web/assets/*/native from the commit,
// which left the deployed game stuck on the splash screen.
import { execSync } from 'node:child_process';
const ignored = execSync('git status --porcelain --ignored -- web', { encoding: 'utf-8' })
    .split('\n').filter((l) => l.startsWith('!!'));
if (ignored.length > 0) {
    console.error('web/ contains git-ignored files, the deploy would be incomplete:\n' + ignored.join('\n'));
    process.exit(1);
}
