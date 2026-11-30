import { Router, type Request } from "express";

import {
  EVENT_STATES,
  LINK_EFFECTS,
  LINK_KINDS,
  SECTORS,
  VERSION_STATUSES,
  type EventState,
  type EvidenceLevel,
  type LinkEffect,
  type LinkKind,
  type Sector,
  type VersionStatus,
} from "../../shared/domain";

import { pool, withTransaction } from "../db/pool";

import {
  addEvidence,
  addForecast,
  addLink,
  addVersion,
  checkEvidence,
  createQuestion,
  createStory,
  getModerationQueue,
  getStoryDetail,
  listChangeLog,
  RegistryError,
  proposeLink,
  removeLink,
  resolveQuestion,
  reviewLink,
  reviewStory,
  setStoryState,
  setVersionStatus,
} from "../repositories/registry.repo";

import { storyExists } from "../repositories/stories.repo";

import { playerStats } from "../../shared/engine";

import {
  findOrCreateUser,
  getPlayerCounts,
  HANDLE_PATTERN,
  type UserRef,
} from "../repositories/users.repo";

import {
  asyncHandler,
  isEditorRequest,
  requireEditor,
} from "./middleware";

import {
  fetchLinkPreview,
  PreviewError,
} from "../services/linkPreview.service";

export const registryRouter = Router();

/* ── Validación mínima ─────────────────────────────────── */

function text(value: unknown, field: string, max = 2000, required = true): string {
  if (typeof value !== "string" || (required && value.trim() === "")) {
    throw new RegistryError(`Falta ${field}.`, 400);
  }

  if (value.length > max) {
    throw new RegistryError(`${field} es demasiado largo.`, 400);
  }

  return value.trim();
}

function oneOf<T extends string>(
  value: unknown,
  options: readonly T[],
  field: string,
): T {
  if (typeof value === "string" && (options as readonly string[]).includes(value)) {
    return value as T;
  }

  throw new RegistryError(`${field} no válido.`, 400);
}

function isoDate(value: unknown, field: string): string {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new RegistryError(`${field} debe ser una fecha.`, 400);
  }

  return new Date(value).toISOString();
}

function httpUrl(value: unknown): string {
  const raw = text(value, "la URL", 2000);

  try {
    const url = new URL(raw);

    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.toString();
    }
  } catch {
    /* cae al error de abajo */
  }

  throw new RegistryError("La URL no es válida.", 400);
}

/*
 * Identidad provisional: header `x-user-handle`.
 * Se reemplaza por login real antes de abrir a la comunidad.
 */
async function currentUser(req: Request): Promise<UserRef | null> {
  const handle = req.header("x-user-handle")?.trim().toLowerCase();

  if (!handle) return null;

  if (!HANDLE_PATTERN.test(handle)) {
    throw new RegistryError(
      "Nombre de usuario no válido (3 a 24 letras, números o _).",
      400,
    );
  }

  return findOrCreateUser(pool, handle);
}

async function requireUser(req: Request): Promise<UserRef> {
  const user = await currentUser(req);

  if (!user) {
    throw new RegistryError("Elige un nombre de usuario para participar.", 401);
  }

  return user;
}

/* ── Ficha ─────────────────────────────────────────────── */

registryRouter.get(
  "/stories/:id/detail",
  asyncHandler(async (req, res) => {
    const viewer = await currentUser(req);
    const detail = await getStoryDetail(pool, String(req.params.id), viewer?.id ?? null);

    if (!detail) {
      res.status(404).json({ error: "Evento no encontrado." });
      return;
    }

    res.json(detail);
  }),
);

/* ── Eventos y estado (editor) ─────────────────────────── */

/*
 * Editores publican directo; cualquier otra persona propone
 * y su acontecimiento espera revisión (no sale en el mapa).
 * body.source (opcional): el enlace con el que empezó el registro.
 */
