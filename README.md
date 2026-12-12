# Cab Missions · Sunset City

A Three.js arcade game built with Next.js. Pick **Start Shift** to chase a high score in three minutes, or **Free Roam** for unlimited fares. Press **M** or tap the radar to choose among eight fares. Mint traces your approach and pink traces the passenger’s trip. Dispatch suggests the next rider automatically if you leave it alone.

## Play locally

Run `pnpm install` and `pnpm dev`, then open [localhost:3000](http://localhost:3000). Enable hardware acceleration for WebGL. Add `?debug=1` to see collision bounds, coordinates and frame rate.

Follow the mint arrows, pull parallel to the sidewalk and brake inside the curbside taxi bay. Leave space for the rear door. The cab holds position until the passenger is clear. Stop near the middle of the bay to add a $10 precision tip to your fare. Wait for the passenger to board, then follow the pink arrows to the drop-off. Fast trips earn tips. Keeping comfort at 90% or higher earns an extra $10 per consecutive clean ride, up to $50 per trip.

Finish a timed shift to save your best score in this browser. The garage unlocks Lagoon at $50, Flamingo at $150 and Ultraviolet at $300. Every completed fare in either mode counts toward your career. Sprint unlocks at $60 in lifetime fares and Rally at $180. Pick a kit in the garage. The game saves your earnings, rides, rating and kit in this browser.

## Exploring Sunset City

Start on Central Avenue and head south through Palm Park to the pier. Old Town lies east of downtown, Cypress Hills to the west. Three bridges connect the mainland to Skyport. Follow Market Street north to cross Golden Gate above the ferry channel. For the scenic route, head west at either the North Loop or the road two blocks south of the Observatory. Coast Road climbs through a rock gallery and winds around a planted island before rejoining Cypress Hills. In Free Roam, pause between fares and choose **Fly from Skyport** to start on the runway. The parked view shows the side of the N24SC. Accelerate and hold Q to climb over the bridges as the camera swings behind the aircraft.

Pause to select Morning, Sunset, Night or Rain, or leave Cycle on for a full day in fifteen minutes. Allow more stopping distance on wet streets. Brake while turning at speed to slide. Passenger bonuses depend on the rider’s request. Rush timers start once boarding finishes. Check the map before choosing a rider.

## Controls

| Action | Keyboard |
| --- | --- |
| Accelerate, reverse and steer | WASD or arrows |
| Brake / slide while steering | Space |
| Open or close dispatch | M |
| Boost | Shift |
| Cab or plane | 1 or 2 |
| Climb or descend | Q or E |
| Pause or resume | Escape |

On a touchscreen, hold the steering and driving buttons together. Accelerate and climb to take off. Land before switching to the cab. Pause to recover to a nearby road or change the radio track. Sound starts muted. Enable sound for engine cues and the original opening track *Pacific Afterglow*.

Animated character models and movement clips by Quaternius (CC0). See [asset credits](public/people/CREDITS.md).

## Checks

Run `pnpm test` for physics, navigation, route connectivity, fare scoring, passenger animation continuity and aircraft geometry.
