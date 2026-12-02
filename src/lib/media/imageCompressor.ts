export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
  maxBytes?: number;
}

export interface CompressedImageResult {
  file: File;
  blob: Blob;
  mimeType: string;
  extension: "webp" | "jpg";
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

const IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "bmp",
  "avif",
  "heic",
  "heif",
]);

/**
 * Calcula las dimensiones objetivo manteniendo proporción sin escalar hacia arriba.
 */
export function calculateTargetDimensions(
  width: number,
  height: number,
  maxDimension = 1280
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 0, height: 0 };
  }
  if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
    return { width: Math.round(width), height: Math.round(height) };
  }

  const longestSide = Math.max(width, height);
  if (longestSide <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }

  const ratio = maxDimension / longestSide;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

function isImageFile(file: File): boolean {
  if (file.type && file.type.startsWith("image/")) {
    return true;
  }
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  return IMAGE_EXTENSIONS.has(ext);
}

interface DecodedImage {
  width: number;
  height: number;
  drawToCanvas: (ctx: CanvasRenderingContext2D, targetWidth: number, targetHeight: number) => void;
  cleanup: () => void;
}

async function decodeImageFile(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      } catch {
        bitmap = await createImageBitmap(file);
      }
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToCanvas: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback a HTMLImageElement cuando createImageBitmap falla en ciertos formatos/navegadores
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo decodificar la imagen seleccionada."));
      el.src = objectUrl;
    });

    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      drawToCanvas: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function encodeCanvasWithFallback(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<{ blob: Blob; mimeType: string; extension: "webp" | "jpg" }> {
  const webpBlob = await canvasToBlob(canvas, "image/webp", quality);
  if (webpBlob && webpBlob.type === "image/webp") {
    return { blob: webpBlob, mimeType: "image/webp", extension: "webp" };
  }

  const jpegBlob = await canvasToBlob(canvas, "image/jpeg", quality);
  if (!jpegBlob) {
    throw new Error("No se pudo generar el archivo comprimido de la fotografía.");
  }
  return { blob: jpegBlob, mimeType: "image/jpeg", extension: "jpg" };
}

function renderAndEncode(
  decoded: DecodedImage,
  maxDimension: number,
  quality: number
): Promise<{ blob: Blob; mimeType: string; extension: "webp" | "jpg"; width: number; height: number }> {
  const target = calculateTargetDimensions(decoded.width, decoded.height, maxDimension);
  if (target.width <= 0 || target.height <= 0) {
    throw new Error("La imagen no tiene dimensiones válidas.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("El navegador no soporta compresión en canvas 2D.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  decoded.drawToCanvas(ctx, target.width, target.height);

  return encodeCanvasWithFallback(canvas, quality).then((encoded) => ({
    ...encoded,
    width: target.width,
    height: target.height,
  }));
}

/**
 * Comprime y redimensiona una foto de inspección en cliente antes de subirla a Storage.
 * Objetivo: WebP (fallback JPEG) máx. 1280px, ~90–180 KB y límite duro < 950 KB.
 */
export async function compressInspectionImage(
  file: File,
  options: CompressImageOptions = {}
): Promise<CompressedImageResult> {
  if (!file || !isImageFile(file)) {
    throw new Error("Selecciona un archivo de imagen válido (JPG, PNG o WebP).");
  }

  const maxDimension = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.75;
  const maxBytes = options.maxBytes ?? 950_000;

  const decoded = await decodeImageFile(file);
  try {
    let encoded = await renderAndEncode(decoded, maxDimension, quality);

    if (encoded.blob.size > maxBytes) {
      encoded = await renderAndEncode(
        decoded,
        Math.min(maxDimension, 1024),
        Math.min(quality, 0.55)
      );
    }

    const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_") || "inspeccion";
    const compressedFile = new File([encoded.blob], `${baseName}.${encoded.extension}`, {
      type: encoded.mimeType,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      blob: encoded.blob,
      mimeType: encoded.mimeType,
      extension: encoded.extension,
      width: encoded.width,
      height: encoded.height,
      originalBytes: file.size,
      compressedBytes: encoded.blob.size,
    };
  } finally {
    decoded.cleanup();
  }
}
