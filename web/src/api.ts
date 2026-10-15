let session = "";
export function setSession(value: string) {
  session = value;
}
export function hasSession() {
  return Boolean(session);
}
export type RequestOptions = { signal?: AbortSignal; timeoutMs?: number };
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public detail?: string,
  ) {
    super(message);
  }
}
async function send<T>(
  path: string,
  init: RequestInit,
  options: RequestOptions,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal?.reason);
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) abort();
  const timer = setTimeout(
    () =>
      controller.abort(
        new DOMException(
          "Время ожидания истекло. Попробуй ещё раз.",
          "TimeoutError",
        ),
      ),
    options.timeoutMs ?? 20000,
  );
  try {
    const response = await fetch(`/api/v1${path}`, {
      ...init,
      headers: {
        ...init.headers,
        ...(session ? { Authorization: `Bearer ${session}` } : {}),
      },
      signal: controller.signal,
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
        "Already reacted; undo your last pass first":
          "Ты уже оценил эту анкету.",
        "At least one photo required": "Добавь хотя бы одну фотографию.",
        "Plate already taken": "Этот номер уже занят. Выбери другой.",
        "Your plate is permanently reserved":
          "Номер уже закреплён за тобой. Можно изменить цвета.",
        "Use a Moscow club plate, for example А777АА777":
          "Введи номер в формате А777АА777 с регионом Москвы.",
        "Maximum six photos": "Можно добавить до шести фотографий.",
      };
      const result: { detail?: unknown } = await response
        .json()
        .catch(() => ({}));
      const detail =
        typeof result.detail === "string" ? result.detail : undefined;
      throw new ApiError(
        (detail && details[detail]) ||
          messages[response.status] ||
          "Не удалось выполнить действие. Попробуй ещё раз.",
        response.status,
        detail,
      );
    }
    return await read(response);
  } catch (error) {
    if (controller.signal.aborted) throw controller.signal.reason;
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abort);
  }
}
export function request<T = void>(
  path: string,
  method = "GET",
  body?: unknown,
  file?: File,
  options: RequestOptions = {},
): Promise<T> {
  return send(
    path,
    {
      method,
      headers: { "Content-Type": file ? file.type : "application/json" },
      ...(file
        ? { body: file }
        : body !== undefined
          ? { body: JSON.stringify(body) }
          : {}),
    },
    options,
    async (response) =>
      response.status === 204
        ? (undefined as T)
        : ((await response.json()) as T),
  );
}
export function privateImage(path: string, options: RequestOptions = {}) {
  return send(path, {}, options, (response) => response.blob());
}
export async function photoBlob(id: string, options: RequestOptions = {}) {
  return URL.createObjectURL(
    await privateImage(`/profile/photos/${encodeURIComponent(id)}`, options),
  );
}
export function personPhoto(
  personId: string,
  photoId: string,
  options: RequestOptions = {},
) {
  return privateImage(
    `/people/${encodeURIComponent(personId)}/photos/${encodeURIComponent(photoId)}`,
    options,
  );
}
