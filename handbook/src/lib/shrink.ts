/** 휴대폰 사진은 10MB가 넘기도 한다. 서버가 한 번에 받는 크기를 넘지 않게 브라우저에서 먼저 줄인다. */
export async function shrink(file: File) {
  if (file.size <= 1_000_000 && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close();
    const small = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
    return small ? new File([small], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; } // 열 수 없는 사진은 서버가 까닭을 알려 준다
}
