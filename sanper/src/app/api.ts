/*
 * Cliente HTTP mínimo para la API de Sanper.
 * VITE_API_URL en .env del frontend; por defecto, local.
 */
export const API_BASE: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:3001";

const EDITOR_TOKEN: string =
  import.meta.env.VITE_EDITOR_TOKEN ?? "";

/* ── Identidad provisional (hasta que haya login) ── */

const HANDLE_KEY = "sanper-handle";
const EDITOR_KEY = "sanper-editor-mode";

function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* almacenamiento no disponible: se pierde al recargar */
  }
}

export function getUserHandle(): string | null {
  return storageGet(HANDLE_KEY);
}

export function setUserHandle(handle: string | null) {
  storageSet(HANDLE_KEY, handle);
}

/* Muestra los controles editoriales. El servidor valida con EDITOR_TOKEN. */
export function isEditorMode(): boolean {
  return storageGet(EDITOR_KEY) === "1";
}

export function setEditorMode(enabled: boolean) {
  storageSet(EDITOR_KEY, enabled ? "1" : null);
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);

  if (init.body) {
    headers.set("Content-Type", "application/json");
  }

  if (EDITOR_TOKEN) {
    headers.set("x-editor-token", EDITOR_TOKEN);
  }

  const handle = getUserHandle();

  if (handle) {
    headers.set("x-user-handle", handle);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError(
      (body as { error?: string }).error ??
        `Error ${response.status}`,
      response.status,
    );
  }

  return body as T;
}
