import React from "react";
import { supabase } from "@/lib/supabase";

export interface PrintBranding {
  business_name: string | null;
  logo_path: string | null;
}

export interface FiscalRates {
  tasa_isv_15?: number | null;
  tasa_isv_18?: number | null;
}

export function getInvoiceFiscalRates(factura: any, dfact: any): FiscalRates {
  const rates = factura?.fiscal_snapshot?.tasas_isv;
  return {
    tasa_isv_15: rates?.gravado_15 ?? factura?.tasa_isv_15 ?? dfact?.tasa_isv_15 ?? 15,
    tasa_isv_18: rates?.gravado_18 ?? factura?.tasa_isv_18 ?? dfact?.tasa_isv_18 ?? 18,
  };
}

export async function fetchPrintBranding(): Promise<PrintBranding | null> {
  const { data, error } = await supabase
    .from("web_settings")
    .select("business_name,logo_path")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export function getBusinessName(
  dfact: any,
  branding?: PrintBranding | null,
): string {
  return branding?.business_name?.trim() || dfact?.nombre || "ESTUDIO DIGITAL VISONIXRO";
}

export function getBusinessLogoUrl(branding?: PrintBranding | null): string {
  const logoPath = branding?.logo_path?.trim();
  if (!logoPath) return "/vsr.png";
  if (/^(https?:|data:|\/)/i.test(logoPath)) return logoPath;
  return supabase.storage.from("jabon").getPublicUrl(logoPath).data.publicUrl;
}

// ─── Tipos ────────────────────────────────────────────────────────────────────
export type TipoGravamen =
  | "gravado_15"
  | "gravado_18"
  | "exento"
  | "exonerado"
  | "tasa_cero";

export interface LineaItem {
  id: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  tipoGravamen: TipoGravamen;
}

function redondearMoneda(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
export function calcularLinea(
  l: LineaItem,
  rates: FiscalRates = {},
  preciosIncluyenIsv = false,
) {
  let sub = redondearMoneda(l.cantidad * l.precioUnitario - l.descuento);
  const tasa =
    l.tipoGravamen === "gravado_15"
      ? (rates.tasa_isv_15 ?? 15) / 100
      : l.tipoGravamen === "gravado_18"
        ? (rates.tasa_isv_18 ?? 18) / 100
        : 0;
  const isv = preciosIncluyenIsv && tasa > 0
    ? redondearMoneda(sub * tasa / (1 + tasa))
    : redondearMoneda(sub * tasa);
  if (preciosIncluyenIsv && tasa > 0) sub = redondearMoneda(sub - isv);
  return { sub, isv, total: redondearMoneda(sub + isv) };
}

export function calcularTotales(
  lineas: LineaItem[],
  rates: FiscalRates = {},
  preciosIncluyenIsv = false,
) {
  let subtotal = 0,
    exentos = 0,
    exonerados = 0,
    tasaCero = 0;
  let grav15 = 0,
    isv15 = 0,
    grav18 = 0,
    isv18 = 0;

  for (const l of lineas) {
    const { sub, isv } = calcularLinea(l, rates, preciosIncluyenIsv);
    subtotal += sub;
    if (l.tipoGravamen === "exento") exentos += sub;
    else if (l.tipoGravamen === "exonerado") exonerados += sub;
    else if (l.tipoGravamen === "tasa_cero") tasaCero += sub;
    else if (l.tipoGravamen === "gravado_15") {
      grav15 += sub;
      isv15 += isv;
    } else if (l.tipoGravamen === "gravado_18") {
      grav18 += sub;
      isv18 += isv;
    }
  }
  const total = subtotal + isv15 + isv18;
  return {
    subtotal,
    exentos,
    exonerados,
    tasaCero,
    grav15,
    isv15,
    grav18,
    isv18,
    total,
  };
}

export function lempiras(n: number) {
  return `L ${n.toLocaleString("es-HN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const LABEL_GRAVAMEN: Record<TipoGravamen, string> = {
  gravado_15: "ISV 15%",
  gravado_18: "ISV 18%",
  exento: "Exento",
  exonerado: "Exonerado",
  tasa_cero: "Tasa Cero",
};

export function getLabelGravamen(
  tipo: TipoGravamen,
  rates: FiscalRates = {},
): string {
  if (tipo === "gravado_15") return `ISV ${rates.tasa_isv_15 ?? 15}%`;
  if (tipo === "gravado_18") return `ISV ${rates.tasa_isv_18 ?? 18}%`;
  return LABEL_GRAVAMEN[tipo];
}

// ─── Componente de impresión (desktop) ────────────────────────────────────────
export function PrintFactura({
  factura,
  dfact,
  branding,
  lineas,
}: {
  factura: any;
  dfact: any;
  branding?: PrintBranding | null;
  lineas: LineaItem[];
}) {
  const rates = getInvoiceFiscalRates(factura, dfact);
  const preciosIncluyenIsv = factura?.fiscal_snapshot?.precios_incluyen_isv === true;
  const totales = calcularTotales(lineas, rates, preciosIncluyenIsv);
  const fiscalSnapshot = factura?.fiscal_snapshot ?? {};
  const issuer = fiscalSnapshot.emisor ?? {};
  const businessName =
    issuer.nombre_comercial ??
    factura?.emisor_nombre_comercial ??
    getBusinessName(dfact, branding);
  const cai = fiscalSnapshot.cai ?? factura?.cai ?? dfact?.cai;
  const authorizedRangeStart =
    fiscalSnapshot.rango_inicio ?? factura?.rango_inicio ?? dfact?.rango_inicio;
  const authorizedRangeEnd =
    fiscalSnapshot.rango_fin ?? factura?.rango_fin ?? dfact?.rango_fin;
  const validityDate =
    fiscalSnapshot.fecha_limite ?? factura?.fecha_limite ?? dfact?.fecha_limite;
  const legalText =
    fiscalSnapshot.texto_legal ?? factura?.texto_legal ?? dfact?.texto_legal;

  return (
    <div
      style={{
        width: "816px",
        minHeight: "1056px",
        margin: "0 auto",
        background: "white",
        padding: "36px 40px 28px 40px",
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "12px",
        color: "#000",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <style>{`@page { size: letter portrait; margin: 10mm 12mm 10mm 12mm; }`}</style>

      {/* Logo */}
      <div style={{ textAlign: "center", marginBottom: "20px" }}>
        <img
          src={getBusinessLogoUrl(branding)}
          alt={businessName}
          style={{
            width: "90px",
            height: "90px",
            objectFit: "contain",
            display: "block",
            margin: "0 auto",
          }}
        />
        <p
          style={{
            fontWeight: "bold",
            fontSize: "15px",
            marginTop: "6px",
            letterSpacing: "1px",
            textTransform: "uppercase",
          }}
        >
          {businessName}
        </p>
      </div>

      {/* Encabezado */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginBottom: "24px",
        }}
      >
        <div style={{ maxWidth: "280px" }}>
          <p style={{ fontWeight: "bold", fontSize: "11px" }}>CLIENTE</p>
          <p>RTN: {factura.clienteRtn || factura.cliente_rtn || "—"}</p>
          <p>Nombre: {factura.clienteNombre || factura.cliente_nombre}</p>
          <p>
            Dirección:{" "}
            {factura.clienteDireccion || factura.cliente_direccion || "—"}
          </p>
          {(factura.cliente_telefono || factura.cliente_email) && (
            <p>
              {factura.cliente_telefono && `Tel: ${factura.cliente_telefono}`}
              {factura.cliente_telefono && factura.cliente_email ? " · " : ""}
              {factura.cliente_email && `Email: ${factura.cliente_email}`}
            </p>
          )}
          <p style={{ marginTop: "8px" }}>
            Fecha Emisión:{" "}
            {factura.fecha_hora_emision
              ? new Date(factura.fecha_hora_emision).toLocaleString("es-HN")
              : factura.fecha_emision || new Date().toLocaleDateString("es-HN")}
          </p>
          <p>No. Documento: {factura.numero || factura.numero_factura}</p>
        </div>
        <div style={{ textAlign: "right", maxWidth: "320px" }}>
          <p style={{ fontSize: "22px", fontWeight: "bold" }}>FACTURA</p>
          <p style={{ fontWeight: "bold" }}>
            {issuer.nombre ?? factura?.emisor_nombre ?? businessName}
          </p>
          <p style={{ fontSize: "11px" }}>
            {issuer.direccion ?? factura?.emisor_direccion ?? dfact?.direccion ?? ""}
          </p>
          <p>RTN: {issuer.rtn ?? factura?.emisor_rtn ?? dfact?.rtn ?? ""}</p>
          <p>
            Teléfono:{" "}
            {issuer.telefono ?? factura?.emisor_telefono ?? dfact?.telefono ?? ""}
          </p>
          <p>Email: {issuer.email ?? factura?.emisor_email ?? dfact?.email ?? ""}</p>
        </div>
      </div>

      <hr />

      {/* Tabla de líneas */}
      <table
        style={{ width: "100%", borderCollapse: "collapse", marginTop: "16px" }}
      >
        <thead>
          <tr style={{ borderBottom: "2px solid #000" }}>
            <th
              style={{ textAlign: "left", paddingBottom: "4px", width: "38%" }}
            >
              Descripción
            </th>
            <th style={{ textAlign: "right", width: "7%" }}>Cant.</th>
            <th style={{ textAlign: "right", width: "13%" }}>
              Precio Unit. {preciosIncluyenIsv ? "(ISV incl.)" : ""}
            </th>
            <th style={{ textAlign: "right", width: "11%" }}>Desc.</th>
            <th style={{ textAlign: "right", width: "13%" }}>Gravamen</th>
            <th style={{ textAlign: "right", width: "13%" }}>Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {lineas.map((l) => {
            const { sub } = calcularLinea(l, rates, preciosIncluyenIsv);
            return (
              <tr key={l.id} style={{ borderBottom: "1px solid #ddd" }}>
                <td
                  style={{
                    padding: "4px 6px 4px 0",
                    wordBreak: "break-word",
                    fontSize: "11px",
                  }}
                >
                  {l.descripcion}
                </td>
                <td style={{ textAlign: "right", fontSize: "11px" }}>
                  {l.cantidad}
                </td>
                <td style={{ textAlign: "right", fontSize: "11px" }}>
                  {l.precioUnitario.toFixed(2)}
                </td>
                <td style={{ textAlign: "right", fontSize: "11px" }}>
                  {l.descuento.toFixed(2)}
                </td>
                <td style={{ textAlign: "right", fontSize: "11px" }}>
                  {getLabelGravamen(l.tipoGravamen, rates)}
                </td>
                <td style={{ textAlign: "right", fontSize: "11px" }}>
                  {sub.toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Totales */}
      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          marginTop: "24px",
        }}
      >
        <table style={{ width: "340px" }}>
          <tbody>
            {(
              [
                ["Subtotal", totales.subtotal],
                ["Valores Exentos", totales.exentos],
                ["Valores Exonerados", totales.exonerados],
                ["Valores Alícuota Tasa Cero", totales.tasaCero],
                [`Monto Gravable ISV ${rates.tasa_isv_15 ?? 15}%`, totales.grav15],
                [`ISV ${rates.tasa_isv_15 ?? 15}%`, totales.isv15],
                [`Monto Gravable ISV ${rates.tasa_isv_18 ?? 18}%`, totales.grav18],
                [`ISV ${rates.tasa_isv_18 ?? 18}%`, totales.isv18],
              ] as [string, number][]
            ).map(([lbl, val]) => (
              <tr key={lbl}>
                <td style={{ padding: "2px 8px" }}>{lbl}</td>
                <td style={{ textAlign: "right", padding: "2px 0" }}>
                  L {val.toFixed(2)}
                </td>
              </tr>
            ))}
            <tr
              style={{
                borderTop: "2px solid #000",
                fontWeight: "bold",
                fontSize: "14px",
              }}
            >
              <td style={{ padding: "4px 8px" }}>Total L</td>
              <td style={{ textAlign: "right" }}>
                L {totales.total.toFixed(2)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Notas SAR */}
      <div style={{ marginTop: "24px", fontSize: "11px" }}>
        <p>
          No. de Orden de Compra Exenta:{" "}
          {factura.noOrdenExenta || factura.no_orden_exenta || "—"}
        </p>
        <p>
          No. de Constancia de registro exonerado:{" "}
          {factura.noConstanciaExonerado ||
            factura.no_constancia_exonerado ||
            "—"}
        </p>
        <p>
          No. de registro de la SAG:{" "}
          {factura.noRegistroSag || factura.no_registro_sag || "—"}
        </p>
      </div>

      {(factura.payment_method || factura.payment_status || factura.notas || factura.condiciones) && (
        <div style={{ marginTop: "12px", fontSize: "11px" }}>
          {factura.payment_method && (
            <p>
              Método de pago:{" "}
              {({
                cash: "Efectivo",
                transfer: "Transferencia",
                card: "Tarjeta",
                other: "Otro",
              } as Record<string, string>)[factura.payment_method] ??
                factura.payment_method}
            </p>
          )}
          {factura.payment_status && (
            <p>
              Estado de pago:{" "}
              {factura.payment_status === "paid" ? "Pagado" : "Pendiente"}
            </p>
          )}
          {factura.notas && <p>Notas: {factura.notas}</p>}
          {factura.condiciones && <p>Condiciones: {factura.condiciones}</p>}
        </div>
      )}

      <div style={{ flex: 1 }} />

      {/* Pie */}
      <div
        style={{
          borderTop: "1px solid #ccc",
          paddingTop: "8px",
          marginTop: "16px",
          fontSize: "10px",
          color: "#555",
        }}
      >
        <p>CAI: {cai || "—"}</p>
        <p>
          Rango Autorizado: {authorizedRangeStart || "—"} al{" "}
          {authorizedRangeEnd || "—"}
        </p>
        <p>Fecha Límite de Emisión: {validityDate || "—"}</p>
        {legalText && <p>{legalText}</p>}
      </div>
    </div>
  );
}

// ─── Genera HTML standalone para imprimir en móvil ────────────────────────────
export function buildFacturaHtml(
  factura: any,
  dfact: any,
  lineas: LineaItem[],
  logoSrc: string,
  branding?: PrintBranding | null,
): string {
  const rates = getInvoiceFiscalRates(factura, dfact);
  const preciosIncluyenIsv = factura?.fiscal_snapshot?.precios_incluyen_isv === true;
  const totales = calcularTotales(lineas, rates, preciosIncluyenIsv);
  const filas = lineas
    .map((l) => {
      const { sub } = calcularLinea(l, rates, preciosIncluyenIsv);
      return `<tr style="border-bottom:1px solid #ddd">
        <td style="padding:4px 6px 4px 0;font-size:11px;word-break:break-word">${l.descripcion}</td>
        <td style="text-align:right;font-size:11px">${l.cantidad}</td>
        <td style="text-align:right;font-size:11px">${l.precioUnitario.toFixed(2)}</td>
        <td style="text-align:right;font-size:11px">${l.descuento.toFixed(2)}</td>
        <td style="text-align:right;font-size:11px">${getLabelGravamen(l.tipoGravamen, rates)}</td>
        <td style="text-align:right;font-size:11px">${sub.toFixed(2)}</td>
      </tr>`;
    })
    .join("");

  const totalesRows = (
    [
      ["Subtotal", totales.subtotal],
      ["Valores Exentos", totales.exentos],
      ["Valores Exonerados", totales.exonerados],
      ["Valores Alícuota Tasa Cero", totales.tasaCero],
      [`Monto Gravable ISV ${rates.tasa_isv_15 ?? 15}%`, totales.grav15],
      [`ISV ${rates.tasa_isv_15 ?? 15}%`, totales.isv15],
      [`Monto Gravable ISV ${rates.tasa_isv_18 ?? 18}%`, totales.grav18],
      [`ISV ${rates.tasa_isv_18 ?? 18}%`, totales.isv18],
    ] as [string, number][]
  )
    .map(
      ([lbl, val]) =>
        `<tr><td style="padding:2px 8px">${lbl}</td><td style="text-align:right;padding:2px 0">L ${val.toFixed(2)}</td></tr>`,
    )
    .join("");

  const numero = factura.numero || factura.numero_factura;
  const clienteRtn = factura.clienteRtn || factura.cliente_rtn || "—";
  const clienteNombre = factura.clienteNombre || factura.cliente_nombre;
  const clienteDireccion =
    factura.clienteDireccion || factura.cliente_direccion || "—";
  const fechaEmision = factura.fecha_hora_emision
    ? new Date(factura.fecha_hora_emision).toLocaleString("es-HN")
    : factura.fecha_emision || new Date().toLocaleDateString("es-HN");
  const noOrdenExenta = factura.noOrdenExenta || factura.no_orden_exenta || "—";
  const noConstanciaExonerado =
    factura.noConstanciaExonerado || factura.no_constancia_exonerado || "—";
  const noRegistroSag = factura.noRegistroSag || factura.no_registro_sag || "—";
  const fiscalSnapshot = factura?.fiscal_snapshot ?? {};
  const issuer = fiscalSnapshot.emisor ?? {};
  const businessName =
    issuer.nombre_comercial ??
    factura?.emisor_nombre_comercial ??
    getBusinessName(dfact, branding);
  const cai = fiscalSnapshot.cai ?? factura?.cai ?? dfact?.cai;
  const authorizedRangeStart =
    fiscalSnapshot.rango_inicio ?? factura?.rango_inicio ?? dfact?.rango_inicio;
  const authorizedRangeEnd =
    fiscalSnapshot.rango_fin ?? factura?.rango_fin ?? dfact?.rango_fin;
  const validityDate =
    fiscalSnapshot.fecha_limite ?? factura?.fecha_limite ?? dfact?.fecha_limite;
  const legalText =
    fiscalSnapshot.texto_legal ?? factura?.texto_legal ?? dfact?.texto_legal;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Factura ${numero}</title>
  <style>
    @page { size: letter portrait; margin: 10mm 12mm 10mm 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #000; margin: 0; padding: 0; }
    .page { width: 100%; min-height: 100vh; padding: 24px; display: flex; flex-direction: column; }
    table { border-collapse: collapse; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
<div class="page">
  <div style="text-align:center;margin-bottom:16px">
    <img src="${logoSrc}" alt="VSR" style="width:80px;height:80px;object-fit:contain;display:block;margin:0 auto" />
    <p style="font-weight:bold;font-size:14px;margin-top:4px;letter-spacing:1px;text-transform:uppercase">${businessName}</p>
  </div>
  <div style="display:flex;justify-content:space-between;margin-bottom:20px">
    <div style="max-width:48%">
      <p style="font-weight:bold;font-size:11px">CLIENTE</p>
      <p>RTN: ${clienteRtn}</p>
      <p>Nombre: ${clienteNombre}</p>
      <p>Dirección: ${clienteDireccion}</p>
      <p style="margin-top:6px">Fecha Emisión: ${fechaEmision}</p>
      <p>No. Documento: ${numero}</p>
    </div>
    <div style="text-align:right;max-width:48%">
      <p style="font-size:20px;font-weight:bold">FACTURA</p>
      <p style="font-weight:bold">${issuer.nombre ?? factura?.emisor_nombre ?? businessName}</p>
      <p style="font-size:11px">${issuer.direccion ?? factura?.emisor_direccion ?? dfact?.direccion ?? ""}</p>
      <p>RTN: ${issuer.rtn ?? factura?.emisor_rtn ?? dfact?.rtn ?? ""}</p>
      <p>Teléfono: ${issuer.telefono ?? factura?.emisor_telefono ?? dfact?.telefono ?? ""}</p>
      <p>Email: ${issuer.email ?? factura?.emisor_email ?? dfact?.email ?? ""}</p>
    </div>
  </div>
  <hr />
  <table style="width:100%;margin-top:14px">
    <thead>
      <tr style="border-bottom:2px solid #000">
        <th style="text-align:left;padding-bottom:4px;width:38%">Descripción</th>
        <th style="text-align:right;width:7%">Cant.</th>
        <th style="text-align:right;width:13%">Precio Unit. ${preciosIncluyenIsv ? "(ISV incl.)" : ""}</th>
        <th style="text-align:right;width:11%">Desc.</th>
        <th style="text-align:right;width:13%">Gravamen</th>
        <th style="text-align:right;width:13%">Subtotal</th>
      </tr>
    </thead>
    <tbody>${filas}</tbody>
  </table>
  <div style="display:flex;justify-content:flex-end;margin-top:20px">
    <table style="width:320px">
      <tbody>
        ${totalesRows}
        <tr style="border-top:2px solid #000;font-weight:bold;font-size:13px">
          <td style="padding:4px 8px">Total L</td>
          <td style="text-align:right">L ${totales.total.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>
  </div>
  <div style="margin-top:20px;font-size:11px">
    <p>No. de Orden de Compra Exenta: ${noOrdenExenta}</p>
    <p>No. de Constancia de registro exonerado: ${noConstanciaExonerado}</p>
    <p>No. de registro de la SAG: ${noRegistroSag}</p>
  </div>
  <div style="flex:1"></div>
  <div style="border-top:1px solid #ccc;padding-top:8px;margin-top:14px;font-size:10px;color:#555">
    <p>CAI: ${cai || "—"}</p>
    <p>Rango Autorizado: ${authorizedRangeStart || "—"} al ${authorizedRangeEnd || "—"}</p>
    <p>Fecha Límite de Emisión: ${validityDate || "—"}</p>
    ${legalText ? `<p>${legalText}</p>` : ""}
  </div>
</div>
<script>window.onload=function(){window.print();}</script>
</body>
</html>`;
}

/** Convierte el logo a base64 para incrustar en HTML móvil.
 *  Usa FileReader.readAsDataURL para ser compatible con imágenes grandes en móviles.
 */
export async function fetchLogoBase64(logoUrl = "/vsr.png"): Promise<string> {
  return new Promise((resolve) => {
    fetch(logoUrl)
      .then((resp) => resp.blob())
      .then((blob) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => resolve("/vsr.png");
        reader.readAsDataURL(blob);
      })
      .catch(() => resolve("/vsr.png"));
  });
}

/** Abre una pestaña nueva con el HTML de la factura y lanza el diálogo de impresión del navegador */
export async function imprimirEnMovil(
  factura: any,
  dfact: any,
  lineas: LineaItem[],
  branding?: PrintBranding | null,
) {
  const logoSrc = await fetchLogoBase64(getBusinessLogoUrl(branding));
  const html = buildFacturaHtml(factura, dfact, lineas, logoSrc, branding);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
