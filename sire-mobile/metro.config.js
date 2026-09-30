const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// Un solo worker evita agotar memoria al ejecutar servidor, POS y Expo en la laptop.
config.maxWorkers = 1;
module.exports = config;
