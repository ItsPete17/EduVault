const { spawnSync } = require('node:child_process');
const adoption = 'test/adoption.integration.spec.ts';
const args = process.argv.slice(2), mode = args[0] === '--adoption' ? args.shift() : '--node';
const selection = mode === '--adoption' ? ['--runTestsByPath',adoption]
  : ['--testPathIgnorePatterns',adoption.replaceAll('.','\\.')];
// Both the normal suite and explicit existing-database adoption suite are Node-only.
const result = spawnSync(process.execPath,['--experimental-vm-modules','node_modules/jest/bin/jest.js','--runInBand',...selection,...args],
  { stdio: 'inherit',windowsHide: true });
process.exitCode = result.status ?? 1;
