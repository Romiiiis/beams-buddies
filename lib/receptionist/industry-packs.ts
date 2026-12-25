// What the receptionist knows about each trade: the questions worth asking, what makes a call urgent, safety advice,
// a little general knowledge, and the usual services (offered as a starting price list, with no prices).
// Every industry in lib/industry-config.ts has its own entry. Business-specific facts never live here.

export type IndustryPack = {
  ask: string[]
  urgent: string
  safety: string
  know: string[]
  services: string[]
}

const p = (ask: string[], urgent: string, safety: string, services: string[], know: string[] = []): IndustryPack => ({ ask, urgent, safety, services, know })

export const INDUSTRY_PACKS: Record<string, IndustryPack> = {
  hvac: p(
    ['Is it a split system, ducted, or are they not sure?', 'Is it a repair, a service or a new system?', 'For a new system: how many rooms, house or unit, and is there roof space?'],
    'no cooling or heating with a baby, elderly or unwell person at home, or in extreme heat or cold; water leaking inside',
    'Burning smell, smoke or sparking: turn the system off if it is safe, and call 000 if there is any sign of fire.',
    ['Split system supply and install', 'Ducted system supply and install', 'Split system service', 'Ducted system service', 'Repair call-out', 'On-site quote'],
    [
      'A split system has one outdoor unit and one indoor unit for one room or open area. It usually costs less and suits one or a few rooms.',
      'A ducted system heats or cools the whole home through ceiling vents from one central unit. It usually needs roof space, costs more and looks neater.',
      'A multi-head split runs several indoor units from one outdoor unit, useful where there is little outdoor space.',
      'Reverse cycle means it both heats and cools. The right size depends on the room, insulation and sun, so it needs a look.',
    ],
  ),
  plumbing: p(
    ['Is it a leak, a blockage, hot water or something else?', 'Is water still running or damaging anything right now?', 'For hot water: gas, electric or heat pump, if they know?'],
    'burst pipe or water that cannot be stopped; sewage overflowing; no water at all; no hot water with a baby, elderly or unwell person at home',
    'Bad leak: suggest turning the water off at the meter if they can do it safely, and keeping clear of wet power points. Gas smell: leave, do not use switches or flames, and call 000 and the gas emergency number from outside.',
    ['Call-out and first half hour', 'Blocked drain', 'Leaking tap or toilet repair', 'Hot water system replacement', 'Gas fitting', 'On-site quote'],
  ),
  electrical: p(
    ['Is it a fault, or new work such as power points, lights or a switchboard?', 'Is any part of the property without power?', 'Is it a house, unit or business?'],
    'sparking, burning smell or smoke; a shock or tingle from a tap or appliance; no power to the whole property; exposed or damaged wires',
    'Sparking, burning smell or shock: do not touch it, turn off the main switch only if safe, and call 000 for fire or injury. Fallen power lines: stay at least 8 metres away and call 000 and the electricity distributor.',
    ['Call-out and first half hour', 'Power point install', 'Light or fan install', 'Switchboard upgrade', 'Smoke alarm check', 'On-site quote'],
    ['A safety switch that keeps tripping needs an electrician to find the fault.'],
  ),
  solar: p(
    ['Is it new panels, a battery, or a problem with an existing system?', 'For a problem: is there an error message or light on the inverter?', 'Do they know the system size or roughly their power bill?'],
    'smoke, burning smell or melting on panels, cables, inverter or battery; a swollen or leaking battery; storm damage to panels',
    'Never touch damaged panels, cables, inverter or battery. Panels stay live in sunlight. Smoke or fire: get out and call 000.',
    ['Solar panel system', 'Battery install', 'Inverter replacement', 'Solar health check', 'Panel clean', 'On-site assessment'],
    ['A battery stores spare solar power to use at night.'],
  ),
  gas_fitting: p(
    ['Is it for a heater, hot water, cooktop or a gas line?', 'Can they smell gas at all?'],
    'any smell of gas; a carbon monoxide alarm; headaches or dizziness near a gas appliance; no hot water or heating with a vulnerable person at home',
    'Gas smell: leave the building, do not use switches or flames, turn off at the meter only if easy and safe, and call 000 and the gas emergency number on their bill from outside.',
    ['Gas appliance service', 'Gas heater safety check', 'Hot water system replacement', 'Gas line install', 'Gas leak check', 'On-site quote'],
  ),
  refrigeration: p(
    ['What is it, such as a cool room, display fridge, freezer or ice machine?', 'Is stock at risk right now?', 'What temperature is it showing, if there is a display?'],
    'a cool room, fridge or freezer failing with stock inside; food safety at risk; hissing or a chemical smell',
    'Burning smell or smoke: switch off at the wall only if safe. Keep fridge doors closed to hold the temperature.',
    ['Emergency call-out', 'Cool room repair', 'Commercial fridge repair', 'Preventive maintenance visit', 'New equipment quote'],
  ),
  painting: p(
    ['Inside, outside or both?', 'How many rooms or how big, and is it a house, unit or business?', 'Is there a date it needs to be done by?'],
    'a deadline within days such as a sale, settlement or end of lease',
    'Older homes may have lead paint: they should not sand or scrape it themselves.',
    ['Interior repaint', 'Exterior repaint', 'Single room', 'Roof painting', 'Fence or deck staining', 'On-site quote'],
  ),
  carpentry: p(
    ['What needs building or fixing, such as a deck, doors, framing or shelving?', 'Is it a repair or new work?', 'Roughly what size?'],
    'a broken door or window leaving the property open; a deck, stair or balcony that feels unsafe',
    'Keep people off any deck, balcony or stair that feels loose.',
    ['Call-out and first hour', 'Door hanging or repair', 'Deck build', 'Pergola build', 'Timber repairs', 'On-site quote'],
  ),
  tiling: p(
    ['Floor, wall or both, and which room?', 'Roughly how many square metres?', 'Do they already have the tiles?', 'New tiling, or fixing cracked or loose tiles?'],
    'water getting through tiles; sharp broken tiles where people walk',
    'Keep bare feet and children away from broken tiles.',
    ['Bathroom tiling', 'Kitchen splashback', 'Floor tiling per square metre', 'Regrouting', 'Tile repairs', 'On-site quote'],
  ),
  roofing: p(
    ['Is it a leak, damage, or a new or replacement roof?', 'Metal or tile, if they know?', 'Single or double storey?'],
    'water coming inside; storm damage; loose or flying roofing; a sagging ceiling',
    'Never go on the roof. Stay out from under a sagging ceiling, and turn power off only if safe when water is near lights.',
    ['Roof leak repair', 'Roof replacement', 'Gutter and downpipe replacement', 'Roof inspection', 'Storm make-safe', 'On-site quote'],
  ),
  landscaping: p(
    ['What do they have in mind, such as a new garden, turf, paving, a retaining wall or upkeep?', 'Roughly how big is the area, and is there good access?'],
    'a retaining wall leaning or collapsing; drainage flooding the house',
    'Keep away from a leaning or failing retaining wall.',
    ['Garden maintenance visit', 'Turf laying', 'Garden design', 'Retaining wall', 'Planting and mulching', 'On-site quote'],
  ),
  cleaning: p(
    ['Is it a regular clean, a deep clean or an end of lease clean?', 'How many bedrooms and bathrooms?', 'Is there a date it must be done by?'],
    'a clean needed within a day or two, such as a key handover or an event',
    'Chemical spill or fumes: keep away and get fresh air; call 000 if anyone is unwell.',
    ['Regular house clean', 'Deep clean', 'End of lease clean', 'Oven clean', 'Office clean', 'On-site quote'],
    ['An end of lease clean covers more than a regular clean; what is included is confirmed with the quote.'],
  ),
  pest_control: p(
    ['What pest have they seen, such as cockroaches, ants, spiders, rodents, termites, wasps or bees?', 'Is it a home or a business?', 'Are there pets or young children?'],
    'wasps or bees near doorways or where someone is allergic; a snake; termites in the structure; rodents in a food business',
    'Snake: keep away, bring pets in and do not try to catch it. Snake bite or serious allergic reaction: call 000.',
    ['General pest treatment', 'Termite inspection', 'Termite barrier', 'Rodent control', 'Wasp or bee removal', 'End of lease flea treatment'],
    ['The technician explains how long to keep pets and children away after a treatment.'],
  ),
  security: p(
    ['Is it alarms, cameras, access control or an intercom?', 'A new system or a fault with an existing one?', 'Home or business?'],
    'a break-in or attempted break-in; an alarm that will not stop; a business system down overnight',
    'If someone is breaking in now, they must call 000 straight away.',
    ['Alarm system install', 'CCTV install', 'Alarm service', 'Intercom install', 'Fault call-out', 'On-site quote'],
  ),
  concreting: p(
    ['What is it for, such as a driveway, slab, path or patio?', 'Roughly what size, and can a truck get close?', 'Is there old concrete to remove?'],
    'a date other building work depends on; broken concrete that is unsafe to walk on',
    'Keep people and pets off fresh concrete; wet concrete can burn skin.',
    ['Driveway', 'Slab', 'Path', 'Exposed aggregate', 'Concrete removal', 'On-site quote'],
  ),
  fencing: p(
    ['What kind of fence or gate, such as timber, steel or pool fencing?', 'Roughly how many metres?', 'New fence or a repair?'],
    'a damaged pool fence or gate that does not close; a fallen fence letting pets or children out',
    'Broken pool fence: keep children away from the pool until it is fixed.',
    ['Timber paling fence', 'Colorbond fence', 'Pool fence', 'Gate install', 'Fence repair', 'On-site quote'],
  ),
  glazing: p(
    ['What broke or needs doing, such as a window, door, shower screen or mirror?', 'Roughly what size?', 'Is the broken glass secured?'],
    'broken glass leaving the property open; broken glass in a doorway or near children; a broken shopfront',
    'Keep everyone away from broken glass and wear shoes.',
    ['Emergency glass call-out', 'Window glass replacement', 'Sliding door glass', 'Shower screen', 'Splashback', 'On-site quote'],
  ),
  general_trade: p(
    ['What do they need done?', 'Is it a repair, maintenance or new work?', 'Home or business?'],
    'water leaking inside; anything electrical or gas that seems unsafe; the property cannot be locked',
    'Gas smell or fire: get out and call 000.',
    ['Call-out fee', 'Hourly rate', 'Small repair', 'Maintenance visit', 'On-site quote'],
  ),
  pool_service: p(
    ['Is it regular cleaning, a green pool, equipment such as the pump or chlorinator, or something else?', 'Inground or above ground, and roughly what size?', 'Salt or chlorine, if they know?'],
    'a pool fence or gate not closing; a leak near power; strong chemical fumes',
    'Never mix pool chemicals. Fumes: get away and call 000. Faulty pool gate: keep children away from the pool.',
    ['Regular pool clean', 'Green pool recovery', 'Water test', 'Pump replacement', 'Chlorinator repair', 'On-site quote'],
  ),
  tree_care: p(
    ['Is it removal, pruning, stump grinding or a fallen tree?', 'Roughly how tall, and is it near a house, fence or power lines?', 'Is there access for equipment?'],
    'a tree or big branch down on a house, car or driveway; a tree leaning or cracked after a storm; branches on power lines',
    'Branches on power lines: stay at least 8 metres away and call 000 and the electricity distributor. Do not go under a hanging branch.',
    ['Tree removal', 'Pruning', 'Stump grinding', 'Hedge trimming', 'Storm clean-up', 'On-site quote'],
    ['Councils often require approval before a tree is removed; the team can talk them through it.'],
  ),
  pressure_washing: p(
    ['What needs washing, such as a driveway, house, roof or deck?', 'Roughly how big?', 'Is there an outdoor tap?'],
    'a deadline such as a sale or inspection within days',
    'Keep off wet, slippery surfaces.',
    ['Driveway clean', 'House wash', 'Roof wash', 'Deck clean', 'Graffiti removal', 'On-site quote'],
  ),
  antenna_tv: p(
    ['Is it no signal, a bad picture, a new antenna or TV wall mounting?', 'One TV or all of them?', 'Single or double storey?'],
    'an antenna hanging loose after a storm',
    'They should not climb on the roof.',
    ['Antenna install', 'Signal fault call-out', 'TV wall mounting', 'Extra TV point', 'On-site quote'],
  ),
  appliance_repair: p(
    ['Which appliance, and the brand and model if they can see it?', 'What is it doing, and is there an error code?', 'Is it still under warranty?'],
    'a fridge or freezer failed with food inside; water leaking from an appliance',
    'Burning smell or smoke: switch it off at the wall only if safe and call 000 for fire. Gas smell from an appliance: leave and call 000.',
    ['Call-out and diagnosis', 'Washing machine repair', 'Fridge repair', 'Dishwasher repair', 'Oven repair', 'Dryer repair'],
    ['If it is under warranty the maker may need to look at it, so it is worth asking.'],
  ),
  auto_detailing: p(
    ['What vehicle, and what would they like, such as a full detail, paint correction or an interior clean?', 'Mobile service or drop-off?', 'Any stains, pet hair or smells?'],
    'a deadline such as selling or returning the car in a day or two',
    '',
    ['Full detail', 'Interior clean', 'Exterior wash and wax', 'Paint correction', 'Ceramic coating', 'Quote'],
  ),
  bricklaying: p(
    ['New brickwork or a repair, and what is it, such as a wall, fence or letterbox?', 'Roughly what size?', 'Do they have matching bricks?'],
    'a wall leaning, badly cracked or falling',
    'Keep away from a leaning or loose wall.',
    ['Brick wall', 'Repointing', 'Brick repairs', 'Letterbox or pier', 'On-site quote'],
  ),
  cabinet_making: p(
    ['What do they need, such as a kitchen, wardrobe, vanity or other joinery?', 'New, a repair or replacement doors?', 'Do they have rough measurements or plans?'],
    'a cupboard coming off the wall; a fit-out that must be done by a date',
    'Keep clear of a loose wall cupboard.',
    ['Kitchen design and install', 'Built-in wardrobe', 'Vanity', 'Door and drawer replacement', 'Measure and quote'],
  ),
  carpet_cleaning: p(
    ['How many rooms or areas, and any stairs or rugs?', 'Any stains, pet odour or water damage?', 'Is it for end of lease?'],
    'soaked carpet, which can go mouldy within a day or two; an end of lease within days',
    'Wet carpet near power: keep away and turn power off only if safe.',
    ['Carpet clean per room', 'Stairs', 'Rug clean', 'Upholstery clean', 'Flood extraction', 'Quote'],
    ['Drying time depends on the carpet and weather; it is often a few hours.'],
  ),
  commercial_cleaning: p(
    ['What kind of premises, such as an office, shop, medical or strata?', 'Roughly how big, and how often?', 'Any preferred time, such as after hours?'],
    'a spill, flood or biohazard stopping a business today; an inspection within days',
    'Chemical or biological spill: keep people away until it is cleaned.',
    ['Office clean', 'After-hours clean', 'Deep clean', 'Window clean', 'Strata common areas', 'Site visit and quote'],
  ),
  demolition: p(
    ['What needs removing, such as a shed, kitchen, wall or whole house?', 'Was it built before about 1990, so it might contain asbestos?', 'Is there access for a skip or machine?'],
    'an unstable or damaged structure; storm or fire damage',
    'Do not disturb anything that might be asbestos, and keep away from unstable structures.',
    ['Strip-out', 'Shed demolition', 'House demolition', 'Concrete removal', 'Site clearing', 'Site visit and quote'],
  ),
  drain_cleaning: p(
    ['Which drain is blocked, such as a toilet, sink, shower or one outside?', 'Is anything overflowing right now?', 'Has it happened before?'],
    'sewage overflowing; the only toilet blocked; water coming up inside',
    'Keep people and pets away from sewage, and stop running water or flushing until it is cleared.',
    ['Blocked drain call-out', 'High pressure jetting', 'CCTV drain inspection', 'Blocked toilet', 'Quote'],
  ),
  excavation: p(
    ['What is the job, such as a trench, footings, a pool dig or site clearing?', 'Can a machine get in, and how wide is the access?', 'Do they know where underground services are?'],
    'a damaged pipe or cable; a collapsed or unstable trench; a start date within days',
    'Damaged gas or power line: move away and call 000 and the network. Nobody should dig without checking underground services (Before You Dig Australia).',
    ['Excavator and operator per hour', 'Trenching', 'Site clearing', 'Pool excavation', 'Site visit and quote'],
  ),
  flooring: p(
    ['What floor, such as timber, hybrid, vinyl or carpet, or sanding and polishing?', 'Which rooms or roughly how many square metres?', 'Does the old floor need removing?'],
    'water damage lifting the floor; a trip hazard',
    'Older vinyl may contain asbestos: they should not pull it up themselves.',
    ['Floating floor per square metre', 'Timber sanding and polishing', 'Vinyl plank', 'Carpet laying', 'Old floor removal', 'Measure and quote'],
  ),
  garage_doors: p(
    ['Is it a repair, a new door or a new motor?', 'Roller, sectional or tilt, if they know?', 'Is a car stuck inside, or the door stuck open?'],
    'a door stuck open so the property is not secure; a car stuck inside that they need today; a broken spring or a door that has dropped',
    'Do not try to fix springs or cables, they are under high tension. Keep clear of a hanging door.',
    ['Call-out and repair', 'Spring replacement', 'Motor replacement', 'New garage door', 'Service', 'Quote'],
  ),
  gutter_cleaning: p(
    ['Single or double storey?', 'Cleaning only, or are the gutters leaking or damaged?', 'Are they interested in gutter guard?'],
    'gutters overflowing into the house during rain',
    'They should not go up a ladder in wet weather.',
    ['Gutter clean single storey', 'Gutter clean double storey', 'Gutter guard', 'Downpipe unblock', 'Quote'],
  ),
  insulation: p(
    ['Ceiling, wall or underfloor?', 'New build, renovation or topping up?', 'Roughly how big is the area?'],
    'damaged insulation touching lights or wiring',
    'Do not go into the roof space, and leave old insulation undisturbed.',
    ['Ceiling insulation', 'Underfloor insulation', 'Wall insulation', 'Insulation removal', 'Inspection and quote'],
  ),
  irrigation: p(
    ['A new system or a repair?', 'Roughly how big, and lawn, garden or both?', 'Is there a controller, and is it working?'],
    'a burst line or water that will not turn off',
    'Water running non stop: turn it off at the tap for the system or the water meter.',
    ['New irrigation system', 'Sprinkler repair', 'Controller install', 'System check', 'Quote'],
  ),
  lawn_mowing: p(
    ['A one-off or regular mowing?', 'Roughly how big is the lawn, and how long is the grass?', 'Do they want the green waste taken away?'],
    'a notice from council or a property manager with a date within days',
    '',
    ['Lawn mow', 'Mow, edge and blow', 'Overgrown first cut', 'Hedge trim', 'Green waste removal'],
  ),
  locksmith: p(
    ['Are they locked out, or is it rekeying, new locks or keys?', 'House, business or car (and the make and year for a car)?', 'Can they show they are allowed to authorise entry?'],
    'locked out now; a child or pet locked in a car or house; after a break-in; a broken lock leaving the property open',
    'Child or pet locked in a car: they must call 000 straight away.',
    ['Lockout call-out', 'Rekey per lock', 'New lock supply and install', 'Car key cutting', 'Security check'],
  ),
  paving: p(
    ['What area, such as a driveway, path, patio or pool surround?', 'Roughly what size, and have they chosen pavers?', 'New paving or relaying sunken pavers?'],
    'a trip hazard from lifted or sunken pavers at a business',
    'Keep clear of lifted or loose pavers.',
    ['Paving per square metre', 'Driveway paving', 'Paver relaying', 'Sealing', 'Site visit and quote'],
  ),
  plastering: p(
    ['A repair or new plasterboard, and where?', 'Roughly how big is the damaged area?', 'Was it caused by water, and is the leak fixed?'],
    'a sagging or fallen ceiling',
    'Nobody should stand under a sagging ceiling: move people out of the room.',
    ['Small patch repair', 'Ceiling repair', 'Cornice install', 'Plasterboard per square metre', 'Quote'],
  ),
  property_maintenance: p(
    ['What needs doing, and is it a rental, strata or their own home?', 'Are they the owner, tenant or property manager?', 'How will we get access?'],
    'a water leak, no power, a gas smell, no hot water, or the property cannot be locked',
    'Gas smell or fire: get out and call 000.',
    ['Call-out and first hour', 'Hourly rate', 'End of lease repairs', 'Regular maintenance visit', 'Quote'],
  ),
  removals: p(
    ['Where from and where to?', 'How many bedrooms, and any heavy items such as a piano or pool table?', 'What date, and are there stairs or lifts?'],
    'a move within the next two days',
    '',
    ['Two movers and truck per hour', 'Three movers and truck per hour', 'Packing service', 'Interstate move', 'Fixed price quote'],
  ),
  renovations: p(
    ['Which part, such as a kitchen, bathroom or extension?', 'Do they have plans or a rough budget?', 'When are they hoping to start?'],
    'structural damage; a leak causing damage',
    'Older homes may contain asbestos: they should not cut or sand suspect materials.',
    ['Bathroom renovation', 'Kitchen renovation', 'Laundry renovation', 'Extension', 'Consultation and quote'],
  ),
  rubbish_removal: p(
    ['What needs taking, and roughly how much, such as a few items or a ute load?', 'Anything hazardous, like asbestos, paint, chemicals, gas bottles or batteries?', 'Where is it, and is access easy?'],
    'an end of lease or site deadline within a day or two',
    'Do not move anything that might be asbestos.',
    ['Single item pickup', 'Ute load', 'Trailer load', 'Truck load', 'Green waste', 'Quote'],
    ['Hazardous items may need special disposal and may not be taken.'],
  ),
  septic_services: p(
    ['Is it a pump-out, a blockage, a smell or an aerated system service?', 'When was it last pumped out?', 'Can a truck get near the tank?'],
    'sewage backing up or overflowing; an alarm on an aerated system; strong smells inside',
    'Keep people and pets away from sewage, and never open or go into a tank.',
    ['Septic pump-out', 'Aerated system service', 'Grease trap pump-out', 'Blockage clearing', 'Quote'],
  ),
  waterproofing: p(
    ['Which area, such as a bathroom, balcony, roof or basement?', 'Is it a leak or new work?', 'Is water getting into another room or a neighbour below?'],
    'an active leak causing damage or reaching a neighbour',
    'Water near power: keep away and turn off power only if safe.',
    ['Bathroom waterproofing', 'Balcony waterproofing', 'Leak investigation', 'Shower reseal', 'Quote'],
  ),
  welding: p(
    ['What needs welding or making, such as a gate, railing, trailer or frame?', 'What metal, if they know?', 'Can they bring it in, or is it fixed on site?'],
    'a broken gate, fence or railing that is unsafe or leaves the property open',
    'Keep people away from broken or loose metalwork, especially up high.',
    ['Workshop welding per hour', 'On-site welding call-out', 'Gate repair', 'Custom fabrication', 'Quote'],
  ),
  window_cleaning: p(
    ['Home or business, and how many storeys?', 'Roughly how many windows, and inside, outside or both?', 'Flyscreens and tracks too?'],
    'a deadline such as a sale, inspection or event within days',
    '',
    ['Outside window clean', 'Inside and outside', 'Flyscreen clean', 'Tracks and sills', 'Shopfront clean', 'Quote'],
  ),
}

export const packFor = (industry?: string | null): IndustryPack => INDUSTRY_PACKS[industry || ''] ?? INDUSTRY_PACKS.general_trade
