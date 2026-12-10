export type FormatoImpresionTenant = "CARTA" | "TICKET_80MM" | "TICKET_58MM";

export interface PrintFormatDimensions {
  format: FormatoImpresionTenant;
  isThermal: boolean;
  widthCss: string;
  pageSizeCss: string;
  label: string;
}

export function getTenantPrintFormat(empresa?: {
  custom_metadata?: Record<string, unknown> | null;
} | null): FormatoImpresionTenant {
  const raw = empresa?.custom_metadata?.formato_impresion;
  if (raw === "TICKET_80MM" || raw === "TICKET_58MM" || raw === "CARTA") {
    return raw;
  }
  return "CARTA";
}

export function getPrintDimensions(format: FormatoImpresionTenant): PrintFormatDimensions {
  switch (format) {
    case "TICKET_80MM":
      return {
        format,
        isThermal: true,
        widthCss: "80mm",
        pageSizeCss: "80mm auto",
        label: "Ticket Térmico 80mm",
      };
    case "TICKET_58MM":
      return {
        format,
        isThermal: true,
        widthCss: "58mm",
        pageSizeCss: "58mm auto",
        label: "Ticket Térmico 58mm",
      };
    case "CARTA":
    default:
      return {
        format: "CARTA",
        isThermal: false,
        widthCss: "215.9mm",
        pageSizeCss: "letter",
        label: "Tamaño Carta",
      };
  }
}
