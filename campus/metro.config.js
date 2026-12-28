const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.resolver.blockList = [
  /[/\\]android[/\\]app[/\\]build[/\\].*/,
  /[/\\]android[/\\]\.gradle[/\\].*/,
  /[/\\]ios[/\\]build[/\\].*/,
  /[/\\]dist-web[/\\].*/,
  /[/\\]\.cxx[/\\].*/,
];

module.exports = config;
