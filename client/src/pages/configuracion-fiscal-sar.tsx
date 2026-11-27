import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Hash, Save, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { supabase } from "@/lib/supabase";

type FiscalForm = {
  nombre: string;
  nombre_comercial: string;
  rtn: string;
  direccion: string;
  telefono: string;
  email: string;
  sucursal: string;
  cai: string;
  fecha_limite: string;
  rango_inicio: string;
  rango_fin: string;
  prefijo_establecimiento: string;
  prefijo_punto_emision: string;
  prefijo_tipo_doc: string;
  correlativo_actual: string;
  tasa_isv_15: string;
  tasa_isv_18: string;
  texto_legal: string;
};

const initialForm: FiscalForm = {
  nombre: "",
  nombre_comercial: "",
  rtn: "",
  direccion: "",
  telefono: "",
  email: "",
  sucursal: "",
  cai: "",
  fecha_limite: "",
  rango_inicio: "",
  rango_fin: "",
  prefijo_establecimiento: "000",
  prefijo_punto_emision: "001",
  prefijo_tipo_doc: "01",
  correlativo_actual: "1",
  tasa_isv_15: "15",
  tasa_isv_18: "18",
  texto_legal: "",
};

const CORRELATIVO_PATTERN = /^(\d{3})-(\d{3})-(\d{2})-(\d{8})$/;

function formFromRecord(record: any): FiscalForm {
  const form = {
    ...initialForm,
    ...Object.fromEntries(
      Object.keys(initialForm).map((key) => [
        key,
        record?.[key] == null ? initialForm[key as keyof FiscalForm] : String(record[key]),
      ]),
    ),
  } as FiscalForm;
  if (record?.fecha_limite) form.fecha_limite = String(record.fecha_limite).slice(0, 10);
  return form;
}

function fieldError(message: string): never {
  throw new Error(message);
}

