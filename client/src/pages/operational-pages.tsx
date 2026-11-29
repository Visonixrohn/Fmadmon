import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { BankAccountField } from "@/components/bank-account-field";
import { Check, ChevronsUpDown, ClipboardList, Eye, FilePlus2, Pencil, Printer, Search, Trash2 } from "lucide-react";
import { useReactToPrint } from "react-to-print";
import { Link } from "wouter";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  calcularTotales,
  fetchPrintBranding,
  getBusinessLogoUrl,
  getBusinessName,
  getInvoiceFiscalRates,
  getLabelGravamen,
  PrintFactura,
  type LineaItem,
  type PrintBranding,
  type TipoGravamen,
} from "@/lib/factura-print";

const currency = (value: number | string | null | undefined) =>
  new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" }).format(Number(value || 0));

const today = () => new Date().toISOString().slice(0, 10);
const paymentMethods = ["cash", "transfer", "card", "other"] as const;
const paymentMethodLabels: Record<string, string> = {
  cash: "Efectivo", transfer: "Transferencia", card: "Tarjeta", other: "Otro",
};

type FinancialBalanceAccount = {
  code: string;
  account_type: string;
  opening_balance: number | string;
};

type FinancialBalanceEntry = {
  source_id: string;
  entry_date: string;
  amount: number | string;
  account_id: string | null;
  affects_balance: boolean;
};

