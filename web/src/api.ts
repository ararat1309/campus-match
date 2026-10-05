let session = "";
export function setSession(value: string) {
  session = value;
}
export function hasSession() {
  return Boolean(session);
}
export async function request(
  path: string,
  method = "GET",
  body?: unknown,
  file?: File,
) {
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers: {
      "Content-Type": file ? file.type : "application/json",
      ...(session ? { Authorization: `Bearer ${session}` } : {}),
    },
    ...(file ? { body: file } : body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: "Сессия завершилась. Открой приложение заново из Telegram.",
      403: "Сначала нужно подтвердить обучение в вузе.",
      409: "Данные изменились или заявка уже отправлена. Обнови статус проверки.",
      413: "Файл должен быть не больше 5 МБ.",
      422: "Проверь данные и формат изображения. Принимаем JPEG, PNG и WebP до 5 МБ.",
      503: "Сервис сейчас недоступен. Попробуй позже.",
    };
    throw new Error(
      messages[response.status] ||
        "Не удалось выполнить действие. Попробуй ещё раз.",
    );
  }
  return response.status === 204 ? null : response.json();
}

export async function photoBlob(id: string) {
  const response = await fetch(
    `/api/v1/profile/photos/${encodeURIComponent(id)}`,
    { headers: { Authorization: `Bearer ${session}` } },
  );
  if (!response.ok)
    throw new Error(
      "Не удалось загрузить фотографии. Открой приложение заново.",
    );
  return URL.createObjectURL(await response.blob());
}
