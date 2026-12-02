import type ExcelJS from "exceljs";
import type {
  Proveedor,
  CompraConProveedor,
  AbonoConRelaciones,
} from "@/services/proveedorService";
import {
  AntiguedadSaldosResumen,
  KardexResumen,
  calcularEstadoVencimiento,
  getLocalDateString,
} from "@/lib/proveedoresUtils";

export interface ExportarEstadoCuentaParams {
  empresaNombre: string;
  proveedor: Proveedor;
  compras: CompraConProveedor[];
  abonos: AbonoConRelaciones[];
  aging: AntiguedadSaldosResumen;
  kardex: KardexResumen;
}

const CURRENCY_FMT = "$#,##0.00";

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatMoney(n: number): string {
  return `$${Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const EstadoCuentaProveedorExportService = {
  async exportarEstadoCuentaExcel({
    empresaNombre,
    proveedor,
    compras,
    aging,
    kardex,
  }: ExportarEstadoCuentaParams): Promise<void> {
    const ExcelJSModule = await import("exceljs");
    const ExcelJSClass = (ExcelJSModule.default || ExcelJSModule) as any;
    const workbook: ExcelJS.Workbook = new ExcelJSClass.Workbook();
    workbook.creator = "TallerTrack";
    workbook.created = new Date();

    const hoy = getLocalDateString();
    const softBorder: Partial<ExcelJS.Borders> = {
      top: { style: "thin", color: { argb: "FFE4E4E7" } },
      bottom: { style: "thin", color: { argb: "FFE4E4E7" } },
      left: { style: "thin", color: { argb: "FFE4E4E7" } },
      right: { style: "thin", color: { argb: "FFE4E4E7" } },
    };

    // =========================================================================
    // HOJA 1: Resumen y Antigüedad
    // =========================================================================
    const wsResumen = workbook.addWorksheet("Resumen y Antigüedad", {
      views: [{ showGridLines: true }],
    });
    wsResumen.columns = [
      { width: 28 },
      { width: 24 },
      { width: 22 },
      { width: 22 },
      { width: 22 },
    ];

    wsResumen.mergeCells("A1:E1");
    const titleCell = wsResumen.getCell("A1");
    titleCell.value = `${empresaNombre.toUpperCase()} — ESTADO DE CUENTA PROVEEDOR`;
    titleCell.font = { name: "Segoe UI", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
    titleCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    wsResumen.getRow(1).height = 30;

    wsResumen.mergeCells("A2:E2");
    const subCell = wsResumen.getCell("A2");
    subCell.value = `Proveedor: ${proveedor.nombre_comercial} | Fecha de corte: ${hoy} | Crédito: ${proveedor.dias_credito > 0 ? `${proveedor.dias_credito} días` : "Contado"}`;
    subCell.font = { name: "Segoe UI", size: 10, color: { argb: "FF3F3F46" } };
    subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } };
    wsResumen.getRow(2).height = 22;

    const datosProv = [
      ["Nombre Comercial", proveedor.nombre_comercial, "Saldo Deudor Actual", Number(proveedor.saldo_deudor_actual || 0)],
      ["Razón Social", proveedor.razon_social || "—", "Límite de Crédito", Number(proveedor.limite_credito || 0)],
      ["RFC", proveedor.rfc || "—", "Total Cargos Crédito", kardex.totalCargosCredito],
      ["Contacto / Teléfono", [proveedor.contacto_nombre, proveedor.telefono].filter(Boolean).join(" • ") || "—", "Total Abonos", kardex.totalAbonos],
      ["Datos Bancarios SPEI", [proveedor.banco, proveedor.clabe ? `CLABE: ${proveedor.clabe}` : null].filter(Boolean).join(" | ") || "Sin registrar", "Compras de Contado", kardex.totalComprasContado],
    ];

    let rowIdx = 4;
    for (const d of datosProv) {
      const r = wsResumen.getRow(rowIdx);
      r.getCell(1).value = d[0];
      r.getCell(1).font = { bold: true, size: 10, color: { argb: "FF52525B" } };
      r.getCell(2).value = d[1];
      r.getCell(2).font = { size: 10, color: { argb: "FF18181B" } };
      r.getCell(3).value = d[2];
      r.getCell(3).font = { bold: true, size: 10, color: { argb: "FF52525B" } };
      r.getCell(4).value = d[3];
      r.getCell(4).numFmt = CURRENCY_FMT;
      r.getCell(4).font = { bold: true, size: 10, color: { argb: "FF18181B" } };
      for (let c = 1; c <= 4; c++) {
        r.getCell(c).border = softBorder;
      }
      rowIdx++;
    }

    rowIdx += 1;
    wsResumen.mergeCells(`A${rowIdx}:E${rowIdx}`);
    const agingHeader = wsResumen.getCell(`A${rowIdx}`);
    agingHeader.value = "ANTIGÜEDAD DE SALDOS PENDIENTES (AGING)";
    agingHeader.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    agingHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    rowIdx++;

    const rAgCols = wsResumen.getRow(rowIdx);
    rAgCols.values = ["Al Corriente", "Vencido 1–15 días", "Vencido 16–30 días", "Vencido +30 días", "Total Pendiente"];
    rAgCols.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: "FF18181B" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE4E4E7" } };
      cell.border = softBorder;
    });
    rowIdx++;

    const rAgVals = wsResumen.getRow(rowIdx);
    rAgVals.values = [
      aging.alCorriente,
      aging.vencido1a15,
      aging.vencido16a30,
      aging.vencidoMas30,
      aging.totalPendiente,
    ];
    rAgVals.eachCell((cell) => {
      cell.numFmt = CURRENCY_FMT;
      cell.font = { bold: true, size: 11 };
      cell.border = softBorder;
    });

    // Notas pendientes
    rowIdx += 2;
    wsResumen.mergeCells(`A${rowIdx}:E${rowIdx}`);
    const pendTitle = wsResumen.getCell(`A${rowIdx}`);
    pendTitle.value = "NOTAS Y FACTURAS CON SALDO PENDIENTE";
    pendTitle.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    pendTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF92400E" } };
    rowIdx++;

    const rPendHead = wsResumen.getRow(rowIdx);
    rPendHead.values = ["Folio", "Fecha Compra", "Vencimiento / Estado", "Concepto", "Saldo Pendiente ($)"];
    rPendHead.eachCell((cell) => {
      cell.font = { bold: true, size: 10 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
      cell.border = softBorder;
    });
    rowIdx++;

    const pendientes = compras.filter(
      (c) => Number(c.monto_saldo_pendiente || 0) > 0 && c.estatus_pago !== "CANCELADO"
    );
    if (pendientes.length === 0) {
      const rEmpty = wsResumen.getRow(rowIdx);
      rEmpty.getCell(1).value = "Sin notas pendientes al corte.";
    } else {
      for (const c of pendientes) {
        const est = calcularEstadoVencimiento(c.fecha_limite_pago, c.monto_saldo_pendiente, c.estatus_pago, hoy);
        const r = wsResumen.getRow(rowIdx);
        r.values = [
          `#${c.folio_ticket_nota}`,
          c.fecha_compra,
          `${c.fecha_limite_pago || "S/F"} (${est.label})`,
          c.descripcion,
          Number(c.monto_saldo_pendiente || 0),
        ];
        r.getCell(5).numFmt = CURRENCY_FMT;
        r.eachCell((cell) => {
          cell.border = softBorder;
        });
        rowIdx++;
      }
    }

    // =========================================================================
    // HOJA 2: Estado de Cuenta (Kardex)
    // =========================================================================
    const wsKardex = workbook.addWorksheet("Estado de Cuenta (Kardex)");
    wsKardex.columns = [
      { width: 14 },
      { width: 12 },
      { width: 22 },
      { width: 42 },
      { width: 16 },
      { width: 16 },
      { width: 18 },
    ];

    wsKardex.mergeCells("A1:G1");
    const kTitle = wsKardex.getCell("A1");
    kTitle.value = `KARDEX CRONOLÓGICO — ${proveedor.nombre_comercial.toUpperCase()}`;
    kTitle.font = { name: "Segoe UI", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
    kTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
    wsKardex.getRow(1).height = 28;

    const kHead = wsKardex.getRow(3);
    kHead.values = ["Fecha", "Tipo", "Folio / Referencia", "Concepto", "Cargo (+)", "Abono (-)", "Saldo Acumulado"];
    kHead.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF334155" } };
      cell.border = softBorder;
    });

    let kRow = 4;
    for (const m of kardex.movimientos) {
      const r = wsKardex.getRow(kRow);
      r.values = [
        m.fechaDisplay,
        m.tipo,
        m.folioOReferencia,
        m.concepto,
        m.cargo || 0,
        m.abono || 0,
        m.saldoAcumulado,
      ];
      r.getCell(5).numFmt = CURRENCY_FMT;
      r.getCell(6).numFmt = CURRENCY_FMT;
      r.getCell(7).numFmt = CURRENCY_FMT;
      r.getCell(7).font = { bold: true };
      r.eachCell((cell) => {
        cell.border = softBorder;
      });
      kRow++;
    }

    const rTot = wsKardex.getRow(kRow);
    rTot.values = [
      "",
      "",
      "",
      "TOTALES / SALDO CALCULADO",
      kardex.totalCargosCredito,
      kardex.totalAbonos,
      kardex.saldoCalculado,
    ];
    rTot.eachCell((cell, col) => {
      cell.font = { bold: true, size: 11 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } };
      cell.border = softBorder;
      if (col >= 5) cell.numFmt = CURRENCY_FMT;
    });

    const buffer = await workbook.xlsx.writeBuffer();
    if (typeof window !== "undefined") {
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const cleanName = proveedor.nombre_comercial.replace(/[^a-zA-Z0-9_-]+/g, "_");
      const a = document.createElement("a");
      a.href = url;
      a.download = `EstadoCuenta_${cleanName}_${hoy}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  },

  imprimirEstadoCuentaPDF({
    empresaNombre,
    proveedor,
    compras,
    aging,
    kardex,
  }: ExportarEstadoCuentaParams): boolean {
    if (typeof window === "undefined") return false;
    const win = window.open("", "_blank", "width=1024,height=800");
    if (!win) return false;

    const hoy = getLocalDateString();
    const pendientes = compras.filter(
      (c) => Number(c.monto_saldo_pendiente || 0) > 0 && c.estatus_pago !== "CANCELADO"
    );

    const pendientesRows =
      pendientes.length === 0
        ? `<tr><td colspan="5" style="text-align:center;color:#71717a;padding:12px;">Sin notas pendientes</td></tr>`
        : pendientes
            .map((c) => {
              const est = calcularEstadoVencimiento(
                c.fecha_limite_pago,
                c.monto_saldo_pendiente,
                c.estatus_pago,
                hoy
              );
              return `<tr>
                <td class="mono">#${escapeHtml(c.folio_ticket_nota)}</td>
                <td>${escapeHtml(c.fecha_compra)}</td>
                <td>${escapeHtml(c.fecha_limite_pago || "S/F")} <span class="badge">${escapeHtml(est.label)}</span></td>
                <td>${escapeHtml(c.descripcion)}</td>
                <td class="right mono bold">${formatMoney(Number(c.monto_saldo_pendiente || 0))}</td>
              </tr>`;
            })
            .join("");

    const kardexRows =
      kardex.movimientos.length === 0
        ? `<tr><td colspan="7" style="text-align:center;color:#71717a;padding:12px;">Sin movimientos a crédito ni abonos registrados</td></tr>`
        : kardex.movimientos
            .map(
              (m) => `<tr>
                <td>${escapeHtml(m.fechaDisplay)}</td>
                <td><strong>${escapeHtml(m.tipo)}</strong></td>
                <td class="mono">${escapeHtml(m.folioOReferencia)}</td>
                <td>${escapeHtml(m.concepto)}</td>
                <td class="right mono">${m.cargo > 0 ? formatMoney(m.cargo) : "—"}</td>
                <td class="right mono" style="color:#047857;">${m.abono > 0 ? formatMoney(m.abono) : "—"}</td>
                <td class="right mono bold">${formatMoney(m.saldoAcumulado)}</td>
              </tr>`
            )
            .join("");

    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Estado de Cuenta - ${escapeHtml(proveedor.nombre_comercial)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #18181b; margin: 24px; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #18181b; padding-bottom: 12px; margin-bottom: 16px; }
    h1 { margin: 0; font-size: 18px; }
    h2 { margin: 20px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #3f3f46; border-bottom: 1px solid #e4e4e7; padding-bottom: 4px; }
    .meta { color: #52525b; font-size: 11px; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .card { border: 1px solid #d4d4d8; border-radius: 8px; padding: 10px; background: #fafafa; }
    .card-label { font-size: 10px; text-transform: uppercase; color: #52525b; font-weight: 700; }
    .card-val { font-size: 16px; font-weight: 800; margin-top: 4px; font-family: ui-monospace, monospace; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td { border: 1px solid #e4e4e7; padding: 6px 8px; text-align: left; }
    th { background: #f4f4f5; font-size: 10px; text-transform: uppercase; color: #3f3f46; }
    .right { text-align: right; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
    .bold { font-weight: 700; }
    .badge { display: inline-block; padding: 1px 6px; border-radius: 99px; background: #f4f4f5; font-size: 10px; }
    @media print { body { margin: 10mm; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(empresaNombre)} — Estado de Cuenta de Proveedor</h1>
      <div class="meta">
        <strong>Proveedor:</strong> ${escapeHtml(proveedor.nombre_comercial)}
        ${proveedor.razon_social ? ` (${escapeHtml(proveedor.razon_social)})` : ""}
        ${proveedor.rfc ? ` • RFC: ${escapeHtml(proveedor.rfc)}` : ""}
      </div>
      <div class="meta">
        <strong>Condiciones:</strong> ${proveedor.dias_credito > 0 ? `${proveedor.dias_credito} días de crédito` : "Contado"}
        ${proveedor.banco || proveedor.clabe ? ` • <strong>SPEI:</strong> ${escapeHtml(proveedor.banco || "")} ${escapeHtml(proveedor.clabe || "")}` : ""}
      </div>
    </div>
    <div style="text-align:right;">
      <div class="meta"><strong>Fecha de Corte:</strong> ${escapeHtml(hoy)}</div>
      <button class="no-print" onclick="window.print()" style="margin-top:8px;padding:6px 12px;cursor:pointer;font-weight:700;">Imprimir / Guardar PDF</button>
    </div>
  </div>

  <div class="grid">
    <div class="card"><div class="card-label">Saldo Deudor Actual</div><div class="card-val">${formatMoney(Number(proveedor.saldo_deudor_actual || 0))}</div></div>
    <div class="card"><div class="card-label">Saldo Vencido</div><div class="card-val" style="color:#be123c;">${formatMoney(aging.montoVencido)}</div></div>
    <div class="card"><div class="card-label">Total Cargos Crédito</div><div class="card-val">${formatMoney(kardex.totalCargosCredito)}</div></div>
    <div class="card"><div class="card-label">Total Abonos</div><div class="card-val" style="color:#047857;">${formatMoney(kardex.totalAbonos)}</div></div>
  </div>

  <h2>Notas y Facturas Pendientes (${pendientes.length})</h2>
  <table>
    <thead>
      <tr><th>Folio</th><th>Fecha</th><th>Vencimiento</th><th>Concepto</th><th class="right">Saldo Pendiente</th></tr>
    </thead>
    <tbody>${pendientesRows}</tbody>
  </table>

  <h2>Kardex Cronológico (Cargos y Abonos)</h2>
  <table>
    <thead>
      <tr><th>Fecha</th><th>Tipo</th><th>Folio / Ref</th><th>Concepto</th><th class="right">Cargo (+)</th><th class="right">Abono (-)</th><th class="right">Saldo</th></tr>
    </thead>
    <tbody>${kardexRows}</tbody>
  </table>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
  },
};