async function loadFinancialBalanceEntries() {
  const pageSize = 1000;
  const entries: FinancialBalanceEntry[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("financial_journal")
      .select("source_id,entry_date,amount,account_id,affects_balance")
      .order("entry_date", { ascending: true })
      .order("source_id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) return { data: [] as FinancialBalanceEntry[], error };
    const page = (data || []) as FinancialBalanceEntry[];
    entries.push(...page);
    if (page.length < pageSize) return { data: entries, error: null };
  }
}

export type BatchStock = {
  id: string;
  recipe_id: string;
  recipe_name: string;
  code: string;
  quantity: number;
  inventory_adjustment: number;
  batch_date: string;
  created_at: string;
  total_cost: number;
  unit_cost: number;
};

export async function loadBatchStock() {
  const [batchesResult, linksResult, ordersResult, reservationsResult, salesResult] = await Promise.all([
    supabase.from("batches").select("id,recipe_id,recipe_name,code,quantity,inventory_adjustment,batch_date,created_at,total_cost,unit_cost").order("batch_date").order("created_at").order("id"),
    supabase.from("web_product_batches").select("web_product_id,batch_id"),
    supabase.from("web_orders").select("status,web_order_items(batch_id,quantity)"),
    supabase.from("manual_reservations").select("status,batch_allocations").eq("status", "active"),
    supabase.from("sales").select("status,sale_items(recipe_id,quantity)").eq("status", "issued"),
  ]);
  const error = batchesResult.error || linksResult.error || ordersResult.error || reservationsResult.error || salesResult.error;
  if (error) return { error, batches: [] as BatchStock[], links: [] as any[], availableByBatch: new Map<string, number>(), countedByBatch: new Map<string, number>() };

  const batches = (batchesResult.data || []) as BatchStock[];
  const links = linksResult.data || [];
  const reserved = new Map<string, number>();
  const addReserved = (id: string | null, quantity: number) => {
    if (id) reserved.set(id, (reserved.get(id) || 0) + Number(quantity || 0));
  };
  (ordersResult.data || []).forEach((order: any) => {
    if (order.status === "confirmed") {
      (order.web_order_items || []).forEach((item: any) => addReserved(item.batch_id, item.quantity));
    }
  });
  (reservationsResult.data || []).forEach((reservation: any) => {
    (reservation.batch_allocations || []).forEach((allocation: any) => addReserved(allocation.batch_id, allocation.quantity));
  });

  const soldByRecipe = new Map<string, number>();
  (salesResult.data || []).forEach((sale: any) => {
    (sale.sale_items || []).forEach((item: any) => {
      soldByRecipe.set(item.recipe_id, (soldByRecipe.get(item.recipe_id) || 0) + Number(item.quantity || 0));
    });
  });

  const availableByBatch = new Map<string, number>();
  const countedByBatch = new Map<string, number>();
  const grouped = new Map<string, BatchStock[]>();
  batches.forEach((batch) => {
    const group = grouped.get(batch.recipe_id) || [];
    group.push(batch);
    grouped.set(batch.recipe_id, group);
  });
  grouped.forEach((recipeBatches, recipeId) => {
    let previousFreeStock = 0;
    const totalSold = soldByRecipe.get(recipeId) || 0;
    recipeBatches.forEach((batch) => {
      const base = Number(batch.quantity) + Number(batch.inventory_adjustment || 0);
      const reservedQuantity = reserved.get(batch.id) || 0;
      const freeBeforeSales = Math.max(base - reservedQuantity, 0);
      const soldHere = Math.min(freeBeforeSales, Math.max(totalSold - previousFreeStock, 0));
      availableByBatch.set(batch.id, Math.max(freeBeforeSales - soldHere, 0));
      countedByBatch.set(batch.id, Math.max(base - soldHere, 0));
      previousFreeStock += freeBeforeSales;
    });
  });
  return { error: null, batches, links, availableByBatch, countedByBatch };
}

function PageTitle({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

export function PromotionCalendarPage() {
  const { toast } = useToast();
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ event_date: today(), activity: "", resources: "", objective: "" });

  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1);
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  const firstDayOffset = (monthStart.getDay() + 6) % 7;
  const days = Array.from({ length: firstDayOffset + monthEnd.getDate() }, (_, index) =>
    index < firstDayOffset ? null : index - firstDayOffset + 1,
  );

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("promotion_events")
      .select("*")
      .gte("event_date", `${monthKey}-01`)
      .lte("event_date", `${monthKey}-${String(monthEnd.getDate()).padStart(2, "0")}`)
      .order("event_date", { ascending: true });
    if (error) toast({ title: "No se pudo cargar el calendario", description: error.message, variant: "destructive" });
    else setEvents(data || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, [monthKey]);

  const openNew = (date: string) => {
    setEditing(null);
    setForm({ event_date: date, activity: "", resources: "", objective: "" });
    setDialogOpen(true);
  };

  const openEdit = (event: any) => {
    setEditing(event);
    setForm({
      event_date: event.event_date,
      activity: event.activity,
      resources: event.resources || "",
      objective: event.objective || "",
    });
    setDialogOpen(true);
  };

  const save = async () => {
    if (!form.activity.trim()) {
      toast({ title: "Escribe el nombre de la actividad", variant: "destructive" });
      return;
    }
    const result = editing
      ? await supabase.from("promotion_events").update(form).eq("id", editing.id)
      : await supabase.from("promotion_events").insert(form);
    if (result.error) {
      toast({ title: "No se pudo guardar el evento", description: result.error.message, variant: "destructive" });
      return;
    }
    setDialogOpen(false);
    toast({ title: editing ? "Evento actualizado" : "Evento creado" });
    await load();
  };

  const remove = async (event: any) => {
    if (!confirm(`¿Eliminar "${event.activity}"?`)) return;
    const { error } = await supabase.from("promotion_events").delete().eq("id", event.id);
    if (error) toast({ title: "No se pudo eliminar", description: error.message, variant: "destructive" });
    else await load();
  };

  const eventsForDay = (day: number) => events.filter((event) => event.event_date === `${monthKey}-${String(day).padStart(2, "0")}`);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PageTitle title="Venta y promoción" description="Calendario de eventos, recursos y objetivos comerciales.">
        <Button onClick={() => openNew(today())}>Nuevo evento</Button>
      </PageTitle>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <Button variant="outline" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>Anterior</Button>
          <CardTitle className="capitalize">
            {new Intl.DateTimeFormat("es-HN", { month: "long", year: "numeric" }).format(month)}
          </CardTitle>
          <Button variant="outline" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>Siguiente</Button>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-7 border-l border-t">
            {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((day) => (
              <div key={day} className="border-b border-r bg-muted/50 p-2 text-center text-xs font-semibold">{day}</div>
            ))}
            {days.map((day, index) => (
              <div key={index} className="min-h-28 border-b border-r p-1.5 sm:min-h-32">
                {day && (
                  <>
                    <button className="mb-1 flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-accent" onClick={() => openNew(`${monthKey}-${String(day).padStart(2, "0")}`)}>{day}</button>
                    <div className="space-y-1">
                      {eventsForDay(day).map((event) => (
                        <div key={event.id} className="group rounded bg-primary/10 px-1.5 py-1 text-xs">
                          <button className="w-full truncate text-left font-medium" onClick={() => openEdit(event)} title={event.activity}>{event.activity}</button>
                          <button className="hidden text-[10px] text-destructive group-hover:block" onClick={() => remove(event)}>Eliminar</button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
          {loading && <p className="pt-3 text-center text-xs text-muted-foreground">Actualizando calendario...</p>}
        </CardContent>
      </Card>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? "Editar evento" : "Agregar evento"}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <label className="block space-y-1.5 text-sm">Fecha<Input type="date" value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} /></label>
            <label className="block space-y-1.5 text-sm">Actividad<Input value={form.activity} onChange={(e) => setForm({ ...form, activity: e.target.value })} /></label>
            <label className="block space-y-1.5 text-sm">Recursos<Textarea value={form.resources} onChange={(e) => setForm({ ...form, resources: e.target.value })} /></label>
            <label className="block space-y-1.5 text-sm">Objetivo<Textarea value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} /></label>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button><Button onClick={save}>Guardar</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function WebOrdersPage() {
  const { toast } = useToast();
  const [orders, setOrders] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState("pending");
  const [detailOrder, setDetailOrder] = useState<any | null>(null);
  const [orderSearch, setOrderSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("web_orders")
      .select("*, web_order_items(*)")
      .order("created_at", { ascending: false });
    if (error) toast({ title: "No se pudieron cargar los pedidos", description: error.message, variant: "destructive" });
    else setOrders(data || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const updateStatus = async (order: any, status: "confirmed" | "cancelled") => {
    setWorkingId(order.id);
    const { error } = await supabase.rpc("manage_web_order", { p_order_id: order.id, p_status: status });
    setWorkingId(null);
    if (error) toast({ title: "No se pudo actualizar el pedido", description: error.message, variant: "destructive" });
    else {
      toast({ title: status === "confirmed" ? "Pedido reservado; el stock quedó apartado" : "Pedido cancelado" });
      if (status === "confirmed") setStatusFilter("confirmed");
      await load();
    }
  };

  const visible = orders.filter((order) => {
    const matchesStatus = statusFilter === "all" || order.status === statusFilter;
    const query = orderSearch.trim().toLowerCase();
    const matchesSearch = [
      order.order_number,
      order.customer_name,
    ].some((value) => String(value ?? "").toLowerCase().includes(query));
    return matchesStatus && matchesSearch;
  });
  const statusNames: Record<string, string> = { pending: "Pendiente", confirmed: "Reservado", cancelled: "Cancelado", completed: "Entregado" };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PageTitle title="Pedidos web" description="Gestiona, reserva y entrega las órdenes recibidas desde la tienda.">
        <Button variant="outline" onClick={load} disabled={loading}>Actualizar</Button>
      </PageTitle>
      <Card>
        <CardContent className="flex flex-wrap items-end gap-4 pt-6">
          <div className="space-y-1.5 text-sm">
            <span className="block">Filtrar por estado</span>
            <div className="flex flex-wrap gap-2">
              {[["pending", "Pendientes"], ["confirmed", "Reservados"], ["completed", "Entregados"], ["cancelled", "Cancelados"], ["all", "Todos"]].map(([value, label]) => (
                <Button key={value} size="sm" type="button" variant={statusFilter === value ? "default" : "outline"} onClick={() => setStatusFilter(value)}>{label}</Button>
              ))}
            </div>
          </div>
          <span className="pb-2 text-sm text-muted-foreground">{visible.length} pedido(s)</span>
          <Input type="search" value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="Buscar por pedido o nombre..." aria-label="Buscar pedidos web por pedido o nombre" className="w-full max-w-sm" />
        </CardContent>
      </Card>
      {loading ? <p className="py-10 text-center text-muted-foreground">Cargando pedidos...</p> : visible.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No hay pedidos con este estado.</CardContent></Card>
      ) : (
        <div className="space-y-4">
          {visible.map((order) => (
            <Card key={order.id}>
              <CardContent className="space-y-4 pt-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold">{order.order_number} · {order.customer_name}</h2>
                    <p className="text-sm text-muted-foreground">{order.customer_phone}{order.customer_email ? ` · ${order.customer_email}` : ""}</p>
                    {order.delivery_address && <p className="text-sm text-muted-foreground">{order.delivery_address}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">{new Date(order.created_at).toLocaleString("es-HN")}</p>
                  </div>
                  <div className="text-right">
                    <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">{statusNames[order.status] || order.status}</span>
                    <p className="mt-2 text-lg font-bold">{currency(order.total)}</p>
                  </div>
                </div>
                <div className="space-y-1 border-t pt-3">
                  {(order.web_order_items || []).map((item: any) => (
                    <div key={item.id} className="flex justify-between gap-4 text-sm">
                      <span>{item.product_name} × {item.quantity}</span><span>{currency(item.line_total)}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end border-t pt-3">
                  <Button size="sm" variant="outline" onClick={() => setDetailOrder(order)}>Ver detalle</Button>
                </div>
                {["pending", "confirmed"].includes(order.status) && (
                  <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
                    {order.status === "pending" && <Button variant="secondary" disabled={workingId === order.id} onClick={() => updateStatus(order, "confirmed")}>{workingId === order.id ? "Procesando..." : "Reservar stock"}</Button>}
                    {order.status === "confirmed" && <Button asChild><Link href={`/ventas/facturacion?web_order_id=${encodeURIComponent(order.id)}`}>Facturar y entregar</Link></Button>}
                    <Button variant="destructive" disabled={workingId === order.id} onClick={() => updateStatus(order, "cancelled")}>Cancelar</Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <Dialog open={Boolean(detailOrder)} onOpenChange={(open) => { if (!open) setDetailOrder(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>Detalle del pedido {detailOrder?.order_number}</DialogTitle></DialogHeader>
          {detailOrder && (
            <div className="space-y-4 text-sm">
              <div className="grid gap-2 sm:grid-cols-2">
                <p><strong>Cliente:</strong> {detailOrder.customer_name}</p>
                <p><strong>Teléfono:</strong> {detailOrder.customer_phone || "—"}</p>
                <p><strong>Correo:</strong> {detailOrder.customer_email || "—"}</p>
                <p><strong>Estado:</strong> {statusNames[detailOrder.status] || detailOrder.status}</p>
                <p><strong>Fecha:</strong> {new Date(detailOrder.created_at).toLocaleString("es-HN")}</p>
                <p><strong>Total:</strong> {currency(detailOrder.total)}</p>
              </div>
              {detailOrder.delivery_address && <p><strong>Dirección:</strong> {detailOrder.delivery_address}</p>}
              <div className="border-t pt-3">
                <p className="mb-2 font-semibold">Productos</p>
                <div className="space-y-2">
                  {(detailOrder.web_order_items || []).map((item: any) => (
                    <div key={item.id} className="flex justify-between gap-3 rounded-md border p-2">
                      <span>{item.product_name} × {item.quantity}</span><strong>{currency(item.line_total)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Recipe = {
  id: string;
  name: string;
  batch_size: number;
  soap_weight: number;
  margin: number;
  price_detail: number | null;
  price_wholesale: number | null;
  price_event: number | null;
};
type InventoryChoice = { id: string; name: string; unit_cost?: number; unit?: string; measure_unit?: string; consumption_per_soap?: number; cost?: number; useful_life?: number };
type RecipeLine = { itemId: string; quantity: string };

export function RecipeManagementPage() {
  const { toast } = useToast();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recipeSearch, setRecipeSearch] = useState("");
  const [materials, setMaterials] = useState<InventoryChoice[]>([]);
  const [indirects, setIndirects] = useState<InventoryChoice[]>([]);
  const [utensils, setUtensils] = useState<InventoryChoice[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Recipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [batchSize, setBatchSize] = useState("1");
  const [soapWeight, setSoapWeight] = useState("100");
  const [targetMargin, setTargetMargin] = useState("100");
  const [detailPrice, setDetailPrice] = useState("");
  const [wholesalePrice, setWholesalePrice] = useState("");
  const [eventPrice, setEventPrice] = useState("");
  const [materialLines, setMaterialLines] = useState<RecipeLine[]>([]);
  const [indirectIds, setIndirectIds] = useState<string[]>([]);
  const [utensilIds, setUtensilIds] = useState<string[]>([]);

  const load = async () => {
    setLoading(true);
    const [recipesResult, materialsResult, indirectsResult, utensilsResult] = await Promise.all([
      supabase.from("recipes").select("*").order("name"),
      supabase.from("materials").select("id,name,unit,unit_cost,initial_stock,purchased,used").order("name"),
      supabase.from("indirects").select("id,name,measure_unit,unit_cost,consumption_per_soap,stock").order("name"),
      supabase.from("utensils").select("id,name,cost,useful_life,stock").order("name"),
    ]);
    const error = recipesResult.error || materialsResult.error || indirectsResult.error || utensilsResult.error;
    if (error) toast({ title: "No se pudieron cargar las recetas o inventarios", description: error.message, variant: "destructive" });
    else {
      setRecipes(recipesResult.data || []);
      setMaterials(materialsResult.data || []);
      setIndirects(indirectsResult.data || []);
      setUtensils(utensilsResult.data || []);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const calculated = useMemo(() => {
    const ingredientCost = materialLines.reduce((sum, line) => {
      const item = materials.find((material) => material.id === line.itemId);
      return sum + Number(line.quantity || 0) * Number(item?.unit_cost || 0);
    }, 0);
    const indirectCost = indirectIds.reduce((sum, id) => {
      const item = indirects.find((entry) => entry.id === id);
      return sum + Number(item?.unit_cost || 0) * Number(item?.consumption_per_soap || 0);
    }, 0);
    const utensilCost = utensilIds.reduce((sum, id) => {
      const item = utensils.find((entry) => entry.id === id);
      return sum + (Number(item?.cost || 0) / Math.max(Number(item?.useful_life || 0), 1));
    }, 0);
    return { unit: ingredientCost + indirectCost + utensilCost, batch: (ingredientCost + indirectCost + utensilCost) * Number(batchSize || 0) };
  }, [materialLines, materials, indirectIds, indirects, utensilIds, utensils, batchSize]);

  const reset = () => {
    setEditing(null); setName(""); setBatchSize("1"); setSoapWeight("100"); setTargetMargin("100");
    setDetailPrice(""); setWholesalePrice(""); setEventPrice("");
    setMaterialLines([{ itemId: "", quantity: "" }]); setIndirectIds([]); setUtensilIds([]);
  };

  const openNew = () => { reset(); setOpen(true); };

  const openEdit = async (recipe: Recipe, duplicate = false) => {
    const [items, recipeIndirects, recipeUtensils] = await Promise.all([
      supabase.from("recipe_items").select("material_id,quantity").eq("recipe_id", recipe.id),
      supabase.from("recipe_indirects").select("indirect_id").eq("recipe_id", recipe.id),
      supabase.from("recipe_utensils").select("utensil_id").eq("recipe_id", recipe.id),
    ]);
    const error = items.error || recipeIndirects.error || recipeUtensils.error;
    if (error) {
      toast({ title: "No se pudo abrir la receta", description: error.message, variant: "destructive" });
      return;
    }
    setEditing(duplicate ? null : recipe); setName(duplicate ? `${recipe.name} (copia)` : recipe.name); setBatchSize(String(recipe.batch_size)); setSoapWeight(String(recipe.soap_weight));
    setTargetMargin(String(recipe.margin)); setDetailPrice(recipe.price_detail === null ? "" : String(recipe.price_detail));
    setWholesalePrice(recipe.price_wholesale === null ? "" : String(recipe.price_wholesale));
    setEventPrice(recipe.price_event === null ? "" : String(recipe.price_event));
    setMaterialLines((items.data || []).map((item) => ({ itemId: item.material_id, quantity: String(item.quantity) })));
    setIndirectIds((recipeIndirects.data || []).map((item) => item.indirect_id));
    setUtensilIds((recipeUtensils.data || []).map((item) => item.utensil_id));
    setOpen(true);
  };

  const save = async () => {
    if (!name.trim() || Number(batchSize) <= 0 || Number(soapWeight) <= 0 || !materialLines.some((line) => line.itemId && Number(line.quantity) > 0)) {
      toast({ title: "Completa nombre, tamaño, peso y al menos una materia prima", variant: "destructive" });
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc("save_recipe", {
      p_recipe_id: editing?.id ?? null,
      p_name: name.trim(),
      p_batch_size: Number(batchSize),
      p_soap_weight: Number(soapWeight),
      p_margin: Number(targetMargin || 0),
      p_price_detail: detailPrice === "" ? null : Number(detailPrice),
      p_price_wholesale: wholesalePrice === "" ? null : Number(wholesalePrice),
      p_price_event: eventPrice === "" ? null : Number(eventPrice),
      p_items: materialLines.filter((line) => line.itemId && Number(line.quantity) > 0).map((line) => ({ material_id: line.itemId, quantity: Number(line.quantity) })),
      p_indirects: indirectIds.map((indirect_id) => ({ indirect_id })),
      p_utensils: utensilIds.map((utensil_id) => ({ utensil_id })),
    });
    setSaving(false);
    if (error) {
      toast({ title: "No se pudo guardar la receta", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: editing ? "Receta actualizada" : "Receta guardada" });
    setOpen(false);
    await load();
  };

  const margin = (price: string) => Number(price) > 0 ? ((Number(price) - calculated.unit) / Number(price)) * 100 : null;
  const filteredRecipes = recipes.filter((recipe) =>
    [recipe.name, recipe.batch_size, recipe.soap_weight, recipe.price_detail, recipe.price_wholesale, recipe.price_event]
      .some((value) => String(value ?? "").toLowerCase().includes(recipeSearch.trim().toLowerCase())),
  );

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PageTitle title="Calculadora y recetas" description="Define consumo por jabón, calcula costos y configura precios de venta.">
        <Button onClick={openNew}>Crear receta</Button>
      </PageTitle>
      <Card>
        <CardHeader><CardTitle>Recetas guardadas</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Input type="search" value={recipeSearch} onChange={(event) => setRecipeSearch(event.target.value)} placeholder="Buscar recetas..." aria-label="Buscar recetas" className="mb-4 max-w-sm" />
          {loading ? <p className="text-sm text-muted-foreground">Cargando recetas...</p> : recipes.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Aún no hay recetas.</p>
          ) : filteredRecipes.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No se encontraron recetas.</p>
          ) : (
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left">{["Receta", "Lote base", "Peso por barra", "Detalle", "Mayorista", "Eventos", "Acciones"].map((column) => <th key={column} className="px-2 py-3">{column}</th>)}</tr></thead>
              <tbody>{filteredRecipes.map((recipe) => (
                <tr key={recipe.id} className="border-b last:border-0">
                  <td className="px-2 py-3 font-medium">{recipe.name}</td><td className="px-2 py-3">{recipe.batch_size}</td><td className="px-2 py-3">{recipe.soap_weight} g</td>
                  <td className="px-2 py-3">{currency(recipe.price_detail)}</td><td className="px-2 py-3">{currency(recipe.price_wholesale)}</td><td className="px-2 py-3">{currency(recipe.price_event)}</td>
                  <td className="px-2 py-3"><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => openEdit(recipe)}>Editar</Button><Button size="sm" variant="secondary" onClick={() => openEdit(recipe, true)}>Duplicar</Button></div></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </CardContent>
      </Card>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>{editing ? "Editar receta" : "Crear receta"}</DialogTitle></DialogHeader>
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1.5 text-sm sm:col-span-3">Nombre de la receta<Input value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label className="space-y-1.5 text-sm">Jabones por lote base<Input type="number" min="1" value={batchSize} onChange={(e) => setBatchSize(e.target.value)} /></label>
              <label className="space-y-1.5 text-sm">Peso por jabón (g)<Input type="number" min="0.001" step="0.001" value={soapWeight} onChange={(e) => setSoapWeight(e.target.value)} /></label>
              <label className="space-y-1.5 text-sm">Margen objetivo (%)<Input type="number" min="0" value={targetMargin} onChange={(e) => setTargetMargin(e.target.value)} /></label>
            </div>
            <section className="space-y-3">
              <div className="flex items-center justify-between"><h3 className="font-semibold">Materias primas por jabón</h3><Button size="sm" variant="outline" onClick={() => setMaterialLines([...materialLines, { itemId: "", quantity: "" }])}>Agregar materia prima</Button></div>
              {materialLines.map((line, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[1fr_150px_auto]">
                  <Select value={line.itemId} onValueChange={(itemId) => setMaterialLines(materialLines.map((item, i) => i === index ? { ...item, itemId } : item))}>
                    <SelectTrigger><SelectValue placeholder="Selecciona materia prima" /></SelectTrigger>
                    <SelectContent>{materials.map((item) => <SelectItem key={item.id} value={item.id}>{item.name} ({item.unit})</SelectItem>)}</SelectContent>
                  </Select>
                  <Input type="number" min="0.001" step="0.001" placeholder="Cantidad por jabón" value={line.quantity} onChange={(e) => setMaterialLines(materialLines.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))} />
                  <Button size="sm" variant="ghost" onClick={() => setMaterialLines(materialLines.filter((_, i) => i !== index))}>Quitar</Button>
                </div>
              ))}
            </section>
            <section className="space-y-3">
              <h3 className="font-semibold">Insumos indirectos</h3>
              <div className="grid gap-2 sm:grid-cols-2">{indirects.map((item) => (
                <label key={item.id} className="flex items-center gap-2 rounded border p-2 text-sm">
                  <input type="checkbox" checked={indirectIds.includes(item.id)} onChange={(e) => setIndirectIds(e.target.checked ? [...indirectIds, item.id] : indirectIds.filter((id) => id !== item.id))} />
                  <span>{item.name} · {item.consumption_per_soap} {item.measure_unit}/jabón</span>
                </label>
              ))}</div>
            </section>
            <section className="space-y-3">
              <h3 className="font-semibold">Utensilios y depreciación por uso</h3>
              <div className="grid gap-2 sm:grid-cols-2">{utensils.map((item) => (
                <label key={item.id} className="flex items-center gap-2 rounded border p-2 text-sm">
                  <input type="checkbox" checked={utensilIds.includes(item.id)} onChange={(e) => setUtensilIds(e.target.checked ? [...utensilIds, item.id] : utensilIds.filter((id) => id !== item.id))} />
                  <span>{item.name} · {currency(Number(item.cost || 0) / Math.max(Number(item.useful_life || 0), 1))}/uso</span>
                </label>
              ))}</div>
            </section>
            <section className="space-y-3">
              <h3 className="font-semibold">Costo y precios</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <Card><CardContent className="pt-4"><p className="text-sm text-muted-foreground">Costo por barra</p><p className="text-xl font-bold">{currency(calculated.unit)}</p></CardContent></Card>
                <Card><CardContent className="pt-4"><p className="text-sm text-muted-foreground">Costo del lote base ({batchSize} barras)</p><p className="text-xl font-bold">{currency(calculated.batch)}</p></CardContent></Card>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {[["Detalle", detailPrice, setDetailPrice], ["Mayorista", wholesalePrice, setWholesalePrice], ["Eventos", eventPrice, setEventPrice]].map(([label, price, setPrice]) => (
                  <label key={String(label)} className="space-y-1.5 text-sm">{String(label)}
                    <Input type="number" min="0" step="0.01" value={String(price)} onChange={(e) => (setPrice as (value: string) => void)(e.target.value)} />
                    <span className="block text-xs text-muted-foreground">Ganancia: {currency(Number(price || 0) - calculated.unit)} · Margen bruto: {margin(String(price)) === null ? "—" : `${margin(String(price))?.toFixed(1)}%`}</span>
                  </label>
                ))}
              </div>
            </section>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={saving} onClick={save}>{saving ? "Guardando..." : "Guardar receta"}</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ProductionPage() {
  const { toast } = useToast();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [productBatchLinks, setProductBatchLinks] = useState<any[]>([]);
  const [batchRecipes, setBatchRecipes] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [batchSearch, setBatchSearch] = useState("");
  const [recipeId, setRecipeId] = useState("");
  const [webProductId, setWebProductId] = useState("none");
  const [quantity, setQuantity] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [productionDialogOpen, setProductionDialogOpen] = useState(false);
  const [batchAction, setBatchAction] = useState<"edit" | "delete" | null>(null);
  const [actionBatch, setActionBatch] = useState<any>(null);
  const [selectedBatch, setSelectedBatch] = useState<any>(null);
  const [batchActionSaving, setBatchActionSaving] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [editedBatchCode, setEditedBatchCode] = useState("");
  const [editedBatchQuantity, setEditedBatchQuantity] = useState("");
  const [editedBatchDate, setEditedBatchDate] = useState("");
  const [editedWebProductId, setEditedWebProductId] = useState("none");

  const load = async () => {
    setLoading(true);
    const [recipesResult, productsResult, linksResult, batchRecipesResult, batchesResult] = await Promise.all([
      supabase.from("recipes").select("*").order("name"),
      supabase.from("web_products").select("id,name,active").order("name"),
      supabase.from("web_product_batches").select("web_product_id,batch_id"),
      supabase.from("batches").select("id,recipe_id"),
      supabase.from("batches").select("id,recipe_id,recipe_name,code,quantity,batch_date,total_cost,unit_cost").order("batch_date", { ascending: false }).limit(50),
    ]);
    const error = recipesResult.error || productsResult.error || linksResult.error || batchRecipesResult.error || batchesResult.error;
    if (error) toast({ title: "No se pudo cargar la producción", description: error.message, variant: "destructive" });
    else {
      setRecipes(recipesResult.data || []);
      setProducts(productsResult.data || []);
      setProductBatchLinks(linksResult.data || []);
      setBatchRecipes(batchRecipesResult.data || []);
      setBatches(batchesResult.data || []);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const submit = async () => {
    if (!recipeId || !code.trim() || Number(quantity) <= 0) {
      toast({ title: "Selecciona receta e ingresa código y cantidad válidos", variant: "destructive" });
      return;
    }
    setSaving(true);
    const { data, error } = await supabase.rpc("produce_batch", {
      p_recipe_id: recipeId,
      p_code: code.trim(),
      p_quantity: Number(quantity),
      p_web_product_id: webProductId === "none" ? null : webProductId,
    });
    setSaving(false);
    if (error) {
      toast({ title: "No se pudo registrar la producción", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Lote producido; los inventarios fueron actualizados", description: `Costo del lote: ${currency(data?.total_cost)}` });
    setCode(""); setQuantity(""); setWebProductId("none");
    setProductionDialogOpen(false);
    await load();
  };

  const selectRecipe = (value: string) => {
    setRecipeId(value);
    setWebProductId("none");
  };
  const compatibleProducts = products.filter((product) => !productBatchLinks.some((link) => {
    if (link.web_product_id !== product.id) return false;
    const linkedBatch = batchRecipes.find((batch) => batch.id === link.batch_id);
    return linkedBatch && linkedBatch.recipe_id !== recipeId;
  }));
  const filteredBatches = batches.filter((batch) =>
    [batch.batch_date, batch.code, batch.recipe_name, batch.quantity, batch.total_cost, batch.unit_cost]
      .some((value) => String(value ?? "").toLowerCase().includes(batchSearch.trim().toLowerCase())),
  );
  const linkedProductName = (batchId: string) => {
    const link = productBatchLinks.find((item) => item.batch_id === batchId);
    return products.find((product) => product.id === link?.web_product_id)?.name ?? null;
  };
  const openBatchAction = (action: "edit" | "delete", batch: any) => {
    setActionBatch(batch);
    setAccessCode("");
    if (action === "edit") {
      const link = productBatchLinks.find((item) => item.batch_id === batch.id);
      setEditedBatchCode(batch.code);
      setEditedBatchQuantity(String(batch.quantity));
      setEditedBatchDate(batch.batch_date);
      setEditedWebProductId(link?.web_product_id ?? "none");
    }
    setBatchAction(action);
  };
  const closeBatchAction = () => {
    if (batchActionSaving) return;
    setBatchAction(null);
    setActionBatch(null);
    setAccessCode("");
  };
  const submitBatchAction = async () => {
    if (!actionBatch || !accessCode.trim()) {
      toast({ title: "Ingresa la clave de acceso", variant: "destructive" });
      return;
    }
    setBatchActionSaving(true);
    const result = batchAction === "delete"
      ? await supabase.rpc("delete_batch", {
        p_batch_id: actionBatch.id,
        p_access_code: accessCode,
      })
      : await supabase.rpc("update_batch", {
        p_batch_id: actionBatch.id,
        p_code: editedBatchCode.trim(),
        p_quantity: Number(editedBatchQuantity),
        p_batch_date: editedBatchDate,
        p_web_product_id: editedWebProductId === "none" ? null : editedWebProductId,
        p_access_code: accessCode,
      });
    setBatchActionSaving(false);
    if (result.error) {
      toast({
        title: batchAction === "delete" ? "No se pudo eliminar el lote" : "No se pudo editar el lote",
        description: result.error.message,
        variant: "destructive",
      });
      return;
    }
    if (batchAction === "delete") {
      toast({
        title: "Lote eliminado",
        description: `${Number(result.data || 0)} pedido(s) o reserva(s) activa(s) cancelada(s).`,
      });
    } else {
      toast({ title: "Lote actualizado" });
    }
    closeBatchAction();
    await load();
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PageTitle title="Producción" description="Registra lotes; Supabase valida inventario y descuenta consumos dentro de una transacción.">
        <Button onClick={() => setProductionDialogOpen(true)} disabled={loading}>Registrar lote producido</Button>
      </PageTitle>
      <Dialog open={productionDialogOpen} onOpenChange={setProductionDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar lote producido</DialogTitle></DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">Receta
            <Select value={recipeId} onValueChange={selectRecipe}><SelectTrigger><SelectValue placeholder="Selecciona receta" /></SelectTrigger><SelectContent>{recipes.map((recipe) => <SelectItem key={recipe.id} value={recipe.id}>{recipe.name}</SelectItem>)}</SelectContent></Select>
          </label>
          <label className="space-y-1.5 text-sm">Código de lote<Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ej. LOTE-2026-001" /></label>
          <label className="space-y-1.5 text-sm">Jabones fabricados<Input type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
          <label className="space-y-1.5 text-sm">Producto web que abastecer
            <Select value={webProductId} onValueChange={setWebProductId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No vincular</SelectItem>{compatibleProducts.map((product) => <SelectItem key={product.id} value={product.id}>{product.name}{product.active ? "" : " (inactivo)"}</SelectItem>)}</SelectContent></Select>
          </label>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setProductionDialogOpen(false)} disabled={saving}>Cancelar</Button>
            <Button disabled={saving || loading} onClick={submit}>{saving ? "Validando inventario..." : "Registrar producción"}</Button>
          </div>
          </div>
        </DialogContent>
      </Dialog>
      <Card>
        <CardHeader><CardTitle>Lotes recientes</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Input type="search" value={batchSearch} onChange={(event) => setBatchSearch(event.target.value)} placeholder="Buscar lotes..." aria-label="Buscar lotes" className="mb-4 max-w-sm" />
          {loading ? <p className="text-sm text-muted-foreground">Cargando lotes...</p> : (
          filteredBatches.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">{batchSearch.trim() ? "No se encontraron lotes." : "No hay lotes registrados."}</p> : <table className="w-full text-sm">
            <thead><tr className="border-b text-left">{["Fecha", "Lote", "Receta", "Unidades", "Costo total", "Costo/barra", "Acciones"].map((head) => <th key={head} className="px-2 py-3">{head}</th>)}</tr></thead>
            <tbody>{filteredBatches.map((batch) => <tr key={batch.id} className="border-b last:border-0"><td className="px-2 py-3">{batch.batch_date}</td><td className="px-2 py-3">{batch.code}</td><td className="px-2 py-3">{batch.recipe_name}</td><td className="px-2 py-3">{batch.quantity}</td><td className="px-2 py-3">{currency(batch.total_cost)}</td><td className="px-2 py-3">{currency(batch.unit_cost)}</td><td className="px-2 py-3"><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => setSelectedBatch(batch)}><Eye className="mr-1 h-4 w-4" />Ver detalles</Button><Button size="sm" variant="outline" onClick={() => openBatchAction("edit", batch)}><Pencil className="mr-1 h-4 w-4" />Editar</Button><Button size="sm" variant="destructive" onClick={() => openBatchAction("delete", batch)}><Trash2 className="mr-1 h-4 w-4" />Eliminar</Button></div></td></tr>)}</tbody>
            </table>
          )}
        </CardContent>
      </Card>
      <Dialog open={Boolean(selectedBatch)} onOpenChange={(open) => { if (!open) setSelectedBatch(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Detalles del lote</DialogTitle></DialogHeader>
          {selectedBatch && <div className="space-y-2 text-sm">
          <p><span className="font-medium">Lote:</span> {selectedBatch.code}</p>
          <p><span className="font-medium">Fecha:</span> {selectedBatch.batch_date}</p>
          <p><span className="font-medium">Receta:</span> {selectedBatch.recipe_name}</p>
          <p><span className="font-medium">Unidades producidas:</span> {selectedBatch.quantity}</p>
          <p><span className="font-medium">Producto web ligado:</span> {linkedProductName(selectedBatch.id) ?? "Sin producto ligado"}</p>
          </div>}
        </DialogContent>
      </Dialog>
      <Dialog open={batchAction !== null} onOpenChange={(open) => { if (!open) closeBatchAction(); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{batchAction === "delete" ? "Eliminar lote" : "Editar lote"}</DialogTitle></DialogHeader>
          {batchAction === "delete" ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Se eliminará el lote {actionBatch?.code}. Los pedidos y reservas activos asociados se cancelarán.</p>
            <label className="space-y-1.5 text-sm">Clave de acceso<Input type="password" value={accessCode} onChange={(event) => setAccessCode(event.target.value)} autoComplete="current-password" /></label>
          </div>
          ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm">Código de lote<Input value={editedBatchCode} onChange={(event) => setEditedBatchCode(event.target.value)} /></label>
            <label className="space-y-1.5 text-sm">Unidades producidas<Input type="number" min="1" step="1" value={editedBatchQuantity} onChange={(event) => setEditedBatchQuantity(event.target.value)} /></label>
            <label className="space-y-1.5 text-sm">Fecha<Input type="date" value={editedBatchDate} onChange={(event) => setEditedBatchDate(event.target.value)} /></label>
            <label className="space-y-1.5 text-sm">Producto web ligado
              <Select value={editedWebProductId} onValueChange={setEditedWebProductId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Sin producto ligado</SelectItem>{products.map((product) => <SelectItem key={product.id} value={product.id}>{product.name}{product.active ? "" : " (inactivo)"}</SelectItem>)}</SelectContent></Select>
            </label>
            <label className="space-y-1.5 text-sm sm:col-span-2">Clave de acceso<Input type="password" value={accessCode} onChange={(event) => setAccessCode(event.target.value)} autoComplete="current-password" /></label>
          </div>
          )}
          <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={closeBatchAction} disabled={batchActionSaving}>Cancelar</Button>
          <Button variant={batchAction === "delete" ? "destructive" : "default"} onClick={submitBatchAction} disabled={batchActionSaving}>
            {batchActionSaving ? "Guardando..." : batchAction === "delete" ? "Eliminar lote" : "Guardar cambios"}
          </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type CartLine = { recipe_id: string; web_product_id: string; quantity: number; price_type: "detail" | "wholesale" | "event"; tipo_gravamen: TipoGravamen; unit_price?: number };
type ReturnLine = {
  sale_item_id: string;
  recipe_name: string;
  sold_quantity: number;
  returned_quantity: number;
  quantity: string;
  restocked: boolean;
  unit_price: number;
};

function InternalReceipt({ sale, branding }: { sale: any; branding?: PrintBranding | null }) {
  const businessName = getBusinessName(null, branding);
  const logoUrl = getBusinessLogoUrl(branding);
  return (
    <div style={{ width: "816px", minHeight: "1056px", margin: "0 auto", background: "white", padding: "36px 40px 28px", fontFamily: "Arial, Helvetica, sans-serif", fontSize: "12px", color: "#000", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
      <style>{`@page { size: letter portrait; margin: 10mm 12mm; } @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <div style={{ textAlign: "center", marginBottom: "20px" }}>
        <img
          src={logoUrl}
          alt={businessName}
          style={{ width: "90px", height: "90px", objectFit: "contain", display: "block", margin: "0 auto" }}
        />
        <p style={{ fontWeight: "bold", fontSize: "15px", marginTop: "6px", letterSpacing: "1px", textTransform: "uppercase" }}>{businessName}</p>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "24px" }}>
        <div style={{ maxWidth: "280px" }}>
          <p style={{ fontWeight: "bold", fontSize: "11px" }}>CLIENTE</p>
          <p>Nombre: {sale.customer_name}</p>
          {sale.customer_rtn && <p>RTN: {sale.customer_rtn}</p>}
          {sale.customer_address && <p>Dirección: {sale.customer_address}</p>}
          {sale.customer_email && <p>Email: {sale.customer_email}</p>}
          {sale.customer_phone && <p>Tel: {sale.customer_phone}</p>}
          <p style={{ marginTop: "8px" }}>Fecha Emisión: {sale.invoice_date}</p>
          <p>No. Documento: {sale.invoice_number}</p>
        </div>
        <div style={{ textAlign: "right", maxWidth: "320px" }}>
          <p style={{ fontSize: "24px", fontWeight: "bold", color: "#1a56db" }}>FACTURA</p>
          <p style={{ fontWeight: "bold" }}>{businessName}</p>
        </div>
      </div>
      <hr />
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "16px" }}>
        <thead>
          <tr style={{ borderBottom: "2px solid #000", textAlign: "left" }}>
            <th style={{ paddingBottom: "4px", width: "42%" }}>Descripción</th>
            <th style={{ textAlign: "right", width: "12%" }}>Cant.</th>
            <th style={{ textAlign: "right", width: "16%" }}>Precio Unit.</th>
            <th style={{ textAlign: "right", width: "15%" }}>Gravamen</th>
            <th style={{ textAlign: "right", width: "15%" }}>Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {(sale.sale_items || []).map((item: any) => (
            <tr key={item.id} style={{ borderBottom: "1px solid #ddd" }}>
              <td style={{ padding: "8px 0" }}>{item.recipe_name}</td>
              <td style={{ textAlign: "right" }}>{item.quantity}</td>
              <td style={{ textAlign: "right" }}>{currency(item.unit_price)}</td>
              <td style={{ textAlign: "right" }}>—</td>
              <td style={{ textAlign: "right" }}>{currency(item.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ marginTop: "24px", marginLeft: "auto", width: "280px", borderTop: "2px solid #000", paddingTop: "8px" }}>
        <p style={{ display: "flex", justifyContent: "space-between", fontSize: "16px", fontWeight: "bold" }}><span>Total:</span><span>{currency(sale.total)}</span></p>
      </div>
      {(sale.notes || sale.conditions) && <div style={{ marginTop: "24px" }}>
        {sale.notes && <p><strong>Notas / Observaciones:</strong> {sale.notes}</p>}
        {sale.conditions && <p style={{ marginTop: "8px" }}><strong>Condiciones:</strong> {sale.conditions}</p>}
      </div>}
      <div style={{ marginTop: "16px", fontSize: "11px" }}>
        <p>Método de pago: {paymentMethodLabels[sale.payment_method] || sale.payment_method}</p>
        <p>Estado de pago: {sale.payment_status === "paid" ? "Pagado" : "Pendiente"}</p>
      </div>
      <div style={{ marginTop: "auto", borderTop: "1px solid #ccc", paddingTop: "8px", fontSize: "10px", color: "#555", textAlign: "center" }}>
        <p>Este comprobante es de uso interno y no constituye una factura fiscal.</p>
      </div>
    </div>
  );
}

export function SalesPage() {
  const { toast } = useToast();
  const receiptRef = useRef<HTMLDivElement>(null);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [fiscalConfig, setFiscalConfig] = useState<any>(null);
  const [reservation, setReservation] = useState<any>(null);
  const [webOrder, setWebOrder] = useState<any>(null);
  const [selectedSale, setSelectedSale] = useState<any>(null);
  const [selectedFiscalInvoice, setSelectedFiscalInvoice] = useState<any>(null);
  const [saleDetailOpen, setSaleDetailOpen] = useState(false);
  const [salesReturns, setSalesReturns] = useState<any[]>([]);
  const [returnSale, setReturnSale] = useState<any>(null);
  const [returnLines, setReturnLines] = useState<ReturnLine[]>([]);
  const [returnReason, setReturnReason] = useState("");
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [savingReturn, setSavingReturn] = useState(false);
  const [saleToCancel, setSaleToCancel] = useState<any>(null);
  const [cancelAccessCode, setCancelAccessCode] = useState("");
  const [cancellingSale, setCancellingSale] = useState(false);
  const [customer, setCustomer] = useState("Consumidor Final");
  const [customerRtn, setCustomerRtn] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [noOrdenExenta, setNoOrdenExenta] = useState("");
  const [noConstanciaExonerado, setNoConstanciaExonerado] = useState("");
  const [noRegistroSag, setNoRegistroSag] = useState("");
  const [notes, setNotes] = useState("");
  const [conditions, setConditions] = useState("Precios en Lempiras. Impuestos incluidos donde aplique.");
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerComboOpen, setCustomerComboOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [paymentAccountId, setPaymentAccountId] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("paid");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);
  const [lineDialogOpen, setLineDialogOpen] = useState(false);
  const [lineProductId, setLineProductId] = useState("");
  const [lineQuantity, setLineQuantity] = useState("1");
  const [linePriceType, setLinePriceType] = useState<CartLine["price_type"]>("detail");
  const [lineTaxType, setLineTaxType] = useState<TipoGravamen>("gravado_15");
  const [confirmReservationSaleOpen, setConfirmReservationSaleOpen] = useState(false);
  const [printBranding, setPrintBranding] = useState<PrintBranding | null>(null);
  const reservationId = new URLSearchParams(window.location.search).get("reservation_id");
  const webOrderId = new URLSearchParams(window.location.search).get("web_order_id");

  const printReceipt = useReactToPrint({
    contentRef: receiptRef,
    documentTitle: selectedSale?.invoice_number || "Comprobante interno",
  });

  const load = async (reservationForInvoice = reservationId, webOrderForInvoice = webOrderId) => {
    setLoading(true);
    const [recipeResult, salesResult, productResult, inventory, reservationResult, webOrderResult, fiscalConfigResult, returnsResult] = await Promise.all([
      supabase.from("recipes").select("id,name,price_detail,price_wholesale,price_event,batch_size,soap_weight,margin").order("name"),
      supabase.from("sales").select("*,sale_items(*)").in("status", ["draft", "issued"]).order("created_at", { ascending: false }).limit(100),
      supabase.from("web_products").select("id,name,image_path,normal_price,promotion_price,active").order("name"),
      loadBatchStock(),
      reservationForInvoice
        ? supabase.from("manual_reservations").select("*").eq("id", reservationForInvoice).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      webOrderForInvoice
        ? supabase.from("web_orders").select("*,web_order_items(*)").eq("id", webOrderForInvoice).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.from("datos_facturacion").select("*").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("sales_returns")
        .select("id,sale_id,return_date,reason,amount,payment_method,financial_account_id,sales_return_items(sale_item_id,quantity,restocked)")
        .order("created_at", { ascending: false }),
    ]);
    const error = recipeResult.error || salesResult.error || productResult.error || inventory.error || reservationResult.error || webOrderResult.error || fiscalConfigResult.error || returnsResult.error;
    if (error) toast({ title: "No se pudo cargar facturación", description: error.message, variant: "destructive" });
    else {
      const recipeRows = recipeResult.data || [];
      const productRows = (productResult.data || []).map((product: any) => {
        const batchIds = inventory.links.filter((link: any) => link.web_product_id === product.id).map((link: any) => link.batch_id);
        const recipeIds = Array.from(new Set(inventory.batches.filter((batch) => batchIds.includes(batch.id)).map((batch) => batch.recipe_id)));
        const available = batchIds.reduce((sum: number, batchId: string) => sum + Number(inventory.availableByBatch.get(batchId) || 0), 0);
        return { ...product, recipe_id: recipeIds.length === 1 ? recipeIds[0] : null, available };
      });
      setRecipes(recipeRows);
      setProducts(productRows);
      setSales(salesResult.data || []);
      setSalesReturns(returnsResult.data || []);
      setFiscalConfig(fiscalConfigResult.data);
      if (reservationForInvoice) {
        const reserved = reservationResult.data;
        const product = productRows.find((item: any) => item.id === reserved?.web_product_id);
        const recipe = recipeRows.find((item: Recipe) => item.id === product?.recipe_id);
        if (!reserved || reserved.status !== "active" || !product || !recipe) {
          toast({ title: "No se pudo generar la factura", description: "La reservación ya no está activa o el producto no tiene una receta vinculada.", variant: "destructive" });
        } else {
          setReservation(reserved);
          setCustomer(reserved.customer_name);
          setPhone(reserved.customer_phone || "");
          setCustomerRtn(reserved.customer_rtn || "");
          setCustomerAddress(reserved.customer_address || "");
          setCustomerEmail(reserved.customer_email || "");
          setCart([{ recipe_id: recipe.id, web_product_id: product.id, quantity: Number(reserved.quantity), price_type: "detail", tipo_gravamen: "gravado_15" }]);
          setIsCreatingInvoice(true);
        }
      } else if (webOrderForInvoice) {
        const order = webOrderResult.data;
        if (!order || order.status !== "confirmed" || !order.web_order_items?.length) {
          toast({ title: "No se puede facturar el pedido", description: "El pedido debe estar reservado y tener productos.", variant: "destructive" });
        } else {
          setWebOrder(order);
          setCustomer(order.customer_name);
          setCustomerRtn("9999999999999");
          setPhone(order.customer_phone || "");
          setCustomerEmail(order.customer_email || "");
          setCustomerAddress(order.delivery_address || "");
          setCart(order.web_order_items.map((item: any) => ({
            recipe_id: item.recipe_id,
            web_product_id: item.web_product_id,
            quantity: Number(item.quantity),
            price_type: "detail",
            tipo_gravamen: "gravado_15",
            unit_price: Number(item.unit_price),
          })));
          setIsCreatingInvoice(true);
        }
      }
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    let active = true;
    void fetchPrintBranding()
      .then((branding) => {
        if (active) setPrintBranding(branding);
      })
      .catch(() => {
        if (active) setPrintBranding(null);
      });
    return () => { active = false; };
  }, []);

  const priceFor = (line: CartLine) => {
    if (line.unit_price !== undefined) return line.unit_price;
    const recipe = recipes.find((item) => item.id === line.recipe_id);
    const product = products.find((item) => item.id === line.web_product_id);
    const price = line.price_type === "detail"
      ? product?.promotion_price ?? product?.normal_price ?? recipe?.price_detail
      : line.price_type === "wholesale" ? recipe?.price_wholesale : recipe?.price_event;
    return Number(price) || 0;
  };
  const fiscalRates = getInvoiceFiscalRates(null, fiscalConfig);
  const fiscalLines: LineaItem[] = cart.map((line, index) => ({
    id: `${line.web_product_id}-${index}`,
    descripcion: products.find((item) => item.id === line.web_product_id)?.name || "",
    cantidad: line.quantity,
    precioUnitario: priceFor(line),
    descuento: 0,
    tipoGravamen: line.tipo_gravamen,
  }));
  const fiscalTotals = calcularTotales(fiscalLines, fiscalRates, true);
  const total = fiscalTotals.total;
  const provisionalNumber = fiscalConfig
    ? `${fiscalConfig.prefijo_establecimiento}-${fiscalConfig.prefijo_punto_emision}-${fiscalConfig.prefijo_tipo_doc}-${String(fiscalConfig.correlativo_actual).padStart(8, "0")}`
    : null;
  const fiscalPrefix = fiscalConfig
    ? `${fiscalConfig.prefijo_establecimiento}-${fiscalConfig.prefijo_punto_emision}-${fiscalConfig.prefijo_tipo_doc}`
    : "";
  const rangeStart = fiscalConfig?.rango_inicio?.match(/^(\d{3}-\d{3}-\d{2})-(\d{8})$/);
  const rangeEnd = fiscalConfig?.rango_fin?.match(/^(\d{3}-\d{3}-\d{2})-(\d{8})$/);
  const nextCorrelative = Number(fiscalConfig?.correlativo_actual);
  const fiscalConfigReady = Boolean(
    fiscalConfig?.nombre &&
    /^\d{14}$/.test(fiscalConfig.rtn) &&
    fiscalConfig?.cai &&
    fiscalConfig?.fecha_limite &&
    fiscalConfig.fecha_limite >= today() &&
    rangeStart &&
    rangeEnd &&
    rangeStart[1] === fiscalPrefix &&
    rangeEnd[1] === fiscalPrefix &&
    Number(rangeStart[2]) <= nextCorrelative &&
    nextCorrelative <= Number(rangeEnd[2]),
  );

  const customerOptions = useMemo(() => {
    const options = sales.map((item: any) => ({
        name: item.customer_name || "",
        rtn: item.customer_rtn || "",
        address: item.customer_address || "",
        email: item.customer_email || "",
        phone: item.customer_phone || "",
      }));
    const unique = new Map<string, (typeof options)[number]>();
    for (const option of options) {
      if (option.name.trim()) unique.set(`${option.name.trim().toLowerCase()}|${option.phone.trim()}`, option);
    }
    const search = customerSearch.trim().toLowerCase();
    return Array.from(unique.values())
      .filter((item) => !search || [item.name, item.rtn, item.phone, item.email].some((value) => value.toLowerCase().includes(search)))
      .slice(0, 20);
  }, [sales, customerSearch]);

  const resetInvoiceForm = () => {
    setCustomer("Consumidor Final");
    setCustomerRtn("");
    setCustomerAddress("");
    setCustomerEmail("");
    setPhone("");
    setNoOrdenExenta("");
    setNoConstanciaExonerado("");
    setNoRegistroSag("");
    setNotes("");
    setConditions("Precios en Lempiras. Impuestos incluidos donde aplique.");
    setCustomerSearch("");
    setPaymentMethod("cash");
    setPaymentStatus("paid");
    setPaymentAccountId("");
    setCart([]);
    setReservation(null);
    setWebOrder(null);
  };

  const openNewInvoice = () => {
    resetInvoiceForm();
    setIsCreatingInvoice(true);
  };

  const closeInvoiceForm = () => {
    setIsCreatingInvoice(false);
    resetInvoiceForm();
    if (reservationId || webOrderId) {
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.delete("reservation_id");
      currentUrl.searchParams.delete("web_order_id");
      window.history.replaceState(null, "", currentUrl);
    }
  };

  const addInvoiceLine = () => {
    if (reservation) return;
    const product = products.find((item) => item.id === lineProductId);
    const quantity = Number(lineQuantity);
    if (!product?.recipe_id || !Number.isInteger(quantity) || quantity <= 0) {
      toast({ title: "Selecciona un producto y revisa la cantidad", variant: "destructive" });
      return;
    }
    const alreadyAdded = cart
      .filter((line) => line.web_product_id === product.id)
      .reduce((sum, line) => sum + line.quantity, 0);
    if (quantity + alreadyAdded > product.available) {
      toast({ title: "Existencias insuficientes", description: `${product.name}: disponibles ${product.available}.`, variant: "destructive" });
      return;
    }
    const previousRecipeLine = cart.find((item) => item.recipe_id === product.recipe_id);
    if (previousRecipeLine && previousRecipeLine.tipo_gravamen !== lineTaxType) {
      toast({ title: "Usa la misma clasificación SAR para los productos de una misma receta.", variant: "destructive" });
      return;
    }
    const line: CartLine = { recipe_id: product.recipe_id, web_product_id: product.id, quantity, price_type: linePriceType, tipo_gravamen: lineTaxType };
    if (!priceFor(line)) {
      toast({ title: `Este producto no tiene un precio configurado: ${product.name}`, variant: "destructive" });
      return;
    }
    setCart((current) => [...current, line]);
    setLineProductId("");
    setLineQuantity("1");
    setLineDialogOpen(false);
  };

  const save = async (issue: boolean) => {
    if (!cart.length) {
      toast({ title: "Agrega al menos un producto a la factura", variant: "destructive" });
      return;
    }
    if (["transfer", "card"].includes(paymentMethod) && !paymentAccountId) {
      toast({ title: "Selecciona la cuenta bancaria para este cobro", variant: "destructive" });
      return;
    }
    if (!customer.trim()) {
      toast({ title: "Ingresa el nombre o razón social del cliente", variant: "destructive" });
      return;
    }
    if (customerRtn.trim() && !/^\d{14}$/.test(customerRtn.replace(/\D/g, ""))) {
      toast({ title: "El RTN del cliente debe contener 14 dígitos", variant: "destructive" });
      return;
    }
    if (issue && !fiscalConfigReady) {
      toast({ title: "Configura primero los datos fiscales del SAR", description: "Se requiere un CAI vigente y un rango de correlativos autorizado.", variant: "destructive" });
      return;
    }
    if (issue && cart.some((line) => line.tipo_gravamen === "exonerado") &&
        (!noOrdenExenta.trim() || !noConstanciaExonerado.trim())) {
      toast({ title: "Completa los datos de exoneración", description: "Las líneas exoneradas requieren orden exenta y constancia de exoneración.", variant: "destructive" });
      return;
    }
    setSaving(true);
    const taxTypesByRecipe = Object.fromEntries(cart.map((line) => [line.recipe_id, line.tipo_gravamen]));
    const fiscalDetails = {
      tax_types: taxTypesByRecipe,
      no_orden_exenta: noOrdenExenta.trim() || null,
      no_constancia_exonerado: noConstanciaExonerado.trim() || null,
      no_registro_sag: noRegistroSag.trim() || null,
      notes: notes.trim() || null,
      conditions: conditions.trim() || null,
    };
    const invoiceDetails = {
      customer_rtn: customerRtn.trim() || null,
      customer_address: customerAddress.trim() || null,
      customer_email: customerEmail.trim() || null,
      notes: notes.trim() || null,
      conditions: conditions.trim() || null,
      fiscal_details: fiscalDetails,
      financial_account_id: ["transfer", "card"].includes(paymentMethod) ? paymentAccountId : null,
    };
    if (webOrder) {
      const { data: result, error } = await supabase.rpc("complete_web_order_sar", {
        p_order_id: webOrder.id,
        p_customer_name: customer.trim(),
        p_customer_phone: phone.trim() || null,
        p_payment_method: paymentMethod,
        p_payment_status: paymentStatus,
        p_customer_rtn: customerRtn.trim() || null,
        p_customer_address: customerAddress.trim() || null,
        p_customer_email: customerEmail.trim() || null,
        p_fiscal_details: fiscalDetails,
        p_financial_account_id: invoiceDetails.financial_account_id,
      });
      if (error) {
        setSaving(false);
        toast({ title: "No se pudo emitir la factura del pedido", description: error.message, variant: "destructive" });
        return;
      }
      if (!result?.sale_id || !result?.factura?.numero_factura) {
        setSaving(false);
        toast({ title: "No se pudo emitir la factura SAR", description: "La operación no devolvió un correlativo fiscal.", variant: "destructive" });
        return;
      }
      setSaving(false);
      toast({ title: `Factura SAR ${result.factura.numero_factura} emitida; pedido entregado` });
      setCart([]);
      setWebOrder(null);
      setIsCreatingInvoice(false);
      setConfirmReservationSaleOpen(false);
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.delete("web_order_id");
      window.history.replaceState(null, "", currentUrl);
      await load(null, null);
      return;
    }
    if (reservation) {
      const { data: result, error } = await supabase.rpc("complete_manual_reservation_sar", {
        p_reservation_id: reservation.id,
        p_customer_name: customer.trim() || reservation.customer_name,
        p_customer_phone: phone.trim() || null,
        p_payment_method: paymentMethod,
        p_payment_status: paymentStatus,
        p_price_type: cart[0].price_type,
        p_customer_rtn: customerRtn.trim() || null,
        p_customer_address: customerAddress.trim() || null,
        p_customer_email: customerEmail.trim() || null,
        p_fiscal_details: fiscalDetails,
        p_financial_account_id: invoiceDetails.financial_account_id,
      });
      if (error) {
        setSaving(false);
        toast({ title: "No se pudo emitir la factura de la reservación", description: error.message, variant: "destructive" });
        return;
      }
      const saleId = result?.sale_id;
      if (!saleId || !result?.factura?.numero_factura) {
        setSaving(false);
        toast({ title: "No se pudo emitir la factura SAR", description: "La operación no devolvió un correlativo fiscal.", variant: "destructive" });
        return;
      }
      setSaving(false);
      toast({ title: `Factura SAR ${result.factura.numero_factura} emitida y reservación completada` });
      setCart([]);
      setReservation(null);
      setIsCreatingInvoice(false);
      setConfirmReservationSaleOpen(false);
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.delete("reservation_id");
      window.history.replaceState(null, "", currentUrl);
      await load(null, null);
      return;
    }
    const { data: saleId, error } = await supabase.rpc("save_web_products_sales_order", {
      p_customer_name: customer.trim() || "Consumidor Final",
      p_customer_phone: phone.trim() || null,
      p_payment_method: paymentMethod,
      p_payment_status: paymentStatus,
      p_items: cart.map(({ web_product_id, quantity, price_type }) => ({ web_product_id, quantity, price_type })),
    });
    if (error) {
      setSaving(false);
      toast({ title: "No se pudo guardar la factura", description: error.message, variant: "destructive" });
      return;
    }
    if (!saleId) {
      setSaving(false);
      toast({ title: "No se pudo guardar la factura", description: "La operación no devolvió el comprobante creado.", variant: "destructive" });
      return;
    }
    if (saleId) {
      const { error: accountError } = await supabase.from("sales")
        .update(invoiceDetails)
        .eq("id", saleId);
      if (accountError) {
        setSaving(false);
        toast({
          title: "Borrador guardado, pero no se guardaron todos sus datos",
          description: `${accountError.message} Actualízalo antes de emitir.`,
          variant: "destructive",
        });
        await load();
        return;
      }
    }
    let issuedNumber: string | null = null;
    if (issue) {
      const { data: issueResult, error: issueError } = await supabase.rpc("issue_sales_order_sar", { p_sale_id: saleId });
      if (issueError) {
        setSaving(false);
        toast({ title: "Borrador guardado; no se pudo emitir la factura SAR", description: issueError.message, variant: "destructive" });
        await load();
        return;
      }
      issuedNumber = issueResult?.factura?.numero_factura || null;
    }
    setSaving(false);
    toast({ title: issue ? `Factura SAR ${issuedNumber || "emitida"}` : "Borrador guardado" });
    resetInvoiceForm();
    setIsCreatingInvoice(false);
    await load();
  };

  const issueDraft = async (saleId: string) => {
    setSaving(true);
    const { data, error } = await supabase.rpc("issue_sales_order_sar", { p_sale_id: saleId });
    setSaving(false);
    if (error) toast({ title: "No se pudo emitir la factura SAR", description: error.message, variant: "destructive" });
    else { toast({ title: `Factura SAR ${data?.factura?.numero_factura || ""} emitida` }); await load(); }
  };

  const cancelPendingSale = async () => {
    if (!saleToCancel) return;
    if (!cancelAccessCode.trim()) {
      toast({ title: "Ingresa la clave de acceso", variant: "destructive" });
      return;
    }
    setCancellingSale(true);
    const { error } = await supabase.rpc("cancel_pending_sales_order", {
      p_sale_id: saleToCancel.id,
      p_access_code: cancelAccessCode,
    });
    setCancellingSale(false);
    if (error) {
      toast({ title: "No se pudo eliminar el comprobante pendiente", description: error.message, variant: "destructive" });
      return;
    }
    toast({
      title: "Comprobante pendiente eliminado",
      description: saleToCancel.fiscal_invoice_id
        ? "Se restauró el stock. El comprobante SAR y su correlativo se conservaron."
        : "Se restauró el stock disponible.",
    });
    setSaleToCancel(null);
    setCancelAccessCode("");
    await load();
  };

  const openReturnDialog = async (sale: any) => {
    const refundPrices = new Map<string, number>();
    for (const item of sale.sale_items || []) refundPrices.set(item.id, Number(item.unit_price));
    if (sale.fiscal_invoice_id) {
      const { data, error } = await supabase.from("facturas")
        .select("fiscal_snapshot,detalle_facturas(linea,cantidad,total_linea)")
        .eq("id", sale.fiscal_invoice_id)
        .maybeSingle();
      if (error) {
        toast({ title: "No se pudo preparar la devolución", description: error.message, variant: "destructive" });
        return;
      }
      if (data && data.fiscal_snapshot?.precios_incluyen_isv !== true) {
        const saleItems = [...(sale.sale_items || [])].sort((a: any, b: any) =>
          a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
        );
        const invoiceLines = [...(data.detalle_facturas || [])].sort((a: any, b: any) => a.linea - b.linea);
        saleItems.forEach((item: any, index: number) => {
          const fiscalLine = invoiceLines[index];
          if (fiscalLine && Number(fiscalLine.cantidad) > 0) {
            refundPrices.set(item.id, Number(fiscalLine.total_linea) / Number(fiscalLine.cantidad));
          }
        });
      }
    }
    const alreadyReturned = new Map<string, number>();
    for (const saleReturn of salesReturns.filter((item) => item.sale_id === sale.id)) {
      for (const item of saleReturn.sales_return_items || []) {
        alreadyReturned.set(item.sale_item_id, (alreadyReturned.get(item.sale_item_id) || 0) + Number(item.quantity || 0));
      }
    }
    setReturnSale(sale);
    setReturnReason("");
    setReturnLines((sale.sale_items || []).map((item: any) => ({
      sale_item_id: item.id,
      recipe_name: item.recipe_name,
      sold_quantity: Number(item.quantity),
      returned_quantity: alreadyReturned.get(item.id) || 0,
      quantity: "0",
      restocked: true,
      unit_price: refundPrices.get(item.id) ?? Number(item.unit_price),
    })));
    setReturnDialogOpen(true);
  };

  const submitReturn = async () => {
    if (!returnSale) return;
    const items = returnLines
      .filter((line) => Number(line.quantity) > 0)
      .map((line) => ({
        sale_item_id: line.sale_item_id,
        quantity: Number(line.quantity),
        restocked: line.restocked,
      }));
    if (items.length === 0) {
      toast({ title: "Selecciona la cantidad de al menos un producto", variant: "destructive" });
      return;
    }
    if (!returnReason.trim()) {
      toast({ title: "Ingresa el motivo de la devolución", variant: "destructive" });
      return;
    }
    const exceedsAvailable = returnLines.some((line) =>
      Number(line.quantity) < 0 ||
      Number(line.quantity) > line.sold_quantity - line.returned_quantity ||
      !Number.isInteger(Number(line.quantity))
    );
    if (exceedsAvailable) {
      toast({ title: "Revisa las cantidades; no pueden superar las unidades disponibles para devolución.", variant: "destructive" });
      return;
    }

    setSavingReturn(true);
    const { data, error } = await supabase.rpc("return_sales_invoice_internal", {
      p_sale_id: returnSale.id,
      p_items: items,
      p_reason: returnReason.trim(),
    });
    setSavingReturn(false);
    if (error) {
      toast({ title: "No se pudo registrar la devolución", description: error.message, variant: "destructive" });
      return;
    }
    toast({
      title: "Devolución interna registrada",
      description: `Reembolso de ${currency(data?.amount)}. La factura SAR original permanece sin cambios.`,
    });
    setReturnDialogOpen(false);
    setReturnSale(null);
    setReturnLines([]);
    setReturnReason("");
    await load();
  };

  const openSaleDetail = async (sale: any) => {
    setSelectedSale(sale);
    setSelectedFiscalInvoice(null);
    if (sale.fiscal_invoice_id) {
      const { data, error } = await supabase.from("facturas")
        .select("*,detalle_facturas(*)")
        .eq("id", sale.fiscal_invoice_id)
        .maybeSingle();
      if (error) {
        toast({ title: "No se pudo cargar la factura SAR", description: error.message, variant: "destructive" });
        return;
      }
      if (!data) {
        toast({ title: "Factura fiscal no encontrada", description: "Revisa la migración SAR y el vínculo del comprobante.", variant: "destructive" });
        return;
      }
      setSelectedFiscalInvoice(data);
    }
    setSaleDetailOpen(true);
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PageTitle title="Facturación" description={isCreatingInvoice ? "Crear comprobantes de productos y servicios" : "Comprobantes y borradores de venta."}>
        <div className="flex flex-wrap gap-2">
          {!isCreatingInvoice && <Button variant="outline" asChild><Link href="/cotizar"><FilePlus2 className="mr-2 h-4 w-4" />Crear cotización</Link></Button>}
          <Button onClick={() => isCreatingInvoice ? closeInvoiceForm() : openNewInvoice()}>
            {isCreatingInvoice ? "Volver a comprobantes" : "Nueva factura"}
          </Button>
        </div>
      </PageTitle>
      {isCreatingInvoice && (
        <>
          {reservation && <p className="rounded-md bg-muted p-3 text-sm">Factura del apartado de {reservation.product_name} · {reservation.quantity} unidad(es). La reservación se completará al emitir.</p>}
          {webOrder && <p className="rounded-md bg-muted p-3 text-sm">Pedido {webOrder.order_number} · {webOrder.customer_name}. Se marcará entregado cuando se emita la factura.</p>}
          <Card className={fiscalConfigReady ? "border-primary/30" : "border-destructive/50"}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Autorización fiscal SAR</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {fiscalConfigReady ? <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <p><strong>Emisor:</strong> {fiscalConfig.nombre_comercial || fiscalConfig.nombre} · RTN {fiscalConfig.rtn}</p>
                  <p><strong>CAI:</strong> <span className="font-mono">{fiscalConfig.cai}</span></p>
                  <p><strong>Rango:</strong> <span className="font-mono">{fiscalConfig.rango_inicio} — {fiscalConfig.rango_fin}</span></p>
                  <p><strong>Fecha límite:</strong> {fiscalConfig.fecha_limite}</p>
                  <p className="font-mono sm:col-span-2"><strong>Correlativo siguiente (estimado):</strong> {provisionalNumber}</p>
                </div>
                <p className="text-xs text-muted-foreground">El correlativo se confirma y avanza de forma atómica al emitir, según el rango autorizado y la configuración SAR.</p>
              </> : <div className="space-y-2">
                <p className="text-destructive">No hay una autorización fiscal completa y vigente. No se emitirá la factura hasta configurar el CAI, rango y correlativo.</p>
                <Button size="sm" variant="outline" asChild><Link href="/administracion/configuracion-fiscal-sar">Abrir Configuración Fiscal / SAR</Link></Button>
              </div>}
            </CardContent>
          </Card>
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_350px]">
            <div className="space-y-6">
              <Card>
                <CardHeader><CardTitle>Datos del Cliente</CardTitle></CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-1.5 text-sm sm:col-span-2">Nombre / Razón Social *
                    <Popover open={customerComboOpen} onOpenChange={(open) => {
                      if (open) setCustomerSearch("");
                      setCustomerComboOpen(open);
                    }}>
                      <PopoverTrigger asChild>
                        <Button type="button" variant="outline" role="combobox" aria-expanded={customerComboOpen} className="w-full justify-between font-normal">
                          <span className={`truncate text-left ${customer ? "" : "text-muted-foreground"}`}>{customer || "Buscar o escribir cliente…"}</span>
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-[min(42rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] p-0" align="start" sideOffset={4}>
                        <Command shouldFilter={false} className="w-full">
                          <CommandInput className="w-full" value={customerSearch} onValueChange={setCustomerSearch} placeholder="Buscar cliente…" />
                          <CommandList>
                            {!customerSearch && customerOptions.length === 0 && <CommandEmpty>No hay clientes anteriores.</CommandEmpty>}
                            <CommandGroup>
                              {customerSearch.trim() && (
                                <CommandItem value="__custom_customer__" onSelect={() => {
                                  setCustomer(customerSearch.trim());
                                  setCustomerRtn("");
                                  setCustomerAddress("");
                                  setCustomerEmail("");
                                  setPhone("");
                                  setCustomerSearch("");
                                  setCustomerComboOpen(false);
                                }}>
                                  <Search className="mr-2 h-4 w-4 text-muted-foreground" />
                                  Usar “{customerSearch.trim()}”
                                </CommandItem>
                              )}
                              {customerOptions.map((option, index) => (
                                <CommandItem key={`${option.name}-${option.phone}-${index}`} value={`${option.name}-${option.phone}`} onSelect={() => {
                                  setCustomer(option.name);
                                  setCustomerRtn(option.rtn);
                                  setCustomerAddress(option.address);
                                  setCustomerEmail(option.email);
                                  setPhone(option.phone);
                                  setCustomerSearch(option.name);
                                  setCustomerComboOpen(false);
                                }}>
                                  <Check className={`mr-2 h-4 w-4 ${customer === option.name ? "opacity-100" : "opacity-0"}`} />
                                  <span className="min-w-0 flex-1 truncate">{option.name}</span>
                                  {option.phone && <span className="ml-2 text-xs text-muted-foreground">{option.phone}</span>}
                                </CommandItem>
                              ))}
                              {customerSearch.trim() && customerOptions.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">No hay coincidencias anteriores.</p>}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </label>
                  <label className="space-y-1.5 text-sm">RTN
                    <Input value={customerRtn} maxLength={14} onChange={(event) => setCustomerRtn(event.target.value.replace(/\D/g, "").slice(0, 14))} placeholder="RTN (14 dígitos)" />
                    {webOrder && customerRtn === "9999999999999" && <span className="block text-xs text-amber-700">RTN provisional; reemplázalo por uno válido de 14 dígitos antes de emitir.</span>}
                  </label>
                  <label className="space-y-1.5 text-sm">Dirección
                    <Input value={customerAddress} onChange={(event) => setCustomerAddress(event.target.value)} placeholder="Dirección del cliente" />
                  </label>
                  <label className="space-y-1.5 text-sm">Email
                    <Input type="email" value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} placeholder="correo@ejemplo.com" />
                  </label>
                  <label className="space-y-1.5 text-sm">Teléfono
                    <Input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Número de teléfono" />
                  </label>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <div><CardTitle>Ítems / Servicios</CardTitle>{reservation && <p className="mt-1 text-sm text-muted-foreground">Producto apartado: {reservation.product_name} × {reservation.quantity}</p>}{webOrder && <p className="mt-1 text-sm text-muted-foreground">Productos y precios del pedido {webOrder.order_number}</p>}</div>
                  {!reservation && !webOrder && <Button type="button" onClick={() => setLineDialogOpen(true)}><Search className="mr-2 h-4 w-4" />Agregar</Button>}
                </CardHeader>
                <CardContent>
                  {cart.length === 0 ? <div className="rounded-md border border-dashed py-8 text-center text-sm text-muted-foreground">Sin ítems. Haga clic en "Agregar".</div> : (
                    <div className="space-y-3">
                      <div className="hidden grid-cols-[minmax(0,1fr)_90px_140px_130px_40px] gap-3 border-b pb-2 text-xs font-medium text-muted-foreground sm:grid">
                        <span>Descripción</span><span className="text-right">Cantidad</span><span className="text-right">P. Unitario (ISV incl.)</span><span className="text-right">Total</span><span />
                      </div>
                      {cart.map((line, index) => {
                        const product = products.find((item) => item.id === line.web_product_id);
                        const unitPrice = priceFor(line);
                        return <div key={`${line.web_product_id}-${index}`} className="grid gap-2 border-b pb-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_90px_140px_130px_40px] sm:items-center sm:gap-3 sm:pb-2">
                          <span className="min-w-0 truncate font-medium">{product?.name || "Producto"}<small className="block text-muted-foreground">{getLabelGravamen(line.tipo_gravamen, fiscalRates)}</small></span>
                          <span className="text-sm sm:text-right">{line.quantity}</span>
                          <span className="text-sm sm:text-right">{currency(unitPrice)}</span>
                          <span className="font-medium sm:text-right">{currency(line.quantity * unitPrice)}</span>
                          {!reservation && !webOrder && <Button type="button" size="icon" variant="ghost" aria-label="Quitar ítem" onClick={() => setCart((current) => current.filter((_, lineIndex) => lineIndex !== index))}><Trash2 className="h-4 w-4" /></Button>}
                        </div>;
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>Datos SAR adicionales</CardTitle></CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-1.5 text-sm">Número de orden exenta
                    <Input value={noOrdenExenta} onChange={(event) => setNoOrdenExenta(event.target.value)} />
                  </label>
                  <label className="space-y-1.5 text-sm">Constancia de exonerado
                    <Input value={noConstanciaExonerado} onChange={(event) => setNoConstanciaExonerado(event.target.value)} />
                  </label>
                  <label className="space-y-1.5 text-sm sm:col-span-2">Registro SAG (si aplica)
                    <Input value={noRegistroSag} onChange={(event) => setNoRegistroSag(event.target.value)} />
                  </label>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>Notas y Condiciones</CardTitle></CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-1.5 text-sm">Notas / Observaciones
                    <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notas para el cliente" />
                  </label>
                  <label className="space-y-1.5 text-sm">Condiciones
                    <Textarea value={conditions} onChange={(event) => setConditions(event.target.value)} />
                  </label>
                </CardContent>
              </Card>
            </div>

            <Card className="lg:sticky lg:top-4">
              <CardHeader><CardTitle>Resumen</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2 border-b pb-4 text-sm">
                  <p className="text-xs text-muted-foreground">Los precios de venta ya incluyen el ISV aplicable.</p>
                  <div className="flex justify-between"><span>Subtotal antes de ISV</span><span>{currency(fiscalTotals.subtotal)}</span></div>
                  {fiscalTotals.exentos > 0 && <div className="flex justify-between"><span>Valores exentos</span><span>{currency(fiscalTotals.exentos)}</span></div>}
                  {fiscalTotals.exonerados > 0 && <div className="flex justify-between"><span>Valores exonerados</span><span>{currency(fiscalTotals.exonerados)}</span></div>}
                  {fiscalTotals.tasaCero > 0 && <div className="flex justify-between"><span>Valores tasa cero</span><span>{currency(fiscalTotals.tasaCero)}</span></div>}
                  {fiscalTotals.grav15 > 0 && <div className="flex justify-between"><span>Gravable ISV {fiscalRates.tasa_isv_15 ?? 15}%</span><span>{currency(fiscalTotals.grav15)}</span></div>}
                  {fiscalTotals.isv15 > 0 && <div className="flex justify-between"><span>ISV {fiscalRates.tasa_isv_15 ?? 15}%</span><span>{currency(fiscalTotals.isv15)}</span></div>}
                  {fiscalTotals.grav18 > 0 && <div className="flex justify-between"><span>Gravable ISV {fiscalRates.tasa_isv_18 ?? 18}%</span><span>{currency(fiscalTotals.grav18)}</span></div>}
                  {fiscalTotals.isv18 > 0 && <div className="flex justify-between"><span>ISV {fiscalRates.tasa_isv_18 ?? 18}%</span><span>{currency(fiscalTotals.isv18)}</span></div>}
                  <div className="flex justify-between text-lg font-bold"><span>TOTAL</span><span>{currency(total)}</span></div>
                  <p className="text-right text-xs text-muted-foreground">{cart.reduce((sum, line) => sum + line.quantity, 0)} ítems</p>
                </div>
                <label className="block space-y-1.5 text-sm">Método de pago
                  <Select value={paymentMethod} onValueChange={(method) => { setPaymentMethod(method); if (!["transfer", "card"].includes(method)) setPaymentAccountId(""); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{paymentMethods.map((method) => <SelectItem key={method} value={method}>{paymentMethodLabels[method]}</SelectItem>)}</SelectContent>
                  </Select>
                </label>
                <label className="block space-y-1.5 text-sm">Estado de pago
                  <Select value={paymentStatus} onValueChange={setPaymentStatus}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="paid">Pagado</SelectItem><SelectItem value="pending">Pendiente</SelectItem></SelectContent>
                  </Select>
                </label>
                {["transfer", "card"].includes(paymentMethod) && <BankAccountField value={paymentAccountId} onChange={setPaymentAccountId} />}
                <div className="space-y-2 pt-2">
                  {!reservation && !webOrder && <Button className="w-full" variant="outline" disabled={saving} onClick={() => save(false)}>{saving ? "Guardando..." : "Guardar borrador"}</Button>}
                  <Button className="w-full" disabled={saving || !cart.length || !fiscalConfigReady} onClick={() => reservation || webOrder ? setConfirmReservationSaleOpen(true) : save(true)}>
                    <ClipboardList className="mr-2 h-4 w-4" />{saving ? "Procesando..." : webOrder ? "Emitir factura y entregar" : "Emitir factura"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <Dialog open={lineDialogOpen} onOpenChange={setLineDialogOpen}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
              <DialogHeader><DialogTitle>Agregar ítem</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <label className="block space-y-1.5 text-sm">Producto
                  <Select value={lineProductId} onValueChange={setLineProductId}>
                    <SelectTrigger><SelectValue placeholder="Seleccionar producto" /></SelectTrigger>
                    <SelectContent>{products.filter((product) => product.active && product.recipe_id).map((product) => (
                      <SelectItem key={product.id} value={product.id} disabled={product.available <= 0}>{product.name} · {product.available} disponibles</SelectItem>
                    ))}</SelectContent>
                  </Select>
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-1.5 text-sm">Tipo de precio
                    <Select value={linePriceType} onValueChange={(value) => setLinePriceType(value as CartLine["price_type"])}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="detail">Detalle</SelectItem><SelectItem value="wholesale">Por mayor</SelectItem><SelectItem value="event">Eventos</SelectItem></SelectContent>
                    </Select>
                  </label>
                  <label className="space-y-1.5 text-sm">Clasificación SAR / ISV
                    <Select value={lineTaxType} onValueChange={(value) => setLineTaxType(value as TipoGravamen)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{(["gravado_15", "gravado_18", "exento", "exonerado", "tasa_cero"] as TipoGravamen[]).map((taxType) => (
                        <SelectItem key={taxType} value={taxType}>{getLabelGravamen(taxType, fiscalRates)}</SelectItem>
                      ))}</SelectContent>
                    </Select>
                  </label>
                  <label className="space-y-1.5 text-sm">Cantidad
                    <Input type="number" min="1" step="1" value={lineQuantity} onChange={(event) => setLineQuantity(event.target.value)} />
                  </label>
                </div>
                {(() => {
                  const selectedProduct = products.find((product) => product.id === lineProductId);
                  const selectedPrice = selectedProduct?.recipe_id
                    ? priceFor({
                        recipe_id: selectedProduct.recipe_id,
                        web_product_id: selectedProduct.id,
                        quantity: 1,
                        price_type: linePriceType,
                        tipo_gravamen: lineTaxType,
                      })
                    : 0;
                  const quantity = Number(lineQuantity);
                  const lineTotal = Number.isInteger(quantity) && quantity > 0 ? selectedPrice * quantity : 0;
                  return selectedProduct ? (
                    <div className="rounded-md border bg-muted/30 p-3 text-sm">
                      <p className="font-medium">{selectedProduct.name}</p>
                      <p className="mt-1 flex justify-between gap-3"><span>Precio unitario (ISV incluido)</span><span>{currency(selectedPrice)}</span></p>
                      <p className="mt-1 flex justify-between gap-3 font-semibold"><span>Total a cobrar</span><span>{currency(lineTotal)}</span></p>
                    </div>
                  ) : <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Selecciona un producto para ver el precio de venta.</p>;
                })()}
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setLineDialogOpen(false)}>Cancelar</Button>
                  <Button type="button" onClick={addInvoiceLine}>Agregar ítem</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}
      <AlertDialog open={confirmReservationSaleOpen} onOpenChange={setConfirmReservationSaleOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{webOrder ? "¿Facturar y entregar el pedido?" : "¿Confirmar venta?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {webOrder
                ? `Se emitirá la factura para el pedido ${webOrder.order_number} de ${webOrder.customer_name}. Solo si la emisión es exitosa, el pedido quedará entregado.`
                : `Se facturarán ${reservation?.quantity} unidad(es) de ${reservation?.product_name} para ${reservation?.customer_name}. Al confirmar, la reservación se completará y se descontará el stock.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={saving} onClick={() => save(true)}>
              {saving ? "Procesando..." : "Confirmar venta"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {!isCreatingInvoice && <Card>
        <CardHeader><CardTitle>Comprobantes y borradores</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {loading ? <p className="text-sm text-muted-foreground">Cargando facturas...</p> : sales.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No hay comprobantes.</p> : sales.map((sale) => (
            <div key={sale.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
              <div>
                <p className="font-medium">{sale.invoice_number || "Borrador"} · {sale.customer_name}</p>
                <p className="text-xs text-muted-foreground">{(sale.sale_items || []).map((item: any) => `${item.recipe_name} × ${item.quantity}`).join(" · ") || "Sin productos"} · {sale.payment_status === "paid" ? "Pagado" : sale.payment_status === "lost" ? "Incobrable" : "Pendiente"}</p>
                {salesReturns.some((item) => item.sale_id === sale.id) && <p className="mt-1 text-xs text-muted-foreground">Devoluciones internas: {currency(salesReturns.filter((item) => item.sale_id === sale.id).reduce((sum, item) => sum + Number(item.amount || 0), 0))}</p>}
              </div>
            <div className="flex items-center gap-2">
              <span className="font-semibold">{currency(sale.total)}</span>
              {sale.status === "issued" && <Button size="sm" variant="outline" onClick={() => void openSaleDetail(sale)}><Eye className="mr-2 h-4 w-4" />Ver detalle</Button>}
              {sale.status === "issued" && <Button size="sm" variant="outline" disabled={sale.payment_status !== "paid"} title={sale.payment_status !== "paid" ? "Solo se pueden reembolsar facturas pagadas." : undefined} onClick={() => void openReturnDialog(sale)}>Devolver</Button>}
              {sale.status === "draft" && <Button size="sm" disabled={!fiscalConfigReady || saving} onClick={() => void issueDraft(sale.id)}>Emitir</Button>}
              {sale.payment_status === "pending" && <Button size="sm" variant="destructive" onClick={() => { setSaleToCancel(sale); setCancelAccessCode(""); }}><Trash2 className="mr-2 h-4 w-4" />Eliminar</Button>}
            </div>
            </div>
          ))}
        </CardContent>
      </Card>}
      <Dialog open={saleDetailOpen} onOpenChange={setSaleDetailOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>Detalle del comprobante {selectedSale?.invoice_number}</DialogTitle></DialogHeader>
          {selectedSale && (
            <>
            <div ref={receiptRef}>
              {selectedFiscalInvoice ? <>
                <PrintFactura
                  factura={{
                    ...selectedFiscalInvoice,
                    payment_method: selectedSale.payment_method,
                    payment_status: selectedSale.payment_status,
                    notas: selectedSale.notes,
                    condiciones: selectedSale.conditions,
                    cliente_telefono: selectedSale.customer_phone,
                  }}
                  dfact={fiscalConfig}
                  branding={printBranding}
                  lineas={(selectedFiscalInvoice.detalle_facturas || [])
                    .sort((a: any, b: any) => a.linea - b.linea)
                    .map((item: any) => ({
                      id: item.id,
                      descripcion: item.descripcion,
                      cantidad: Number(item.cantidad),
                      precioUnitario: Number(item.precio_unitario),
                      descuento: Number(item.descuento),
                      tipoGravamen: item.tipo_gravamen as TipoGravamen,
                    }))}
                />
              </> : <InternalReceipt sale={selectedSale} branding={printBranding} />}
            </div>
            {selectedFiscalInvoice && <div className="rounded-md border p-3 text-sm">
              <p><strong>Método de pago:</strong> {paymentMethodLabels[selectedSale.payment_method] || selectedSale.payment_method}</p>
              <p><strong>Estado de pago:</strong> {selectedSale.payment_status === "paid" ? "Pagado" : "Pendiente"}</p>
              {selectedSale.notes && <p><strong>Notas:</strong> {selectedSale.notes}</p>}
              {selectedSale.conditions && <p><strong>Condiciones:</strong> {selectedSale.conditions}</p>}
            </div>}
            {salesReturns.filter((item) => item.sale_id === selectedSale.id).length > 0 && (
              <div className="space-y-2 rounded-md border p-3 text-sm">
                <p className="font-semibold">Devoluciones internas (no modifican la factura SAR)</p>
                {salesReturns.filter((item) => item.sale_id === selectedSale.id).map((saleReturn) => (
                  <div key={saleReturn.id} className="border-t pt-2">
                    <p>{saleReturn.return_date} · Reembolso {currency(saleReturn.amount)} · {paymentMethodLabels[saleReturn.payment_method] || saleReturn.payment_method} · Cuenta {saleReturn.financial_account_id}</p>
                    <p className="text-muted-foreground">{saleReturn.reason}</p>
                    <p className="text-muted-foreground">{(saleReturn.sales_return_items || []).map((item: any) => {
                      const returnedLine = selectedSale.sale_items?.find((saleItem: any) => saleItem.id === item.sale_item_id);
                      return `${returnedLine?.recipe_name || "Producto"} × ${item.quantity}${item.restocked ? " (reingresado)" : ""}`;
                    }).join(" · ")}</p>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end">
              <Button onClick={() => printReceipt()}><Printer className="mr-2 h-4 w-4" />Reimprimir factura</Button>
            </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={returnDialogOpen} onOpenChange={setReturnDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Devolución interna · {returnSale?.invoice_number}</DialogTitle>
            <p className="text-sm text-muted-foreground">Se registrará el reembolso en el mismo medio y cuenta de pago. La factura SAR original no se anula ni se modifica.</p>
          </DialogHeader>
          <div className="space-y-4">
            {returnLines.map((line, index) => {
              const remaining = line.sold_quantity - line.returned_quantity;
              const quantity = Number(line.quantity) || 0;
              return (
                <div key={line.sale_item_id} className="space-y-3 rounded-md border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{line.recipe_name}</p>
                      <p className="text-xs text-muted-foreground">Facturadas {line.sold_quantity} · Devueltas {line.returned_quantity} · Disponibles {remaining} · {currency(line.unit_price)} por unidad</p>
                    </div>
                    <label className="w-28 space-y-1 text-sm">Cantidad
                      <Input
                        type="number"
                        min="0"
                        max={remaining}
                        step="1"
                        value={line.quantity}
                        disabled={remaining <= 0}
                        onChange={(event) => setReturnLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, quantity: event.target.value } : item))}
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={line.restocked}
                      disabled={remaining <= 0}
                      onCheckedChange={(checked) => setReturnLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, restocked: checked === true } : item))}
                    />
                    Producto apto para reventa; reingresar al inventario
                  </label>
                </div>
              );
            })}
            <label className="block space-y-1.5 text-sm">Motivo de devolución
              <Textarea maxLength={500} value={returnReason} onChange={(event) => setReturnReason(event.target.value)} placeholder="Describe brevemente el motivo" />
            </label>
            <div className="flex justify-between rounded-md bg-muted/40 p-3 font-semibold">
              <span>Reembolso estimado</span>
              <span>{currency(returnLines.reduce((sum, line) => sum + Math.max(0, Number(line.quantity) || 0) * line.unit_price, 0))}</span>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={savingReturn} onClick={() => setReturnDialogOpen(false)}>Cancelar</Button>
              <Button variant="destructive" disabled={savingReturn} onClick={() => void submitReturn()}>
                {savingReturn ? "Registrando..." : "Registrar devolución y reembolso"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(saleToCancel)} onOpenChange={(open) => {
        if (!open && !cancellingSale) {
          setSaleToCancel(null);
          setCancelAccessCode("");
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar comprobante pendiente</DialogTitle>
            <p className="text-sm text-muted-foreground">
              Se retirará de la lista activa y se restaurará el stock. Si ya fue emitido en SAR, el comprobante y su correlativo se conservarán.
            </p>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm font-medium">{saleToCancel?.invoice_number || "Borrador"} · {saleToCancel?.customer_name}</p>
            <label className="block space-y-1.5 text-sm">Clave de acceso
              <Input type="password" autoComplete="current-password" value={cancelAccessCode} onChange={(event) => setCancelAccessCode(event.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={cancellingSale} onClick={() => { setSaleToCancel(null); setCancelAccessCode(""); }}>Cancelar</Button>
              <Button variant="destructive" disabled={cancellingSale} onClick={() => void cancelPendingSale()}>
                {cancellingSale ? "Verificando..." : "Confirmar eliminación"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function webProductImageUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path;
  return supabase.storage.from("jabon").getPublicUrl(path).data.publicUrl;
}

export function FinancePage() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<any>(null);
  const [sales, setSales] = useState<any[]>([]);
  const [salesReturns, setSalesReturns] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [incomes, setIncomes] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [loans, setLoans] = useState<any[]>([]);
  const [repayments, setRepayments] = useState<any[]>([]);
  const [financialAccounts, setFinancialAccounts] = useState<FinancialBalanceAccount[]>([]);
  const [financialEntries, setFinancialEntries] = useState<FinancialBalanceEntry[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [indirects, setIndirects] = useState<any[]>([]);
  const [from, setFrom] = useState(`${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today());
  const [transactionSearch, setTransactionSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [incomeDialogOpen, setIncomeDialogOpen] = useState(false);
  const [savingIncome, setSavingIncome] = useState(false);
  const [incomeForm, setIncomeForm] = useState({ concept: "", amount: "", income_date: today(), payment_status: "paid", payment_method: "cash", financial_account_id: "" });

  const load = async () => {
    setLoading(true);
    const [results, accountsResult, journalResult] = await Promise.all([
      Promise.all([
        supabase.from("finance_settings").select("*").eq("id", 1).maybeSingle(),
        supabase.from("sales").select("id,invoice_number,invoice_date,total,payment_status,paid_at,status,sale_items(cost_total)").eq("status", "issued"),
        supabase.from("sales_returns").select("return_date,amount,sales_return_items(quantity,unit_cost,restocked)"),
        supabase.from("expenses").select("description,category,amount,expense_date,payment_status,paid_at"),
        supabase.from("additional_incomes").select("concept,amount,income_date,payment_status,paid_at"),
        supabase.from("purchases").select("purchase_number,supplier_name,total,purchase_date,payment_status,payment_method,paid_at"),
        supabase.from("business_loans").select("id,principal,loan_date"),
        supabase.from("business_loan_repayments").select("business_loan_id,amount,payment_date"),
        supabase.from("materials").select("initial_stock,purchased,used,unit_cost"),
        supabase.from("indirects").select("stock,unit_cost"),
      ]),
      supabase.from("financial_accounts").select("code,account_type,opening_balance"),
      loadFinancialBalanceEntries(),
    ]);
    const error = results.find((result) => result.error)?.error || accountsResult.error || journalResult.error;
    if (error) toast({ title: "No se pudieron cargar los datos financieros", description: error.message, variant: "destructive" });
    else {
      setSettings(results[0].data);
      setSales(results[1].data || []);
      setSalesReturns(results[2].data || []);
      setExpenses(results[3].data || []);
      setIncomes(results[4].data || []);
      setPurchases(results[5].data || []);
      setLoans(results[6].data || []);
      setRepayments(results[7].data || []);
      setMaterials(results[8].data || []);
      setIndirects(results[9].data || []);
      setFinancialAccounts((accountsResult.data || []) as FinancialBalanceAccount[]);
      setFinancialEntries(journalResult.data);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const inRange = (date: string | null | undefined) => Boolean(date && date >= from && date <= to);
  const report = useMemo(() => {
    const periodSales = sales.filter((sale) => inRange(sale.invoice_date));
    const periodExpenses = expenses.filter((item) => inRange(item.expense_date));
    const periodIncome = incomes.filter((item) => inRange(item.income_date));
    const periodPurchases = purchases.filter((item) => inRange(item.purchase_date));
    const periodReturns = salesReturns.filter((item) => inRange(item.return_date));
    const returnsTotal = periodReturns.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const returnedCost = (items: any[]) => items.reduce((sum, saleReturn) =>
      sum + (saleReturn.sales_return_items || []).reduce((total: number, item: any) =>
        total + (item.restocked ? Number(item.unit_cost || 0) * Number(item.quantity || 0) : 0), 0), 0);
    const billed = periodSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0) - returnsTotal;
    const paidSales = periodSales.filter((sale) => sale.payment_status === "paid").reduce((sum, sale) => sum + Number(sale.total || 0), 0) - returnsTotal;
    const pendingSales = periodSales.filter((sale) => sale.payment_status === "pending").reduce((sum, sale) => sum + Number(sale.total || 0), 0);
    const lostSales = periodSales.filter((sale) => sale.payment_status === "lost").reduce((sum, sale) => sum + Number(sale.total || 0), 0);
    const expensesTotal = periodExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const incomesTotal = periodIncome.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const costOfGoods = periodSales.reduce((sum, sale) => sum + (sale.sale_items || []).reduce((total: number, item: any) => total + Number(item.cost_total || 0), 0), 0) - returnedCost(periodReturns);
    const profit = billed + incomesTotal - expensesTotal - costOfGoods;

    const openingDate = settings?.opening_date || "0000-01-01";
    const outstandingReceivables = sales
      .filter((sale) => sale.status === "issued" && sale.payment_status === "pending" && sale.invoice_date >= openingDate && sale.invoice_date <= to)
      .reduce((sum, sale) => sum + Number(sale.total || 0), 0);
    const outstandingPayables = purchases
      .filter((purchase) => purchase.payment_status === "pending" && purchase.purchase_date >= openingDate && purchase.purchase_date <= to)
      .reduce((sum, purchase) => sum + Number(purchase.total || 0), 0);
    const accountBalances = financialAccounts.map((account) => {
      const movementTotal = financialEntries
        .filter((entry) => entry.affects_balance && entry.account_id === account.code &&
          entry.entry_date >= openingDate && entry.entry_date <= to)
        .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
      return { ...account, expectedBalance: Number(account.opening_balance || 0) + movementTotal };
    });
    const cash = accountBalances.filter((account) => account.account_type === "cash")
      .reduce((sum, account) => sum + account.expectedBalance, 0);
    const bankBalance = accountBalances.filter((account) => account.account_type === "bank")
      .reduce((sum, account) => sum + account.expectedBalance, 0);
    const unidentifiedBankBalance = accountBalances.filter((account) => account.account_type === "unassigned")
      .reduce((sum, account) => sum + account.expectedBalance, 0);
    const loansAtDate = loans.filter((loan) => loan.loan_date <= to);
    const loanReceivables = loansAtDate.reduce((sum, loan) => {
      const repaid = repayments.filter((item) => item.business_loan_id === loan.id && item.payment_date <= to).reduce((total, item) => total + Number(item.amount || 0), 0);
      return sum + Math.max(Number(loan.principal || 0) - repaid, 0);
    }, 0);
    const commercialReceivables = Number(settings?.opening_receivables || 0) + outstandingReceivables;
    const payables = Number(settings?.opening_payables || 0) + outstandingPayables;
    const inventoryMaterials = materials.reduce((sum, item) => sum + (Number(item.initial_stock || 0) + Number(item.purchased || 0) - Number(item.used || 0)) * Number(item.unit_cost || 0), 0);
    const inventoryIndirects = indirects.reduce((sum, item) => sum + Number(item.stock || 0) * Number(item.unit_cost || 0), 0);
    const stockValue = inventoryMaterials + inventoryIndirects;
    const cumulativeSales = sales.filter((sale) => sale.invoice_date >= openingDate && sale.invoice_date <= to);
    const cumulativeReturns = salesReturns.filter((item) => item.return_date >= openingDate && item.return_date <= to);
    const cumulativeExpenses = expenses.filter((item) => item.expense_date >= openingDate && item.expense_date <= to);
    const cumulativeIncome = incomes.filter((item) => item.income_date >= openingDate && item.income_date <= to);
    const cumulativeCostOfGoods = cumulativeSales.reduce((sum, sale) => sum + (sale.sale_items || []).reduce((total: number, item: any) => total + Number(item.cost_total || 0), 0), 0) - returnedCost(cumulativeReturns);
    const cumulativeProfit = cumulativeSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0)
      - cumulativeReturns.reduce((sum, item) => sum + Number(item.amount || 0), 0)
      + cumulativeIncome.reduce((sum, item) => sum + Number(item.amount || 0), 0)
      - cumulativeExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0)
      - cumulativeCostOfGoods;
    const equity = Number(settings?.opening_equity || 0) + cumulativeProfit;
    const transactionRows = [
      ...periodSales.map((item) => ({ date: item.invoice_date, type: "Venta facturada", description: item.invoice_number || "Comprobante interno", status: item.payment_status, amount: Number(item.total || 0) })),
      ...periodReturns.map((item) => ({ date: item.return_date, type: "Devolución interna", description: "Reembolso de factura", status: "paid", amount: -Number(item.amount || 0) })),
      ...periodIncome.map((item) => ({ date: item.income_date, type: "Ingreso adicional", description: item.concept, status: item.payment_status, amount: Number(item.amount || 0) })),
      ...periodExpenses.map((item) => ({ date: item.expense_date, type: "Gasto", description: `${item.category}: ${item.description}`, status: item.payment_status, amount: -Number(item.amount || 0) })),
      ...periodPurchases.map((item) => ({ date: item.purchase_date, type: "Compra", description: `${item.purchase_number} · ${item.supplier_name}`, status: item.payment_status, amount: -Number(item.total || 0) })),
    ].sort((a, b) => b.date.localeCompare(a.date));
    return {
      billed, paidSales, pendingSales, lostSales, expensesTotal, incomesTotal, costOfGoods, profit, returnsTotal,
      cash, bankBalance, unidentifiedBankBalance, commercialReceivables,
      loanReceivables, payables, periodPurchases: periodPurchases.reduce((sum, item) => sum + Number(item.total || 0), 0),
      stockValue, equity, transactionRows,
    };
  }, [sales, salesReturns, expenses, incomes, purchases, loans, repayments, materials, indirects, settings, financialAccounts, financialEntries, from, to]);
  const filteredTransactions = report.transactionRows.filter((item) =>
    [item.date, item.type, item.description, item.status, item.amount]
      .some((value) => String(value ?? "").toLowerCase().includes(transactionSearch.trim().toLowerCase())),
  );

  const saveIncome = async () => {
    if (!incomeForm.concept.trim() || Number(incomeForm.amount) <= 0 || !incomeForm.income_date ||
        (["transfer", "card"].includes(incomeForm.payment_method) && !incomeForm.financial_account_id)) {
      toast({ title: "Completa concepto, monto y fecha válidos", variant: "destructive" });
      return;
    }
    setSavingIncome(true);
    const paid = incomeForm.payment_status === "paid";
    const { error } = await supabase.from("additional_incomes").insert({
      concept: incomeForm.concept.trim(),
      amount: Number(incomeForm.amount),
      income_date: incomeForm.income_date,
      payment_status: incomeForm.payment_status,
      payment_method: incomeForm.payment_method,
      financial_account_id: incomeForm.financial_account_id || null,
      paid_at: paid ? new Date().toISOString() : null,
    });
    setSavingIncome(false);
    if (error) {
      toast({ title: "No se pudo registrar el ingreso", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Ingreso adicional registrado" });
    setIncomeDialogOpen(false);
    setIncomeForm({ concept: "", amount: "", income_date: today(), payment_status: "paid", payment_method: "cash", financial_account_id: "" });
    await load();
  };

  const cards = [
    ["Ventas facturadas", report.billed], ["Devoluciones internas", report.returnsTotal], ["Pagadas", report.paidSales], ["Pendientes", report.pendingSales],
    ["Incobrables", report.lostSales], ["Ingresos adicionales", report.incomesTotal], ["Gastos", report.expensesTotal],
    ["Costo de productos vendidos", report.costOfGoods], ["Utilidad neta de gestión", report.profit],
  ];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PageTitle title="Finanzas" description="Reportes internos de gestión por período, cuentas pendientes y saldos de apertura; no son comprobantes fiscales ni reportes de auditoría." />
      <Card><CardContent className="flex flex-wrap items-end gap-4 pt-6">
        <label className="space-y-1.5 text-sm">Desde<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="space-y-1.5 text-sm">Hasta<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <Button variant="outline" onClick={load} disabled={loading}>Actualizar</Button>
        <Button onClick={() => setIncomeDialogOpen(true)}>Registrar ingreso adicional</Button>
      </CardContent></Card>
      {loading ? <p className="py-8 text-center text-muted-foreground">Cargando movimientos financieros...</p> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map(([label, value]) => <Card key={String(label)}><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">{String(label)}</CardTitle></CardHeader><CardContent><p className="text-xl font-bold">{currency(Number(value))}</p></CardContent></Card>)}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Balance de gestión al {to}</CardTitle>
                <p className="text-sm text-muted-foreground">El efectivo y los bancos se calculan por separado según la cuenta de cada movimiento. El capital representa aportaciones y resultados acumulados, no solo el dinero disponible.</p>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  ["Efectivo estimado", report.cash],
                  ["Cuentas bancarias estimadas", report.bankBalance],
                  ["Transferencias por identificar", report.unidentifiedBankBalance],
                  ["Cuentas por cobrar comerciales", report.commercialReceivables],
                  ["Valor prestado pendiente de cobro", report.loanReceivables],
                  ["Inventario de materiales e insumos", report.stockValue],
                  ["Activos estimados", report.cash + report.bankBalance + report.unidentifiedBankBalance +
                    report.commercialReceivables + report.loanReceivables + report.stockValue],
                  ["Cuentas por pagar", report.payables],
                  ["Capital inicial + resultado acumulado desde apertura", report.equity],
                ].map(([label, value]) => <div key={String(label)} className="flex justify-between gap-4 border-b pb-2 text-sm last:border-0"><span>{String(label)}</span><strong className="whitespace-nowrap">{currency(Number(value))}</strong></div>)}
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader><CardTitle>Movimientos del período</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <Input type="search" value={transactionSearch} onChange={(event) => setTransactionSearch(event.target.value)} placeholder="Buscar movimientos..." aria-label="Buscar movimientos del período" className="mb-4 max-w-sm" />
              {report.transactionRows.length === 0 ? <p className="py-5 text-center text-sm text-muted-foreground">No hay ventas, ingresos, gastos ni compras en el período seleccionado.</p> : filteredTransactions.length === 0 ? <p className="py-5 text-center text-sm text-muted-foreground">No se encontraron movimientos.</p> : (
                <table className="w-full text-sm">
                  <thead><tr className="border-b text-left">{["Fecha", "Tipo", "Concepto", "Estado", "Importe"].map((heading) => <th key={heading} className="px-2 py-3">{heading}</th>)}</tr></thead>
                  <tbody>{filteredTransactions.map((item, index) => <tr key={`${item.type}-${item.date}-${index}`} className="border-b last:border-0"><td className="px-2 py-3">{item.date}</td><td className="px-2 py-3">{item.type}</td><td className="px-2 py-3">{item.description}</td><td className="px-2 py-3">{item.status === "paid" ? "Pagado" : item.status === "lost" ? "Incobrable" : "Pendiente"}</td><td className={`px-2 py-3 text-right font-medium ${item.amount < 0 ? "text-destructive" : ""}`}>{currency(item.amount)}</td></tr>)}</tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      )}
      <Dialog open={incomeDialogOpen} onOpenChange={setIncomeDialogOpen}><DialogContent>
        <DialogHeader><DialogTitle>Registrar ingreso adicional</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="space-y-1.5 text-sm">Concepto<Input value={incomeForm.concept} onChange={(e) => setIncomeForm({ ...incomeForm, concept: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm">Monto<Input type="number" min="0.01" step="0.01" value={incomeForm.amount} onChange={(e) => setIncomeForm({ ...incomeForm, amount: e.target.value })} /></label><label className="space-y-1.5 text-sm">Fecha<Input type="date" value={incomeForm.income_date} onChange={(e) => setIncomeForm({ ...incomeForm, income_date: e.target.value })} /></label></div>
          <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm">Estado<Select value={incomeForm.payment_status} onValueChange={(payment_status) => setIncomeForm({ ...incomeForm, payment_status })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="paid">Recibido</SelectItem><SelectItem value="pending">Pendiente</SelectItem></SelectContent></Select></label><label className="space-y-1.5 text-sm">Forma de pago<Select value={incomeForm.payment_method} onValueChange={(payment_method) => setIncomeForm({ ...incomeForm, payment_method, financial_account_id: ["transfer", "card"].includes(payment_method) ? incomeForm.financial_account_id : "" })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{paymentMethods.map((method) => <SelectItem key={method} value={method}>{paymentMethodLabels[method]}</SelectItem>)}</SelectContent></Select></label></div>
          {["transfer", "card"].includes(incomeForm.payment_method) && <BankAccountField value={incomeForm.financial_account_id} onChange={(financial_account_id) => setIncomeForm({ ...incomeForm, financial_account_id })} />}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setIncomeDialogOpen(false)}>Cancelar</Button><Button disabled={savingIncome} onClick={saveIncome}>{savingIncome ? "Guardando..." : "Guardar ingreso"}</Button></div>
        </div>
      </DialogContent></Dialog>
    </div>
  );
}