registryRouter.post(
  "/stories",
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const editor = isEditorRequest(req);
    const actor = editor ? await currentUser(req) : await requireUser(req);

    const sectors = Array.isArray(body.sectors)
      ? body.sectors.map((s: unknown) => oneOf<Sector>(s, SECTORS, "sector"))
      : [];

    const location =
      body.location &&
      Number.isFinite(body.location.latitude) &&
      Number.isFinite(body.location.longitude)
        ? {
            name: text(body.location.name, "el lugar", 200),
            latitude: Number(body.location.latitude),
            longitude: Number(body.location.longitude),
          }
        : null;

    const countries = Array.isArray(body.countries)
      ? body.countries.map((c: { countryCode?: unknown; role?: unknown }) => ({
          countryCode: text(c.countryCode, "el país", 2),
          role: oneOf(c.role, ["involved", "affected"] as const, "el rol"),
        }))
      : [];

    const source =
      body.source && typeof body.source === "object"
        ? {
            url: httpUrl(body.source.url),
            title: text(body.source.title ?? body.title, "el título de la fuente", 300),
            publisher: text(body.source.publisher ?? "", "el medio", 200, false),
          }
        : null;

    const id = await withTransaction(async (client) => {
      const storyId = await createStory(
        client,
        {
          title: text(body.title, "el título", 200),
          summary: text(body.summary ?? "", "el resumen", 2000, false),
          sectors,
          importance: oneOf(
            body.importance ?? "regional",
            ["local", "national", "regional", "international", "global"] as const,
            "la importancia",
          ),
          relevance: oneOf(
            body.relevance ?? "monitoring",
            ["high", "medium", "monitoring"] as const,
            "la relevancia",
          ),
          state: oneOf<EventState>(body.state ?? "rumor", EVENT_STATES, "el estado"),
          startedAt: isoDate(body.startedAt ?? new Date().toISOString(), "la fecha"),
          location,
          countries,
        },
        actor?.id ?? null,
        editor ? "active" : "proposed",
      );

      if (source) {
        await addEvidence(
          client,
          storyId,
          {
            versionId: null,
            url: source.url,
            title: source.title,
            publisher: source.publisher,
            level: 1,
            summary: "",
            stance: "supports",
          },
          actor?.id ?? null,
        );
      }

      return storyId;
    });

    res.status(201).json({ id, publication: editor ? "active" : "proposed" });
  }),
);

registryRouter.post(
  "/stories/:id/review",
  requireEditor,
  asyncHandler(async (req, res) => {
    const actor = await currentUser(req);
    const approve = req.body?.approve === true;

    const found = await withTransaction((client) =>
      reviewStory(
        client,
        String(req.params.id),
        approve,
        text(req.body?.reason ?? "", "el motivo", 1000, false),
        actor?.id ?? null,
      ),
    );

    if (!found) {
      res.status(404).json({ error: "Evento no encontrado." });
      return;
    }

    res.json({ ok: true });
  }),
);

registryRouter.post(
  "/stories/:id/state",
  requireEditor,
  asyncHandler(async (req, res) => {
    const actor = await currentUser(req);
    const state = oneOf<EventState>(req.body?.state, EVENT_STATES, "el estado");
    const note = text(req.body?.note, "el motivo del cambio", 1000);

    const found = await withTransaction((client) =>
      setStoryState(client, String(req.params.id), state, note, actor?.id ?? null),
    );

    if (!found) {
      res.status(404).json({ error: "Evento no encontrado." });
      return;
    }

    res.json({ ok: true });
  }),
);

/* ── Versiones y evidencia ─────────────────────────────── */

registryRouter.post(
  "/stories/:id/versions",
  asyncHandler(async (req, res) => {
    const user = await requireUser(req);
    const storyId = String(req.params.id);

    if (!(await storyExists(pool, storyId))) {
      res.status(404).json({ error: "Evento no encontrado." });
      return;
    }

    const id = await withTransaction((client) =>
      addVersion(
        client,
        storyId,
        {
          title: text(req.body?.title, "el título de la versión", 200),
          narrative: text(req.body?.narrative ?? "", "el relato", 4000, false),
        },
        user.id,
      ),
    );

    res.status(201).json({ id });
  }),
);

registryRouter.post(
  "/versions/:id/status",
  requireEditor,
  asyncHandler(async (req, res) => {
    const actor = await currentUser(req);
    const status = oneOf<VersionStatus>(req.body?.status, VERSION_STATUSES, "el estado");
    const reason = text(req.body?.reason, "el motivo", 1000);

    const found = await withTransaction((client) =>
      setVersionStatus(client, String(req.params.id), status, reason, actor?.id ?? null),
    );

    if (!found) {
      res.status(404).json({ error: "Versión no encontrada." });
      return;
    }

    res.json({ ok: true });
  }),
);

