# Moon Shard — Christmas release

**Target:** December 25, 2026 | **Status:** Proposed, pending coordinator validation

## Vision
A personalized, forgiving planetary platforming adventure for Finn and Mav. Preserve their original game and PLAN.md. Make exploration rewarding independently of boss combat. Support taking turns on one device and independent play on separate devices; shared-world multiplayer is deferred.

## Release scope
| Priority | Deliverable |
|---|---|
| Essential | Keyboard and landscape phone/tablet multitouch; accessible menus and planet selection |
| Essential | Two polished secret chambers with clues, safe exits and persistent rewards |
| Essential | Unique treasure identities, journal, save migration and isolated local profiles |
| High | Sword and Spaceblaster environmental gates; explicit player context; Vercel preview and migration |
| Stretch | Gamepad, additional rooms, cosmetic rewards, 67 Easter egg |
| Later | Shared-world co-op, jetpacks, pets, spaceship customization, webcam controls |

## Gameplay
Land → explore → discover clues and secrets → collect rewards → defeat boss → unlock worlds and abilities → revisit earlier planets. Keep existing main unlock graph (Moon → Earth; inward Venus → Mercury or outward Mars → Jupiter → Saturn → Uranus → Neptune → Pluto). Optional secrets must never block main progression.

First two rooms: an early Moon chamber accessible with the starting sword, plus a Moon reinforced vault accessible after acquiring Jupiter's existing Spaceblaster. If feasible, add Mars Buried Temple or Earth Lost Observatory. Entrances are anchored in seeded terrain; authored chambers load separately. Clues should communicate the missing ability without revealing all rewards. Actual anchors and room layouts require playtesting. No new movement ability required for launch.

Journal shows unique treasures, completed secrets and boss shard separately; completion is derived from these categories. Food can respawn; unique rewards cannot. Keep death forgiving and preserve earned progress. Personalization: optional blue/red suit defaults, and a hidden Masters of Dorks / 67 achievement; avoid public identifiers or personal information.

## Experience requirements
A child can select a profile, customize a character, land, move/jump/attack simultaneously, use equipment, eat, open journal/bag, discover a secret and return to the map without a keyboard. Portrait may show a rotate prompt during gameplay; sign-in and menus remain usable. No camera, chat or public profiles.

## Schedule (proposed, not a commitment)
Dec 19: baseline and contracts. Dec 20: parallel modules. Dec 21: integrated vertical slice. Dec 22: second room, journal, profile switching. Dec 23: feature freeze. Dec 24: regression, device tests, deployment approval. Dec 25: gift. Cut stretch features first; never sacrifice save integrity. If cloud migration cannot be validated, retain existing production deployment and use a safe preview/test build.

## Evidence and limitations
Source review: https://github.com/kaiser-factorial/solar-game (main tree 5f8c7277892375cf043fb8cc509b1d999b7d7f65). README describes ten worlds and earlier tests; current live playtest/build/database policies were not independently verified. Coordinator must establish baseline before implementation. No repository changes or deployment authorized by this plan alone.
