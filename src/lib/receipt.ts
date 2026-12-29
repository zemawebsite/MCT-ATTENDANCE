/**
 * Client-Side Receipt Hashing (SHA-256) & Image Compression
 * - Computes SHA-256 of the raw uploaded file bytes so duplicate/forwarded receipt files
 *   are detected accurately across students.
 * - Compresses high-res phone screenshots onto a canvas (max 1100px, JPEG 0.76) so uploads
 *   succeed quickly even on weak campus mobile networks.
 */

export interface PreparedReceiptFile {
  fileHash: string;
  dataUrl: string;
  mimeType: string;
  fileName: string;
  originalBytes: number;
  compressedBytes: number;
}

async function sha256HexFromBuffer(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-style 64-bit hash if subtle crypto unavailable on non-HTTPS localhost
  const bytes = new Uint8Array(buffer);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < bytes.length; i++) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    bytes.length.toString(16).padStart(8, '0')
  );
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read receipt file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported receipt image format.'));
    img.src = src;
  });
}

export async function prepareReceiptForUpload(file: File): Promise<PreparedReceiptFile> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|heic)$/i.test(file.name);

  if (!isPdf && !isImage) {
    throw new Error('Please upload a bank receipt screenshot (JPG, PNG, WebP) or PDF file.');
  }

  const rawBuffer = await file.arrayBuffer();
  const fileHash = await sha256HexFromBuffer(rawBuffer);

  if (isPdf) {
    if (file.size > 950 * 1024) {
      throw new Error('PDF receipt is over 950 KB. Please upload a screenshot of the receipt or a smaller PDF.');
    }
    const dataUrl = await readFileAsDataUrl(file);
    return {
      fileHash,
      dataUrl,
      mimeType: 'application/pdf',
      fileName: file.name || 'receipt.pdf',
      originalBytes: file.size,
      compressedBytes: file.size,
    };
  }

  // Compress image via HTML5 Canvas (max 1100px longest edge, crisp readable text)
  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const maxEdge = 1100;
  let targetW = img.naturalWidth || img.width;
  let targetH = img.naturalHeight || img.height;

  if (targetW > maxEdge || targetH > maxEdge) {
    if (targetW >= targetH) {
      targetH = Math.round((targetH * maxEdge) / targetW);
      targetW = maxEdge;
    } else {
      targetW = Math.round((targetW * maxEdge) / targetH);
      targetH = maxEdge;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to process receipt image on this browser.');
  }

  // White base fill so transparent PNG bank receipts remain high-contrast in JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  let compressedDataUrl = canvas.toDataURL('image/jpeg', 0.76);
  if (compressedDataUrl.length > 1400000) {
    compressedDataUrl = canvas.toDataURL('image/jpeg', 0.58);
  }

  const approxBytes = Math.round((compressedDataUrl.length * 3) / 4);
  return {
    fileHash,
    dataUrl: compressedDataUrl,
    mimeType: 'image/jpeg',
    fileName: (file.name || 'receipt').replace(/\.[^.]+$/, '') + '.jpg',
    originalBytes: file.size,
    compressedBytes: approxBytes,
  };
}

export function formatNaira(amount: number): string {
  return '₦' + Number(amount || 0).toLocaleString('en-NG');
}
