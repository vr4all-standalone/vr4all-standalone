// Read-only probes for catalogued ports on the selected Android headset.
const path = require('node:path').posix;
const { zeroAdRemoteRoot, zeroAdRequiredPaths } = require('./zero-ad-data');
const { isStalkerVoice } = require('./required-paths');
const { shellQuote } = require('./transfer-verification');

const packages = {
  lmquest: 'com.luigiquest',
  'virtua-racing-vr': 'es.pixelacos.virtuaracingquest',
  'stunt-race-fx-vr': 'io.github.sito.stuntracefxvr',
  'nfs5-vr': 'io.github.nfs5vr',
  'nms-standalone-vr': 'io.github.obeypalantir.nmsvr',
  'l4d2-vr-standalone': 'com.l4d2vrport.left4dead2vr',
  'viisports-resort': 'org.viisports.quest',
  'midnight-club-3-remix-vr': 'com.mcder.HaveliSkywalker',
  'vampire-survivors-vr': 'com.poncle.vampiresurvivors',
  'repo-quest-vr': 'io.repoxr.quest',
  'peak-quest-vr': 'io.peakvr.quest',
  'lethal-company-vr': 'io.lcvr.quest',
  'swe1r-n64-vr': 'net.gameordie.swe1rn64',
  'racerquest': 'com.benhacks.racerquest',
  'gta4-quest': 'io.github.gta4.quest',
  'fighting-mania-vr': 'com.corriedivitt.fightingmaniavr',
  'f3quest': 'io.f3quest',
  'dead-space-vr': 'com.ds1vr.xr',
  'stalker-cop-vr': 'org.openxray',
  'alien-isolation-vr': 'it.ampgames.aivr',
  'slime-rancher-vr': 'local.rancho.quest3',
  'tasm2-quest-vr': 'io.github.moistman42069.tasm2revr',
  'screamer2-vr': 'io.github.sito.openscreamerquest',
  'mafia-vr': 'io.github.thefamilia.quest',
  'ua-reforged-vr': 'io.github.ameliaaura.uareforged.vr',
  mitaxr: 'com.miside.quest',
  mareshinequest: 'io.github.them3dium.mareshine.quest',
  questgp: 'io.github.opengp.quest',
  'open-ac': 'org.openac.app',
  splatquest: 'com.cpstest.splatquest',
  'm64plus-quest': 'org.mupen64plusae.v3.quest',
  'timesplitters-future-perfect-vr': 'org.tsfp.quest',
  'timesplitters-2-vr': 'org.ts2vr.timesplitters2',
  'borderlands-2-vr-standalone': 'com.bl2vrport.borderlands2vr',
  'redriver-vr-enhanced': 'io.github.opendriver2.quest',
  'vdrift-vr': 'com.vdriftvr',
  'speed-dreams-vr': 'com.speeddreamsvr',
  'gta-sa-diorama-mr': 'com.savr.dioramamr',
  'kingdom-hearts-days-vr': 'com.khdays.vr',
  'quake-vr-unleashed': 'com.vittorioromeo.quakevr',
  'black-vr': 'com.bassquake.black.vr',
  'battlefront-1-2-vr': 'com.bilko.openbfvr',
  'surgeon-simulator-vr': 'com.lauti8483.surgeonquest3',
  '0ad-vr': 'com.bilko.zeroadvr',
  'forza-horizon-vr': 'studio.deimos.pinyonshift',
  'gt4-online-vr': 'online.portroyale.gt4hd',
  'gt4-spec-ii-vr': 'online.portroyale.gt4vr',
  'jak-and-daxter-vr': 'dev.jakquest.vr',
  'no-gravity-vr': 'com.bilko.nogravityvr',
  'ridge-racer-v-vr': 'com.bilko.rr5vr',
  'scp-containment-breach-vr': 'org.scpcb.questvr',
  'warzone-2100-vr': 'net.wz2100.warzone2100.quest',
  'silent-hill-3-quest-vr': 'dev.sh3quest.vr',
  'vib-ribbon-vr': 'io.github.corriedivitt.vibribbonvr',
  'rage-racer-vr': 'org.rageracer.quest',
  'birdman64-vr': 'app.birdman64vr',
  'bugdom-vr': 'io.jor.bugdom',
  'bugdom2-vr': 'io.jor.bugdom2',
  'umbrella-chronicles-vr': 'org.uc.umbrellachronicles.vr',
  'jedi-academy-diorama-mr': 'com.galateainteractive.jkxrdioramamr',
  mario64mr: 'com.lucasmartinic.mario64mr',
  'fate-of-the-galaxy-vr': 'com.bilko.fotgvr',
  'wing-commander-saga-vr': 'com.bilko.wcsagavr',
  'wipeout-pure-vr': 'online.portroyale.wipeoutpurevr',
  'star-wars-arcade-vr': 'com.cyberheater.starwars',
  'supertuxkart-vr': 'portroyale.online.supertuxkart',
  'openmw-quest-vr': 'org.openmw.vr',
  'ankh-vr': 'com.SwivelChairGames.ANKHVR',
  'vpinball-vr': 'org.vpinball.vpinball_bgfx',
  'armsx2-3d': 'com.armsx2',
  'south-park-vr': 'com.southpark.recompiled',
  'bully-vr': 'org.dolphinemu.dolphinemu.quest.bully.recover2',
  'xonotic-vr': 'com.sgtbilko.xonoticquest',
  'urban-terror-vr': 'com.bilko.urtquest',
  'openarena-vr': 'com.bilko.openarenavr',
  'lba2-quest': 'org.lbalab.lba2cc',
  'primedgun-echoes': 'org.primedgun.echoes',
  'project-honeydew-2': 'org.projecthoneydew.honeydew2',
  'openmohaa-vr': 'org.openmoh.openmohaa',
  'lets-go-jungle-vr': 'org.lindbergh.lgj.vr',
  'hotd4-special-vr': 'org.lindbergh.hotd4sp.vr',
  'futurama-quest': 'com.futuramarecomp.app',
  'virtua-tennis-3-vr': 'org.lindbergh.vt3.vr',
  'lunacid-vr': 'com.AkumaKira.LunacidVR',
  'warioware-twisted-vr': 'com.wariowaretwistedrecomp.quest',
  'wario-land-4-vr': 'com.wl4recomp.quest',
  'skate3-quest-ar': 'com.andrewnakas.skate3ar',
  'silent-hill-1999-vr': 'com.sh1vr.quest',
  'balatro-vr': 'io.github.balaurent.balatrovr.host',
  'ratchet-clank-quest-vr': 'dev.ratchetquest.vr',
  'code-veronica-x-vr': 'org.recvx.vr',
  'daggerfall-unity-vr': 'com.dfworkshop.dfuquest3',
  'star-fox-enhanced-vr': 'com.starfox.enhanced.quest',
  questcraft: 'com.qcxr.qcxr',
  'outlaws-vr': 'com.outlawsvr.OutlawsUE',
  'age-of-joy': 'com.curif.AgeOfJoy',
  dolphinxr: 'org.dolphinemu.dolphinemu.quest.debug',
  'silent-scope-vr': 'com.vrlightgunhub.silentscope',
  'ace-combat-zero-vr': 'com.kulakovri.ac0oculus',
  'bioshock-infinite-vr': 'com.bsiquest.game',
  'liberty-city-vr': 'com.libertyvr.quest',
  'vtmb-resource': 'diy.resource.vtmb.vulkan',
  'gunblade-ny-vr': 'com.vrlightgunhub.gunbladeny',
  'hotd-model2-vr': 'com.vrlightgunhub.hotdmodel2',
  'behind-enemy-lines-vr': 'com.vrlightgunhub.bel',
  'rail-chase-2-vr': 'com.vrlightgunhub.rchase2',
  'max-payne-nightmare-vr': 'com.MPQ.HaveliSkywalker',
  'max-payne-mpvr': 'io.gitlab.gandork.mpvr',
  'project06-vr': 'com.p06.quest',
  qualyx: 'org.hlvr.quest',
  'project-honeydew': 'org.projecthoneydew.quest',
  'ghost-squad-evolution-vr': 'org.lindbergh.gse.vr',
  'hotd4-vr': 'org.lindbergh.hotd4.vr',
  'daytona-usa-vr': 'io.port0r.daytona',
  'mario-party-4-vr': 'com.mariopartyrd.partyboard',
  'ctr-turbocharged-vr': 'com.bilko.ctrvr',
  'mystical-ninja-vr': 'com.goemon64.recompiled',
  'wwf-no-mercy-vr': 'com.nomercyrecomp.questvr',
  'sin-and-punishment-vr': 'com.sinandpunishment.recompiled',
  'nfl-blitz-2000-vr': 'com.blitz2000.recompiled',
  'bomberman-hero-vr': 'com.bmhero.recompiled',
  'arx-libertatis-vr': 'org.arxlibertatis.vr',
  'jurassic-park-arcade-vr': 'com.jp2015.vr',
  wakerquest: 'io.github.wakerquest',
  'victory-heat-rally-vr': 'com.segadreamcat.vhrquest',
  'confidential-mission-vr': 'com.vrlightgunhub.confmiss',
  'teraburst-vr': 'com.vrlightgunhub.teraburst',
  'vcop2-vr': 'com.vrlightgunhub.vcop2',
  'vcop-vr': 'com.vrlightgunhub.vcop',
  'gt3-revisited': 'org.gt3revisited.gt3r',
  'gt4-revisited': 'org.gt4revisited.gt4r',
  'bioshock-vr': 'com.winlator.cmod',
  'carnevil-vr': 'com.vrlightgunhub.carnevil',
  'survivor2-code-veronica-vr': 'com.vrlightgunhub.survivor2',
  'lupin-the-third-vr': 'com.vrlightgunhub.lupin',
  'ninja-assault-vr': 'com.vrlightgunhub.ninjaassault',
  'death-crimson-ox-vr': 'com.vrlightgunhub.deathcrimsonox',
  'cop-vr': 'io.port0r.virtuacop',
  'time-crisis-vr': 'io.port0r.timecrisis',
  'time-crisis-2-vr': 'io.port0r.timecrisis2',
  'dirt-dash-vr': 'io.port0r.dirtdash',
  'hotd-vr': 'io.port0r.houseofthedead',
  'dr89-time-crisis': 'org.timecrisis.quest',
  'dr89-time-crisis-2': 'org.timecrisis2.arcadevr',
  'sm64-vr': 'com.fulldivegames.sm64coopdxvr',
  'oot-vr': 'org.oot.vr',
  'mm-vr': 'com.fulldivegames.majorasmaskvr',
  xelee: 'dev.melee.game',
  'twilight-vr': 'com.joeyaw.tpvr',
  'quest-strikers': 'io.github.newcoke.strikers',
  'wii-compiled': 'org.wiicompiled.quest',
  'hotd2-vr': 'com.vrlightgunhub.hotd2arcade',
  'hotd2-dreamcast-vr': 'com.flycast.emulator.vr',
  'mok-vr': 'com.vrlightgunhub.mok',
  'mok-upstream-vr': 'com.flycast.emulator.vr',
  'pokemon-gen1-vr': 'com.heurazy.gen1pokemonvr.quest',
  'pokemon-gen1-recomp': 'com.theboisclub.pokemonred',
  'mjolnir-vr': 'io.github.cesarus85.ringfall',
  csvr: 'com.lvonasek.csvr',
  preyvr: 'com.lvonasek.preyvr',
  questsam: 'com.github.maranone.questsam',
  questcarnage: 'com.github.maranone.questcarnage',
  'wing-commander-1-vr': 'com.bilko.wc1vr',
  'wing-commander-2-vr': 'com.bilko.wc2vr',
  'freespace2-vr': 'com.bilko.fs2vr',
  'strikers-charged-vr': 'io.github.lancesweatpants.strikerscharged',
  'tes3mp-vr': 'xyz.morrowind.tes3mpvr',
  'rave-racer-vr': 'com.virtuavrport.raveracervr',
  'cnc-generals-xr': 'com.generalsx.zerohour.xr',
  jkxr: 'com.drbeef.jkxr',
  doom3quest: 'com.drbeef.doom3quest',
  quake3quest: 'com.drbeef.ioquake3quest',
  'mega-man-64-vr': 'com.megaman64recomp.vr',
  'descent3-vr': 'com.descentdevelopers.descent3',
  'crisis-zone-vr': 'org.crisiszone.vr',
  'halo-ce': 'com.halo.decomp.vr',
  'nfsu-vr': 'org.nfsu1.quest',
  'nfsu2-vr': 'org.nfsu2.quest',
  'revolt-vr': 'com.baywilly.rvglquestlab',
  'mgs-vr': 'org.baywilly.mgsvr',
  'wipeout-vr': 'online.portroyale.wipeoutrewritevr',
  'road-rash-vr': 'com.rrjb.vr',
  'harry-potter-vr': 'io.github.hpvr.quest',
  'goldeneye-vr': 'com.gevr.port',
  'wave-race-vr': 'com.waverace64.questvr',
  'xrkart-64': 'com.n64vr.spaghettikart',
  'avp-vr': 'com.bassquake.quest.avpvr',
  sourcevr: 'com.sourcevrport.hl2vr',
  'ut99-quest': 'com.ghwstvr.ut99quest',
  'perfect-dark-vr': 'com.perfectdark.port',
  'simpsons-hit-run-vr': 'com.simpsonsHitAndRun.vr',
  'simpsons-hit-run-diorama-mr': 'com.galateainteractive.simpsonshitrun.mr',
  'cod4-vrports': 'com.cod4.firstmission.xr',
  'paper-mario-online-vr': 'dev.net64.paperboat.debug',
  'ppsspp-vr': 'org.ppsspp.ppssppvr',
  'lsd-vr-beta': 'org.lsdvr.diagnostic',
  'vice-city-vr': 'com.miamivr.quest',
  'gta-sa-vr': 'com.rockstargames.gtasa',
  'rdr1-vr': 'com.rockstargames.rdr',
  'crazy-taxi-vr': 'com.baywilly.crazytaxivr',
  'beef-raider-xr': 'com.drbeef.beefraiderxr',
  'fzero-x-virtuavr': 'dev.gdiffuser.quest',
  'primedgun-2': 'org.primedgun.v2',
  'starship-vr': 'com.starship.vr',
  'crash-bandicoot-vr': 'io.github.matteo842.crashlauncher.runtime',
  'forsaken-vr': 'com.bilko.forsakenvr',
  'forsaken-gameordie': 'net.gameordie.forsakenvr',
  'unreal-gold-gameordie': 'net.gameordie.unrealgoldvr',
  'ut99-gameordie': 'net.gameordie.ut99vr',
  'descent12-vr': 'net.gameordie.descentvr',
  'gothic2-vr': 'com.gothic2vr.quest',
  'gt2-vr': 'io.github.gt2pc.quest',
  'animal-crossing-vr': 'com.liquidazir.animalcrossingquest',
  'magic-carpet-vr': 'technology.master.mc.vr',
  galaxyquest: 'com.galaxy.quest',
  'galaxy-diorama-mr': 'com.galateainteractive.galaxyquest.tabletopmr',
  'sm64-diorama-mr': 'com.galateainteractive.sm64dioramamr',
  'flatout-2-vr': 'io.github.flatout2.quest',
  astroquest: 'com.astrobotquest.vrhost',
  'tiberian-dawn-mr': 'org.tiberiandawn.android',
  'sclerosis-vr': 'com.CreaTeam.Sclerosis',
  wolfsharp: 'net.benmclean.wolf3d',
  'dark-forces-vr': 'com.tfe.game',
  '18-wheeler-vr': 'com.flycast.emulator.wheeler18',
  'xwing-revival-vr': 'com.bilko.xwingrevivalvr',
};

