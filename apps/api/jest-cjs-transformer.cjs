const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const tsJest = require('ts-jest').default;

const TRANSFORMER_SALT = 'brewlite-cjs-v2';

/**
 * Wraps ts-jest so NestJS 12 ESM-only packages (@nestjs/*) compile cleanly
 * to CommonJS on Node 22 LTS as well as Node 24+.
 */
module.exports = {
  createTransformer(transformerConfig) {
    const inner = tsJest.createTransformer(transformerConfig);
    return {
      ...inner,
      getCacheKey(sourceText, sourcePath, options) {
        const baseKey = inner.getCacheKey(sourceText, sourcePath, options);
        return createHash('sha256')
          .update(baseKey)
          .update(TRANSFORMER_SALT)
          .digest('hex');
      },
      process(sourceText, sourcePath, options) {
        const sanitizedSource = sourceText.includes('createRequire(import.meta.url)')
          ? sourceText.replace(
              /^[ \t]*const require\s*=\s*createRequire\(import\.meta\.url\);?\r?\n?/gm,
              '',
            )
          : sourceText;
        const result = inner.process(sanitizedSource, sourcePath, options);
        const code = typeof result === 'string' ? result : result.code;
        if (!code.includes('import.meta.')) {
          return result;
        }
        const rewritten = code
          .replace(/import\.meta\.url/g, () =>
            JSON.stringify(pathToFileURL(sourcePath).href),
          )
          .replace(/import\.meta\.dirname/g, '__dirname')
          .replace(/import\.meta\.filename/g, '__filename');
        return typeof result === 'string'
          ? rewritten
          : { ...result, code: rewritten };
      },
    };
  },
};
