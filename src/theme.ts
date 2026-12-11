import type { PackTheme } from '@gameslate/sdk';

/*
 * Doom's look, from the status bar and title of the Freedoom IWAD (read from its PLAYPAL and the
 * STBAR and M_DOOM patches): the bar's darkest grey (#1b1b1b) as the base, its greys (#3b3b3b to
 * #272727) as the pages, and the title logo's orange (#df670f) as the accent, lightened a fifth
 * toward white (#e5853f) so it reads at 4.5:1 on a card. The bar's red numbers aren't used: red
 * means danger in the app. The other fields are laid out as gameslate-n64 0.151.0's
 * plugin/n64-theme.ts lays out a theme from those seeds (a copy, since a plugin can't import
 * another; re-derive it if that file changes). theme.test.ts holds every text pair to 4.5:1.
 */
export const DOOM_THEME: PackTheme = {
    colors: {
        appBg: '#1b1b1b',
        panelBg: '#222222',
        mapBg: '#262626',
        surface: '#303030',
        surfaceSubtle: '#3b3b3b',
        border: '#494949',
        borderStrong: '#764b2b',
        ink: '#f4f1e6',
        muted: '#b3b1a9',
        accent: '#e5853f',
        activeBg: '#e5853f',
        activeInk: '#101010',
        trim: '#e5853f',
        pageTop: '#3b3b3b',
        pageBottom: '#272727',
        pageRim: '#191919',
        pageInk: '#fff8e6',
        cursor: '#eeb082',
        highlight: '#ea9d65',
    },
    frame: 'page',
};
