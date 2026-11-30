# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

One Cocos Creator 3.8 project shipped to iOS, Android and the web (Vercel). The UI is the game's own drawn world on every platform, not native OS chrome.

## Users

Casual puzzle players aged 25 to 55, mostly women, playing 2 to 5 minute sessions one-handed on a phone in portrait. Fans of Parking Jam, Car Out, Screw Puzzle and Color Block Jam. (Source: PRD.)

## Product Purpose

Sand Jam is a parking-jam puzzle: tap cars out of a jammed lot onto a moving road, where each car collects its own colour of sand from a framed sand picture. A level is won when the picture is fully collected. Success is players coming back daily and playing many levels per session.

## Positioning

The picture is real granular sand (tens of thousands of grains that funnel and slump) and the cars physically collect it from a moving road. The puzzle is the order cars leave the lot.

## Operating Context

- Home screen -> play the next level -> win -> coins -> next level or home.
- No timer and no move limit; bumps are free. The only fail state is a jammed road.
- 120 solver-verified levels, difficulty ramping.

## Capabilities and Constraints

- Meta (Phase 4): coins, saved progress, boosters (Shuffle, Lift, Swap, Extra road spot), lives (5, one per 30 minutes), picture gallery in albums, daily reward, daily challenge.
- No ads and no in-app purchases in this release (user decision). Coins are earned only by playing.
- Core rules stay engine-free TypeScript under `assets/core/`; meta rules under `assets/meta/`.
- Rules follow the Rules Spec (moving road), not the PRD's holding slots.
- Design resolution 1080x1920 portrait; tap targets at least 96 design px.
- Undecided: store bundle identifiers, final store name availability for "Sand Jam", fonts licence review, analytics.

## Brand Commitments

- Name: Sand Jam (working name chosen by the owner; store availability unchecked).
- Art direction: glossy toy cars, wooden picture frame, neutral cream/asphalt environment, eight saturated sand colours (red, orange, yellow, green, blue, purple, pink, white). Sand art, never pixel art.

## Evidence on Hand

- 120 levels in `assets/resources/levels/`, generated sprites in `assets/resources/sprites/`.
- No playtest data, reviews or metrics exist; none may be invented.

## Product Principles

1. The sand picture is the star: every screen leads with it.
2. Never punish curiosity: bumps are free, rules are visible.
3. Every reward is earned by play; nothing is sold in this release.
4. One thumb, portrait, readable at arm's length.
