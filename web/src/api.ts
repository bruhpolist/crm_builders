export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ error: "Сервис недоступен. Повторите загрузку." }));
    throw new Error(error.error);
  }
  return response.json();
}