registryRouter.post(
  "/stories/:id/evidence",
  asyncHandler(async (req, res) => {
    const user = await requireUser(req);
    const storyId = String(req.params.id);
    const body = req.body ?? {};

    if (!(await storyExists(pool, storyId))) {
      res.status(404).json({ error: "Evento no encontrado." });
      return;
    }

    const level = Number(body.level);

    if (![1, 2, 3, 4].includes(level)) {
      throw new RegistryError("El nivel de evidencia va de 1 a 4.", 400);
    }

    const id = await withTransaction((client) =>
      addEvidence(
        client,
        storyId,
        {
          versionId:
            typeof body.versionId === "string" && body.versionId
              ? body.versionId
              : null,
          url: httpUrl(body.url),
          title: text(body.title, "el título de la fuente", 300),
          publisher: text(body.publisher ?? "", "el medio", 200, false),
          level: level as EvidenceLevel,
          summary: text(body.summary ?? "", "el resumen", 2000, false),
          stance: oneOf(body.stance ?? "supports", ["supports", "contradicts"] as const, "la postura"),
        },
        user.id,
      ),
    );

    res.status(201).json({ id });
  }),
);

registryRouter.post(
  "/evidence/:id/check",
  requireEditor,
  asyncHandler(async (req, res) => {
    const actor = await currentUser(req);

    const level =
      req.body?.level === undefined || req.body?.level === null
        ? null
        : Number(req.body.level);

    if (level !== null && ![1, 2, 3, 4].includes(level)) {
      throw new RegistryError("El nivel de evidencia va de 1 a 4.", 400);
    }

    const found = await withTransaction((client) =>
      checkEvidence(
        client,
        String(req.params.id),
        level as EvidenceLevel | null,
        actor?.id ?? null,
      ),
    );

    if (!found) {
      res.status(404).json({ error: "Fuente no encontrada." });
      return;
    }

    res.json({ ok: true });
  }),
);

/* ── Vínculos (editor) ─────────────────────────────────── */

registryRouter.post(
  "/links",
  requireEditor,
  asyncHandler(async (req, res) => {
    const actor = await currentUser(req);
    const body = req.body ?? {};

    const id = await withTransaction((client) =>
      addLink(
        client,
        {
          fromStoryId: text(body.fromStoryId, "el evento de origen", 120),
          toStoryId: text(body.toStoryId, "el evento de destino", 120),
          kind: oneOf<LinkKind>(body.kind, LINK_KINDS, "el tipo de vínculo"),
          effect:
            body.effect === undefined
              ? undefined
              : oneOf<LinkEffect>(body.effect, LINK_EFFECTS, "el efecto"),
          description: text(body.description ?? "", "la descripción", 1000, false),
        },
        actor?.id ?? null,
      ),
    );

    res.status(201).json({ id });
  }),
);

/* Conexión propuesta por la comunidad, en lenguaje humano. */
registryRouter.post(
  "/links/propose",
  asyncHandler(async (req, res) => {
    const user = await requireUser(req);
    const body = req.body ?? {};

    const fromStoryId = text(body.fromStoryId, "el acontecimiento de origen", 120);
    const toStoryId = text(body.toStoryId, "el acontecimiento de destino", 120);

    if (fromStoryId === toStoryId) {
      throw new RegistryError("Elige dos acontecimientos distintos.", 400);
    }

    const id = await withTransaction((client) =>
      proposeLink(
        client,
        {
          fromStoryId,
          toStoryId,
          effect: oneOf<LinkEffect>(body.effect, LINK_EFFECTS, "el efecto"),
          /* Opcional: tocar dos acontecimientos y un efecto ya basta. */
          description: text(body.description ?? "", "por qué están conectados", 1000, false),
        },
        user.id,
      ),
    );

    res.status(201).json({ id });
  }),
);

