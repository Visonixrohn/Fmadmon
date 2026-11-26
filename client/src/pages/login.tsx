import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

type Props = { onSuccess?: () => void };

export default function Login({ onSuccess }: Props) {
  const { toast } = useToast();
  const [clave, setClave] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    if (clave !== "8863") {
      setLoading(false);
      toast({ title: "Clave incorrecta", variant: "destructive" });
      return;
    }

    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) {
      const anonymous = await supabase.auth.signInAnonymously();
      if (anonymous.error) {
        setLoading(false);
        toast({
          title: "No se pudo conectar con Supabase",
          description: anonymous.error.message,
          variant: "destructive",
        });
        return;
      }
    }

    localStorage.setItem("admon-auth", "true");
    setLoading(false);
    toast({ title: "Acceso concedido" });
    onSuccess?.();
  };

  return (
    <div className="h-screen flex items-center justify-center bg-slate-950 p-4">
      <Card className="w-full max-w-md">
        <CardContent className="pt-6 space-y-4">
          <div className="text-center space-y-1">
            <h1 className="text-xl font-bold">Fragancia y Miel</h1>
            <p className="text-sm text-muted-foreground">Acceso administrativo</p>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Clave</label>
            <Input
              type="password"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              autoComplete="off"
              inputMode="numeric"
            />
          </div>
          <Button className="w-full" onClick={submit} disabled={loading}>
            {loading ? "Ingresando..." : "Ingresar"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
