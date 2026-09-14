import { Injectable, Module, Global, OnModuleInit } from '@nestjs/common';
import { access, mkdir, open, realpath, rename, stat, unlink, FileHandle } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { Configuration } from '../config/settings';
import { ApiError } from '../common/errors';

@Injectable()
export class PrivateStorage implements OnModuleInit {
  readonly root: string;
  private canonicalRoot = '';
  constructor(configuration: Configuration) { this.root = configuration.value.storagePath; }
  async onModuleInit(): Promise<void> { await mkdir(this.root, { recursive: true, mode: 0o700 }); this.canonicalRoot = await realpath(this.root); }
  private inside(path: string): boolean { const part = relative(this.canonicalRoot, path); return Boolean(part) && part !== '..' && !part.startsWith('..' + sep) && !isAbsolute(part); }
  async path(key: string): Promise<string> {
    if (!key || isAbsolute(key) || /^[A-Za-z]:/.test(key) || key.includes('\0')) throw new ApiError(500, 'Private storage could not complete the attachment operation.');
    const candidate = resolve(this.canonicalRoot, key);
    if (!this.inside(candidate)) throw new ApiError(500, 'Private storage could not complete the attachment operation.');
    let existing = candidate;
    for (;;) {
      try {
        const actual = await realpath(existing);
        if (actual !== this.canonicalRoot && !this.inside(actual)) throw new ApiError(500, 'Private storage could not complete the attachment operation.');
        return candidate;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        existing = dirname(existing);
      }
    }
  }
  async stage(source: Readable, maximum: number): Promise<{ key: string; size: number }> {
    const key = `.staging/${randomUUID().replaceAll('-', '')}.upload`;
    const destination = await this.path(key);
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
    let handle: FileHandle | undefined;
    let size = 0;
    let exceeded = false;
    try {
      handle = await open(destination, 'wx', 0o600);
      for await (const raw of source) {
        const chunk = raw as Buffer;
        size += chunk.length;
        // Drain the bounded multipart file stream after overflow so Busboy can
        // finish the request. Throwing inside for-await destroys that stream
        // prematurely and can leave its enclosing parser waiting forever.
        if (size > maximum) { exceeded = true; continue; }
        let offset = 0;
        while (offset < chunk.length) {
          const written = await handle.write(chunk, offset, chunk.length - offset);
          if (!written.bytesWritten) throw new Error('Private write made no progress');
          offset += written.bytesWritten;
        }
      }
      if (exceeded) throw new ApiError(413, 'File exceeds the configured upload limit.');
      return { key, size };
    } catch (error) {
      if (handle) { await handle.close(); handle = undefined; }
      await this.delete(key);
      throw error;
    } finally { if (handle) await handle.close(); }
  }
  async open(key: string): Promise<FileHandle> { return open(await this.path(key), 'r'); }
  async size(key: string): Promise<number> { return (await stat(await this.path(key))).size; }
  async promote(source: string, destination: string): Promise<void> {
    const from = await this.path(source), to = await this.path(destination);
    await mkdir(dirname(to), { recursive: true, mode: 0o700 });
    // Destination names are fresh server UUIDs; caller never controls overwrite targets.
    await rename(from, to);
  }
  async quarantine(key: string): Promise<string | null> {
    const target = `.trash/${randomUUID().replaceAll('-', '')}.deleted`;
    try { await this.promote(key, target); return target; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
  }
  async restore(quarantined: string, destination: string): Promise<void> { await this.promote(quarantined, destination); }
  async delete(key: string): Promise<void> {
    try { await unlink(await this.path(key)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  async ready(): Promise<boolean> {
    try { await access(this.root, constants.R_OK | constants.W_OK); return true; }
    catch { return false; }
  }
}
@Global()
@Module({ providers: [PrivateStorage], exports: [PrivateStorage] })
export class StorageModule {}
