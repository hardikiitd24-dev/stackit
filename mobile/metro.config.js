// Ship OCR's worker, core and English data (renamed .bin) as plain app files.
const { getDefaultConfig } = require('expo/metro-config')
const config = getDefaultConfig(__dirname)
config.resolver.assetExts.push('bin')
module.exports = config
