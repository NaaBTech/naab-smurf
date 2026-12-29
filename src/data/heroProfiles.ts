import type { Capability, HeroProfile, Position, Trait, Vulnerability } from '../domain/types';

/**
 * Editorial hero model, reviewed for the 7.42a game version.
 *
 * This is deliberately separate from the statistical dataset. Every trait that
 * can create a mechanical claim names the ability responsible, so the UI can
 * explain *why* a matchup note exists instead of inventing a reason from a
 * win-rate delta. Positions are affinities, not hard assignments.
 */

const t = (key: Capability, strength: 1 | 2 | 3, ability?: string): Trait => ({
  key,
  strength,
  ability,
});

function p(primary: Position, ...flex: Position[]): Partial<Record<Position, number>> {
  const positions: Partial<Record<Position, number>> = { [primary]: 1 };
  flex.forEach((pos, index) => {
    positions[pos] = Math.max(positions[pos] ?? 0, index === 0 ? 0.55 : 0.3);
  });
  return positions;
}

function lanesFor(positions: Partial<Record<Position, number>>) {
  const lanes: HeroProfile['lanes'] = {};
  const add = (lane: 'safe' | 'mid' | 'off' | 'roam', value: number) => {
    lanes[lane] = Math.max(lanes[lane] ?? 0, value);
  };
  if (positions[1]) add('safe', 3);
  if (positions[2]) add('mid', 3);
  if (positions[3]) add('off', 3);
  if (positions[4]) {
    add('off', 2);
    add('safe', 1.5);
    add('roam', 1);
  }
  if (positions[5]) add('safe', 3);
  return lanes;
}

function h(
  positions: Partial<Record<Position, number>>,
  damage: HeroProfile['damage'],
  traits: Trait[],
  vulnerabilities: Vulnerability[],
  identity: string,
  extraLanes: HeroProfile['lanes'] = {},
): HeroProfile {
  const lanes = lanesFor(positions);
  for (const [lane, value] of Object.entries(extraLanes)) {
    const key = lane as keyof HeroProfile['lanes'];
    lanes[key] = Math.max(lanes[key] ?? 0, value as number);
  }
  return { positions, lanes, damage, traits, vulnerabilities, identity };
}

