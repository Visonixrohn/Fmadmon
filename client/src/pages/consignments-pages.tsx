import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Building2, PackageCheck, ShoppingCart, WalletCards, RotateCcw, MonitorCog, CalendarClock, Plus, TriangleAlert, Ban } from "lucide-react";

const currency = (value: number | string | null | undefined) =>
  new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" }).format(Number(value || 0));
const today = () => new Date().toISOString().slice(0, 10);
const uuid = () => crypto.randomUUID();

type Establishment = { id: string; commercial_name: string; owner_name: string | null; phone: string | null; address: string | null; city: string | null; status: string; next_visit_date: string | null };
type Consignment = { id: string; code: string; establishment_id: string; delivery_date: string; status: string; gross_total: number; establishments?: Establishment };
type Product = { id: string; name: string; price_detail: number | null; price_wholesale: number | null };

export function ConsignmentsPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState("establishments");
  const [loading, setLoading] = useState(true);
  const [establishments, setEstablishments] = useState<Establishment[]>([]);
  const [consignments, setConsignments] = useState<Consignment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [liquidations, setLiquidations] = useState<any[]>([]);
  const [returns, setReturns] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [open, setOpen] = useState(false);

  const [establishmentForm, setEstablishmentForm] = useState({
    commercial_name: "", owner_name: "", manager_name: "", phone: "", whatsapp: "", email: "",
    address: "", city: "", start_date: today(), responsible_user: "", visit_frequency: "30",
    preferred_visit_day: "", next_visit_date: "", commercial_terms: "", observations: "", status: "active",
  });
  const [consignmentForm, setConsignmentForm] = useState({ establishment_id: "", delivery_date: today(), receiver_name: "", observations: "" });
  const [consignmentLines, setConsignmentLines] = useState<Array<{ recipe_id: string; quantity: string; public_price: string; commission_model: string; commission_value: string }>>([]);
  const [saleForm, setSaleForm] = useState({ consignment_id: "", report_date: today(), observations: "" });
  const [saleLines, setSaleLines] = useState<Array<{ recipe_id: string; quantity: string; discount: string }>>([]);
  const [paymentForm, setPaymentForm] = useState({ liquidation_id: "", amount: "", payment_date: today(), payment_method: "cash", reference: "", observations: "" });
  const [returnForm, setReturnForm] = useState({ consignment_id: "", recipe_id: "", quantity: "", physical_status: "good", reason: "", idempotency_key: "" });
  const [assetForm, setAssetForm] = useState({ code: "", name: "", category: "", establishment_id: "", acquisition_value: "", status: "delivered", responsible_name: "", observations: "" });
  const [visitForm, setVisitForm] = useState({ establishment_id: "", scheduled_date: today(), responsible_name: "", reason: "", status: "scheduled", observations: "" });
  const [incidentForm, setIncidentForm] = useState({
    consignment_id: "", recipe_id: "", quantity: "1", lot_code: "", expiry_date: "",
    incident_type: "damaged", description: "", resolution: "replace",
    replaced_recipe_id: "", replaced_quantity: "1", resolution_notes: "",
  });
  const [cancellationForm, setCancellationForm] = useState({
    consignment_id: "", authorization_code: "", reason: "",
  });

  const load = async () => {
    setLoading(true);
    const results = await Promise.all([
      supabase.from("establishments").select("*").order("commercial_name"),
      supabase.from("consignments").select("*,establishments(commercial_name,phone,address)").order("created_at", { ascending: false }),
      supabase.from("recipes").select("id,name,price_detail,price_wholesale").order("name"),
      supabase.from("consignment_inventory").select("*").order("recipe_name"),
      supabase.from("consignment_sales").select("*").order("report_date", { ascending: false }),
      supabase.from("consignment_liquidations").select("*").order("created_at", { ascending: false }),
      supabase.from("consignment_returns").select("*").order("returned_at", { ascending: false }),
      supabase.from("consignment_assets").select("*").order("name"),
      supabase.from("consignment_visits").select("*,establishments(commercial_name)").order("scheduled_date"),
      supabase.from("consignment_incidents").select("*").order("created_at", { ascending: false }),
    ]);
    const error = results.find((result) => result.error)?.error;
    if (error) toast({ title: "No se pudieron cargar las consignaciones", description: error.message, variant: "destructive" });
    else {
      setEstablishments((results[0].data || []) as Establishment[]);
      setConsignments((results[1].data || []) as Consignment[]);
      setProducts((results[2].data || []) as Product[]);
      setInventory(results[3].data || []);
      setSales(results[4].data || []);
      setLiquidations(results[5].data || []);
      setReturns(results[6].data || []);
      setAssets(results[7].data || []);
      setVisits(results[8].data || []);
      setIncidents(results[9].data || []);
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const saveEstablishment = async () => {
    if (!establishmentForm.commercial_name.trim()) return toast({ title: "Ingresa el nombre comercial", variant: "destructive" });
    const payload = { ...establishmentForm, commercial_name: establishmentForm.commercial_name.trim(), next_visit_date: establishmentForm.next_visit_date || null, preferred_visit_day: establishmentForm.preferred_visit_day || null };
    const { error } = await supabase.from("establishments").insert(payload);
    if (error) toast({ title: "No se pudo registrar el establecimiento", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Establecimiento registrado" });
      setOpen(false);
      setEstablishmentForm({ ...establishmentForm, commercial_name: "", owner_name: "", manager_name: "", phone: "", whatsapp: "", email: "", address: "", city: "", observations: "" });
      await load();
    }
  };

  const addConsignmentLine = () => setConsignmentLines([...consignmentLines, { recipe_id: "", quantity: "1", public_price: "", commission_model: "percentage", commission_value: "20" }]);
  const createConsignment = async () => {
    if (!consignmentForm.establishment_id || consignmentLines.length === 0) return toast({ title: "Selecciona establecimiento y productos", variant: "destructive" });
    const items = consignmentLines.map((line) => {
      const product = products.find((item) => item.id === line.recipe_id);
      return {
        recipe_id: line.recipe_id,
        quantity: Number(line.quantity),
        public_price: Number(line.public_price || product?.price_detail || 0),
        commission_model: line.commission_model,
        commission_value: Number(line.commission_value || 0),
      };
    });
    if (items.some((item) => !item.recipe_id || item.quantity <= 0)) return toast({ title: "Completa los productos y cantidades", variant: "destructive" });
    const { error } = await supabase.rpc("create_consignment", {
      p_establishment_id: consignmentForm.establishment_id,
      p_delivery_date: consignmentForm.delivery_date,
      p_receiver: consignmentForm.receiver_name,
      p_observations: consignmentForm.observations,
      p_items: items,
      p_idempotency_key: uuid(),
    });
    if (error) toast({ title: "No se pudo crear la consignación", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Consignación creada" });
      setOpen(false);
      setConsignmentLines([]);
      await load();
    }
  };

  const addSaleLine = () => setSaleLines([...saleLines, { recipe_id: "", quantity: "1", discount: "0" }]);
  const reportSale = async () => {
    if (!saleForm.consignment_id || saleLines.length === 0) return toast({ title: "Selecciona consignación y productos", variant: "destructive" });
    const items = saleLines.map((line) => ({ recipe_id: line.recipe_id, quantity: Number(line.quantity), discount: Number(line.discount || 0) }));
    if (items.some((item) => !item.recipe_id || item.quantity <= 0)) return toast({ title: "Completa las ventas", variant: "destructive" });
    const { error } = await supabase.rpc("report_consignment_sale", {
      p_consignment_id: saleForm.consignment_id,
      p_report_date: saleForm.report_date,
      p_items: items,
      p_observations: saleForm.observations,
      p_idempotency_key: uuid(),
    });
    if (error) toast({ title: "No se pudo registrar la venta", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Venta reportada y liquidación creada" });
      setOpen(false);
      setSaleLines([]);
      await load();
    }
  };

  const recordPayment = async () => {
    if (!paymentForm.liquidation_id || Number(paymentForm.amount) <= 0) return toast({ title: "Selecciona liquidación y monto", variant: "destructive" });
    const { error } = await supabase.rpc("record_consignment_payment", {
      p_liquidation_id: paymentForm.liquidation_id,
      p_amount: Number(paymentForm.amount),
      p_payment_date: paymentForm.payment_date,
      p_payment_method: paymentForm.payment_method,
      p_reference: paymentForm.reference,
      p_observations: paymentForm.observations,
      p_idempotency_key: uuid(),
    });
    if (error) toast({ title: "No se pudo registrar el pago", description: error.message, variant: "destructive" });
    else { toast({ title: "Pago registrado" }); setOpen(false); await load(); }
  };

  const recordReturn = async () => {
    if (!returnForm.consignment_id || !returnForm.recipe_id || Number(returnForm.quantity) <= 0) return toast({ title: "Completa la devolución", variant: "destructive" });
    const { error } = await supabase.rpc("record_consignment_return", {
      p_consignment_id: returnForm.consignment_id,
      p_recipe_id: returnForm.recipe_id,
      p_quantity: Number(returnForm.quantity),
      p_physical_status: returnForm.physical_status,
      p_reason: returnForm.reason,
      p_idempotency_key: returnForm.idempotency_key || uuid(),
    });
    if (error) toast({ title: "No se pudo registrar la devolución", description: error.message, variant: "destructive" });
    else { toast({ title: "Devolución registrada" }); setOpen(false); await load(); }
  };

  const recordIncident = async () => {
    if (!incidentForm.consignment_id || !incidentForm.recipe_id || Number(incidentForm.quantity) <= 0) {
      return toast({ title: "Completa la consignación, el producto y la cantidad", variant: "destructive" });
    }
    if (incidentForm.resolution === "replace" && !incidentForm.replaced_recipe_id) {
      return toast({ title: "Selecciona el producto de reemplazo", variant: "destructive" });
    }
    const { error } = await supabase.rpc("record_consignment_incident", {
      p_consignment_id: incidentForm.consignment_id,
      p_recipe_id: incidentForm.recipe_id,
      p_quantity: Number(incidentForm.quantity),
      p_lot_code: incidentForm.lot_code,
      p_expiry_date: incidentForm.expiry_date || null,
      p_incident_type: incidentForm.incident_type,
      p_description: incidentForm.description,
      p_resolution: incidentForm.resolution,
      p_replaced_recipe_id: incidentForm.resolution === "replace" ? incidentForm.replaced_recipe_id : null,
      p_replaced_quantity: incidentForm.resolution === "replace" ? Number(incidentForm.replaced_quantity || incidentForm.quantity) : 0,
      p_resolution_notes: incidentForm.resolution_notes,
      p_idempotency_key: uuid(),
    });
    if (error) toast({ title: "No se pudo registrar la incidencia", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Incidencia registrada" });
      setOpen(false);
      await load();
    }
  };

  const cancelConsignment = async () => {
    if (!cancellationForm.consignment_id || !cancellationForm.authorization_code.trim() || !cancellationForm.reason.trim()) {
      return toast({ title: "Selecciona la consignación y completa la autorización", variant: "destructive" });
    }
    const { error } = await supabase.rpc("cancel_consignment", {
      p_consignment_id: cancellationForm.consignment_id,
      p_authorization_code: cancellationForm.authorization_code,
      p_reason: cancellationForm.reason,
      p_idempotency_key: uuid(),
    });
    if (error) toast({ title: "No se pudo cancelar la consignación", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Consignación cancelada" });
      setOpen(false);
      await load();
    }
  };

  const saveAsset = async () => {
    if (!assetForm.code.trim() || !assetForm.name.trim()) return toast({ title: "Código y nombre son obligatorios", variant: "destructive" });
    const payload = { ...assetForm, establishment_id: assetForm.establishment_id || null, acquisition_value: Number(assetForm.acquisition_value || 0) };
    const { error } = await supabase.from("consignment_assets").insert(payload);
    if (error) toast({ title: "No se pudo guardar el activo", description: error.message, variant: "destructive" });
    else { toast({ title: "Activo registrado" }); setOpen(false); await load(); }
  };

  const saveVisit = async () => {
    if (!visitForm.establishment_id || !visitForm.scheduled_date) return toast({ title: "Selecciona establecimiento y fecha", variant: "destructive" });
    const { error } = await supabase.from("consignment_visits").insert(visitForm);
    if (error) toast({ title: "No se pudo programar la visita", description: error.message, variant: "destructive" });
    else { toast({ title: "Visita programada" }); setOpen(false); await load(); }
  };

  const activeConsignments = useMemo(() => consignments.filter((item) => item.status === "active"), [consignments]);
  const consignedUnits = inventory.reduce((sum, item) => sum + Number(item.available_qty || 0), 0);
  const pendingBalance = liquidations.filter((item) => item.status !== "paid").reduce((sum, item) => sum + Number(item.balance_total || 0), 0);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Consignaciones</h1><p className="mt-1 text-sm text-muted-foreground">Establecimientos, entregas, ventas, cobros y activos.</p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => { setOpen(true); setTab("establishments"); }}><Plus className="mr-2 h-4 w-4" />Establecimiento</Button>
          <Button onClick={() => { setOpen(true); setTab("consignments"); }}><Plus className="mr-2 h-4 w-4" />Nueva consignación</Button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="pt-5"><p className="text-xs text-muted-foreground">Establecimientos activos</p><p className="text-2xl font-bold">{establishments.filter((item) => item.status === "active").length}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-xs text-muted-foreground">Consignaciones activas</p><p className="text-2xl font-bold">{activeConsignments.length}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-xs text-muted-foreground">Unidades consignadas</p><p className="text-2xl font-bold">{consignedUnits}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-xs text-muted-foreground">Saldo pendiente</p><p className="text-2xl font-bold">{currency(pendingBalance)}</p></CardContent></Card>
      </div>
      {open && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
            <DialogHeader><DialogTitle>{
              tab === "establishments" ? "Nuevo establecimiento" :
              tab === "consignments" ? "Nueva consignación" :
              tab === "sales" ? "Registrar ventas" :
              tab === "liquidations" ? "Registrar pago" :
              tab === "returns" ? "Registrar devolución" :
              tab === "incidents" ? "Registrar incidencia" :
              tab === "cancellations" ? "Cancelar consignación" :
              tab === "assets" ? "Registrar activo" : "Programar visita"
            }</DialogTitle></DialogHeader>
            {tab === "establishments" && <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">Nombre comercial<Input value={establishmentForm.commercial_name} onChange={(e) => setEstablishmentForm({ ...establishmentForm, commercial_name: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Propietario<Input value={establishmentForm.owner_name} onChange={(e) => setEstablishmentForm({ ...establishmentForm, owner_name: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Encargado<Input value={establishmentForm.manager_name} onChange={(e) => setEstablishmentForm({ ...establishmentForm, manager_name: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Teléfono<Input value={establishmentForm.phone} onChange={(e) => setEstablishmentForm({ ...establishmentForm, phone: e.target.value })} /></label>
              <label className="space-y-1 text-sm">WhatsApp<Input value={establishmentForm.whatsapp} onChange={(e) => setEstablishmentForm({ ...establishmentForm, whatsapp: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Correo<Input type="email" value={establishmentForm.email} onChange={(e) => setEstablishmentForm({ ...establishmentForm, email: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Dirección<Input value={establishmentForm.address} onChange={(e) => setEstablishmentForm({ ...establishmentForm, address: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Ciudad / municipio<Input value={establishmentForm.city} onChange={(e) => setEstablishmentForm({ ...establishmentForm, city: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Fecha de inicio<Input type="date" value={establishmentForm.start_date} onChange={(e) => setEstablishmentForm({ ...establishmentForm, start_date: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Próxima visita<Input type="date" value={establishmentForm.next_visit_date} onChange={(e) => setEstablishmentForm({ ...establishmentForm, next_visit_date: e.target.value })} /></label>
              <label className="space-y-1 text-sm sm:col-span-2">Observaciones<Textarea value={establishmentForm.observations} onChange={(e) => setEstablishmentForm({ ...establishmentForm, observations: e.target.value })} /></label>
              <div className="sm:col-span-2 flex justify-end"><Button onClick={saveEstablishment}>Guardar establecimiento</Button></div>
            </div>}
            {tab === "consignments" && <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-sm">Establecimiento<Select value={consignmentForm.establishment_id} onValueChange={(value) => setConsignmentForm({ ...consignmentForm, establishment_id: value })}><SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{establishments.map((item) => <SelectItem key={item.id} value={item.id}>{item.commercial_name}</SelectItem>)}</SelectContent></Select></label>
                <label className="space-y-1 text-sm">Fecha de entrega<Input type="date" value={consignmentForm.delivery_date} onChange={(e) => setConsignmentForm({ ...consignmentForm, delivery_date: e.target.value })} /></label>
                <label className="space-y-1 text-sm">Persona que recibe<Input value={consignmentForm.receiver_name} onChange={(e) => setConsignmentForm({ ...consignmentForm, receiver_name: e.target.value })} /></label>
              </div>
              <Button variant="outline" onClick={addConsignmentLine}><Plus className="mr-2 h-4 w-4" />Agregar producto</Button>
              {consignmentLines.map((line, index) => <div key={index} className="grid gap-2 rounded border p-3 sm:grid-cols-5">
                <Select value={line.recipe_id} onValueChange={(value) => setConsignmentLines(consignmentLines.map((item, i) => i === index ? { ...item, recipe_id: value } : item))}><SelectTrigger><SelectValue placeholder="Producto" /></SelectTrigger><SelectContent>{products.map((product) => <SelectItem key={product.id} value={product.id}>{product.name}</SelectItem>)}</SelectContent></Select>
                <Input type="number" min="1" value={line.quantity} onChange={(e) => setConsignmentLines(consignmentLines.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))} placeholder="Cantidad" />
                <Input type="number" min="0" value={line.public_price} onChange={(e) => setConsignmentLines(consignmentLines.map((item, i) => i === index ? { ...item, public_price: e.target.value } : item))} placeholder="Precio" />
                <Select value={line.commission_model} onValueChange={(value) => setConsignmentLines(consignmentLines.map((item, i) => i === index ? { ...item, commission_model: value } : item))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="percentage">Porcentaje</SelectItem><SelectItem value="fixed_per_product">Comisión fija</SelectItem><SelectItem value="wholesale_price">Precio mayorista</SelectItem></SelectContent></Select>
                <Input type="number" min="0" value={line.commission_value} onChange={(e) => setConsignmentLines(consignmentLines.map((item, i) => i === index ? { ...item, commission_value: e.target.value } : item))} placeholder="Comisión" />
              </div>)}
              <Textarea value={consignmentForm.observations} onChange={(e) => setConsignmentForm({ ...consignmentForm, observations: e.target.value })} placeholder="Observaciones" />
              <div className="flex justify-end"><Button onClick={createConsignment}>Confirmar entrega</Button></div>
            </div>}
            {tab === "sales" && <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">Consignación<Select value={saleForm.consignment_id} onValueChange={(value) => setSaleForm({ ...saleForm, consignment_id: value })}><SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{activeConsignments.map((item) => <SelectItem key={item.id} value={item.id}>{item.code}</SelectItem>)}</SelectContent></Select></label><label className="space-y-1 text-sm">Fecha<Input type="date" value={saleForm.report_date} onChange={(e) => setSaleForm({ ...saleForm, report_date: e.target.value })} /></label></div>
              <Button variant="outline" onClick={addSaleLine}><Plus className="mr-2 h-4 w-4" />Agregar producto vendido</Button>
              {saleLines.map((line, index) => {
                const available = inventory.filter((item) => item.consignment_id === saleForm.consignment_id);
                return <div key={index} className="grid gap-2 rounded border p-3 sm:grid-cols-3">
                  <Select value={line.recipe_id} onValueChange={(value) => setSaleLines(saleLines.map((item, i) => i === index ? { ...item, recipe_id: value } : item))}><SelectTrigger><SelectValue placeholder="Producto" /></SelectTrigger><SelectContent>{available.map((item) => <SelectItem key={item.recipe_id} value={item.recipe_id}>{item.recipe_name} · disponibles {item.available_qty}</SelectItem>)}</SelectContent></Select>
                  <Input type="number" min="1" value={line.quantity} onChange={(e) => setSaleLines(saleLines.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))} placeholder="Cantidad" />
                  <Input type="number" min="0" value={line.discount} onChange={(e) => setSaleLines(saleLines.map((item, i) => i === index ? { ...item, discount: e.target.value } : item))} placeholder="Descuento" />
                </div>;
              })}
              <Textarea value={saleForm.observations} onChange={(e) => setSaleForm({ ...saleForm, observations: e.target.value })} placeholder="Observaciones" />
              <div className="flex justify-end"><Button onClick={reportSale}>Registrar venta</Button></div>
            </div>}
            {tab === "liquidations" && <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm sm:col-span-2">Liquidación<Select value={paymentForm.liquidation_id} onValueChange={(value) => setPaymentForm({ ...paymentForm, liquidation_id: value })}><SelectTrigger><SelectValue placeholder="Selecciona saldo pendiente" /></SelectTrigger><SelectContent>{liquidations.filter((item) => item.status !== "paid").map((item) => <SelectItem key={item.id} value={item.id}>Saldo {currency(item.balance_total)}</SelectItem>)}</SelectContent></Select></label>
              <label className="space-y-1 text-sm">Monto<Input type="number" min="0.01" value={paymentForm.amount} onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Fecha<Input type="date" value={paymentForm.payment_date} onChange={(e) => setPaymentForm({ ...paymentForm, payment_date: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Método<Select value={paymentForm.payment_method} onValueChange={(value) => setPaymentForm({ ...paymentForm, payment_method: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="cash">Efectivo</SelectItem><SelectItem value="transfer">Transferencia</SelectItem><SelectItem value="card">Tarjeta</SelectItem><SelectItem value="other">Otro</SelectItem></SelectContent></Select></label>
              <label className="space-y-1 text-sm">Referencia<Input value={paymentForm.reference} onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })} /></label>
              <label className="space-y-1 text-sm sm:col-span-2">Observaciones<Textarea value={paymentForm.observations} onChange={(e) => setPaymentForm({ ...paymentForm, observations: e.target.value })} /></label>
              <div className="sm:col-span-2 flex justify-end"><Button onClick={recordPayment}>Registrar pago</Button></div>
            </div>}
            {tab === "returns" && <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">Consignación<Select value={returnForm.consignment_id} onValueChange={(value) => setReturnForm({ ...returnForm, consignment_id: value, recipe_id: "" })}><SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{activeConsignments.map((item) => <SelectItem key={item.id} value={item.id}>{item.code}</SelectItem>)}</SelectContent></Select></label>
              <label className="space-y-1 text-sm">Producto<Select value={returnForm.recipe_id} onValueChange={(value) => setReturnForm({ ...returnForm, recipe_id: value })}><SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{inventory.filter((item) => item.consignment_id === returnForm.consignment_id).map((item) => <SelectItem key={item.recipe_id} value={item.recipe_id}>{item.recipe_name} · disponibles {item.available_qty}</SelectItem>)}</SelectContent></Select></label>
              <label className="space-y-1 text-sm">Cantidad<Input type="number" min="1" value={returnForm.quantity} onChange={(e) => setReturnForm({ ...returnForm, quantity: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Estado físico<Select value={returnForm.physical_status} onValueChange={(value) => setReturnForm({ ...returnForm, physical_status: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="good">Buen estado</SelectItem><SelectItem value="damaged">Dañado</SelectItem><SelectItem value="expired">Vencido</SelectItem><SelectItem value="inspection">Pendiente de inspección</SelectItem></SelectContent></Select></label>
              <label className="space-y-1 text-sm sm:col-span-2">Motivo<Textarea value={returnForm.reason} onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })} /></label>
              <div className="sm:col-span-2 flex justify-end"><Button onClick={recordReturn}>Registrar devolución</Button></div>
            </div>}
            {tab === "incidents" && <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">Consignación<Select value={incidentForm.consignment_id} onValueChange={(value) => setIncidentForm({ ...incidentForm, consignment_id: value, recipe_id: "" })}><SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{activeConsignments.map((item) => <SelectItem key={item.id} value={item.id}>{item.code}</SelectItem>)}</SelectContent></Select></label>
              <label className="space-y-1 text-sm">Producto afectado<Select value={incidentForm.recipe_id} onValueChange={(value) => setIncidentForm({ ...incidentForm, recipe_id: value })}><SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{inventory.filter((item) => item.consignment_id === incidentForm.consignment_id).map((item) => <SelectItem key={item.recipe_id} value={item.recipe_id}>{item.recipe_name} · disponibles {item.available_qty}</SelectItem>)}</SelectContent></Select></label>
              <label className="space-y-1 text-sm">Cantidad<Input type="number" min="1" value={incidentForm.quantity} onChange={(e) => setIncidentForm({ ...incidentForm, quantity: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Tipo de incidencia<Select value={incidentForm.incident_type} onValueChange={(value) => setIncidentForm({ ...incidentForm, incident_type: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="damaged">Dañado</SelectItem><SelectItem value="expired">Vencido</SelectItem><SelectItem value="defective">Defectuoso</SelectItem><SelectItem value="lost">Extraviado</SelectItem><SelectItem value="deteriorated">Deteriorado</SelectItem></SelectContent></Select></label>
              <label className="space-y-1 text-sm">Lote<Input value={incidentForm.lot_code} onChange={(e) => setIncidentForm({ ...incidentForm, lot_code: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Fecha de vencimiento<Input type="date" value={incidentForm.expiry_date} onChange={(e) => setIncidentForm({ ...incidentForm, expiry_date: e.target.value })} /></label>
              <label className="space-y-1 text-sm sm:col-span-2">Resolución<Select value={incidentForm.resolution} onValueChange={(value) => setIncidentForm({ ...incidentForm, resolution: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="withdraw">Retirar sin reemplazo</SelectItem><SelectItem value="replace">Retirar y reemplazar</SelectItem><SelectItem value="inspection">Retirar y enviar a inspección</SelectItem></SelectContent></Select></label>
              {incidentForm.resolution === "replace" && <>
                <label className="space-y-1 text-sm">Producto de reemplazo<Select value={incidentForm.replaced_recipe_id} onValueChange={(value) => setIncidentForm({ ...incidentForm, replaced_recipe_id: value })}><SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{products.map((product) => <SelectItem key={product.id} value={product.id}>{product.name}</SelectItem>)}</SelectContent></Select></label>
                <label className="space-y-1 text-sm">Cantidad de reemplazo<Input type="number" min="1" value={incidentForm.replaced_quantity} onChange={(e) => setIncidentForm({ ...incidentForm, replaced_quantity: e.target.value })} /></label>
              </>}
              <label className="space-y-1 text-sm sm:col-span-2">Descripción<Textarea value={incidentForm.description} onChange={(e) => setIncidentForm({ ...incidentForm, description: e.target.value })} /></label>
              <label className="space-y-1 text-sm sm:col-span-2">Notas de resolución<Textarea value={incidentForm.resolution_notes} onChange={(e) => setIncidentForm({ ...incidentForm, resolution_notes: e.target.value })} /></label>
              <div className="sm:col-span-2 flex justify-end"><Button onClick={recordIncident}>Registrar incidencia</Button></div>
            </div>}
            {tab === "cancellations" && <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm sm:col-span-2">Consignación<Select value={cancellationForm.consignment_id} onValueChange={(value) => setCancellationForm({ ...cancellationForm, consignment_id: value })}><SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{activeConsignments.map((item) => <SelectItem key={item.id} value={item.id}>{item.code}</SelectItem>)}</SelectContent></Select></label>
              <label className="space-y-1 text-sm">Código administrativo<Input type="password" value={cancellationForm.authorization_code} onChange={(e) => setCancellationForm({ ...cancellationForm, authorization_code: e.target.value })} /></label>
              <label className="space-y-1 text-sm sm:col-span-2">Motivo y autorización<Textarea value={cancellationForm.reason} onChange={(e) => setCancellationForm({ ...cancellationForm, reason: e.target.value })} /></label>
              <div className="sm:col-span-2 flex justify-end"><Button variant="destructive" onClick={cancelConsignment}>Cancelar administrativamente</Button></div>
            </div>}
            {tab === "assets" && <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">Código<Input value={assetForm.code} onChange={(e) => setAssetForm({ ...assetForm, code: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Nombre<Input value={assetForm.name} onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Categoría<Input value={assetForm.category} onChange={(e) => setAssetForm({ ...assetForm, category: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Establecimiento<Select value={assetForm.establishment_id} onValueChange={(value) => setAssetForm({ ...assetForm, establishment_id: value })}><SelectTrigger><SelectValue placeholder="Disponible / entregar" /></SelectTrigger><SelectContent>{establishments.map((item) => <SelectItem key={item.id} value={item.id}>{item.commercial_name}</SelectItem>)}</SelectContent></Select></label>
              <label className="space-y-1 text-sm">Valor<Input type="number" min="0" value={assetForm.acquisition_value} onChange={(e) => setAssetForm({ ...assetForm, acquisition_value: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Responsable<Input value={assetForm.responsible_name} onChange={(e) => setAssetForm({ ...assetForm, responsible_name: e.target.value })} /></label>
              <label className="space-y-1 text-sm sm:col-span-2">Observaciones<Textarea value={assetForm.observations} onChange={(e) => setAssetForm({ ...assetForm, observations: e.target.value })} /></label>
              <div className="sm:col-span-2 flex justify-end"><Button onClick={saveAsset}>Guardar activo</Button></div>
            </div>}
            {tab === "visits" && <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm sm:col-span-2">Establecimiento<Select value={visitForm.establishment_id} onValueChange={(value) => setVisitForm({ ...visitForm, establishment_id: value })}><SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{establishments.map((item) => <SelectItem key={item.id} value={item.id}>{item.commercial_name}</SelectItem>)}</SelectContent></Select></label>
              <label className="space-y-1 text-sm">Fecha programada<Input type="date" value={visitForm.scheduled_date} onChange={(e) => setVisitForm({ ...visitForm, scheduled_date: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Responsable<Input value={visitForm.responsible_name} onChange={(e) => setVisitForm({ ...visitForm, responsible_name: e.target.value })} /></label>
              <label className="space-y-1 text-sm sm:col-span-2">Motivo<Textarea value={visitForm.reason} onChange={(e) => setVisitForm({ ...visitForm, reason: e.target.value })} /></label>
              <div className="sm:col-span-2 flex justify-end"><Button onClick={saveVisit}>Programar visita</Button></div>
            </div>}
          </DialogContent>
        </Dialog>
      )}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="establishments"><Building2 className="mr-2 h-4 w-4" />Establecimientos</TabsTrigger>
          <TabsTrigger value="consignments"><PackageCheck className="mr-2 h-4 w-4" />Consignaciones</TabsTrigger>
          <TabsTrigger value="sales"><ShoppingCart className="mr-2 h-4 w-4" />Ventas</TabsTrigger>
          <TabsTrigger value="liquidations"><WalletCards className="mr-2 h-4 w-4" />Liquidaciones</TabsTrigger>
          <TabsTrigger value="returns"><RotateCcw className="mr-2 h-4 w-4" />Devoluciones</TabsTrigger>
          <TabsTrigger value="incidents"><TriangleAlert className="mr-2 h-4 w-4" />Incidencias</TabsTrigger>
          <TabsTrigger value="cancellations"><Ban className="mr-2 h-4 w-4" />Cancelaciones</TabsTrigger>
          <TabsTrigger value="assets"><MonitorCog className="mr-2 h-4 w-4" />Activos</TabsTrigger>
          <TabsTrigger value="visits"><CalendarClock className="mr-2 h-4 w-4" />Visitas</TabsTrigger>
        </TabsList>
        <TabsContent value="establishments"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Establecimientos</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Nuevo</Button></CardHeader><CardContent>{loading ? <p>Cargando...</p> : establishments.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay establecimientos registrados.</p> : <div className="grid gap-3 md:grid-cols-2">{establishments.map((item) => <div key={item.id} className="rounded-lg border p-4"><p className="font-semibold">{item.commercial_name}</p><p className="text-sm text-muted-foreground">{item.owner_name || "Propietario no registrado"} · {item.phone || "Sin teléfono"}</p><p className="mt-2 text-sm">{item.address || "Sin dirección"}{item.city ? ` · ${item.city}` : ""}</p><p className="mt-2 text-xs uppercase text-muted-foreground">{item.status}</p></div>)}</div>}</CardContent></Card></TabsContent>
        <TabsContent value="consignments"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Consignaciones e inventario</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Nueva entrega</Button></CardHeader><CardContent className="space-y-3">{consignments.map((item) => <div key={item.id} className="flex flex-wrap justify-between gap-3 rounded-lg border p-3"><div><p className="font-medium">{item.code}</p><p className="text-xs text-muted-foreground">{item.establishments?.commercial_name || "Establecimiento"} · {item.delivery_date}</p></div><div className="text-right"><p className="font-semibold">{currency(item.gross_total)}</p><p className="text-xs text-muted-foreground">{item.status}</p></div></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="sales"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Ventas reportadas</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Registrar venta</Button></CardHeader><CardContent>{sales.map((item) => <div key={item.id} className="flex justify-between border-b py-3 last:border-0"><div><p className="font-medium">{item.report_date}</p><p className="text-xs text-muted-foreground">Comisión: {currency(item.commission_total)}</p></div><div className="text-right"><p className="font-semibold">{currency(item.business_total)}</p><p className="text-xs text-muted-foreground">Bruto {currency(item.gross_total)}</p></div></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="liquidations"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Liquidaciones y cobros</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Registrar pago</Button></CardHeader><CardContent>{liquidations.map((item) => <div key={item.id} className="flex justify-between border-b py-3 last:border-0"><div><p className="font-medium">{item.status}</p><p className="text-xs text-muted-foreground">Recibido {currency(item.paid_total)}</p></div><p className="font-semibold">{currency(item.balance_total)} pendiente</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="returns"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Devoluciones</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Registrar devolución</Button></CardHeader><CardContent>{returns.map((item) => <div key={item.id} className="flex justify-between border-b py-3"><div><p className="font-medium">{item.quantity} unidades · {item.physical_status}</p><p className="text-xs text-muted-foreground">{item.returned_at}</p></div><p className="text-sm">{item.reason || "Sin motivo"}</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="incidents"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Daños, vencimientos y reemplazos</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Registrar incidencia</Button></CardHeader><CardContent>{incidents.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay incidencias registradas.</p> : incidents.map((item) => <div key={item.id} className="flex flex-wrap justify-between gap-3 border-b py-3 last:border-0"><div><p className="font-medium">{item.incident_type} · {item.quantity} unidad(es)</p><p className="text-xs text-muted-foreground">{item.lot_code ? `Lote ${item.lot_code} · ` : ""}{item.resolution}</p></div><p className="text-sm">{item.description || "Sin descripción"}</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="cancellations"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Cancelación administrativa</CardTitle><Button size="sm" variant="destructive" onClick={() => setOpen(true)}>Cancelar consignación</Button></CardHeader><CardContent>{consignments.filter((item) => item.status === "cancelled").length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay consignaciones canceladas.</p> : consignments.filter((item) => item.status === "cancelled").map((item) => <div key={item.id} className="rounded-lg border p-3"><p className="font-medium">{item.code}</p><p className="text-xs text-muted-foreground">{item.establishments?.commercial_name || "Establecimiento"} · Cancelada</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="assets"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Activos en establecimientos</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Nuevo activo</Button></CardHeader><CardContent>{assets.map((item) => <div key={item.id} className="flex justify-between border-b py-3"><div><p className="font-medium">{item.code} · {item.name}</p><p className="text-xs text-muted-foreground">{item.category || "Sin categoría"}</p></div><p className="text-sm">{item.status}</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="visits"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Agenda de visitas</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Nueva visita</Button></CardHeader><CardContent>{visits.map((item) => <div key={item.id} className="flex justify-between border-b py-3"><div><p className="font-medium">{item.establishments?.commercial_name}</p><p className="text-xs text-muted-foreground">{item.scheduled_date} · {item.responsible_name || "Sin responsable"}</p></div><p className="text-sm">{item.status}</p></div>)}</CardContent></Card></TabsContent>
      </Tabs>
    </div>
  );
}
