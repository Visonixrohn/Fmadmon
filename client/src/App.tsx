import React, { useEffect, useState } from "react";
import { Switch, Route, useLocation } from "wouter";
import { Menu, Search, X } from "lucide-react";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/lib/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { ResponsiveTableCards } from "@/components/responsive-table-cards";
import { supabase } from "@/lib/supabase";
import Login from "@/pages/login";
import { DashboardPage, DataPage, SettingsPage, WebProductsPage } from "@/pages/soap-app";
import {
  FinancePage,
  ProductionPage,
  PromotionCalendarPage,
  RecipeManagementPage,
  SalesPage,
  WebOrdersPage,
} from "@/pages/operational-pages";
import { InventoryTakesPage, SoapStockPage } from "@/pages/inventory-pages";
import { CollectionRemindersPage, CustomOrdersPage, ReservationsPage } from "@/pages/commercial-pages";
import { ExpensesPage, LoansPage, PurchasesPage, SuppliersPage } from "@/pages/finance-operations-pages";
import Cotizar from "@/pages/cotizar";
import ConfiguracionFiscalSar from "@/pages/configuracion-fiscal-sar";
import NotFound from "@/pages/not-found";
import { ConsignmentsPage } from "@/pages/consignments-pages";
import { AccountingReportsPage, JournalPage, TreasuryPage } from "@/pages/treasury-pages";

const Fields = {
  materials: [
    { name: "code", label: "Código", required: true },
    { name: "name", label: "Materia prima", required: true },
    { name: "unit", label: "Unidad", type: "select" as const, options: ["g", "ml", "pza"], required: true },
    { name: "initial_stock", label: "Stock inicial", type: "number" as const },
    { name: "purchased", label: "Comprado", type: "number" as const },
    { name: "used", label: "Usado", type: "number" as const },
    { name: "minimum_stock", label: "Mínimo", type: "number" as const },
    { name: "unit_cost", label: "Costo unitario", type: "number" as const },
  ],
  indirects: [
    { name: "code", label: "Código", required: true },
    { name: "name", label: "Insumo", required: true },
    { name: "type", label: "Tipo" },
    { name: "measure_unit", label: "Unidad", type: "select" as const, options: ["g", "ml", "pza"] },
    { name: "stock", label: "Stock", type: "number" as const },
    { name: "minimum_stock", label: "Mínimo", type: "number" as const },
    { name: "consumption_per_soap", label: "Consumo por jabón", type: "number" as const },
    { name: "unit_cost", label: "Costo unitario", type: "number" as const },
  ],
  utensils: [
    { name: "code", label: "Código", required: true },
    { name: "name", label: "Utensilio", required: true },
    { name: "cost", label: "Costo", type: "number" as const },
    { name: "useful_life", label: "Vida útil", type: "number" as const, required: true },
    { name: "stock", label: "Usos disponibles", type: "number" as const },
  ],
};

