import type { ImageUploadTarget } from '@mm/contracts';

/**
 * PUTs a file straight to storage from the browser, reporting progress (fetch can't report upload
 * progress). Used for product photos and import files.
 */
export function putFile(
  target: Pick<ImageUploadTarget, 'uploadUrl' | 'method' | 'headers'>,
  file: Blob,
  onProgress: (ratio: number) => void,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(target.method, target.uploadUrl);
    for (const [name, value] of Object.entries(target.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`));
    xhr.onerror = () => reject(new Error('network'));
    xhr.send(file);
  });
}
