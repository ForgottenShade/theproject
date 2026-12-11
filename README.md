# The Project

The small roguelike from the three-part
[RogueBasin rot.js tutorial](https://roguebasin.com/index.php/Rot.js_tutorial),
built with [rot.js](https://ondras.github.io/rot.js/hp/) and running as an Electron desktop app.

A main menu starts a **New game**, with a setup screen first (see New game setup below). The world map is 640 x 200 cells, dungeon levels 160 x 50, towns,
landmark and ground-level maps 320 x 320 (capitals 453 x 453); the camera follows you, and `+` / `-` or the mouse wheel zoom from the whole map
down to a close-up. The map view fills the window and refits whenever you resize it: a zoom level sets
the smallest part of the map that must be visible, and the view grows to fill the rest of the screen.

**The world map** is 2-6 continents built from tectonic plates (src/game/Tectonics.js, see Tectonics
below), with hills, mountains (`^`, impassable), mountain passes (`∩`) and many kinds of land (see Biomes below).
The sea and lakes can't be walked on and there's no way across yet: your continent holds
your kingdom and one other, a far continent the third kingdom. Each kingdom has a capital (`Ω`) and three towns (`⌂`) joined by
roads (`·`). You start next to the town of Caracas. There are two dungeons (`>`) and about 25 landmarks (see
Landmarks below): stand on one and press E to go in. Each step on the world map takes as long as the land it
enters (8 minutes on grass, 10-15 in hills, deserts, forests or marsh), or 4 along a road.

**Towns** have a cellular background of grass and trees. A broad main street winds across the town, a cross
street meets it at a square with a well, and a few side lanes branch off (dead ends, or joining another street).
The inn, forge, store, stables and workshops stand round the square; houses line the streets with their doors
on them, set back a step or two more or less. Hamlets have one winding lane (sometimes a short lane off it);
the hamlets round a town have a lane of their own and one road to the town (`Town._townStreets`, `Town._lay`).
The tavern (beds, a hearth), the blacksmith (an anvil) and the general store each have a shopkeeper
(pink `@`): walk into them to trade with the gold coins you find in dungeons. Villagers (blue and green
`@`) live in the other houses and walk to work at the shops or in the fields (`≈`) from 7:00 to 18:00,
then go home. Press X to go back to the world map, or walk off an edge onto the next square at ground level
(see Ground level below). A step takes 1 minute.

**Dungeons** have 5 levels joined by stairs: `>` goes down, `<` goes up (from level 1, back to the world map).
Deeper levels have more monsters (3, 5, 7, 8, then 10: giant rats, goblins, skeletons, orcs) and better loot.
Rooms have wood or stone floors, doors (`+`) and brick walls; you only see what's in your line of sight,
and places you've seen stay on the map, dimmed. Chests (`*`) hold loot. On the bottom level of Pedro's Cellar
one chest holds the ananas: get it into your bag to win. Pedro (`P`), its angry owner, is an orc who waits
down there. Monsters only come after you once they've seen you (8 squares, walls block their view), and if
they lose you they check where they last saw you, then go back to wandering. A step takes 1 minute.

## Kingdoms, trade and taxes

All of this runs on the clock, once per game hour, wherever you are (`src/systems/Economy.js`).

- **Kingdoms.** They scale with the land (`src/game/Overworld.js`): every landmass big enough holds one
  for about every 500 x 16 squares of land fit to build on (up to 5 per landmass, 10 in all; usually 4-7 on
  the 640 x 200 world), and a kingdom keeps to its own landmass. Capitals spread over each landmass (each
  in the middle of its share), and each kingdom gets 1-5 regional towns by the size of its share, plus
  hamlets and crossroads inns. Each is named after its capital; the first three rulers are King Alonso,
  Queen Beatriz and Duke Ramiro, the rest get a title (and realm: duchy, principality, county, march,
  chiefdom) and a name. The capital is twice the area of a town and
  has a walled castle in the middle: guards drill in the courtyard (one shown for every 4 soldiers) and
  the faction leader sits on the throne in the keep. Walk up to the leader to hear the state of the realm.
- **Borders.** Every holding radiates control in a circle (`Overworld.REACH`, x 4 squares: capital 15,
  town 9, hamlet 4.5, crossroads 4). Hills, rivers and above all mountains use the reach up faster
  (`CLAIM_COST`), so borders follow ridges and rivers, and where two claims meet the land goes to the one
  with more reach to spare. Claims never cross the sea or step onto another landmass. Only towns on the
  shore claim water, 10 squares out from their own shore; the rest of the sea is nobody's. Land nobody
  reaches (often 10-20%) is unclaimed. Press **B** (or the button in the
  status bar) on the world map to colour the map by faction and open the faction panel: each kingdom's
  treasury, tax income, soldiers and castle, its towns with their people, goods and income, and its
  hamlets on one line.
- **Fiefs and broken-up kingdoms (`Overworld._fiefs`, `_breakUp`).** The bigger kingdoms (land of at least
  `FIEF_LAND` 430 x 16 squares with a regional town; about two thirds of them at most) are split between 2-3
  lords: the crown keeps the capital's share and each other part is seated at a regional town, the seats
  as far apart as they can be. Land goes to the seat it's cheapest to reach, where crossing a river costs
  90 steps and a stream 30 (`FIEF_COST`), so the borders between parts run along rivers where there are any
  (about a fifth of those borders; rivers are only 2-3% of the land). The biggest split kingdom always
  stays together as a **vassal realm**: its lords (Count, Baroness, Earl...) hold their fiefs from the crown,
  and taxes, soldiers and caravans stay with the kingdom. Every other one after it that can (each part has a
  town besides its seat and a hamlet, and there's room under `MAX_FACTIONS`) has **broken up into separate
  factions**: each part's seat becomes a capital with a castle, a ruler, a treasury, a caravan and a tax
  collector of its own, in a shade of the old kingdom's colour. Either way they share a people (a culture:
  `level.cultures`, `faction.culture`) and open land with no mountains or sea between. With borders on (B) a
  fief shows in its own shade with a softer edge, the panel lists each kingdom's places fief by fief with how
  much of each fief border is river, and the map info names the fief and its lord. Data: `level.fief`
  ("x,y" -> fief), `level.fiefs`, `poi.fief`, `faction.fiefs`, `Economy.fief(i)`. Selftest: `fiefChecks`,
  `--fiefs-only` (add `--fief-worlds` for 12 worlds, `--fief-shots --shots` for pictures).
- **Hamlets (∩) and crossroads (╬).** A few houses along a lane round an inn (with stables), out between
  the towns; a crossroads inn stands where roads meet, with two roads crossing its whole map. About half
  the hamlets (a third of the crossroads) make one good: they have a workshop for it and a village store
  that trades it. The rest have only the inn: no market, so caravans and deliveries skip them. 60-180
  people; the tax collector calls on them too. No harbours.
- **Selftest:** `factionChecks` in main.js; `npm run selftest -- --factions-only` runs them with the economy
  checks (~2 min): kingdom counts, one landmass each, sea claims only off ports, claims within reach, borders
  along rough land, hamlet and crossroads maps, a save round trip. Add `--shots` for screenshots.
- **Goods.** Grain, stone, metal and luxury goods. Each town makes one or two of them, and you can see
  it in town: a granary and extra fields (grain), a stonecutter's yard (stone), a smelter (metal), a
  weavers' hall (luxury goods). Capitals farm grain. The goods are items you can carry (they stack to 50).
- **Population.** Every town has a population (shown in the status bar in town and in the faction panel);
  only a few of them walk about as villagers. A town with grain in store grows, and growing eats into the
  store; with no grain people drift away. New people need houses: 1 stone houses 20, and towns also use a
  little stone for upkeep. Each town's blacksmith needs metal; without it the forge goes cold.
  The court at the capital uses up luxury goods.
- **Prices** follow supply and demand, for the four trade goods only: price = base price x demand /
  supply, kept between 0.25x and 4x. Demand is two days of what the town uses; supply is what it has in
  store. Base prices: grain 4, stone 6, metal 20, luxury goods 50 gold. You pay the price, and get 80% of
  it when you sell. Every other shop price is fixed.
- **Wealth and taxes.** A town's income comes from its people and from what it makes (at local prices);
  a tenth of it is owed as tax. Each kingdom's tax collector (`$`, on horseback: 2 squares an hour) rides
  from the capital round its towns and pays what he collects into the treasury. The capital's own tax goes
  straight in at midnight.
- **Soldiers.** At midnight the treasury pays its soldiers 2 gold each. Soldiers it can't pay are fired.
  It also buys metal for their gear and 3 stone a day for the castle walls (without stone they crumble),
  from the capital's market. With a week's wages to spare it hires 2 more a day, up to 40, if the capital
  has the metal for their gear (3 each). Above 2000 gold the court spends a tenth of the surplus a day.
- **Caravans** (`C`, one per castle, so one per kingdom) move one square per game hour, so you can catch
  them. Each picks its next deal by supply and demand: buy a good where it's plentiful, carry it to the
  town (of any kingdom on its landmass: they used to "arrive" over the sea in an instant) where it's scarcest compared with here, for a big load, not too far. Luxury goods
  for its own capital count half again. It pays a tenth of its profit to its treasury. Walk into a caravan
  to trade with it, at the prices of the nearest town (1 gold dearer when you buy). The general store in
  every town also buys and sells the four goods from the town's stores. Caravans and tax collectors can't
  be attacked.

## Townsfolk: families, relationships and ageing

Every home in a town holds a family (src/systems/Social.js). A town is 200 x 70 (a capital twice the area): the town proper in
the middle, with hamlets (2-4 houses round their own fields) and lone farmsteads further out, joined by roads. People work at
one of the nearest workplaces to home, so friendships form in clusters. Press **P** in a town for the people panel: each household,
who's married or courting, and what everyone thinks of you, with the town's recent births, deaths and weddings.

- **Opinions** run from -100 to 100 and start at 0 for strangers (families start with some history: spouses ~85,
  parents and children 50, siblings 35). Each townsperson has an opinion of every other one, and of you.
- **Interactions** are positive (+1 to +4 each way), neutral, or negative (-1 to -4). Two townsfolk within 10 squares of each
  other (6:00-22:00) have one interaction a day; a pair is only checked once per tick and never meets twice in a day.
  Chatting with someone (walk into them) is an interaction with you, once a day each; buying or selling pleases a shopkeeper.
  The odds come from the pair's chemistry (their temperaments), how much they already like each other, and their flairs.
- **Flairs**: *platonic* (positive interaction, both above 20), *romantic* (positive, both above 60; adults, single,
  attracted, at most 12 years apart, not close kin), *familial* (inherited, or a wedding: a romantic couple of 30+ days,
  positive interaction, both above 80), *rivalry* (negative interaction, both below -40). The chance is 10% at the threshold
  rising to 40% at +/-100. Flairs drop off 10 points below the threshold (a marriage at 30: divorce); blood family stays.
  Friends, couples and family get on better, rivals clash more. You can become a townsperson's friend or rival.
  Every day each opinion slips 2% of the way back to 0, so ties that aren't kept up fade and their flairs end.
- **No romance with children**: nobody under 18 can court, be courted, marry or be flirted with, by townsfolk or by
  you. Every way a couple starts checks it (`Social.adult`, `_setCouple`, `marry`, `talk`), and a daily sweep clears any
  romance a child might somehow have.
- **Singles**: every new town has at least 2 single men and 2 single women of 18-40 (more in bigger towns); if one side runs
  out, a newcomer of that sex arrives within a few months.
- **Families**: patrilineal surnames (children take the father's; wives keep their own), siblings spread across houses,
  widowed grandparents. Close kin (sharing a parent or grandparent, or a direct ancestor) never court or have children.
  Newlyweds move into the husband's home, or a free house if that one is crowded.
- **Ageing**: one game year = 365 days. Children (under 16) stay home, then take a job; at 65 people retire. Death chance
  climbs with age (Gompertz curve); couples of a man and a woman (she 18-44) have babies, married ones more often, less as the
  houses fill (4 people per house). A few young singles move in when a town is short of people (small towns run out of
  partners who aren't cousins) and move away when it's crowded. A dead shopkeeper's shop passes to family or a helper.
  The faction leader and guards are outside this system.

### Talking, discounts and companions

- **Dialogue**: walking into a townsperson (or a shopkeeper) opens a dialogue. Once a day each you pick how the chat goes:
  pay a compliment (positive), make small talk (neutral), insult them (negative), or flirt (positive, and past 60 it can win
  them as your partner, same 10%+ chance as townsfolk). "Ask about..." asks about their town (shops, workshops, hamlets, news),
  their family, their friends and the people they don't get on with. Keys 1-9 pick, Esc leaves.
- **Friend's discount**: a shopkeeper who counts you as a friend (or partner) sells at 10% off (market goods too).
- **Companions** (src/systems/Companion.js): ask a friend to come with you for 50 gold, your partner for free (up to 3;
  not shopkeepers, children or the retired). They follow you into towns and dungeons and aren't shown on the world map.
  Walk into one to swap places; press **T** (or click them) to talk: their gear (a window next to your bag: drag weapons and
  armour onto their slots, potions into their bag), how they fight, healing, or "go home".
  - *Stay close*: within 2 squares, fights enemies within 3 of you. *Roam nearby*: fights anything they can see within 8 of
    you. *Clear this level*: hunts every monster on the level, then stays close again. They always fight back when attacked.
  - At 30% HP they drink a healing potion from their bag (they start with one).
  - At 0 HP they're downed, not dead: they flash red, monsters ignore them, and you carry them between levels. Give them a
    potion from your bag, or bandage them (10 minutes, 1d4 HP, not with an enemy in sight).
  - Monsters go for the nearest of you and your companions; a heavy swing hits whoever stands on the red square.

`npm run simulate -- --dump town.json` then `python scripts/plot-relationships.py town.json relationships.png` (needs matplotlib)
draws the town's relationship map, friendship density between clusters and the opinion matrix.

`npm run simulate` runs a town for a year without a window and prints the population month by month
(`-- --runs 100` for the average of 100 towns, `-- --years 40` for the long run, `-- --capital` for a capital).
Tuned result (200 x 70 towns, ~55 people; capitals ~100): 30 towns over one year -0.2% on average (~1 birth, ~1.2 deaths each);
over 30 years towns +1.4%, over 25 years capitals -0.5%.

## Travelling adventurers (src/systems/Adventurer.js)

Four adventurers (orange `@`) wander the world. Each stays 2-5 days in a town's tavern, then sets off one
morning for one of the four nearest towns (10 minutes of travel per world-map square, unseen on the road).
Walk into one to talk:
- **Buy the map** of the dungeon nearest that town (40 gold): the first 3 levels are made at once and their
  layout (floors, walls, doors, stairs; not chests) goes onto your map, dimmed, so you can click-travel
  through them. One map per town: a new one is drawn when they reach the next town.
- **Their gear**: weapons, armour, potions and scrolls of uncommon rarity or better, at list price (no friend's
  discount: they're strangers). What you buy is gone; what you sell them goes into their pack. They pick
  up a thing or two more in each new town.
- They wear their own armour and weapon (sellsword, ranger, cleric, treasure hunter).

Besides Pedro's Cellar and the Old Mine, five more dungeons lie 5-12 squares from regional towns, so most
towns have one nearby.

## Rivers and streams

On the world map, springs in the hills run down to the nearest sea or lake (Overworld._rivers: one cost
field up from the water over lumpy ground, so the courses wind). Streams (`~`) that meet in threes, or meet
a river, become rivers (`≈`). You can wade: a step into a river takes 45 minutes, into a stream 25. Where a
road crosses one there's a bridge (`=`), as quick as the road. Half the regional towns are placed beside
the water when they can be.

A town on (or next to) a river on the world map has the river running across its map from the north
edge to the south (Town._river): deep water you can't wade, with bridges wherever a road crosses, winding
round the houses, fields and castle. If it would cut anything off from the way in, the town is made again
(after many tries the river becomes a stream). A town on a stream gets a shallow stream you can walk through.

## Quests (src/systems/Quests.js)

Every shopkeeper, and one in five other grown-ups (16+), has a job now and then: pick "Any work for me?"
when you talk to them (quest lines are yellow). J shows your quest journal.
- **Fetch**: 1-3 things (a ring, bundles of herbs, a toolbox, a doll) lie on open ground around their town.
- **Lost in a dungeon**: something in a pack on one level (1-5) of one of the two dungeons nearest the town.
- **Stolen**: a monster of a named kind on a named level carries it (it shows in magenta). Kill it and take
  it from its remains. Every monster carries loot now (`loot` in src/systems/AI.js): sometimes one of its
  usual drops or something it found, often gold. It all drops where it dies.
- **Rescue**: a friend of theirs is a captive on a dungeon level. Captives don't fight, and monsters leave
  them alone, until you talk to them: they join you as a companion, free (even past the usual 3). Bring
  them back to whoever asked; they stay with you.
- **Delivery**: a letter or parcel for the general store in one of the four nearest towns; its keeper pays.
Finishing a job pays gold and makes the giver like you 20 more. They have another job two days later.
Dungeon things and captives are placed when you accept, or when that level is first made.

## Threat

Monsters pick their target among you and your companions by threat (Threat in src/systems/AI.js): the
damage each of you has done to them (fading 3% a turn), plus how dangerous your gear looks (1.5 per point of
AC above 10, plus your weapon's average damage), minus 3 per square of distance. "X turns on Y!" when they
switch. Companions use the same numbers to choose: first monsters after you, then monsters after the other
companions, then the strongest and nearest.

Companion behaviours now include **Stay behind me**: within 2 squares of you, on the square furthest from
the enemy's reach (never on a red square). They shoot if they have a bow and arrows, and only fight back in
melee when there's nowhere safer to stand.

## Biomes (src/game/Biomes.js)

The world map is 640 x 200 squares (Overworld scale S = 4: the world is the same size as the old 160 x 50
map, so a step is a quarter as long). Each square gets a temperature from its
latitude (hottest on the equator, the middle row; coldest at the top and bottom edges; hills and mountains
are a little colder) and a moisture from noise, the coast, rivers, a wet equator and dry belts either side
of it. Those pick the kind of land:

- Hot: jungle (wet), savannah, desert, and sand seas (`~`, the extreme desert: slow, no towns); desert hills
  and desert mountains where the hills and mountains are dry.
- Temperate: grassland, terraced hills (hills where it's wet), steppe (dry), wetlands and swamps (wet; swamps
  in the warmer half), floodplains along the rivers in warm places, and farmland round the towns on good soil.
- Cold: taiga (forest), tundra, glaciers and snowy peaks near the poles.
- Water: seas, small inland lakes (at most Overworld.LAKE_MAX x S x S squares; a bigger one shrinks to
  its deepest part), and tropical islands (small bits of land
  in warm seas; a few are raised if there are none).

Hills and mountains take on their climate too: jungle hills, savannah hills, wooded hills, taiga hills,
fells (cold bare hills), desert hills and mountains, cloud forest peaks and snowy peaks.

Towns are never placed on glaciers, sand seas or mountains. The status bar names the land you're on.

A town's map takes on the land of its square (Town.LANDS): sand, dunes and cacti in a desert, dry grass and
acacias on the savannah, jungle trees and paddy fields, snow and pines in the taiga, mud, mangroves and marsh
pools in a swamp, reeds and pools in wetlands, terraced fields in terraced hills, irrigated fields in deserts
and on floodplains, extra fields in farmland. A town beside a lake or the sea on the world map has its shore
(deep water) along the matching edge of its map; roads that run into it become piers.

## Tectonics (src/game/Tectonics.js)

The world is cut into about 25-35 noise-warped plates, each drifting in its own direction. Plates are grouped
into 2-6 continents (plates of different continents never touch, so they are always separated by sea). The
first continent is a ring of plates round a sunken plate that becomes a mostly enclosed inland sea, joined
to the ocean by one narrow strait. Each boundary between two plates is classed by how they move:

- Convergent (pushing together): mountain ranges, with hills on their flanks; volcanoes sit here.
- Divergent (pulling apart): rifts and lower ground.
- Transform (sliding past): broken lines of hills.

Fjords are cut inland from cold coasts along convergent or transform boundaries (deep water, darker blue).
Overworld._passes then cuts mountain passes where a range splits two walkable regions, so no land is walled off.

## Landmarks (src/game/Landmarks.js)

Natural features are placed where they make sense and each has its own 320 x 320 map (press E on it):
volcanoes (on convergent boundaries: lava, vents, ash, obsidian), canyons (red rock walls and a trail),
caves (dark, winding organic tunnels with chests and monsters), outcrops (limestone stacks and round
boulders on the shore), gorges, waterfalls (rapids, falls and mist), blue holes (a dungeon in blues, as deep
as the third dungeon level, with stairs back up), salt marshes, rock towers (a lone column ringed by scree), mountain passes, a great
ring structure (several squares wide on the world map: concentric rings in the desert) and a burning gas
crater. Caves and blue holes are dark and you leave by the stairs; the others are open and you leave by
walking off the edge (or X).

## Caravans, horses and ships (src/systems/Vehicles.js, src/ui/FleetUI.js)

Press **V** for the caravan and ship window: one tab for each caravan and ship you own, wherever it is.

**Animals.** Every horse and donkey is an individual with SPD (pace), STR (pulling, carrying) and END (stamina in
rough country), 3-20, graded one to five stars. Breeds: donkey (slow, hardy), cob, draught horse (strong),
palfrey (riding), courser (fast; bigger towns) and destrier (strong and fast; capitals). Price grows steeply with
quality. Breed a mare with your stallion (10 gold) or the stable's stud (fee by its value): the foal comes 11 days
later, can work at 20 days old, and each stat is the parents' average give or take. Two parents of 4+ stars pass on
a line of breeding (pedigree), which adds to the value; a long line or 5 stars makes a noble horse.

**Carts, wagons, carriages.** Cart (1 animal, 2 seats, 12 hold slots), wagon (2-4 animals, 4 seats, 32 slots),
carriage (2-4 horses, 6 seats, 6 slots; quickest on roads). Each needs a driver and a team strong enough to pull it.

**Pace.** On the world map each step takes the land's minutes times the caravan's factor: riding about 0.5
(faster horses less), wheels quick on roads, slower off them, slow in rough land, slowest fording a river. The
slowest member sets the pace, and anyone without a seat or a horse walks (so everyone does). Pack animals add hold
slots, ridden horses saddlebags.

**Ships.** Shipyards are in ports: towns on the sea, a lake or a river, with a harbour square (∪) on the world
map. Each kingdom's first regional town is put on the coast. In town a port has a quay, piers with berths and a
shipyard. Ships by draft: keelboat (river: rivers, lakes, close inshore), longship (shallow: rivers and coastal
waters, sail and oars), galley (coastal, oars, fast, fights well, needs 40+ rowers) and corbita (coastal trader), sloop,
cog, junk, small carrack and small frigate (deep: any sea, not rivers). They differ in speed, hold, crew, combat,
upkeep, berth size and how many carts they carry. Sailing ships go best downwind (the wind is the wind where you are, from the weather: see Weather;
the HUD shows it), galleys row at the same speed any way. Under-crewed ships are slow; under half the sailors, or
a galley without rowers, can't move: trying to sail says how many hands she needs (before, the clock tried to run
forever and the game froze).

**At sea.** Walk into your ship (or V, Go aboard) to board; you're drawn as Δ. E at a harbour docks (berth fee);
E by any shore drops anchor and the boat takes you ashore. A caravan only loads and unloads in a port, if the ship
has room. Pirates sometimes attack far from land: the ship's combat, marines, sailors and companions against theirs.

**Positions.** Caravan: leader, merchant (better trade-goods prices), drivers, guides/scouts (quicker off-road, see
further), guards, scribe (trims daily costs), porters (hold slots, more for strong ones). Ship: captain, navigator
(a little faster, fewer pirates), bosun (less wear and upkeep), cook (without one a crew of 8+ wants 10% more),
sailors, rowers, marines. A leader or captain of skill 7+ makes every hand a little better. Pick anyone from a
position's list: you, your companions (they keep following you when you leave; their role counts only while
they're with it) or hired hands (they stay with the caravan or ship).

**Hiring.** The tavern has a hiring board (≡): post a notice for a role at modest, fair or generous pay (1 gold).
In the evening (and when you go to bed in the tavern) the innkeeper gives you the list of who's interested: name,
skill 1-10, a trait and the wage they want. Better pay draws better people, and better people ask more. The first
day's pay is up front.

**Costs (paid at midnight).** Feed: a bale of fodder a horse a day (a donkey half) from the hold, unless they can
graze; hungry animals weaken and can die. Stabling in town: 2 gold a horse, 1 a donkey, feed and care included
(they recover). Upkeep for carts and ships, 2 gold a day per berth size in port, and wages. Unpaid hands may quit;
unpaid stables and harbours hold your things until you pay.

**Leaving things.** Going into a dungeon or landmark leaves the caravan at the entrance; going into a town puts it
in the stables (tick "leave it in the stables" to keep it there); it rejoins you when you come back out. V, Leave it
here parks it anywhere. Each night, anything left outside a town may be robbed: road 10%, by a dungeon or landmark
15%, wilds 5%, at anchor 6%. Guards (or marines) left with it cut that, and 10 guard skill (14 marine) makes it safe.
Thieves take part of the cargo, maybe an animal; an unwatched ship can be stolen outright.

Dev mode adds buttons in the V window for a free wagon with five animals and a crewed cog in a port.
Selftest: `vehicleChecks` in main.js (`--vehicles-only` runs just those).

## Homes and businesses in the capitals (src/systems/Estate.js, src/ui/EstateUI.js)

- **The steward.** Every capital has a steward at a desk in the Steward's Office, by the square.
  Talk to them (or walk into the desk) to trade the four goods at the city's market price, to see
  the market report (every town's prices), and about property.
- **Buying a home.** Each capital has 3 walled plots for sale (City._plots: in the residential
  streets where they fit, otherwise along the west and east roads out of the city). A plot has a
  house in the middle (a bed: E sleeps 8 hours for nothing; a chest that keeps your things) and an
  empty lot either side. It costs 500 gold and character references: at least 2 friends (or
  partners) anywhere in the world. One home per city.
- **Building.** The steward's builders put up a trade office (250 gold) on one lot, and then one of
  stables (350), a small armory (400) or a craft shop (300) on the other.
- **Forming a business.** With a trade office, petition the steward for a charter (100 gold). The
  business has positions like a caravan's: manager, clerk, and (by add-on) stablehands, smiths,
  crafters and shop hands. Hire them on any tavern's hiring board ("Post a notice for business
  staff"), or put a companion in a position: they stay and work there instead of following you
  (take them back from the business window, or just ask them to come along).
- **Stables.** Your caravans stay there for nothing. Send one off on its own (it needs a hired
  leader or merchant): it buys the good that sells dearest at the town you pick (watching how far
  the price falls as it sells), sells it there, brings back whatever pays best at home, and pays
  the takings into the business. Fodder, wages and thieves as usual; tick "Keep making this trip"
  to repeat it.
- **Armory / craft shop.** Smiths (gear) and crafters (consumables) make passive income every
  midnight, buying a little metal / grain from the city's market. Shop hands sell what you put in
  the sale chest in the workshop (gear in the armory; potions, scrolls, food, drink, supplies and
  ammunition in the craft shop) at 55-95% of its price.
- **Money.** Income goes into the business's coffers; wages and materials come out of them (then
  out of your purse). Take money out or put it in from the business window, in that city.
- **The window (H)**: a tab per home (coffers, overview, positions, staff, caravans, ledger) and
  a Markets tab. Dev mode adds buttons for a ready-made home, office, add-on and business.
- **Tracking markers**: your home is marked on the city map and over its capital on the world map;
  when it's off screen, the marker sits at the edge with an arrow and the distance.
- Selftest: `estateChecks` in main.js, `npm run selftest -- --estate-only` (about a minute).

## Ground level (src/game/Wilds.js)

Every square of the world map has a map at town scale (320 x 320, Town.SIZE). Towns, capitals, sites
(fortresses, ruins, crypts, monuments) and open-air landmarks keep their own maps; every other land square gets
wild country made to match its land, with the same ground and cover a town there would have (Town.LANDS),
plus scree and rock for mountain passes and the foot of the ranges, beaches on the coast, patchwork fields on
farmland and terraces on terraced hills.

- **E** on a square of the world map with nothing on it goes down to the ground there. **X** goes back up.
- **Walking off an edge** takes you onto the next square, same row (or column), and your world square moves
  with you (shown in the status bar). Off a corner, diagonally. The sea, lakes and mountain peaks stop you, the
  same as on the world map. From a town, site or landmark the same: walk off its edge onto the square beside it,
  and walk off a wild square into a town's square to come into the town on that side (scaled to its size).
- **It tiles.** Nothing is decided per map: every tile is a function of its place in one grid over the whole
  world (x + 320 x square). The border between two kinds of land wanders (the position is pushed about by
  low-frequency noise before the world square under it is looked up), clumps of trees and pools come from noise,
  scattered things from a hash. Roads, rivers and streams run from the middle of the square to a point on each
  edge they cross, and that point is a hash of the edge, so both squares pick the same one. Trails are cut
  from the middle to every edge you can walk across (through rock, fords over rivers), so you can't get stuck.
- **Time** (spool's choice): crossing a square on foot takes as long as one step onto it on the world map. A step
  is the square's world-map minutes / 320 (about 1.5 s on grass; roads use the road time).
  Anything that isn't a step (waiting, fighting) takes the same. The clock
  moves in whole minutes; the rest carries over. Horses and carts don't speed you up at ground level yet.
- A dungeon's or a cave's square has its way in (`>`) near the middle; climbing back out brings you there.
- Your caravan follows you from square to square, and is with you again when you go back to the world map.
- Town maps are their own designs, so where a wild square meets a town's map the land matches but individual
  trees don't line up tile for tile. The roads do (see Main roads and city walls below).

**Bulk vs on demand** (`npm run selftest -- --wilds-bench`, measured on the cloud test machine, Electron 45):

| | time | memory |
|---|---|---|
| one ground map | 34 ms (median 32, slowest 5% over 50) | 1.6 MB |
| all 41,939 land squares at world creation, as maps | ~24 minutes | ~62 GB |
| the same, one byte per tile (the smallest a whole pre-made world could be) | ~23 minutes | ~2.2 GB |
| on demand: stepping onto a square not made yet | 34-41 ms | |
| on demand: stepping onto a square made in idle time (prefetch) | 4-11 ms | |
| on demand: the cache of 16 maps | | 24.5 MB |

World creation itself stays at ~1.4 s. So maps are made on demand: when you step onto a square, and the four
squares beside you in idle time just after (Wilds.PREFETCH), so crossing an edge is usually instant. Wilds.CACHE
(16) maps stay in memory; older ones are thrown away and made again identically if you come back; anything you
left on the ground there (chests, remains) is kept aside and put back.
- Selftest: `wildsChecks` in main.js, `npm run selftest -- --wilds-only` (about 20 s).

## Main roads and city walls (src/game/Town.js, src/game/City.js)

spool asked (2026-12-08): cities get an outer wall with a gatehouse on the main road; main roads in every
place follow the way the roads on the world map go.

- **Main roads follow the world map.** Town.roadExits looks at the 8 squares round a place: every one with a
  road (or a town) on it gets a main road, starting on the map's edge at the same point the ground-level map
  next door uses (Wilds.edgePoint, scaled to the map's size; diagonal roads meet at the corner). So walking
  off a town along its main road you stay on the road on the next square, and coming in from the wilds you
  arrive on it. You also arrive from the world map on a main road (the western one if there is one).
- **Towns**: the main roads wind in from their edges to the town square (with its well); where no road comes
  in from a side, the town has a street of its own that way, so it still spreads round the square. Side
  lanes and houses line them as before.
- **Hamlets and crossroads**: the roads meet in the middle (a road that ends there runs on a little as a
  lane); at a crossroads the inn stands by the crossing.
- **Capitals**: a stone wall (the castle's stone) two squares thick all round the city, with a ring road just
  inside it and square towers standing out from it. Every main road runs from the square out through a
  gate (passage tiles `Π`, type cgate) with a gatehouse guardroom either side (kind "gatehouse", door on
  the ring road or the gate passage). Outside, the road winds on to the map's edge. The wall shuts the city
  in: the only ways in are the gates. level.gates = [{ x, y, inside, name ("West Gate"...), angle, towers }]
  for guards; level.exits = the main roads' edge points.
- A place with no road on the world map gets a road from the west, as before.
- Selftest: `wallChecks` in main.js, `npm run selftest -- --walls-only` (about 2 minutes).

## Castles and fortresses (src/game/Castle.js)
Laid out after real castle plans (Conwy, Hohenzollern, keeps on a rise), so no two are alike and none is a plain box.
- **A capital's castle** (in a rectangle of about 106 x 59; never under 96 x 54) has a curtain wall two squares
  thick with towers on the corners and along the longer sides, and a moat. A twin-towered gatehouse with a
  drawbridge faces the city square; a postern (a small side gate with a footbridge) opens east or west. The city
  is built round the castle's own outline: a road runs all round the moat and the streets and houses come right
  up to it (the corners of the rectangle the castle doesn't need are town).
- Each castle is one of four styles (Castle.STYLES), so no two capitals look alike:
  - **wards**: an irregular wall of 6-9 sides with round towers, split by a cross wall (Conwy), see below;
  - **motte**: the keep on its own oval walled mound (a shell keep) at the north of a wide bailey, with its own
    gate and two towers; the rest of the castle's buildings stand in the bailey;
  - **courtyard**: a rounder wall of 5-7 sides, one ward, the buildings ringed round an open court with a
    fountain in the middle;
  - **quadrangle**: a square plan with square corner and wall towers, the buildings round a quadrangle with a
    fountain.
- In the wards style a cross wall splits it into two wards, like Conwy, with a smaller gate between two towers. The **outer ward**
  is the garrison's: guardroom by the gate, barracks, armoury, stables, smithy, granary, storehouse, brewhouse,
  kennels by the postern, a training yard (dummies and archery butts) and a well. The **inner ward** is the
  ruler's: the keep against the north wall (great hall with the throne and long tables, a buttery, the stair
  hall; the lord's chambers and the roof above; the prison below), the kitchens and bakehouse beside it, the
  chapel, a privy garden, lawn and a well.
- Buildings stand against the walls (and share walls with each other) so the middle of each ward stays open,
  each with its door onto the ward and the furniture of its trade (cots, racks, stalls, hearths and ovens,
  barrels, granary bins, an altar and pews). Each is placed near what it serves; anything that would cut off
  a door, a tower or the throne is taken down and tried elsewhere. A layout that doesn't work out is redrawn.
- The wall-walk runs along the curtain and the cross wall, through every tower (stairs < in each tower).
- **A fortress** (112 x 72) is a star fort of 4-6 sides with arrowhead bastions (point, shoulders and a narrow
  neck), a dry ditch, one gate between two towers, the commander's hall at the back, the parade ground with the
  flag in the middle and the garrison's buildings packed against the walls all round; stone steps lead up to the
  wall-walk.
- Selftest: `--castle-only` (with `--shots`: castle-*.png, fortress-*.png); the castle checks in `--sites-only`.

## Looks: square cells, smooth colours, roofs (src/game/Game.js, src/game/Tiles.js, src/game/Roofs.js)

**Square cells.** Every map cell is square and 1.25 times the size of its glyph (`Game.PAD`), so each character has
room round it. Zoom levels still set how many cells must fit; the glyph size follows.

**Square maps** (spool's choice, 2026-12-07). Towns, landmarks and ground-level squares are 320 x 320 (about the
old 400 x 140 area x 1.8), capitals sqrt 2 bigger (453 x 453), sites square at about their old areas (fortress
200, ruins 136, crypt 126, monument 106). In a square capital the city rings the castle on every side (City.build:
the castle's size goes by the map's area, the rings are circles). Ground-level borders wander by a share of the
map's size (Wilds.WARP), so they look the same whatever the shape.

**Far zoom draws colours only.** Zoom 0 shows the whole map. When the cells get smaller than a readable glyph
(`Game.TINY`, 5 px) no letters are drawn: just the colours, people as dots of their colour, and a white ring round
you (`#player-mark`). The whole view is then one small picture, a pixel a cell (`Game._farBase`): each cell's
colour is kept and only worked out again when it can have changed (entering or leaving a room, borders, what's
near you, what you see now on fogged maps); daylight, fading and lamplight are a multiply per pixel. Drawing and
colouring 100,000+ cells one by one every turn was the lag. Measured (cloud machine, a turn at zoom 0): a capital
shown whole about 500 ms before, about 15 ms now; a town 160 ms before, under 10 ms now.

**Colour.** Ground no longer gets a random shade per tile. Two layers of smooth noise over the tile's position are
blended (`Tiles.tone`): a broad one makes patches a couple of dozen tiles across lighter or darker, a finer one tints
tiles warmer or cooler. Then the renderer paints natural ground and water as one smooth picture under the glyphs
(`Game._paintBackgrounds`): each cell's colour is stretched with bilinear filtering, so colours fade from square to
square. Land and water are separate pictures, each cut to its own squares, so shores stay sharp, while water fades
into water (coast into ocean, river into sea). Buildings, roads, fields and furniture stay crisp squares. On the
world map each cell is drawn 3x3 pixels first, so the gradient between biomes is a thin band at the square's edge.
Which tiles blend: `Tiles.blend` (1 land, 2 water, 0 crisp).

**Roofs.** In towns, capitals, sites and open landmarks a building shows its roof from outside (terracotta, slate,
thatch or shingles, picked by the land). Step inside and the roof over the room you're in lifts off, with its
walls; the building's other rooms stay roofed, and the people in them are hidden. In a doorway you see the rooms on
both sides. Rooms come from the cells (indoor tiles joined side by side; doors split them) and are worked out again
when you enter a level or build something there.

**Doors.** On a roof, doors show as + (shut) or ' (open), so you can see the ways in. Walking through a door opens
it and it stays open; **C** shuts (or opens) a door next to you. An open door joins its two sides: the roof stays
off every room you can reach through open doors from where you stand, and from the street you see into a room whose
front door is open. With every door in a house open, you see the whole house.

**Relief** (src/game/Terrain.js). Light falls from the upper left. On the world map every square has a height (the
plates' elevation and relief, plus the kind of land: plains low, hills higher, peaks highest; water flat): slopes
facing the light are brighter, slopes facing away darker, and peaks cast shadows down-right. On town, ground-level,
site and landmark maps the tall things (trees, rocks, crags, cliffs, hedges, and buildings' walls and roofs) cast a
short shadow down-right onto the ground.

## The sea: coastal waters, deep ocean, trenches (Overworld._seas)

Sea squares (not lakes) are one of three kinds; `cell.type` stays `"water"`, `cell.sea` says which:
- **Coastal waters** (light blue): within 2 squares of any shore, and out over the continental shelf (where the
  plates sit only a little below sea level), up to 3 world squares out.
- **Deep ocean** (dark blue): everything further out.
- **Ocean trenches**: 3-5 long, narrow canyons along plate boundaries out in the deep ocean, 16-26 world squares
  long at most. Each is deepest along the middle of its axis and shallows towards both ends and both sides;
  `cell.depth` (0-1) sets how dark the water is, and each trench has its own greatest depth.
Shallow-draft ships (keelboats, longships, galleys, the corbita) can't enter the deep ocean or trenches; sloops,
cogs, junks, carracks and frigates can (`Vehicles.navigable`). The status bar and right-click name each kind.

Selftest: `lookChecks` in main.js, `npm run selftest -- --looks-only` (about a minute; also checks the no-romance-with-children rule).

## Weather (src/game/Weather.js)

Winds, clouds, rain, snow, thunderstorms and dust storms, worked out hour by hour on a coarse grid over the world map (one weather square is 4 x 4 world squares, 160 x 50 in all).

- **Seasons.** A year is `Clock.YEAR` = 96 days, 24 per season; day 1 is the first day of spring in the north. The north (top half of the map) has summer while the south has winter. The status bar shows the season where you are.
- **Winds.** Pressure comes from belts either side of the equator (low at the equator, high round the tropics, low in the middle latitudes, high at the poles), a high over each warm ocean, and the land (low over land in summer, high in winter). The belts follow the sun north and south. Wind turns round the highs (clockwise in the north, anticlockwise in the south) and leaks out of them into the lows. That gives easterly trade winds, westerlies and polar easterlies, and winds that circle the oceans all year. Near coasts the land's summer low / winter high makes monsoon winds that blow in from the sea in summer and reverse in winter.
- **Rain from the hills.** Warm sea fills the air with moisture and the wind carries it inland. Over land it loses a little all the time and a lot where the wind is pushed uphill (the air rises, cools and rains). The windward side of hills and mountains is wet and cloudy, the land behind them dry: a rain shadow.
- **Weather systems** drift with the wind and swell and fade over a few days: rain fronts start over moist sea; thunderstorms grow where it's hot and wet; dust storms rise over hot dry deserts and steppes. Snow falls where it's freezing.
- **Travel.** Every kind of weather slows you on the world map and at ground level (rain about +15-45%, thunderstorms +40-80%, snow +25-85% plus lying snow, dust storms +35-100%; `Weather.SLOW`). Hover the weather in the status bar to see by how much. At sea the wind is the wind where your ship is: a strong wind speeds you running before it and slows you beating into it, a calm slows every heading, a gale makes you reef (`Vehicles.windEffect`). Storms at sea slow you too.
- **What you see.** On the two far (colours-only) zooms: the clouds, drifting round the oceans, dark thunderheads with lightning, white snow clouds, tan dust. Closer in on the world map every square where something falls gets a clear wash with slanting streaks in its colour (blue for rain, dark for thunderstorms, white flakes for snow, tan for dust; `WeatherFX.WET`, one cached picture of the whole world remade only when the weather changes) and dry squares are left clear, with rain streaks, snowflakes, blowing dust and lightning flashes where it falls. On settlement maps up close there are no clouds, just what's falling. On settlement maps (towns, sites, ground level) snow lying on the ground whitens it and the roofs (not water); the world map never shows lying snow. Snow lies deep only on icy land (`Weather.ICY`: glaciers, snowy peaks); everywhere else only `Weather.SNOW_SHARE` (35%) of it settles, a wild map is never more than half whitened (`WeatherFX.SNOW_MAX`) and a town, fort or other settlement map no more than 30% (`SNOW_TOWN`), so tundra and taiga keep their look and streets and walls stay easy to read. No towns stand on glaciers or snowy peaks. Indoors the weather outside is faint. The weather is drawn on its own canvas over the map, from a cached picture and a few hundred particles, and only animates while something falls in view.
- **Messages.** You're told when it starts or stops raining, snowing, storming or blowing dust where you are.
- **Saves.** The weather systems, the lying snow, the weather clock and its own random state are saved (`Save.STATE.Weather`); everything else is worked out again from the world on load.
- **Selftest:** `weatherChecks` (~37 checks), `--weather-only` runs just those (~1 min, add `--shots` for screenshots). `--weather-dump` writes the fields at midsummer and midwinter to `selftest-output/weather-fields.json`.

## Flat ground and panning

Flat natural ground (plains, sand, grass, open water: the marks in `Game.FLAT`) is drawn as its colour only, on the world map and on settlement maps; trees, hills, mountains, rocks, roads, buildings and places keep their marks. Panning (middle-drag) doesn't work out your line of sight again, dimmed colours for remembered squares are cached (`Sight.dim`), see-through empty cells aren't drawn at all, and the smooth land layer skips its cut-out when nothing in view is unexplored. A one-square pan at zoom 2 on a well-explored world went from about 76 ms to about 40 ms on the cloud test machine. On the world map and ground-level maps each square's finished look (glyph, colours, relief, light) is kept per map (`Game._nearLooks`) and worked out again only round you, for squares newly seen, or when the map changes (`Game.lookChanged`), which took the zoom 2 redraw's own work from about 20 ms to about 5-7 ms; water over solid land is laid with two full-size copies instead of three. `--pan-profile` times each part of a pan at every zoom.

## World map vision

The world map has fog of war too (Sight.world in src/systems/FOV.js): you see about 12 squares, 18 standing on
a hill. Each hill between you and a square blocks half the view, so one hill hides nothing and two hide
what's behind them; a mountain blocks it (you still see the mountain). Towns (and their harbours) are known from the
start; a bought dungeon map marks the dungeon's entrance too. Caravans and tax collectors only show in sight.

## New game setup (src/game/WorldSetup.js)

Menu > New game opens a setup screen with three sliders (-100 to +100, 0 = the usual world). Start makes the world;
Back or Esc goes back to the menu.

- **World temperature**: shifts the climate bands (Biomes.js temperature +-0.22) and the weather (+-9 C), so a hot
  world has more desert, savannah and jungle and little snow; a cold one more tundra, taiga, glacier and snowy winters.
- **Sea level**: raises or lowers the sea against the tectonic elevation (Tectonics.js, +-0.16). High: drowned coasts
  and lowlands, more islands and inland lakes (on the same plates land goes from about 28% of the map to 13%; worlds
  with too little land for the kingdoms are re-rolled, so a finished world keeps 25%+). Low: the continental shelves
  come up (about 40% land). The fall only lays bare land near the continents, so continents never join across the ocean.
- **Rainfall**: shifts biome wetness (+-0.22: desert and steppe to forest and swamp), how much moisture the sea gives the
  air (x 0.5-1.5) and how many weather systems there are at once (42 / 70 / 98).

The settings are kept on the world (`Game.overworld.setup`), so saves keep them; a save from before has the usual world.
`--setup-only` runs the setup checks (and the sailing-without-crew checks), `--setup-shots --shots` takes screenshots.

## Pause menu and dev mode

Esc while playing opens the pause menu with a Game tab (resume, new game, controls, quit) and an Options
tab. Its **Dev mode** toggle gives perfect vision everywhere, infinite HP, gold kept topped up to a full
stack (999), and no hunger or fatigue. Townsfolk get an orange "Dev: set their opinion of you..." line
(-100 = rival, 0, 100 = friend), and anyone joins you for free (children, shopkeepers, guards, rulers,
travelling adventurers), past the usual limit of 3. With dev mode on, **Time per turn** (1 minute to 1 day) makes every turn take exactly that long, whatever you do, so weather systems and seasons can be watched moving (`Dev.step`, kept in localStorage).

## Saving and loading (src/systems/Save.js, preload.js)

- **Esc > Save game** saves into one of 3 slots; **Load game** lists the slots and the autosave. The main menu shows **Continue** (the newest save) once there is one.
- **Autosave** every 5 real minutes while you play (not while a window or menu is open), and when you quit from the menu.
- Files: `%APPDATA%\rotjs-tutorial-app\saves\` (Electron's userData folder, named after package.json): `slotN.sav` (the game, gzipped JSON, about 6 MB) and `slotN.json` (place, day and time for the list). The page has no Node access; `preload.js` gives it `window.saveFiles` (list, write, read, remove), handled in `main.js`.
- What's saved: everything that changes. The world map can't be rebuilt from its seed (it shares the random number generator), so it's saved as it is, with every town, dungeon level, site and upper floor you've visited, all the people, monsters, chests, your gear, companions, caravans, ships, homes, businesses, quests, the clock, the economy and the RNG state. Wild ground-level squares are not saved: they're made again from `ow.seed` (only chests left on them are kept).
- How: `Save.snapshot()` walks the object graph and numbers every object, so pointers (a person to their level, a level to its people) survive. Objects remember their constructor (Player, Villager, Container...) to get their methods back. Fixed tables (tiles, items, monsters) are saved as their path (`{ $s: "Tiles.grass" }`) so they stay the same objects. Schedulers and the engine are rebuilt on load.
- New state on a module (a new `var Thing = {...}` system, or a new key on one) must be added to `Save.STATE`, or it resets on load. Keys in CAPITALS and `_`-keys not listed there are treated as fixed data.
- Selftest: `xvfb-run -a npx electron . --selftest --save-only --no-sandbox` (round trips in a town, a dungeon and a wild square, the menu buttons, the autosave; part of the full selftest too).

## Time, food and sleep

- The clock starts on day 1 at 08:00 and is shown above the map. Outdoors, colours follow the time of
  day: warm at dawn and dusk, dark blue at night. Building interiors keep their lamplight.
- Satiation (Food bar, 0-100) drops 1 point every 15 minutes. Double-click food or drink in your bag
  to fill it (stew 50, rations 40, bread 25, ale 8...). At 0 you lose 1 HP an hour.
- Fatigue (0-100) rises 1 point every 10 minutes awake. At 100 you're exhausted: disadvantage on
  attack rolls. Sleep 8 hours to reset it and get all your HP back (a 5e long rest): press E on a
  tavern bed (1 gold), or double-click the camping kit in your bag anywhere outside town. Not with an
  enemy in sight.

## Shops

Prices are the 5e Player's Handbook prices in gold coins; cheap things come in lots (20 arrows for 1 gold).
Double-click a shop item to buy it. Drag or shift-click something from your bag onto the shop to sell it
for half price. Stock doesn't run out, except the trade goods at the general store (see above).

- Tavern: stew, ale, wine, bread, cheese, water.
- Blacksmith: 23 weapons (club to heavy crossbow) and 14 armours and shields (padded to plate).
- General store: rations, food, water, camping kit, torches, rope, bandages, arrows, bolts, potions.

## Combat (D&D 5e, simplified)

- You are a level 1 fighter. Your six abilities are rolled 4d6-drop-lowest and assigned best-first to
  Str, Con, Dex, Wis, Cha, Int. HP = 10 + Con modifier, proficiency +2. You start with a dagger,
  leather armour and two healing potions (2d4+2).
- Monsters use 5e stat blocks: giant rat (CR 1/8), goblin and skeleton (CR 1/4), orc (CR 1/2).
  Pedro is an orc: AC 13, 15 HP, greataxe +5 to hit, 1d12+3. An orc can kill a level 1 fighter in
  one or two hits, as in the real game. Dead monsters sometimes drop their weapon and some gold.
- Attacks: d20 + ability modifier + proficiency against AC. Natural 20 doubles the damage dice,
  natural 1 always misses. Finesse weapons use the better of Str and Dex, bows use Dex and arrows.
  Versatile weapons do their bigger die when you have no shield.
- Dodge (Q) is the 5e Dodge action: attacks against you have disadvantage until your next turn.
- Heavy swing (orcs and Pedro): sometimes, next to you, they wind up for a turn first. The tell is a
  message, a red square under you and an orange glyph. It lands next turn for 2d12+3 on that square,
  so step off it or dodge. If it misses they're off balance and your next attack has advantage.
- No initiative: you act, then Pedro, one after the other. A turn is one step or one action.
- At 0 HP the game ends (no death saves). Killing Pedro drops his greataxe and some gold.
- Equipment: the bag window comes with a character sheet and four slots (weapon, armour, shield,
  cloak). Drag gear onto a slot or double-click it in the bag. Two-handed weapons and shields don't
  mix. Helmets, boots and gauntlets don't change AC (5e has no rules for them).

## Run it

Needs Node.js 22.12 or newer.

```sh
npm install
npm start
```

- Move: arrow keys, WASD, or the numpad (Home / PgUp / End / PgDn, or numpad 7 9 1 3, for diagonals)
- Click a square to walk there along the shortest path you know. You stop as soon as an enemy is in
  view (with one already in view, a click takes one step). Any key stops the walk. Click Pedro to
  attack him, click yourself to use what's here.
- Attack: F (or walk into the enemy). Dodge: Q. Wait: `.` or numpad 5
- Use (enter a town or dungeon, take stairs, sleep in a bed, open a chest you stand on): E, Enter or Space
- Ground level: E on any world square without a town or dungeon. Walk off an edge onto the next square; X goes back to the world map.
- Leave a town: X (world map), or walk off the edge (the next square, at ground level). Zoom: `+` / `-` or the mouse wheel. Faction borders: B. People in a town: P. Talk to a companion: T
- Trade with a caravan: walk into it on the world map (or press E when it's on your square)
- Bag and character sheet (4x4, items stack): I. Double-click to equip gear or drink a potion. Esc closes windows, or opens the menu
- In a chest window: drag items into your bag (or back), shift-click or double-click to move a
  whole stack, or press Take all. Hover an item to read about it.

`npm run selftest` plays through 3 worlds (menu, world map, dungeon, chests, bag, stairs down to the ananas, win, random keys
and clicks), then checks the clock, zoom and camera, the window fit, daylight, towns, shops, villagers, food, sleep, dungeon levels,
the kingdoms (capitals, roads, borders, castle, leader, guards), the townsfolk (families, surnames, no close-kin couples, opinions,
flairs, proximity meetings, births, deaths, the people panel), the economy (prices, growth, stone, metal, caravans, trading,
taxes, firing soldiers), the combat rules, monster vision and diagonal moves, the heavy swing, equipment, potions and click-to-move
(about 285 checks; `--social-only` runs just the townsfolk, companion, adventurer, quest, river and biome ones). It fails on any page error or failed check.

## Where each tutorial part lives

| Tutorial part | What it adds | File |
|---|---|---|
| Part 1 | `ROT.Display`, `ROT.Map.Digger` dungeon, boxes | `src/game/Map.js`, `src/game/Game.js` |
| Part 2 | Player, `ROT.Scheduler.Simple` + `ROT.Engine`, keyboard movement with `ROT.DIRS` | `src/game/Player.js`, `src/game/Entity.js`, `src/game/Game.js` |
| Part 3 | Opening boxes, Pedro chasing you with `ROT.Path.AStar` | `src/game/Player.js`, `src/systems/AI.js` |

| Beyond the tutorial | Cellular-automaton overworld with towns and dungeons, camera and zoom | `src/game/Overworld.js`, `src/game/Game.js` |
| Beyond the tutorial | Kingdoms: capitals, towns, roads and territory on the world map | `src/game/Overworld.js` |
| Beyond the tutorial | Goods, population, prices, caravans, tax collectors, treasuries and soldiers | `src/systems/Economy.js` |
| Beyond the tutorial | Faction borders and the faction panel | `Game._borderLook` in `src/game/Game.js`, `UI.factions` in `src/ui/UI.js` |
| Beyond the tutorial | Towns (cellular background, Digger buildings and roads), businesses, capitals with castles | `src/game/Town.js` |
| Beyond the tutorial | Shopkeepers, villagers, leaders and guards | `src/systems/NPC.js` |
| Beyond the tutorial | Shop stock, buying and selling, markets for trade goods | `src/game/Shops.js` |
| Beyond the tutorial | Clock, daylight, satiation and fatigue | `src/systems/Clock.js` |
| Beyond the tutorial | Dungeon levels, monsters per depth | `src/game/Map.js`, `src/systems/AI.js` |
| Beyond the tutorial | Wood/stone floors, doors, textured walls | `src/game/Tiles.js`, `src/game/Map.js` |
| Beyond the tutorial | Fantasy item list and chest loot | `src/game/Items.js` |
| Beyond the tutorial | Stacking containers (bag, chests) | `src/game/Inventory.js` |
| Beyond the tutorial | Bag and chest windows, drag and drop | `src/ui/InventoryUI.js`, `src/ui/style.css` |
| Beyond the tutorial | Line of sight, fog of war, map memory | `src/systems/FOV.js`, `Game.render` in `src/game/Game.js` |
| Beyond the tutorial | Main menu | `src/ui/UI.js`, `index.html` |
| Beyond the tutorial | 5e dice, stat blocks, weapons, armour, attacks | `src/systems/Combat.js` |
| Beyond the tutorial | Pedro's sight, wandering, heavy swing | `src/systems/AI.js` |
| Beyond the tutorial | Click-to-move, attack/dodge keys, equipping | `src/game/Player.js`, `src/ui/InventoryUI.js` |
| Beyond the tutorial | Status bar and message log | `src/ui/UI.js` |
| Beyond the tutorial | Horses, carts, ships, ports, crews, hiring, upkeep, theft | `src/systems/Vehicles.js`, `src/ui/FleetUI.js`, `Town._harbour` |

`src/ui/UI.js` shows messages under the map, and `src/main.js` starts the game.
`main.js` in the root is the Electron window.

## Small differences from the tutorial

- Keys use `event.key` instead of the deprecated numeric `keyCode`, and arrow keys work as well as the numpad.
- Messages appear under the map instead of in `alert()` pop-ups.
- Pedro doesn't capture you on contact any more: he fights you with 5e rules instead.
