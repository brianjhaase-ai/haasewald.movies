// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// The web build's database (expo-sqlite) ships a .wasm file.
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');

// Design preview (PREVIEW=1, web only): swap the data layer for sample data so every screen
// can be rendered and screenshotted without API keys, network or a device.
if (process.env.PREVIEW === '1') {
  const src = (p) => path.join(__dirname, 'src', p);
  const swaps = new Map([
    [src('lib/db/index.ts'), src('preview/db.ts')],
    [src('lib/db/repo.ts'), src('preview/repo.ts')],
    [src('lib/services.ts'), src('preview/services.ts')],
    [src('lib/secrets.ts'), src('preview/secrets.ts')],
    [src('lib/updatesIo.ts'), src('preview/updatesIo.ts')],
  ]);
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const res = context.resolveRequest(context, moduleName, platform);
    if (res.type === 'sourceFile' && swaps.has(res.filePath) && !context.originModulePath.includes(`${path.sep}preview${path.sep}`)) {
      return { type: 'sourceFile', filePath: swaps.get(res.filePath) };
    }
    return res;
  };
}

module.exports = config;
