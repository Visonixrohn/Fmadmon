import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BankAccountField } from "@/components/bank-account-field";
import { loadBatchStock, webProductImageUrl } from "@/pages/operational-pages";
import { Link } from "wouter";

const currency = (value: number | string | null | undefined) =>
  new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" }).format(Number(value || 0));
const today = () => new Date().toISOString().slice(0, 10);

export function ReservationsPage() {
  const { toast } = useToast();
  const [orders, setOrders] = useState<any[]>([]);
  const [manual, setManual] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [stockByProduct, setStockByProduct] = useState<Map<string, number>>(new Map());
  const [filter, setFilter] = useState("active");
  const [orderSearch, setOrderSearch] = useState("");
  const [manualSearch, setManualSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [reservationDate, setReservationDate] = useState(today());
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const [orderResult, manualResult, productsResult, inventory] = await Promise.all([
      supabase.from("web_orders").select("*,web_order_items(*)").order("created_at", { ascending: false }),
      supabase.from("manual_reservations").select("*").order("reservation_date", { ascending: false }),
      supabase.from("web_products").select("id,name,image_path,active").eq("active", true).order("name"),
      loadBatchStock(),
    ]);
    const error = orderResult.error || manualResult.error || productsResult.error || inventory.error;
    if (error) toast({ title: "No se pudieron cargar las reservaciones", description: error.message, variant: "destructive" });
    else {
      setOrders(orderResult.data || []);
      setManual(manualResult.data || []);
      setProducts(productsResult.data || []);
      const byProduct = new Map<string, number>();
      inventory.links.forEach((link: any) => {
        byProduct.set(link.web_product_id, (byProduct.get(link.web_product_id) || 0) + Number(inventory.availableByBatch.get(link.batch_id) || 0));
      });
      setStockByProduct(byProduct);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const createManual = async () => {
    if (!productId || !customerName.trim() || Number(quantity) <= 0 || !Number.isInteger(Number(quantity)) || !reservationDate) {
      toast({ title: "Completa producto, cliente, cantidad y fecha válidos", variant: "destructive" });
      return;
    }
    setWorking("new-manual");
    const { error } = await supabase.rpc("reserve_manual_product", {
      p_web_product_id: productId,
      p_customer_name: customerName.trim(),
      p_customer_phone: customerPhone.trim() || null,
      p_quantity: Number(quantity),
      p_reservation_date: reservationDate,
    });
    setWorking(null);
    if (error) {
      toast({ title: "No se pudo reservar el producto", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Stock reservado por lote" });
    setOpen(false); setCustomerName(""); setCustomerPhone(""); setProductId(""); setQuantity("1"); setReservationDate(today());
    await load();
  };

  const updateOrder = async (order: any, status: "confirmed" | "cancelled") => {
    setWorking(order.id);
    const { error } = await supabase.rpc("manage_web_order", { p_order_id: order.id, p_status: status });
    setWorking(null);
    if (error) toast({ title: "No se pudo actualizar el pedido", description: error.message, variant: "destructive" });
    else { toast({ title: status === "confirmed" ? "Pedido reservado; las unidades quedaron apartadas" : "Pedido cancelado" }); await load(); }
  };

  const cancelManual = async (reservation: any) => {
    setWorking(reservation.id);
    const { error } = await supabase.from("manual_reservations").update({ status: "cancelled" }).eq("id", reservation.id).eq("status", "active");
    setWorking(null);
    if (error) toast({ title: "No se pudo cancelar la reserva", description: error.message, variant: "destructive" });
    else { toast({ title: "Reserva cancelada; el stock quedó liberado" }); await load(); }
  };

  const visibleOrders = orders.filter((order) => {
    const matchesStatus = filter === "all" || (filter === "active" ? ["pending", "confirmed"].includes(order.status) : order.status === filter);
    const query = orderSearch.trim().toLowerCase();
    const matchesSearch = [order.order_number, order.customer_name, order.customer_phone, order.total, ...(order.web_order_items || []).map((item: any) => item.product_name)]
      .some((value) => String(value ?? "").toLowerCase().includes(query));
    return matchesStatus && matchesSearch;
  });
  const visibleManual = manual.filter((reservation) => {
    const matchesStatus = filter === "all" || (filter === "active" ? reservation.status === "active" : reservation.status === filter);
    const query = manualSearch.trim().toLowerCase();
    const matchesSearch = [reservation.product_name, reservation.customer_name, reservation.customer_phone, reservation.quantity, reservation.reservation_date, reservation.status]
      .some((value) => String(value ?? "").toLowerCase().includes(query));
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Reservaciones</h1><p className="mt-1 text-sm text-muted-foreground">Pedidos web y apartados manuales; solo las reservas activas bloquean stock.</p></div>
        <Button onClick={() => setOpen(true)}>Nueva reserva manual</Button>
      </div>
      <Card><CardContent className="flex flex-wrap items-end gap-4 pt-6">
        <div className="space-y-1.5 text-sm">
          <span className="block">Filtrar reservaciones</span>
          <div className="flex flex-wrap gap-2">
            {[
              ["active", "Activas"], ["all", "Todo el historial"], ["pending", "Pendientes"],
              ["confirmed", "Reservadas"], ["cancelled", "Canceladas"], ["completed", "Entregadas"],
            ].map(([value, label]) => (
              <Button key={value} size="sm" type="button" variant={filter === value ? "default" : "outline"} onClick={() => setFilter(value)}>{label}</Button>
            ))}
          </div>
        </div>
        <Button variant="outline" onClick={load} disabled={loading}>Actualizar</Button>
      </CardContent></Card>
      {loading ? <p className="py-8 text-center text-muted-foreground">Cargando reservaciones...</p> : (
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="space-y-3">
            <h2 className="font-semibold">Pedidos web</h2>
            <Input type="search" value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="Buscar pedidos web..." aria-label="Buscar pedidos web" />
            {visibleOrders.length === 0 ? <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No hay pedidos web en este filtro.</CardContent></Card> : visibleOrders.map((order) => (
              <Card key={order.id}><CardContent className="space-y-3 pt-5">
                <div className="flex justify-between gap-3"><div><p className="font-medium">{order.order_number} · {order.customer_name}</p><p className="text-sm text-muted-foreground">{order.customer_phone}</p></div><div className="text-right"><span className="rounded-full bg-muted px-2 py-1 text-xs">{{ pending: "Pendiente", confirmed: "Reservado", completed: "Entregado", cancelled: "Cancelado" }[order.status] || order.status}</span><p className="mt-1 font-semibold">{currency(order.total)}</p></div></div>
                <div className="space-y-1 border-t pt-2">{(order.web_order_items || []).map((item: any) => <p key={item.id} className="text-sm">{item.product_name} × {item.quantity}</p>)}</div>
                <div className="flex justify-end gap-2">
                  {order.status === "pending" && <Button size="sm" disabled={working === order.id} onClick={() => updateOrder(order, "confirmed")}>Reservar stock</Button>}
                  {order.status === "confirmed" && <Button size="sm" asChild><Link href={`/ventas/facturacion?web_order_id=${encodeURIComponent(order.id)}`}>Facturar y entregar</Link></Button>}
                  {["pending", "confirmed"].includes(order.status) && <Button size="sm" variant="destructive" disabled={working === order.id} onClick={() => updateOrder(order, "cancelled")}>Cancelar</Button>}
                </div>
              </CardContent></Card>
            ))}
          </section>
          <section className="space-y-3">
            <h2 className="font-semibold">Apartados manuales</h2>
            <Input type="search" value={manualSearch} onChange={(event) => setManualSearch(event.target.value)} placeholder="Buscar apartados manuales..." aria-label="Buscar apartados manuales" />
            {visibleManual.length === 0 ? <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No hay reservas manuales en este filtro.</CardContent></Card> : visibleManual.map((reservation) => (
              <Card key={reservation.id}><CardContent className="flex flex-wrap items-start justify-between gap-3 pt-5">
                <div><p className="font-medium">{reservation.product_name} × {reservation.quantity}</p><p className="text-sm text-muted-foreground">{reservation.customer_name}{reservation.customer_phone ? ` · ${reservation.customer_phone}` : ""}</p><p className="text-xs text-muted-foreground">Fecha: {reservation.reservation_date} · Lotes apartados: {(reservation.batch_allocations || []).length}</p><span className={`mt-2 inline-block text-xs ${reservation.status === "active" ? "text-green-700" : "text-muted-foreground"}`}>{reservation.status === "active" ? "Activa" : reservation.status === "completed" ? "Facturada" : "Cancelada"}</span></div>
                <div className="flex flex-wrap justify-end gap-2">
                  {reservation.status === "active" && <Button size="sm" asChild><Link href={`/ventas/facturacion?reservation_id=${encodeURIComponent(reservation.id)}`}>Efectuar venta</Link></Button>}
                  {reservation.status === "active" && <Button size="sm" variant="destructive" disabled={working === reservation.id} onClick={() => cancelManual(reservation)}>Cancelar y liberar stock</Button>}
                </div>
              </CardContent></Card>
            ))}
          </section>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Crear apartado manual</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <label className="space-y-1.5 text-sm">Producto web
              <Select value={productId} onValueChange={setProductId}><SelectTrigger><SelectValue placeholder="Selecciona producto" /></SelectTrigger><SelectContent>{products.map((product) => <SelectItem key={product.id} value={product.id}>
                <span className="flex items-center gap-2">
                  {product.image_path ? <img src={webProductImageUrl(product.image_path)} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded bg-muted text-[10px]">Sin imagen</span>}
                  <span>{product.name} · {stockByProduct.get(product.id) || 0} disponibles</span>
                </span>
              </SelectItem>)}</SelectContent></Select>
            </label>
            <label className="space-y-1.5 text-sm">Cliente<Input maxLength={160} value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></label>
            <label className="space-y-1.5 text-sm">Teléfono<Input maxLength={40} value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5 text-sm">Cantidad<Input type="number" min="1" max="100" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
              <label className="space-y-1.5 text-sm">Fecha<Input type="date" value={reservationDate} onChange={(e) => setReservationDate(e.target.value)} /></label>
            </div>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={working === "new-manual"} onClick={createManual}>{working === "new-manual" ? "Reservando..." : "Reservar stock"}</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type CustomOrderForm = {
  customer_name: string;
  customer_phone: string;
  design: string;
  fragrance: string;
  color: string;
  quantity: string;
  order_value: string;
  status: string;
};
const emptyCustomOrder = (): CustomOrderForm => ({ customer_name: "", customer_phone: "", design: "", fragrance: "", color: "", quantity: "1", order_value: "0", status: "pending" });

export function CustomOrdersPage() {
  const { toast } = useToast();
  const [orders, setOrders] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<CustomOrderForm>(emptyCustomOrder());
  const [saving, setSaving] = useState(false);
  const potentialTotal = useMemo(() => orders.filter((order) => order.status !== "rejected").reduce((sum, order) => sum + Number(order.order_value || 0), 0), [orders]);
  const filteredOrders = orders.filter((order) =>
    [
      order.customer_name,
      order.customer_phone,
      order.design,
      order.fragrance,
      order.color,
      order.quantity,
      order.order_value,
      order.status,
    ].some((value) =>
      String(value ?? "").toLowerCase().includes(searchQuery.trim().toLowerCase()),
    ),
  );

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.from("custom_orders").select("*").order("created_at", { ascending: false });
    if (error) toast({ title: "No se pudieron cargar los pedidos por crear", description: error.message, variant: "destructive" });
    else setOrders(data || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const edit = (order?: any) => {
    setEditing(order || null);
    setForm(order ? {
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      design: order.design,
      fragrance: order.fragrance,
      color: order.color,
      quantity: String(order.quantity),
      order_value: String(order.order_value),
      status: order.status,
    } : emptyCustomOrder());
    setOpen(true);
  };

  const save = async () => {
    if (!form.customer_name.trim() || !form.customer_phone.trim() || !form.design.trim() || !form.fragrance.trim() || !form.color.trim() || Number(form.quantity) <= 0 || !Number.isInteger(Number(form.quantity)) || Number(form.order_value) < 0) {
      toast({ title: "Revisa los datos y completa todos los campos", variant: "destructive" });
      return;
    }
    setSaving(true);
    const payload = {
      customer_name: form.customer_name.trim(),
      customer_phone: form.customer_phone.trim(),
      design: form.design.trim(),
      fragrance: form.fragrance.trim(),
      color: form.color.trim(),
      quantity: Number(form.quantity),
      order_value: Number(form.order_value),
      status: form.status,
    };
    const result = editing
      ? await supabase.from("custom_orders").update(payload).eq("id", editing.id)
      : await supabase.from("custom_orders").insert(payload);
    setSaving(false);
    if (result.error) {
      toast({ title: "No se pudo guardar el pedido", description: result.error.message, variant: "destructive" });
      return;
    }
    setOpen(false); toast({ title: editing ? "Pedido actualizado" : "Pedido agregado" }); await load();
  };

  const updateStatus = async (order: any, status: string) => {
    const { error } = await supabase.from("custom_orders").update({ status }).eq("id", order.id);
    if (error) toast({ title: "No se pudo cambiar el estado", description: error.message, variant: "destructive" });
    else await load();
  };

  const remove = async (order: any) => {
    if (!confirm(`¿Eliminar el encargo de ${order.customer_name}?`)) return;
    const { error } = await supabase.from("custom_orders").delete().eq("id", order.id);
    if (error) toast({ title: "No se pudo eliminar", description: error.message, variant: "destructive" });
    else await load();
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Pedidos a crear</h1><p className="mt-1 text-sm text-muted-foreground">Encargos personalizados; no afectan stock ni generan facturas.</p></div>
        <Button onClick={() => edit()}>Nuevo pedido</Button>
      </div>
      <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6"><div><p className="text-sm text-muted-foreground">Valor potencial de pedidos no rechazados</p><p className="text-2xl font-bold">{currency(potentialTotal)}</p></div><span className="text-sm text-muted-foreground">{orders.filter((order) => order.status !== "rejected").length} pedido(s) activos</span></CardContent></Card>
      <Card><CardHeader><CardTitle>Encargos personalizados</CardTitle></CardHeader><CardContent className="space-y-4 overflow-x-auto">
        <Input type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Buscar encargos..." aria-label="Buscar encargos personalizados" className="max-w-sm" />
        {loading ? <p className="text-sm text-muted-foreground">Cargando pedidos...</p> : orders.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay pedidos a crear.</p> : filteredOrders.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No se encontraron encargos.</p> : (
          <table className="w-full text-sm"><thead><tr className="border-b text-left">{["Cliente", "Diseño", "Fragancia", "Color", "Cantidad", "Valor", "Estado", "Acciones"].map((head) => <th key={head} className="px-2 py-3">{head}</th>)}</tr></thead>
            <tbody>{filteredOrders.map((order) => <tr key={order.id} className="border-b last:border-0"><td className="px-2 py-3">{order.customer_name}<br /><span className="text-xs text-muted-foreground">{order.customer_phone}</span></td><td className="px-2 py-3">{order.design}</td><td className="px-2 py-3">{order.fragrance}</td><td className="px-2 py-3">{order.color}</td><td className="px-2 py-3">{order.quantity}</td><td className="px-2 py-3">{currency(order.order_value)}</td><td className="px-2 py-3"><Select value={order.status} onValueChange={(status) => updateStatus(order, status)}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pending">Pendiente</SelectItem><SelectItem value="created">Creado</SelectItem><SelectItem value="rejected">Rechazado</SelectItem></SelectContent></Select></td><td className="px-2 py-3"><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => edit(order)}>Editar</Button><Button size="sm" variant="destructive" onClick={() => remove(order)}>Eliminar</Button></div></td></tr>)}</tbody>
          </table>
        )}
      </CardContent></Card>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{editing ? "Editar pedido personalizado" : "Registrar pedido personalizado"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {([
            ["customer_name", "Nombre del cliente"], ["customer_phone", "Celular"], ["design", "Diseño"], ["fragrance", "Fragancia"], ["color", "Color"],
          ] as const).map(([field, label]) => <label key={field} className="space-y-1.5 text-sm">{label}<Input value={form[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} /></label>)}
          <label className="space-y-1.5 text-sm">Cantidad<Input type="number" min="1" step="1" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></label>
          <label className="space-y-1.5 text-sm">Valor estimado total<Input type="number" min="0" step="0.01" value={form.order_value} onChange={(e) => setForm({ ...form, order_value: e.target.value })} /></label>
          <label className="space-y-1.5 text-sm">Estado<Select value={form.status} onValueChange={(status) => setForm({ ...form, status })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pending">Pendiente</SelectItem><SelectItem value="created">Creado</SelectItem><SelectItem value="rejected">Rechazado</SelectItem></SelectContent></Select></label>
        </div>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={saving} onClick={save}>{saving ? "Guardando..." : "Guardar pedido"}</Button></div>
      </DialogContent></Dialog>
    </div>
  );
}

type ReminderForm = { customer_name: string; customer_phone: string; concept: string; amount: string; due_date: string };
const emptyReminder = (): ReminderForm => ({ customer_name: "", customer_phone: "", concept: "", amount: "", due_date: today() });

export function CollectionRemindersPage() {
  const { toast } = useToast();
  const [reminders, setReminders] = useState<any[]>([]);
  const [pendingSales, setPendingSales] = useState<any[]>([]);
  const [paymentMethodsBySale, setPaymentMethodsBySale] = useState<Record<string, string>>({});
  const [paymentAccountsBySale, setPaymentAccountsBySale] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState("pending");
  const [paymentSale, setPaymentSale] = useState<any | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ReminderForm>(emptyReminder());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workingSale, setWorkingSale] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const [remindersResult, salesResult] = await Promise.all([
      supabase.from("collection_reminders").select("*").order("due_date", { ascending: true }),
      supabase.from("sales").select("id,invoice_number,invoice_date,customer_name,customer_phone,payment_method,total,sale_items(id,recipe_name,quantity)").eq("status", "issued").eq("payment_status", "pending").order("invoice_date", { ascending: false }),
    ]);
    const error = remindersResult.error || salesResult.error;
    if (error) toast({ title: "No se pudieron cargar los cobros pendientes", description: error.message, variant: "destructive" });
    else {
      setReminders(remindersResult.data || []);
      setPendingSales(salesResult.data || []);
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const markSalePaid = async (sale: any) => {
    const method = paymentMethodsBySale[sale.id] || sale.payment_method || "cash";
    const accountId = paymentAccountsBySale[sale.id] || "";
    if (["transfer", "card"].includes(method) && !accountId) {
      toast({ title: "Selecciona la cuenta bancaria donde se recibió el pago", variant: "destructive" });
      return;
    }
    setWorkingSale(sale.id);
    const { error } = await supabase.rpc("mark_sale_paid", {
      p_sale_id: sale.id,
      p_payment_method: method,
    });
    if (!error) {
      const { error: accountError } = await supabase.from("sales")
        .update({ financial_account_id: ["transfer", "card"].includes(method) ? accountId : null })
        .eq("id", sale.id);
      if (accountError) {
        setWorkingSale(null);
        toast({ title: "Cobro registrado, pero no se asignó la cuenta bancaria", description: `${accountError.message} Corrígelo desde el libro diario.`, variant: "destructive" });
        await load();
        return;
      }
    }
    setWorkingSale(null);
    if (error) toast({ title: "No se pudo registrar el cobro", description: error.message, variant: "destructive" });
    else {
      toast({ title: `Cobro de ${sale.invoice_number} registrado` });
      await load();
    }
  };

  const save = async () => {
    if (!form.customer_name.trim() || !form.concept.trim() || Number(form.amount) <= 0 || !form.due_date) {
      toast({ title: "Completa cliente, concepto, monto y vencimiento", variant: "destructive" });
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("collection_reminders").insert({
      customer_name: form.customer_name.trim(),
      customer_phone: form.customer_phone.trim() || null,
      concept: form.concept.trim(),
      amount: Number(form.amount),
      due_date: form.due_date,
    });
    setSaving(false);
    if (error) toast({ title: "No se pudo guardar el recordatorio", description: error.message, variant: "destructive" });
    else { toast({ title: "Recordatorio creado" }); setOpen(false); setForm(emptyReminder()); await load(); }
  };

  const setDone = async (reminder: any, status: "pending" | "done") => {
    const { error } = await supabase.from("collection_reminders").update({ status }).eq("id", reminder.id);
    if (error) toast({ title: "No se pudo actualizar el recordatorio", description: error.message, variant: "destructive" });
    else await load();
  };
  const remove = async (reminder: any) => {
    if (!confirm(`¿Eliminar el recordatorio de ${reminder.customer_name}?`)) return;
    const { error } = await supabase.from("collection_reminders").delete().eq("id", reminder.id);
    if (error) toast({ title: "No se pudo eliminar el recordatorio", description: error.message, variant: "destructive" });
    else await load();
  };
  const visible = reminders.filter((reminder) => filter === "all" || reminder.status === filter);
  const pendingTotal = pendingSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-bold">Cobros pendientes</h1><p className="mt-1 text-sm text-muted-foreground">Cuentas pendientes de facturas emitidas y recordatorios manuales.</p></div><Button onClick={() => { setForm(emptyReminder()); setOpen(true); }}>Nuevo recordatorio</Button></div>
      <Card><CardContent className="flex flex-wrap items-end gap-4 pt-6">
        <div className="space-y-1.5 text-sm">
          <span className="block">Estado</span>
          <div className="flex flex-wrap gap-2">
            {[["pending", "Pendientes"], ["done", "Completados"], ["all", "Todos"]].map(([value, label]) => (
              <Button key={value} size="sm" type="button" variant={filter === value ? "default" : "outline"} onClick={() => setFilter(value)}>{label}</Button>
            ))}
          </div>
        </div>
        <Button variant="outline" onClick={load} disabled={loading}>Actualizar</Button>
      </CardContent></Card>
      <Card>
        <CardHeader><CardTitle>Cobros de facturas · Total pendiente: {currency(pendingTotal)}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {loading ? <p className="text-sm text-muted-foreground">Cargando cobros...</p> : pendingSales.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No hay facturas pendientes de cobro.</p> : pendingSales.map((sale) => (
            <div key={sale.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
              <div>
                <p className="font-medium">{sale.invoice_number} · {sale.customer_name}</p>
                <p className="text-sm text-muted-foreground">{sale.invoice_date} · {sale.customer_phone || "Sin teléfono"}</p>
                <p className="text-xs text-muted-foreground">{(sale.sale_items || []).map((item: any) => `${item.recipe_name} × ${item.quantity}`).join(" · ") || "Sin productos"}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <strong>{currency(sale.total)}</strong>
                <Button size="sm" disabled={workingSale === sale.id} onClick={() => {
                  setPaymentMethodsBySale((current) => ({ ...current, [sale.id]: sale.payment_method || "cash" }));
                  setPaymentSale(sale);
                }}>
                  {workingSale === sale.id ? "Registrando..." : "Registrar cobro"}
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>Recordatorios ({visible.length})</CardTitle></CardHeader><CardContent className="space-y-3">
        {loading ? <p className="text-sm text-muted-foreground">Cargando recordatorios...</p> : visible.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No hay recordatorios para este estado.</p> : visible.map((reminder) => (
          <div key={reminder.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <div><p className="font-medium">{reminder.customer_name} · {reminder.concept}</p><p className="text-sm text-muted-foreground">{reminder.customer_phone || "Sin teléfono"} · Vence: {reminder.due_date}</p></div>
            <div className="flex items-center gap-3"><strong>{currency(reminder.amount)}</strong>{reminder.status === "pending" ? <Button size="sm" onClick={() => setDone(reminder, "done")}>Marcar cobrado</Button> : <Button size="sm" variant="outline" onClick={() => setDone(reminder, "pending")}>Reabrir</Button>}<Button size="sm" variant="destructive" onClick={() => remove(reminder)}>Eliminar</Button></div>
          </div>
        ))}
      </CardContent></Card>
      <Dialog open={Boolean(paymentSale)} onOpenChange={(open) => { if (!open) setPaymentSale(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar cobro</DialogTitle></DialogHeader>
          {paymentSale && (
            <div className="space-y-4">
              <div className="rounded-md bg-muted p-3 text-sm">
                <strong>{paymentSale.invoice_number}</strong> · {paymentSale.customer_name}<br />
                <span className="text-muted-foreground">Saldo: {currency(paymentSale.total)}</span>
              </div>
              <label className="block space-y-1.5 text-sm">Forma de pago
                <Select value={paymentMethodsBySale[paymentSale.id] || "cash"} onValueChange={(value) => {
                  setPaymentMethodsBySale((current) => ({ ...current, [paymentSale.id]: value }));
                  if (!["transfer", "card"].includes(value)) setPaymentAccountsBySale((current) => ({ ...current, [paymentSale.id]: "" }));
                }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
                  <SelectItem value="cash">Efectivo</SelectItem><SelectItem value="transfer">Transferencia</SelectItem><SelectItem value="card">Tarjeta</SelectItem><SelectItem value="other">Otro</SelectItem>
                </SelectContent></Select>
              </label>
              {["transfer", "card"].includes(paymentMethodsBySale[paymentSale.id] || "cash") && <BankAccountField
                value={paymentAccountsBySale[paymentSale.id] || ""}
                onChange={(value) => setPaymentAccountsBySale((current) => ({ ...current, [paymentSale.id]: value }))}
              />}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setPaymentSale(null)}>Cancelar</Button>
                <Button disabled={workingSale === paymentSale.id} onClick={() => { void markSalePaid(paymentSale); setPaymentSale(null); }}>
                  {workingSale === paymentSale.id ? "Registrando..." : "Confirmar cobro"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent>
        <DialogHeader><DialogTitle>Nuevo recordatorio de cobro</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="space-y-1.5 text-sm">Cliente<Input value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} /></label>
          <label className="space-y-1.5 text-sm">Teléfono<Input value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} /></label>
          <label className="space-y-1.5 text-sm">Concepto<Input value={form.concept} onChange={(e) => setForm({ ...form, concept: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm">Monto<Input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label><label className="space-y-1.5 text-sm">Vencimiento<Input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></label></div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={saving} onClick={save}>{saving ? "Guardando..." : "Guardar recordatorio"}</Button></div>
        </div>
      </DialogContent></Dialog>
    </div>
  );
}
