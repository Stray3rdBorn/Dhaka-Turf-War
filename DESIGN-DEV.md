# Dhaka Turf War — Design and Dev ROUGH DRAFT

# IDEAS WILL CHANGE

## What this is

Dhaka Turf War is a browser game about neighbourhood pride. You open a link, splash some paint for your area and join the war. No download, no sign up wall, no camera or mic. I want it flashy enough to get passed around Messenger and WhatsApp, and solid enough that cheaters cannot wreck it.

## Goals and limits

- Launch publicly within two weeks, by 31 December 2026.
- Hosting stays on free tiers.
- Phone first; desktop must still work.
- **Not in version one:** areas outside Dhaka city, more than one game per difficulty, push notifications when the game is closed.
- If the neighbourhood version does well, I scale up.

## Core loop

Pick a home area, look at the live map, then attack a neighbour or defend your own. Win a challenge, paint moves, leaderboards update. Fill a bar to the top and the area changes colour.

| Challenge                | Splash                       | How it plays                                           |
| ------------------------ | ---------------------------- | ------------------------------------------------------ |
| Easy: Rhythm Tap         | +3                           | Tap four flashing targets in order                     |
| Moderate: Needle Stop    | +5                           | Stop a moving bar in the green zone twice              |
| Difficult: Stencil Trace | +10                          | Swipe through a tag pattern without lifting            |
| Duel: Quick Draw         | +20 to win, 5 lost on defeat | Wait for SPLASH, then react first. Tapping early loses |

- If no defender accepts a duel within 5 to 6 seconds, the attacker drops into a solo challenge so nothing stalls.
- Players go solo or in a gang of up to five from the same home area.
- Three leaderboards: areas across Dhaka, gangs inside an area, and top solo players.

## Rules I changed, and why

| Problem                                             | Decision                                                                                                                              | What it costs us                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Duel loss of 20 made duels worth nothing on average | A lost duel costs 5                                                                                                                   | Duels push bars forward faster                        |
| Ten hard wins could flip an area                    | A bar needs more points when more players are active (about 100 for 5 attackers and 1,000 for 50). Captured areas get a 2 hour shield | Harder to explain to players                          |
| Offline areas could not defend                      | Solo wins also push the enemy bar down                                                                                                | Defending takes less nerve than a duel                |
| Losing areas could be wiped out                     | Captured members keep their home and can rebel to win their colour back                                                               | The map can swing back and forth                      |
| One person could join rivals and throw games        | Guest ID per device, home area switches only at weekly reset                                                                          | Clearing the browser still gets a new ID              |
| Bots could play the solo games                      | Server creates each challenge and checks timing                                                                                       | Cuts bots down, cannot remove them all                |
| Empty servers at launch                             | Two war hours each evening                                                                                                            | Quieter outside those hours                           |
| Lag could decide duels                              | Phone times the reaction, server rejects impossible values                                                                            | A determined cheater can still fake a believable time |

## Map

- **Ten areas at launch:** Mirpur, Uttara, Dhanmondi, Mohammadpur, Gulshan, Banani, Badda, Motijheel, Farmgate and Old Dhaka.
- The shapes are stylised: real positions and neighbours, redrawn so each one is easy to tap.
- Blocks are flat and raised (2.5D). Iskipped mini buildings because they take far more drawing time.
- Every pair of neighbours has two bars, one per direction.
- Enemy paint creeps across a block from the attacked side, and tapping the block shows exact numbers.
- The map resets weekly.

## Look and feel

The game interface is comic street style. I will tweak it later. All art is drawn in code with SVG and Canvas.

The background follows Dhaka time and shifts a little every hour.

| Time          | Mood                    |
| ------------- | ----------------------- |
| 5 to 11 AM    | Foggy morning, clearing |
| 11 AM to 2 PM | Sunny                   |
| 2 to 5 PM     | High noon               |
| 5 to 7 PM     | Afternoon               |
| 7 to 8 PM     | Evening                 |
| 8 PM to 12 AM | Night                   |
| 12 to 5 AM    | Dark midnight           |

- Each season lasts seven days and changes at the weekly reset: summer, monsoon, early autumn, late autumn, winter, spring.
- Weather is random within the season, the same for everyone, and never affects scores.
- Sound has effects, ambience matching the sky, and three music tracks: menu, map and duel.
- Music starts after the first tap because browsers block it before that.
- There is a mute button.

## First visit and sharing

- Play first. A shared link drops you into one solo splash, then you claim it with a nickname.
- The splash only counts after the claim.
- Players share two things: a gang invite link and a comic victory card after a capture.
- Interface languages are English and Bangla.

## Tech stack

| Piece                       | Why                                               |
| --------------------------- | ------------------------------------------------- |
| TypeScript                  | One language on both sides, mistakes caught early |
| React and Vite              | Reusable screens and quick builds                 |
| SVG and Canvas              | Sharp map and smooth minigames                    |
| Cloudflare Workers          | Server code and page hosting                      |
| Durable Objects with SQLite | Live rooms, one referee per fight, saved scores   |
| WebSockets                  | Instant two way updates                           |

I weighed Python with FastAPI and Redis. I know Python better, but this setup fits live rooms and is easier to debug in one language. The tradeoff is learning Cloudflare and leaning on one provider.

- npm for libraries, Tailwind for styling, bold comic team colours and English area labels.
- I used version 1.72.2 of Cloudflare's Vite plugin. Version 2 is only days old and changes the config format, so I traded the newest features for a documented, settled setup.
- The free plan allows 100,000 live server requests a day. A viral spike can hit that and pause play until the daily reset at 6 AM Dhaka time.

## Security approach

- Never trust the browser.
- The server decides results, time, scores and who got a duel.
- rate limit requests, filter gang names and offer a report button.
- Secrets never go into the code.
- A separate security log tracks what is covered and what is still open.

## Open decisions

- War hour times
- Limits per device
- Gang name rules
- Music tracks that are free to use publicly
