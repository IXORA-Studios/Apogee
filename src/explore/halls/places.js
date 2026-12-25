// The entries somebody wrote by hand: their outline, facts, text and rows. Everything else in the library gets its words and
// its outline from the data (library.js), and library.js also decides who stands where.
// a row in "Details": [what, value, where it leads]; '' leads nowhere, otherwise an Explore path ("vehicle/falcon-9")

// one thing: its page, its name here, how tall it is, its outline(s), three facts, two sentences, its rows
const T = (path, n, h, c, f, t, r = []) => ({ path, n, h, c, f, t, r });
const one = (k, s = 1) => [{ k, s, x: 0 }];                     // a single outline at scale s
const row = (...a) => a.map(([k, x, of]) => ({ k, s: .42, x, of }));   // a maker's rockets side by side, all at one scale; "of" names the rocket

const BY_HAND = [
  // Rockets
    
      T('vehicle/falcon-1', 'Falcon 1', 21, one('falcon1'), [['Launches', '5'], ['Since', '2006'], ['Height', '21 m']], 'The small rocket SpaceX began with. In 2008 it became the first privately built liquid-fuel rocket to reach orbit.', [['Reached orbit', '2 of 5 launches', ''], ['Engines', '1 + 1', ''], ['Followed by', 'Falcon 9', 'vehicle/falcon-9'], ['Made by', 'SpaceX', 'company/spacex']]),
      T('vehicle/falcon-9', 'Falcon 9', 70, one('falcon9'), [['Since', '2010'], ['Height', '70 m']], 'The workhorse of the decade. Its first stage lands on a ship or back at the Cape and flies again.', [['Carries crew to', 'ISS', 'station/iss']]),
      T('vehicle/falcon-heavy', 'Falcon Heavy', 70, one('heavy'), [['Since', '2018'], ['Height', '70 m']], 'Three Falcon 9 cores side by side, for heavy payloads and deep space. The two outer ones often land together.', [['Built from', 'Falcon 9', 'vehicle/falcon-9']]),
    T('vehicle/starship', 'Starship', 124, one('starship'), [['Since', '2023'], ['Height', '124 m']], 'The largest rocket ever flown. Booster and ship are both built to be caught at the tower and flown again.', [['Will carry', 'Starlab', 'station/starlab']]),
    T('vehicle/new-glenn', 'New Glenn', 98, one('newglenn'), [['Since', '2025'], ['Height', '98 m']], 'Blue Origin’s first rocket to orbit. Its first stage lands on a ship at sea.'),

  // Stations
    
      T('station/iss', 'International Space Station', 109, one('iss', .47), [['Across', '109 m'], ['Height', '420 km'], ['Once round', '93 min']], 'Five space agencies built it, and somebody has been on board every day since the first crew arrived. NASA plans to bring it down around 2030.', [['Inclination', '51.6°', ''], ['Modules since', '1998', ''], ['Crews fly on', 'Falcon 9', 'vehicle/falcon-9'], ['Next in line', 'Axiom Station', 'station/axiom-station'], ['Led by', 'NASA', 'company/nasa']]),
      T('station/tiangong', 'Tiangong', 56, one('tiangong', .47), [['Across', '56 m'], ['Height', '390 km'], ['Mass', '≈ 100 t']], 'China’s station: a core with a laboratory on either side. The only other place in orbit where people live.', [['Tianhe, core', 'April 2021', ''], ['Wentian, laboratory', 'July 2022', ''], ['Mengtian, laboratory', 'October 2022', ''], ['Usual crew', '3 people', ''], ['Flown up by', 'CASC', 'company/casc']]),
    
      T('station/haven-1', 'Haven-1', 10, one('haven1', 1.25), [['Length', '10.1 m'], ['Crew', '4'], ['Volume', '45 m³']], 'Meant to be the first commercial station: one module, paid for privately, for visits of up to 30 days.', [['Height', '425 km', ''], ['Built by', 'Vast', 'company/vast'], ['Flies on', 'Falcon 9', 'vehicle/falcon-9']]),
      T('station/axiom-station', 'Axiom Station', 30, one('axiom', 1.25), [['Modules', '5 planned'], ['Orbit', '51.6°'], ['Flies free', '2028']], 'Starts at the International Space Station and leaves it to fly on its own. The outline follows the plan and may change.', [['First module', 'Power and heat', ''], ['Then', 'Habitat 1', ''], ['Starts at', 'ISS', 'station/iss'], ['Built by', 'Axiom Space', 'company/axiom']]),
      T('station/starlab', 'Starlab', 17, one('starlab', 1.25), [['Height', '17 m'], ['Width', '7.7 m'], ['Crew', '4']], 'One wide module that goes up whole, so nothing has to be put together in orbit. The outline follows the plan and may change.', [['Goes up on', 'Starship', 'vehicle/starship'], ['Launches needed', '1', ''], ['Built by', 'Voyager Technologies', 'company/voyager']]),
    
      T('station/skylab', 'Skylab', 36, one('skylab', 1.3), [['Length', '36 m'], ['Crews', '3'], ['Built from', 'Saturn V']], 'America’s first station, made from the third stage of a Moon rocket. One of its two wings was torn off on the way up.', [['Crews on board', '1973–74', ''], ['Came down', 'July 1979', ''], ['Run by', 'NASA', 'company/nasa']]),
      T('station/salyut-7', 'Salyut 7', 16, one('salyut7', 1.3), [['Length', '16 m'], ['Visits', '10'], ['Rescued', '1985']], 'The last Salyut. In 1985 it went dead, and two cosmonauts docked by hand and brought it back to life.', [['Rescued by', 'Soyuz T-13', ''], ['Came down', 'February 1991', ''], ['Followed by', 'Mir', 'station/mir']]),
      T('station/mir', 'Mir', 31, one('mir', 1.3), [['Length', '33 m'], ['Modules', '7'], ['Longest stay', '437 days']], 'The first station put together in orbit, over ten years. Valeri Polyakov’s 437 days on board are still the longest single flight.', [['Core module', '1986', ''], ['Last module', '1996', ''], ['Came down', 'March 2001', ''], ['Before it', 'Salyut 7', 'station/salyut-7']]),

  // Missions
    
      T('mission/voyager-2', 'Voyager 2', 13, one('voyager', 3.6), [['Launched', '1977'], ['Worlds', '4'], ['Interstellar', '2018']], 'The only craft that has been to Uranus and Neptune. It flies so far south that only the dish in Canberra can still talk to it.', [['Flew by', 'Jupiter, Saturn, Uranus, Neptune', ''], ['Heard by', 'Canberra', ''], ['Its twin', 'Voyager 1', 'mission/voyager-1'], ['Flown by', 'NASA', 'company/nasa']]),
      T('mission/voyager-1', 'Voyager 1', 13, one('voyager', 3.6), [['Launched', '1977'], ['From Earth', '', 'voyager1'], ['Signal', '160 bps']], 'The furthest thing anyone has built. It left the bubble of the Sun in 2012 and still reports home.', [['Transmitter', '22 W', ''], ['Heard by', '70 m dishes', ''], ['Planned for', '4 years', ''], ['Its twin', 'Voyager 2', 'mission/voyager-2'], ['Flown by', 'NASA', 'company/nasa']]),
      T('mission/new-horizons', 'New Horizons', 4, one('newhorizons', 3.6), [['Launched', '2006'], ['Pluto', '2015'], ['Arrokoth', '2019']], 'Gave us the first close look at Pluto, and then at Arrokoth, the most distant world ever visited.', [['Now', 'Kuiper Belt', ''], ['Flown by', 'NASA', 'company/nasa']]),
    
      T('mission/curiosity', 'Curiosity', 2.1, one('curiosity', 7), [['Launched', '2011'], ['Where', 'Gale Crater'], ['Length', '3 m']], 'Still climbing Mount Sharp, layer by layer, and reading the planet’s history in the rock.', [['Planned for', '2 years', ''], ['Power', 'Nuclear', ''], ['Next to it', 'Perseverance', 'mission/perseverance'], ['Driven by', 'NASA', 'company/nasa']]),
      T('mission/perseverance', 'Perseverance', 2.2, one('perseverance', 7), [['Launched', '2020'], ['Where', 'Jezero Crater'], ['Length', '3 m']], 'Looks for signs of old life in a dried-up river delta, and leaves samples for a later mission to bring home.', [['Brought', 'Ingenuity helicopter', ''], ['Collects', 'Rock samples', ''], ['Next to it', 'Curiosity', 'mission/curiosity'], ['Driven by', 'NASA', 'company/nasa']]),
    
      T('mission/hubble', 'Hubble', 13.2, one('hubble', 1.6), [['Mirror', '2.4 m'], ['Height', '515 km'], ['Serviced', '5 times']], 'More than thirty years of pictures that changed how we see the universe.', [['Went up on', 'The Shuttle', ''], ['Planned for', '15 years', ''], ['After it', 'James Webb', 'mission/jwst'], ['Run by', 'NASA', 'company/nasa']]),
      T('mission/chandra', 'Chandra', 13.8, one('chandra', 1.6), [['Sees', 'X-rays'], ['Length', '13.8 m'], ['Planned for', '5 years']], 'NASA’s X-ray eye on black holes and exploded stars. Built for five years, and still working.', [['Went up on', 'The Shuttle', ''], ['Orbit', 'Long ellipse', ''], ['Run by', 'NASA', 'company/nasa']]),
      T('mission/jwst', 'James Webb', 14, one('jwst', 1.6), [['Mirror', '6.5 m'], ['From Earth', '1,500,000 km'], ['Sunshield', '21 m']], 'Sees in infrared, from a place five light-seconds away. Nobody can go there to repair it as they did with Hubble.', [['Sends', '28 Mbps', ''], ['Went up on', 'Ariane 5', ''], ['Before it', 'Hubble', 'mission/hubble'], ['Run by', 'NASA', 'company/nasa']]),

  // Makers
    
      T('company/nasa', 'NASA', 98, row(['sls', 0, 'sls']), [['Since', '1958'], ['Tallest', '98 m']], 'Flies Artemis to the Moon, buys rides to the International Space Station and runs the fleet from the Mars rovers to the Voyagers.', [['Leads', 'ISS', 'station/iss'], ['Drives', 'Perseverance', 'mission/perseverance'], ['Hears', 'Voyager 1', 'mission/voyager-1'], ['Runs', 'James Webb', 'mission/jwst']]),
      T('company/blue-origin', 'Blue Origin', 98, row(['newglenn', 0, 'new-glenn']), [['Since', '2000'], ['Tallest', '98 m']], 'Flies the large, reusable New Glenn and the small New Shepard, and builds the Blue Moon lander for Artemis.'),
      T('company/spacex', 'SpaceX', 124, row(['starship', -10.4, 'starship'], ['heavy', -.6, 'falcon-heavy'], ['falcon9', 6.6, 'falcon-9'], ['falcon1', 12.2, 'falcon-1']), [['Since', '2002'], ['Tallest', '124 m']], 'Flies Falcon 9, Falcon Heavy and Starship, runs Starlink, and takes crews to the International Space Station. Lands and reflies its boosters as a matter of routine.'),
      T('company/ula', 'ULA', 62, row(['vulcan', -5, 'vulcan'], ['atlas', 5, 'atlas-v']), [['Since', '2006'], ['Tallest', '62 m']], 'United Launch Alliance, founded by Boeing and Lockheed Martin. Vulcan takes over from Atlas V and Delta IV.'),
      T('company/rocket-lab', 'Rocket Lab', 18, row(['electron', 0, 'electron']), [['Since', '2006'], ['Tallest', '18 m']], 'Flies the small Electron from New Zealand and Virginia, and is building the larger Neutron.'),
    
      T('company/isro', 'ISRO', 43, row(['lvm3', 0, 'lvm3']), [['Since', '1969']], 'India’s space agency. It went to the Moon with Chandrayaan and is getting ready to fly its first crew.'),
      T('company/casc', 'CASC', 57, row(['lm5', -8, 'long-march-5'], ['lm4b', 2, 'long-march-4b'], ['lm2c', 9, 'long-march-2c']), [['Since', '1999']], 'China’s state space company and the builder of the Long March family, which flies more often than any rockets outside SpaceX.', [['Flew up', 'Tiangong', 'station/tiangong']]),
      T('company/jaxa', 'JAXA', 57, row(['h322', -5, 'h3'], ['epsilon', 5, 'epsilon']), [['Since', '2003']], 'Japan’s space agency. It flies H3 from Tanegashima and sends HTV-X to the International Space Station.', [['Supplies', 'ISS', 'station/iss']]),
    T('company/arianespace', 'Arianespace', 56, row(['ariane', 0, 'ariane-6']), [['Since', '1980']], 'Sells and flies Ariane 6 from Kourou in French Guiana.'),
];

/** path → the entry written by hand */
export const KNOWN = Object.fromEntries(BY_HAND.map(t => [t.path, t]));
