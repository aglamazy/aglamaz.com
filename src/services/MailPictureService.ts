import { getStorage } from 'firebase-admin/storage';
import sharp from 'sharp';
import { initAdmin } from '@/firebase/admin';

/** A picture a mail may show: the 400x400 preview, by its own lasting address, with its own size. */
export interface MailPictureFile {
  url: string;
  width: number;
  height: number;
}

export interface StoredFile {
  exists(): Promise<[boolean]>;
  getMetadata(): Promise<[{ metadata?: Record<string, unknown> | null }, ...unknown[]]>;
  download(): Promise<[Buffer]>;
}

const STORAGE_HOST = 'firebasestorage.googleapis.com';
const PREVIEW_SIZE = '400x400';
/** What the mail format takes; mail programs do not all show WebP. */
const MAIL_FORMATS = ['png', 'jpeg'];
/** The mail library refuses the whole mail for a picture outside these. */
const MIN_SIDE = 16;
const MAX_SIDE = 4000;

function openInBucket(bucketName: string, path: string): StoredFile {
  initAdmin();
  return getStorage().bucket(bucketName).file(path) as unknown as StoredFile;
}

/** The path of a file in our own bucket, or null for every other address. */
function ownStoragePath(address: string, bucketName: string): string | null {
  try {
    const url = new URL(address);
    const prefix = `/v0/b/${bucketName}/o/`;
    if (url.protocol !== 'https:' || url.host !== STORAGE_HOST || !url.pathname.startsWith(prefix)) return null;
    return decodeURIComponent(url.pathname.slice(prefix.length)) || null;
  } catch {
    return null;
  }
}

/**
 * Finds the picture a mail may show for a stored image. Null means: leave the picture out.
 * Never the original, never a signed address that ends (famcircle#229, Do 2).
 */
export class MailPictureService {
  constructor(private readonly open: (bucketName: string, path: string) => StoredFile = openInBucket) {}

  async find(originalUrl: string): Promise<MailPictureFile | null> {
    const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
    if (!bucketName) {
      console.error('[mail] picture left out: NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is not set');
      return null;
    }
    const path = ownStoragePath(originalUrl, bucketName);
    const dot = path?.lastIndexOf('.') ?? -1;
    if (!path || dot === -1) return null;
    const previewPath = `${path.slice(0, dot)}_${PREVIEW_SIZE}${path.slice(dot)}`;

    try {
      const file = this.open(bucketName, previewPath);
      const [exists] = await file.exists();
      if (!exists) return null;
      const [[stored], [bytes]] = await Promise.all([file.getMetadata(), file.download()]);
      const tokens = stored.metadata?.firebaseStorageDownloadTokens;
      const token = typeof tokens === 'string' ? tokens.split(',')[0] : '';
      if (!token) return null;
      // Read from the bytes: the stored size is the original's, and the stored type is only a claim.
      const { format, width, height } = await sharp(bytes).metadata();
      if (!format || !MAIL_FORMATS.includes(format) || !width || !height) return null;
      if (Math.min(width, height) < MIN_SIDE || Math.max(width, height) > MAX_SIDE) return null;
      return {
        url: `https://${STORAGE_HOST}/v0/b/${bucketName}/o/${encodeURIComponent(previewPath)}?alt=media&token=${encodeURIComponent(token)}`,
        width,
        height,
      };
    } catch (error) {
      console.error(`[mail] picture left out: ${error instanceof Error ? error.name : 'UnknownError'}`);
      return null;
    }
  }
}

export const mailPictureService = new MailPictureService();
