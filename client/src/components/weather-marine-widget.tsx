import { useEffect, useState } from "react";
import { CloudSun, MapPin, RefreshCw, Waves, Wind } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const locations = [
  { id: "roatan", name: "Roatán (Coxen Hole / Los Fuertes)", latitude: 16.3292, longitude: -86.5306 },
  { id: "la-ceiba", name: "La Ceiba (Muelle / Costa)", latitude: 15.7835, longitude: -86.7833 },
  { id: "utila", name: "Útila", latitude: 16.0931, longitude: -86.8906 },
  { id: "guanaja", name: "Guanaja", latitude: 16.4533, longitude: -85.8878 },
] as const;

type WeatherReading = {
  temperature: number | null;
  precipitation: number | null;
  windSpeed: number | null;
  windDirection: number | null;
  windGusts: number | null;
  waveHeight: number | null;
  wavePeriod: number | null;
  waveDirection: number | null;
  readAt: string;
};

type OpenMeteoResponse = {
  current?: Record<string, number | string | null>;
};

const asNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const formatValue = (value: number | null, decimals = 1) =>
  value === null ? "—" : value.toFixed(decimals);

function getCondition(reading: WeatherReading | null, loading: boolean, hasError: boolean) {
  if (loading && !reading) {
    return { label: "Consultando condiciones actuales...", color: "bg-muted text-muted-foreground" };
  }
  if (hasError || !reading) {
    return { label: "No se pudieron obtener los datos en este momento.", color: "bg-destructive/10 text-destructive" };
  }
  if (reading.waveHeight === null || reading.windGusts === null || reading.precipitation === null) {
    return { label: "Datos incompletos para determinar las condiciones de la zona.", color: "bg-amber-500/10 text-amber-800 dark:text-amber-300" };
  }
  if (reading.waveHeight >= 2 || reading.windGusts >= 45) {
    return { label: "Precaución alta: oleaje o ráfagas fuertes en la zona.", color: "bg-destructive/10 text-destructive" };
  }
  if (reading.waveHeight >= 1.2 || reading.windGusts >= 30 || reading.precipitation > 0.5) {
    return { label: "Condición moderada: viento, lluvia o marejada ligera.", color: "bg-amber-500/10 text-amber-800 dark:text-amber-300" };
  }
  return { label: "Condiciones favorables para operaciones y traslados.", color: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" };
}

export function WeatherMarineWidget() {
  const [locationId, setLocationId] = useState<string>(locations[0].id);
  const [refreshKey, setRefreshKey] = useState(0);
  const [reading, setReading] = useState<WeatherReading | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const selectedLocation = locations.find((location) => location.id === locationId) ?? locations[0];

  useEffect(() => {
    const controller = new AbortController();
    const { latitude, longitude } = selectedLocation;

    async function loadReading() {
      setLoading(true);
      setHasError(false);

      const weatherParams = new URLSearchParams({
        latitude: String(latitude),
        longitude: String(longitude),
        current: "temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
        wind_speed_unit: "kmh",
        timezone: "auto",
      });
      const marineParams = new URLSearchParams({
        latitude: String(latitude),
        longitude: String(longitude),
        current: "wave_height,wave_direction,wave_period",
      });

      try {
        const [weatherResponse, marineResponse] = await Promise.all([
          fetch(`https://api.open-meteo.com/v1/forecast?${weatherParams}`, { signal: controller.signal }),
          fetch(`https://marine-api.open-meteo.com/v1/marine?${marineParams}`, { signal: controller.signal }),
        ]);
        if (!weatherResponse.ok || !marineResponse.ok) {
          throw new Error("Open-Meteo request failed");
        }

        const [weather, marine] = await Promise.all([
          weatherResponse.json() as Promise<OpenMeteoResponse>,
          marineResponse.json() as Promise<OpenMeteoResponse>,
        ]);
        if (!weather.current || !marine.current) {
          throw new Error("Open-Meteo response is missing current conditions");
        }

        const currentWeather = weather.current;
        const currentMarine = marine.current;
        setReading({
          temperature: asNumber(currentWeather.temperature_2m),
          precipitation: asNumber(currentWeather.precipitation),
          windSpeed: asNumber(currentWeather.wind_speed_10m),
          windDirection: asNumber(currentWeather.wind_direction_10m),
          windGusts: asNumber(currentWeather.wind_gusts_10m),
          waveHeight: asNumber(currentMarine.wave_height),
          wavePeriod: asNumber(currentMarine.wave_period),
          waveDirection: asNumber(currentMarine.wave_direction),
          readAt: new Date().toLocaleTimeString("es-HN", { hour: "2-digit", minute: "2-digit" }),
        });
      } catch {
        if (!controller.signal.aborted) setHasError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadReading();
    return () => controller.abort();
  }, [selectedLocation, refreshKey]);

  const condition = getCondition(reading, loading, hasError);

  const metrics = [
    {
      label: "Temperatura y lluvia",
      icon: CloudSun,
      value: `${formatValue(reading?.temperature ?? null)} °C`,
      detail: `Precipitación: ${formatValue(reading?.precipitation ?? null)} mm`,
    },
    {
      label: "Viento y ráfagas",
      icon: Wind,
      value: `${formatValue(reading?.windSpeed ?? null)} km/h`,
      detail: `Ráfagas: ${formatValue(reading?.windGusts ?? null)} km/h · Dir: ${formatValue(reading?.windDirection ?? null, 0)}°`,
    },
    {
      label: "Oleaje (altura / periodo)",
      icon: Waves,
      value: `${formatValue(reading?.waveHeight ?? null)} m`,
      detail: `Periodo: ${formatValue(reading?.wavePeriod ?? null)} s · Dir: ${formatValue(reading?.waveDirection ?? null, 0)}°`,
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="text-lg md:text-xl">Radar de clima, viento y oleaje</CardTitle>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={locationId} onValueChange={setLocationId}>
            <SelectTrigger aria-label="Punto de lectura del clima" className="w-full sm:w-[260px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {locations.map((location) => (
                <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={loading}
            className="w-full sm:w-auto"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin aria-hidden="true" className="h-4 w-4" />
          {selectedLocation.name}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {metrics.map(({ label, icon: Icon, value, detail }) => (
            <div key={label} className="rounded-lg border bg-muted/40 p-4">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <Icon className="h-4 w-4" />
                {label}
              </p>
              <p className="my-2 text-2xl font-bold">{value}</p>
              <p className="text-sm text-muted-foreground">{detail}</p>
            </div>
          ))}
        </div>
        <div role="status" aria-live="polite" className={`rounded-md px-3 py-2.5 text-sm font-semibold ${condition.color}`}>
          {loading && reading ? "Actualizando datos..." : condition.label}
        </div>
        <p className="text-xs text-muted-foreground">
          Última lectura: {reading?.readAt ?? "—"} · Datos de Open-Meteo
        </p>
      </CardContent>
    </Card>
  );
}
