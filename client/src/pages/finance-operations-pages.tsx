import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BankAccountField } from "@/components/bank-account-field";
import { ArrowUpRight, Pencil, Plus, Search, Trash2 } from "lucide-react";

const currency = (value: number | string | null | undefined) =>
  new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" }).format(Number(value || 0));
const today = () => new Date().toISOString().slice(0, 10);
const paymentMethods = ["cash", "transfer", "card", "other"] as const;
const methodLabels: Record<string, string> = { cash: "Efectivo", transfer: "Transferencia", card: "Tarjeta", other: "Otro" };

type PurchaseType = "materials" | "indirects" | "utensils";
type PurchaseItemDraft = { item_type: PurchaseType; item_id: string; quantity: string; total_cost: string };
type PaymentMethod = typeof paymentMethods[number];
type PendingPurchasePayment = { id: string; method: PaymentMethod; accountId: string };
type Supplier = {
  id: string;
  name: string;
  rtn: string | null;
  phone: string | null;
  email: string | null;
  location: string | null;
  website: string | null;
  bank_account_numbers: string | null;
};
type SupplierForm = { name: string; rtn: string; phone: string; email: string; location: string; website: string; bank_account_numbers: string };
const emptySupplier = (): SupplierForm => ({ name: "", rtn: "", phone: "", email: "", location: "", website: "", bank_account_numbers: "" });
const newPurchaseItem = (): PurchaseItemDraft => ({ item_type: "materials", item_id: "", quantity: "", total_cost: "" });

function supplierWebsiteUrl(value: string | null | undefined) {
  if (!value?.trim()) return null;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withProtocol);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