export const HERO_PROFILES: Record<string, HeroProfile> = {
  abaddon: h(p(3, 5, 1), 'physical', [t('save', 3, 'Aphotic Shield'), t('dispel', 3, 'Aphotic Shield'), t('dispel', 2, 'Borrowed Time'), t('antiHeal', 2), t('frontline', 2), t('sustain', 2, 'Mist Coil')], ['greedyTiming'], 'Shield-based frontliner who erases debuffs and enables aggressive cores.'),
  alchemist: h(p(1, 3, 5), 'physical', [t('sustain', 3, 'Chemical Rage'), t('scaling', 3, "Greevil's Greed"), t('reliableDisable', 2, 'Unstable Concoction'), t('frontline', 2)], ['greedyTiming', 'healReliant', 'buffReliant'], 'Economy engine who converts farm into an early Aghanim\'s-driven timing.'),
  ancient_apparition: h(p(5, 4), 'magical', [t('antiHeal', 3, 'Ice Blast'), t('global', 2, 'Ice Blast'), t('burstMagic', 2), t('softDisable', 2, 'Cold Feet')], ['spellReliant'], 'Global anti-sustain caster who removes the safety net from healing drafts.'),
  antimage: h(p(1), 'physical', [t('mobility', 3, 'Blink'), t('manaBurn', 2, 'Mana Break'), t('scaling', 3), t('sustainedPhysical', 3)], ['greedyTiming', 'mobilityReliant'], 'Late-game mana punisher who needs space to reach his item timing.'),
  arc_warden: h(p(1, 2), 'mixed', [t('summons', 2, 'Tempest Double'), t('splitPush', 3), t('catch', 2, 'Flux'), t('burstMagic', 2)], ['greedyTiming', 'summonReliant'], 'Double-bodied split-pusher with a fragile economy-dependent game plan.'),
  axe: h(p(3, 4), 'physical', [t('initiation', 3, "Berserker's Call"), t('reliableDisable', 3, "Berserker's Call"), t('counterInitiation', 3, 'Counter Helix'), t('frontline', 3)], ['spellReliant'], 'Call-based initiator who turns enemy commitment into Counter Helix damage.'),
  bane: h(p(5, 4), 'magical', [t('reliableDisable', 3, "Fiend's Grip"), t('bkbPierce', 3, "Fiend's Grip"), t('catch', 2, 'Nightmare'), t('burstMagic', 2, 'Brain Sap')], ['channelReliant', 'singleTarget'], 'Single-target lockdown specialist who removes one hero from the fight.'),
  batrider: h(p(3, 4, 2), 'magical', [t('initiation', 3, 'Flaming Lasso'), t('catch', 3, 'Flaming Lasso'), t('mobility', 3, 'Firefly'), t('bkbPierce', 2, 'Flaming Lasso')], ['spellReliant'], 'Airborne catch hero who drags a key target out of position.'),
  beastmaster: h(p(3, 4), 'physical', [t('initiation', 2, 'Primal Roar'), t('reliableDisable', 2, 'Primal Roar'), t('bkbPierce', 3, 'Primal Roar'), t('summons', 3, 'Summon Razorback'), t('towerPressure', 3)], ['summonReliant'], 'Summon-based tempo controller with vision and objective pressure.'),
  bex: h(p(4, 5, 3), 'magical', [t('teamfight', 3, 'The Howling Mass'), t('softDisable', 3, 'Cosmic Horrors'), t('catch', 2, 'Eldritch Grasp'), t('summons', 2, 'Cosmic Horrors'), t('frontline', 2, 'The Howling Mass'), t('waveClear', 2, 'Shriek of Shuggoth')], ['spellReliant', 'kitable'], 'Eldritch teamfight disabler who clumps enemies, builds Madness stacks and brawls inside The Howling Mass.'),
  bloodseeker: h(p(1, 3, 2), 'physical', [t('catch', 3, 'Rupture'), t('bkbPierce', 3, 'Rupture'), t('sustainedPhysical', 2), t('softDisable', 2, 'Blood Rite'), t('silence', 2, 'Blood Rite'), t('global', 2, 'Thirst'), t('detection', 2, 'Thirst')], ['spellReliant'], 'Movement-punishing carry who closes games around Rupture pickoffs.'),
  bounty_hunter: h(p(4, 5), 'physical', [t('invisibility', 3, 'Shadow Walk'), t('catch', 2, 'Shuriken Toss'), t('burstPhysical', 2, 'Shuriken Toss'), t('detection', 3, 'Track')], ['invisReliant', 'singleTarget'], 'Vision and gold advantage support who thrives on early map movement.'),
  brewmaster: h(p(3, 2), 'physical', [t('initiation', 3, 'Primal Split'), t('reliableDisable', 3, 'Primal Split'), t('dispel', 2, 'Primal Split'), t('teamfight', 3), t('frontline', 2)], ['spellReliant'], 'Teamfight frontliner whose ultimate splits a fight into smaller duels.'),
  bristleback: h(p(3, 1), 'physical', [t('frontline', 3, 'Bristleback'), t('sustainedPhysical', 3), t('teamfight', 2), t('lanePresence', 3, 'Quill Spray')], ['passiveReliant'], 'Directional tank who punishes prolonged physical fights.'),
  broodmother: h(p(3, 2), 'physical', [t('summons', 3, 'Spawn Spiderlings'), t('splitPush', 3, 'Spin Web'), t('towerPressure', 3), t('lanePresence', 3)], ['summonReliant'], 'Web-bound lane dominator who converts early space into map control.', { jungle: 2 }),
  centaur: h(p(3), 'physical', [t('initiation', 2, 'Stampede'), t('reliableDisable', 2, 'Hoof Stomp'), t('frontline', 3, 'Retaliate'), t('counterInitiation', 2), t('mobility', 2, 'Stampede')], [], 'Durable initiator who turns enemy burst into reflected damage.'),
  chaos_knight: h(p(1, 3), 'physical', [t('illusions', 3, 'Phantasm'), t('burstPhysical', 3), t('reliableDisable', 2, 'Chaos Bolt'), t('towerPressure', 2)], ['illusionReliant', 'kitable'], 'Illusion carry with high burst and unreliable long-range initiation.'),
  chen: h(p(5, 4), 'magical', [t('summons', 3, 'Holy Persuasion'), t('heal', 2, 'Hand of God'), t('save', 2, 'Hand of God'), t('towerPressure', 2)], ['summonReliant'], 'Early-tempo summon support who converts creeps into map pressure.', { jungle: 2 }),
  clinkz: h(p(1, 2), 'physical', [t('invisibility', 2, 'Skeleton Walk'), t('sustainedPhysical', 3), t('towerPressure', 3), t('mobility', 2), t('roshan', 1)], ['invisReliant', 'singleTarget'], 'Invisible physical damage dealer who deletes buildings and isolated targets.'),
  rattletrap: h(p(3, 4), 'magical', [t('catch', 3, 'Hookshot'), t('initiation', 3, 'Hookshot'), t('reliableDisable', 3, 'Battery Assault'), t('burstMagic', 2, 'Battery Assault'), t('mobility', 2)], ['spellReliant'], 'Long-range catch initiator who isolates a target inside Power Cogs.'),
  crystal_maiden: h(p(5, 4), 'magical', [t('reliableDisable', 2, 'Frostbite'), t('softDisable', 2, 'Crystal Nova'), t('teamfight', 3, 'Freezing Field'), t('aura', 3, 'Arcane Aura')], ['channelReliant', 'kitable'], 'Mana engine and area-control support with a fragile channeled ultimate.'),
  dark_seer: h(p(3, 4), 'magical', [t('initiation', 3, 'Vacuum'), t('teamfight', 3, 'Wall of Replica'), t('illusions', 2, 'Wall of Replica'), t('buff', 2, 'Surge'), t('counterInitiation', 2)], ['spellReliant'], 'Position-manipulating teamfighter who turns enemy stats into clones.'),
  dark_willow: h(p(4, 5), 'magical', [t('reliableDisable', 3, 'Cursed Crown'), t('catch', 2, 'Bramble Maze'), t('burstMagic', 3, 'Bedlam'), t('mobility', 2, 'Shadow Realm'), t('teamfight', 2, 'Terrorize')], ['spellReliant'], 'Elusive control support with layered delayed lockdown.'),
  dawnbreaker: h(p(3, 4, 5), 'mixed', [t('global', 3, 'Solar Guardian'), t('save', 3, 'Solar Guardian'), t('heal', 2, 'Luminosity'), t('frontline', 2), t('reliableDisable', 2, 'Starbreaker')], [], 'Global reinforcement hero who turns a losing skirmish into a numbers advantage.'),
  dazzle: h(p(5, 4), 'magical', [t('save', 3, 'Shallow Grave'), t('heal', 3, 'Shadow Wave'), t('sustain', 2), t('softDisable', 2, 'Poison Touch'), t('buff', 2, 'Weave')], ['healReliant'], 'Anti-burst support whose Grave forces enemies to re-target or disengage.'),
  death_prophet: h(p(2, 3), 'magical', [t('towerPressure', 3, 'Exorcism'), t('teamfight', 3, 'Exorcism'), t('silence', 2, 'Silence'), t('waveClear', 2, 'Crypt Swarm'), t('sustain', 2, 'Spirit Siphon')], ['spellReliant'], 'Sustain-and-push core who converts won fights into buildings.'),
  disruptor: h(p(5, 4), 'magical', [t('catch', 3, 'Glimpse'), t('teamfight', 3, 'Static Storm'), t('silence', 3, 'Static Storm'), t('counterInitiation', 2, 'Kinetic Field')], ['spellReliant'], 'Anti-commitment support who rewinds escapes and silences clustered fights.'),
  doom_bringer: h(p(3, 1), 'mixed', [t('reliableDisable', 3, 'Doom'), t('silence', 3, 'Doom'), t('break', 3, 'Doom'), t('antiHeal', 3, 'Doom'), t('bkbPierce', 3, 'Doom'), t('frontline', 3, 'Scorched Earth'), t('sustain', 2)], ['singleTarget', 'spellReliant'], 'Single-target shutdown who removes a hero\'s abilities and passives from the fight.'),
  dragon_knight: h(p(3, 2), 'physical', [t('frontline', 3, 'Dragon Blood'), t('reliableDisable', 2, 'Dragon Tail'), t('towerPressure', 3, 'Elder Dragon Form'), t('sustainedPhysical', 2)], ['kitable'], 'Durable timing core who turns Dragon Form into tower pressure.'),
  drow_ranger: h(p(1, 2), 'physical', [t('sustainedPhysical', 3), t('softDisable', 2, 'Gust'), t('silence', 2, 'Gust'), t('aura', 2, 'Precision Aura'), t('towerPressure', 2), t('scaling', 2)], ['kitable', 'singleTarget'], 'Ranged physical carry who wants distance, vision and a protected frontline.'),
  earth_spirit: h(p(4, 3, 2), 'magical', [t('initiation', 3, 'Boulder Smash'), t('softDisable', 2, 'Boulder Smash'), t('mobility', 3, 'Rolling Boulder'), t('catch', 2), t('teamfight', 2)], ['spellReliant', 'manaReliant'], 'High-mobility playmaker who moves enemies exactly where his team needs them.', { roam: 2 }),
  earthshaker: h(p(4, 5, 3), 'magical', [t('initiation', 3, 'Echo Slam'), t('reliableDisable', 3, 'Fissure'), t('teamfight', 3, 'Echo Slam'), t('counterInitiation', 3), t('burstMagic', 2)], ['spellReliant'], 'Counter-engagement specialist who converts clumped enemies into Echo Slam damage.'),
  elder_titan: h(p(3, 4, 5), 'magical', [t('teamfight', 3, 'Earth Splitter'), t('counterInitiation', 3), t('aura', 3, 'Natural Order'), t('softDisable', 2, 'Echo Stomp'), t('waveClear', 2)], ['spellReliant'], 'Armor-shredding teamfighter who rewards layered engage.'),
  ember_spirit: h(p(2, 1), 'physical', [t('mobility', 3, 'Fire Remnant'), t('sustainedPhysical', 3), t('catch', 2, 'Searing Chains'), t('scaling', 2), t('waveClear', 2)], ['spellReliant', 'mobilityReliant'], 'Elusive physical skirmisher who needs remnants and mana to stay in fights.'),
  enchantress: h(p(5, 4, 3), 'physical', [t('summons', 2, 'Enchant'), t('dispel', 2, 'Enchant'), t('heal', 2, "Nature's Attendants"), t('lanePresence', 3, 'Impetus'), t('sustainedPhysical', 2), t('towerPressure', 2)], ['summonReliant'], 'Early lane bully who snowballs creeps and pressure into objectives.', { jungle: 2 }),
  enigma: h(p(3, 4, 5), 'magical', [t('initiation', 3, 'Black Hole'), t('reliableDisable', 3, 'Black Hole'), t('teamfight', 3, 'Black Hole'), t('summons', 2, 'Demonic Summoning'), t('bkbPierce', 2, 'Black Hole')], ['channelReliant', 'spellReliant'], 'Channeled teamfight ultimate that demands respect for its cooldown window.', { jungle: 2 }),
  faceless_void: h(p(1, 3), 'physical', [t('initiation', 3, 'Chronosphere'), t('reliableDisable', 3, 'Chronosphere'), t('bkbPierce', 3, 'Chronosphere'), t('teamfight', 3), t('mobility', 2, 'Time Walk'), t('scaling', 2)], ['spellReliant'], 'Chronosphere carry who defines the fight with one high-value cast.'),
  grimstroke: h(p(4, 5), 'magical', [t('silence', 2, "Phantom's Embrace"), t('catch', 2), t('burstMagic', 3, 'Soulbind'), t('save', 2, 'Ink Swell'), t('teamfight', 2, 'Soulbind')], ['spellReliant'], 'Layered control support who links targets and turns single-target saves into AoE value.'),
  gyrocopter: h(p(1), 'mixed', [t('sustainedPhysical', 3, 'Flak Cannon'), t('teamfight', 3, 'Call Down'), t('waveClear', 3, 'Flak Cannon'), t('towerPressure', 2)], ['kitable', 'singleTarget'], 'AoE physical carry who wants a stable front-to-back fight.'),
  hoodwink: h(p(4, 5), 'magical', [t('catch', 3, 'Bushwhack'), t('burstMagic', 2, 'Acorn Shot'), t('break', 2), t('mobility', 2, 'Scurry'), t('softDisable', 1), t('waveClear', 2)], ['spellReliant'], 'Tree-bound pickoff support with reliable terrain-based catch.'),
  huskar: h(p(2, 3, 1), 'magical', [t('sustain', 3, "Berserker's Blood"), t('frontline', 3), t('burstMagic', 2, 'Burning Spear'), t('lanePresence', 3), t('roshan', 2)], ['healReliant', 'passiveReliant'], 'Low-health bruiser who becomes harder to kill as the fight goes longer.'),
  invoker: h(p(2, 1, 4), 'magical', [t('burstMagic', 3), t('waveClear', 3), t('teamfight', 3), t('catch', 2, 'Tornado'), t('dispel', 2, 'Tornado'), t('manaBurn', 2), t('global', 1, 'Sun Strike')], ['spellReliant', 'manaReliant'], 'Spell-kit toolbox whose value depends on the player\'s invoked answers.'),
  wisp: h(p(5, 4), 'magical', [t('save', 3, 'Relocate'), t('heal', 3, 'Tether'), t('buff', 2, 'Overcharge'), t('global', 2, 'Relocate'), t('sustain', 2)], ['singleTarget'], 'Force multiplier who relocates a core and turns sustain into pressure.'),
  jakiro: h(p(5, 4), 'magical', [t('waveClear', 3, 'Dual Breath'), t('towerPressure', 3, 'Liquid Fire'), t('reliableDisable', 2, 'Ice Path'), t('teamfight', 2, 'Macropyre'), t('softDisable', 2)], ['kitable'], 'Objective-focused caster with wave clear and layered area denial.'),
  juggernaut: h(p(1), 'physical', [t('sustainedPhysical', 3), t('save', 2, 'Healing Ward'), t('sustain', 2, 'Healing Ward'), t('roshan', 2), t('towerPressure', 2)], ['singleTarget', 'kitable'], 'Self-sufficient physical carry with spell immunity and a healing ward.'),
  keeper_of_the_light: h(p(5, 4), 'magical', [t('burstMagic', 3, 'Illuminate'), t('waveClear', 3, 'Illuminate'), t('buff', 3, 'Chakra Magic'), t('save', 2, 'Blinding Light')], ['channelReliant', 'spellReliant'], 'Mana battery and wave-clear support who enables caster cores.'),
  kez: h(p(1, 2), 'physical', [t('mobility', 3, 'Falcon Rush'), t('sustainedPhysical', 3, 'Kazurai Katana'), t('silence', 2, 'Talon Toss'), t('invisibility', 2, "Raven's Veil"), t('scaling', 2)], ['singleTarget'], 'Weapon-swapping skirmisher with mobility, silence and strong single-target pressure.'),
  kunkka: h(p(2, 3, 4), 'physical', [t('reliableDisable', 3, 'Torrent'), t('catch', 3, 'X Marks the Spot'), t('teamfight', 3, 'Ghostship'), t('waveClear', 3, 'Tidebringer'), t('buff', 2, "Admiral's Rum")], ['spellReliant'], 'Setup-heavy teamfighter who chains Torrent and Ghostship into follow-up damage.'),
  largo: h(p(3, 5, 4), 'magical', [t('heal', 3, 'Island Elixir'), t('buff', 3, 'Bullbelly Blitz'), t('softDisable', 2, 'Frogstomp'), t('dispel', 2, 'Catchy Lick'), t('sustain', 2), t('teamfight', 2)], ['channelReliant'], 'Bard support who amplifies allies and dispels key effects with precise licks.'),
  legion_commander: h(p(3, 4, 1), 'physical', [t('reliableDisable', 3, 'Duel'), t('bkbPierce', 3, 'Duel'), t('initiation', 2, 'Duel'), t('sustain', 3, 'Press The Attack'), t('dispel', 3, 'Press The Attack'), t('buff', 2, 'Press The Attack')], ['singleTarget', 'spellReliant'], 'Duel specialist who converts one successful catch into permanent damage.'),
  leshrac: h(p(2, 3, 4), 'magical', [t('waveClear', 3, 'Lightning Storm'), t('towerPressure', 3, 'Diabolic Edict'), t('teamfight', 3, 'Pulse Nova'), t('softDisable', 2, 'Split Earth'), t('sustainedPhysical', 1)], ['spellReliant'], 'Sustained magic damage dealer who melts buildings and clustered fights.'),
  lich: h(p(5, 4), 'magical', [t('teamfight', 3, 'Chain Frost'), t('softDisable', 2, 'Frost Blast'), t('save', 2, 'Frost Shield'), t('sustain', 2, 'Sacrifice')], ['kitable'], 'Defensive support who makes an ally hard to burst while Chain Frost compounds.'),
  life_stealer: h(p(1, 3), 'physical', [t('sustainedPhysical', 3, 'Feast'), t('sustain', 3, 'Feast'), t('frontline', 2, 'Rage'), t('roshan', 2)], ['kitable', 'singleTarget'], 'Man-fighting carry who wants to reach a target and stay on it.'),
  lina: h(p(2, 4, 1), 'magical', [t('burstMagic', 3, 'Laguna Blade'), t('waveClear', 3, 'Dragon Slave'), t('reliableDisable', 2, 'Light Strike Array'), t('towerPressure', 2, 'Fiery Soul')], ['spellReliant'], 'Long-range burst caster who converts a setup stun into a kill.'),
  lion: h(p(5, 4), 'magical', [t('reliableDisable', 3, 'Hex'), t('reliableDisable', 3, 'Earth Spike'), t('burstMagic', 3, 'Finger of Death'), t('manaBurn', 2, 'Mana Drain')], ['singleTarget'], 'Point-and-click lockdown support with two independent hard disables.'),
  lone_druid: h(p(1, 3, 2), 'physical', [t('summons', 3, 'Summon Spirit Bear'), t('towerPressure', 3), t('roshan', 3), t('sustainedPhysical', 3), t('frontline', 2)], ['summonReliant', 'greedyTiming'], 'Two-unit economy carry who turns an early bear timing into objectives.'),
  luna: h(p(1), 'mixed', [t('sustainedPhysical', 3), t('waveClear', 3, 'Moon Glaives'), t('teamfight', 3, 'Eclipse'), t('towerPressure', 2), t('scaling', 2)], ['kitable', 'singleTarget'], 'Fast-farming ranged carry with strong AoE and building pressure.'),
  lycan: h(p(3, 1), 'physical', [t('summons', 3, 'Summon Wolves'), t('towerPressure', 3), t('roshan', 3), t('mobility', 2, 'Shapeshift'), t('splitPush', 3)], ['summonReliant', 'buffReliant'], 'Summon tempo core who threatens Roshan and towers before enemies can group.', { jungle: 2 }),
  magnataur: h(p(3, 4, 2), 'mixed', [t('initiation', 3, 'Reverse Polarity'), t('reliableDisable', 3, 'Reverse Polarity'), t('bkbPierce', 3, 'Reverse Polarity'), t('teamfight', 3), t('buff', 3, 'Empower'), t('catch', 2, 'Skewer'), t('counterInitiation', 2)], ['spellReliant'], 'Wombo-enabler whose Reverse Polarity defines the team\'s damage window.'),
  marci: h(p(4, 5, 1), 'physical', [t('initiation', 3, 'Dispose'), t('save', 2, 'Bodyguard'), t('mobility', 3, 'Rebound'), t('burstPhysical', 3, 'Unleash')], ['singleTarget'], 'Mobile skirmisher who displaces a target and enables a follow-up burst window.'),
  mars: h(p(3), 'physical', [t('initiation', 3, 'Arena Of Blood'), t('reliableDisable', 2, 'Spear of Mars'), t('frontline', 3, 'Bulwark'), t('counterInitiation', 3, 'Arena Of Blood'), t('teamfight', 3)], [], 'Arena-setting frontliner who forces fights into a controlled space.'),
  medusa: h(p(1), 'physical', [t('sustainedPhysical', 3, 'Split Shot'), t('frontline', 3, 'Mana Shield'), t('teamfight', 3, 'Stone Gaze'), t('scaling', 3), t('roshan', 2)], ['manaReliant', 'greedyTiming'], 'Resource-hungry tank carry who turns a stable game into an unkillable late-game threat.'),
  meepo: h(p(2, 1), 'magical', [t('summons', 3, 'Divided We Stand'), t('burstMagic', 3, 'Poof'), t('catch', 2, 'Earthbind'), t('mobility', 2, 'Poof'), t('towerPressure', 2)], ['summonReliant', 'singleTarget'], 'Clone army who snowballs levels and map pressure but folds to AoE.'),
  mirana: h(p(4, 5, 1), 'mixed', [t('catch', 3, 'Sacred Arrow'), t('invisibility', 2, 'Moonlight Shadow'), t('mobility', 2, 'Leap'), t('softDisable', 2, 'Starstorm'), t('global', 2, 'Moonlight Shadow')], ['spellReliant'], 'Vision and pickoff support whose arrow creates the first advantage.'),
  monkey_king: h(p(1, 2, 4), 'physical', [t('sustainedPhysical', 3, 'Jingu Mastery'), t('mobility', 3, 'Tree Dance'), t('teamfight', 2, "Wukong's Command"), t('catch', 2, 'Boundless Strike')], ['kitable', 'singleTarget'], 'Tree-mobile skirmisher who wants extended man-fights around his ultimate.'),
  morphling: h(p(1, 2), 'mixed', [t('mobility', 3, 'Waveform'), t('sustain', 3, 'Attribute Shift (Strength Gain)'), t('burstMagic', 2, 'Adaptive Strike'), t('scaling', 2)], ['manaReliant'], 'Attribute-shifting carry who can dodge burst and convert health into damage.'),
  muerta: h(p(1, 2), 'mixed', [t('sustainedPhysical', 3, 'Gunslinger'), t('burstMagic', 3, 'The Calling'), t('silence', 2, 'The Calling'), t('softDisable', 2, 'Dead Shot'), t('teamfight', 2, 'Pierce the Veil')], ['spellReliant', 'kitable'], 'Hybrid damage carry who ignores physical immunity during her ultimate window.'),
  naga_siren: h(p(1, 5), 'physical', [t('illusions', 3, 'Mirror Image'), t('teamfight', 3, 'Song of the Siren'), t('softDisable', 2, 'Ensnare'), t('splitPush', 3), t('catch', 2, 'Reel In')], ['illusionReliant', 'greedyTiming'], 'Illusion macro carry with a fight-reset ultimate and strong map control.'),
  furion: h(p(1, 4, 3), 'physical', [t('global', 3, 'Teleportation'), t('splitPush', 3, 'Teleportation'), t('summons', 2, "Nature's Call"), t('towerPressure', 3), t('waveClear', 2, 'Wrath of Nature')], ['greedyTiming'], 'Global split-pusher who pressures every lane at once.', { jungle: 2 }),
  necrolyte: h(p(3, 2, 1), 'magical', [t('sustain', 3, 'Death Pulse'), t('teamfight', 3, 'Death Pulse'), t('burstMagic', 2, "Reaper's Scythe"), t('frontline', 2, 'Ghost Shroud')], ['healReliant'], 'Attrition core who wins long fights through sustain and death timers.'),
  night_stalker: h(p(3, 1, 4), 'physical', [t('catch', 3, 'Crippling Fear'), t('silence', 3, 'Crippling Fear'), t('mobility', 2, 'Dark Ascension'), t('frontline', 3, 'Hunter in the Night'), t('teamfight', 2)], ['spellReliant'], 'Night-time hunter who uses vision and silence to start fights on his terms.'),
  nyx_assassin: h(p(4, 3), 'magical', [t('catch', 3, 'Impale'), t('burstMagic', 3, 'Impale'), t('invisibility', 2, 'Vendetta'), t('burstMagic', 2, 'Mind Flare'), t('reliableDisable', 2, 'Impale')], ['invisReliant', 'singleTarget'], 'Invisible pickoff specialist who punishes isolated intelligence heroes.', { roam: 2 }),
  ogre_magi: h(p(5, 4), 'magical', [t('reliableDisable', 2, 'Fireblast'), t('frontline', 3), t('buff', 3, 'Bloodlust'), t('burstMagic', 2)], ['singleTarget'], 'Durable support who accelerates a core with Bloodlust and lucky burst.'),
  omniknight: h(p(5, 3), 'magical', [t('save', 3, 'Guardian Angel'), t('heal', 3, 'Purification'), t('buff', 2, 'Repel'), t('dispel', 2, 'Repel'), t('frontline', 2)], ['spellReliant'], 'Protective frontliner who makes physical damage and debuffs unreliable.'),
  oracle: h(p(5, 4), 'magical', [t('save', 3, 'False Promise'), t('heal', 3, 'Purifying Flames'), t('softDisable', 2, "Fortune's End"), t('dispel', 3, "Fortune's End"), t('sustain', 2)], ['spellReliant'], 'Save-stacking support who can erase a burst window after it happens.'),
  obsidian_destroyer: h(p(2, 1), 'magical', [t('burstMagic', 3, "Sanity's Eclipse"), t('burstMagic', 2, 'Astral Imprisonment'), t('scaling', 2)], ['manaReliant', 'kitable'], 'Intelligence-scaling burst core who punishes low-mana and low-INT targets.'),
  pangolier: h(p(2, 3), 'mixed', [t('mobility', 3, 'Rolling Thunder'), t('initiation', 3, 'Rolling Thunder'), t('teamfight', 2, 'Rolling Thunder'), t('counterInitiation', 2, 'Shield Crash')], ['spellReliant'], 'Rolling teamfighter who wants to bounce through a clustered enemy team.'),
  phantom_assassin: h(p(1), 'physical', [t('sustainedPhysical', 3), t('mobility', 2, 'Phantom Strike'), t('burstPhysical', 3)], ['passiveReliant', 'singleTarget'], 'Crit-based carry who wants a clean jump on a high-value target.'),
  phantom_lancer: h(p(1), 'physical', [t('illusions', 3, 'Juxtapose'), t('sustainedPhysical', 3), t('mobility', 2, 'Doppelganger'), t('splitPush', 3)], ['illusionReliant'], 'Illusion carry who wins through map pressure and target confusion.'),
  phoenix: h(p(3, 4, 5), 'magical', [t('initiation', 3, 'Icarus Dive'), t('teamfight', 3, 'Supernova'), t('heal', 2, 'Sun Ray'), t('softDisable', 2, 'Fire Spirits'), t('bkbPierce', 1, 'Supernova')], ['spellReliant'], 'Area-denial initiator whose Supernova forces a difficult response.'),
  primal_beast: h(p(3, 4), 'physical', [t('initiation', 3, 'Onslaught'), t('reliableDisable', 3, 'Pulverize'), t('frontline', 3, 'Uproar'), t('counterInitiation', 2), t('teamfight', 3)], [], 'Unstoppable frontliner who starts fights and refuses to be ignored.'),
  puck: h(p(2), 'magical', [t('initiation', 3, 'Dream Coil'), t('silence', 2, 'Waning Rift'), t('mobility', 3, 'Illusory Orb'), t('burstMagic', 2), t('catch', 2, 'Dream Coil')], ['spellReliant', 'mobilityReliant'], 'Elusive initiator who controls space with Orb, Rift and Coil.'),
  pudge: h(p(3, 4, 5), 'magical', [t('catch', 3, 'Meat Hook'), t('reliableDisable', 3, 'Dismember'), t('bkbPierce', 2, 'Dismember'), t('frontline', 2), t('sustain', 2, 'Flesh Heap')], ['channelReliant', 'singleTarget'], 'Hook-based pickoff tank who turns one skillshot into a numbers advantage.'),
  pugna: h(p(2, 4, 5), 'magical', [t('towerPressure', 3, 'Nether Blast'), t('burstMagic', 3, 'Life Drain'), t('save', 2, 'Decrepify'), t('sustain', 2, 'Life Drain'), t('waveClear', 2)], ['spellReliant'], 'Building-focused caster who also protects an ally with Decrepify.'),
  queenofpain: h(p(2), 'magical', [t('mobility', 3, 'Blink'), t('burstMagic', 3, 'Sonic Wave'), t('waveClear', 2, 'Scream Of Pain'), t('softDisable', 2, 'Shadow Strike'), t('scaling', 2)], ['mobilityReliant'], 'Mobile burst core who plays around cooldowns and pickoffs.'),
  razor: h(p(1, 3, 2), 'physical', [t('sustainedPhysical', 3, 'Static Link'), t('frontline', 2), t('counterInitiation', 2, 'Eye of the Storm'), t('lanePresence', 3), t('towerPressure', 2)], ['kitable'], 'Lane-dominating frontliner who drains damage and pushes with advantage.'),
  riki: h(p(1, 4), 'physical', [t('invisibility', 3, 'Cloak and Dagger'), t('silence', 3, 'Smoke Screen'), t('burstPhysical', 3, 'Tricks of the Trade')], ['invisReliant'], 'Invisible assassin who controls vision and deletes isolated supports.'),
  ringmaster: h(p(4, 5), 'magical', [t('save', 3, 'Escape Act'), t('softDisable', 2, 'Tame the Beasts'), t('catch', 2, 'Wheel of Wonder'), t('teamfight', 2, 'Wheel of Wonder'), t('waveClear', 1, 'Impalement Arts')], ['channelReliant', 'spellReliant'], 'Showman support who boxes an ally out of danger and mesmerizes fights.'),
  rubick: h(p(4, 5), 'magical', [t('reliableDisable', 3, 'Telekinesis'), t('catch', 2, 'Telekinesis'), t('burstMagic', 3, 'Fade Bolt'), t('counterInitiation', 2, 'Spell Steal')], ['spellReliant'], 'Playmaking support who turns the enemy\'s best spell into his own answer.'),
  sand_king: h(p(3, 4), 'magical', [t('initiation', 3, 'Epicenter'), t('reliableDisable', 3, 'Burrowstrike'), t('teamfight', 3, 'Epicenter'), t('waveClear', 2, 'Sand Storm'), t('mobility', 2, 'Burrowstrike')], ['spellReliant'], 'Area-control initiator who wants to catch several heroes in a shifting fight.'),
  shadow_demon: h(p(4, 5), 'magical', [t('catch', 3, 'Disruption'), t('save', 2, 'Disruption'), t('burstMagic', 3, 'Shadow Poison'), t('dispel', 2, 'Demonic Purge'), t('bkbPierce', 2, 'Demonic Purge'), t('softDisable', 2)], ['spellReliant'], 'Displacement support who isolates a target and amplifies the team\'s damage.'),
  nevermore: h(p(2, 1), 'magical', [t('burstMagic', 3, 'Requiem of Souls'), t('waveClear', 3, 'Shadowraze'), t('sustainedPhysical', 3), t('towerPressure', 2), t('scaling', 2)], ['spellReliant', 'kitable'], 'Soul-stacking damage core who can delete a fight with a positioned Requiem.'),
  shadow_shaman: h(p(5, 4), 'magical', [t('reliableDisable', 3, 'Hex'), t('reliableDisable', 3, 'Shackles'), t('towerPressure', 3, 'Mass Serpent Ward'), t('catch', 2)], ['channelReliant', 'singleTarget'], 'Lockdown and building pressure support with two hard disables.'),
  silencer: h(p(4, 5, 1), 'magical', [t('silence', 3, 'Global Silence'), t('global', 2, 'Global Silence'), t('teamfight', 2), t('lanePresence', 2, 'Glaives of Wisdom'), t('burstMagic', 2)], ['spellReliant'], 'Global silence support who punishes spell-dependent drafts from anywhere.'),
  skywrath_mage: h(p(4, 5), 'magical', [t('burstMagic', 3, 'Mystic Flare'), t('silence', 2, 'Ancient Seal'), t('softDisable', 2, 'Concussive Shot'), t('catch', 2)], ['spellReliant', 'singleTarget'], 'Single-target burst support who deletes a hero once a setup disable lands.'),
  slardar: h(p(3, 1), 'physical', [t('reliableDisable', 2, 'Slithereen Crush'), t('catch', 2, 'Slithereen Crush'), t('frontline', 3), t('detection', 3, 'Corrosive Haze'), t('roshan', 2), t('towerPressure', 2)], [], 'Armor-shredding frontliner who reveals invisibility and accelerates Roshan.'),
  slark: h(p(1), 'physical', [t('mobility', 3, 'Pounce'), t('dispel', 3), t('invisibility', 3, 'Shadow Dance'), t('sustain', 3, 'Shadow Dance'), t('catch', 2, 'Pounce'), t('sustainedPhysical', 3)], ['mobilityReliant', 'invisReliant'], 'Elusive carry who steals stats and resets fights with Shadow Dance.'),
  snapfire: h(p(4, 5), 'magical', [t('softDisable', 2, 'Scatterblast'), t('burstMagic', 3, 'Mortimer Kisses'), t('save', 2, 'Firesnap Cookie'), t('teamfight', 3, 'Mortimer Kisses'), t('waveClear', 2)], ['spellReliant'], 'Skirmish support with a long-range teamfight ultimate and ally repositioning.'),
  sniper: h(p(1, 2), 'physical', [t('sustainedPhysical', 3, 'Take Aim'), t('towerPressure', 3), t('softDisable', 2, 'Shrapnel'), t('burstPhysical', 2, 'Assassinate'), t('scaling', 2)], ['kitable', 'singleTarget'], 'Long-range physical carry who needs a wall between him and the fight.'),
  spectre: h(p(1), 'physical', [t('global', 3, 'Haunt'), t('sustainedPhysical', 3), t('frontline', 3, 'Dispersion'), t('scaling', 3), t('mobility', 2, 'Reality')], ['greedyTiming', 'singleTarget'], 'Global late-game carry who joins every fight and out-scales the map.'),
  spirit_breaker: h(p(4, 3), 'physical', [t('global', 3, 'Charge of Darkness'), t('catch', 3), t('reliableDisable', 2, 'Nether Strike'), t('bkbPierce', 2, 'Nether Strike'), t('initiation', 3), t('frontline', 2)], ['spellReliant'], 'Global engage support who turns a charge into an immediate numbers advantage.', { roam: 2 }),
  storm_spirit: h(p(2), 'magical', [t('mobility', 3, 'Ball Lightning'), t('burstMagic', 3), t('catch', 2, 'Electric Vortex'), t('waveClear', 2), t('scaling', 2)], ['spellReliant', 'manaReliant', 'mobilityReliant'], 'Ball Lightning core whose entire threat window is gated by mana.'),
  sven: h(p(1), 'physical', [t('burstPhysical', 3, "God's Strength"), t('reliableDisable', 2, 'Storm Hammer'), t('teamfight', 3), t('waveClear', 3, 'Great Cleave'), t('towerPressure', 3), t('roshan', 2)], ['kitable', 'singleTarget', 'buffReliant'], 'Cleave carry who wants a grouped enemy team and a clean initiation.'),
  techies: h(p(4, 5), 'magical', [t('burstMagic', 3, 'Proximity Mines'), t('softDisable', 2, 'Sticky Bomb'), t('waveClear', 2), t('teamfight', 2, 'M.A.D.')], ['spellReliant'], 'Area-denial support who makes the map itself a threat.'),
  templar_assassin: h(p(1, 2), 'physical', [t('sustainedPhysical', 3, 'Psi Blades'), t('roshan', 3), t('waveClear', 3, 'Psi Blades'), t('burstPhysical', 3), t('invisibility', 1, 'Meld')], ['singleTarget', 'kitable'], 'Objective-focused physical core with refraction and fast Roshan timings.'),
  terrorblade: h(p(1), 'physical', [t('illusions', 3, 'Conjure Image'), t('towerPressure', 3, 'Metamorphosis'), t('sustainedPhysical', 3), t('scaling', 3)], ['illusionReliant', 'greedyTiming'], 'Illusion-building siege carry who trades health with Sunder.'),
  tidehunter: h(p(3, 5), 'mixed', [t('initiation', 3, 'Ravage'), t('reliableDisable', 3, 'Ravage'), t('counterInitiation', 3, 'Ravage'), t('frontline', 3, 'Kraken Shell'), t('teamfight', 3)], [], 'Counter-engage frontliner whose Ravage decides committed fights.'),
  shredder: h(p(3, 2), 'magical', [t('frontline', 3, 'Reactive Armor'), t('mobility', 3, 'Timber Chain'), t('waveClear', 3, 'Whirling Death'), t('burstMagic', 2, 'Chakram'), t('sustain', 2, 'Reactive Armor')], ['spellReliant'], 'Mobile tank who shreds strength heroes and thrives in prolonged fights.'),
  tinker: h(p(2), 'magical', [t('waveClear', 3, 'March of the Machines'), t('burstMagic', 3, 'Laser'), t('towerPressure', 3), t('global', 1, 'Rearm'), t('kite', 2)], ['manaReliant', 'spellReliant', 'kitable'], 'Cooldown-reset caster who controls waves from a safe distance.'),
  tiny: h(p(1, 3, 2), 'mixed', [t('burstPhysical', 3, 'Toss'), t('reliableDisable', 2, 'Avalanche'), t('towerPressure', 3, 'Tree Grab'), t('roshan', 3), t('scaling', 3)], ['spellReliant', 'kitable'], 'Burst core who converts a Toss-Avalanche combo into a kill and a tower.'),
  treant: h(p(5, 4), 'magical', [t('save', 3, 'Living Armor'), t('reliableDisable', 3, 'Overgrowth'), t('bkbPierce', 3, 'Overgrowth'), t('initiation', 2, "Nature's Grasp"), t('invisibility', 2, "Nature's Guise"), t('frontline', 2), t('teamfight', 2)], [], 'Global sustain support who turns armor and roots into map safety.'),
  troll_warlord: h(p(1), 'physical', [t('sustainedPhysical', 3, 'Fervor'), t('roshan', 3), t('towerPressure', 3), t('softDisable', 2, 'Whirling Axes (Ranged)')], ['kitable', 'singleTarget'], 'Objective shredder who wins prolonged single-target fights.'),
  tusk: h(p(4, 3), 'physical', [t('initiation', 3, 'Snowball'), t('reliableDisable', 3, 'Walrus PUNCH!'), t('catch', 3), t('save', 2, 'Snowball'), t('mobility', 3), t('burstPhysical', 2)], ['spellReliant'], 'Snowball initiator who delivers a target to his team and locks it down.', { roam: 2 }),
  abyssal_underlord: h(p(3), 'magical', [t('frontline', 3, 'Atrophy Aura'), t('waveClear', 3, 'Firestorm'), t('teamfight', 3, "Fiend's Gate"), t('counterInitiation', 2, 'Pit of Malice'), t('save', 2, "Fiend's Gate")], [], 'Attrition frontliner who punishes enemies for fighting inside his zones.'),
  undying: h(p(5, 3), 'magical', [t('frontline', 3), t('sustain', 3, 'Soul Rip'), t('teamfight', 3, 'Tombstone'), t('counterInitiation', 3), t('lanePresence', 3)], [], 'Attrition support who makes early fights last longer than enemies can survive.'),
  ursa: h(p(1, 3), 'physical', [t('sustainedPhysical', 3, 'Fury Swipes'), t('roshan', 3), t('burstPhysical', 3, 'Overpower'), t('frontline', 2, 'Enrage'), t('catch', 2, 'Earthshock')], ['kitable', 'singleTarget', 'buffReliant'], 'Single-target shredder who wants to reach Roshan or a caught hero.'),
  vengefulspirit: h(p(4, 5), 'mixed', [t('reliableDisable', 2, 'Magic Missile'), t('catch', 2), t('save', 2, 'Nether Swap'), t('buff', 3, 'Vengeance Aura'), t('initiation', 2, 'Nether Swap')], ['singleTarget'], 'Swap-based utility support who trades position for a pickoff.'),
  venomancer: h(p(4, 5, 3), 'magical', [t('softDisable', 3, 'Venomous Gale'), t('sustainedPhysical', 3, 'Poison Sting'), t('towerPressure', 3, 'Plague Ward'), t('teamfight', 2, 'Noxious Plague'), t('lanePresence', 3)], [], 'Lane bully and objective sieger whose damage never stops ticking.'),
  viper: h(p(1, 2, 3), 'mixed', [t('lanePresence', 3, 'Poison Attack'), t('sustainedPhysical', 3), t('break', 3, 'Nethertoxin'), t('frontline', 2, 'Corrosive Skin'), t('softDisable', 2, 'Viper Strike'), t('kite', 2)], ['kitable'], 'Lane dominator who wins by making every trade uncomfortable.'),
  visage: h(p(4, 3), 'mixed', [t('summons', 3, 'Summon Familiars'), t('burstMagic', 3, 'Soul Assumption'), t('towerPressure', 3), t('frontline', 2, 'Gravekeeper\'s Cloak'), t('reliableDisable', 1, 'Stone Form')], ['summonReliant'], 'Summon core who turns controlled familiars into structure damage.'),
  void_spirit: h(p(2), 'magical', [t('mobility', 3, 'Astral Step'), t('burstMagic', 3, 'Resonant Pulse'), t('catch', 3, 'Aether Remnant'), t('softDisable', 2), t('scaling', 2)], ['spellReliant', 'mobilityReliant'], 'Mobile burst core who wants to isolate and delete a backline target.'),
  warlock: h(p(5, 4), 'magical', [t('teamfight', 3, 'Chaotic Offering'), t('reliableDisable', 2, 'Chaotic Offering'), t('heal', 3, 'Shadow Word'), t('buff', 2, 'Fatal Bonds'), t('waveClear', 2)], ['spellReliant'], 'Teamfight support whose golem and Bonds multiply AoE damage.'),
  weaver: h(p(1, 4), 'physical', [t('mobility', 3, 'Shukuchi'), t('sustain', 3, 'Time Lapse'), t('sustainedPhysical', 3), t('splitPush', 2), t('catch', 2, 'The Swarm')], ['kitable'], 'Elusive physical carry who resets his own mistakes with Time Lapse.'),
  windrunner: h(p(2, 4, 1), 'physical', [t('softDisable', 2, 'Shackleshot'), t('catch', 2, 'Shackleshot'), t('burstPhysical', 3, 'Focus Fire'), t('mobility', 3, 'Windrun')], ['singleTarget', 'spellReliant'], 'Pickoff core who converts a shackle into a focused kill.'),
  winter_wyvern: h(p(5, 4), 'magical', [t('save', 3, 'Cold Embrace'), t('reliableDisable', 3, "Winter's Curse"), t('bkbPierce', 3, "Winter's Curse"), t('teamfight', 3, "Winter's Curse"), t('waveClear', 2, 'Splinter Blast'), t('softDisable', 2, 'Arctic Burn')], ['spellReliant'], 'Anti-physical support who saves through burst and turns a carry against his team.'),
  witch_doctor: h(p(5, 4), 'magical', [t('reliableDisable', 3, 'Paralyzing Cask'), t('teamfight', 3, 'Death Ward'), t('heal', 2, 'Voodoo Restoration'), t('burstMagic', 2, 'Maledict')], ['channelReliant', 'kitable'], 'Sustain-and-bounce support whose ward forces enemies to reposition.'),
  skeleton_king: h(p(1, 3), 'physical', [t('reliableDisable', 2, 'Wraithfire Blast'), t('frontline', 2, 'Reincarnation'), t('sustain', 2, 'Vampiric Spirit'), t('roshan', 2), t('towerPressure', 2), t('scaling', 2)], ['singleTarget', 'kitable'], 'Forgiving physical carry who trades his first life for space and tempo.'),
  zuus: h(p(2, 4, 5), 'magical', [t('burstMagic', 3, 'Lightning Bolt'), t('detection', 3, 'Lightning Bolt'), t('waveClear', 3, 'Arc Lightning'), t('global', 3, "Thundergod's Wrath"), t('teamfight', 2)], ['manaReliant', 'kitable', 'spellReliant'], 'Global magic damage dealer who reveals and finishes targets from range.'),
};

export const PROFILE_FALLBACK: HeroProfile = {
  positions: { 1: 0.3, 2: 0.3, 3: 0.3, 4: 0.3, 5: 0.3 },
  lanes: { safe: 1, mid: 1, off: 1 },
  damage: 'mixed',
  traits: [],
  vulnerabilities: [],
  identity: 'Flexible hero with no curated profile yet.',
};
