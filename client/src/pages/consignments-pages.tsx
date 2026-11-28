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
import { Building2, PackageCheck, ShoppingCart, WalletCards, RotateCcw, MonitorCog, CalendarClock, Plus, TriangleAlert, Ban, Eye, Pencil, ClipboardCheck, Gift } from "lucide-react";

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
  const [assetTakes, setAssetTakes] = useState<any[]>([]);
  const [assetIncidents, setAssetIncidents] = useState<any[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [editingEstablishmentId, setEditingEstablishmentId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedConsignmentId, setSelectedConsignmentId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState("summary");
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [deliveryItems, setDeliveryItems] = useState<any[]>([]);
  const [saleItems, setSaleItems] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);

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
  const [assetForm, setAssetForm] = useState({
    code: "", name: "", category: "", acquisition_value: "", acquisition_date: today(),
    serial_number: "", brand: "", model: "", physical_condition: "good",
    useful_life_months: "", residual_value: "", location: "", responsible_name: "", observations: "",
  });
  const [assetTakeNotes, setAssetTakeNotes] = useState("");
  const [assetTakeItems, setAssetTakeItems] = useState<Array<{
    asset_id: string; found: boolean; counted_establishment_id: string;
    physical_condition: string; observations: string;
  }>>([]);
  const [assetIncidentForm, setAssetIncidentForm] = useState({
    asset_id: "", incident_type: "damaged", incident_date: today(),
    description: "", recipient_name: "", observations: "",
  });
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
      supabase.from("consignment_assets").select("*,establishments(commercial_name)").order("name"),
      supabase.from("fixed_asset_inventory_takes").select("*").order("take_date", { ascending: false }),
      supabase.from("fixed_asset_incidents").select("*,consignment_assets(code,name),establishments(commercial_name)").order("incident_date", { ascending: false }),
      supabase.from("consignment_visits").select("*,establishments(commercial_name)").order("scheduled_date"),
      supabase.from("consignment_incidents").select("*").order("created_at", { ascending: false }),
      supabase.from("consignment_deliveries").select("*").order("created_at", { ascending: false }),
      supabase.from("consignment_delivery_items").select("*"),
      supabase.from("consignment_sale_items").select("*"),
      supabase.from("consignment_payments").select("*").order("payment_date", { ascending: false }),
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
      setAssetTakes(results[8].data || []);
      setAssetIncidents(results[9].data || []);
      setVisits(results[10].data || []);
      setIncidents(results[11].data || []);
      setDeliveries(results[12].data || []);
      setDeliveryItems(results[13].data || []);
      setSaleItems(results[14].data || []);
      setPayments(results[15].data || []);
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const startNewEstablishment = () => {
    setEditingEstablishmentId(null);
    setEstablishmentForm({
      commercial_name: "", owner_name: "", manager_name: "", phone: "", whatsapp: "", email: "",
      address: "", city: "", start_date: today(), responsible_user: "", visit_frequency: "30",
      preferred_visit_day: "", next_visit_date: "", commercial_terms: "", observations: "", status: "active",
    });
    setTab("establishments");
    setOpen(true);
  };

  const startEditingEstablishment = (item: any) => {
    setEditingEstablishmentId(item.id);
    setEstablishmentForm({
      commercial_name: item.commercial_name || "",
      owner_name: item.owner_name || "",
      manager_name: item.manager_name || "",
      phone: item.phone || "",
      whatsapp: item.whatsapp || "",
      email: item.email || "",
      address: item.address || "",
      city: item.city || "",
      start_date: item.start_date || today(),
      responsible_user: item.responsible_user || "",
      visit_frequency: item.visit_frequency || "30",
      preferred_visit_day: item.preferred_visit_day || "",
      next_visit_date: item.next_visit_date || "",
      commercial_terms: item.commercial_terms || "",
      observations: item.observations || "",
      status: item.status || "active",
    });
    setOpen(true);
  };

  const saveEstablishment = async () => {
    if (!establishmentForm.commercial_name.trim()) return toast({ title: "Ingresa el nombre comercial", variant: "destructive" });
    const payload = { ...establishmentForm, commercial_name: establishmentForm.commercial_name.trim(), next_visit_date: establishmentForm.next_visit_date || null, preferred_visit_day: establishmentForm.preferred_visit_day || null };
    const action = editingEstablishmentId
      ? supabase.from("establishments").update(payload).eq("id", editingEstablishmentId)
      : supabase.from("establishments").insert(payload);
    const { error } = await action;
    if (error) toast({ title: editingEstablishmentId ? "No se pudo actualizar el establecimiento" : "No se pudo registrar el establecimiento", description: error.message, variant: "destructive" });
    else {
      toast({ title: editingEstablishmentId ? "Establecimiento actualizado" : "Establecimiento registrado" });
      setOpen(false);
      setEditingEstablishmentId(null);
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
    const payload = {
      ...assetForm,
      acquisition_value: Number(assetForm.acquisition_value || 0),
      useful_life_months: assetForm.useful_life_months ? Number(assetForm.useful_life_months) : null,
      residual_value: Number(assetForm.residual_value || 0),
    };
    const { error } = await supabase.from("consignment_assets").insert(payload);
    if (error) toast({ title: "No se pudo guardar el activo", description: error.message, variant: "destructive" });
    else { toast({ title: "Activo registrado" }); setOpen(false); await load(); }
  };

  const startAssetTake = () => {
    setAssetTakeNotes("");
    setAssetTakeItems(assets
      .filter((asset) => !["lost", "donated"].includes(asset.status))
      .map((asset) => ({
        asset_id: asset.id,
        found: true,
        counted_establishment_id: asset.establishment_id || "",
        physical_condition: asset.physical_condition || "good",
        observations: "",
      })));
    setTab("asset-takes");
    setOpen(true);
  };

  const saveAssetTake = async () => {
    if (!assetTakeItems.length) return toast({ title: "No hay activos para contar", variant: "destructive" });
    const { error } = await supabase.rpc("record_fixed_asset_inventory_take", {
      p_notes: assetTakeNotes || null,
      p_items: assetTakeItems.map((item) => ({
        ...item,
        counted_establishment_id: item.found ? item.counted_establishment_id || null : null,
      })),
    });
    if (error) toast({ title: "No se pudo guardar la toma de inventario", description: error.message, variant: "destructive" });
    else { toast({ title: "Toma de inventario guardada" }); setOpen(false); await load(); }
  };

  const saveAssetIncident = async () => {
    if (!assetIncidentForm.asset_id) return toast({ title: "Selecciona un activo", variant: "destructive" });
    if (assetIncidentForm.incident_type === "gifted" && !assetIncidentForm.recipient_name.trim()) {
      return toast({ title: "Indica a quién se entregó el activo", variant: "destructive" });
    }
    const { error } = await supabase.rpc("record_fixed_asset_incident", {
      p_asset_id: assetIncidentForm.asset_id,
      p_incident_type: assetIncidentForm.incident_type,
      p_incident_date: assetIncidentForm.incident_date,
      p_description: assetIncidentForm.description || null,
      p_recipient_name: assetIncidentForm.recipient_name || null,
      p_observations: assetIncidentForm.observations || null,
    });
    if (error) toast({ title: "No se pudo registrar la novedad", description: error.message, variant: "destructive" });
    else { toast({ title: "Novedad de activo registrada" }); setOpen(false); await load(); }
  };

  const assignAsset = async (assetId: string, establishmentId: string) => {
    const { error } = await supabase.rpc("assign_fixed_asset", {
      p_asset_id: assetId,
      p_establishment_id: establishmentId === "none" ? null : establishmentId,
    });
    if (error) toast({ title: "No se pudo asignar el activo", description: error.message, variant: "destructive" });
    else { toast({ title: "Asignación actualizada" }); await load(); }
  };

  const openNewAsset = () => {
    setTab("assets");
    setOpen(true);
  };

  const openNewAssetIncident = () => {
    setAssetIncidentForm({
      asset_id: "", incident_type: "damaged", incident_date: today(),
      description: "", recipient_name: "", observations: "",
    });
    setTab("asset-incidents");
    setOpen(true);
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
  const selectedConsignment = consignments.find((item) => item.id === selectedConsignmentId) || null;
  const detailInventory = inventory.filter((item) => item.consignment_id === selectedConsignmentId);
  const detailDeliveries = deliveries.filter((item) => item.consignment_id === selectedConsignmentId);
  const detailSales = sales.filter((item) => item.consignment_id === selectedConsignmentId);
  const detailReturns = returns.filter((item) => item.consignment_id === selectedConsignmentId);
  const detailLiquidations = liquidations.filter((item) => item.consignment_id === selectedConsignmentId);
  const detailIncidents = incidents.filter((item) => item.consignment_id === selectedConsignmentId);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Consignaciones</h1><p className="mt-1 text-sm text-muted-foreground">Establecimientos, entregas, ventas, cobros y activos.</p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={startNewEstablishment}><Plus className="mr-2 h-4 w-4" />Establecimiento</Button>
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
              tab === "establishments" ? (editingEstablishmentId ? "Editar establecimiento" : "Nuevo establecimiento") :
              tab === "consignments" ? "Nueva consignación" :
              tab === "sales" ? "Registrar ventas" :
              tab === "liquidations" ? "Registrar pago" :
              tab === "returns" ? "Registrar devolución" :
              tab === "incidents" ? "Registrar incidencia" :
              tab === "cancellations" ? "Cancelar consignación" :
              tab === "assets" ? "Registrar activo fijo" :
              tab === "asset-takes" ? "Toma de inventario de activos" :
              tab === "asset-incidents" ? "Registrar novedad de activo" : "Programar visita"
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
              <label className="space-y-1 text-sm">Responsable<Input value={establishmentForm.responsible_user} onChange={(e) => setEstablishmentForm({ ...establishmentForm, responsible_user: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Frecuencia de visitas<Select value={establishmentForm.visit_frequency} onValueChange={(value) => setEstablishmentForm({ ...establishmentForm, visit_frequency: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="7">Cada 7 días</SelectItem><SelectItem value="15">Cada 15 días</SelectItem><SelectItem value="30">Cada 30 días</SelectItem><SelectItem value="custom">Personalizada</SelectItem></SelectContent></Select></label>
              <label className="space-y-1 text-sm">Día preferido<Input value={establishmentForm.preferred_visit_day} onChange={(e) => setEstablishmentForm({ ...establishmentForm, preferred_visit_day: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Estado<Select value={establishmentForm.status} onValueChange={(value) => setEstablishmentForm({ ...establishmentForm, status: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Activo</SelectItem><SelectItem value="suspended">Suspendido</SelectItem><SelectItem value="finished">Finalizado</SelectItem></SelectContent></Select></label>
              <label className="space-y-1 text-sm sm:col-span-2">Condiciones comerciales<Textarea value={establishmentForm.commercial_terms} onChange={(e) => setEstablishmentForm({ ...establishmentForm, commercial_terms: e.target.value })} /></label>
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
              <label className="space-y-1 text-sm">Costo de adquisición<Input type="number" min="0" step="0.01" value={assetForm.acquisition_value} onChange={(e) => setAssetForm({ ...assetForm, acquisition_value: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Fecha de compra<Input type="date" value={assetForm.acquisition_date} onChange={(e) => setAssetForm({ ...assetForm, acquisition_date: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Número de serie<Input value={assetForm.serial_number} onChange={(e) => setAssetForm({ ...assetForm, serial_number: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Marca<Input value={assetForm.brand} onChange={(e) => setAssetForm({ ...assetForm, brand: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Modelo<Input value={assetForm.model} onChange={(e) => setAssetForm({ ...assetForm, model: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Vida útil (meses)<Input type="number" min="1" value={assetForm.useful_life_months} onChange={(e) => setAssetForm({ ...assetForm, useful_life_months: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Valor residual<Input type="number" min="0" step="0.01" value={assetForm.residual_value} onChange={(e) => setAssetForm({ ...assetForm, residual_value: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Ubicación actual<Input value={assetForm.location} onChange={(e) => setAssetForm({ ...assetForm, location: e.target.value })} /></label>
              <label className="space-y-1 text-sm">Estado físico<Select value={assetForm.physical_condition} onValueChange={(value) => setAssetForm({ ...assetForm, physical_condition: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="good">Bueno</SelectItem><SelectItem value="fair">Regular</SelectItem><SelectItem value="damaged">Dañado</SelectItem><SelectItem value="unusable">Fuera de servicio</SelectItem></SelectContent></Select></label>
              <label className="space-y-1 text-sm">Responsable<Input value={assetForm.responsible_name} onChange={(e) => setAssetForm({ ...assetForm, responsible_name: e.target.value })} /></label>
              <label className="space-y-1 text-sm sm:col-span-2">Observaciones<Textarea value={assetForm.observations} onChange={(e) => setAssetForm({ ...assetForm, observations: e.target.value })} /></label>
              <div className="sm:col-span-2 flex justify-end"><Button onClick={saveAsset}>Guardar activo</Button></div>
            </div>}
            {tab === "asset-takes" && <div className="space-y-4">
              <label className="block space-y-1 text-sm">Notas de la toma<Textarea value={assetTakeNotes} onChange={(e) => setAssetTakeNotes(e.target.value)} placeholder="Responsable, área revisada u observaciones generales" /></label>
              {assetTakeItems.map((takeItem) => {
                const asset = assets.find((item) => item.id === takeItem.asset_id);
                if (!asset) return null;
                return <div key={takeItem.asset_id} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <p className="font-medium">{asset.code} · {asset.name}</p>
                    <p className="text-xs text-muted-foreground">Costo: {currency(asset.acquisition_value)} · Ubicación registrada: {asset.establishments?.commercial_name || asset.location || "Bodega"}</p>
                  </div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={takeItem.found} onChange={(e) => setAssetTakeItems(assetTakeItems.map((row) => row.asset_id === takeItem.asset_id ? { ...row, found: e.target.checked } : row))} />Activo localizado</label>
                  <label className="space-y-1 text-sm">Establecimiento donde se encontró<Select disabled={!takeItem.found} value={takeItem.counted_establishment_id || "none"} onValueChange={(value) => setAssetTakeItems(assetTakeItems.map((row) => row.asset_id === takeItem.asset_id ? { ...row, counted_establishment_id: value === "none" ? "" : value } : row))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Bodega / sin asignar</SelectItem>{establishments.map((item) => <SelectItem key={item.id} value={item.id}>{item.commercial_name}</SelectItem>)}</SelectContent></Select></label>
                  <label className="space-y-1 text-sm">Condición física<Select value={takeItem.physical_condition} onValueChange={(value) => setAssetTakeItems(assetTakeItems.map((row) => row.asset_id === takeItem.asset_id ? { ...row, physical_condition: value } : row))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="good">Bueno</SelectItem><SelectItem value="fair">Regular</SelectItem><SelectItem value="damaged">Dañado</SelectItem><SelectItem value="unusable">Fuera de servicio</SelectItem></SelectContent></Select></label>
                  <label className="space-y-1 text-sm">Observaciones<Input value={takeItem.observations} onChange={(e) => setAssetTakeItems(assetTakeItems.map((row) => row.asset_id === takeItem.asset_id ? { ...row, observations: e.target.value } : row))} /></label>
                </div>;
              })}
              <div className="flex justify-end"><Button onClick={saveAssetTake}>Guardar toma ({assetTakeItems.length} activos)</Button></div>
            </div>}
            {tab === "asset-incidents" && <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm sm:col-span-2">Activo<Select value={assetIncidentForm.asset_id} onValueChange={(value) => setAssetIncidentForm({ ...assetIncidentForm, asset_id: value })}><SelectTrigger><SelectValue placeholder="Selecciona un activo" /></SelectTrigger><SelectContent>{assets.filter((item) => !["lost", "donated"].includes(item.status)).map((item) => <SelectItem key={item.id} value={item.id}>{item.code} · {item.name} ({currency(item.acquisition_value)})</SelectItem>)}</SelectContent></Select></label>
              <label className="space-y-1 text-sm">Novedad<Select value={assetIncidentForm.incident_type} onValueChange={(value) => setAssetIncidentForm({ ...assetIncidentForm, incident_type: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="damaged">Dañado</SelectItem><SelectItem value="lost">Perdido</SelectItem><SelectItem value="gifted">Regalado</SelectItem></SelectContent></Select></label>
              <label className="space-y-1 text-sm">Fecha<Input type="date" value={assetIncidentForm.incident_date} onChange={(e) => setAssetIncidentForm({ ...assetIncidentForm, incident_date: e.target.value })} /></label>
              {assetIncidentForm.incident_type === "gifted" && <label className="space-y-1 text-sm sm:col-span-2">Entregado a<Input value={assetIncidentForm.recipient_name} onChange={(e) => setAssetIncidentForm({ ...assetIncidentForm, recipient_name: e.target.value })} /></label>}
              <label className="space-y-1 text-sm sm:col-span-2">Descripción<Textarea value={assetIncidentForm.description} onChange={(e) => setAssetIncidentForm({ ...assetIncidentForm, description: e.target.value })} /></label>
              <label className="space-y-1 text-sm sm:col-span-2">Observaciones<Textarea value={assetIncidentForm.observations} onChange={(e) => setAssetIncidentForm({ ...assetIncidentForm, observations: e.target.value })} /></label>
              <div className="sm:col-span-2 flex justify-end"><Button variant={assetIncidentForm.incident_type === "damaged" ? "default" : "destructive"} onClick={saveAssetIncident}>Registrar novedad</Button></div>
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
      {detailOpen && selectedConsignment && (
        <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
          <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
            <DialogHeader>
              <DialogTitle>Detalle de consignación · {selectedConsignment.code}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-4">
              <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Establecimiento</p><p className="font-semibold">{selectedConsignment.establishments?.commercial_name || "Sin nombre"}</p></CardContent></Card>
              <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Estado</p><p className="font-semibold capitalize">{selectedConsignment.status}</p></CardContent></Card>
              <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Fecha de entrega</p><p className="font-semibold">{selectedConsignment.delivery_date}</p></CardContent></Card>
              <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Potencial entregado</p><p className="font-semibold">{currency(selectedConsignment.gross_total)}</p></CardContent></Card>
            </div>
            <Tabs value={detailTab} onValueChange={setDetailTab}>
              <TabsList className="h-auto flex-wrap justify-start">
                <TabsTrigger value="summary">Resumen</TabsTrigger>
                <TabsTrigger value="deliveries">Entregas</TabsTrigger>
                <TabsTrigger value="sales">Ventas aplicadas</TabsTrigger>
                <TabsTrigger value="returns">Devoluciones</TabsTrigger>
                <TabsTrigger value="liquidations">Liquidaciones y cobros</TabsTrigger>
                <TabsTrigger value="incidents">Incidencias</TabsTrigger>
              </TabsList>
              <TabsContent value="summary" className="space-y-3">
                {detailInventory.map((item) => (
                  <div key={item.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-6">
                    <div className="sm:col-span-2"><p className="font-medium">{item.recipe_name}</p><p className="text-xs text-muted-foreground">Inventario consignado</p></div>
                    <div><p className="text-xs text-muted-foreground">Entregado</p><p className="font-semibold">{item.delivered_qty}</p></div>
                    <div><p className="text-xs text-muted-foreground">Vendidas</p><p className="font-semibold">{item.sold_qty}</p></div>
                    <div><p className="text-xs text-muted-foreground">Devueltas</p><p className="font-semibold">{item.returned_qty}</p></div>
                    <div><p className="text-xs text-muted-foreground">Disponibles</p><p className="font-semibold">{item.available_qty}</p></div>
                  </div>
                ))}
                {detailInventory.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No hay inventario asociado a esta consignación.</p>}
              </TabsContent>
              <TabsContent value="deliveries" className="space-y-3">
                {detailDeliveries.map((delivery) => (
                  <div key={delivery.id} className="rounded-lg border p-3">
                    <div className="flex justify-between gap-3"><p className="font-medium">Entrega del {delivery.delivery_date}</p><p className="text-sm text-muted-foreground">{delivery.receiver_name || "Sin receptor"}</p></div>
                    {deliveryItems.filter((item) => item.delivery_id === delivery.id).map((item) => (
                      <div key={item.id} className="mt-2 flex justify-between border-t pt-2 text-sm">
                        <span>{item.recipe_name} × {item.quantity}</span>
                        <span className="font-medium">{currency(item.line_total)}</span>
                      </div>
                    ))}
                  </div>
                ))}
                {detailDeliveries.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No hay entregas registradas.</p>}
              </TabsContent>
              <TabsContent value="sales" className="space-y-3">
                {detailSales.map((sale) => (
                  <div key={sale.id} className="rounded-lg border p-3">
                    <div className="flex justify-between gap-3"><p className="font-medium">Venta del {sale.report_date}</p><p className="font-semibold">{currency(sale.business_total)} netos</p></div>
                    {saleItems.filter((item) => item.sale_id === sale.id).map((item) => (
                      <div key={item.id} className="mt-2 flex flex-wrap justify-between gap-2 border-t pt-2 text-sm">
                        <span>{item.recipe_name} × {item.quantity}</span>
                        <span>Bruto {currency(item.line_gross)} · Comisión {currency(item.line_commission)} · Neto {currency(item.line_net)}</span>
                      </div>
                    ))}
                  </div>
                ))}
                {detailSales.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No hay ventas aplicadas.</p>}
              </TabsContent>
              <TabsContent value="returns" className="space-y-3">
                {detailReturns.map((item) => (
                  <div key={item.id} className="flex justify-between gap-3 rounded-lg border p-3">
                    <div><p className="font-medium">{item.quantity} unidades · {item.physical_status}</p><p className="text-xs text-muted-foreground">{item.returned_at}</p></div>
                    <p className="text-sm">{item.reason || "Sin motivo"}</p>
                  </div>
                ))}
                {detailReturns.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No hay devoluciones.</p>}
              </TabsContent>
              <TabsContent value="liquidations" className="space-y-3">
                {detailLiquidations.map((liquidation) => (
                  <div key={liquidation.id} className="rounded-lg border p-3">
                    <div className="grid gap-2 sm:grid-cols-4">
                      <div><p className="text-xs text-muted-foreground">Estado</p><p className="font-medium">{liquidation.status}</p></div>
                      <div><p className="text-xs text-muted-foreground">Neto correspondiente</p><p className="font-medium">{currency(liquidation.business_total)}</p></div>
                      <div><p className="text-xs text-muted-foreground">Pagado</p><p className="font-medium">{currency(liquidation.paid_total)}</p></div>
                      <div><p className="text-xs text-muted-foreground">Pendiente</p><p className="font-semibold">{currency(liquidation.balance_total)}</p></div>
                    </div>
                    {payments.filter((payment) => payment.liquidation_id === liquidation.id).map((payment) => (
                      <div key={payment.id} className="mt-2 flex flex-wrap justify-between gap-2 border-t pt-2 text-sm">
                        <span>{payment.payment_date} · {payment.payment_method}</span>
                        <span className="font-medium">{currency(payment.amount)}{payment.reference ? ` · ${payment.reference}` : ""}</span>
                      </div>
                    ))}
                  </div>
                ))}
                {detailLiquidations.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No hay liquidaciones ni cobros.</p>}
              </TabsContent>
              <TabsContent value="incidents" className="space-y-3">
                {detailIncidents.map((item) => (
                  <div key={item.id} className="flex justify-between gap-3 rounded-lg border p-3">
                    <div><p className="font-medium">{item.incident_type} · {item.quantity} unidad(es)</p><p className="text-xs text-muted-foreground">{item.resolution}</p></div>
                    <p className="text-sm">{item.description || "Sin descripción"}</p>
                  </div>
                ))}
                {detailIncidents.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No hay incidencias.</p>}
              </TabsContent>
            </Tabs>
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
          <TabsTrigger value="assets"><MonitorCog className="mr-2 h-4 w-4" />Activos fijos</TabsTrigger>
          <TabsTrigger value="asset-takes"><ClipboardCheck className="mr-2 h-4 w-4" />Toma de inventario</TabsTrigger>
          <TabsTrigger value="asset-incidents"><Gift className="mr-2 h-4 w-4" />Daños y bajas</TabsTrigger>
          <TabsTrigger value="visits"><CalendarClock className="mr-2 h-4 w-4" />Visitas</TabsTrigger>
        </TabsList>
        <TabsContent value="establishments"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Establecimientos</CardTitle><Button size="sm" onClick={startNewEstablishment}>Nuevo</Button></CardHeader><CardContent>{loading ? <p>Cargando...</p> : establishments.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay establecimientos registrados.</p> : <div className="grid gap-3 md:grid-cols-2">{establishments.map((item) => <div key={item.id} className="rounded-lg border p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{item.commercial_name}</p><p className="text-sm text-muted-foreground">{item.owner_name || "Propietario no registrado"} · {item.phone || "Sin teléfono"}</p><p className="mt-2 text-sm">{item.address || "Sin dirección"}{item.city ? ` · ${item.city}` : ""}</p><p className="mt-2 text-xs uppercase text-muted-foreground">{item.status}</p></div><Button size="sm" variant="outline" onClick={() => startEditingEstablishment(item)}><Pencil className="mr-2 h-4 w-4" />Editar</Button></div></div>)}</div>}</CardContent></Card></TabsContent>
        <TabsContent value="consignments"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Consignaciones e inventario</CardTitle><Button size="sm" onClick={() => { setEditingEstablishmentId(null); setTab("consignments"); setOpen(true); }}>Nueva entrega</Button></CardHeader><CardContent className="space-y-3">{consignments.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div><p className="font-medium">{item.code}</p><p className="text-xs text-muted-foreground">{item.establishments?.commercial_name || "Establecimiento"} · {item.delivery_date}</p></div><div className="flex items-center gap-3"><div className="text-right"><p className="font-semibold">{currency(item.gross_total)}</p><p className="text-xs text-muted-foreground">{item.status}</p></div><Button size="sm" variant="outline" onClick={() => { setSelectedConsignmentId(item.id); setDetailTab("summary"); setDetailOpen(true); }}><Eye className="mr-2 h-4 w-4" />Ver detalles</Button></div></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="sales"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Ventas reportadas</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Registrar venta</Button></CardHeader><CardContent>{sales.map((item) => <div key={item.id} className="flex justify-between border-b py-3 last:border-0"><div><p className="font-medium">{item.report_date}</p><p className="text-xs text-muted-foreground">Comisión: {currency(item.commission_total)}</p></div><div className="text-right"><p className="font-semibold">{currency(item.business_total)}</p><p className="text-xs text-muted-foreground">Bruto {currency(item.gross_total)}</p></div></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="liquidations"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Liquidaciones y cobros</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Registrar pago</Button></CardHeader><CardContent>{liquidations.map((item) => <div key={item.id} className="flex justify-between border-b py-3 last:border-0"><div><p className="font-medium">{item.status}</p><p className="text-xs text-muted-foreground">Recibido {currency(item.paid_total)}</p></div><p className="font-semibold">{currency(item.balance_total)} pendiente</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="returns"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Devoluciones</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Registrar devolución</Button></CardHeader><CardContent>{returns.map((item) => <div key={item.id} className="flex justify-between border-b py-3"><div><p className="font-medium">{item.quantity} unidades · {item.physical_status}</p><p className="text-xs text-muted-foreground">{item.returned_at}</p></div><p className="text-sm">{item.reason || "Sin motivo"}</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="incidents"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Daños, vencimientos y reemplazos</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Registrar incidencia</Button></CardHeader><CardContent>{incidents.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay incidencias registradas.</p> : incidents.map((item) => <div key={item.id} className="flex flex-wrap justify-between gap-3 border-b py-3 last:border-0"><div><p className="font-medium">{item.incident_type} · {item.quantity} unidad(es)</p><p className="text-xs text-muted-foreground">{item.lot_code ? `Lote ${item.lot_code} · ` : ""}{item.resolution}</p></div><p className="text-sm">{item.description || "Sin descripción"}</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="cancellations"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Cancelación administrativa</CardTitle><Button size="sm" variant="destructive" onClick={() => setOpen(true)}>Cancelar consignación</Button></CardHeader><CardContent>{consignments.filter((item) => item.status === "cancelled").length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay consignaciones canceladas.</p> : consignments.filter((item) => item.status === "cancelled").map((item) => <div key={item.id} className="rounded-lg border p-3"><p className="font-medium">{item.code}</p><p className="text-xs text-muted-foreground">{item.establishments?.commercial_name || "Establecimiento"} · Cancelada</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="assets"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Inventario de activos fijos</CardTitle><Button size="sm" onClick={openNewAsset}><Plus className="mr-2 h-4 w-4" />Nuevo activo</Button></CardHeader><CardContent>{assets.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay activos registrados.</p> : assets.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3 last:border-0"><div><p className="font-medium">{item.code} · {item.name}</p><p className="text-xs text-muted-foreground">{item.category || "Sin categoría"} · Costo {currency(item.acquisition_value)} · {item.acquisition_date}</p><p className="text-xs text-muted-foreground">Condición: {item.physical_condition || "No registrada"} · Responsable: {item.responsible_name || "Sin asignar"}</p></div><div className="flex flex-wrap items-center gap-2"><span className="text-sm">{item.status === "available" ? "Disponible" : item.status === "delivered" ? "Asignado" : item.status === "damaged" ? "Dañado" : item.status === "lost" ? "Perdido" : item.status === "donated" ? "Regalado" : item.status === "repaired" ? "Reparado" : item.status}</span><Select disabled={["lost", "donated"].includes(item.status)} value={item.establishment_id || "none"} onValueChange={(value) => assignAsset(item.id, value)}><SelectTrigger className="w-48"><SelectValue placeholder="Asignar a establecimiento" /></SelectTrigger><SelectContent><SelectItem value="none">Bodega / sin asignar</SelectItem>{establishments.map((establishment) => <SelectItem key={establishment.id} value={establishment.id}>{establishment.commercial_name}</SelectItem>)}</SelectContent></Select></div></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="asset-takes"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Tomas de inventario físico</CardTitle><Button size="sm" onClick={startAssetTake}><ClipboardCheck className="mr-2 h-4 w-4" />Iniciar toma</Button></CardHeader><CardContent>{assetTakes.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Aún no hay tomas de inventario.</p> : assetTakes.map((take) => <div key={take.id} className="flex flex-wrap justify-between gap-3 border-b py-3 last:border-0"><div><p className="font-medium">Toma del {take.take_date}</p><p className="text-xs text-muted-foreground">{take.notes || "Sin notas"}</p></div><p className="text-sm">Encontrados {take.found_assets}/{take.total_assets} · Faltantes {take.missing_assets}</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="asset-incidents"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Daños, pérdidas y activos regalados</CardTitle><Button size="sm" onClick={openNewAssetIncident}><TriangleAlert className="mr-2 h-4 w-4" />Registrar novedad</Button></CardHeader><CardContent>{assetIncidents.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay novedades de activos registradas.</p> : assetIncidents.map((incident) => <div key={incident.id} className="flex flex-wrap justify-between gap-3 border-b py-3 last:border-0"><div><p className="font-medium">{incident.consignment_assets?.code} · {incident.consignment_assets?.name} — {incident.incident_type === "damaged" ? "Dañado" : incident.incident_type === "lost" ? "Perdido" : "Regalado"}</p><p className="text-xs text-muted-foreground">{incident.incident_date} · Valor al momento: {currency(incident.value_at_incident)}{incident.establishments?.commercial_name ? ` · ${incident.establishments.commercial_name}` : ""}{incident.recipient_name ? ` · Para: ${incident.recipient_name}` : ""}</p></div><p className="text-sm">{incident.description || incident.observations || "Sin detalle"}</p></div>)}</CardContent></Card></TabsContent>
        <TabsContent value="visits"><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Agenda de visitas</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Nueva visita</Button></CardHeader><CardContent>{visits.map((item) => <div key={item.id} className="flex justify-between border-b py-3"><div><p className="font-medium">{item.establishments?.commercial_name}</p><p className="text-xs text-muted-foreground">{item.scheduled_date} · {item.responsible_name || "Sin responsable"}</p></div><p className="text-sm">{item.status}</p></div>)}</CardContent></Card></TabsContent>
      </Tabs>
    </div>
  );
}
