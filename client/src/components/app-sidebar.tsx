import { Link, useLocation } from "wouter";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, Boxes, ClipboardCheck, Droplets, PackageSearch,
  Wrench, Calculator, BookOpen, Factory, ReceiptText, WalletCards, ShoppingCart,
  Receipt, TrendingDown, Landmark, Globe, CalendarClock, PencilRuler,
  Megaphone, Settings, PanelsTopLeft, LogOut, ChevronDown,
  Store,
  ShieldCheck,
} from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";

type NavItem = { title: string; url: string; icon: React.ElementType };

const groups: { title: string; items: NavItem[] }[] = [
  { title: "Inicio", items: [{ title: "Dashboard", url: "/", icon: LayoutDashboard }] },
  { title: "Inventario", items: [
    { title: "Stock de jabones", url: "/inventario/jabones", icon: Droplets },
    { title: "Materia prima", url: "/inventario/materia-prima", icon: PackageSearch },
    { title: "Insumos indirectos", url: "/inventario/insumos", icon: Boxes },
    { title: "Utensilios", url: "/inventario/utensilios", icon: Wrench },
    { title: "Tomas de inventario", url: "/inventario/tomas", icon: ClipboardCheck },
  ] },
  { title: "Producción", items: [
    { title: "Producción", url: "/produccion/lotes", icon: Factory },
    { title: "Calculadora y recetas", url: "/produccion/calculadora", icon: Calculator },
  ] },
  { title: "Ventas y finanzas", items: [
    { title: "Facturación", url: "/ventas/facturacion", icon: ReceiptText },
    { title: "Cobros pendientes", url: "/ventas/cobros", icon: WalletCards },
    { title: "Compras", url: "/ventas/compras", icon: ShoppingCart },
    { title: "Proveedores", url: "/ventas/proveedores", icon: Store },
    { title: "Gastos", url: "/ventas/gastos", icon: Receipt },
    { title: "Finanzas", url: "/ventas/finanzas", icon: Landmark },
    { title: "Prestado", url: "/ventas/prestado", icon: TrendingDown },
    { title: "Configuración Fiscal / SAR", url: "/administracion/configuracion-fiscal-sar", icon: ShieldCheck },
  ] },
  { title: "Contabilidad", items: [
    { title: "Caja y bancos", url: "/ventas/caja-bancos", icon: WalletCards },
    { title: "Libro diario", url: "/ventas/libro-diario", icon: BookOpen },
    { title: "Libro mayor", url: "/contabilidad/libro-mayor", icon: BookOpen },
    { title: "Estado de Flujos de Efectivo", url: "/contabilidad/flujos-efectivo", icon: TrendingDown },
    { title: "Estado de Resultados", url: "/contabilidad/estado-resultados", icon: ReceiptText },
    { title: "Balance General", url: "/contabilidad/balance-general", icon: Landmark },
  ] },
  { title: "Comercial", items: [
    { title: "Reservaciones", url: "/comercial/reservaciones", icon: CalendarClock },
    { title: "Pedidos a crear", url: "/comercial/pedidos-crear", icon: PencilRuler },
    { title: "Consignaciones", url: "/consignaciones", icon: Store },
    { title: "Venta y promoción", url: "/comercial/promocion", icon: Megaphone },
  ] },
  { title: "Comercio web", items: [
    { title: "Pedidos web", url: "/comercial/pedidos-web", icon: Globe },
    { title: "Productos web", url: "/administracion/productos-web", icon: PanelsTopLeft },
    { title: "Configuración web", url: "/administracion/configuracion-web", icon: Settings },
  ] },
];

export function AppSidebar({ onLogout }: { onLogout?: () => void }) {
  const [location] = useLocation();
  const activeGroup = groups.find((group) => group.items.some((item) =>
    location === item.url || (item.url !== "/" && location.startsWith(item.url)),
  ))?.title || null;
  const { isMobile, setOpenMobile } = useSidebar();
  const { toast } = useToast();
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(activeGroup);

  useEffect(() => {
    if (activeGroup) setOpenGroup(activeGroup);
  }, [activeGroup]);

  useEffect(() => {
    let active = true;
    const loadLogo = async () => {
      const { data, error } = await supabase.from("web_settings").select("logo_path").eq("id", 1).maybeSingle();
      if (!active) return;
      if (error) {
        toast({ title: "No se pudo cargar el logo del negocio", description: error.message, variant: "destructive" });
        return;
      }
      setLogoPath(data?.logo_path || null);
    };
    const handleLogoUpdate = (event: Event) => {
      setLogoPath((event as CustomEvent<{ logo_path?: string | null }>).detail?.logo_path || null);
    };
    loadLogo();
    window.addEventListener("web-settings-logo-updated", handleLogoUpdate);
    return () => {
      active = false;
      window.removeEventListener("web-settings-logo-updated", handleLogoUpdate);
    };
  }, []);

  const logoUrl = logoPath
    ? /^https?:\/\//i.test(logoPath) ? logoPath : supabase.storage.from("jabon").getPublicUrl(logoPath).data.publicUrl
    : null;

  return (
    <Sidebar mobileSide="bottom">
      <SidebarHeader className="border-b p-4">
        <Link href="/" className="flex items-center gap-3">
          {logoUrl ? <img src={logoUrl} alt="Logo Fragancia y Miel" className="h-10 w-10 rounded-full border object-contain" /> : <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-lg">🧼</div>}
          <div><div className="font-bold">Fragancia y Miel</div><div className="text-xs text-muted-foreground">Administración</div></div>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.title} className="p-0">
            <Collapsible
              open={openGroup === group.title}
              onOpenChange={(value) => setOpenGroup(value ? group.title : null)}
            >
              <CollapsibleTrigger asChild>
                <button className="flex w-full items-center justify-between px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {group.title}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${openGroup === group.title ? "" : "-rotate-90"}`} />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.items.map((item) => (
                      <SidebarMenuItem key={item.url}>
                        <SidebarMenuButton asChild isActive={location === item.url || (item.url !== "/" && location.startsWith(item.url))}>
                          <Link href={item.url} onClick={() => isMobile && setOpenMobile(false)}>
                            <item.icon className="h-5 w-5" /><span className="font-medium">{item.title}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </Collapsible>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="border-t p-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <button onClick={async () => { await supabase.auth.signOut(); onLogout?.(); }}>
                <LogOut className="h-5 w-5 text-red-500" /><span className="font-medium text-red-500">Cerrar sesión</span>
              </button>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
