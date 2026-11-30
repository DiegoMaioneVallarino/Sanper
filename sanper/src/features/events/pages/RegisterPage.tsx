import { useNavigate, useSearchParams } from "react-router-dom";

import { usePlayer } from "../play/kit";
import { countryName, RegisterPlay } from "../play/plays";

import "../events.css";

/*
 * /evento/nuevo: la misma jugada de registrar, a pantalla completa.
 * Acepta ?lat&lon&pais&lugar para llegar con la ubicación puesta.
 */
export function RegisterPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const player = usePlayer();

  const lat = Number(params.get("lat"));
  const lon = Number(params.get("lon"));
  const country = params.get("pais");

  const preset =
    params.has("lat") && params.has("lon") && Number.isFinite(lat) && Number.isFinite(lon)
      ? {
          latitude: lat,
          longitude: lon,
          countryCode: country,
          name: params.get("lugar") ?? (country ? countryName(country) : "Punto en el mapa"),
        }
      : undefined;

  return (
    <div className="ev-shell">
      <RegisterPlay
        preset={preset}
        player={player}
        onClose={() => navigate("/global")}
        onDone={() => player.refresh()}
      />
    </div>
  );
}
