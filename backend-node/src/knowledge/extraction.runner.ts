import { Injectable } from '@nestjs/common';
import { ChildProcess, spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { z } from 'zod';
import { Configuration } from '../config/settings';
import { ExtractionResult } from './extraction';

@Injectable()
export class ExtractionRunner {
  private active = 0;
  constructor(private readonly configuration: Configuration) {}
  async run(path: string, extension: string): Promise<ExtractionResult> {
    if (this.active >= 2) throw new Error('Extraction capacity unavailable');
    this.active++;
    const settings = this.configuration.value;
    const workerPath = existsSync(join(__dirname,'extraction.worker.js')) ? join(__dirname,'extraction.worker.js') : resolve(__dirname,'../../dist/knowledge/extraction.worker.js');
    const root = resolve(dirname(workerPath),'../..');
    const limits = { pages: settings.knowledgeMaxPages, chars: settings.knowledgeMaxChars, chunks: settings.knowledgeMaxChunks,
      chunkChars: settings.knowledgeChunkChars, maximumBytes: settings.knowledgeMaxFileMb*1048576 };
    let worker: ChildProcess | undefined, monitor: ChildProcess | undefined;
    let timer: NodeJS.Timeout | undefined, poll: NodeJS.Timeout | undefined;
    try {
      if (!existsSync(workerPath)) throw new Error('Compiled extraction worker is required');
      const cleanEnvironment: NodeJS.ProcessEnv = {};
      for (const key of ['SystemRoot','WINDIR','PATH','TEMP','TMP']) if (process.env[key]) cleanEnvironment[key] = process.env[key];
      worker = spawn(process.execPath,['--permission','--allow-addons','--disallow-code-generation-from-strings',
          `--max-old-space-size=${Math.max(64,Math.floor(settings.knowledgeWorkerMemoryMb*.6))}`,'--max-semi-space-size=8',
          `--allow-fs-read=${dirname(workerPath)}`,`--allow-fs-read=${join(root,'node_modules')}`,`--allow-fs-read=${join(root,'package.json')}`,`--allow-fs-read=${path}`,workerPath],
        { windowsHide: true, env: cleanEnvironment, stdio: ['ignore','ignore','ignore','ipc'] });
      const child = worker;
      return await new Promise<ExtractionResult>((resolveResult,reject) => {
        let done = false, started = false, probing = false;
        const fail = () => { if (!done) { done = true; reject(new Error('Text extraction unavailable or safety limit exceeded')); } };
        const memory = (bytes: number) => {
          if (done) return;
          if (!Number.isFinite(bytes) || bytes <= 0 || bytes > settings.knowledgeWorkerMemoryMb*1048576) { fail(); return; }
          // Wait for the external RSS monitor before starting untrusted parsing.
          if (!started) { started = true; child.send({ path,extension,limits }, error => { if (error) fail(); }); }
        };
        timer = setTimeout(fail,settings.knowledgeTimeoutSeconds*1000);
        child.on('error',fail); child.on('exit',() => { if (!done) fail(); });
        child.on('message',(value: unknown) => {
          if (done) return;
          const schema = z.object({ ok: z.literal(true), result: z.object({ contentHash: z.string().regex(/^[a-f0-9]{64}$/),
            chunks: z.array(z.object({ locator: z.string().max(100),text: z.string().max(limits.chunkChars*2) })).max(limits.chunks) }) });
          const parsed = schema.safeParse(value);
          if (!parsed.success) { fail(); return; }
          done = true; resolveResult(parsed.data.result);
        });
        if (process.platform === 'win32') {
          const command = `while ($true) { $phaseProcess = Get-Process -Id ${child.pid} -ErrorAction SilentlyContinue; if ($null -eq $phaseProcess) { break }; [Console]::Out.WriteLine($phaseProcess.WorkingSet64); [Console]::Out.Flush(); Start-Sleep -Milliseconds 100 }`;
          monitor = spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',command],{ windowsHide: true, env: cleanEnvironment, stdio: ['ignore','pipe','ignore'] });
          let pending = '';
          monitor.stdout!.on('data',(data: Buffer) => {
            pending += data.toString('ascii');
            if (pending.length > 4096) { fail(); return; }
            const lines = pending.split(/\r?\n/); pending = lines.pop()!;
            for (const line of lines) if (line.trim()) memory(Number(line.trim()));
          });
          monitor.on('error',fail); monitor.on('exit',() => { if (!done) fail(); });
        } else {
          const probe = () => {
            if (done || probing) return;
            probing = true;
            monitor = spawn('ps',['-o','rss=','-p',String(child.pid)],{ env: cleanEnvironment, stdio: ['ignore','pipe','ignore'] });
            let output = '';
            monitor.stdout!.on('data',(data: Buffer) => { output += data.toString('ascii'); if (output.length > 100) fail(); });
            monitor.on('error',fail);
            monitor.on('exit',code => { probing = false; if (!done) { if (code !== 0) fail(); else memory(Number(output.trim())*1024); } });
          };
          poll = setInterval(probe,100); probe();
        }
      });
    } finally {
      if (timer) clearTimeout(timer); if (poll) clearInterval(poll);
      if (monitor && monitor.exitCode === null && monitor.signalCode === null) monitor.kill();
      if (worker && worker.exitCode === null && worker.signalCode === null) {
        const child = worker;
        await new Promise<void>(resolveExit => {
          const deadline = setTimeout(resolveExit,2000);
          child.once('exit',() => { clearTimeout(deadline); resolveExit(); });
          child.kill();
        });
      }
      this.active--;
    }
  }
}
