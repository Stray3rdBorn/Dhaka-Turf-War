// small helper for talking to the server

// calls a server door, sends JSON when a body is given, returns the JSON answer or throws the server's error text
export async function call<T>(path: string, body?: unknown): Promise<T> {
  // GET when there is no body, POST with JSON when there is
  const response = await fetch(
    path,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  // failures carry a short error text from the server
  if (!response.ok)
    throw new Error(
      ((await response.json().catch(() => ({}))) as { error?: string }).error ??
        "request failed",
    );
  // success
  return response.json() as Promise<T>;
}

// the plain words for server error codes live with the other texts
export { errText } from "./i18n";
