import { api } from './apiClient';

/** Uploads one picture and returns its address. On failure the reason is shown as a toast and it throws. */
export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const { url } = await api<{ url: string }>('/api/upload', { body: form });
  return url;
}

/** Uploads several pictures in order; `onEach` gets every address as it arrives, so a retry does not send them again. */
export async function uploadImages(files: File[], onEach: (url: string, file: File) => void) {
  for (const file of files) onEach(await uploadImage(file), file);
}
