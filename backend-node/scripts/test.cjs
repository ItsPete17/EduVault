const { spawnSync } = require('node:child_process');
const reference = ['test/adoption.integration.spec.ts','test/differential.integration.spec.ts','test/password-compatibility.spec.ts'];
const args = process.argv.slice(2), mode = args[0] === '--reference' || args[0] === '--all' ? args.shift() : '--node';
const selection = mode === '--reference' ? ['--runTestsByPath',...reference]
  : mode === '--all' ? [] : ['--testPathIgnorePatterns',reference.map(file => file.replaceAll('.','\\.')).join('|')];
// Production/runtime regression tests use Node only. Python is deliberately
// isolated to the optional historical compatibility/adoption comparison suite.
const result = spawnSync(process.execPath,['--experimental-vm-modules','node_modules/jest/bin/jest.js','--runInBand',...selection,...args],
  { stdio: 'inherit',windowsHide: true });
process.exitCode = result.status ?? 1;