export function SuppliersPage() {
  const { toast } = useToast();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [selected, setSelected] = useState<Supplier | null>(null);
  const [form, setForm] = useState<SupplierForm>(emptySupplier());

  const load = async () => {
    setLoading(true);
    const [supplierResult, purchaseResult] = await Promise.all([
      supabase.from("suppliers").select("id,name,rtn,phone,email,location,website,bank_account_numbers").order("name"),
      supabase.from("purchases").select("id,supplier_id,purchase_number,supplier_invoice_number,notes,supplier_name,purchase_date,total,payment_status,purchase_items(item_name,quantity,unit_label,line_total)").order("purchase_date", { ascending: false }).limit(1000),
    ]);
    const error = supplierResult.error || purchaseResult.error;
    if (error) toast({ title: "No se pudieron cargar proveedores", description: error.message, variant: "destructive" });
    else {
      setSuppliers((supplierResult.data || []) as Supplier[]);
      setPurchases(purchaseResult.data || []);
    }
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const begin = (supplier?: Supplier) => {
    setEditing(supplier || null);
    setForm(supplier ? {
      name: supplier.name,
      rtn: supplier.rtn || "",
      phone: supplier.phone || "",
      email: supplier.email || "",
      location: supplier.location || "",
      website: supplier.website || "",
      bank_account_numbers: supplier.bank_account_numbers || "",
    } : emptySupplier());
    setDialogOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      toast({ title: "El nombre o razón social es obligatorio", variant: "destructive" });
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      rtn: form.rtn.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      location: form.location.trim() || null,
      website: form.website.trim() || null,
      bank_account_numbers: form.bank_account_numbers.trim() || null,
    };
    const result = editing
      ? await supabase.from("suppliers").update(payload).eq("id", editing.id)
      : await supabase.from("suppliers").insert(payload);
    setSaving(false);
    if (result.error) {
      toast({ title: "No se pudo guardar el proveedor", description: result.error.message, variant: "destructive" });
      return;
    }
    toast({ title: editing ? "Proveedor actualizado" : "Proveedor creado" });
    setDialogOpen(false);
    await load();
  };

  const remove = async (supplier: Supplier) => {
    if (!confirm(`¿Eliminar el proveedor "${supplier.name}"? Sus compras se conservarán en el historial.`)) return;
    const { error } = await supabase.from("suppliers").delete().eq("id", supplier.id);
    if (error) toast({ title: "No se pudo eliminar el proveedor", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Proveedor eliminado" });
      if (selected?.id === supplier.id) setSelected(null);
      await load();
    }
  };

  const visible = suppliers.filter((supplier) =>
    [supplier.name, supplier.rtn, supplier.phone, supplier.email, supplier.location, supplier.bank_account_numbers]
      .some((value) => String(value || "").toLowerCase().includes(query.trim().toLowerCase())),
  );
  const selectedPurchases = selected ? purchases.filter((purchase) => purchase.supplier_id === selected.id) : [];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Proveedores</h1><p className="mt-1 text-sm text-muted-foreground">Datos de contacto e historial de compras vinculadas.</p></div>
        <Button onClick={() => begin()}><Plus className="mr-2 h-4 w-4" />Nuevo proveedor</Button>
      </div>
      <div className="relative max-w-lg">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre, RTN, teléfono, email o ubicación..." aria-label="Buscar proveedores" />
      </div>
      {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Cargando proveedores...</p> : visible.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">{suppliers.length ? "No hay proveedores que coincidan." : "Aún no hay proveedores registrados."}</CardContent></Card>
      ) : (
        <div className="space-y-3">
          {visible.map((supplier) => {
            const count = purchases.filter((purchase) => purchase.supplier_id === supplier.id).length;
            const website = supplierWebsiteUrl(supplier.website);
            return <Card key={supplier.id}><CardContent className="flex flex-wrap items-center gap-4 p-4">
              <div className="min-w-52 flex-1">
                <h2 className="font-semibold">{supplier.name}</h2>
                <p className="text-sm text-muted-foreground">{supplier.rtn ? `RTN: ${supplier.rtn}` : "Sin RTN"}{supplier.phone ? ` · ${supplier.phone}` : ""}</p>
                {supplier.location && <p className="text-sm text-muted-foreground">{supplier.location}</p>}
                {supplier.email && <p className="text-sm text-muted-foreground">{supplier.email}</p>}
                {supplier.bank_account_numbers && <p className="text-sm text-muted-foreground">Cuentas: {supplier.bank_account_numbers}</p>}
              </div>
              <Button size="sm" variant="outline" onClick={() => setSelected(supplier)}>Compras ({count})</Button>
              {website && <Button size="sm" variant="outline" asChild><a href={website} target="_blank" rel="noopener noreferrer">Ir al sitio<ArrowUpRight className="ml-1 h-4 w-4" /></a></Button>}
              <Button size="icon" variant="ghost" aria-label={`Editar ${supplier.name}`} onClick={() => begin(supplier)}><Pencil className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label={`Eliminar ${supplier.name}`} onClick={() => void remove(supplier)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
            </CardContent></Card>;
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>{editing ? "Editar proveedor" : "Nuevo proveedor"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm sm:col-span-2">Nombre o razón social *
              <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </label>
            <label className="space-y-1.5 text-sm">RTN
              <Input value={form.rtn || ""} onChange={(event) => setForm({ ...form, rtn: event.target.value })} maxLength={14} />
            </label>
            <label className="space-y-1.5 text-sm">Teléfono
              <Input value={form.phone || ""} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
            </label>
            <label className="space-y-1.5 text-sm sm:col-span-2">Email (opcional)
              <Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="correo@proveedor.com" />
            </label>
            <label className="space-y-1.5 text-sm sm:col-span-2">Ubicación
              <Input value={form.location || ""} onChange={(event) => setForm({ ...form, location: event.target.value })} />
            </label>
            <label className="space-y-1.5 text-sm sm:col-span-2">Sitio web
              <Input value={form.website || ""} onChange={(event) => setForm({ ...form, website: event.target.value })} placeholder="https://ejemplo.com" />
            </label>
            <label className="space-y-1.5 text-sm sm:col-span-2">Números de cuenta bancaria (opcional)
              <Textarea value={form.bank_account_numbers} onChange={(event) => setForm({ ...form, bank_account_numbers: event.target.value })} placeholder="Puedes registrar más de una cuenta, separadas por línea" />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button disabled={saving} onClick={() => void save()}>{saving ? "Guardando..." : "Guardar proveedor"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>Historial de compras · {selected?.name}</DialogTitle></DialogHeader>
          {selectedPurchases.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No hay compras vinculadas a este proveedor.</p> : (
            <div className="space-y-3">
              {selectedPurchases.map((purchase) => <div key={purchase.id} className="rounded-lg border p-3">
                <div className="flex justify-between gap-3"><div><strong>{purchase.purchase_number}</strong>{purchase.supplier_invoice_number && <p className="text-sm text-muted-foreground">Factura: {purchase.supplier_invoice_number}</p>}</div><strong>{currency(purchase.total)}</strong></div>
                <p className="text-sm text-muted-foreground">{purchase.purchase_date} · {purchase.payment_status === "paid" ? "Pagada" : "Pendiente"}</p>
                {purchase.notes && <p className="mt-2 text-sm"><strong>Nota:</strong> {purchase.notes}</p>}
                {(purchase.purchase_items || []).map((item: any) => <p key={item.item_name} className="mt-1 flex justify-between gap-3 text-sm"><span>{item.item_name} × {item.quantity} {item.unit_label}</span><span>{currency(item.line_total)}</span></p>)}
              </div>)}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function PurchasesPage() {
  const { toast } = useToast();
  const [purchases, setPurchases] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [indirects, setIndirects] = useState<any[]>([]);
  const [utensils, setUtensils] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [open, setOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [supplier, setSupplier] = useState("");
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState("");
  const [purchaseNotes, setPurchaseNotes] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(today());
  const [paymentStatus, setPaymentStatus] = useState("paid");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [paymentAccountId, setPaymentAccountId] = useState("");
  const [lines, setLines] = useState<PurchaseItemDraft[]>([newPurchaseItem()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [expenseForm, setExpenseForm] = useState({ description: "", category: "", amount: "", expense_date: today(), payment_status: "paid", payment_method: "cash", financial_account_id: "" });
  const [savingExpense, setSavingExpense] = useState(false);
  const [pendingPayment, setPendingPayment] = useState<PendingPurchasePayment | null>(null);

  const load = async () => {
    setLoading(true);
    const [purchaseResult, materialResult, indirectResult, utensilResult, suppliersResult] = await Promise.all([
      supabase.from("purchases").select("*,purchase_items(*)").order("purchase_date", { ascending: false }).limit(200),
      supabase.from("materials").select("id,name,unit,unit_cost").order("name"),
      supabase.from("indirects").select("id,name,measure_unit,unit_cost").order("name"),
      supabase.from("utensils").select("id,name,useful_life,cost").order("name"),
      supabase.from("suppliers").select("id,name,rtn,phone,email,location,website,bank_account_numbers").order("name"),
    ]);
    const error = purchaseResult.error || materialResult.error || indirectResult.error || utensilResult.error || suppliersResult.error;
    if (error) toast({ title: "No se pudieron cargar las compras", description: error.message, variant: "destructive" });
    else {
      setPurchases(purchaseResult.data || []);
      setMaterials(materialResult.data || []);
      setIndirects(indirectResult.data || []);
      setUtensils(utensilResult.data || []);
      setSuppliers((suppliersResult.data || []) as Supplier[]);
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const getOptions = (type: PurchaseType) => type === "materials" ? materials : type === "indirects" ? indirects : utensils;
  const itemName = (line: PurchaseItemDraft) => getOptions(line.item_type).find((item) => item.id === line.item_id)?.name;
  const lineTotal = (line: PurchaseItemDraft) => Number(line.total_cost || 0);
  const unitCost = (line: PurchaseItemDraft) => {
    const quantity = Number(line.quantity);
    return quantity > 0 ? lineTotal(line) / quantity : 0;
  };
  const unitCostDisplay = (value: number) => new Intl.NumberFormat("es-HN", {
    style: "currency",
    currency: "HNL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(value);
  const total = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const unitFor = (line: PurchaseItemDraft) => {
    const item = getOptions(line.item_type).find((candidate) => candidate.id === line.item_id);
    return line.item_type === "utensils" ? "uso" : item?.unit || item?.measure_unit || "unidad";
  };

  const save = async () => {
    if (!supplierInvoiceNumber.trim()) {
      toast({ title: "Ingresa el número de factura del proveedor", variant: "destructive" });
      return;
    }
    if (["transfer", "card"].includes(paymentMethod) && !paymentAccountId) {
      toast({ title: "Selecciona la cuenta bancaria que recibirá o pagará el dinero", variant: "destructive" });
      return;
    }
    if (!lines.length || lines.some((line) =>
      !line.item_id ||
      !Number.isFinite(Number(line.quantity)) ||
      Number(line.quantity) <= 0 ||
      !line.total_cost.trim() ||
      !Number.isFinite(Number(line.total_cost)) ||
      Number(line.total_cost) < 0
    )) {
      toast({ title: "Completa artículo, cantidad y valor total de cada línea", variant: "destructive" });
      return;
    }
    setSaving(true);
    const items = lines.map((line) => ({
      item_type: line.item_type,
      material_id: line.item_type === "materials" ? line.item_id : null,
      indirect_id: line.item_type === "indirects" ? line.item_id : null,
      utensil_id: line.item_type === "utensils" ? line.item_id : null,
      quantity: Number(line.quantity),
      unit_cost: unitCost(line),
    }));
    const selectedSupplier = suppliers.find((item) => item.id === supplierId);
    const supplierName = selectedSupplier?.name || supplier.trim() || "Proveedor general";
    const { data: purchase, error } = await supabase.rpc("record_purchase", {
      p_supplier_name: supplierName,
      p_purchase_date: purchaseDate,
      p_payment_status: paymentStatus,
      p_payment_method: paymentMethod,
      p_items: items,
    });
    setSaving(false);
    if (error) {
      toast({ title: "No se pudo registrar la compra", description: error.message, variant: "destructive" });
      return;
    }
    if (purchase?.id) {
      const { error: supplierError } = await supabase.from("purchases")
        .update({
          supplier_id: selectedSupplier?.id || null,
          supplier_invoice_number: supplierInvoiceNumber.trim() || null,
          notes: purchaseNotes.trim() || null,
        })
        .eq("id", purchase.id);
      if (supplierError) {
        toast({ title: "Compra guardada, pero no se guardaron sus datos adicionales", description: supplierError.message, variant: "destructive" });
        setOpen(false);
        setSupplier("");
        setSupplierId("");
        setSupplierInvoiceNumber("");
        setPurchaseNotes("");
        setPaymentAccountId("");
        setLines([newPurchaseItem()]);
        await load();
        return;
      }
      if (["transfer", "card"].includes(paymentMethod)) {
        const { error: accountError } = await supabase.from("purchases")
          .update({ financial_account_id: paymentAccountId })
          .eq("id", purchase.id);
        if (accountError) {
          toast({ title: "Compra guardada, pero no se asignó la cuenta bancaria", description: `${accountError.message} Asígnala desde el libro diario.`, variant: "destructive" });
          setOpen(false);
          setSupplier("");
          setSupplierId("");
          setSupplierInvoiceNumber("");
          setPurchaseNotes("");
          setPaymentAccountId("");
          setLines([newPurchaseItem()]);
          await load();
          return;
        }
      }
    }
    toast({ title: "Compra registrada; costos e inventarios actualizados", description: currency(total) });
    setOpen(false); setSupplier(""); setSupplierId(""); setSupplierInvoiceNumber(""); setPurchaseNotes(""); setPurchaseDate(today()); setPaymentStatus("paid"); setPaymentMethod("cash"); setPaymentAccountId(""); setLines([newPurchaseItem()]);
    await load();
  };

  const saveOtherPurchase = async () => {
    if (!expenseForm.description.trim() || !expenseForm.category.trim() || Number(expenseForm.amount) <= 0 || !expenseForm.expense_date ||
        (["transfer", "card"].includes(expenseForm.payment_method) && !expenseForm.financial_account_id)) {
      toast({ title: "Completa concepto, categoría, monto y fecha válidos", variant: "destructive" });
      return;
    }
    setSavingExpense(true);
    const { data: expense, error } = await supabase.rpc("record_expense", {
      p_description: expenseForm.description.trim(),
      p_category: expenseForm.category.trim(),
      p_amount: Number(expenseForm.amount),
      p_expense_date: expenseForm.expense_date,
      p_payment_status: expenseForm.payment_status,
      p_payment_method: expenseForm.payment_method,
    });
    setSavingExpense(false);
    if (error) {
      toast({ title: "No se pudo registrar la otra compra como gasto", description: error.message, variant: "destructive" });
      return;
    }
    if (expense?.id) {
      const { error: accountError } = await supabase.from("expenses")
        .update({ financial_account_id: ["transfer", "card"].includes(expenseForm.payment_method) ? expenseForm.financial_account_id : null })
        .eq("id", expense.id);
      if (accountError) {
        toast({ title: "Gasto guardado, pero no se asignó la cuenta bancaria", description: `${accountError.message} Asígnala desde el libro diario si ya está pagado, o al marcarlo como pagado.`, variant: "destructive" });
        setExpenseOpen(false);
        setExpenseForm({ description: "", category: "", amount: "", expense_date: today(), payment_status: "paid", payment_method: "cash", financial_account_id: "" });
        await load();
        return;
      }
    }
    toast({ title: "Otra compra registrada como gasto" });
    setExpenseForm({ description: "", category: "", amount: "", expense_date: today(), payment_status: "paid", payment_method: "cash", financial_account_id: "" });
    setExpenseOpen(false);
  };

  const markPaid = async () => {
    if (!pendingPayment) return;
    if (["transfer", "card"].includes(pendingPayment.method) && !pendingPayment.accountId) {
      toast({ title: "Selecciona la cuenta bancaria para este pago", variant: "destructive" });
      return;
    }
    setWorkingId(pendingPayment.id);
    const { error } = await supabase.rpc("mark_purchase_paid", {
      p_purchase_id: pendingPayment.id,
      p_payment_method: pendingPayment.method,
    });
    if (error) {
      setWorkingId(null);
      toast({ title: "No se pudo marcar la compra como pagada", description: error.message, variant: "destructive" });
      return;
    }
    const { error: accountError } = await supabase.from("purchases")
      .update({ financial_account_id: ["transfer", "card"].includes(pendingPayment.method) ? pendingPayment.accountId : null })
      .eq("id", pendingPayment.id);
    setWorkingId(null);
    if (accountError) {
      toast({ title: "Pago registrado, pero no se asignó la cuenta bancaria", description: accountError.message, variant: "destructive" });
      setPendingPayment(null);
      await load();
      return;
    }
    toast({ title: "Compra marcada como pagada" });
    setPendingPayment(null);
    await load();
  };

  const remove = async (purchase: any) => {
    if (!confirm(`¿Eliminar la compra ${purchase.purchase_number}? Esto revierte sus unidades si aún no fueron consumidas.`)) return;
    setWorkingId(purchase.id);
    const { error } = await supabase.rpc("update_purchase", {
      p_purchase_id: purchase.id,
      p_supplier_name: purchase.supplier_name,
      p_purchase_date: purchase.purchase_date,
      p_payment_status: purchase.payment_status,
      p_payment_method: purchase.payment_method,
      p_items: [],
      p_delete: true,
    });
    setWorkingId(null);
    if (error) toast({ title: "No se pudo eliminar la compra", description: error.message, variant: "destructive" });
    else { toast({ title: "Compra eliminada e inventario revertido" }); await load(); }
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-bold">Compras</h1><p className="mt-1 text-sm text-muted-foreground">Registra materia prima, insumos y usos de utensilios. Las otras compras se registran como gastos operativos.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setExpenseOpen(true)}>Otra compra (gasto)</Button><Button onClick={() => setOpen(true)}>Registrar compra</Button></div></div>
      <Card><CardHeader><CardTitle>Historial de compras</CardTitle></CardHeader><CardContent className="space-y-3">
        {loading ? <p className="text-sm text-muted-foreground">Cargando compras...</p> : purchases.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay compras registradas.</p> : purchases.map((purchase) => (
          <div key={purchase.id} className="rounded-lg border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{purchase.purchase_number} · {suppliers.find((item) => item.id === purchase.supplier_id)?.name || purchase.supplier_name}</p>
                {purchase.supplier_invoice_number && <p className="text-sm text-muted-foreground">Factura del proveedor: {purchase.supplier_invoice_number}</p>}
                <p className="text-sm text-muted-foreground">{purchase.purchase_date} · {methodLabels[purchase.payment_method] || purchase.payment_method}</p>
              </div>
              <div className="text-right"><p className="font-bold">{currency(purchase.total)}</p><p className={`text-xs ${purchase.payment_status === "paid" ? "text-green-700" : "text-amber-700"}`}>{purchase.payment_status === "paid" ? "Pagada" : "Pendiente"}</p></div>
            </div>
            {purchase.notes && <p className="mb-3 text-sm text-muted-foreground"><strong>Nota:</strong> {purchase.notes}</p>}
            <div className="my-3 space-y-1 border-y py-3">{(purchase.purchase_items || []).map((item: any) => <p key={item.id} className="flex justify-between gap-3 text-sm"><span>{item.item_name} · {item.quantity} {item.unit_label} × {currency(item.unit_cost)}</span><strong>{currency(item.line_total)}</strong></p>)}</div>
            <div className="flex justify-end gap-2">
              {purchase.payment_status === "pending" && <Button size="sm" variant="secondary" disabled={workingId === purchase.id} onClick={() => setPendingPayment({ id: purchase.id, method: "cash", accountId: "" })}>Marcar pagada</Button>}
              <Button size="sm" variant="destructive" disabled={workingId === purchase.id} onClick={() => remove(purchase)}>Eliminar</Button>
            </div>
          </div>
        ))}
      </CardContent></Card>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[92vh] w-[96vw] overflow-y-auto sm:max-w-5xl">
        <DialogHeader><DialogTitle>Registrar compra</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">Proveedor registrado
            <Select value={supplierId || "none"} onValueChange={(value) => { setSupplierId(value === "none" ? "" : value); setSupplier(""); }}>
              <SelectTrigger><SelectValue placeholder="Selecciona proveedor" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Proveedor general / otro</SelectItem>
                {suppliers.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}{item.rtn ? ` · RTN ${item.rtn}` : ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          {!supplierId && <label className="space-y-1.5 text-sm">Nombre del proveedor (opcional)
            <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Proveedor general" />
          </label>}
          {supplierId && <p className="self-end text-sm text-muted-foreground">{suppliers.find((item) => item.id === supplierId)?.rtn ? `RTN: ${suppliers.find((item) => item.id === supplierId)?.rtn}` : "Proveedor guardado"}</p>}
          <label className="space-y-1.5 text-sm">Número de factura *
            <Input value={supplierInvoiceNumber} onChange={(event) => setSupplierInvoiceNumber(event.target.value)} placeholder="Número de factura del proveedor" />
          </label>
          <label className="space-y-1.5 text-sm">Fecha<Input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} /></label>
          <label className="space-y-1.5 text-sm">Estado de pago<Select value={paymentStatus} onValueChange={setPaymentStatus}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="paid">Pagada</SelectItem><SelectItem value="pending">Pendiente</SelectItem></SelectContent></Select></label>
          <label className="space-y-1.5 text-sm">Forma de pago<Select value={paymentMethod} onValueChange={(method) => { setPaymentMethod(method); if (!["transfer", "card"].includes(method)) setPaymentAccountId(""); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{paymentMethods.map((method) => <SelectItem key={method} value={method}>{methodLabels[method]}</SelectItem>)}</SelectContent></Select></label>
          {["transfer", "card"].includes(paymentMethod) && <BankAccountField value={paymentAccountId} onChange={setPaymentAccountId} />}
        </div>
        <label className="block space-y-1.5 text-sm">Comentario o nota adicional (opcional)
          <Textarea value={purchaseNotes} onChange={(event) => setPurchaseNotes(event.target.value)} placeholder="Información adicional sobre esta compra" />
        </label>
        <div className="space-y-3">
          <div className="flex items-center justify-between"><h3 className="font-semibold">Artículos</h3><Button size="sm" variant="outline" onClick={() => setLines([...lines, newPurchaseItem()])}>Agregar línea</Button></div>
          {lines.map((line, index) => (
            <div key={index} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[145px_1fr_115px_140px_160px_auto]">
              <Select value={line.item_type} onValueChange={(value) => setLines(lines.map((item, i) => i === index ? { ...newPurchaseItem(), item_type: value as PurchaseType } : item))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="materials">Materia prima</SelectItem><SelectItem value="indirects">Insumo indirecto</SelectItem><SelectItem value="utensils">Utensilio</SelectItem></SelectContent></Select>
              <Select value={line.item_id} onValueChange={(value) => setLines(lines.map((item, i) => i === index ? { ...item, item_id: value } : item))}><SelectTrigger><SelectValue placeholder="Selecciona artículo" /></SelectTrigger><SelectContent>{getOptions(line.item_type).map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
              <label className="space-y-1.5 text-xs text-muted-foreground">Cantidad ({unitFor(line)})<Input type="number" min="0.001" step="0.001" value={line.quantity} onChange={(e) => setLines(lines.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))} /></label>
              <label className="space-y-1.5 text-xs text-muted-foreground">Valor total<Input type="number" min="0" step="0.01" value={line.total_cost} onChange={(e) => setLines(lines.map((item, i) => i === index ? { ...item, total_cost: e.target.value } : item))} /></label>
              <div className="space-y-1.5 text-xs text-muted-foreground"><span className="block">Costo por {unitFor(line)}</span><div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm font-medium text-foreground">{line.quantity && Number(line.quantity) > 0 && line.total_cost ? unitCostDisplay(unitCost(line)) : "—"}</div></div>
              <Button size="sm" variant="ghost" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, i) => i !== index))}>Quitar</Button>
              <p className="text-right text-xs text-muted-foreground sm:col-span-6">Importe: {currency(lineTotal(line))} {itemName(line) ? `· ${itemName(line)}` : ""}</p>
            </div>
          ))}
          <div className="flex justify-between border-t pt-3 font-bold"><span>Total de compra</span><span>{currency(total)}</span></div>
        </div>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={saving} onClick={save}>{saving ? "Actualizando costos..." : "Guardar compra"}</Button></div>
      </DialogContent></Dialog>
      <Dialog open={Boolean(pendingPayment)} onOpenChange={(open) => { if (!open) setPendingPayment(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar pago de compra</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1.5 text-sm">Forma de pago
              <Select value={pendingPayment?.method || "cash"} onValueChange={(method: PaymentMethod) => setPendingPayment((current) => current ? {
                ...current,
                method,
                accountId: ["transfer", "card"].includes(method) ? current.accountId : "",
              } : current)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{paymentMethods.map((method) => <SelectItem key={method} value={method}>{methodLabels[method]}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            {pendingPayment && ["transfer", "card"].includes(pendingPayment.method) && <BankAccountField
              value={pendingPayment.accountId}
              onChange={(accountId) => setPendingPayment((current) => current ? { ...current, accountId } : current)}
            />}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPendingPayment(null)}>Cancelar</Button>
              <Button disabled={Boolean(workingId)} onClick={() => void markPaid()}>{workingId ? "Guardando..." : "Confirmar pago"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={expenseOpen} onOpenChange={setExpenseOpen}><DialogContent>
        <DialogHeader><DialogTitle>Registrar otra compra como gasto</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1.5 text-sm">Concepto<Input value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} /></label>
          <label className="block space-y-1.5 text-sm">Categoría<Input value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })} placeholder="Ej. Empaque, transporte, servicios" /></label>
          <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1.5 text-sm">Monto<Input type="number" min="0.01" step="0.01" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} /></label><label className="space-y-1.5 text-sm">Fecha<Input type="date" value={expenseForm.expense_date} onChange={(e) => setExpenseForm({ ...expenseForm, expense_date: e.target.value })} /></label></div>
          <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1.5 text-sm">Estado de pago<Select value={expenseForm.payment_status} onValueChange={(payment_status) => setExpenseForm({ ...expenseForm, payment_status })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="paid">Pagado</SelectItem><SelectItem value="pending">Pendiente</SelectItem></SelectContent></Select></label><label className="space-y-1.5 text-sm">Forma de pago<Select value={expenseForm.payment_method} onValueChange={(payment_method) => setExpenseForm({ ...expenseForm, payment_method, financial_account_id: ["transfer", "card"].includes(payment_method) ? expenseForm.financial_account_id : "" })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{paymentMethods.map((method) => <SelectItem key={method} value={method}>{methodLabels[method]}</SelectItem>)}</SelectContent></Select></label></div>
          {["transfer", "card"].includes(expenseForm.payment_method) && <BankAccountField value={expenseForm.financial_account_id} onChange={(financial_account_id) => setExpenseForm({ ...expenseForm, financial_account_id })} />}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setExpenseOpen(false)}>Cancelar</Button><Button disabled={savingExpense} onClick={saveOtherPurchase}>{savingExpense ? "Guardando..." : "Guardar gasto"}</Button></div>
        </div>
      </DialogContent></Dialog>
    </div>
  );
}

export function LoansPage() {
  const { toast } = useToast();
  const [loans, setLoans] = useState<any[]>([]);
  const [repayments, setRepayments] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<{ code: string; name: string; account_type: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [repayOpen, setRepayOpen] = useState(false);
  const [selectedLoan, setSelectedLoan] = useState<any>(null);
  const [description, setDescription] = useState("");
  const [principal, setPrincipal] = useState("");
  const [loanDate, setLoanDate] = useState(today());
  const [loanAccountId, setLoanAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(today());
  const [repaymentAccountId, setRepaymentAccountId] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const [loanResult, repaymentResult, accountResult] = await Promise.all([
      supabase.from("business_loans").select("*").order("loan_date", { ascending: false }),
      supabase.from("business_loan_repayments").select("*").order("payment_date", { ascending: false }),
      supabase.from("financial_accounts").select("code,name,account_type")
        .in("account_type", ["cash", "bank"]).eq("active", true).order("account_type").order("name"),
    ]);
    const error = loanResult.error || repaymentResult.error || accountResult.error;
    if (error) toast({ title: "No se pudieron cargar los préstamos", description: error.message, variant: "destructive" });
    else {
      setLoans(loanResult.data || []);
      setRepayments(repaymentResult.data || []);
      setAccounts(accountResult.data || []);
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const loanRows = useMemo(() => loans.map((loan) => {
    const loanRepayments = repayments.filter((item) => item.business_loan_id === loan.id);
    const repaid = loanRepayments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    return { ...loan, loanRepayments, repaid, outstanding: Math.max(Number(loan.principal || 0) - repaid, 0) };
  }), [loans, repayments]);
  const totalOutstanding = loanRows.reduce((sum, loan) => sum + loan.outstanding, 0);

  const createLoan = async () => {
    if (!description.trim() || !Number.isFinite(Number(principal)) || Number(principal) <= 0 || !loanDate || !loanAccountId) {
      toast({ title: "Completa concepto, principal, fecha y cuenta de origen", variant: "destructive" });
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("business_loans").insert({
      description: description.trim(),
      principal: Number(principal),
      loan_date: loanDate,
      financial_account_id: loanAccountId,
    });
    setSaving(false);
    if (error) toast({ title: "No se pudo registrar el préstamo", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Préstamo registrado; se descontó de la cuenta seleccionada" });
      setCreateOpen(false);
      setDescription("");
      setPrincipal("");
      setLoanDate(today());
      setLoanAccountId("");
      await load();
    }
  };

  const openRepayment = (loan: any) => {
    setSelectedLoan(loan);
    setAmount("");
    setPaymentDate(today());
    setRepaymentAccountId("");
    setRepayOpen(true);
  };

  const repay = async () => {
    if (!selectedLoan || !Number.isFinite(Number(amount)) || Number(amount) <= 0 || !paymentDate || !repaymentAccountId) {
      toast({ title: "Ingresa un monto, fecha y cuenta donde se recibió el abono", variant: "destructive" });
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc("repay_business_loan", {
      p_business_loan_id: selectedLoan.id,
      p_amount: Number(amount),
      p_payment_date: paymentDate,
      p_financial_account_id: repaymentAccountId,
    });
    setSaving(false);
    if (error) toast({ title: "No se pudo registrar el abono", description: error.message, variant: "destructive" });
    else { toast({ title: "Abono registrado en la cuenta seleccionada" }); setRepayOpen(false); await load(); }
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-bold">Prestado</h1><p className="mt-1 text-sm text-muted-foreground">Control de dinero tomado del negocio y devoluciones parciales.</p></div><Button onClick={() => setCreateOpen(true)}>Registrar préstamo</Button></div>
      <Card><CardContent className="pt-6"><p className="text-sm text-muted-foreground">Total pendiente por cobrar</p><p className="text-2xl font-bold">{currency(totalOutstanding)}</p></CardContent></Card>
      <Card><CardHeader><CardTitle>Préstamos y devoluciones</CardTitle></CardHeader><CardContent className="space-y-3">
        {loading ? <p className="text-sm text-muted-foreground">Cargando préstamos...</p> : loanRows.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No hay préstamos registrados.</p> : loanRows.map((loan) => (
          <div key={loan.id} className="rounded-lg border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{loan.description}</p><p className="text-sm text-muted-foreground">Tomado: {loan.loan_date} · Principal: {currency(loan.principal)}</p><p className="text-sm text-muted-foreground">Cuenta de origen: {accounts.find((account) => account.code === loan.financial_account_id)?.name || "Sin cuenta asignada"}</p></div><div className="text-right"><p className="text-xs text-muted-foreground">Pendiente</p><p className="text-lg font-bold">{currency(loan.outstanding)}</p></div></div>
            {loan.loanRepayments.length > 0 && <div className="mt-3 space-y-1 border-t pt-3">{loan.loanRepayments.map((item: any) => <p key={item.id} className="flex justify-between gap-3 text-sm text-muted-foreground"><span>Abono · {item.payment_date} · {accounts.find((account) => account.code === item.financial_account_id)?.name || "Sin cuenta asignada"}</span><span>{currency(item.amount)}</span></p>)}</div>}
            {loan.outstanding > 0 && <div className="mt-3 flex justify-end"><Button size="sm" variant="outline" onClick={() => openRepayment(loan)}>Registrar devolución</Button></div>}
          </div>
        ))}
      </CardContent></Card>
      <Dialog open={createOpen} onOpenChange={setCreateOpen}><DialogContent>
        <DialogHeader><DialogTitle>Registrar dinero tomado</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1.5 text-sm">Concepto<Input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <label className="block space-y-1.5 text-sm">Principal<Input type="number" min="0.01" step="0.01" value={principal} onChange={(e) => setPrincipal(e.target.value)} /></label>
          <label className="block space-y-1.5 text-sm">Fecha<Input type="date" value={loanDate} onChange={(e) => setLoanDate(e.target.value)} /></label>
          <label className="block space-y-1.5 text-sm">Cuenta de origen (efectivo o banco)
            <Select value={loanAccountId || undefined} onValueChange={setLoanAccountId}>
              <SelectTrigger><SelectValue placeholder="Selecciona dónde salió el dinero" /></SelectTrigger>
              <SelectContent>{accounts.map((account) => <SelectItem key={account.code} value={account.code}>{account.name}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          {accounts.length === 0 && <p className="text-xs text-destructive">No hay cuentas activas. Registra una en Caja y bancos.</p>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button><Button disabled={saving || accounts.length === 0} onClick={createLoan}>{saving ? "Guardando..." : "Registrar préstamo"}</Button></div>
        </div>
      </DialogContent></Dialog>
      <Dialog open={repayOpen} onOpenChange={setRepayOpen}><DialogContent>
        <DialogHeader><DialogTitle>Registrar devolución</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Saldo pendiente: {currency(selectedLoan?.outstanding)}</p>
        <div className="space-y-3">
          <label className="block space-y-1.5 text-sm">Monto devuelto<Input type="number" min="0.01" max={selectedLoan?.outstanding} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="block space-y-1.5 text-sm">Fecha<Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} /></label>
          <label className="block space-y-1.5 text-sm">Cuenta donde se recibió el abono
            <Select value={repaymentAccountId || undefined} onValueChange={setRepaymentAccountId}>
              <SelectTrigger><SelectValue placeholder="Selecciona efectivo o banco" /></SelectTrigger>
              <SelectContent>{accounts.map((account) => <SelectItem key={account.code} value={account.code}>{account.name}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          {accounts.length === 0 && <p className="text-xs text-destructive">No hay cuentas activas. Registra una en Caja y bancos.</p>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setRepayOpen(false)}>Cancelar</Button><Button disabled={saving || accounts.length === 0} onClick={repay}>{saving ? "Guardando..." : "Registrar abono"}</Button></div>
        </div>
      </DialogContent></Dialog>
    </div>
  );
}

type ExpenseForm = {
  description: string;
  category: string;
  amount: string;
  expense_date: string;
  payment_status: string;
  payment_method: string;
  financial_account_id: string;
};
const emptyExpense = (): ExpenseForm => ({
  description: "",
  category: "",
  amount: "",
  expense_date: today(),
  payment_status: "paid",
  payment_method: "cash",
  financial_account_id: "",
});

export function ExpensesPage() {
  const { toast } = useToast();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<ExpenseForm>(emptyExpense());
  const [saving, setSaving] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [pendingPayment, setPendingPayment] = useState<PendingPurchasePayment | null>(null);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.from("expenses").select("*").order("expense_date", { ascending: false });
    if (error) toast({ title: "No se pudieron cargar los gastos", description: error.message, variant: "destructive" });
    else setExpenses(data || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const begin = (expense?: any) => {
    setEditing(expense || null);
    setForm(expense ? {
      description: expense.description,
      category: expense.category,
      amount: String(expense.amount),
      expense_date: expense.expense_date,
      payment_status: expense.payment_status,
      payment_method: expense.payment_method,
      financial_account_id: expense.financial_account_id || "",
    } : emptyExpense());
    setOpen(true);
  };

  const save = async () => {
    if (!form.description.trim() || !form.category.trim() || Number(form.amount) <= 0 || !form.expense_date ||
        (["transfer", "card"].includes(form.payment_method) && !form.financial_account_id)) {
      toast({ title: "Completa descripción, categoría, monto y fecha válidos", variant: "destructive" });
      return;
    }
    setSaving(true);
    if (editing) {
      const { error } = await supabase.from("expenses").update({
        description: form.description.trim(),
        category: form.category.trim(),
        amount: Number(form.amount),
        expense_date: form.expense_date,
        payment_status: form.payment_status,
        payment_method: form.payment_method,
        financial_account_id: ["transfer", "card"].includes(form.payment_method) ? form.financial_account_id : null,
        paid_at: form.payment_status === "paid" ? editing.paid_at || new Date().toISOString() : null,
      }).eq("id", editing.id);
      setSaving(false);
      if (error) {
        toast({ title: "No se pudo actualizar el gasto", description: error.message, variant: "destructive" });
        return;
      }
    } else {
      const { data: expense, error } = await supabase.rpc("record_expense", {
        p_description: form.description.trim(),
        p_category: form.category.trim(),
        p_amount: Number(form.amount),
        p_expense_date: form.expense_date,
        p_payment_status: form.payment_status,
        p_payment_method: form.payment_method,
      });
      setSaving(false);
      if (error) {
        toast({ title: "No se pudo registrar el gasto", description: error.message, variant: "destructive" });
        return;
      }
      if (expense?.id) {
        const { error: accountError } = await supabase.from("expenses")
          .update({ financial_account_id: form.financial_account_id || null })
          .eq("id", expense.id);
        if (accountError) {
            toast({ title: "Gasto guardado, pero no se asignó la cuenta bancaria", description: `${accountError.message} Corrígela editando el gasto.`, variant: "destructive" });
            setEditing(expense);
            setOpen(true);
          await load();
          return;
        }
      }
    }
    toast({ title: editing ? "Gasto actualizado" : "Gasto registrado" });
    setOpen(false);
    await load();
  };

  const markPaid = async () => {
    if (!pendingPayment) return;
    if (["transfer", "card"].includes(pendingPayment.method) && !pendingPayment.accountId) {
      toast({ title: "Selecciona la cuenta bancaria para este pago", variant: "destructive" });
      return;
    }
    setWorkingId(pendingPayment.id);
    const { error } = await supabase.rpc("mark_expense_paid", {
      p_expense_id: pendingPayment.id,
      p_payment_method: pendingPayment.method,
    });
    if (error) {
      setWorkingId(null);
      toast({ title: "No se pudo marcar el gasto como pagado", description: error.message, variant: "destructive" });
      return;
    }
    const { error: accountError } = await supabase.from("expenses")
      .update({ financial_account_id: ["transfer", "card"].includes(pendingPayment.method) ? pendingPayment.accountId : null })
      .eq("id", pendingPayment.id);
    setWorkingId(null);
    if (accountError) {
      toast({ title: "Pago registrado, pero no se asignó la cuenta bancaria", description: accountError.message, variant: "destructive" });
      setPendingPayment(null);
      await load();
      return;
    }
    toast({ title: "Gasto marcado como pagado" });
    setPendingPayment(null);
    await load();
  };

  const remove = async (expense: any) => {
    if (!confirm(`¿Eliminar el gasto "${expense.description}"?`)) return;
    const { error } = await supabase.from("expenses").delete().eq("id", expense.id);
    if (error) toast({ title: "No se pudo eliminar el gasto", description: error.message, variant: "destructive" });
    else await load();
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-bold">Gastos</h1><p className="mt-1 text-sm text-muted-foreground">Registra y administra gastos; su pago afecta caja, no convierte préstamos en gastos.</p></div><Button onClick={() => begin()}>Registrar gasto</Button></div>
      <Card><CardHeader><CardTitle>Historial de gastos</CardTitle></CardHeader><CardContent className="space-y-3">
        {loading ? <p className="text-sm text-muted-foreground">Cargando gastos...</p> : expenses.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No hay gastos registrados.</p> : expenses.map((expense) => (
          <div key={expense.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <div><p className="font-medium">{expense.description} · {expense.category}</p><p className="text-sm text-muted-foreground">{expense.expense_date} · {methodLabels[expense.payment_method] || expense.payment_method} · {expense.payment_status === "paid" ? "Pagado" : "Pendiente"}</p></div>
            <div className="flex items-center gap-2"><strong>{currency(expense.amount)}</strong>{expense.payment_status === "pending" && <Button size="sm" variant="secondary" disabled={workingId === expense.id} onClick={() => setPendingPayment({ id: expense.id, method: "cash", accountId: "" })}>Marcar pagado</Button>}<Button size="sm" variant="outline" onClick={() => begin(expense)}>Editar</Button><Button size="sm" variant="destructive" onClick={() => remove(expense)}>Eliminar</Button></div>
          </div>
        ))}
      </CardContent></Card>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent>
        <DialogHeader><DialogTitle>{editing ? "Editar gasto" : "Registrar gasto"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="space-y-1.5 text-sm">Descripción<Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <label className="space-y-1.5 text-sm">Categoría<Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm">Monto<Input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label><label className="space-y-1.5 text-sm">Fecha<Input type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} /></label></div>
          <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm">Estado<Select value={form.payment_status} onValueChange={(payment_status) => setForm({ ...form, payment_status })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="paid">Pagado</SelectItem><SelectItem value="pending">Pendiente</SelectItem></SelectContent></Select></label><label className="space-y-1.5 text-sm">Forma de pago<Select value={form.payment_method} onValueChange={(payment_method) => setForm({ ...form, payment_method, financial_account_id: ["transfer", "card"].includes(payment_method) ? form.financial_account_id : "" })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{paymentMethods.map((method) => <SelectItem key={method} value={method}>{methodLabels[method]}</SelectItem>)}</SelectContent></Select></label></div>
          {["transfer", "card"].includes(form.payment_method) && <BankAccountField value={form.financial_account_id} onChange={(financial_account_id) => setForm({ ...form, financial_account_id })} />}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={saving} onClick={save}>{saving ? "Guardando..." : "Guardar gasto"}</Button></div>
        </div>
      </DialogContent></Dialog>
      <Dialog open={Boolean(pendingPayment)} onOpenChange={(open) => { if (!open) setPendingPayment(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar pago del gasto</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1.5 text-sm">Forma de pago
              <Select value={pendingPayment?.method || "cash"} onValueChange={(method: PaymentMethod) => setPendingPayment((current) => current ? {
                ...current,
                method,
                accountId: ["transfer", "card"].includes(method) ? current.accountId : "",
              } : current)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{paymentMethods.map((method) => <SelectItem key={method} value={method}>{methodLabels[method]}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            {pendingPayment && ["transfer", "card"].includes(pendingPayment.method) && <BankAccountField
              value={pendingPayment.accountId}
              onChange={(accountId) => setPendingPayment((current) => current ? { ...current, accountId } : current)}
            />}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPendingPayment(null)}>Cancelar</Button>
              <Button disabled={Boolean(workingId)} onClick={() => void markPaid()}>{workingId ? "Guardando..." : "Confirmar pago"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
