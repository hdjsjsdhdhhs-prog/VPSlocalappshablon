import { describe, expect, it } from 'vitest';
import { IMAGE_SETTINGS, type ImageKind } from '@/config/images';
import { compressionOptions, compressionWorkerUrl } from './media';

const KINDS: ImageKind[] = ['product', 'cover', 'logo', 'category', 'broadcast'];

describe('compressionWorkerUrl', () => {
  it('is an absolute address of our own origin (importScripts in a blob: worker cannot resolve a relative one)', () => {
    const url = new URL(compressionWorkerUrl());
    expect(url.origin).toBe(location.origin);
    expect(url.pathname).toContain('browser-image-compression');
  });
});

describe('compressionOptions', () => {
  it.each(KINDS)('%s: sizes and quality come from IMAGE_SETTINGS, the worker script from the given address', (kind) => {
    const opts = compressionOptions(kind, 'https://app.example/assets/worker.js');
    expect(opts).toMatchObject({
      maxSizeMB: IMAGE_SETTINGS[kind].maxSizeMB,
      maxWidthOrHeight: IMAGE_SETTINGS[kind].maxWidthOrHeight,
      initialQuality: IMAGE_SETTINGS[kind].quality,
      useWebWorker: true,
      libURL: 'https://app.example/assets/worker.js',
    });
  });

  it('JPEG for a broadcast photo, WebP for everything else', () => {
    expect(compressionOptions('broadcast', 'x').fileType).toBe('image/jpeg');
    for (const kind of KINDS.filter((k) => k !== 'broadcast')) expect(compressionOptions(kind, 'x').fileType).toBe('image/webp');
  });
});
