import imageCompression from 'browser-image-compression';

export interface CompressedImageResult {
  file: File;
  originalSizeKB: number;
  compressedSizeKB: number;
  previewUrl: string;
}

/**
 * Compresses camera/phone photos client-side before upload per Blueprint FR-DOC-001:
 * Capping resolution to <= 1600px and target size ~350 KB.
 */
export async function compressSitePhoto(file: File): Promise<CompressedImageResult> {
  // If not an image (e.g. PDF or DOCX), return as-is
  if (!file.type.startsWith('image/')) {
    return {
      file,
      originalSizeKB: Math.round(file.size / 1024),
      compressedSizeKB: Math.round(file.size / 1024),
      previewUrl: '',
    };
  }

  const options = {
    maxSizeMB: 0.35, // ~350 KB
    maxWidthOrHeight: 1600, // <= 1600px width/height
    useWebWorker: true,
    fileType: 'image/jpeg',
  };

  try {
    const compressedBlob = await imageCompression(file, options);
    const compressedFile = new File([compressedBlob], file.name.replace(/\.[^/.]+$/, '.jpg'), {
      type: 'image/jpeg',
    });

    return {
      file: compressedFile,
      originalSizeKB: Math.round(file.size / 1024),
      compressedSizeKB: Math.round(compressedFile.size / 1024),
      previewUrl: URL.createObjectURL(compressedFile),
    };
  } catch (err) {
    console.warn('Client-side photo compression failed; using original file:', err);
    return {
      file,
      originalSizeKB: Math.round(file.size / 1024),
      compressedSizeKB: Math.round(file.size / 1024),
      previewUrl: URL.createObjectURL(file),
    };
  }
}
