// Compile decorator metadata before running Nest. Supervise direct children;
// Node --watch would add a grandchild that Windows termination could orphan.
const { spawn, spawnSync } = require('node:child_process');
const { resolve } = require('node:path');
const compilerPath = resolve('node_modules/typescript/bin/tsc');
const built = spawnSync(process.execPath,[compilerPath,'-p','tsconfig.build.json'],{ stdio: 'inherit',windowsHide: true });
if (built.status !== 0) process.exit(built.status ?? 1);
let stopping = false, server, restarting = Promise.resolve();
const owned = new Set();
const publish = message => { if (process.send && process.connected) process.send(message); };
function track(child,kind) {
  owned.add(child); publish({ type: 'eduvault:dev-child',kind,pid: child.pid });
  child.once('exit',() => owned.delete(child));
  child.once('error',() => { process.exitCode = 1; void stop(); });
  return child;
}
function terminate(child,graceful) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(resolveExit => {
    const timer = setTimeout(() => child.kill(),5000);
    child.once('exit',() => { clearTimeout(timer); resolveExit(); });
    if (graceful && child.connected) child.send({ type: 'eduvault:shutdown' },error => { if (error) child.kill(); });
    else child.kill();
  });
}
function startServer() {
  if (stopping) return;
  const child = track(spawn(process.execPath,['dist/main.js'],{ stdio: ['inherit','inherit','inherit','ipc'],windowsHide: true }),'server');
  server = child;
  child.on('message',message => { if (message?.type === 'eduvault:ready') publish({ type: 'eduvault:dev-ready',pid: child.pid }); });
  child.once('exit',code => { if (!stopping && child === server) { process.exitCode = code ?? 1; void stop(); } });
}
function restart() {
  restarting = restarting.then(async () => {
    if (stopping) return;
    const previous = server; server = undefined;
    await terminate(previous,true); startServer();
  }).catch(() => { process.exitCode = 1; void stop(); });
}
async function stop() {
  if (stopping) return; stopping = true;
  await Promise.all([...owned].map(child => terminate(child,child === server)));
  if (process.connected) process.disconnect();
}
startServer();
const compiler = track(spawn(process.execPath,[compilerPath,'-p','tsconfig.build.json','--watch','--preserveWatchOutput','--pretty','false'],
  { stdio: ['ignore','pipe','inherit'],windowsHide: true }),'compiler');
let buffered = '', initialCompilation = true;
compiler.stdout.on('data',chunk => {
  process.stdout.write(chunk); buffered += chunk.toString();
  const lines = buffered.split(/\r?\n/); buffered = lines.pop().slice(-4096);
  for (const line of lines) if (/Found 0 errors\. Watching for file changes\./.test(line)) {
    if (initialCompilation) initialCompilation = false; else restart();
  }
});
compiler.once('exit',code => { if (!stopping) { process.exitCode = code ?? 1; void stop(); } });
process.on('SIGINT',() => void stop()); process.on('SIGTERM',() => void stop());
process.on('message',message => { if (message?.type === 'eduvault:shutdown') void stop(); });
process.on('disconnect',() => void stop());
process.on('exit',() => { for (const child of owned) child.kill(); });