const packageAliases = { quake3quest: ['com.drbeef.ioq3quest'], 'rdr1-vr': ['com.rockstargames.rdr', 'com.netflix.NGP.Kamo'] };

const downloadPatterns = {
  'umbrella-chronicles-vr': /\.(?:iso|wbfs)$/i,
  'ratchet-clank-quest-vr': /(?:ratchet.*clank|sces.?50916|scus.?97199).*\.iso$/i,
  'code-veronica-x-vr': /(?:code.?veronica|slus.?20184).*\.iso$/i,
  'project-honeydew': /pikmin.*\.(?:iso|gcm)$/i,
  'project-honeydew-2': /pikmin.*2.*\.(?:iso|gcm)$/i,
  'mario-party-4-vr': /(?:mario.party.4|gmpe01|gmpp01).*\.(?:iso|rvz|wia|gcz)$/i,
  'mystical-ninja-vr': /(?:mystical.ninja|goemon).*\.(?:z64|n64|v64)$/i,
  'wwf-no-mercy-vr': /(?:wwf.no.mercy|no.mercy).*\.(?:z64|n64|v64)$/i,
  'sin-and-punishment-vr': /sin.and.punishment.*\.(?:z64|n64|v64)$/i,
  'nfl-blitz-2000-vr': /nfl.blitz.2000.*\.(?:z64|n64|v64)$/i,
  'bomberman-hero-vr': /bomberman.hero.*\.(?:z64|n64|v64)$/i,
  wakerquest: /(?:wind.waker|gzlp01).*\.(?:iso|ciso)$/i,
  'sm64-vr': /super mario 64.*\.(z64|n64|v64)$/i,
  'oot-vr': /ocarina of time.*\.(z64|n64|v64)$/i,
  'mm-vr': /majora.?s mask.*\.(z64|n64|v64)$/i,
  xelee: /(?:melee|smash bros).*\.(rvz|iso|gcm|ciso)$/i,
  'twilight-vr': /twilight princess.*\.(iso|gcm|ciso|gcz|rvz|wia|wbfs)$/i,
  'quest-strikers': /(?:mario strikers|super mario strikers).*\.(iso|rvz|wia|gcm|ciso|gcz)$/i,
  'strikers-charged-vr': /(?:mario strikers charged|strikers charged|r4qe01).*\.(iso|rvz|wia)$/i,
  'wii-compiled': /(?:mario kart wii|rmcp01).*\.(iso|wbfs|rvz)$/i,
  'hotd2-dreamcast-vr': /(?:house of the dead 2|hotd2).*\.(chd|cdi)$/i,
  'smash-remix-vr': /(?:smash bros|smash remix).*\.(z64|n64|v64)$/i,
  'wave-race-vr': /wave race.*\.(z64|n64|v64)$/i,
  'goldeneye-vr': /goldeneye.*\.(z64|n64|v64)$/i,
  'xrkart-64': /mario kart 64.*\.(z64|n64|v64)$/i,
  'perfect-dark-vr': /perfect dark.*\.(z64|n64|v64)$/i,
  'primedgun-2': /metroid prime.*\.iso$/i,
  'crash-bandicoot-vr': /crash bandicoot.*\.chd$/i,
  'pokemon-gen1-vr': /pok[eé]mon.*\b(?:red|blue)\b.*\.gb$/i,
  'pokemon-gen1-recomp': /pok[eé]mon.*\b(?:red|blue|yellow)\b.*\.gbc?$/i,
  'mjolnir-vr': /halo.*\.(?:iso|xiso)$/i,
  'opencmr2-vr': /(?:colin.?mcrae|cmr2).*\.zip$/i,
  'gt3-revisited': /(?:gran turismo 3|gt3|scus-97102|pbpx-95503).*\.iso$/i,
  'gt4-revisited': /(?:\bgran[ _.-]*turismo[ _.-]*4\b|\bgt4\b|scus[-_ ]?97328|sces[-_ ]?51719|scps[-_ ]?(?:17001|15055)).*\.(?:iso|chd)$/i,
};

