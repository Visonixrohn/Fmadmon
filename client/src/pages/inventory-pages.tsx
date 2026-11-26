import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BatchStock, loadBatchStock } from "@/pages/operational-pages";

const currency = (value: number | string | null | undefined) =>
  new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" }).format(Number(value || 0));

type Product = { id: string; name: string; image_path: string | null };
type Material = { id: string; code: string; name: string; unit: string; initial_stock: number; purchased: number; used: number };
type Utensil = { id: string; code: string; name: string; stock: number };
type CountRow = {
  category: "soap" | "utensils" | "materials";
  id: string;
  code: string;
  name: string;
  unit: string;
  system: number;
};

const imageUrl = (path: string | null) => {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return supabase.storage.from("jabon").getPublicUrl(path).data.publicUrl;
};

export function SoapStockPage() {
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<BatchStock[]>([]);
  const [links, setLinks] = useState<any[]>([]);
  const [available, setAvailable] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [batchSearches, setBatchSearches] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    const [inventory, productsResult] = await Promise.all([
      loadBatchStock(),
      supabase.from("web_products").select("id,name,image_path").order("sort_order").order("name"),
    ]);
    if (inventory.error || productsResult.error) {
      const error = inventory.error || productsResult.error;
      toast({ title: "No se pudo cargar el stock de jabones", description: error?.message, variant: "destructive" });
    } else {
      setProducts(productsResult.data || []);
      setBatches(inventory.batches);
      setLinks(inventory.links);
      setAvailable(inventory.availableByBatch);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const productsWithLots = useMemo(() => products.map((product) => {
    const productBatches = links
      .filter((link) => link.web_product_id === product.id)
      .map((link) => batches.find((batch) => batch.id === link.batch_id))
      .filter((batch): batch is BatchStock => Boolean(batch));
    return {
      ...product,
      batches: productBatches,
      produced: productBatches.reduce((sum, batch) => sum + Number(batch.quantity || 0), 0),
      available: productBatches.reduce((sum, batch) => sum + Number(available.get(batch.id) || 0), 0),
    };
  }), [products, links, batches, available]);
  const totalAvailable = useMemo(() => {
    const linkedBatchIds = new Set<string>();
    productsWithLots.forEach((product) =>
      product.batches.forEach((batch) => linkedBatchIds.add(batch.id)),
    );
    return Array.from(linkedBatchIds).reduce(
      (sum, batchId) => sum + Number(available.get(batchId) || 0),
      0,
    );
  }, [productsWithLots, available]);

  const deleteBatch = async (batch: BatchStock) => {
    if (!confirm(`¿Eliminar el lote ${batch.code}? Los pedidos activos asociados se cancelarán; el producto web conservará los demás lotes.`)) return;
    setDeleting(batch.id);
    const { data: cancelledCount, error } = await supabase.rpc("delete_batch", { p_batch_id: batch.id });
    setDeleting(null);
    if (error) {
      toast({ title: "No se pudo eliminar el lote", description: error.message, variant: "destructive" });
      return;
    }
    toast({
      title: "Lote eliminado",
      description: `${Number(cancelledCount || 0)} pedido(s) o reserva(s) activa(s) cancelada(s).`,
    });
    await load();
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Stock de jabones</h1><p className="mt-1 text-sm text-muted-foreground">Existencias acumuladas por producto y detalle de lotes.</p></div>
        <Button variant="outline" onClick={load} disabled={loading}>Actualizar</Button>
      </div>
      {!loading && (
        <Card>
          <CardContent className="flex items-center justify-between gap-4 py-4">
            <p className="text-sm font-medium text-muted-foreground">Total de jabones disponibles</p>
            <p className="text-2xl font-bold">{totalAvailable}</p>
          </CardContent>
        </Card>
      )}
      {loading ? <p className="py-10 text-center text-muted-foreground">Cargando lotes y reservas...</p> : productsWithLots.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No hay productos web registrados.</CardContent></Card>
      ) : (
        <div className="space-y-5">
          {productsWithLots.map((product) => {
            const search = batchSearches[product.id] || "";
            const filteredBatches = product.batches.filter((batch) =>
              [batch.code, batch.batch_date, batch.quantity, available.get(batch.id), batch.unit_cost]
                .some((value) => String(value ?? "").toLowerCase().includes(search.trim().toLowerCase())),
            );
            return (
            <Card key={product.id} className="overflow-hidden">
              <CardHeader className="flex flex-row items-center gap-4">
                {product.image_path && <img src={imageUrl(product.image_path) || ""} alt="" className="h-16 w-16 rounded-md object-cover" />}
                <div className="min-w-0 flex-1"><CardTitle>{product.name}</CardTitle><p className="mt-1 text-sm text-muted-foreground">{product.batches.length} lote(s)</p></div>
                <div className="text-right"><p className="text-xs text-muted-foreground">Producidas</p><p className="font-semibold">{product.produced}</p></div>
                <div className="text-right"><p className="text-xs text-muted-foreground">Disponibles</p><p className="text-lg font-bold">{product.available}</p></div>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <Input type="search" value={search} onChange={(event) => setBatchSearches({ ...batchSearches, [product.id]: event.target.value })} placeholder={`Buscar lotes de ${product.name}...`} aria-label={`Buscar lotes de ${product.name}`} className="mb-4 max-w-sm" />
                {product.batches.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Este producto aún no tiene lotes asignados.</p> : filteredBatches.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No se encontraron lotes.</p> : (
                  <table className="w-full text-sm">
                    <thead><tr className="border-b text-left">{["Lote", "Fecha", "Unidades producidas", "Disponibles", "Costo unitario", "Acciones"].map((item) => <th key={item} className="px-2 py-3">{item}</th>)}</tr></thead>
                    <tbody>{filteredBatches.map((batch) => (
                      <tr key={batch.id} className="border-b last:border-0">
                        <td className="px-2 py-3 font-medium">{batch.code}</td><td className="px-2 py-3">{batch.batch_date}</td>
                        <td className="px-2 py-3">{batch.quantity}</td><td className="px-2 py-3">{available.get(batch.id) || 0}</td>
                        <td className="px-2 py-3">{currency(batch.unit_cost)}</td>
                        <td className="px-2 py-3"><Button size="sm" variant="destructive" disabled={deleting === batch.id} onClick={() => deleteBatch(batch)}>{deleting === batch.id ? "Eliminando..." : "Eliminar lote"}</Button></td>
                      </tr>
                    ))}</tbody>
                  </table>
                )}
              </CardContent>
            </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function InventoryTakesPage() {
  const { toast } = useToast();
  const [category, setCategory] = useState<CountRow["category"]>("soap");
  const [materials, setMaterials] = useState<Material[]>([]);
  const [utensils, setUtensils] = useState<Utensil[]>([]);
  const [batches, setBatches] = useState<BatchStock[]>([]);
  const [countedByBatch, setCountedByBatch] = useState<Map<string, number>>(new Map());
  const [takes, setTakes] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [takeOpen, setTakeOpen] = useState(false);
  const [adjustingTake, setAdjustingTake] = useState<any>(null);
  const [accessCode, setAccessCode] = useState("");
  const [adjusting, setAdjusting] = useState(false);
  const [countSearch, setCountSearch] = useState("");

  const load = async () => {
    setLoading(true);
    const [inventory, materialsResult, utensilsResult, takesResult] = await Promise.all([
      loadBatchStock(),
      supabase.from("materials").select("id,code,name,unit,initial_stock,purchased,used").order("name"),
      supabase.from("utensils").select("id,code,name,stock").order("name"),
      supabase.from("inventory_takes").select("*,inventory_take_items(*)").order("created_at", { ascending: false }).limit(50),
    ]);
    const error = inventory.error || materialsResult.error || utensilsResult.error || takesResult.error;
    if (error) {
      toast({ title: "No se pudo cargar el inventario", description: error.message, variant: "destructive" });
    } else {
      setMaterials(materialsResult.data || []);
      setUtensils(utensilsResult.data || []);
      setBatches(inventory.batches);
      setCountedByBatch(inventory.countedByBatch);
      setTakes(takesResult.data || []);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const countRows = useMemo<CountRow[]>(() => {
    if (category === "materials") return materials.map((item) => ({
      category,
      id: item.id,
      code: item.code,
      name: item.name,
      unit: item.unit,
      system: Number(item.initial_stock) + Number(item.purchased) - Number(item.used),
    }));
    if (category === "utensils") return utensils.map((item) => ({
      category,
      id: item.id,
      code: item.code,
      name: item.name,
      unit: "pza",
      system: Number(item.stock),
    }));
    return batches.map((item) => ({
      category: "soap" as const,
      id: item.id,
      code: item.code,
      name: `${item.recipe_name} · ${item.code}`,
      unit: "barras",
      system: Number(countedByBatch.get(item.id) || 0),
    }));
  }, [category, materials, utensils, batches, countedByBatch]);

  useEffect(() => {
    setCounts(Object.fromEntries(countRows.map((row) => [
      row.id,
      String(row.category === "utensils" ? Math.round(row.system) : row.system),
    ])));
  }, [countRows]);

  const saveTake = async () => {
    if (!countRows.length) {
      toast({ title: "No hay artículos de este tipo para contar", variant: "destructive" });
      return;
    }
    const items = [];
    for (const row of countRows) {
      const value = Number(counts[row.id]);
      if (!Number.isFinite(value) || value < 0 || (row.category !== "materials" && !Number.isInteger(value)) || (row.category === "materials" && Number(value.toFixed(3)) !== value)) {
        toast({ title: `Ingresa una cantidad válida para ${row.name}`, variant: "destructive" });
        return;
      }
      items.push({
        category: row.category,
        item_id: row.id,
        item_code: row.code,
        item_name: row.name,
        system_quantity: row.system,
        counted_quantity: value,
      });
    }
    setSaving(true);
    const { error } = await supabase.rpc("record_inventory_take", { p_notes: notes.trim() || null, p_items: items });
    setSaving(false);
    if (error) {
      toast({ title: "No se pudo guardar la toma", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Conteo guardado; el stock todavía no se modificó" });
    setNotes("");
    setTakeOpen(false);
    await load();
  };

  const applyTake = async () => {
    if (!adjustingTake || !accessCode) {
      toast({ title: "Ingresa el código de acceso", variant: "destructive" });
      return;
    }
    setAdjusting(true);
    const { error } = await supabase.rpc("apply_inventory_take", { p_take_id: adjustingTake.id, p_access_code: accessCode });
    setAdjusting(false);
    if (error) {
      toast({ title: "No se pudo ajustar el inventario", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Ajuste de inventario aplicado" });
    setAdjustingTake(null);
    setAccessCode("");
    await load();
  };

  const categoryName: Record<string, string> = { soap: "Jabones", utensils: "Utensilios", materials: "Materia prima" };
  const filteredCountRows = countRows.filter((row) =>
    [row.code, row.name, row.unit, row.system]
      .some((value) => String(value ?? "").toLowerCase().includes(countSearch.trim().toLowerCase())),
  );
  const openCount = (nextCategory: CountRow["category"]) => {
    setCategory(nextCategory);
    setCountSearch("");
    setNotes("");
    setTakeOpen(true);
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Tomas de inventario</h1><p className="mt-1 text-sm text-muted-foreground">Guarda primero el conteo y sus diferencias. El stock solo cambia al confirmar el ajuste con el código 8863.</p></div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => openCount("soap")} disabled={loading}>Contar jabones</Button>
          <Button variant="secondary" onClick={() => openCount("utensils")} disabled={loading}>Contar utensilios</Button>
          <Button variant="outline" onClick={() => openCount("materials")} disabled={loading}>Contar materia prima</Button>
        </div>
      </div>
      <Dialog open={takeOpen} onOpenChange={setTakeOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader><DialogTitle>Registrar conteo físico · {categoryName[category]}</DialogTitle></DialogHeader>
          <div className="space-y-4">
          <label className="block space-y-1.5 text-sm">Notas<Textarea rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observaciones del conteo (opcional)" /></label>
          {loading ? <p className="py-6 text-center text-sm text-muted-foreground">Cargando existencias...</p> : countRows.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No hay artículos para contar.</p>
          ) : (
            <>
            <Input type="search" value={countSearch} onChange={(event) => setCountSearch(event.target.value)} placeholder="Buscar artículos..." aria-label="Buscar artículos para contar" className="max-w-sm" />
            {filteredCountRows.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No se encontraron artículos.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left">{["Código", "Artículo", "Stock registrado", "Conteo físico", "Diferencia"].map((head) => <th key={head} className="px-2 py-3">{head}</th>)}</tr></thead>
                <tbody>{filteredCountRows.map((row) => {
                  const counted = Number(counts[row.id] ?? row.system);
                  return <tr key={row.id} className="border-b last:border-0">
                    <td className="px-2 py-3">{row.code}</td><td className="px-2 py-3 font-medium">{row.name}</td>
                    <td className="px-2 py-3">{row.system} {row.unit}</td>
                    <td className="w-44 px-2 py-3"><Input type="number" min="0" step={row.category === "materials" ? "0.001" : "1"} value={counts[row.id] ?? row.system} onChange={(e) => setCounts({ ...counts, [row.id]: e.target.value })} /></td>
                    <td className={`px-2 py-3 font-medium ${counted - row.system < 0 ? "text-destructive" : "text-green-700"}`}>{(counted - row.system).toFixed(row.category === "materials" ? 3 : 0)} {row.unit}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
            )}
            </>
          )}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setTakeOpen(false)}>Cancelar</Button><Button onClick={saveTake} disabled={loading || saving}>{saving ? "Guardando conteo..." : "Guardar toma sin ajustar stock"}</Button></div>
          </div>
        </DialogContent>
      </Dialog>
      <Card>
        <CardHeader><CardTitle>Historial de tomas</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {takes.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No hay tomas registradas.</p> : takes.map((take) => (
            <details key={take.id} className="rounded-lg border p-3">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
                <span className="font-medium">{new Date(take.created_at).toLocaleString("es-HN")} · {(take.inventory_take_items || []).length} artículo(s)</span>
                <span className={`text-xs font-medium ${take.adjusted_at ? "text-green-700" : "text-amber-700"}`}>{take.adjusted_at ? "Ajustado" : "Conteo pendiente de ajuste"}</span>
              </summary>
              {take.notes && <p className="mt-2 text-sm text-muted-foreground">{take.notes}</p>}
              <div className="mt-3 space-y-1">
                {(take.inventory_take_items || []).map((item: any) => <p key={item.id} className="text-sm">{categoryName[item.category]} · {item.item_name}: {item.system_quantity} → {item.counted_quantity} ({Number(item.adjustment) > 0 ? "+" : ""}{item.adjustment})</p>)}
              </div>
              {!take.adjusted_at && <Button className="mt-3" size="sm" onClick={() => { setAdjustingTake(take); setAccessCode(""); }}>Ajustar inventario</Button>}
            </details>
          ))}
        </CardContent>
      </Card>
      <Dialog open={Boolean(adjustingTake)} onOpenChange={(open) => !open && setAdjustingTake(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Confirmar ajuste definitivo</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Se actualizará el stock de acuerdo con esta toma. Las unidades reservadas y vendidas se protegen al ajustar jabones.</p>
          <label className="space-y-1.5 text-sm">Código de acceso
            <Input type="password" inputMode="numeric" value={accessCode} onChange={(e) => setAccessCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyTake()} />
          </label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setAdjustingTake(null)}>Cancelar</Button><Button disabled={adjusting} onClick={applyTake}>{adjusting ? "Aplicando..." : "Aplicar ajuste"}</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
