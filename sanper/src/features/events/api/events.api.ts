import { apiRequest } from "../../../app/api";

import type {
  EventState,
  EvidenceLevel,
  EvidenceStance,
  LinkEffect,
  LinkKind,
  LinkPreview,
  ModerationQueue,
  Story,
  StoryDetail,
  VersionStatus,
} from "../../../shared/domain";

const post = <T = { ok: true }>(path: string, body: unknown) =>
  apiRequest<T>(path, { method: "POST", body: JSON.stringify(body) });

const enc = encodeURIComponent;

export const eventsApi = {
  /* ── Lectura ── */
  detail: (storyId: string) =>
    apiRequest<StoryDetail>(`/api/stories/${enc(storyId)}/detail`),

  /* ── Contribución (cualquier persona con nombre de usuario) ── */
  preview: (url: string) => post<LinkPreview>("/api/link-preview", { url }),

  createEvent: (input: {
    title: string;
    summary: string;
    sectors: Story["sectors"];
    importance: Story["importance"];
    relevance: Story["relevance"];
    state: EventState;
    startedAt: string;
    location: Story["location"] | null;
    countries: Story["countries"];
    source?: { url: string; title: string; publisher: string };
  }) =>
    post<{ id: string; publication: "active" | "proposed" }>(
      "/api/stories",
      input,
    ),

  addSource: (
    storyId: string,
    input: {
      versionId: string | null;
      url: string;
      title: string;
      publisher: string;
      stance: EvidenceStance;
      summary?: string;
    },
  ) =>
    post<{ id: string }>(`/api/stories/${enc(storyId)}/evidence`, {
      ...input,
      /* Quien aporta no elige nivel: lo asigna el editor al revisar. */
      level: 1,
      summary: input.summary ?? "",
    }),

  suggestVersion: (storyId: string, title: string, narrative: string) =>
    post<{ id: string }>(`/api/stories/${enc(storyId)}/versions`, {
      title,
      narrative,
    }),

  proposeConnection: (input: {
    fromStoryId: string;
    toStoryId: string;
    effect: LinkEffect;
    description: string;
  }) => post<{ id: string }>("/api/links/propose", input),

  forecast: (questionId: string, probability: number, rationale: string) =>
    post(`/api/questions/${questionId}/forecasts`, { probability, rationale }),

  /* ── Moderación (editor) ── */
  queue: () => apiRequest<ModerationQueue>("/api/moderation/queue"),

  reviewEvent: (storyId: string, approve: boolean, reason: string) =>
    post(`/api/stories/${enc(storyId)}/review`, { approve, reason }),

  reviewSource: (evidenceId: string, level: EvidenceLevel) =>
    post(`/api/evidence/${evidenceId}/check`, { level }),

  decideVersion: (versionId: string, status: VersionStatus, reason: string) =>
    post(`/api/versions/${versionId}/status`, { status, reason }),

  reviewConnection: (linkId: string, approve: boolean, kind: LinkKind | null) =>
    post(`/api/links/${linkId}/review`, { approve, kind }),

  addConnection: (input: {
    fromStoryId: string;
    toStoryId: string;
    kind: LinkKind;
    effect?: LinkEffect;
    description: string;
  }) => post<{ id: string }>("/api/links", input),

  setState: (storyId: string, state: EventState, note: string) =>
    post(`/api/stories/${enc(storyId)}/state`, { state, note }),

  openQuestion: (input: {
    storyId: string;
    title: string;
    resolutionCriteria: string;
    closesAt: string;
  }) => post<{ id: string }>("/api/questions", input),

  resolveQuestion: (questionId: string, outcome: boolean | null) =>
    post(`/api/questions/${questionId}/resolve`, { outcome }),
};
