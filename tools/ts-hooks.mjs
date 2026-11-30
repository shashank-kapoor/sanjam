// Resolve/load hooks for tools/ts-esm.mjs — see that file for usage.
export async function resolve(specifier, context, next) {
    try {
        return await next(specifier, context);
    } catch (e) {
        // Extensionless relative specifier -> try the .ts file.
        if (/^\.{1,2}\//.test(specifier) && !/\.[a-z0-9]+$/i.test(specifier)) {
            return next(specifier + '.ts', context);
        }
        throw e;
    }
}
