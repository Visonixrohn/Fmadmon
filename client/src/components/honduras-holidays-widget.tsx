import { useEffect, useState } from "react";
import { CalendarDays, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const CACHE_KEY = "honduras-holidays-cache-v1";
const CACHE_TTL = 24 * 60 * 60 * 1000;
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const dateFormatter = new Intl.DateTimeFormat("es-HN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

type Holiday = {
  date: string;
  localName: string;
  name: string;
};

type HolidayCache = {
  fetchedAt: number;
  years: number[];
  holidays: Holiday[];
};

function isHoliday(value: unknown): value is Holiday {
  if (typeof value !== "object" || value === null) return false;
  const holiday = value as Record<string, unknown>;
  return typeof holiday.date === "string"
    && DATE_PATTERN.test(holiday.date)
    && typeof holiday.localName === "string"
    && typeof holiday.name === "string";
}

function parseHolidayResponse(value: unknown): Holiday[] {
  if (!Array.isArray(value) || !value.every(isHoliday)) {
    throw new Error("Nager.Date returned an invalid holiday list");
  }
  return value;
}

function readCache(years: number[]): HolidayCache | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const cache = parsed as Record<string, unknown>;
    if (
      typeof cache.fetchedAt !== "number"
      || !Array.isArray(cache.years)
      || !cache.years.every((year) => typeof year === "number")
      || !Array.isArray(cache.holidays)
      || !cache.holidays.every(isHoliday)
    ) {
      return null;
    }

    const cachedYears = cache.years as number[];
    if (
      cachedYears.length !== years.length
      || !years.every((year) => cachedYears.includes(year))
      || Date.now() - cache.fetchedAt >= CACHE_TTL
      || cache.fetchedAt > Date.now()
    ) {
      return null;
    }

    return {
      fetchedAt: cache.fetchedAt,
      years: cachedYears,
      holidays: cache.holidays as Holiday[],
    };
  } catch (error) {
    console.warn("No se pudo leer la caché local de feriados de Honduras.", error);
    return null;
  }
}

function getTodayDate() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function daysUntil(date: string, today: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number);
  const holidayDay = Date.UTC(year, month - 1, day);
  const currentDay = Date.UTC(todayYear, todayMonth - 1, todayDay);
  return Math.round((holidayDay - currentDay) / DAY_IN_MS);
}

function formatHolidayDate(date: string) {
  const formatted = dateFormatter.format(new Date(`${date}T00:00:00Z`));
  return formatted.charAt(0).toLocaleUpperCase("es-HN") + formatted.slice(1);
}

function countdown(days: number) {
  if (days === 0) return "¡Es hoy!";
  if (days === 1) return "Mañana";
  return `En ${days} días`;
}

export function HondurasHolidaysWidget() {
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const currentYear = new Date().getFullYear();
    const years = [currentYear, currentYear + 1];
    let active = true;

    async function loadHolidays() {
      setLoading(true);
      setError(null);

      if (refreshVersion === 0) {
        const cache = readCache(years);
        if (cache) {
          setHolidays(cache.holidays);
          setLoading(false);
          return;
        }
      }

      try {
        const responses = await Promise.all(years.map((year) =>
          fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/HN`, {
            signal: controller.signal,
          }),
        ));
        if (responses.some((response) => !response.ok)) {
          throw new Error("Nager.Date request failed");
        }

        const yearlyHolidays = await Promise.all(
          responses.map(async (response) => parseHolidayResponse(await response.json())),
        );
        const allHolidays = yearlyHolidays
          .flat()
          .sort((a, b) => a.date.localeCompare(b.date));

        if (!active) return;
        setHolidays(allHolidays.filter((holiday) => holiday.date >= getTodayDate()));

        try {
          window.localStorage.setItem(CACHE_KEY, JSON.stringify({
            fetchedAt: Date.now(),
            years,
            holidays: allHolidays,
          } satisfies HolidayCache));
        } catch (cacheError) {
          console.error("No se pudo guardar la caché local de feriados de Honduras.", cacheError);
          setError("Los feriados se cargaron, pero no se pudo guardar la caché local.");
        }
      } catch {
        if (active && !controller.signal.aborted) {
          setError("No se pudieron cargar los feriados de Honduras. Intenta actualizar nuevamente.");
        }
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }

    void loadHolidays();
    return () => {
      active = false;
      controller.abort();
    };
  }, [refreshVersion]);

  const today = getTodayDate();
  const upcomingHolidays = holidays
    .filter((holiday) => holiday.date >= today)
    .map((holiday) => ({ ...holiday, daysRemaining: daysUntil(holiday.date, today) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const nextHoliday = upcomingHolidays[0];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
          <CalendarDays aria-hidden="true" className="h-5 w-5 text-primary" />
          Feriados de Honduras
        </CardTitle>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Actualizar feriados"
          title="Actualizar feriados"
          onClick={() => setRefreshVersion((version) => version + 1)}
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && holidays.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">Cargando feriados oficiales...</p>
        ) : nextHoliday ? (
          <section className="rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5" aria-label="Próximo feriado">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">Próximo feriado</p>
                <h3 className="mt-1 text-xl font-bold">{nextHoliday.localName || nextHoliday.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{formatHolidayDate(nextHoliday.date)}</p>
              </div>
              <span className="rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">
                {countdown(nextHoliday.daysRemaining)}
              </span>
            </div>
          </section>
        ) : (
          <p className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
            No hay más feriados oficiales registrados para este año y el siguiente.
          </p>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        {upcomingHolidays.length > 0 && (
          <section aria-label="Próximos feriados">
            <h3 className="mb-2 text-sm font-semibold">Próximos feriados</h3>
            <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
              {upcomingHolidays.map((holiday) => (
                <li key={holiday.date} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{holiday.localName || holiday.name}</p>
                    <p className="text-xs text-muted-foreground">{formatHolidayDate(holiday.date)}</p>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-muted-foreground">
                    {countdown(holiday.daysRemaining)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
