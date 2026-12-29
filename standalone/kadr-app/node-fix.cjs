// Electron running as plain Node.js: tell argument parsers (yargs in wrangler) to treat it like node.
try { process.defaultApp = true; } catch {}
