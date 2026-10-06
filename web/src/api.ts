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
      402: "Нужна подписка Club или дополнительное действие.",
      401: "Сессия завершилась. Открой приложение заново из Telegram.",
      403: "Проверь, что анкета заполнена, фото добавлено, а обучение подтверждено.",
      404: "Анкета или диалог больше недоступны.",
      409: "Данные изменились или заявка уже отправлена. Обнови статус проверки.",
      413: "Файл должен быть не больше 5 МБ.",
      422: "Проверь данные и формат изображения. Принимаем JPEG, PNG и WebP до 5 МБ.",
      503: "Сервис сейчас недоступен. Попробуй позже.",
    };
    const details: Record<string, string> = {
      "Only the latest pass can be undone":
        "Можно вернуть только последний пропуск.",
      "Wait for the recipient to accept":
        "Дождись, пока собеседник примет запрос.",
      "Accept the request first": "Сначала нужно принять запрос на общение.",
      "Recipient must accept": "Запрос должен принять собеседник.",
      "Already reacted; undo your last pass first": "Ты уже оценил эту анкету.",
      "At least one photo required": "Добавь хотя бы одну фотографию.",
      "Plate already taken": "Этот номер уже занят. Выбери другой.",
      "Your plate is permanently reserved":
        "Номер уже закреплён за тобой. Можно изменить цвета.",
      "Use a Moscow club plate, for example А777АА777":
        "Введи номер в формате А777АА777 с регионом Москвы.",
      "Maximum six photos": "Можно добавить до шести фотографий.",
    };
    const result = await response.json().catch(() => ({}));
    throw new Error(
      details[result.detail] ||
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

export async function personPhoto(personId: string, photoId: string) {
  const response = await fetch(
    `/api/v1/people/${encodeURIComponent(personId)}/photos/${encodeURIComponent(photoId)}`,
    { headers: { Authorization: `Bearer ${session}` } },
  );
  if (!response.ok) throw new Error("Фото сейчас недоступно.");
  return URL.createObjectURL(await response.blob());
}
