import type { PluginModule } from '@mabelguide/sdk/plugin';
import doomPack from '../src/pack.js';
import { doomPlugin } from '../src/source.js';

/* idTech 1 games (docs/plugin-architecture.md): Doom today, read through dsda-doom. */
const plugin: PluginModule = { id: 'idtech1', packs: [doomPack], sources: [doomPlugin] };
export default plugin;
