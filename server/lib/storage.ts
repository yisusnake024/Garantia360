import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Storage } from '@google-cloud/storage';
import { env } from '../config/env.ts';

export interface StoredObjectResult {
  provider: 'GCS' | 'LOCAL_PRIVATE';
  storageKey: string;
  sizeBytes: number;
  checksumSha256: string;
}

export interface PrivateStorageService {
  putPrivateObject(params: {
    folder: string;
    originalFileName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredObjectResult>;
  getSignedReadUrl(storageKey: string, ttlSeconds?: number): Promise<string>;
  readPrivateObject(storageKey: string): Promise<Buffer>;
  deletePrivateObject(storageKey: string): Promise<void>;
}

function sanitizeFileName(fileName: string): string {
  const base = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 100) || 'documento';
}

function sanitizeFolder(folder: string): string {
  return folder
    .split('/')
    .map((segment) => segment.replace(/[^a-zA-Z0-9_-]/g, ''))
    .filter(Boolean)
    .join('/');
}

class GcsPrivateStorageAdapter implements PrivateStorageService {
  private readonly storage = new Storage();
  private readonly bucketName: string;

  constructor(bucketName: string) {
    this.bucketName = bucketName;
  }

  async putPrivateObject({
    folder,
    originalFileName,
    mimeType,
    buffer,
  }: {
    folder: string;
    originalFileName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredObjectResult> {
    const safeFolder = sanitizeFolder(folder);
    const safeName = sanitizeFileName(originalFileName);
    const uniqueId = crypto.randomUUID();
    const storageKey = `${safeFolder}/${uniqueId}-${safeName}`;
    const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    const bucket = this.storage.bucket(this.bucketName);
    const file = bucket.file(storageKey);

    await file.save(buffer, {
      resumable: false,
      contentType: mimeType,
      metadata: {
        cacheControl: 'private, max-age=0, no-store',
        metadata: { checksumSha256 },
      },
    });

    return {
      provider: 'GCS',
      storageKey,
      sizeBytes: buffer.byteLength,
      checksumSha256,
    };
  }

  async getSignedReadUrl(storageKey: string, ttlSeconds = 300): Promise<string> {
    const file = this.storage.bucket(this.bucketName).file(storageKey);
    const [url] = await file.getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + ttlSeconds * 1000,
    });
    return url;
  }

  async readPrivateObject(storageKey: string): Promise<Buffer> {
    const [contents] = await this.storage.bucket(this.bucketName).file(storageKey).download();
    return contents;
  }

  async deletePrivateObject(storageKey: string): Promise<void> {
    await this.storage.bucket(this.bucketName).file(storageKey).delete({ ignoreNotFound: true });
  }
}

class LocalPrivateStorageAdapter implements PrivateStorageService {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(process.cwd(), baseDir);
  }

  private resolveSafePath(storageKey: string): string {
    const cleanKey = storageKey.replace(/^\/+/, '');
    const resolved = path.resolve(this.baseDir, cleanKey);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error('Ruta de almacenamiento fuera del directorio autorizado.');
    }
    return resolved;
  }

  async putPrivateObject({
    folder,
    originalFileName,
    buffer,
  }: {
    folder: string;
    originalFileName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredObjectResult> {
    const safeFolder = sanitizeFolder(folder);
    const safeName = sanitizeFileName(originalFileName);
    const uniqueId = crypto.randomUUID();
    const storageKey = `${safeFolder}/${uniqueId}-${safeName}`;
    const targetPath = this.resolveSafePath(storageKey);
    const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buffer);

    return {
      provider: 'LOCAL_PRIVATE',
      storageKey,
      sizeBytes: buffer.byteLength,
      checksumSha256,
    };
  }

  async getSignedReadUrl(storageKey: string): Promise<string> {
    // En desarrollo local el backend transmite el archivo tras validar permisos por API REST
    return `/api/v1/documents/stream?key=${encodeURIComponent(storageKey)}`;
  }

  async readPrivateObject(storageKey: string): Promise<Buffer> {
    const targetPath = this.resolveSafePath(storageKey);
    return fs.readFile(targetPath);
  }

  async deletePrivateObject(storageKey: string): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    await fs.rm(targetPath, { force: true });
  }
}

export const privateStorage: PrivateStorageService = env.GCS_BUCKET_NAME
  ? new GcsPrivateStorageAdapter(env.GCS_BUCKET_NAME)
  : new LocalPrivateStorageAdapter(env.PRIVATE_STORAGE_DIR);
