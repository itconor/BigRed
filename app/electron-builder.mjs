// STAGE is a folder made by stage.mjs. OUT is where the installers go; keep it out of iCloud.
import fs from 'node:fs';

export default {
  appId: 'io.github.itconor.bigred', productName: 'Big Red', copyright: 'MIT licence',
  directories: { output: process.env.OUT, buildResources: 'build' },
  files: ['main.js', 'preload.cjs', 'package.json'],
  // Two lines because the first quietly skips node_modules.
  extraResources: [{ from: `${process.env.STAGE}/game`, to: 'game', filter: ['**/*'] }, { from: `${process.env.STAGE}/game/node_modules`, to: 'game/node_modules', filter: ['**/*'] }],
  afterPack: ({ appOutDir, packager, electronPlatformName: os }) => {
    const game = os === 'darwin' ? `${appOutDir}/${packager.appInfo.productFilename}.app/Contents/Resources/game` : `${appOutDir}/resources/game`;
    const count = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length, want = count(`${process.env.STAGE}/game`), got = count(game);
    if (want !== got) throw new Error(`The app has ${got} of the game's ${want} files`);
  },
  electronLanguages: ['en', 'en-GB', 'en-US'],
  publish: null,
  mac: { category: 'public.app-category.trivia-games', target: ['dir'], x64ArchFiles: '**/game/**', hardenedRuntime: true, gatekeeperAssess: false,
    signIgnore: ['/Resources/game/(?!.*(\\.node|\\.dylib|/ffmpeg)$)'],   // only programs need signing, not every sound file
    notarize: false, entitlements: 'build/entitlements.plist', entitlementsInherit: 'build/entitlements.plist',
    extendInfo: { NSLocalNetworkUsageDescription: 'Phones on your Wi-Fi join the quiz through this computer.' } },
  win: { target: ['nsis'], artifactName: 'Big-Red-${version}-Windows-Setup.${ext}' },
  // One question from Windows at install time, so there's no firewall question in the middle of a party.
  nsis: { oneClick: false, perMachine: true, allowElevation: true, allowToChangeInstallationDirectory: false, include: 'build/firewall.nsh', deleteAppDataOnUninstall: false, createDesktopShortcut: 'always' },
};
