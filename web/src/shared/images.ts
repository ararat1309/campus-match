export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export async function validateImage(file: File) {
  if (!IMAGE_TYPES.includes(file.type))
    throw new Error("Выбери фото в JPEG, PNG или WebP.");
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Каждое фото должно быть не больше 5 МБ.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Не удалось открыть фото. Попробуй другой файл.");
  });
  const tooLarge = bitmap.width * bitmap.height > 24000000;
  bitmap.close();
  if (tooLarge)
    throw new Error(
      "Фото слишком большое. Выбери изображение до 24 мегапикселей.",
    );
}
