# Dhaka Turf War

A browser game about neighbourhood pride in Dhaka. Open a link, splash paint for your area, join the war. No download, no sign-up wall, no camera or mic. Phone first, desktop works.

This is a half way progress readme. The game is not launched yet. Public launch target is... I have no idea. Let's see how it turns out first.

## What's done so far

**The map.** Ten Dhaka areas drawn as flat raised 2.5D blocks, real positions and neighbours. A generator script builds the map from thana data. Every pair of neighbours has two bars, one per direction. Tapping a block shows exact numbers. Map resets weekly.

**The sky.** Background follows Dhaka time, seven moods from foggy morning to dark midnight. Five-day seasons with a 30-day cycle. Weather is random within the season, same for everyone, never affects scores. Rain falls faster now and the streaks are shorter.

**The core loop.** Pick a home area, look at the live map, attack a neighbour or defend your own, win a challenge, paint moves, leaderboards update, fill the bar and the area changes colour. (Core loop will change)

**War hours.** Two hours each evening, 18:00 to 20:00 Dhaka time. A 1.5x bonus during the window, a 6 hour lockout for attackers who lose a defence, 100 defence points on a won defence. A raid banner shows when an enemy duel waits on a block your team holds.

**Gangs.** Create, join, leave, kick, rank, open or closed, new invite code, disband. Ten member limit. Invite link opens the gang page.

**Leaderboards.** Players, gangs and areas. Weekly reset wipes the map, refills bullets and allows one home change per player.

**Identity and points.** Guest ID per device, home area switches only at weekly reset. Server decides results, time, scores and who got a duel.

**Sound and language.** Sound engine with effects, weather ambience and three crossfading music tracks. English and Bangla UI, Bangla area names, Bengali fonts loaded. Settings saved in the browser.

**Install and share.** Web app manifest, icons, share preview image. Share card after a capture.

## The solo games

Three solo games are built or in progress:

- **The Departure** (easy) - the easy game. A generated city with traffic lights, tap to drive a rickshaw to the target. Just redesigned from the old lane picking version.
- **Watchman Run** (moderate) - slip into a block, paint spots, dodge a chaser and a patrolling watcher.
- **Getaway Run** (hard) - run home through a generated maze while chasers multiply and two of them shoot bullets.

The duel is a quick draw: wait for SPLASH, react first. If no defender accepts in 5 to 6 seconds, the attacker drops into a solo challenge so nothing stalls. (Will go through a redesign)

## Tech

- TypeScript on both sides
- React + Vite frontend
- SVG + Canvas drawing
- Cloudflare Workers server
- Durable Objects with SQLite for live rooms
- WebSockets
- Tailwind

Free tier hosting only.

## What's still open

- The Departure redesign needs a browser check
- Watchman Run and Getaway Run need a browser check end to end
- Weekly reset, home change, share card image are untested live
- War hour times, per-device limits, gang name rules, free-to-use music tracks still to decide
- Not in v1: areas outside Dhaka, more than one game per difficulty, push notifications

## Not launched yet

The build plan runs one phase per day, with 24 to 31 December as buffer. The dashboard, practice, scrollbar and the new solo screens have not all been checked in a browser. Once the solo games feel right in a browser, the launch phase begins.