// Some upstream release tags use unrelated build numbering. Leave these neutral
// until the project exposes a reliable installed-to-release version mapping.
const incomparableVersions = new Set(['cod4-vrports', 'paper-mario-online-vr', 'unreal-gold-gameordie', 'ut99-gameordie', 'wii-compiled', 'nfsu2-vr', 'revolt-vr', 'mgs-vr', 'sourcevr', 'hotd2-dreamcast-vr', 'mok-upstream-vr', 'twilight-vr', 'gta-sa-vr', 'gta-sa-diorama-mr', 'rdr1-vr', 'crazy-taxi-vr', 'bioshock-vr']);

async function inspectDevice(adb, serial, games, knownPackages = {}) {
  const result = {};
  const installedText = await adb.run(['-s', serial, 'shell', 'pm', 'list', 'packages', '-3']);
  const installedPackages = new Set(installedText.split(/\r?\n/).map((line) => line.trim().replace(/^package:/, '')));
  const listCache = new Map();
  async function list(directory) {
    if (!listCache.has(directory)) {
      listCache.set(directory, adb.run(['-s', serial, 'shell', 'ls', '-1', directory.includes(' ') ? `'${directory}'` : directory])
        .then((output) => output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))
        .catch(() => []));
    }
    return listCache.get(directory);
  }
  async function hasData(game, versionName) {
    if (game.id === 'lmquest') return (await list(game.data[0].destination)).some(name => /^GLME01\.(?:iso|gcm|ciso|rvz)$/i.test(name));
    if (game.id === 'virtua-racing-vr') return (await list(path.dirname(game.data[0].destination))).some(name => /\.32x$/i.test(name));
    if (game.id === 'stunt-race-fx-vr') return (await list(game.data[0].destination)).some(name => /\.(sfc|smc)$/i.test(name));
    if (game.id === 'nfs5-vr') {
      const [gameFolder, disc] = game.data;
      const entries = await list(gameFolder.destination);
      if (gameFolder.requiredDirectories.every(dir => entries.includes(dir))) return true;
      return (await list(disc.destination)).filter(name => /\.(iso|bin)$/i.test(name)).length === 1;
    }
    if (game.id === 'nms-standalone-vr') return require('./nms-runner').hasNmsData(adb, serial);
    if (game.id === 'l4d2-vr-standalone') {
      return require('./l4d2-runner').hasL4d2Data(adb, serial);
    }
    if (game.id === 'openmohaa-vr') {
      const names = await list(game.data[0].destination);
      return names.includes('autoexec.cfg') && names.some(name => /^pak0\.pk3$/i.test(name));
    }
    if (game.id === 'viisports-resort') {
      // ViiSports Builder only renames DATA.new to DATA after it has transferred the disc.
      const root = '/sdcard/Android/data/org.viisports.quest/files/ViiSportsResort';
      if (!(await list(root)).includes('Config.toml') || !(await list(root + '/DATA/files/EN/Message')).includes('message.carc')) return false;
      const dol = await adb.run(['-s', serial, 'shell', 'sha256sum', root + '/DATA/sys/main.dol'], undefined,
        { timeoutMs: 10000 }).catch(() => '');
      return dol.split(/\s/)[0] === '855e4ffe4f8d69d172c44b05ec3a4ddb89645bebfadca41c98effab69111d448';
    }
    if (game.id === 'midnight-club-3-remix-vr') {
      const { filesDir, hasImportedDisc, discPath } = require('./midnight-club-runner');
      const files = await list(filesDir);
      const library = /^1\.(?:0\.\d+|1\.0)$/.test(versionName) ? 'libmain' : 'libgame';
      return files.includes(library + '.so') && files.includes(library + '.txt')
        && (await hasImportedDisc(adb, serial) || (await list('/sdcard/Download')).includes(path.basename(discPath)));
    }
    if (game.id === 'swe1r-n64-vr') {
      const names = await list(game.data[0].destination);
      return names.some(name => /\.(?:z64|n64|v64)$/i.test(name));
    }
    if (game.id === 'peak-quest-vr') {
      const files = await list('/sdcard/Android/data/io.peakvr.quest/files/maps');
      // PEAK 3.2 ships 208 maps across seven bundles. The builder renames
      // each .part only after its push finishes. Android paths are case-sensitive.
      return files.filter(file => /^Levels\d+-\d+\.assetBundle$/.test(file)).length >= 7;
    }
    if (game.id === 'gta4-quest') return require('./gta4').isInstalled(adb, serial);
    if (game.id === 'fighting-mania-vr') {
      const dir = path.dirname(game.data[0].destination);
      const names = await list(dir);
      if (names.includes('STATUS.txt')) {
        const status = await adb.run(['-s', serial, 'shell', 'cat', dir + '/STATUS.txt']).catch(() => '');
        if (status.includes('All Fighting Mania files are in place.')) return true;
        if (status.includes('Fighting Mania file(s) still missing')) return false;
      }
      return game.data.filter(row => !row.optional).every(row => names.includes(path.basename(row.destination)));
    }
    if (game.id === 'dead-space-vr') {
      const item = game.data[0];
      const files = await list('/sdcard/Android/data/com.ds1vr.xr/files');
      if (!['quest-caps.json', 'engine.env', 'source_mode', 'shadercache'].every(name => files.includes(name))) return false;
      const drive = await list(item.destination);
      return item.requiredDirectories.every(name => drive.includes(name));
    }
    if (game.id === 'slime-rancher-vr') {
      const item = game.data[0];
      const names = await list(item.destination);
      if (!item.requiredEntries.every(name => names.includes(name))
        || !['globalgamemanagers', 'mainData'].some(name => names.includes(name))) return false;
      return (names.includes('Managed') && (await list(item.destination + 'Managed')).includes('Assembly-CSharp.dll'))
        || (names.includes('il2cpp_data') && (await list(item.destination + 'il2cpp_data/Metadata')).includes('global-metadata.dat'));
    }
    if (game.id === 'screamer2-vr') {
      const item = game.data[0];
      for (const folder of item.requiredDirectories) {
        if (!(await list(item.destination + folder)).length) return false;
      }
      return true;
    }
    if (game.id === 'alien-isolation-vr') return (await list('/sdcard/Download/AlienIsolation')).length > 0;
    if (game.id === 'stalker-cop-vr' || game.id === 'mafia-vr' || game.id === 'f3quest') {
      const item = game.data[0];
      const files = [...(item.requiredPaths || [])];
      if (item.requireStalkerVoice) {
        const config = (await list(item.destination)).find(name => name.toLowerCase() === 'fsgame.ltx');
        const voice = (await list(item.destination + 'localization')).find(isStalkerVoice);
        if (!config || !voice) return false;
        files.push(config, 'localization/' + voice);
      } else files.push(...item.requiredEntries);
      // One stat request for the launcher checks, without listing thousands of WAVs.
      const sizes = await adb.run(['-s', serial, 'shell', 'stat', '-c', '%s',
        ...files.map(name => shellQuote(item.destination + name))]).catch(() => '');
      const lines = sizes.trim().split(/\r?\n/);
      return lines.length === files.length && lines.every(size => /^\d+$/.test(size) && Number(size) > 0);
    }
    if (game.id === 'wakerquest' && (await list('/sdcard/Android/data/io.github.wakerquest/files')).includes('GZLP01.iso')) return true;
    if (game.id === 'splatquest') {
      const root = '/sdcard/Android/data/com.cpstest.splatquest/files';
      const staged = await list(`${root}/.install`);
      return !staged.includes('installing') && ['game.json', 'installed.sha256', 'libGambit.so'].every((name) => staged.includes(name))
        && (await list(`${root}/meta`)).includes('meta.xml');
    }
    if (game.id === 'questgp') {
      const discNames = /^GGPE0[12]\.(?:iso|gcm)$/i;
      return (await list('/sdcard/Download')).some((name) => discNames.test(name))
        || (await list('/sdcard/Android/data/io.github.opengp.quest/files/ISO')).some((name) => discNames.test(name));
    }
    if (game.id === 'open-ac') {
      const root = '/sdcard/Android/data/org.openac.app/files/assettocorsa';
      return (await list(`${root}/system/data`)).includes('surfaces.ini')
        && (await list(`${root}/content/sfx`)).includes('common.bank')
        && (await list('/sdcard/Documents/open-ac/cars/abarth500')).length > 0
        && (await list('/sdcard/Documents/open-ac/tracks/magione')).length > 0;
    }
    if (game.id === 'timesplitters-future-perfect-vr') {
      const root = '/sdcard/Android/data/org.tsfp.quest/files';
      if ((await list(root)).some((name) => /\.iso$/i.test(name))) return true;
      const contents = (await list(`${root}/game`)).map((name) => name.toLowerCase());
      return ['default.xbe', 'pak', 'xmv'].every((name) => contents.includes(name));
    }
    if (game.id === 'timesplitters-2-vr') {
      const imported = `/sdcard/Android/data/${packages[game.id]}/files/game-from-image`;
      const stagedFolder = game.data.find((item) => item.id === 'game').destination.replace(/\/$/, '');
      if ((await list(imported)).includes('default.xbe') || (await list(stagedFolder)).includes('default.xbe')) return true;
      for (const folder of ['/sdcard/Download', '/sdcard/roms', '/sdcard/games']) {
        if ((await list(folder)).some((name) => /(?:time[ ._-]*splitters[ ._-]*2|\bts2\b).*\.(?:iso|xiso)$/i.test(name))) return true;
      }
      return false;
    }
    if (game.id === 'borderlands-2-vr-standalone') {
      const item = game.data[0];
      const root = item.destination.replace(/\/$/, '');
      const directories = await list(root);
      const executable = path.join(root, item.requiredPaths[0]);
      return item.requiredDirectories.every((name) => directories.includes(name))
        && (await list(path.dirname(executable))).includes(path.basename(executable))
        && (await list(`${root}/WillowGame/CookedPCConsole`)).length > 0;
    }
    if (game.id === 'redriver-vr-enhanced') {
      const packageId = packages[game.id];
      const privateList = (folder) => adb.run(['-s', serial, 'shell', 'run-as', packageId, 'ls', '-1', folder])
        .then((output) => output.split(/\r?\n/).map((line) => line.trim())).catch(() => []);
      const externalRoot = `/sdcard/Android/data/${packageId}/files`;
      const usesExternalRoot = !(await privateList('files')).includes('config.ini')
        && ((await list(externalRoot)).includes('config.ini')
          || (await list(`${externalRoot}/DRIVER2/LEVELS`)).includes('CHICAGO.LEV'));
      const discs = usesExternalRoot ? await list(`${externalRoot}/install`) : await privateList('files/install');
      return discs.includes('Driver2CD1.bin') && discs.includes('Driver2CD2.bin');
    }
    if (game.id === 'gta-sa-diorama-mr') {
      const files = '/sdcard/Android/data/com.savr.dioramamr/files';
      return (await list('/sdcard/savr/data_main')).length > 0
        && (await list(`${files}/audio`)).length > 0
        && (await list(`${files}/vrhands`)).length > 0;
    }
    if (game.id === 'kingdom-hearts-days-vr') {
      for (const folder of [path.dirname(game.data[0].destination), '/sdcard/Download']) {
        if ((await list(folder)).some((name) => /\.nds$/i.test(name))) return true;
      }
      return false;
    }
    if (game.id === 'quake-vr-unleashed') {
      const id1Path = game.data[0].destination.replace(/\/$/, '');
      const names = await list(id1Path);
      if (!names.includes('pak0.pak')) return false;
      if (!names.includes('pak1.pak')) {
        const bytes = await adb.run(['-s', serial, 'shell', 'stat', '-c', '%s', path.join(id1Path, 'pak0.pak')]).catch(() => '');
        if (!(Number(bytes) >= 100 * 1024 ** 2)) return false;
      }
      const assetsPath = path.join(id1Path, '../quakevr');
      const assets = await list(assetsPath);
      return assets.includes('data_version.txt') && assets.includes('default.cfg')
        && (await list(path.join(assetsPath, 'progs'))).includes('v_spear.mdl');
    }
    if (game.id === '0ad-vr') {
      for (const file of zeroAdRequiredPaths) {
        const remote = path.join(zeroAdRemoteRoot, file);
        if (!(await list(path.dirname(remote))).includes(path.basename(remote))) return false;
      }
      return true;
    }
    if (['gt4-online-vr', 'gt4-spec-ii-vr', 'ridge-racer-v-vr'].includes(game.id)) {
      return (await list(path.dirname(game.data[0].destination))).some((name) => /\.iso$/i.test(name));
    }
    if (game.id === 'jak-and-daxter-vr') {
      const files = await list('/sdcard/Download');
      return game.data.some((item) => files.includes(path.basename(item.destination)));
    }
    if (game.id === 'black-vr') {
      const names = await list(game.data.find((item) => item.kind === 'directory').destination);
      return names.some((name) => /\.iso$/i.test(name))
        || (names.includes('default.xbe') && names.some((name) => !name.includes('.')));
    }
    if (['forza-horizon-vr', 'battlefront-1-2-vr'].includes(game.id)) {
      const item = game.data[0];
      for (const file of item.requiredPaths) {
        const remote = path.join(item.destination, file);
        if (!(await list(path.dirname(remote))).includes(path.basename(remote))) return false;
      }
      return true;
    }
    if (game.id === 'silent-hill-3-quest-vr') {
      const root = '/sdcard/Android/data/dev.sh3quest.vr/files/game/';
      const output = await adb.run(['-s', serial, 'shell', 'find', root, '-type', 'f']).catch(() => '');
      const files = new Set(output.split(/\r?\n/).map((name) => name.trim().replace(/^\.\//, '').replace(root, '')).filter(Boolean));
      return game.data[0].requiredPaths.every((name) => files.has(name));
    }
    if (game.id === 'vib-ribbon-vr') {
      const names = await list('/sdcard/Android/data/io.github.corriedivitt.vibribbonvr/files/disc/');
      return names.some((name) => /\.cue$/i.test(name)) && names.some((name) => /\.bin$/i.test(name));
    }
    if (game.id === 'rage-racer-vr') {
      const names = await list('/sdcard/Android/data/org.rageracer.quest/files/disc/');
      return names.includes('Rage Racer.chd')
        || (names.some((name) => /\.cue$/i.test(name)) && names.some((name) => /\.bin$/i.test(name)));
    }
    if (game.id === 'birdman64-vr') {
      return (await list('/sdcard/Android/data/app.birdman64vr/files/rom/')).some((name) => /\.(?:z64|n64|v64)$/i.test(name));
    }
    if (game.id === 'ace-combat-zero-vr') {
      return (await list('/sdcard/ac0oculus/')).includes('disc.iso')
        && (await list('/sdcard/ac0oculus/gen_zero/')).includes('ps2_image.bin');
    }
    if (game.id === 'bioshock-infinite-vr') {
      for (const root of ['/sdcard/Android/data/com.bsiquest.game/files/game', '/sdcard/BSI/BioShock Infinite']) {
        const names = await list(root);
        if (['Binaries', 'Engine', 'XGame'].every((name) => names.includes(name))
          && (await list(`${root}/Binaries/Win32`)).includes('BioShockInfinite.exe')) return true;
      }
      return false;
    }
    if (game.id === 'liberty-city-vr') {
      const root = '/sdcard/Android/data/com.libertyvr.quest/files/gamedata/variants';
      for (const variant of ['pc', 'xbox']) {
        if ((await list(`${root}/${variant}`)).includes('VARIANT_INFO.txt')) return true;
      }
      return false;
    }
    if (game.id === 'lunacid-vr') return (await list('/sdcard/Android/obb/com.AkumaKira.LunacidVR')).some((name) => /^main\.\d+\.com\.AkumaKira\.LunacidVR\.obb$/i.test(name));
    if (game.id === 'mario64mr') {
      const base = '/sdcard/Android/data/com.lucasmartinic.mario64mr/files';
      const root = await list(base);
      const native = await list(`${base}/native`);
      return root.includes('baserom.us.z64') && (await list(`${base}/sm64/res`)).includes('base.zip')
        && ['libsm64game.so', 'libgoddard.so', 'libsm64.so'].every((name) => native.includes(name));
    }
    if (game.id === 'silent-scope-vr') {
      const imported = await list('/sdcard/Android/data/com.vrlightgunhub.silentscope/files/games/dreamcast');
      return game.data[0].requiredEntries.every((name) => imported.includes(name));
    }
    if (game.id === 'forsaken-gameordie') {
      const base = '/sdcard/Android/data/net.gameordie.forsakenvr/files/data/levels';
      const levels = await list(base);
      return levels.includes('levels.dat') && levels.includes('battle.dat')
        && (await list(`${base}/ship`)).includes('ship.mxv');
    }
    if (game.id === 'unreal-gold-gameordie' || game.id === 'ut99-gameordie') {
      const gold = game.id === 'unreal-gold-gameordie';
      const base = `/sdcard/Android/data/${gold ? 'net.gameordie.unrealgoldvr' : 'net.gameordie.ut99vr'}/files/UT99`;
      const system = await list(`${base}/System`);
      const maps = await list(`${base}/${gold ? 'Unreal/Maps' : 'Maps'}`);
      return ['Core.u', 'Engine.u', gold ? 'UnrealI.u' : 'Botpack.u'].every((name) => system.includes(name))
        && maps.includes(gold ? 'Vortex2.unr' : 'CityIntro.unr');
    }
    if (game.id === 'jurassic-park-arcade-vr') {
      const base = '/sdcard/Android/data/com.jp2015.vr/files';
      const root = await list(base);
      if (root.includes('data.tar')) return false; // The app has not unpacked it yet.
      return (await list(`${base}/game`)).includes('game')
        && (await list(`${base}/libs`)).includes('libPhysXCore.so');
    }
    if (game.id === 'vtmb-resource') {
      const vampire = await list('/sdcard/vtmb/Vampire/');
      const root = await list('/sdcard/vtmb/');
      const scripts = await list('/sdcard/vtmb/Unofficial_Patch/scripts/');
      return vampire.includes('pack000.vpk') && root.includes('pack.json')
        && root.includes('Unofficial_Patch') && scripts.includes('liblist.gam');
    }
    if (game.id === 'max-payne-nightmare-vr') {
      const downloads = await list('/sdcard/Download');
      if (downloads.includes('maxpayne-1.7.apk')
        && downloads.some((name) => /^main\.\d+\.com\.rockstar\.maxpayne\.obb$/i.test(name))) return true;
      const base = '/sdcard/Android/data/com.MPQ.HaveliSkywalker/files';
      const staged = await list(base);
      if (staged.some((name) => /\.apk$/i.test(name))
        && staged.some((name) => /^main\.\d+\.com\.rockstar\.maxpayne\.obb$/i.test(name))) return true;
      for (const directory of [base, `${base}/maxpayne`, `${base}/game`, `${base}/data`]) {
        const files = await list(directory);
        if (files.includes('x_data.ras') && files.some((name) => /^x_level\d+\.ras$/i.test(name))) return true;
      }
      return false;
    }
    if (game.id === 'max-payne-mpvr') {
      const base = '/sdcard/Android/data/io.gitlab.gandork.mpvr/files';
      const staged = await list(base);
      if (staged.some((name) => /\.apk$/i.test(name))
        && staged.some((name) => /^main\.\d+\.com\.rockstar\.maxpayne\.obb$/i.test(name))) return true;
      const imported = await list(`${base}/maxpayne`);
      return imported.includes('x_data.ras') && imported.includes('libMaxPayne.so');
    }
    if (game.id === 'qualyx') {
      const base = '/sdcard/Qualyx/game';
      return (await list(`${base}/hlvr`)).includes('pak01_dir.vpk')
        && (await list(`${base}/core`)).includes('pak01_dir.vpk');
    }
    if (game.id === 'gt3-revisited' || game.id === 'gt4-revisited') {
      return (await list('/sdcard/Download')).some((name) => downloadPatterns[game.id].test(name));
    }
    if (game.id === 'bioshock-vr') {
      const root = await list('/sdcard/BioshockMQ2');
      const release = await list('/sdcard/BioshockMQ2/Builds/Release');
      return root.includes('Content') && release.includes('Bioshock.exe');
    }
    if (game.id === 'pokemon-gen1-vr') {
      const imported = await list('/sdcard/Android/data/com.heurazy.gen1pokemonvr.quest/files/save/pokemon-love2d');
      if (imported.includes('red') || imported.includes('blue')) return true;
    }
    if (game.id === 'xwing-revival-vr') {
      const missions = await list('/sdcard/XWingRevival/Missions/');
      return ['rebel0.def', 'empire0.def'].every((name) => missions.includes(name));
    }
    if (game.id === '18-wheeler-vr') {
      const names = await list('/sdcard/Download/18Wheeler/');
      return names.some((name) => /\.chd$/i.test(name))
        || names.some((name) => /\.gdi$/i.test(name)) && names.some((name) => /\.bin$/i.test(name));
    }
    if (game.id === 'descent12-vr') {
      const root = await list('/sdcard/Android/data/net.gameordie.descentvr/files');
      const d2 = await list('/sdcard/Android/data/net.gameordie.descentvr/files/descent2');
      return root.includes('descent.hog') && root.includes('descent.pig')
        || d2.includes('descent2.hog') && d2.includes('descent2.ham');
    }
    if (game.id === 'gothic2-vr') {
      const root = await list('/sdcard/Android/data/com.gothic2vr.quest/files/Gothic2');
      return root.includes('Data') && root.includes('System');
    }
    if (game.id === 'gt2-vr') {
      for (const mode of ['arcade', 'simulation']) {
        const root = `/sdcard/Android/data/io.github.gt2pc.quest/files/${mode}`;
        if ((await list(root)).includes('disc.raw2352') && (await list(`${root}/assets`)).length) return true;
      }
      return false;
    }
    if (game.id === 'animal-crossing-vr') {
      const privateFiles = await adb.run(['-s', serial, 'shell', 'run-as', 'com.liquidazir.animalcrossingquest', 'ls', '-1', 'files/rom']).catch(() => '');
      return /(?:^|\n)AnimalCrossing\.(?:iso|gcm|ciso)(?:\r?\n|$)/i.test(privateFiles);
    }
    if (game.id === 'magic-carpet-vr') {
      const baked = await list('/sdcard/mgcarpet/baked');
      return baked.includes('vr4all-transfer.complete') && baked.some((name) => name !== 'vr4all-transfer.complete');
    }
    if (game.id === 'fzero-x-virtuavr') {
      const files = await list('/sdcard/Android/data/dev.gdiffuser.quest/files');
      return ['baserom.us.rev0.z64', 'fzerox.o2r', 'gdiffuser.o2r'].every((name) => files.includes(name));
    }
    if (game.id === 'galaxyquest') {
      const files = await list('/sdcard/Android/data/com.galaxy.quest/files/game');
      return files.includes('vr4all-transfer.complete') && files.some((name) => name !== 'vr4all-transfer.complete');
    }
    if (game.id === 'galaxy-diorama-mr') {
      const root = '/sdcard/Android/data/com.galateainteractive.galaxyquest.tabletopmr/files/game';
      const files = await list(root + '/files');
      return (await list(root + '/sys')).includes('fst.bin')
        && ['ObjectData', 'StageData'].every((name) => files.includes(name));
    }
    if (game.id === 'flatout-2-vr') {
      const files = await list('/sdcard/Android/data/io.github.flatout2.quest/files/gamedata');
      return ['FlatOut2.exe', 'd3dx9_30.dll', 'filesystem'].every((name) => files.includes(name))
        && (['data.bfs', 'zoom_platform.bfs'].every((name) => files.includes(name))
          || ['fo2a.bfs', 'fo2b.bfs', 'fo2c.bfs'].every((name) => files.includes(name)));
    }
    if (game.id === 'astroquest') {
      for (const id of ['CUSA12392', 'CUSA12431']) {
        const root = await list(`/data/local/tmp/astro/games/${id}`);
        if (['eboot.bin', 'sce_sys', 'sce_module', 'vr4all-transfer.complete'].every((name) => root.includes(name))) return true;
      }
      return false;
    }
    if (game.id === 'sclerosis-vr') {
      const root = await list('/sdcard/Amnesia The Dark Descent');
      return ['config', 'maps', 'entities'].every((name) => root.includes(name));
    }
    if (game.id === 'beef-raider-xr') {
      const names = await list('/sdcard/BeefraiderXR/');
      return ['Audio', 'FMV', 'DATA'].every((name) => names.includes(name));
    }
    if (game.id === 'descent3-vr') {
      const names = await list('/sdcard/Android/data/com.descentdevelopers.descent3/files/');
      return ['d3.hog', 'missions', 'movies'].every((name) => names.includes(name));
    }
    if (game.id === 'halo-ce') {
      const root = '/sdcard/Android/data/com.halo.decomp.vr/files';
      const active = (await adb.run(['-s', serial, 'shell', 'cat', `${root}/active-data.txt`]).catch(() => '')).trim();
      if (!/^p-[a-f0-9]{32}$/i.test(active)) return false;
      const names = await list(`${root}/game-versions/${active}/maps`);
      return names.includes('ui.map') && names.filter((name) => /\.map$/i.test(name)).length >= 24;
    }
    if (game.id === 'revolt-vr') {
      const names = await list('/sdcard/ReVoltVR/');
      return ['cars', 'gfx', 'levels', 'models', 'strings', 'wavs'].every((name) => names.includes(name));
    }
    if (game.id === 'cod4-vrports') {
      const root = game.data[0].destination;
      return (await list(root + 'main')).includes('iw_00.iwd') && (await list(root + 'zone')).length > 0;
    }
    if (game.id === 'simpsons-hit-run-vr' || game.id === 'simpsons-hit-run-diorama-mr') {
      const root = '/sdcard/SimpsonsHitRun/';
      const names = await list(root);
      if (!game.data[0].requiredEntries.every((name) => names.includes(name))) return false;
      if (!['ambience.rcf', 'carsound.rcf', 'music00.rcf', 'scripts.rcf', 'soundfx.rcf', 'art', 'scripts', 'movies']
        .every((name) => names.includes(name))) return false;
      const [art, scripts, movies] = await Promise.all(['art', 'scripts', 'movies'].map((name) => list(`${root}${name}`)));
      return art.some((name) => /\.p3d$/i.test(name))
        && scripts.includes('missions') && scripts.some((name) => /\.mfk$/i.test(name))
        && movies.some((name) => /\.rmv$/i.test(name));
    }
    if (game.id === 'cnc-generals-xr') {
      const zeroHour = await list('/sdcard/Download/GeneralsZH/');
      if (!zeroHour.includes('INIZH.big')) return false;
      const base = await list('/sdcard/Download/GeneralsBase/');
      return ['Terrain.big', 'Textures.big', 'W3D.big'].every((name) => zeroHour.includes(name) || base.includes(name));
    }
    if (game.id === 'goldeneye-vr') {
      const imported = await list('/sdcard/Android/data/com.gevr.port/files/data');
      if (imported.includes('ge.z64')) return true;
    }
    if (game.id === 'avp-vr') {
      const names = await list('/sdcard/Android/data/com.bassquake.quest.avpvr/files');
      return ['avp_rifs', 'fastfile', 'language.txt'].every((name) => names.includes(name));
    }
    if (game.id === 'sourcevr') {
      const names = await list('/sdcard/SourceVRPort/common');
      return names.includes('hl2') && names.includes('platform')
        || ['portal2', 'update', 'portal2_platform'].every((entry) => names.includes(entry));
    }
    if (game.id === 'unreal-gold-vr') {
      const names = await list('/sdcard/SurrealEngine');
      return ['System', 'Maps', 'Textures', 'Sounds', 'Music', 'Help'].every((name) => names.includes(name));
    }
    if (game.id === 'ut99-quest') {
      const names = await list('/sdcard/Android/data/com.ghwstvr.ut99quest/files/UT99');
      return ['System', 'Maps', 'Textures', 'Sounds', 'Music'].every((entry) => names.includes(entry));
    }
    if (game.id === 'wipeout-vr') {
      const names = await list('/sdcard/Android/data/online.portroyale.wipeoutrewritevr/files/wipeout');
      return names.includes('common') && names.includes('textures') && names.some((name) => /^track\d+/i.test(name));
    }
    if (game.id === 'road-rash-vr') return (await list('/sdcard/Android/data/com.rrjb.vr/files')).includes('disc.bin');
    if (game.id === 'harry-potter-vr') {
      const scenes = await list('/sdcard/Android/data/io.github.hpvr.quest/files/HP/Cache/Scenes');
      const audio = await list('/sdcard/Android/data/io.github.hpvr.quest/files/HP/Cache/Audio');
      return scenes.some((name) => /^map-\d+\.hpvc$/i.test(name)) && audio.length > 0;
    }
    if (game.id === 'hotd-vr') return (await list('/sdcard/Android/data/io.port0r.houseofthedead/files/roms')).includes('hotd.zip') || (await list('/sdcard/Download')).includes('hotd.zip');
    if (game.id === 'time-crisis-vr') {
      const imported = await list('/sdcard/Android/data/io.port0r.timecrisis/files/roms');
      const waiting = await list('/sdcard/Download');
      return ['timecris.zip', 'namcoc71.zip'].every((name) => imported.includes(name) || waiting.includes(name));
    }
    if (game.id === 'time-crisis-2-vr') {
      const imported = await list('/sdcard/Android/data/io.port0r.timecrisis2/files/roms');
      return imported.includes('timecrs2.zip') || (await list('/sdcard/Download')).includes('timecrs2.zip');
    }
    if (game.id === 'perfect-dark-vr') return (await list('/sdcard/Android/data/com.perfectdark.port/files/data')).some((name) => /^pd\..*\.z64$/i.test(name));
    if (game.id === 'vice-city-vr') {
      const names = await list('/sdcard/Android/data/com.miamivr.quest/files/gamedata');
      return ['data', 'models', 'TEXT'].every((name) => names.includes(name));
    }
    if (game.id === 'mgs-vr') {
      const discs = await list('/sdcard/MGSVR/roms/en');
      return discs.filter((entry) => /\.bin$/i.test(entry)).length >= 2
        && discs.filter((entry) => /\.cue$/i.test(entry)).length >= 2;
    }
    if (game.id === 'mega-man-64-vr') {
      const names = await list('/sdcard/Android/data/com.megaman64recomp.vr/files');
      return names.includes('MegaMan64.us.rev1.z64') || names.includes('megaman.n64.us.1.0.z64');
    }
    if (game.id === 'nfsu-vr' || game.id === 'nfsu2-vr') {
      const packageId = game.id === 'nfsu-vr' ? 'org.nfsu1.quest' : 'org.nfsu2.quest';
      const privateText = await adb.run(['-s', serial, 'shell', 'run-as', packageId, 'ls', '-1', 'files/game']).catch(() => '');
      const privateFiles = new Set(privateText.split(/\r?\n/).map((name) => name.trim()).filter(Boolean));
      if (game.id === 'nfsu-vr' && ['default.xbe', 'CARS', 'FRONTEND', 'GLOBAL', 'TRACKS'].every((name) => privateFiles.has(name))) return true;
      if (game.id === 'nfsu2-vr' && ['default.xbe', 'NFSUNDER'].every((name) => privateFiles.has(name))) return true;
      const folder = game.id === 'nfsu-vr' ? '/sdcard/Android/data/org.nfsu1.quest/files/game' : '/sdcard/Android/data/org.nfsu2.quest/files/game';
      return (await list(folder)).length > 0;
    }
    if (game.id === 'jkxr') {
      const outcast = await list('/sdcard/JKXR/JK2/base');
      const academy = await list('/sdcard/JKXR/JK3/base');
      return outcast.includes('assets0.pk3') || academy.includes('assets0.pk3');
    }
    if (game.id === 'virtua-tennis-3-vr') {
      const root = await list('/sdcard/VirtuaTennis3/');
      if (!['vt3_Lindbergh', 'shader', 'lib'].every((name) => root.includes(name))) return false;
      return (await list('/sdcard/VirtuaTennis3/vt3_Lindbergh/')).includes('vt3_Lindbergh_HD')
        && (await list('/sdcard/VirtuaTennis3/lib/')).includes('libCg.so');
    }
    if (!game.data.length) return true; // No external files are managed by VR4ALL for this app.
    for (const item of game.data.filter((entry) => !entry.optional)) {
      if (item.kind === 'directory') {
        const names = await list(item.destination);
        if (!names.length || [...(item.requiredEntries || []), ...(item.requiredDirectories || [])].some((name) => !names.includes(name))) return false;
      } else if (item.destination.endsWith('/')) {
        const names = await list(item.destination);
        if (!names.some((name) => downloadPatterns[game.id]?.test(name)
          || (item.extensions || []).some((extension) => name.toLowerCase() === `vr4all-${game.id}-${item.id}${extension}`.toLowerCase()))) return false;
      } else {
        const separator = item.destination.lastIndexOf('/');
        const names = await list(item.destination.slice(0, separator));
        if (!names.includes(item.destination.slice(separator + 1))) return false;
      }
    }
    return true;
  }
  for (const game of games) {
    // A host without its separate VR client cannot launch the port.
    if (game.id === 'balatro-vr' && !installedPackages.has('io.github.balaurent.balatroinvr')) continue;
    const packageId = [...(packageAliases[game.id] || []), packages[game.id], knownPackages[game.id]]
      .find((candidate) => candidate && installedPackages.has(candidate));
    if (!packageId) continue;
    const dump = await adb.run(['-s', serial, 'shell', 'dumpsys', 'package', packageId]).catch(() => '');
    const versionName = dump.match(/\bversionName=([^\s]+)/)?.[1] || null;
    result[game.id] = { packageId, versionName, dataReady: await hasData(game, versionName), versionComparable: !incomparableVersions.has(game.id) };
  }
  return result;
}

module.exports = { inspectDevice, packages };