export default function ConfiguracionFiscalSar() {
  const { toast } = useToast();
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const { data: config, isLoading } = useQuery({
    queryKey: ["datos_facturacion"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("datos_facturacion")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (config) setForm(formFromRecord(config));
  }, [config]);

  function update<K extends keyof FiscalForm>(key: K, value: FiscalForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveFiscalConfig() {
    setSaving(true);
    try {
      const startMatch = form.rango_inicio.trim().match(CORRELATIVO_PATTERN);
      const endMatch = form.rango_fin.trim().match(CORRELATIVO_PATTERN);
      const prefix = `${form.prefijo_establecimiento}-${form.prefijo_punto_emision}-${form.prefijo_tipo_doc}`;
      const next = Number(form.correlativo_actual);
      const rate15 = Number(form.tasa_isv_15);
      const rate18 = Number(form.tasa_isv_18);
      const rtn = form.rtn.replace(/\D/g, "");

      if (!form.nombre.trim()) fieldError("Ingrese la razón social o nombre comercial del emisor.");
      if (rtn.length !== 14) fieldError("El RTN del emisor debe contener 14 dígitos.");
      if (!form.cai.trim()) fieldError("Ingrese el CAI autorizado por el SAR.");
      if (!form.fecha_limite) fieldError("Seleccione la fecha límite de emisión.");
      if (
        !/^\d{3}$/.test(form.prefijo_establecimiento) ||
        !/^\d{3}$/.test(form.prefijo_punto_emision) ||
        !/^\d{2}$/.test(form.prefijo_tipo_doc)
      ) {
        fieldError("Los prefijos deben tener 3, 3 y 2 dígitos, respectivamente.");
      }
      if (!startMatch || !endMatch) {
        fieldError("Use el formato XXX-XXX-XX-XXXXXXXX para ambos extremos del rango.");
      }
      if (
        `${startMatch[1]}-${startMatch[2]}-${startMatch[3]}` !== prefix ||
        `${endMatch[1]}-${endMatch[2]}-${endMatch[3]}` !== prefix
      ) {
        fieldError("El prefijo de ambos correlativos debe coincidir con establecimiento, punto de emisión y tipo.");
      }
      const start = Number(startMatch[4]);
      const end = Number(endMatch[4]);
      if (start > end) fieldError("El correlativo inicial no puede superar el correlativo final.");
      if (!Number.isInteger(next) || next < start || next > end) {
        fieldError("El próximo correlativo debe estar dentro del rango autorizado.");
      }
      if (!Number.isFinite(rate15) || rate15 < 0 || rate15 > 100) {
        fieldError("La tasa de ISV 15 debe estar entre 0 y 100.");
      }
      if (!Number.isFinite(rate18) || rate18 < 0 || rate18 > 100) {
        fieldError("La tasa de ISV 18 debe estar entre 0 y 100.");
      }

      const { data: lastInvoice, error: invoiceError } = await supabase
        .from("facturas")
        .select("numero_factura")
        .like("numero_factura", `${prefix}-%`)
        .order("numero_factura", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (invoiceError) throw invoiceError;
      const lastUsed = lastInvoice?.numero_factura?.split("-").pop();
      if (lastUsed && next <= Number(lastUsed)) {
        fieldError("El próximo correlativo debe ser mayor que todos los ya emitidos para este punto.");
      }

      const payload = {
        nombre: form.nombre.trim(),
        nombre_comercial: form.nombre_comercial.trim() || null,
        rtn,
        direccion: form.direccion.trim() || null,
        telefono: form.telefono.trim() || null,
        email: form.email.trim() || null,
        sucursal: form.sucursal.trim() || null,
        cai: form.cai.trim(),
        fecha_limite: form.fecha_limite,
        rango_inicio: form.rango_inicio.trim(),
        rango_fin: form.rango_fin.trim(),
        prefijo_establecimiento: form.prefijo_establecimiento,
        prefijo_punto_emision: form.prefijo_punto_emision,
        prefijo_tipo_doc: form.prefijo_tipo_doc,
        correlativo_actual: next,
        tasa_isv_15: rate15,
        tasa_isv_18: rate18,
        texto_legal: form.texto_legal.trim() || null,
        updated_at: new Date().toISOString(),
      };

      const result = config?.id
        ? await supabase.from("datos_facturacion").update(payload).eq("id", config.id)
        : await supabase.from("datos_facturacion").insert(payload);
      if (result.error) throw result.error;

      await queryClient.invalidateQueries({ queryKey: ["datos_facturacion"] });
      toast({ title: "Configuración fiscal guardada" });
    } catch (error: any) {
      toast({
        title: "No se pudo guardar la configuración fiscal",
        description: error?.message ?? String(error),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }

  const nextNumber = `${form.prefijo_establecimiento || "000"}-${form.prefijo_punto_emision || "001"}-${form.prefijo_tipo_doc || "01"}-${String(Number(form.correlativo_actual) || 1).padStart(8, "0")}`;

  return (
    <div className="p-4 lg:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <ShieldCheck className="h-6 w-6" />
            Configuración Fiscal / SAR
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Datos del emisor, autorización vigente y numeración de facturas.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Datos del emisor</CardTitle>
            <CardDescription>
              Se guardan como snapshot en cada factura emitida.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span>Razón social / nombre legal *</span>
              <Input value={form.nombre} onChange={(e) => update("nombre", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Nombre comercial para factura</span>
              <Input value={form.nombre_comercial} onChange={(e) => update("nombre_comercial", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm">
              <span>RTN del emisor (14 dígitos) *</span>
              <Input value={form.rtn} maxLength={14} onChange={(e) => update("rtn", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm md:col-span-2">
              <span>Dirección</span>
              <Textarea value={form.direccion} onChange={(e) => update("direccion", e.target.value)} rows={2} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Teléfono</span>
              <Input value={form.telefono} onChange={(e) => update("telefono", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Correo</span>
              <Input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm md:col-span-2">
              <span>Sucursal / punto de emisión</span>
              <Input value={form.sucursal} onChange={(e) => update("sucursal", e.target.value)} />
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Hash className="h-5 w-5" />
              Autorización y correlativo
            </CardTitle>
            <CardDescription>
              La emisión se bloquea cuando vence el CAI, se agota el rango o el correlativo ya fue utilizado.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <label className="space-y-1 text-sm md:col-span-2">
              <span>CAI *</span>
              <Input className="font-mono" value={form.cai} onChange={(e) => update("cai", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Rango autorizado inicial *</span>
              <Input className="font-mono" placeholder="000-001-01-00000001" value={form.rango_inicio} onChange={(e) => update("rango_inicio", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Rango autorizado final *</span>
              <Input className="font-mono" placeholder="000-001-01-99999999" value={form.rango_fin} onChange={(e) => update("rango_fin", e.target.value)} />
            </label>
            <div className="grid grid-cols-3 gap-3 md:col-span-2">
              <label className="space-y-1 text-sm">
                <span>Establecimiento</span>
                <Input maxLength={3} value={form.prefijo_establecimiento} onChange={(e) => update("prefijo_establecimiento", e.target.value)} />
              </label>
              <label className="space-y-1 text-sm">
                <span>Punto de emisión</span>
                <Input maxLength={3} value={form.prefijo_punto_emision} onChange={(e) => update("prefijo_punto_emision", e.target.value)} />
              </label>
              <label className="space-y-1 text-sm">
                <span>Tipo documento</span>
                <Input maxLength={2} value={form.prefijo_tipo_doc} onChange={(e) => update("prefijo_tipo_doc", e.target.value)} />
              </label>
            </div>
            <label className="space-y-1 text-sm">
              <span>Próximo correlativo *</span>
              <Input type="number" min={1} step={1} value={form.correlativo_actual} onChange={(e) => update("correlativo_actual", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="flex items-center gap-1">
                <CalendarDays className="h-4 w-4" /> Fecha límite de emisión *
              </span>
              <Input type="date" value={form.fecha_limite} onChange={(e) => update("fecha_limite", e.target.value)} />
            </label>
            <p className="rounded-md bg-muted p-3 font-mono text-sm md:col-span-2">
              Próxima factura: {nextNumber}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Parámetros fiscales y pie de factura</CardTitle>
            <CardDescription>
              Se copian a cada comprobante; cambiar estos valores no altera facturas pasadas.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span>Tasa ISV para gravado 15 (%)</span>
              <Input type="number" min={0} max={100} step={0.01} value={form.tasa_isv_15} onChange={(e) => update("tasa_isv_15", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Tasa ISV para gravado 18 (%)</span>
              <Input type="number" min={0} max={100} step={0.01} value={form.tasa_isv_18} onChange={(e) => update("tasa_isv_18", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm md:col-span-2">
              <span>Texto legal / pie requerido</span>
              <Textarea rows={3} value={form.texto_legal} onChange={(e) => update("texto_legal", e.target.value)} />
            </label>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={saveFiscalConfig} disabled={saving || isLoading} className="gap-2">
            <Save className="h-4 w-4" />
            {saving ? "Guardando..." : "Guardar configuración fiscal"}
          </Button>
        </div>
      </div>
    </div>
  );
}
