import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type BankAccount = { code: string; name: string };
let bankAccountsRequest: Promise<BankAccount[]> | null = null;

function loadActiveBankAccounts() {
  if (!bankAccountsRequest) {
    bankAccountsRequest = (async () => {
      try {
        const { data, error } = await supabase
          .from("financial_accounts")
          .select("code,name")
          .eq("account_type", "bank")
          .eq("active", true)
          .order("name");
        if (error) throw error;
        return data || [];
      } finally {
        bankAccountsRequest = null;
      }
    })();
  }
  return bankAccountsRequest;
}

export function BankAccountField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await loadActiveBankAccounts();
        if (active) setAccounts(data);
      } catch (error) {
        if (active) toast({
          title: "No se pudieron cargar las cuentas bancarias",
          description: error instanceof Error ? error.message : String(error),
          variant: "destructive",
        });
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [toast]);

  return (
    <label className="space-y-1.5 text-sm">
      Cuenta bancaria
      <Select value={value || undefined} onValueChange={onChange} disabled={loading || accounts.length === 0}>
        <SelectTrigger><SelectValue placeholder={loading ? "Cargando cuentas..." : "Selecciona la cuenta"} /></SelectTrigger>
        <SelectContent>
          {accounts.map((account) => <SelectItem key={account.code} value={account.code}>{account.name}</SelectItem>)}
        </SelectContent>
      </Select>
      {!loading && accounts.length === 0 && <span className="block text-xs text-destructive">No hay cuentas activas. Registra una en Caja y bancos.</span>}
    </label>
  );
}