function Router() {
  return (
    <Switch>
      <Route path="/" component={DashboardPage} />
      <Route path="/inventario/tomas">
        {() => <InventoryTakesPage />}
      </Route>
      <Route path="/inventario/jabones">
        {() => <SoapStockPage />}
      </Route>
      <Route path="/inventario/materia-prima">
        {() => <DataPage title="Materia prima" description="Existencias disponibles y costo de adquisición calculado con el costo unitario promedio." table="materials" fields={Fields.materials} />}
      </Route>
      <Route path="/inventario/insumos">
        {() => <DataPage title="Insumos indirectos" description="Stock, rendimiento estimado (stock ÷ consumo por jabón) y costo promedio unitario." table="indirects" fields={Fields.indirects} />}
      </Route>
      <Route path="/inventario/utensilios">
        {() => <DataPage title="Utensilios" description="Utensilios, costo y vida útil." table="utensils" fields={Fields.utensils} />}
      </Route>
      <Route path="/produccion/calculadora">
        {() => <RecipeManagementPage />}
      </Route>
      <Route path="/produccion/recetas">
        {() => <RecipeManagementPage />}
      </Route>
      <Route path="/produccion/lotes">
        {() => <ProductionPage />}
      </Route>
      <Route path="/ventas/facturacion">
        {() => <SalesPage />}
      </Route>
      <Route path="/cotizar" component={Cotizar} />
      <Route path="/ventas/cobros">
        {() => <CollectionRemindersPage />}
      </Route>
      <Route path="/ventas/compras">
        {() => <PurchasesPage />}
      </Route>
      <Route path="/ventas/proveedores">
        {() => <SuppliersPage />}
      </Route>
      <Route path="/ventas/gastos">
        {() => <ExpensesPage />}
      </Route>
      <Route path="/ventas/prestado">
        {() => <LoansPage />}
      </Route>
      <Route path="/ventas/finanzas">
        {() => <FinancePage />}
      </Route>
      <Route path="/ventas/caja-bancos">
        {() => <TreasuryPage />}
      </Route>
      <Route path="/ventas/libro-diario">
        {() => <JournalPage />}
      </Route>
      <Route path="/contabilidad/libro-mayor">
        {() => <AccountingReportsPage report="ledger" />}
      </Route>
      <Route path="/contabilidad/flujos-efectivo">
        {() => <AccountingReportsPage report="cash-flow" />}
      </Route>
      <Route path="/contabilidad/estado-resultados">
        {() => <AccountingReportsPage report="income" />}
      </Route>
      <Route path="/contabilidad/balance-general">
        {() => <AccountingReportsPage report="balance" />}
      </Route>
      <Route path="/comercial/pedidos-web">
        {() => <WebOrdersPage />}
      </Route>
      <Route path="/comercial/reservaciones">
        {() => <ReservationsPage />}
      </Route>
      <Route path="/comercial/pedidos-crear">
        {() => <CustomOrdersPage />}
      </Route>
      <Route path="/comercial/promocion">
        {() => <PromotionCalendarPage />}
      </Route>
      <Route path="/consignaciones">
        {() => <ConsignmentsPage />}
      </Route>
      <Route path="/administracion/configuraciones">
        {() => <SettingsPage title="Configuraciones" description="Datos generales del negocio." fields={[{ name: "business_name", label: "Nombre del negocio" }, { name: "tagline", label: "Eslogan" }, { name: "phone", label: "Teléfono" }, { name: "whatsapp_phone", label: "WhatsApp" }, { name: "email", label: "Correo" }, { name: "address", label: "Dirección" }]} />}
      </Route>
      <Route path="/administracion/productos-web">
        {() => <WebProductsPage />}
      </Route>
      <Route path="/administracion/configuracion-web">
        {() => <SettingsPage title="Configuración web" description="Contenido y enlaces visibles en el catálogo público." fields={[{ name: "business_name", label: "Nombre del negocio" }, { name: "tagline", label: "Eslogan" }, { name: "logo_path", label: "Ruta del logo" }, { name: "about_text", label: "Acerca de" }, { name: "phone", label: "Teléfono" }, { name: "whatsapp_phone", label: "WhatsApp" }, { name: "email", label: "Correo" }, { name: "address", label: "Dirección" }, { name: "tiktok_url", label: "TikTok" }, { name: "facebook_url", label: "Facebook" }, { name: "instagram_url", label: "Instagram" }]} />}
      </Route>
      <Route path="/administracion/configuracion-fiscal-sar" component={ConfiguracionFiscalSar} />
      <Route component={NotFound} />
    </Switch>
  );
}

