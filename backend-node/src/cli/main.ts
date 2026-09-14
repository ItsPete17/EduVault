import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createInterface, emitKeypressEvents } from 'node:readline';
import { parseArgs, ParseArgsOptionsConfig } from 'node:util';
import { ApiError } from '../common/errors';
import { MaintenanceModule, MaintenanceService } from './maintenance.service';

async function visibleInput(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) throw new Error('Interactive input required');
  const input = createInterface({ input: process.stdin,output: process.stdout });
  try { return await new Promise(resolve => input.question(prompt,resolve)); } finally { input.close(); }
}
async function hiddenInput(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) throw new Error('Interactive password input required');
  process.stdout.write(prompt); emitKeypressEvents(process.stdin); process.stdin.setRawMode(true); process.stdin.resume();
  try {
    return await new Promise<string>((resolve,reject) => {
      let value = '';
      const finish = (error?: Error) => { process.stdin.removeListener('keypress',keypress); if (error) reject(error); else resolve(value); };
      const keypress = (text: string | undefined,key: { name?: string; ctrl?: boolean }) => {
        if (key.ctrl && key.name === 'c') { finish(new Error('Cancelled')); return; }
        if (key.name === 'return' || key.name === 'enter') { finish(); return; }
        if (key.name === 'backspace') { value = [...value].slice(0,-1).join(''); return; }
        // Terminal control bytes are never password input.
        // oxlint-disable-next-line no-control-regex
        if (text && !key.ctrl && !/[\x00-\x1f\x7f]/.test(text)) { if (value.length+text.length > 512) finish(new Error('Input limit')); else value += text; }
      };
      process.stdin.on('keypress',keypress);
    });
  } finally { process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); }
}
async function stdinPasswords(): Promise<[string,string]> {
  let value = '';
  for await (const chunk of process.stdin) { value += String(chunk); if (Buffer.byteLength(value) > 4096) throw new Error('Input limit'); }
  const lines = value.replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n');
  if (lines.length !== 2) throw new Error('Password and confirmation required on separate stdin lines');
  return lines as [string,string];
}
async function main() {
  const [command,...args] = process.argv.slice(2);
  if (!command || command === '--help') {
    console.log('EduVault CLI: create-admin | create-lecturer | seed-catalog | purge-identity [--apply] [--retention-days 7] | approve-development --resource-id ID --admin-email EMAIL');
    console.log('Account creation accepts --full-name and --email. Passwords are hidden interactive input, or two lines through --password-stdin. Never pass a password as a command argument.');
    return;
  }
  const account = ['create-admin','create-lecturer'].includes(command);
  if (!account && !['seed-catalog','purge-identity','approve-development'].includes(command)) throw new Error('Unknown command');
  const options: ParseArgsOptionsConfig = account ? { 'full-name': { type: 'string' as const },email: { type: 'string' as const },'password-stdin': { type: 'boolean' as const } }
    : command === 'purge-identity' ? { apply: { type: 'boolean' as const },'retention-days': { type: 'string' as const } }
    : command === 'approve-development' ? { 'resource-id': { type: 'string' as const },'admin-email': { type: 'string' as const } } : {};
  const { values } = parseArgs({ args,options,strict: true });
  let data: { full_name: string; email: string; password: string } | undefined;
  if (account) {
    const full_name = String(values['full-name'] ?? await visibleInput('Full name: ')), email = String(values.email ?? await visibleInput('Email: '));
    const [password,confirmation] = values['password-stdin'] ? await stdinPasswords() : [await hiddenInput('Password: '),await hiddenInput('Confirm password: ')];
    if (password !== confirmation) throw new Error('Passwords do not match');
    data = { full_name,email,password };
  }
  const app = await NestFactory.createApplicationContext(MaintenanceModule,{ logger: false,abortOnError: false });
  try {
    const service = app.get(MaintenanceService);
    const result = account ? await service.createAccount(command === 'create-admin' ? 'admin' : 'lecturer',data!)
      : command === 'seed-catalog' ? await service.seedCatalog()
      : command === 'purge-identity' ? { mode: values.apply ? 'applied' : 'dry_run',...await service.purgeIdentity(Boolean(values.apply),Number(values['retention-days'] ?? 7)) }
      : await service.approveDevelopment(Number(values['resource-id']),String(values['admin-email'] ?? ''));
    console.log(JSON.stringify(result));
  } finally { await app.close(); }
}
if (require.main === module) main().catch(error => {
  console.error(error instanceof ApiError ? (error.getResponse() as { detail: unknown }).detail : 'Command failed: check input, configuration and migrations. Sensitive details suppressed.');
  process.exitCode = 1;
});
