const { quakeUnleashedApkSource, quakeUnleashedRemoteRoot } = require('./quake-unleashed-data');

const decemberPorts = [
  {
    id: 'kingdom-hearts-days-vr', title: 'Kingdom Hearts 358/2 Days VR', gameName: 'Kingdom Hearts 358/2 Days',
    series: 'brodan100105', category: 'Nintendo DS', color: '#b784bd',
    description: 'Experimental native Quest port with panoramic and first-person play, including motion-controlled Keyblade combat.',
    projectUrl: 'https://github.com/brodan100105/KH-365-2-VR',
    source: { repo: 'brodan100105/KH-365-2-VR', releasePattern: '\\bexperimental$', assetPattern: '^KH-Days-VR-experimental\\.apk$' },
    verifyApkHash: true,
    fileAccessPackage: 'com.khdays.vr', fileAccessByUid: true,
    data: [{
      id: 'rom', label: 'Owned European Kingdom Hearts 358/2 Days cartridge ROM', kind: 'file', extensions: ['.nds'],
      ndsCode: 'YKGP', destination: '/sdcard/KHDaysVR/Kingdom-Hearts-358-2-Days.nds',
      note: 'Use your own European cartridge dump (game code YKGP). The port reads the ROM from the KHDaysVR folder.',
    }],
    guidance: 'The creator playtested on Quest 3 and also lists Quest 3S, Pro and 2 in the setup guide. The November 9 preview reports story testing through Day 119.',
    afterInstall: 'Open KH Days VR from Unknown Sources. If prompted, allow All files access and return to the app. The game starts when it finds the ROM.',
  },
  {
    id: 'quake-vr-unleashed', variantOf: 'quakequest', portLabel: 'Unleashed', title: 'Quake VR: Unleashed', gameName: 'Quake',
    series: 'Vittorio Romeo', category: 'PC', color: '#ad7957',
    description: 'Experimental standalone Quest edition of the OpenXR Quake port with room-scale movement and VR weapon handling.',
    projectUrl: 'https://github.com/vittorioromeo/quakevr/releases',
    source: quakeUnleashedApkSource, verifyApkHash: true,
    data: [{
      id: 'game', label: 'Owned Quake id1 folder', kind: 'directory', destination: `${quakeUnleashedRemoteRoot}/id1/`,
      requiredEntries: ['pak0.pak'], copyExtensions: ['.pak'], lowercaseCopy: true,
      note: 'Choose id1 from the full original Quake (PAK0.PAK and PAK1.PAK) or the 2021 rerelease (the large pak0.pak in rerelease/id1).',
    }],
    guidance: 'VR4ALL downloads the creator’s Quest APK and matching mod data. Allow room on this computer and on the Quest for temporary copies. This setup covers the base campaign. For expansions, soundtrack or enhanced textures, use the creator’s Setup. If you have Quest beta 1 or 2, back up saves and settings before uninstalling that early build once.',
    afterInstall: 'Open Quake VR: UNLEASHED from Unknown Sources and complete VR calibration.',
  },
];

const decemberPortFacets = {
  'kingdom-hearts-days-vr': ['Nintendo DS', 'Action RPG'],
  'quake-vr-unleashed': ['PC', 'Shooter'],
};

module.exports = { decemberPorts, decemberPortFacets };
