import type { PluginAssetsModule } from '@mabelguide/sdk/plugin';
import { doomAssetExtractor } from '../src/tools/assets.js';

/* Maps, meshes and route graphs from the player's WADs, built in the core's sandbox. */
const assets: PluginAssetsModule = {
    id: 'idtech1',
    extractors: new Map([['doom', doomAssetExtractor]]),
};
export default assets;
