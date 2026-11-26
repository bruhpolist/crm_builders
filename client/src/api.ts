export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if(response.status===401 && !path.startsWith("/api/auth/"))window.dispatchEvent(new Event("crm-auth-expired"));
  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ error: "Сервис недоступен. Повторите загрузку." }));
    throw new Error(error.error);
  }
  return response.json();
}
export async function send<T>(
  path: string,
  body: unknown,
  method = "POST",
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if(response.status===401 && !path.startsWith("/api/auth/"))window.dispatchEvent(new Event("crm-auth-expired"));
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "Не удалось сохранить запись.");
  return data;
}
