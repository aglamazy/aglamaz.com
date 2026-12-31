// FamCircle mobile POC S8: the app bundles ../src/shared (the web's platform-neutral core) and
// ../public/locales (the web's own labels) and ../src/constants (its list of languages),
// and resolves every package from mobile/node_modules only, never the web's root node_modules.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, '..', 'src', 'shared');
const localesRoot = path.resolve(projectRoot, '..', 'public', 'locales');
const constantsRoot = path.resolve(projectRoot, '..', 'src', 'constants');

const config = getDefaultConfig(projectRoot);
config.watchFolders = [sharedRoot, localesRoot, constantsRoot];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
