import { useEffect, useMemo, useState } from "react";
import { Banknote, Landmark, Plus, RefreshCw } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

type Account = {
  code: string;
  account_type: "cash" | "bank" | "unassigned";
  name: string;
  account_number: string | null;
  opening_balance: number | string;
  reported_balance: number | string | null;
  reported_date: string | null;
  active: boolean;
};

type JournalEntry = {
  source_id: string;
  source_type: "sale" | "expense" | "income" | "purchase" | "loan" | "loan_repayment";
  entry_date: string;
  reference: string;
  description: string;
  amount: number | string;
  payment_method: string;
  status: string;
  account_id: string | null;
  affects_balance: boolean;
};

const currency = (value: number | string | null | undefined) =>
  new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" }).format(Number(value || 0));
const today = () => new Date().toISOString().slice(0, 10);
const firstDayOfMonth = () => `${today().slice(0, 8)}01`;

const sourceTables: Record<JournalEntry["source_type"], string> = {
  sale: "sales",
  expense: "expenses",
  income: "additional_incomes",
  purchase: "purchases",
  loan: "business_loans",
  loan_repayment: "business_loan_repayments",
};

const sourceLabels: Record<JournalEntry["source_type"], string> = {
  sale: "Venta",
  expense: "Gasto",
  income: "Ingreso",
  purchase: "Compra",
  loan: "Dinero prestado",
  loan_repayment: "Devolución recibida",
};

const methodLabels: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  card: "Tarjeta",
  other: "Otro",
};