registryRouter.post(
  "/links/:id/review",
  requireEditor,
  asyncHandler(async (req, res) => {
    const actor = await currentUser(req);
    const approve = req.body?.approve === true;
    const kind =
      req.body?.kind === undefined || req.body?.kind === null
        ? null
        : oneOf<LinkKind>(req.body.kind, LINK_KINDS, "el tipo de vínculo");

    const found = await withTransaction((client) =>
      reviewLink(client, String(req.params.id), approve, kind, actor?.id ?? null),
    );

    if (!found) {
      res.status(404).json({ error: "Conexión no encontrada." });
      return;
    }

    res.json({ ok: true });
  }),
);

registryRouter.delete(
  "/links/:id",
  requireEditor,
  asyncHandler(async (req, res) => {
    const actor = await currentUser(req);

    const found = await withTransaction((client) =>
      removeLink(client, String(req.params.id), actor?.id ?? null),
    );

    if (!found) {
      res.status(404).json({ error: "Vínculo no encontrado." });
      return;
    }

    res.json({ ok: true });
  }),
);

/* ── Preguntas y pronósticos ───────────────────────────── */

registryRouter.post(
  "/questions",
  requireEditor,
  asyncHandler(async (req, res) => {
    const actor = await currentUser(req);
    const body = req.body ?? {};
    const closesAt = isoDate(body.closesAt, "la fecha de cierre");

    if (Date.parse(closesAt) <= Date.now()) {
      throw new RegistryError("La fecha de cierre debe ser futura.", 400);
    }

    const id = await withTransaction((client) =>
      createQuestion(
        client,
        {
          storyId: typeof body.storyId === "string" ? body.storyId : null,
          title: text(body.title, "la pregunta", 300),
          resolutionCriteria: text(body.resolutionCriteria, "el criterio de resolución", 2000),
          closesAt,
        },
        actor?.id ?? null,
      ),
    );

    res.status(201).json({ id });
  }),
);

registryRouter.post(
  "/questions/:id/forecasts",
  asyncHandler(async (req, res) => {
    const user = await requireUser(req);
    const probability = Number(req.body?.probability);

    if (!(probability >= 0.01 && probability <= 0.99)) {
      throw new RegistryError("La probabilidad va de 1% a 99%.", 400);
    }

    await withTransaction((client) =>
      addForecast(
        client,
        String(req.params.id),
        user.id,
        Math.round(probability * 100) / 100,
        text(req.body?.rationale ?? "", "la razón", 1000, false),
      ),
    );

    res.status(201).json({ ok: true });
  }),
);

/* body: { outcome: true | false | null }  (null = anular) */
registryRouter.post(
  "/questions/:id/resolve",
  requireEditor,
  asyncHandler(async (req, res) => {
    const actor = await currentUser(req);
    const outcome = req.body?.outcome;

    if (outcome !== true && outcome !== false && outcome !== null) {
      throw new RegistryError("outcome debe ser true, false o null.", 400);
    }

    const found = await withTransaction((client) =>
      resolveQuestion(client, String(req.params.id), outcome, actor?.id ?? null),
    );

    if (!found) {
      res.status(404).json({ error: "Pregunta no encontrada." });
      return;
    }

    res.json({ ok: true });
  }),
);

/* ── Jugador: puntos y nivel ───────────────────────────── */

registryRouter.get(
  "/me",
  asyncHandler(async (req, res) => {
    const user = await requireUser(req);
    const counts = await getPlayerCounts(pool, user.id);

    res.json({ handle: user.handle, counts, ...playerStats(counts) });
  }),
);

/* ── Moderación ────────────────────────────────────────── */

registryRouter.get(
  "/moderation/queue",
  requireEditor,
  asyncHandler(async (_req, res) => {
    res.json(await getModerationQueue(pool));
  }),
);

/* ── Vista previa de enlaces (para registrar desde un enlace) ── */

registryRouter.post(
  "/link-preview",
  asyncHandler(async (req, res) => {
    await requireUser(req);

    try {
      res.json(await fetchLinkPreview(text(req.body?.url, "el enlace", 2000)));
    } catch (error) {
      if (error instanceof PreviewError) {
        res.status(422).json({ error: error.message });
        return;
      }

      throw error;
    }
  }),
);

/* ── Registro general ──────────────────────────────────── */

registryRouter.get(
  "/log",
  asyncHandler(async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
    res.json({ entries: await listChangeLog(pool, { limit }) });
  }),
);
