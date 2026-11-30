import type { Node } from 'cc';
import type { Meta } from '../../meta/Meta';
import type { BoosterId } from '../../meta/Economy';
import type { LevelSpec } from '../../core/types';
import type { PopupHost } from '../widgets';

export type ScreenName = 'home' | 'game' | 'levels' | 'gallery';

export interface Screen {
    readonly node: Node;
    /** Called when the screen becomes visible and whenever meta changes. */
    refresh?(): void;
    hide?(): void;
    update?(dt: number): void;
}

/** Services AppRoot hands to every screen. */
export interface AppCtx {
    readonly meta: Meta;
    readonly levels: LevelSpec[];
    /** Lives-gated level start; opens the Lives popup when out of lives. */
    play(id: number, mode?: 'normal' | 'daily'): void;
    go(name: ScreenName): void;
    readonly popups: PopupHost;
    /** Queue a booster-unlock popup for the next screen switch. */
    queueGifts(gifts: BoosterId[]): void;
    /** Open the Lives popup (also used when canPlay() fails). */
    openLives(): void;
}
