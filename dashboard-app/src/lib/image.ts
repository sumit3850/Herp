/* Client-side photo shrinking before upload: longest side at most 1600 px, WebP (JPEG where the
 * browser can't encode WebP), about 300 KB. Drawing on a canvas also drops EXIF, so GPS and camera
 * details in a reviewer's original never reach the public bucket. */

const toBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, type, q));

async function decode(file: File): Promise<{ src: CanvasImageSource; w: number; h: number; close: () => void }> {
  try {
    const b = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { src: b, w: b.width, h: b.height, close: () => b.close() };
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error(`${file.name}: not a photo this browser can read (use JPG, PNG or WebP).`); }
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  }
}

export interface Shrunk { file: File; width: number; height: number; before: number }

export async function shrinkPhoto(file: File, maxSide = 1600, targetBytes = 300_000): Promise<Shrunk> {
  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|heic|heif|gif|avif)$/i.test(file.name)) throw new Error(`${file.name}: only photos can be added here.`);
  const im = await decode(file);
  try {
    let side = maxSide, best: Blob | null = null, w = 0, h = 0;
    for (let pass = 0; pass < 3 && (!best || best.size > targetBytes * 1.2); pass++, side = Math.round(side * 0.8)) {
      const k = Math.min(1, side / Math.max(im.w, im.h));
      w = Math.max(1, Math.round(im.w * k)); h = Math.max(1, Math.round(im.h * k));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("This browser cannot resize photos.");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(im.src, 0, 0, w, h);
      const probe = await toBlob(c, "image/webp", 0.82);
      const type = probe?.type === "image/webp" ? "image/webp" : "image/jpeg";
      for (const q of [0.82, 0.74, 0.66, 0.58]) {
        const b = q === 0.82 && type === "image/webp" ? probe : await toBlob(c, type, q);
        if (b) best = b;
        if (b && b.size <= targetBytes) break;
      }
      if (k === 1) break;   // already small: shrinking the side further would only lose detail
    }
    if (!best) throw new Error(`${file.name}: could not be converted.`);
    const ext = best.type === "image/webp" ? "webp" : "jpg";
    const base = file.name.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-").slice(0, 60) || "photo";
    return { file: new File([best], `${base}.${ext}`, { type: best.type }), width: w, height: h, before: file.size };
  } finally { im.close(); }
}

export const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
