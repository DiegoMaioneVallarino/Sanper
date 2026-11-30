import type { StoryDetail } from "../../../shared/domain";

import type { usePlayer } from "../play/kit";
import { ForecastCard } from "../play/plays";

export function EventForecasts({
  detail,
  player,
  reload,
}: {
  detail: StoryDetail;
  player: ReturnType<typeof usePlayer>;
  reload: () => Promise<void>;
}) {
  if (detail.questions.length === 0) {
    return (
      <p className="ev-muted">
        Todavía no hay preguntas sobre lo que podría pasar. Cuando el equipo
        abra una, aparecerá aquí para que juegues tu pronóstico.
      </p>
    );
  }

  return (
    <div>
      {detail.questions.map((question) => (
        <ForecastCard
          key={question.id}
          question={question}
          player={player}
          onDone={async () => {
            await reload();
            await player.refresh();
          }}
        />
      ))}
    </div>
  );
}
