import { useEffect, useMemo, useState } from "react";
import { ArrowDownCircle, ArrowRightLeft, ArrowUpCircle, Banknote, Landmark, Plus, RefreshCw, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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

export type JournalEntry = {
  source_id: string;
  source_type: "sale" | "expense" | "income" | "purchase" | "loan" | "loan_repayment" | "manual_movement" | "transfer";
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

const sourceTables: Record<Exclude<JournalEntry["source_type"], "transfer">, string> = {
  sale: "sales",
  expense: "expenses",
  income: "additional_incomes",
  purchase: "purchases",
  loan: "business_loans",
  loan_repayment: "business_loan_repayments",
  manual_movement: "financial_account_movements",
};

const sourceLabels: Record<JournalEntry["source_type"], string> = {
  sale: "Venta",
  expense: "Gasto",
  income: "Ingreso",
  purchase: "Compra",
  loan: "Dinero prestado",
  loan_repayment: "Devolución recibida",
  manual_movement: "Movimiento manual",
  transfer: "Transferencia entre cuentas",
};

const methodLabels: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  card: "Tarjeta",
  other: "Otro",
  manual: "Manual",
  internal_transfer: "Transferencia entre cuentas",
};

export async function loadJournalEntries() {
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
  const [movementAccount, setMovementAccount] = useState<Account | null>(null);
  const [movementForm, setMovementForm] = useState({ movement_date: today(), direction: "inflow", description: "", amount: "" });
  const [savingMovement, setSavingMovement] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    source_account_id: "",
    destination_account_id: "",
    transfer_date: today(),
    description: "",
    amount: "",
  });
  const [savingTransfer, setSavingTransfer] = useState(false);
  const [detailAccount, setDetailAccount] = useState<Account | null>(null);
  const [unassignedDialogOpen, setUnassignedDialogOpen] = useState(false);
  const [unassignedAccountChoices, setUnassignedAccountChoices] = useState<Record<string, string>>({});
  const [assigningEntry, setAssigningEntry] = useState<string | null>(null);
  const [accountToDelete, setAccountToDelete] = useState<Account | null>(null);
  const [accessCode, setAccessCode] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [accountResult, entriesResult, settingsResult, loansResult, repaymentsResult] = await Promise.all([
        supabase.from("financial_accounts").select("*").order("account_type").order("name"),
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
    const expectedBalance = Number(account.opening_balance || 0) + movementTotal;
    const currentBalance = account.reported_date === asOf && account.reported_balance != null
      ? Number(account.reported_balance)
      : expectedBalance;
    return { ...account, expectedBalance, currentBalance };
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
  const expectedTotalBalance = expectedLiquid + loansOutstanding;
  const bankCount = accountRows.filter((account) => account.account_type === "bank" && account.active).length;
  const cashAccounts = accountRows.filter((account) => account.account_type === "cash");
  const bankAccounts = accountRows.filter((account) => account.account_type === "bank");
  const transferAccounts = accounts.filter((account) =>
    account.active && (account.account_type === "cash" || account.account_type === "bank"),
  );
  const cashReported = cashAccounts.reduce((sum, account) => sum + account.currentBalance, 0);
  const bankReported = bankAccounts.reduce((sum, account) => sum + account.currentBalance, 0);
  const cashVariance = cashReported - cashExpected;
  const bankVariance = bankReported - bankExpected;
  const unassignedEntries = entries.filter((entry) =>
    entry.affects_balance && entry.account_id === "unassigned-bank" && entry.entry_date <= asOf,
  );
  const displayAccounts = accountRows.filter((account) => account.account_type !== "unassigned" ||
    Math.abs(account.expectedBalance) > 0.005 || unassignedEntries.length > 0);
  const detailEntries = useMemo(() => detailAccount
    ? entries
      .filter((entry) => entry.account_id === detailAccount.code && entry.affects_balance &&
        entry.entry_date >= openingDate && entry.entry_date <= asOf)
      .sort((a, b) => (b.entry_date || "").localeCompare(a.entry_date || ""))
    : [], [detailAccount, entries, openingDate, asOf]);
  const detailInflows = detailEntries.filter((entry) => Number(entry.amount) > 0)
    .reduce((sum, entry) => sum + Number(entry.amount), 0);
  const detailOutflows = detailEntries.filter((entry) => Number(entry.amount) < 0)
    .reduce((sum, entry) => sum + Math.abs(Number(entry.amount)), 0);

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
    setDetailAccount((current) => current?.code === account.code
      ? { ...current, reported_balance: Number(input), reported_date: asOf }
      : current);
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

  const createMovement = async () => {
    if (!movementAccount || !movementForm.description.trim() || !movementForm.movement_date ||
        !Number.isFinite(Number(movementForm.amount)) || Number(movementForm.amount) <= 0) {
      toast({ title: "Completa cuenta, concepto, fecha e importe válidos", variant: "destructive" });
      return;
    }
    setSavingMovement(true);
    const { error } = await supabase.from("financial_account_movements").insert({
      account_id: movementAccount.code,
      movement_date: movementForm.movement_date,
      direction: movementForm.direction,
      description: movementForm.description.trim(),
      amount: Number(movementForm.amount),
    });
    setSavingMovement(false);
    if (error) {
      toast({ title: "No se pudo registrar el movimiento", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: movementForm.direction === "inflow" ? "Entrada registrada" : "Salida registrada" });
    setMovementAccount(null);
    setMovementForm({ movement_date: today(), direction: "inflow", description: "", amount: "" });
    await load();
  };

  const openTransferDialog = () => {
    setTransferForm({
      source_account_id: transferAccounts[0]?.code || "",
      destination_account_id: transferAccounts[1]?.code || "",
      transfer_date: today(),
      description: "",
      amount: "",
    });
    setTransferDialogOpen(true);
  };

  const createTransfer = async () => {
    const amount = Number(transferForm.amount);
    if (!transferForm.source_account_id || !transferForm.destination_account_id ||
        transferForm.source_account_id === transferForm.destination_account_id ||
        !transferForm.transfer_date || !transferForm.description.trim() ||
        !Number.isFinite(amount) || amount <= 0 ||
        !transferAccounts.some((account) => account.code === transferForm.source_account_id) ||
        !transferAccounts.some((account) => account.code === transferForm.destination_account_id)) {
      toast({ title: "Completa origen, destino, concepto, fecha e importe válidos", variant: "destructive" });
      return;
    }

    setSavingTransfer(true);
    const { error } = await supabase.from("financial_account_transfers").insert({
      source_account_id: transferForm.source_account_id,
      destination_account_id: transferForm.destination_account_id,
      transfer_date: transferForm.transfer_date,
      description: transferForm.description.trim(),
      amount,
    });
    setSavingTransfer(false);
    if (error) {
      toast({ title: "No se pudo registrar la transferencia", description: error.message, variant: "destructive" });
      return;
    }

    toast({ title: "Transferencia registrada en el libro diario" });
    setTransferDialogOpen(false);
    await load();
  };

  const assignUnassignedEntry = async (entry: JournalEntry) => {
    if (entry.source_type === "transfer") {
      toast({ title: "Las cuentas de una transferencia no se pueden reasignar", variant: "destructive" });
      return;
    }
    const accountId = unassignedAccountChoices[entry.source_id];
    if (!accountId || !accounts.some((account) => account.code === accountId && account.active && account.account_type === "bank")) {
      toast({ title: "Selecciona una cuenta bancaria activa", variant: "destructive" });
      return;
    }
    setAssigningEntry(entry.source_id);
    const { error } = await supabase.from(sourceTables[entry.source_type])
      .update({ financial_account_id: accountId })
      .eq("id", entry.source_id);
    setAssigningEntry(null);
    if (error) {
      toast({ title: "No se pudo asignar el movimiento", description: error.message, variant: "destructive" });
      return;
    }
    setEntries((current) => current.map((item) =>
      item.source_id === entry.source_id && item.source_type === entry.source_type
        ? { ...item, account_id: accountId }
        : item,
    ));
    setUnassignedAccountChoices((current) => ({ ...current, [entry.source_id]: "" }));
    toast({ title: "Movimiento asignado a la cuenta bancaria" });
  };

  const deleteAccount = async () => {
    if (!accountToDelete || !accessCode.trim()) {
      toast({ title: "Ingresa la clave de acceso", variant: "destructive" });
      return;
    }
    setDeletingAccount(true);
    const { data, error } = await supabase.rpc("delete_financial_account", {
      p_account_code: accountToDelete.code,
      p_access_code: accessCode,
    });
    setDeletingAccount(false);
    if (error) {
      toast({ title: "No se pudo eliminar la cuenta", description: error.message, variant: "destructive" });
      return;
    }
    toast({
      title: data === "deactivated" ? "Cuenta inhabilitada" : "Cuenta eliminada",
      description: data === "deactivated"
        ? "La cuenta ya tiene movimientos y no podrá usarse en nuevas transacciones."
        : "La cuenta bancaria fue eliminada.",
    });
    setAccountToDelete(null);
    setAccessCode("");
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
          <Button variant="outline" onClick={openTransferDialog} disabled={transferAccounts.length < 2}>
            <ArrowRightLeft className="mr-2 h-4 w-4" />Transferencia
          </Button>
          <Button onClick={() => setAccountDialogOpen(true)}><Plus className="mr-2 h-4 w-4" />Agregar banco</Button>
        </div>
      </div>

      <div className="flex items-end gap-3">
        <label className="space-y-1.5 text-sm">Saldos calculados al<Input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} /></label>
        {openingDate !== "0000-01-01" && <p className="pb-2 text-xs text-muted-foreground">Movimientos desde {openingDate}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          ["Efectivo esperado", cashExpected],
          ["Bancos esperados", bankExpected],
          ["Transferencias por identificar", unidentifiedBankExpected],
          ["Dinero prestado pendiente", loansOutstanding],
          ["Dinero disponible esperado", expectedLiquid],
          ["Balance total esperado", expectedTotalBalance],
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
          {loading ? <p className="py-6 text-center text-sm text-muted-foreground">Cargando saldos...</p> : displayAccounts.map((account) => (
            <div key={account.code} className={`grid gap-3 rounded-lg border p-4 lg:items-center ${
              account.account_type === "unassigned"
                ? "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                : "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]"
            }`}>
              <div className="flex items-center gap-3">
                {account.account_type === "cash" ? <Banknote className="h-5 w-5 text-muted-foreground" /> : <Landmark className="h-5 w-5 text-muted-foreground" />}
                <div className="min-w-0">
                  <p className="font-semibold">{account.name}</p>
                  {account.account_number && <p className="text-xs text-muted-foreground">•••• {account.account_number.slice(-4)}</p>}
                  {account.account_type === "unassigned" && <Badge variant="destructive" className="mt-1">Requiere identificar banco</Badge>}
                  {!account.active && <Badge variant="outline" className="mt-1">Inhabilitada</Badge>}
                </div>
              </div>
              {account.account_type === "bank" || account.account_type === "cash" ? <div className="text-sm">
                Saldo actual
                <strong className="block">{currency(account.currentBalance)}</strong>
              </div> : <p className="text-sm">Saldo por identificar <strong className="block">{currency(account.expectedBalance)}</strong></p>}
              {account.account_type === "unassigned"
                ? <div className="space-y-2 text-sm text-amber-800">
                  <p>{unassignedEntries.length} movimiento(s) pendiente(s) de asignar.</p>
                  <Button size="sm" variant="outline" onClick={() => setUnassignedDialogOpen(true)}>Identificar movimientos</Button>
                </div> : null}
              <div className="flex flex-wrap items-center gap-2">
                {account.account_type !== "unassigned" && account.active && <Button size="sm" variant="outline" onClick={() => setMovementAccount(account)}>
                  <Plus className="mr-1 h-4 w-4" />Movimiento
                </Button>}
                {account.account_type !== "unassigned" && <Button size="sm" variant="outline" onClick={() => setDetailAccount(account)}>
                  Ver movimientos
                </Button>}
                {account.account_type === "bank" && account.active && <Button size="icon" variant="destructive" aria-label={`Eliminar ${account.name}`} onClick={() => { setAccountToDelete(account); setAccessCode(""); }}>
                  <Trash2 className="h-4 w-4" />
                </Button>}
              </div>
            </div>
          ))}
          {!loading && displayAccounts.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No hay cuentas para mostrar.</p>}
          {!loading && <div className="space-y-2 border-t pt-4 text-sm">
            <p className="flex flex-wrap justify-between gap-2"><span>Saldo real reportado efectivo:</span><strong>{currency(cashReported)}</strong></p>
            <p className="flex flex-wrap justify-between gap-2"><span>Saldo real reportado cuentas:</span><strong>{currency(bankReported)}</strong></p>
            <p className="flex flex-wrap justify-between gap-2"><span>Saldo que debe haber en efectivo:</span><strong>{currency(cashExpected)}</strong></p>
            <p className="flex flex-wrap justify-between gap-2"><span>Saldo que debe haber en cuentas:</span><strong>{currency(bankExpected)}</strong></p>
            <p className="flex flex-wrap justify-between gap-2"><span>Diferencia efectivo:</span><strong className={Math.abs(cashVariance) < 0.01 ? "text-green-700" : "text-destructive"}>
              {currency(cashVariance)}
            </strong></p>
            <p className="flex flex-wrap justify-between gap-2"><span>Diferencia cuentas:</span><strong className={Math.abs(bankVariance) < 0.01 ? "text-green-700" : "text-destructive"}>
              {currency(bankVariance)}
            </strong></p>
          </div>}
        </CardContent>
      </Card>

      {unassignedEntries.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-900">
        <p>Hay {unassignedEntries.length} movimiento(s) pagado(s) sin cuenta asignada por {currency(unidentifiedBankExpected)}.</p>
        <Button size="sm" variant="outline" onClick={() => setUnassignedDialogOpen(true)}>Identificar movimientos</Button>
      </div>}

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
      <Dialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transferir entre cuentas</DialogTitle>
            <DialogDescription>El movimiento se registrará como salida del origen y entrada al destino, sin alterar los ingresos ni los gastos.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1.5 text-sm">Cuenta de origen
              <Select value={transferForm.source_account_id} onValueChange={(source_account_id) => setTransferForm({ ...transferForm, source_account_id })}>
                <SelectTrigger><SelectValue placeholder="Selecciona el origen" /></SelectTrigger>
                <SelectContent>{transferAccounts.map((account) => <SelectItem key={account.code} value={account.code}>{account.name}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="block space-y-1.5 text-sm">Cuenta de destino
              <Select value={transferForm.destination_account_id} onValueChange={(destination_account_id) => setTransferForm({ ...transferForm, destination_account_id })}>
                <SelectTrigger><SelectValue placeholder="Selecciona el destino" /></SelectTrigger>
                <SelectContent>{transferAccounts.map((account) => <SelectItem key={account.code} value={account.code}>{account.name}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="block space-y-1.5 text-sm">Concepto
              <Input value={transferForm.description} onChange={(event) => setTransferForm({ ...transferForm, description: event.target.value })} placeholder="Ej. Depósito de efectivo" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm">Importe
                <Input type="number" min="0.01" step="0.01" value={transferForm.amount} onChange={(event) => setTransferForm({ ...transferForm, amount: event.target.value })} />
              </label>
              <label className="space-y-1.5 text-sm">Fecha
                <Input type="date" value={transferForm.transfer_date} onChange={(event) => setTransferForm({ ...transferForm, transfer_date: event.target.value })} />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTransferDialogOpen(false)}>Cancelar</Button>
              <Button disabled={savingTransfer || transferAccounts.length < 2} onClick={() => void createTransfer()}>
                {savingTransfer ? "Guardando..." : "Registrar transferencia"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(movementAccount)} onOpenChange={(open) => { if (!open) setMovementAccount(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar movimiento · {movementAccount?.name}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1.5 text-sm">Tipo de movimiento
              <Select value={movementForm.direction} onValueChange={(direction) => setMovementForm({ ...movementForm, direction })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="inflow">Entrada</SelectItem><SelectItem value="outflow">Salida</SelectItem></SelectContent>
              </Select>
            </label>
            <label className="block space-y-1.5 text-sm">Concepto<Input value={movementForm.description} onChange={(event) => setMovementForm({ ...movementForm, description: event.target.value })} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm">Importe<Input type="number" min="0.01" step="0.01" value={movementForm.amount} onChange={(event) => setMovementForm({ ...movementForm, amount: event.target.value })} /></label>
              <label className="space-y-1.5 text-sm">Fecha<Input type="date" value={movementForm.movement_date} onChange={(event) => setMovementForm({ ...movementForm, movement_date: event.target.value })} /></label>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setMovementAccount(null)}>Cancelar</Button>
              <Button disabled={savingMovement} onClick={() => void createMovement()}>{savingMovement ? "Guardando..." : "Registrar movimiento"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(detailAccount)} onOpenChange={(open) => { if (!open) setDetailAccount(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Movimientos de {detailAccount?.name}</DialogTitle>
            <DialogDescription>Detalle de entradas y salidas registradas hasta {asOf}.</DialogDescription>
          </DialogHeader>
          {detailAccount && <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Entradas</p><p className="font-bold text-green-700">{currency(detailInflows)}</p></CardContent></Card>
              <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Salidas</p><p className="font-bold text-destructive">{currency(detailOutflows)}</p></CardContent></Card>
              <Card><CardContent className="pt-4"><p className="text-xs text-muted-foreground">Saldo esperado al {asOf}</p><p className="font-bold">{currency(accountRows.find((account) => account.code === detailAccount.code)?.expectedBalance)}</p></CardContent></Card>
            </div>
            <div className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
              <label className="min-w-52 flex-1 space-y-1.5 text-sm">Saldo real contado al {asOf}
                <Input type="number" step="0.01" value={reportedBalances[detailAccount.code] ?? ""} onChange={(event) => setReportedBalances((current) => ({ ...current, [detailAccount.code]: event.target.value }))} placeholder="Ingresa el saldo actual" />
              </label>
              {detailAccount.reported_balance != null && detailAccount.reported_date === asOf && <Badge variant={Math.abs(Number(accountRows.find((account) => account.code === detailAccount.code)?.expectedBalance || 0) - Number(detailAccount.reported_balance)) < 0.01 ? "secondary" : "destructive"}>
                {Math.abs(Number(accountRows.find((account) => account.code === detailAccount.code)?.expectedBalance || 0) - Number(detailAccount.reported_balance)) < 0.01
                  ? "Cuadra"
                  : `Diferencia ${currency(Number(accountRows.find((account) => account.code === detailAccount.code)?.expectedBalance || 0) - Number(detailAccount.reported_balance))}`}
              </Badge>}
              <Button variant="outline" disabled={savingAccount === detailAccount.code} onClick={() => void saveReportedBalance(detailAccount)}>
                {savingAccount === detailAccount.code ? "Guardando..." : "Guardar saldo real"}
              </Button>
            </div>
            <div className="overflow-x-auto">
              {detailEntries.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay movimientos en el período financiero seleccionado.</p> : (
                <table className="w-full min-w-[900px] text-sm">
                  <thead><tr className="border-b text-left">{["Fecha", "Tipo", "Referencia / concepto", "Forma", "Estado", "Entrada", "Salida"].map((heading) => <th key={heading} className="px-2 py-3">{heading}</th>)}</tr></thead>
                  <tbody>{detailEntries.map((entry) => (
                    <tr key={`${entry.source_type}-${entry.source_id}-${entry.account_id || "none"}`} className="border-b last:border-0">
                      <td className="px-2 py-3">{entry.entry_date}</td>
                      <td className="px-2 py-3">{sourceLabels[entry.source_type]}</td>
                      <td className="px-2 py-3"><strong>{entry.reference}</strong><span className="block text-xs text-muted-foreground">{entry.description}</span></td>
                      <td className="px-2 py-3">{methodLabels[entry.payment_method] || entry.payment_method}</td>
                      <td className="px-2 py-3">{entry.status === "paid" ? "Pagado" : entry.status}</td>
                      <td className="px-2 py-3 text-right text-green-700">{Number(entry.amount) > 0 ? <span className="inline-flex items-center gap-1"><ArrowDownCircle className="h-4 w-4" />{currency(entry.amount)}</span> : "—"}</td>
                      <td className="px-2 py-3 text-right text-destructive">{Number(entry.amount) < 0 ? <span className="inline-flex items-center gap-1"><ArrowUpCircle className="h-4 w-4" />{currency(Math.abs(Number(entry.amount)))}</span> : "—"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </div>
          </div>}
        </DialogContent>
      </Dialog>
      <Dialog open={unassignedDialogOpen} onOpenChange={setUnassignedDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Identificar movimientos sin banco</DialogTitle>
            <DialogDescription>Selecciona la cuenta donde se recibió o desde donde se pagó cada movimiento.</DialogDescription>
          </DialogHeader>
          {accounts.filter((account) => account.account_type === "bank" && account.active).length === 0
            ? <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Primero registra una cuenta bancaria activa.</p>
              <Button onClick={() => { setUnassignedDialogOpen(false); setAccountDialogOpen(true); }}>Agregar banco</Button>
            </div>
            : unassignedEntries.length === 0
              ? <p className="py-6 text-center text-sm text-muted-foreground">No hay movimientos pagados pendientes de identificar.</p>
              : <div className="space-y-3">
                {unassignedEntries.map((entry) => (
                  <div key={`${entry.source_type}-${entry.source_id}`} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(180px,0.8fr)_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="font-medium">{entry.entry_date} · {sourceLabels[entry.source_type]} · {entry.reference}</p>
                      <p className="text-sm text-muted-foreground">{entry.description}</p>
                      <p className={`text-sm font-semibold ${Number(entry.amount) < 0 ? "text-destructive" : "text-green-700"}`}>{currency(entry.amount)}</p>
                    </div>
                    <Select value={unassignedAccountChoices[entry.source_id] || undefined} onValueChange={(accountId) => setUnassignedAccountChoices((current) => ({ ...current, [entry.source_id]: accountId }))}>
                      <SelectTrigger><SelectValue placeholder="Selecciona un banco" /></SelectTrigger>
                      <SelectContent>{accounts.filter((account) => account.account_type === "bank" && account.active).map((account) => <SelectItem key={account.code} value={account.code}>{account.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Button size="sm" disabled={assigningEntry === entry.source_id} onClick={() => void assignUnassignedEntry(entry)}>
                      {assigningEntry === entry.source_id ? "Asignando..." : "Asignar"}
                    </Button>
                  </div>
                ))}
              </div>}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(accountToDelete)} onOpenChange={(open) => { if (!open) setAccountToDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar cuenta bancaria</DialogTitle>
            <DialogDescription>
              Si la cuenta ya se utilizó, se inhabilitará para nuevas transacciones y conservará sus movimientos.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm font-medium">{accountToDelete?.name}</p>
            <label className="block space-y-1.5 text-sm">Clave de acceso<Input type="password" autoComplete="current-password" value={accessCode} onChange={(event) => setAccessCode(event.target.value)} /></label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAccountToDelete(null)}>Cancelar</Button>
              <Button variant="destructive" disabled={deletingAccount} onClick={() => void deleteAccount()}>{deletingAccount ? "Verificando..." : "Confirmar"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type AccountingReport = "ledger" | "cash-flow" | "income" | "balance";

export function AccountingReportsPage({ report }: { report: AccountingReport }) {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState(firstDayOfMonth());
  const [to, setTo] = useState(today());

  useEffect(() => {
    let active = true;
    void Promise.all([
      loadJournalEntries(),
      supabase.from("financial_accounts").select("*").order("account_type").order("name"),
    ]).then(([journal, accountResult]) => {
      if (!active) return;
      setEntries(journal);
      setAccounts((accountResult.data || []) as Account[]);
      setLoading(false);
    }).catch(() => setLoading(false));
    return () => { active = false; };
  }, []);

  const periodEntries = entries.filter((entry) => entry.entry_date >= from && entry.entry_date <= to);
  const paidEntries = periodEntries.filter((entry) => entry.affects_balance);
  const cashFlowEntries = paidEntries.filter((entry) => entry.source_type !== "transfer");
  const inflows = cashFlowEntries.filter((entry) => Number(entry.amount) > 0).reduce((sum, entry) => sum + Number(entry.amount), 0);
  const outflows = cashFlowEntries.filter((entry) => Number(entry.amount) < 0).reduce((sum, entry) => sum + Math.abs(Number(entry.amount)), 0);
  const sales = paidEntries.filter((entry) => entry.source_type === "sale").reduce((sum, entry) => sum + Number(entry.amount), 0);
  const income = paidEntries.filter((entry) => entry.source_type === "income").reduce((sum, entry) => sum + Number(entry.amount), 0);
  const expenses = paidEntries.filter((entry) => entry.source_type === "expense").reduce((sum, entry) => sum + Math.abs(Number(entry.amount)), 0);
  const purchases = paidEntries.filter((entry) => entry.source_type === "purchase").reduce((sum, entry) => sum + Math.abs(Number(entry.amount)), 0);
  const groupedLedger = periodEntries.reduce<Record<string, JournalEntry[]>>((groups, entry) => {
    const key = entry.source_type;
    (groups[key] ||= []).push(entry);
    return groups;
  }, {});

  const titles: Record<AccountingReport, [string, string]> = {
    ledger: ["Libro mayor", "Movimientos del libro diario agrupados por cuenta contable."],
    "cash-flow": ["Estado de Flujos de Efectivo", "Entradas y salidas que afectan caja y bancos."],
    income: ["Estado de Resultados", "Ingresos y gastos del período calculados desde el libro diario."],
    balance: ["Balance General", "Posición financiera estimada con base en caja, préstamos y resultados acumulados."],
  };
  const [title, description] = titles[report];

  const table = (rows: [string, number | string][]) => (
    <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent>
      <table className="w-full text-sm"><tbody>
        {rows.map(([label, value]) => (
          <tr key={label} className="border-b last:border-0"><td className="py-3">{label}</td><td className="py-3 text-right font-medium">{typeof value === "number" ? currency(value) : value}</td></tr>
        ))}
      </tbody></table>
    </CardContent></Card>
  );

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div><h1 className="text-2xl font-bold">{title}</h1><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>
      <Card><CardContent className="flex flex-wrap items-end gap-4 pt-6">
        <label className="space-y-1.5 text-sm">Desde<Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="space-y-1.5 text-sm">Hasta<Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      </CardContent></Card>
      {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Cargando información contable...</p> : (
        report === "ledger" ? (
          <div className="space-y-4">
            {Object.entries(groupedLedger).map(([sourceType, rows]) => (
              <Card key={sourceType}><CardHeader><CardTitle>{sourceLabels[sourceType as JournalEntry["source_type"]] || sourceType}</CardTitle></CardHeader><CardContent className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm"><thead><tr className="border-b text-left">{["Fecha", "Referencia", "Estado", "Debe", "Haber"].map((h) => <th key={h} className="px-2 py-3">{h}</th>)}</tr></thead><tbody>
                  {rows.map((entry) => {
                    const amount = Number(entry.amount);
                    return <tr key={`${entry.source_type}-${entry.source_id}-${entry.account_id || "none"}`} className="border-b last:border-0"><td className="px-2 py-3">{entry.entry_date}</td><td className="px-2 py-3"><strong>{entry.reference}</strong><span className="block text-xs text-muted-foreground">{entry.description}</span></td><td className="px-2 py-3">{entry.affects_balance ? "Pagado" : "Pendiente"}</td><td className="px-2 py-3 text-right">{amount > 0 ? currency(amount) : "—"}</td><td className="px-2 py-3 text-right">{amount < 0 ? currency(Math.abs(amount)) : "—"}</td></tr>;
                  })}
                </tbody></table>
              </CardContent></Card>
            ))}
            {Object.keys(groupedLedger).length === 0 && <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No hay movimientos en el período.</CardContent></Card>}
          </div>
        ) : report === "cash-flow" ? table([
          ["Entradas operativas", inflows],
          ["Salidas operativas", -outflows],
          ["Flujo neto de efectivo", inflows - outflows],
        ]) : report === "income" ? table([
          ["Ventas", sales],
          ["Otros ingresos", income],
          ["Total ingresos", sales + income],
          ["Gastos operativos", -expenses],
          ["Compras", -purchases],
          ["Resultado del período", sales + income - expenses - purchases],
        ]) : table([
          ["Caja y bancos", inflows - outflows],
          ["Otros activos", 0],
          ["Total activos", inflows - outflows],
          ["Pasivos", 0],
          ["Patrimonio / resultado acumulado", inflows - outflows],
        ])
      )}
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
        supabase.from("financial_accounts").select("*").order("name"),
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
    if (entry.source_type === "transfer") {
      toast({ title: "Las cuentas de una transferencia no se pueden reasignar", variant: "destructive" });
      return;
    }
    const accountId = accountCode === "default" ? null : accountCode;
    const { error } = await supabase.from(sourceTables[entry.source_type])
      .update(entry.source_type === "manual_movement" ? { account_id: accountId } : { financial_account_id: accountId })
      .eq("id", entry.source_id);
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
        <div><h1 className="text-2xl font-bold">Libro diario</h1><p className="mt-1 text-sm text-muted-foreground">Movimientos de ventas, ingresos, gastos, compras, préstamos y transferencias, con su cuenta y efecto en caja.</p></div>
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
                <tr key={`${entry.source_type}-${entry.source_id}-${entry.account_id || "none"}`} className="border-b last:border-0">
                  <td className="px-2 py-3">{entry.entry_date}</td>
                  <td className="px-2 py-3">{sourceLabels[entry.source_type]}</td>
                  <td className="px-2 py-3"><strong>{entry.reference}</strong><span className="block text-xs text-muted-foreground">{entry.description}</span></td>
                  <td className="px-2 py-3">{methodLabels[entry.payment_method] || entry.payment_method}</td>
                  <td className="px-2 py-3"><Badge variant={entry.affects_balance ? "secondary" : "outline"}>{entry.affects_balance ? "Pagado" : "Pendiente · no afecta saldo"}</Badge></td>
                  <td className="px-2 py-3">
                    {entry.affects_balance && entry.source_type !== "transfer" && (entry.account_id == null || accounts.some((account) => account.code === entry.account_id && account.active)) ? <Select value={entry.account_id || "default"} onValueChange={(value) => void assignEntry(entry, value)}>
                      <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {entry.source_type !== "manual_movement" && <SelectItem value="default">Según forma de pago</SelectItem>}
                        {accounts.filter((account) => account.active).map((account) => <SelectItem key={account.code} value={account.code}>{account.name}</SelectItem>)}
                      </SelectContent>
                    </Select> : <span className="text-muted-foreground">{entry.affects_balance ? "Cuenta inhabilitada" : "—"}</span>}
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
