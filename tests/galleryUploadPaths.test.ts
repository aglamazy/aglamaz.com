import assert from 'node:assert/strict';
import type { Auth } from 'firebase/auth';
import type { FirebaseStorage, StorageReference } from 'firebase/storage';

import { ImageStore, setImageStoreDependenciesForTesting } from '../src/store/ImageStore';

type UploadedPath = string;

const uploadedPaths: UploadedPath[] = [];

function installStorageFake() {
  uploadedPaths.length = 0;
  setImageStoreDependenciesForTesting({
    initFirebase: () => undefined,
    ensureFirebaseSignedIn: async () => undefined,
    auth: () => ({ currentUser: { uid: 'member-1' } }) as Auth,
    getStorage: () => ({}) as FirebaseStorage,
    ref: (_storage, path) => ({ fullPath: path }) as StorageReference,
    uploadBytes: async (storageRef) => {
      uploadedPaths.push(storageRef.fullPath);
    },
    getDownloadURL: async (storageRef) => `https://example.test/${storageRef.fullPath}`,
  });
}

async function testVideosUseDifferentPathsAtTheSameMillisecond() {
  installStorageFake();
  const originalNow = Date.now;
  Date.now = () => 1700000000000;
  try {
    await ImageStore.uploadGalleryVideo({ type: 'video/mp4', size: 1 } as File);
    await ImageStore.uploadGalleryVideo({ type: 'video/mp4', size: 2 } as File);
  } finally {
    Date.now = originalNow;
  }

  assert.equal(uploadedPaths.length, 2);
  assert.notEqual(uploadedPaths[0], uploadedPaths[1], 'videos at the same timestamp need distinct storage paths');
  assert.ok(uploadedPaths.every((path) => path.startsWith('gallery/member-1/')));
}

async function testPhotosUseDifferentPathsAtTheSameMillisecond() {
  installStorageFake();
  const originalNow = Date.now;
  const originalResize = ImageStore.resizeToWebp;
  Date.now = () => 1700000000000;
  ImageStore.resizeToWebp = async () => new Blob(['photo'], { type: 'image/webp' });
  try {
    await ImageStore.uploadGalleryPhoto({} as File);
    await ImageStore.uploadGalleryPhoto({} as File);
  } finally {
    Date.now = originalNow;
    ImageStore.resizeToWebp = originalResize;
  }

  assert.equal(uploadedPaths.length, 2);
  assert.notEqual(uploadedPaths[0], uploadedPaths[1], 'photos at the same timestamp need distinct storage paths');
  assert.ok(uploadedPaths.every((path) => path.startsWith('gallery/member-1/')));
}

async function main() {
  await testVideosUseDifferentPathsAtTheSameMillisecond();
  await testPhotosUseDifferentPathsAtTheSameMillisecond();
  console.log('gallery upload path tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
