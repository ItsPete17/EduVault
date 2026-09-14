import { spawn, ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { isolated } from './support/context';

test('development launcher starts compiled Nest and stops its exact server/compiler children', () => isolated(async () => {
  const reservation = createServer();
  await new Promise<void>(resolve => reservation.listen(0,'127.0.0.1',resolve));
  const address = reservation.address(); if (!address || typeof address === 'string') throw new Error('Test port unavailable');
  await new Promise<void>(resolve => reservation.close(() => resolve()));
  const child: ChildProcess = spawn(process.execPath,['scripts/dev.cjs'],{ env: { ...process.env,HOST: '127.0.0.1',PORT: String(address.port) },windowsHide: true,stdio: ['ignore','ignore','ignore','ipc'] });
  const owned = new Set<number>();
  const exited = new Promise<void>(resolve => child.once('exit',() => resolve()));
  try {
    await new Promise<void>((resolve,reject) => {
      const timer = setTimeout(() => reject(new Error('Development startup deadline exceeded')),45000);
      child.on('message',(message: { type?: string; pid?: number }) => {
        if (message.type === 'eduvault:dev-child' && Number.isInteger(message.pid)) owned.add(message.pid!);
        if (message.type === 'eduvault:dev-ready') { clearTimeout(timer); resolve(); }
      });
      child.once('error',() => { clearTimeout(timer); reject(new Error('Development launcher failed')); });
      child.once('exit',() => { clearTimeout(timer); reject(new Error('Development launcher exited before readiness')); });
    });
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/ready`,{ signal: AbortSignal.timeout(5000) });
    expect(response.status).toBe(200); await response.body?.cancel();
    expect(owned.size).toBe(2);
    child.send({ type: 'eduvault:shutdown' });
    await Promise.race([exited,new Promise<never>((_,reject) => { const timer = setTimeout(() => reject(new Error('Development shutdown deadline exceeded')),12000); void exited.then(() => clearTimeout(timer)); })]);
    for (const pid of owned) expect(() => process.kill(pid,0)).toThrow();
  } finally {
    // Only PIDs returned by this invocation's private IPC channel are eligible.
    if (child.exitCode === null && child.signalCode === null) child.kill();
    for (const pid of owned) { try { process.kill(pid); } catch { /* Already exited. */ } }
    await exited;
  }
}),90000);