const searchRoutes = [
  ["Dashboard", "/"],
  ["Tomas de inventario", "/inventario/tomas"],
  ["Stock de jabones", "/inventario/jabones"],
  ["Materia prima", "/inventario/materia-prima"],
  ["Insumos indirectos", "/inventario/insumos"],
  ["Utensilios", "/inventario/utensilios"],
  ["Calculadora y recetas", "/produccion/calculadora"],
  ["Producción", "/produccion/lotes"],
  ["Facturación", "/ventas/facturacion"],
  ["Crear cotización", "/cotizar"],
  ["Cobros pendientes", "/ventas/cobros"],
  ["Compras", "/ventas/compras"],
  ["Proveedores", "/ventas/proveedores"],
  ["Gastos", "/ventas/gastos"],
  ["Prestado", "/ventas/prestado"],
  ["Finanzas", "/ventas/finanzas"],
  ["Caja y bancos", "/ventas/caja-bancos"],
  ["Libro diario", "/ventas/libro-diario"],
  ["Libro mayor", "/contabilidad/libro-mayor"],
  ["Estado de Flujos de Efectivo", "/contabilidad/flujos-efectivo"],
  ["Estado de Resultados", "/contabilidad/estado-resultados"],
  ["Balance General", "/contabilidad/balance-general"],
  ["Pedidos web", "/comercial/pedidos-web"],
  ["Reservaciones", "/comercial/reservaciones"],
  ["Pedidos a crear", "/comercial/pedidos-crear"],
  ["Venta y promoción", "/comercial/promocion"],
  ["Consignaciones", "/consignaciones"],
  ["Productos web", "/administracion/productos-web"],
  ["Configuración web", "/administracion/configuracion-web"],
  ["Configuración Fiscal / SAR", "/administracion/configuracion-fiscal-sar"],
] as const;

function MobileMenuButton() {
  const { isMobile, openMobile, setOpenMobile } = useSidebar();

  if (!isMobile) return null;

  return (
    <button
      type="button"
      aria-label={openMobile ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
      aria-expanded={openMobile}
      onClick={() => setOpenMobile(!openMobile)}
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] left-1/2 z-40 flex min-h-12 -translate-x-1/2 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-xl transition-transform active:scale-95 md:hidden"
    >
      {openMobile ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      Menú
    </button>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(() => localStorage.getItem("admon-auth") === "true");
  const [ready, setReady] = useState(!localStorage.getItem("admon-auth"));
  const [, navigate] = useLocation();
  const [globalSearch, setGlobalSearch] = useState("");

  useEffect(() => {
    if (!authed) {
      setReady(true);
      return;
    }

    let active = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (active && !data.session) {
        await supabase.auth.signInAnonymously();
      }
      if (active) setReady(true);
    })();

    return () => {
      active = false;
    };
  }, [authed]);

  if (!ready) {
    return <div className="h-screen flex items-center justify-center">Conectando con Supabase...</div>;
  }

  if (!authed) {
    return (
      <QueryClientProvider client={queryClient}>
        <ThemeProvider defaultTheme="light" storageKey="fragancia-theme">
          <TooltipProvider>
            <Login onSuccess={() => setAuthed(true)} />
            <Toaster />
          </TooltipProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );
  }

  const sidebarStyle = { "--sidebar-width": "18rem", "--sidebar-width-icon": "3.5rem" };
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="light" storageKey="fragancia-theme">
        <TooltipProvider>
          <SidebarProvider style={sidebarStyle as React.CSSProperties}>
            <div className="flex h-screen w-full">
              <AppSidebar
                onLogout={() => {
                  localStorage.removeItem("admon-auth");
                  window.location.reload();
                }}
              />
              <div className="flex flex-col flex-1 overflow-hidden">
                <header className="flex items-center justify-between gap-4 px-4 py-3 border-b bg-background z-50">
                  <span className="font-semibold">Fragancia y Miel</span>
                  <div className="relative max-w-sm flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      value={globalSearch}
                      onChange={(event) => setGlobalSearch(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          const match = searchRoutes.find(([title]) => title.toLowerCase().includes(globalSearch.trim().toLowerCase()));
                          if (match) { navigate(match[1]); setGlobalSearch(""); }
                        }
                      }}
                      placeholder="Buscar una sección..."
                      className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                    />
                    {globalSearch.trim() && (
                      <div className="absolute right-0 top-11 w-full rounded-md border bg-popover p-1 shadow-lg">
                        {searchRoutes.filter(([title]) => title.toLowerCase().includes(globalSearch.trim().toLowerCase())).slice(0, 8).map(([title, url]) => (
                          <button
                            key={url}
                            type="button"
                            className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-accent"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => { navigate(url); setGlobalSearch(""); }}
                          >
                            {title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2"><ThemeToggle /><SidebarTrigger className="hidden md:inline-flex" /></div>
                </header>
                <main className="flex-1 overflow-auto pb-24 md:pb-0">
                  <ResponsiveTableCards />
                  <Router />
                </main>
              </div>
              <MobileMenuButton />
            </div>
          </SidebarProvider>
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
