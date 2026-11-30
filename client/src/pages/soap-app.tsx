import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Globe2, Mail, MapPin, Pencil, Phone } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, AreaChart, Area, LineChart, Line, Legend } from "recharts";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { HondurasHolidaysWidget } from "@/components/honduras-holidays-widget";
import { WeatherMarineWidget } from "@/components/weather-marine-widget";
import { loadBatchStock } from "@/pages/operational-pages";

type Field = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "boolean" | "select";
  options?: string[];
  required?: boolean;
};

type DataPageProps = {
  title: string;
  description?: string;
  table: string;
  fields: Field[];
  orderBy?: string;
  readOnly?: boolean;
  rpcAction?: { name: string; label: string };
};

const money = (value: unknown) =>
  new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" }).format(Number(value || 0));

type SocialNetwork = {
  label: string;
  url: string | null;
  platform: "TikTok" | "Facebook" | "Instagram";
};

function SocialNetworkPreview({ network }: { network: SocialNetwork }) {
  const embedContainer = useRef<HTMLDivElement>(null);
  const parsedUrl = network.url ? new URL(network.url) : null;
  const instagramPost = network.platform === "Instagram"
    ? parsedUrl?.pathname.match(/^\/(p|reel|tv)\/([^/]+)/i)
    : null;
  const tiktokVideo = network.platform === "TikTok"
    ? parsedUrl?.pathname.match(/\/video\/(\d+)/)
    : null;
  const isTikTokVideo = Boolean(tiktokVideo);
  const tiktokUsername = network.platform === "TikTok"
    ? parsedUrl?.pathname.match(/^\/@([^/]+)/)?.[1]
    : null;
  const isInstagramProfile = network.platform === "Instagram" && !instagramPost;

  useEffect(() => {
    if (!embedContainer.current) return;
    const scriptUrl = tiktokUsername && !isTikTokVideo
      ? "https://www.tiktok.com/embed.js"
      : instagramPost
        ? "https://www.instagram.com/embed.js"
        : null;
    if (!scriptUrl) return;
    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    embedContainer.current.appendChild(script);
    return () => script.remove();
  }, [tiktokUsername, isTikTokVideo, Boolean(instagramPost)]);

  let embedUrl: string | null = null;
  if (network.url && network.platform === "Facebook") {
    embedUrl = `https://www.facebook.com/plugins/page.php?href=${encodeURIComponent(network.url)}&tabs=timeline&width=500&height=520&small_header=false&adapt_container_width=true&hide_cover=false&show_facepile=true`;
  } else if (instagramPost) {
    embedUrl = `${parsedUrl!.origin}/${instagramPost[1]}/${instagramPost[2]}/embed/`;
  } else if (tiktokVideo) {
    embedUrl = `https://www.tiktok.com/player/v1/${tiktokVideo[1]}?music_info=1&description=1`;
  }

  return (
    <section className="overflow-hidden rounded-xl border bg-background">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <div className="flex items-center gap-3">
          <span className={`grid h-10 w-10 place-items-center rounded-xl text-lg font-bold text-white ${
            network.platform === "Facebook" ? "bg-[#1877F2]" :
              network.platform === "Instagram" ? "bg-gradient-to-br from-fuchsia-500 via-rose-500 to-amber-400" :
                "bg-black"
          }`}>
            {network.platform === "Facebook" ? "f" : network.platform === "Instagram" ? "◎" : "♪"}
          </span>
          <div>
          <h3 className="font-semibold">{network.label}</h3>
          <p className="text-xs text-muted-foreground">{network.url ? "Vista previa" : "Enlace pendiente"}</p>
          </div>
        </div>
        {network.url && (
          <a href={network.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            Abrir perfil <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
      {!network.url ? (
        <div className="flex min-h-[220px] flex-col items-center justify-center bg-muted/30 p-8 text-center">
          <p className="font-medium">Agrega el enlace de {network.platform}</p>
          <p className="mt-1 text-sm text-muted-foreground">Usa “Editar configuración” para vincular esta red.</p>
        </div>
      ) : embedUrl && network.platform === "Instagram" ? (
        <div ref={embedContainer} className="flex justify-center overflow-auto bg-muted/20 p-3">
          <blockquote
            className="instagram-media"
            data-instgrm-permalink={network.url}
            data-instgrm-version="14"
            style={{ background: "#fff", border: 0, borderRadius: 3, margin: "0 auto", maxWidth: 540, minWidth: 326, padding: 0, width: "calc(100% - 2px)" }}
          >
            <a href={network.url} target="_blank" rel="noopener noreferrer">Ver esta publicación en Instagram</a>
          </blockquote>
        </div>
      ) : embedUrl ? (
        <iframe
          src={embedUrl}
          title={`Vista previa de ${network.label}`}
          loading="lazy"
          className="block h-[520px] w-full border-0 bg-muted"
          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
          allowFullScreen
        />
      ) : network.platform === "TikTok" && tiktokUsername ? (
        <div ref={embedContainer} className="flex min-h-[520px] justify-center overflow-auto bg-muted/40 p-3">
          <blockquote
            className="tiktok-embed"
            cite={network.url}
            data-unique-id={tiktokUsername}
            data-embed-type="creator"
            style={{ maxWidth: 720, minWidth: 288, margin: 0 }}
          >
            <section>
              <a href={network.url} target="_blank" rel="noopener noreferrer">@{tiktokUsername}</a>
            </section>
          </blockquote>
        </div>
      ) : isInstagramProfile ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center bg-gradient-to-br from-fuchsia-500 via-rose-500 to-amber-400 p-8 text-center text-white">
          <div className="grid h-20 w-20 place-items-center rounded-[1.6rem] border-2 border-white/80 bg-white/15 text-4xl font-light">◎</div>
          <p className="mt-5 text-lg font-semibold">Instagram</p>
          <p className="mt-1 break-all text-sm text-white/90">{parsedUrl?.pathname.replace(/^\/|\/$/g, "")}</p>
          <p className="mt-4 max-w-xs text-sm text-white/90">
            Instagram no permite insertar perfiles completos. Para mostrar una publicación aquí, configura un enlace a una publicación o reel.
          </p>
          <a href={network.url} target="_blank" rel="noopener noreferrer" className="mt-5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-white/90">
            Ver perfil
          </a>
        </div>
      ) : (
        <div className="flex min-h-[320px] flex-col items-center justify-center bg-muted/40 p-8 text-center">
          <Globe2 className="h-10 w-10 text-muted-foreground" />
          <p className="mt-3 font-medium">No se pudo generar la vista previa</p>
          <p className="mt-1 text-sm text-muted-foreground">Revisa que el enlace corresponda a un perfil público.</p>
        </div>
      )}
    </section>
  );
}

export function DataPage({
  title,
  description,
  table,
  fields,
  orderBy = "created_at",
  readOnly = false,
  rpcAction,
}: DataPageProps) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [search, setSearch] = useState("");

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.from(table).select("*").order(orderBy, { ascending: false });
    if (error) toast({ title: `No se pudo cargar ${title}`, description: error.message, variant: "destructive" });
    setRows(data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [table]);

  const startCreate = () => {
    const defaults: Record<string, any> = {};
    fields.forEach((field) => {
      defaults[field.name] = field.type === "boolean" ? true : field.type === "number" ? 0 : "";
    });
    setEditing(null);
    setForm(defaults);
    setOpen(true);
  };

  const startEdit = (row: any) => {
    const defaults: Record<string, any> = {};
    fields.forEach((field) => {
      defaults[field.name] = row[field.name] ?? (field.type === "boolean" ? false : "");
    });
    setEditing(row);
    setForm(defaults);
    setOpen(true);
  };

  const save = async () => {
    for (const field of fields) {
      if (field.required && (form[field.name] === "" || form[field.name] === null || form[field.name] === undefined)) {
        toast({ title: "Completa los campos requeridos", variant: "destructive" });
        return;
      }
    }

    const payload = { ...form };
    fields.forEach((field) => {
      if (field.type === "number" && payload[field.name] !== "") payload[field.name] = Number(payload[field.name]);
    });

    const result = editing
      ? await supabase.from(table).update(payload).eq("id", editing.id)
      : await supabase.from(table).insert(payload);

    if (result.error) {
      toast({ title: "No se pudo guardar", description: result.error.message, variant: "destructive" });
      return;
    }
    toast({ title: editing ? "Registro actualizado" : "Registro creado" });
    setOpen(false);
    await load();
  };

  const remove = async (row: any) => {
    if (!confirm("¿Eliminar este registro?")) return;
    const { error } = await supabase.from(table).delete().eq("id", row.id);
    if (error) toast({ title: "No se pudo eliminar", description: error.message, variant: "destructive" });
    else await load();
  };

  const runRpc = async (row: any) => {
    if (!rpcAction) return;
    const { error } = await supabase.rpc(rpcAction.name, { p_take_id: row.id, p_access_code: "8863" });
    if (error) toast({ title: "No se pudo ejecutar la acción", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Acción completada" });
      await load();
    }
  };

  const visibleFields = useMemo(() => fields, [fields]);
  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) => visibleFields.some((field) => String(row[field.name] ?? "").toLowerCase().includes(query)));
  }, [rows, search, visibleFields]);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          {description && <p className="text-sm text-muted-foreground mt-1">{description}</p>}
        </div>
        {!readOnly && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button onClick={startCreate}>Nuevo</Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto">
              <DialogHeader><DialogTitle>{editing ? "Editar" : "Crear"} {title}</DialogTitle></DialogHeader>
              <div className="grid gap-4 sm:grid-cols-2">
                {fields.map((field) => (
                  <div key={field.name} className={field.type === "text" ? "sm:col-span-2" : ""}>
                    <label className="text-sm font-medium mb-1.5 block">{field.label}</label>
                    {field.type === "select" ? (
                      <Select value={String(form[field.name] ?? "")} onValueChange={(value) => setForm({ ...form, [field.name]: value })}>
                        <SelectTrigger><SelectValue placeholder="Seleccione..." /></SelectTrigger>
                        <SelectContent>
                          {(field.options || []).map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : field.type === "boolean" ? (
                      <Select value={form[field.name] ? "true" : "false"} onValueChange={(value) => setForm({ ...form, [field.name]: value === "true" })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="true">Sí</SelectItem><SelectItem value="false">No</SelectItem></SelectContent>
                      </Select>
                    ) : (
                      <Input
                        type={field.type || "text"}
                        value={form[field.name] ?? ""}
                        onChange={(event) => setForm({ ...form, [field.name]: event.target.value })}
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2 mt-2">
                <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
                <Button onClick={save}>Guardar</Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="max-w-sm">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Buscar en ${title.toLowerCase()}...`} />
      </div>

      <Card>
        <CardHeader><CardTitle>{loading ? "Cargando..." : `${filteredRows.length} registro(s)`}</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {filteredRows.length === 0 && !loading ? (
            <p className="text-sm text-muted-foreground py-8 text-center">No hay registros.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  {visibleFields.map((field) => <th key={field.name} className="py-3 px-2 font-medium">{field.label}</th>)}
                  {table === "materials" && <><th className="py-3 px-2 font-medium">Disponible</th><th className="py-3 px-2 font-medium">Costo existencias</th></>}
                  {table === "indirects" && <><th className="py-3 px-2 font-medium">Rendimiento</th><th className="py-3 px-2 font-medium">Costo existencias</th></>}
                  <th className="py-3 px-2 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr key={row.id} className="border-b last:border-0">
                    {visibleFields.map((field) => (
                      <td key={field.name} className="py-3 px-2 whitespace-nowrap">
                        {field.type === "number" && ["cost", "price", "amount", "total"].some((part) => field.name.includes(part))
                          ? money(row[field.name])
                          : field.type === "boolean"
                            ? (row[field.name] ? "Sí" : "No")
                            : String(row[field.name] ?? "—")}
                      </td>
                    ))}
                    {table === "materials" && <>
                      <td className="py-3 px-2 whitespace-nowrap">{Number(row.initial_stock || 0) + Number(row.purchased || 0) - Number(row.used || 0)} {row.unit}</td>
                      <td className="py-3 px-2 whitespace-nowrap">{money(Number(row.unit_cost || 0) * (Number(row.initial_stock || 0) + Number(row.purchased || 0)))}</td>
                    </>}
                    {table === "indirects" && <>
                      <td className="py-3 px-2 whitespace-nowrap">{Number(row.consumption_per_soap || 0) > 0 ? (Number(row.stock || 0) / Number(row.consumption_per_soap)).toFixed(1) : "—"} jabones</td>
                      <td className="py-3 px-2 whitespace-nowrap">{money(Number(row.unit_cost || 0) * Number(row.stock || 0))}</td>
                    </>}
                    <td className="py-3 px-2">
                      <div className="flex gap-2">
                        {rpcAction && <Button size="sm" variant="secondary" onClick={() => runRpc(row)}>{rpcAction.label}</Button>}
                        {!readOnly && <Button size="sm" variant="outline" onClick={() => startEdit(row)}>Editar</Button>}
                        {!readOnly && <Button size="sm" variant="destructive" onClick={() => remove(row)}>Eliminar</Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function DashboardPage() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [soapStock, setSoapStock] = useState(0);
  const [financial, setFinancial] = useState({
    sales: [] as any[],
    expenses: [] as any[],
    purchases: [] as any[],
    loans: [] as any[],
    repayments: [] as any[],
    consignments: [] as any[],
    consignmentSales: [] as any[],
    liquidations: [] as any[],
    consignmentPayments: [] as any[],
  });
  const { toast } = useToast();
  useEffect(() => {
    Promise.all([
      "batches", "sales", "web_orders", "expenses",
    ].map(async (table) => {
      let request = supabase.from(table).select("*", { count: "exact", head: true });
      if (table === "web_orders") request = request.eq("status", "pending");
      const { count } = await request;
      return [table, count || 0] as const;
    })).then((entries) => setCounts(Object.fromEntries(entries)));
    loadBatchStock().then((inventory) => {
      if (inventory.error) {
        toast({ title: "No se pudo cargar el stock de jabones", description: inventory.error.message, variant: "destructive" });
        return;
      }
      const linkedBatches = new Set(inventory.links.map((link: any) => link.batch_id));
      setSoapStock(Array.from(linkedBatches).reduce(
        (total, batchId) => total + Number(inventory.availableByBatch.get(batchId) || 0),
        0,
      ));
    });
    Promise.all([
      supabase.from("sales").select("invoice_date,total,payment_status,sale_items(quantity)").eq("status","issued").order("invoice_date"),
      supabase.from("expenses").select("expense_date,amount"),
      supabase.from("purchases").select("purchase_date,total"),
      supabase.from("business_loans").select("id,principal,loan_date"),
      supabase.from("business_loan_repayments").select("business_loan_id,amount,payment_date"),
      supabase.from("consignments").select("id,code,delivery_date,status,gross_total,created_at"),
      supabase.from("consignment_sales").select("id,report_date,gross_total,discount_total,commission_total,business_total"),
      supabase.from("consignment_liquidations").select("id,liquidated_at,gross_total,commission_total,business_total,paid_total,balance_total,status"),
      supabase.from("consignment_payments").select("id,payment_date,amount,payment_method"),
    ]).then(([sales, expenses, purchases, loans, repayments, consignments, consignmentSales, liquidations, consignmentPayments]) => setFinancial({
      sales: sales.data || [],
      expenses: expenses.data || [],
      purchases: purchases.data || [],
      loans: loans.data || [],
      repayments: repayments.data || [],
      consignments: consignments.data || [],
      consignmentSales: consignmentSales.data || [],
      liquidations: liquidations.data || [],
      consignmentPayments: consignmentPayments.data || [],
    }));
  }, []);

  const salesTotal = financial.sales.reduce((sum, item) => sum + Number(item.total || 0), 0);
  const expensesTotal = financial.expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const purchasesTotal = financial.purchases.reduce((sum, item) => sum + Number(item.total || 0), 0);
  const loanOutstanding = financial.loans.reduce((sum, loan) => {
    const repaid = financial.repayments.filter((item) => item.business_loan_id === loan.id).reduce((total, item) => total + Number(item.amount || 0), 0);
    return sum + Math.max(Number(loan.principal || 0) - repaid, 0);
  }, 0);
  const currentMonth = new Date().toISOString().slice(0, 7);
  const soapsSoldThisMonth = financial.sales
    .filter((sale) => sale.invoice_date?.slice(0, 7) === currentMonth)
    .reduce((sum, sale) => sum + (sale.sale_items || []).reduce(
      (saleTotal: number, item: any) => saleTotal + Number(item.quantity || 0),
      0,
    ), 0);
  const monthlyMap: Record<string, { month: string; ventas: number; gastos: number; compras: number }> = {};
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - index));
    return date.toISOString().slice(0, 7);
  });
  months.forEach((month) => { monthlyMap[month] = { month, ventas: 0, gastos: 0, compras: 0 }; });
  financial.sales.forEach((item) => { const month = item.invoice_date?.slice(0, 7); if (monthlyMap[month]) monthlyMap[month].ventas += Number(item.total || 0); });
  financial.expenses.forEach((item) => { const month = item.expense_date?.slice(0, 7); if (monthlyMap[month]) monthlyMap[month].gastos += Number(item.amount || 0); });
  financial.purchases.forEach((item) => { const month = item.purchase_date?.slice(0, 7); if (monthlyMap[month]) monthlyMap[month].compras += Number(item.total || 0); });
  const monthlyData = months.map((month) => monthlyMap[month]);
  const paid = financial.sales.filter((item) => item.payment_status === "paid").reduce((sum, item) => sum + Number(item.total || 0), 0);
  const pending = financial.sales.filter((item) => item.payment_status === "pending").reduce((sum, item) => sum + Number(item.total || 0), 0);
  const lost = financial.sales.filter((item) => item.payment_status === "lost").reduce((sum, item) => sum + Number(item.total || 0), 0);
  const paymentData = [
    { name: "Pagadas", value: paid, color: "#16a34a" },
    { name: "Pendientes", value: pending, color: "#d97706" },
    { name: "Incobrables", value: lost, color: "#dc2626" },
  ];

  const consignmentSalesTotal = financial.consignmentSales.reduce((sum, item) => sum + Number(item.gross_total || 0), 0);
  const consignmentCommission = financial.consignmentSales.reduce((sum, item) => sum + Number(item.commission_total || 0), 0);
  const consignmentBusiness = financial.consignmentSales.reduce((sum, item) => sum + Number(item.business_total || 0), 0);
  const consignmentBalance = financial.liquidations
    .filter((item) => item.status !== "paid" && item.status !== "cancelled")
    .reduce((sum, item) => sum + Number(item.balance_total || 0), 0);
  const consignmentPaid = financial.consignmentPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const consignmentActive = financial.consignments.filter((item) => item.status === "active").length;
  const netBalance = salesTotal - expensesTotal - purchasesTotal;
  const grossMargin = salesTotal > 0 ? ((salesTotal - purchasesTotal) / salesTotal) * 100 : 0;
  const receivables = pending + consignmentBalance;

  const consignmentMonthlyMap: Record<string, { month: string; ventas: number; cobrado: number; porCobrar: number }> = {};
  months.forEach((month) => {
    consignmentMonthlyMap[month] = { month, ventas: 0, cobrado: 0, porCobrar: 0 };
  });
  financial.consignmentSales.forEach((item) => {
    const month = item.report_date?.slice(0, 7);
    if (consignmentMonthlyMap[month]) consignmentMonthlyMap[month].ventas += Number(item.gross_total || 0);
  });
  financial.consignmentPayments.forEach((item) => {
    const month = item.payment_date?.slice(0, 7);
    if (consignmentMonthlyMap[month]) consignmentMonthlyMap[month].cobrado += Number(item.amount || 0);
  });
  financial.liquidations.forEach((item) => {
    const month = item.liquidated_at?.slice(0, 7);
    if (consignmentMonthlyMap[month] && item.status !== "paid" && item.status !== "cancelled") {
      consignmentMonthlyMap[month].porCobrar += Number(item.balance_total || 0);
    }
  });
  const consignmentMonthlyData = months.map((month) => consignmentMonthlyMap[month]);

  const cards = [
    ["Jabones en stock", soapStock, "Unidades disponibles"],
    ["Jabones vendidos este mes", soapsSoldThisMonth, "Unidades vendidas"],
    ["Lotes", counts.batches, "Lotes producidos"],
    ["Ventas", counts.sales, "Comprobantes y borradores"],
    ["Pedidos web", counts.web_orders, "Pendientes sin reservar"],
    ["Gastos", counts.expenses, "Gastos registrados"],
  ];
  return (
    <div className="p-4 md:p-6 space-y-6">
      <div><h1 className="text-2xl font-bold">Dashboard</h1><p className="text-muted-foreground text-sm">Resumen operativo y financiero de producción y ventas</p></div>
      <WeatherMarineWidget />
      <HondurasHolidaysWidget />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([title, count, subtitle]) => (
          <Card key={String(title)}><CardHeader><CardTitle className="text-sm text-muted-foreground">{String(title)}</CardTitle></CardHeader><CardContent><div className="text-3xl font-bold">{String(count)}</div><p className="text-xs text-muted-foreground mt-1">{String(subtitle)}</p></CardContent></Card>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Ventas totales", salesTotal],
          ["Gastos", expensesTotal],
          ["Compras", purchasesTotal],
          ["Valor prestado pendiente", loanOutstanding],
        ].map(([title, value]) => (
          <Card key={String(title)}><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">{String(title)}</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{money(value)}</p></CardContent></Card>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Balance operativo", netBalance],
          ["Margen bruto", grossMargin],
          ["Por cobrar", receivables],
          ["Cobrado en consignación", consignmentPaid],
        ].map(([title, value]) => (
          <Card key={String(title)}>
            <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">{String(title)}</CardTitle></CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{String(title) === "Margen bruto" ? `${Number(value).toFixed(1)}%` : money(value)}</p>
              <p className="text-xs text-muted-foreground mt-1">{String(title) === "Balance operativo" ? "Ventas menos gastos y compras" : String(title) === "Margen bruto" ? "Ventas menos compras sobre ventas" : "Saldo disponible según estados registrados"}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Flujo financiero de últimos 6 meses</CardTitle></CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyData}>
                <defs>
                  <linearGradient id="ventasArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#d97706" stopOpacity={0.5}/>
                    <stop offset="95%" stopColor="#d97706" stopOpacity={0.05}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip formatter={(value) => money(value)} />
                <Legend />
                <Area type="monotone" dataKey="ventas" name="Ventas" stroke="#d97706" fill="url(#ventasArea)" />
                <Line type="monotone" dataKey="gastos" name="Gastos" stroke="#dc2626" strokeWidth={2} />
                <Line type="monotone" dataKey="compras" name="Compras" stroke="#2563eb" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Resumen de cuentas por cobrar</CardTitle></CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={[
                  { name: "Ventas pendientes", value: pending, color: "#d97706" },
                  { name: "Consignaciones", value: consignmentBalance, color: "#7c3aed" },
                  { name: "Préstamos", value: loanOutstanding, color: "#2563eb" },
                ]} dataKey="value" nameKey="name" outerRadius={95} paddingAngle={4}>
                  {[
                    { name: "Ventas pendientes", value: pending, color: "#d97706" },
                    { name: "Consignaciones", value: consignmentBalance, color: "#7c3aed" },
                    { name: "Préstamos", value: loanOutstanding, color: "#2563eb" },
                  ].map((item) => <Cell key={item.name} fill={item.color} />)}
                </Pie>
                <Tooltip formatter={(value) => money(value)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Ventas, gastos y compras últimos 6 meses</CardTitle></CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip formatter={(value) => money(value)} />
                <Bar dataKey="ventas" name="Ventas" fill="#d97706" />
                <Bar dataKey="gastos" name="Gastos" fill="#dc2626" />
                <Bar dataKey="compras" name="Compras" fill="#2563eb" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Estado de ventas</CardTitle></CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={paymentData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                  {paymentData.map((item) => <Cell key={item.name} fill={item.color} />)}
                </Pie>
                <Tooltip formatter={(value) => money(value)} />
              </PieChart>
            </ResponsiveContainer>
            <div className="grid gap-1 text-sm">{paymentData.map((item) => <div key={item.name} className="flex justify-between"><span>{item.name}</span><strong>{money(item.value)}</strong></div>)}</div>
          </CardContent>
        </Card>
      </div>
      <div>
        <div className="mb-3">
          <h2 className="text-lg font-bold">Consignaciones</h2>
          <p className="text-sm text-muted-foreground">Ventas, comisiones, cobros y saldos pendientes</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {[
            ["Consignaciones activas", consignmentActive],
            ["Ventas consignadas", consignmentSalesTotal],
            ["Comisiones", consignmentCommission],
            ["Ingreso del negocio", consignmentBusiness],
            ["Saldo por cobrar", consignmentBalance],
          ].map(([title, value]) => (
            <Card key={String(title)}>
              <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">{String(title)}</CardTitle></CardHeader>
              <CardContent>
                <p className="text-xl font-bold">{typeof value === "number" && String(title).includes("Consignaciones activas") ? value : money(value)}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Movimiento mensual de consignaciones</CardTitle></CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={consignmentMonthlyData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip formatter={(value) => money(value)} />
                <Legend />
                <Line type="monotone" dataKey="ventas" name="Ventas" stroke="#7c3aed" strokeWidth={3} />
                <Line type="monotone" dataKey="cobrado" name="Cobrado" stroke="#16a34a" strokeWidth={2} />
                <Line type="monotone" dataKey="porCobrar" name="Por cobrar" stroke="#dc2626" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Distribución de cobros</CardTitle></CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={[
                    { name: "Cobrado", value: consignmentPaid, color: "#16a34a" },
                    { name: "Saldo pendiente", value: consignmentBalance, color: "#7c3aed" },
                  ]}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={45}
                  outerRadius={95}
                  label
                >
                  <Cell fill="#16a34a" />
                  <Cell fill="#7c3aed" />
                </Pie>
                <Tooltip formatter={(value) => money(value)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function SettingsPage({
  title,
  description,
  fields,
}: {
  title: string;
  description: string;
  fields: Field[];
}) {
  const { toast } = useToast();
  const [values, setValues] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const isWebSettings = fields.some((field) => field.name === "tiktok_url");

  useEffect(() => {
    let active = true;
    supabase
      .from("web_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          toast({ title: "No se pudieron cargar las configuraciones", description: error.message, variant: "destructive" });
        } else if (data) {
          setValues(data);
        } else {
          toast({ title: "No existe la configuración del negocio", variant: "destructive" });
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const save = async () => {
    setSaving(true);
    const payload = Object.fromEntries(fields.map((field) => [field.name, values[field.name] ?? ""]));
    const { error } = await supabase.from("web_settings").update(payload).eq("id", 1);
    setSaving(false);
    if (error) {
      toast({ title: "No se pudieron guardar las configuraciones", description: error.message, variant: "destructive" });
      return;
    }
    if (isWebSettings) setEditorOpen(false);
    toast({ title: "Configuración guardada" });
  };

  const updateLogo = async () => {
    if (!logoFile) {
      toast({ title: "Selecciona una imagen para actualizar el logo", variant: "destructive" });
      return;
    }
    if (!logoFile.type.startsWith("image/") || logoFile.size > 5 * 1024 * 1024) {
      toast({ title: "El logo debe ser una imagen de máximo 5 MB", variant: "destructive" });
      return;
    }
    setUploadingLogo(true);
    const safeName = logoFile.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const { data: uploaded, error: uploadError } = await supabase.storage
      .from("jabon")
      .upload(`business-logo/${crypto.randomUUID()}-${safeName}`, logoFile, { contentType: logoFile.type });
    if (uploadError) {
      setUploadingLogo(false);
      toast({ title: "No se pudo subir el logo", description: uploadError.message, variant: "destructive" });
      return;
    }
    const { error } = await supabase.from("web_settings").update({ logo_path: uploaded.path }).eq("id", 1);
    setUploadingLogo(false);
    if (error) {
      toast({ title: "La imagen se subió, pero no se pudo guardar su configuración", description: error.message, variant: "destructive" });
      return;
    }
    setValues((current) => ({ ...current, logo_path: uploaded.path }));
    setLogoFile(null);
    window.dispatchEvent(new CustomEvent("web-settings-logo-updated", { detail: { logo_path: uploaded.path } }));
    toast({ title: "Logo actualizado" });
  };

  const currentLogoUrl = values.logo_path
    ? /^https?:\/\//i.test(values.logo_path) ? values.logo_path : supabase.storage.from("jabon").getPublicUrl(values.logo_path).data.publicUrl
    : null;

  const renderSettingsFields = () => (
    <>
      {fields.some((field) => field.name === "logo_path") && (
        <section className="space-y-3 sm:col-span-2">
          <label className="block text-sm font-medium">Logo de Fragancia y Miel</label>
          <div className="flex flex-wrap items-center gap-4">
            {currentLogoUrl ? (
              <img src={currentLogoUrl} alt="Logo actual" className="h-28 w-28 rounded-lg border bg-background object-contain p-2" />
            ) : (
              <div className="flex h-28 w-28 items-center justify-center rounded-lg border bg-muted text-sm text-muted-foreground">Sin logo</div>
            )}
            <div className="space-y-2">
              <Input type="file" accept="image/*" onChange={(event) => setLogoFile(event.target.files?.[0] || null)} />
              <Button type="button" onClick={updateLogo} disabled={uploadingLogo || loading}>
                {uploadingLogo ? "Actualizando..." : "Actualizar logo"}
              </Button>
            </div>
          </div>
        </section>
      )}
      {fields.filter((field) => field.name !== "logo_path").map((field) => (
        <div key={field.name} className={field.name === "about_text" ? "sm:col-span-2" : ""}>
          <label className="mb-1.5 block text-sm font-medium">{field.label}</label>
          {field.name === "about_text" ? (
            <Textarea rows={5} value={values[field.name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))} />
          ) : (
            <Input
              type={field.name.endsWith("_url") ? "url" : "text"}
              value={values[field.name] ?? ""}
              onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
            />
          )}
        </div>
      ))}
    </>
  );

  const socialNetworks = [
    { field: "tiktok_url", label: "TikTok", platform: "TikTok" as const, domain: "tiktok.com" },
    { field: "facebook_url", label: "Facebook", platform: "Facebook" as const, domain: "facebook.com" },
    { field: "instagram_url", label: "Instagram", platform: "Instagram" as const, domain: "instagram.com" },
  ].map(({ field, label, platform, domain }): SocialNetwork => {
    const rawUrl = values[field];
    let safeUrl: string | null = null;
    try {
      if (typeof rawUrl === "string" && rawUrl.trim()) {
        const url = new URL(rawUrl.trim());
        if (
          (url.protocol === "https:" || url.protocol === "http:") &&
          (url.hostname === domain || url.hostname.endsWith(`.${domain}`))
        ) safeUrl = url.href;
      }
    } catch {
      safeUrl = null;
    }
    return { label, url: safeUrl, platform };
  });

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-primary">Presencia digital</p>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        {isWebSettings && (
          <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
            <Button onClick={() => setEditorOpen(true)} disabled={loading} className="gap-2">
              <Pencil className="h-4 w-4" />
              Editar configuración
            </Button>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>Editar configuración web</DialogTitle>
              </DialogHeader>
              <div className="grid gap-5 py-2 sm:grid-cols-2">{renderSettingsFields()}</div>
              <div className="flex justify-end">
                <Button onClick={save} disabled={saving}>{saving ? "Guardando..." : "Guardar cambios"}</Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>
      {loading ? (
        <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">Cargando configuraciones...</CardContent></Card>
      ) : isWebSettings ? (
        <>
          <Card className="overflow-hidden border-primary/15 bg-gradient-to-br from-primary/10 via-card to-card">
            <CardContent className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center md:p-8">
              {currentLogoUrl ? (
                <img src={currentLogoUrl} alt="Logo del negocio" className="h-28 w-28 shrink-0 rounded-2xl border bg-background object-contain p-3 shadow-sm" />
              ) : (
                <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-2xl border bg-background text-muted-foreground">
                  <Globe2 className="h-10 w-10" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-primary">Catálogo público</p>
                <h2 className="mt-1 text-2xl font-bold">{values.business_name || "Nombre del negocio"}</h2>
                <p className="mt-2 text-muted-foreground">{values.tagline || "Agrega un eslogan para presentar tu negocio."}</p>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <Card>
              <CardHeader>
                <CardTitle>Información del negocio</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                {[
                  { label: "Teléfono", value: values.phone, icon: Phone },
                  { label: "Correo", value: values.email, icon: Mail },
                  { label: "Dirección", value: values.address, icon: MapPin },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className="flex items-start gap-3">
                    <span className="rounded-lg bg-primary/10 p-2 text-primary"><Icon className="h-4 w-4" /></span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
                      <p className="mt-1 break-words text-sm">{value || "No configurado"}</p>
                    </div>
                  </div>
                ))}
                <div className="border-t pt-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Acerca del negocio</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{values.about_text || "Agrega una descripción para contar más sobre tu negocio."}</p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Redes sociales</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Vistas integradas de los perfiles públicos vinculados al catálogo.
                </p>
              </CardHeader>
              <CardContent>
                <div className="grid gap-5">
                  {socialNetworks.map((network) => (
                    <SocialNetworkPreview key={network.label} network={network} />
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      ) : (
        <Card>
          <CardContent className="grid gap-5 pt-6 sm:grid-cols-2">
            {renderSettingsFields()}
            <div className="sm:col-span-2 flex justify-end">
              <Button onClick={save} disabled={saving}>{saving ? "Guardando..." : "Guardar cambios"}</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

type WebProduct = {
  id: string;
  name: string;
  image_path: string | null;
  benefits: string[];
  health_concerns: string[];
  composition: string[];
  usage_instructions: string;
  normal_price: number | null;
  promotion_price: number | null;
  active: boolean;
  sort_order: number;
};

const productFields: Field[] = [
  { name: "name", label: "Nombre del producto", required: true },
  { name: "normal_price", label: "Precio normal", type: "number" },
  { name: "promotion_price", label: "Precio promocional", type: "number" },
  { name: "active", label: "Visible en catálogo", type: "boolean" },
  { name: "sort_order", label: "Orden en catálogo", type: "number" },
];

const productImageUrl = (path: string | null) => {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return supabase.storage.from("jabon").getPublicUrl(path).data.publicUrl;
};

export function WebProductsPage() {
  const { toast } = useToast();
  const [products, setProducts] = useState<WebProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WebProduct | null>(null);
  const [values, setValues] = useState<Record<string, any>>({});
  const [benefits, setBenefits] = useState("");
  const [concerns, setConcerns] = useState("");
  const [composition, setComposition] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [productSearch, setProductSearch] = useState("");

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("web_products")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });
    if (error) {
      toast({ title: "No se pudo cargar el catálogo", description: error.message, variant: "destructive" });
    } else {
      setProducts((data || []) as WebProduct[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const begin = (product?: WebProduct) => {
    const next = product ?? {
      id: "",
      name: "",
      image_path: null,
      benefits: [],
      health_concerns: [],
      composition: [],
      usage_instructions: "",
      normal_price: null,
      promotion_price: null,
      active: true,
      sort_order: products.length,
    };
    setEditing(product ?? null);
    setValues(Object.fromEntries(productFields.map((field) => [field.name, (next as any)[field.name] ?? (field.type === "boolean" ? true : "")])));
    setValues((current) => ({ ...current, image_path: next.image_path, usage_instructions: next.usage_instructions }));
    setBenefits(next.benefits.join("\n"));
    setConcerns(next.health_concerns.join("\n"));
    setComposition(next.composition.join("\n"));
    setOpen(true);
  };

  const uploadImage = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Selecciona un archivo de imagen", variant: "destructive" });
      return;
    }
    setUploading(true);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `products/${crypto.randomUUID()}-${safeName}`;
    const { data, error } = await supabase.storage.from("jabon").upload(path, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });
    setUploading(false);
    if (error) {
      toast({ title: "No se pudo subir la imagen", description: error.message, variant: "destructive" });
      return;
    }
    setValues((current) => ({ ...current, image_path: data.path }));
  };

  const save = async () => {
    if (!String(values.name || "").trim()) {
      toast({ title: "El nombre del producto es obligatorio", variant: "destructive" });
      return;
    }
    setSaving(true);
    const payload = {
      name: String(values.name).trim(),
      image_path: values.image_path || null,
      benefits: benefits.split("\n").map((item) => item.trim()).filter(Boolean),
      health_concerns: concerns.split("\n").map((item) => item.trim()).filter(Boolean),
      composition: composition.split("\n").map((item) => item.trim()).filter(Boolean),
      usage_instructions: values.usage_instructions || "",
      normal_price: values.normal_price === "" ? null : Number(values.normal_price),
      promotion_price: values.promotion_price === "" ? null : Number(values.promotion_price),
      active: Boolean(values.active),
      sort_order: Number(values.sort_order || 0),
    };
    const result = editing
      ? await supabase.from("web_products").update(payload).eq("id", editing.id)
      : await supabase.from("web_products").insert(payload);
    setSaving(false);
    if (result.error) {
      toast({ title: "No se pudo guardar el producto", description: result.error.message, variant: "destructive" });
      return;
    }
    toast({ title: editing ? "Producto actualizado" : "Producto creado" });
    setOpen(false);
    await load();
  };

  const remove = async (product: WebProduct) => {
    if (!confirm(`¿Eliminar "${product.name}" del catálogo?`)) return;
    const { error } = await supabase.from("web_products").delete().eq("id", product.id);
    if (error) toast({ title: "No se pudo eliminar el producto", description: error.message, variant: "destructive" });
    else await load();
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Productos web</h1>
          <p className="mt-1 text-sm text-muted-foreground">Catálogo, imágenes y precios de venta.</p>
        </div>
        <Button variant="outline" asChild><a href="https://fraganciaymiel.com/" target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Ver web</a></Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button onClick={() => begin()}>Nuevo producto</Button></DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader><DialogTitle>{editing ? "Editar producto" : "Nuevo producto"}</DialogTitle></DialogHeader>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <label className="text-sm font-medium">Imagen del producto</label>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  {values.image_path ? (
                    <img src={productImageUrl(values.image_path) || ""} alt={values.name || "Vista previa"} className="h-40 w-40 rounded-lg border object-cover" />
                  ) : (
                    <div className="flex h-40 w-40 items-center justify-center rounded-lg border bg-muted text-sm text-muted-foreground">Sin imagen</div>
                  )}
                  <div className="space-y-2">
                    <Input type="file" accept="image/*" disabled={uploading} onChange={(event) => uploadImage(event.target.files?.[0])} />
                    <p className="text-xs text-muted-foreground">{uploading ? "Subiendo imagen..." : "La imagen se guarda en el catálogo público."}</p>
                  </div>
                </div>
              </div>
              {productFields.map((field) => (
                <div key={field.name} className="space-y-1.5">
                  <label className="text-sm font-medium">{field.label}</label>
                  {field.type === "boolean" ? (
                    <Select value={values.active ? "true" : "false"} onValueChange={(value) => setValues({ ...values, active: value === "true" })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="true">Sí</SelectItem><SelectItem value="false">No</SelectItem></SelectContent>
                    </Select>
                  ) : (
                    <Input type={field.type === "number" ? "number" : "text"} value={values[field.name] ?? ""} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })} />
                  )}
                </div>
              ))}
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-sm font-medium">Beneficios (uno por línea)</label>
                <Textarea rows={3} value={benefits} onChange={(event) => setBenefits(event.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-sm font-medium">Necesidades de salud de la piel (una por línea)</label>
                <Textarea rows={3} value={concerns} onChange={(event) => setConcerns(event.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-sm font-medium">Composición (una por línea)</label>
                <Textarea rows={3} value={composition} onChange={(event) => setComposition(event.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-sm font-medium">Instrucciones de uso</label>
                <Textarea rows={3} value={values.usage_instructions ?? ""} onChange={(event) => setValues({ ...values, usage_instructions: event.target.value })} />
              </div>
            </div>
            <div className="mt-2 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button onClick={save} disabled={saving || uploading}>{saving ? "Guardando..." : "Guardar producto"}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <Input
        type="search"
        value={productSearch}
        onChange={(event) => setProductSearch(event.target.value)}
        placeholder="Buscar productos..."
        aria-label="Buscar productos web"
        className="max-w-md"
      />
      {loading ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Cargando catálogo...</p>
      ) : products.filter((product) => product.name.toLowerCase().includes(productSearch.trim().toLowerCase())).length === 0 ? (
        <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">{productSearch ? "No hay coincidencias." : "No hay productos en el catálogo."}</CardContent></Card>
      ) : (
        <div className="space-y-2">
          {products.filter((product) => product.name.toLowerCase().includes(productSearch.trim().toLowerCase())).map((product) => (
            <Card key={product.id} className="overflow-hidden">
              <div className="flex flex-wrap items-center gap-4 p-3">
              {product.image_path ? (
                <img src={productImageUrl(product.image_path) || ""} alt={product.name} className="h-20 w-20 rounded-md border object-cover" />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-md border bg-muted text-xs text-muted-foreground">Sin imagen</div>
              )}
              <div className="min-w-48 flex-1">
              <CardHeader className="p-0 pb-2">
                <CardTitle className="line-clamp-1 text-base">{product.name}</CardTitle>
                <p className="text-xs text-muted-foreground">{product.active ? "Visible en tienda" : "Oculto en tienda"}</p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="flex items-baseline gap-2">
                  {product.promotion_price !== null && <span className="text-base font-bold">{money(product.promotion_price)}</span>}
                  {product.normal_price !== null && <span className={product.promotion_price !== null ? "text-xs text-muted-foreground line-through" : "text-base font-bold"}>{money(product.normal_price)}</span>}
                </div>
              </CardContent>
              </div>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => begin(product)}>Editar</Button>
                  <Button size="sm" variant="destructive" onClick={() => remove(product)}>Eliminar</Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
