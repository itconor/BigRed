// STAGE is a folder made by stage.mjs. OUT is where the installers go; keep it out of iCloud.
export default {
  appId: 'io.github.itconor.bigred', productName: 'Big Red', copyright: 'MIT licence',
  directories: { output: process.env.OUT, buildResources: 'build' },
  files: ['main.js', 'preload.cjs', 'package.json'],
  extraResources: [{ from: `${process.env.STAGE}/game`, to: 'game', filter: ['**/*'] }],
  electronLanguages: ['en', 'en-GB', 'en-US'],
  publish: null,
  mac: { category: 'public.app-category.trivia-games', target: ['dir'], hardenedRuntime: true, gatekeeperAssess: false, notarize: false, entitlements: 'build/entitlements.plist', entitlementsInherit: 'build/entitlements.plist',
    extendInfo: { NSLocalNetworkUsageDescription: 'Phones on your Wi-Fi join the quiz through this computer.' } },
  win: { target: ['nsis'], artifactName: 'Big-Red-${version}-Windows-Setup.${ext}' },
  // One question from Windows at install time, so there's no firewall question in the middle of a party.
  nsis: { oneClick: false, perMachine: true, allowElevation: true, allowToChangeInstallationDirectory: false, include: 'build/firewall.nsh', deleteAppDataOnUninstall: false, createDesktopShortcut: 'always' },
};
