import { initFirebase, auth, ensureFirebaseSignedIn } from '@/firebase/client';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type { Auth } from 'firebase/auth';
import type { FirebaseStorage, StorageReference, UploadMetadata } from 'firebase/storage';
import { ensureDecodableImage } from '@/utils/heicConvert';

type ImageStoreDependencies = {
  initFirebase: () => void;
  auth: () => Auth;
  ensureFirebaseSignedIn: () => Promise<void>;
  getStorage: () => FirebaseStorage;
  ref: (storage: FirebaseStorage, path: string) => StorageReference;
  uploadBytes: (storageRef: StorageReference, data: Blob | Uint8Array | ArrayBuffer, metadata?: UploadMetadata) => Promise<unknown>;
  getDownloadURL: (storageRef: StorageReference) => Promise<string>;
};

const defaultImageStoreDependencies: ImageStoreDependencies = {
  initFirebase,
  auth,
  ensureFirebaseSignedIn,
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
};

let imageStoreDependencies = defaultImageStoreDependencies;

/** Test-only dependency seam for exercising the real gallery upload methods without Firebase. */
export function setImageStoreDependenciesForTesting(dependencies: ImageStoreDependencies): void {
  imageStoreDependencies = dependencies;
}

export class ImageStore {
  /**
   * Resize and convert image to WebP format
   */
  static async resizeToWebp(file: File, maxWidth = 1600, quality = 0.9): Promise<Blob> {
    file = await ensureDecodableImage(file);
    const img = document.createElement('img');
    img.decoding = 'async';
    img.src = URL.createObjectURL(file);
    await img.decode();
    const ratio = img.width > 0 ? Math.min(1, maxWidth / img.width) : 1;
    const w = Math.round(img.width * ratio);
    const h = Math.round(img.height * ratio);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unsupported');
    ctx.drawImage(img, 0, 0, w, h);
    const blob: Blob = await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/webp', quality)
    );
    URL.revokeObjectURL(img.src);
    return blob;
  }

  /**
   * Crop image to specified dimensions
   */
  static cropImage(
    img: HTMLImageElement,
    containerWidth: number,
    containerHeight: number,
    offsetY: number
  ): Promise<File> {
    return new Promise((resolve, reject) => {
      const scale = img.naturalWidth / containerWidth;
      const canvas = document.createElement('canvas');
      canvas.width = containerWidth;
      canvas.height = containerHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context not available'));
        return;
      }

      ctx.drawImage(
        img,
        0,
        offsetY * scale,
        containerWidth * scale,
        containerHeight * scale,
        0,
        0,
        canvas.width,
        canvas.height
      );

      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Failed to create blob'));
          return;
        }
        const fileName = 'cropped.jpg';
        const croppedFile = new File([blob], fileName, { type: 'image/jpeg' });
        resolve(croppedFile);
      }, 'image/jpeg');
    });
  }

  /**
   * Upload image to Firebase Storage
   */
  static async uploadImage(file: File, path: string): Promise<string> {
    imageStoreDependencies.initFirebase();
    await imageStoreDependencies.ensureFirebaseSignedIn();

    const currentUser = imageStoreDependencies.auth().currentUser;
    if (!currentUser) {
      throw new Error('Not signed in to Firebase');
    }

    const storage = imageStoreDependencies.getStorage();
    const storageRef = imageStoreDependencies.ref(storage, `${path}/${currentUser.uid}/${Date.now()}_${file.name}`);

    await imageStoreDependencies.uploadBytes(storageRef, file, {
      cacheControl: 'public, max-age=31536000, immutable',
    });

    return await imageStoreDependencies.getDownloadURL(storageRef);
  }

  /**
   * Upload anniversary event image
   */
  static async uploadAnniversaryImage(file: File): Promise<string> {
    return this.uploadImage(file, 'anniversaries');
  }

  private static readonly MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50 MB

  /**
   * Upload a video file to Firebase Storage (no conversion/resizing)
   */
  static async uploadGalleryVideo(file: File): Promise<string> {
    if (!file.type.startsWith('video/')) {
      throw new Error('File is not a video');
    }
    if (file.size > this.MAX_VIDEO_SIZE) {
      throw new Error(`Video exceeds 50 MB limit (${(file.size / 1024 / 1024).toFixed(1)} MB)`);
    }

    imageStoreDependencies.initFirebase();
    await imageStoreDependencies.ensureFirebaseSignedIn();

    const currentUser = imageStoreDependencies.auth().currentUser;
    if (!currentUser) {
      throw new Error('Not signed in to Firebase');
    }

    const fileName = `${Date.now()}-${crypto.randomUUID()}.mp4`;
    const storage = imageStoreDependencies.getStorage();
    const storageRef = imageStoreDependencies.ref(storage, `gallery/${currentUser.uid}/${fileName}`);

    await imageStoreDependencies.uploadBytes(storageRef, file, {
      contentType: 'video/mp4',
      cacheControl: 'public, max-age=31536000, immutable',
    });

    return await imageStoreDependencies.getDownloadURL(storageRef);
  }

  /**
   * Upload gallery photo (resize to WebP first)
   */
  static async uploadGalleryPhoto(file: File, maxWidth = 1600, quality = 0.9): Promise<string> {
    imageStoreDependencies.initFirebase();
    await imageStoreDependencies.ensureFirebaseSignedIn();

    const currentUser = imageStoreDependencies.auth().currentUser;
    if (!currentUser) {
      throw new Error('Not signed in to Firebase');
    }

    const blob = await this.resizeToWebp(file, maxWidth, quality);
    const fileName = `${Date.now()}-${crypto.randomUUID()}.webp`;
    const storage = imageStoreDependencies.getStorage();
    const storageRef = imageStoreDependencies.ref(storage, `gallery/${currentUser.uid}/${fileName}`);

    await imageStoreDependencies.uploadBytes(storageRef, blob, {
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable',
    });

    return await imageStoreDependencies.getDownloadURL(storageRef);
  }
}