async function loadJournalEntries() {
  const pageSize = 1000;
  const entries: JournalEntry[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("financial_journal")
      .select("source_id,source_type,entry_date,reference,description,amount,payment_method,status,account_id,affects_balance")
      .order("entry_date", { ascending: false })
      .order("source_type", { ascending: true })
      .order("source_id", { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    const page = (data || []) as JournalEntry[];
    entries.push(...page);
    if (page.length < pageSize) return entries;
  }
}

export function TreasuryPage() {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loans, setLoans] = useState<any[]>([]);
  const [repayments, setRepayments] = useState<any[]>([]);
  const [openingDate, setOpeningDate] = useState("0000-01-01");
  const [asOf, setAsOf] = useState(today());
  const [reportedBalances, setReportedBalances] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingAccount, setSavingAccount] = useState<string | null>(null);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [savingNewAccount, setSavingNewAccount] = useState(false);
  const [newAccount, setNewAccount] = useState({ name: "", account_number: "", opening_balance: "0" });

  const load = async () => {
    setLoading(true);
    try {
      const [accountResult, entriesResult, settingsResult, loansResult, repaymentsResult] = await Promise.all([
        supabase.from("financial_accounts").select("*").eq("active", true).order("account_type").order("name"),
        loadJournalEntries(),
        supabase.from("finance_settings").select("opening_date").eq("id", 1).maybeSingle(),
        supabase.from("business_loans").select("id,description,principal,loan_date"),
        supabase.from("business_loan_repayments").select("business_loan_id,amount,payment_date"),
      ]);
      const error = accountResult.error || settingsResult.error || loansResult.error || repaymentsResult.error;
      if (error) throw error;
      const loadedAccounts = (accountResult.data || []) as Account[];
      setAccounts(loadedAccounts);
      setEntries(entriesResult);
      setOpeningDate(settingsResult.data?.opening_date || "0000-01-01");
      setLoans(loansResult.data || []);
      setRepayments(repaymentsResult.data || []);
      setReportedBalances(Object.fromEntries(loadedAccounts.map((account) => [
        account.code,
        account.reported_balance == null ? "" : String(account.reported_balance),
      ])));
    } catch (error) {
      toast({
        title: "No se pudieron cargar caja, bancos y movimientos",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const accountRows = useMemo(() => accounts.map((account) => {
    const movementTotal = entries
      .filter((entry) => entry.affects_balance && entry.account_id === account.code && entry.entry_date >= openingDate && entry.entry_date <= asOf)
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    return { ...account, expectedBalance: Number(account.opening_balance || 0) + movementTotal };
  }), [accounts, entries, openingDate, asOf]);

  const loansOutstanding = useMemo(() => loans
    .filter((loan) => loan.loan_date <= asOf)
    .reduce((total, loan) => {
      const principal = Number(loan.principal || 0);
      const repaid = repayments
        .filter((repayment) => repayment.business_loan_id === loan.id && repayment.payment_date <= asOf)
        .reduce((sum, repayment) => sum + Number(repayment.amount || 0), 0);
      return total + Math.max(principal - repaid, 0);
    }, 0), [loans, repayments, asOf]);

  const cashExpected = accountRows.filter((account) => account.account_type === "cash").reduce((sum, account) => sum + account.expectedBalance, 0);
  const bankExpected = accountRows.filter((account) => account.account_type === "bank").reduce((sum, account) => sum + account.expectedBalance, 0);
  const unidentifiedBankExpected = accountRows.filter((account) => account.account_type === "unassigned").reduce((sum, account) => sum + account.expectedBalance, 0);
  const expectedLiquid = cashExpected + bankExpected + unidentifiedBankExpected;
  const bankCount = accountRows.filter((account) => account.account_type === "bank").length;
  const accountsNeedingReport = accountRows.filter((account) =>
    (account.account_type !== "unassigned" || Math.abs(account.expectedBalance) > 0.005) &&
      (account.reported_balance == null || account.reported_date !== asOf),
  ).length;
  const allReported = accountsNeedingReport === 0;
  const reportedTotal = accountRows
    .filter((account) => account.account_type !== "unassigned")
    .filter((account) => account.reported_date === asOf)
    .reduce((sum, account) => sum + Number(account.reported_balance || 0), 0);
  const variance = allReported ? expectedLiquid - reportedTotal : null;

  const saveReportedBalance = async (account: Account) => {
    const input = reportedBalances[account.code]?.trim() ?? "";
    if (!input || !Number.isFinite(Number(input))) {
      toast({ title: "Ingresa un saldo real válido", variant: "destructive" });
      return;
    }
    setSavingAccount(account.code);
    const { error } = await supabase.from("financial_accounts")
      .update({ reported_balance: Number(input), reported_date: asOf })
      .eq("code", account.code);
    setSavingAccount(null);
    if (error) {
      toast({ title: "No se pudo guardar el saldo real", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: `Saldo de ${account.name} actualizado` });
    await load();
  };

  const createBankAccount = async () => {
    const name = newAccount.name.trim();
    const openingBalance = Number(newAccount.opening_balance);
    if (!name || !Number.isFinite(openingBalance) || !newAccount.opening_balance.trim()) {
      toast({ title: "Completa un banco y un saldo inicial válido", variant: "destructive" });
      return;
    }
    setSavingNewAccount(true);
    const { error } = await supabase.from("financial_accounts").insert({
      code: `bank:${crypto.randomUUID()}`,
      account_type: "bank",
      name,
      account_number: newAccount.account_number.trim() || null,
      opening_balance: openingBalance,
    });
    setSavingNewAccount(false);
    if (error) {
      toast({ title: "No se pudo registrar la cuenta bancaria", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Cuenta bancaria registrada" });
    setNewAccount({ name: "", account_number: "", opening_balance: "0" });
    setAccountDialogOpen(false);
    await load();
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Caja y bancos</h1>
          <p className="mt-1 text-sm text-muted-foreground">Compara el dinero esperado con el saldo real, identifica cuentas pendientes y controla lo prestado.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className="mr-2 h-4 w-4" />Actualizar</Button>
          <Button onClick={() => setAccountDialogOpen(true)}><Plus className="mr-2 h-4 w-4" />Agregar banco</Button>
        </div>
      </div>

      <div className="flex items-end gap-3">
        <label className="space-y-1.5 text-sm">Saldos calculados al<Input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} /></label>
        {openingDate !== "0000-01-01" && <p className="pb-2 text-xs text-muted-foreground">Movimientos desde {openingDate}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ["Efectivo esperado", cashExpected],
          ["Bancos esperados", bankExpected],
          ["Transferencias por identificar", unidentifiedBankExpected],
          ["Dinero prestado pendiente", loansOutstanding],
          ["Dinero disponible esperado", expectedLiquid],
        ].map(([label, amount]) => (
          <Card key={String(label)}>
            <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">{String(label)}</CardTitle></CardHeader>
            <CardContent><p className="text-xl font-bold">{currency(Number(amount))}</p></CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div><CardTitle>Cuentas y conciliación</CardTitle><p className="mt-1 text-sm text-muted-foreground">{bankCount} cuenta(s) bancaria(s) registrada(s)</p></div>
          <Landmark className="h-5 w-5 text-muted-foreground" />
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? <p className="py-6 text-center text-sm text-muted-foreground">Cargando saldos...</p> : accountRows.map((account) => (
            <div key={account.code} className="grid gap-3 rounded-lg border p-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center">
              <div className="flex items-center gap-3">
                {account.account_type === "cash" ? <Banknote className="h-5 w-5 text-muted-foreground" /> : <Landmark className="h-5 w-5 text-muted-foreground" />}
                <div className="min-w-0">
                  <p className="font-semibold">{account.name}</p>
                  {account.account_number && <p className="text-xs text-muted-foreground">•••• {account.account_number.slice(-4)}</p>}
                  {account.account_type === "unassigned" && <Badge variant="destructive" className="mt-1">Requiere identificar banco</Badge>}
                </div>
              </div>
              <p className="text-sm">Saldo inicial <strong className="block">{currency(account.opening_balance)}</strong></p>
              <p className="text-sm">Saldo esperado <strong className="block">{currency(account.expectedBalance)}</strong></p>
              {account.account_type === "unassigned"
                ? <p className="text-sm text-amber-800">Asigna estos movimientos a la cuenta bancaria correcta.</p>
                : <label className="space-y-1 text-sm">Saldo real contado
                  <Input type="number" step="0.01" value={reportedBalances[account.code] ?? ""} onChange={(event) => setReportedBalances((current) => ({ ...current, [account.code]: event.target.value }))} placeholder="Ingresa el saldo actual" />
                </label>}
              <div className="flex flex-wrap items-center gap-2">
                {account.account_type !== "unassigned" && account.reported_balance != null && account.reported_date === asOf && <Badge variant={Math.abs(account.expectedBalance - Number(account.reported_balance)) < 0.01 ? "secondary" : "destructive"}>
                  {Math.abs(account.expectedBalance - Number(account.reported_balance)) < 0.01 ? "Cuadra" : `Diferencia ${currency(account.expectedBalance - Number(account.reported_balance))}`}
                </Badge>}
                  {account.account_type !== "unassigned" && account.reported_balance != null && account.reported_date !== asOf && <span className="text-xs text-muted-foreground">Saldo reportado al {account.reported_date || "sin fecha"}</span>}
                {account.account_type !== "unassigned" && <Button size="sm" variant="outline" disabled={savingAccount === account.code} onClick={() => void saveReportedBalance(account)}>
                  {savingAccount === account.code ? "Guardando..." : "Guardar"}
                </Button>}
              </div>
            </div>
          ))}
          {!loading && accountRows.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No hay cuentas para mostrar.</p>}
          {!loading && <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-sm">
            <span>Saldo real reportado: <strong>{currency(reportedTotal)}</strong></span>
            <span>{variance == null
              ? `Falta reportar el saldo real de ${accountsNeedingReport} cuenta(s) para confirmar la diferencia total.`
              : <>Diferencia total (esperado − real): <strong className={Math.abs(variance) < 0.01 ? "text-green-700" : "text-destructive"}>{currency(variance)}</strong></>}
            </span>
          </div>}
        </CardContent>
      </Card>

      {unidentifiedBankExpected !== 0 && <p className="rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-900">
        Hay {currency(unidentifiedBankExpected)} en transferencias o pagos sin banco asignado. Asígnalos en el libro diario para encontrar la cuenta donde están.
      </p>}

      <Card>
        <CardHeader><CardTitle>Dinero prestado por cobrar</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {loans.filter((loan) => loan.loan_date <= asOf).map((loan) => {
            const repaid = repayments.filter((item) => item.business_loan_id === loan.id && item.payment_date <= asOf)
              .reduce((sum, item) => sum + Number(item.amount || 0), 0);
            const outstanding = Math.max(Number(loan.principal || 0) - repaid, 0);
            return <div key={loan.id} className="flex flex-wrap justify-between gap-3 border-b pb-2 text-sm last:border-0">
              <span>{loan.description} · Prestado {loan.loan_date} · Abonado {currency(repaid)}</span><strong>{currency(outstanding)}</strong>
            </div>;
          })}
          {!loading && loans.filter((loan) => loan.loan_date <= asOf).length === 0 && <p className="text-sm text-muted-foreground">No hay préstamos registrados a esta fecha.</p>}
        </CardContent>
      </Card>

      <Dialog open={accountDialogOpen} onOpenChange={setAccountDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Agregar cuenta bancaria</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1.5 text-sm">Banco / nombre de cuenta<Input value={newAccount.name} onChange={(event) => setNewAccount({ ...newAccount, name: event.target.value })} placeholder="Ej. Banco y tipo de cuenta" /></label>
            <label className="block space-y-1.5 text-sm">Número de cuenta<Input value={newAccount.account_number} onChange={(event) => setNewAccount({ ...newAccount, account_number: event.target.value })} /></label>
            <label className="block space-y-1.5 text-sm">Saldo inicial (al inicio del período financiero)<Input type="number" step="0.01" value={newAccount.opening_balance} onChange={(event) => setNewAccount({ ...newAccount, opening_balance: event.target.value })} /></label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAccountDialogOpen(false)}>Cancelar</Button>
              <Button disabled={savingNewAccount} onClick={() => void createBankAccount()}>{savingNewAccount ? "Guardando..." : "Guardar cuenta"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function JournalPage() {
  const { toast } = useToast();
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [from, setFrom] = useState(firstDayOfMonth());
  const [to, setTo] = useState(today());
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [loadedEntries, accountResult] = await Promise.all([
        loadJournalEntries(),
        supabase.from("financial_accounts").select("*").eq("active", true).order("name"),
      ]);
      if (accountResult.error) throw accountResult.error;
      setEntries(loadedEntries);
      setAccounts((accountResult.data || []) as Account[]);
    } catch (error) {
      toast({
        title: "No se pudo cargar el libro diario",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => entries.filter((entry) => {
    if (!entry.entry_date || entry.entry_date < from || entry.entry_date > to) return false;
    const query = search.trim().toLowerCase();
    return !query || [
      entry.entry_date, sourceLabels[entry.source_type], entry.reference, entry.description,
      methodLabels[entry.payment_method] || entry.payment_method, entry.status, entry.amount,
    ].some((value) => String(value ?? "").toLowerCase().includes(query));
  }), [entries, from, to, search]);

  const inflows = filtered.filter((entry) => entry.affects_balance && Number(entry.amount) > 0)
    .reduce((sum, entry) => sum + Number(entry.amount), 0);
  const outflows = filtered.filter((entry) => entry.affects_balance && Number(entry.amount) < 0)
    .reduce((sum, entry) => sum + Math.abs(Number(entry.amount)), 0);

  const assignEntry = async (entry: JournalEntry, accountCode: string) => {
    const accountId = accountCode === "default" ? null : accountCode;
    const { error } = await supabase.from(sourceTables[entry.source_type])
      .update({ financial_account_id: accountId }).eq("id", entry.source_id);
    if (error) {
      toast({ title: "No se pudo asignar el movimiento a la cuenta", description: error.message, variant: "destructive" });
      return;
    }
    setEntries((current) => current.map((item) => item.source_id === entry.source_id && item.source_type === entry.source_type
      ? { ...item, account_id: accountId || (item.payment_method === "cash" ? "cash" : "unassigned-bank") }
      : item));
    toast({ title: "Movimiento asignado a la cuenta" });
  };

  const accountName = (code: string | null) => accounts.find((account) => account.code === code)?.name || "Sin asignar";

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Libro diario</h1><p className="mt-1 text-sm text-muted-foreground">Movimientos existentes de ventas, ingresos, gastos, compras y préstamos, con su cuenta y efecto en caja.</p></div>
        <Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className="mr-2 h-4 w-4" />Actualizar</Button>
      </div>

      <Card><CardContent className="flex flex-wrap items-end gap-4 pt-6">
        <label className="space-y-1.5 text-sm">Desde<Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="space-y-1.5 text-sm">Hasta<Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        <label className="min-w-56 flex-1 space-y-1.5 text-sm">Buscar movimiento<Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Concepto, tipo, cuenta o estado" /></label>
      </CardContent></Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Entradas pagadas</CardTitle></CardHeader><CardContent><p className="text-xl font-bold">{currency(inflows)}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Salidas pagadas</CardTitle></CardHeader><CardContent><p className="text-xl font-bold">{currency(outflows)}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Neto del período</CardTitle></CardHeader><CardContent><p className="text-xl font-bold">{currency(inflows - outflows)}</p></CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Movimientos del {from} al {to}</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Cargando movimientos...</p> : filtered.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay movimientos en este período.</p> : (
            <table className="w-full min-w-[950px] text-sm">
              <thead><tr className="border-b text-left">{["Fecha", "Tipo", "Referencia / concepto", "Forma", "Estado", "Cuenta", "Importe"].map((heading) => <th key={heading} className="px-2 py-3">{heading}</th>)}</tr></thead>
              <tbody>{filtered.map((entry) => (
                <tr key={`${entry.source_type}-${entry.source_id}`} className="border-b last:border-0">
                  <td className="px-2 py-3">{entry.entry_date}</td>
                  <td className="px-2 py-3">{sourceLabels[entry.source_type]}</td>
                  <td className="px-2 py-3"><strong>{entry.reference}</strong><span className="block text-xs text-muted-foreground">{entry.description}</span></td>
                  <td className="px-2 py-3">{methodLabels[entry.payment_method] || entry.payment_method}</td>
                  <td className="px-2 py-3"><Badge variant={entry.affects_balance ? "secondary" : "outline"}>{entry.affects_balance ? "Pagado" : "Pendiente · no afecta saldo"}</Badge></td>
                  <td className="px-2 py-3">
                    {entry.affects_balance ? <Select value={entry.account_id || "default"} onValueChange={(value) => void assignEntry(entry, value)}>
                      <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="default">Según forma de pago</SelectItem>
                        {accounts.map((account) => <SelectItem key={account.code} value={account.code}>{account.name}</SelectItem>)}
                      </SelectContent>
                    </Select> : <span className="text-muted-foreground">—</span>}
                    {entry.affects_balance && <span className="mt-1 block text-xs text-muted-foreground">{accountName(entry.account_id)}</span>}
                  </td>
                  <td className={`px-2 py-3 text-right font-medium ${Number(entry.amount) < 0 ? "text-destructive" : ""}`}>{currency(entry.amount)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
