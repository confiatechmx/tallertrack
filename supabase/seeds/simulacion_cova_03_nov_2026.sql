-- ==============================================================================
-- SIMULACIÓN COMPLETA: CORTE REAL COVA — MARTES 03 NOVIEMBRE 2026
-- Limpia datos transaccionales de Cova y carga las 16 ventas, compras, gastos y turno.
-- ==============================================================================

BEGIN;

DO $$
DECLARE
  v_emp      UUID := 'b2ad09db-0a34-4876-9ca3-d584c40bd294'; -- Cova
  v_suc      UUID := 'b2ad09db-0a34-4876-9ca3-d584c40bd295'; -- Sucursal Cova
  v_f1       UUID := 'c0000000-0000-0000-0000-000000000001'; -- Fondo 1: Operativo Mostrador
  v_cta_mp   UUID := 'c1000000-0000-0000-0000-000000000006'; -- Cuenta Mercado Pago
  v_mec      UUID := '392d6d8c-aaa4-4b1a-aa0c-39e61cbb21f3'; -- Carlos Mendoza
  v_cajero   UUID := '3604aa1e-791e-47ee-9e08-d320f65f551c'; -- Diana Yareli (perfil)

  -- Métodos de pago de Cova
  v_mp_efectivo UUID := 'b8a54818-4312-4b8b-b0c9-061fd5b19e14';
  v_mp_transf   UUID := '948e068e-e1d9-4fde-a063-9db94a5b1ead'; -- Transferencia Mercado Pago
  v_mp_1exh     UUID := '89ee74b7-e3ab-4152-ba81-613fe1301a45'; -- MP Tarjeta 1 Exhibición
  v_mp_6msi     UUID := 'f028cefc-60f3-41c7-8453-a63ccea4d74c'; -- MP 6 MSI

  -- Proveedores de Cova
  v_prov_llantas_plus UUID := '565b4f30-9f1e-4763-969f-f3e9913ebd16';
  v_prov_inv_sh       UUID := 'b0000000-0000-0000-0000-000000000002';
  v_prov_blue         UUID := '32df1d2a-166f-4a5b-920a-719809ed4ce6';
  v_prov_ayon         UUID := '5a8e03b0-8d30-4c1a-8aaf-1731a10e406f';
  v_prov_inv_larissa  UUID := 'b0000000-0000-0000-0000-000000000003';
  v_prov_omar         UUID := 'b0000000-0000-0000-0000-000000000001';
  v_prov_inv_hugo     UUID := 'b0000000-0000-0000-0000-000000000004';
  v_prov_dar          UUID := '31bd84fa-43b0-4d80-ac93-8ddf336aca2a';
  v_prov_pat          UUID := '8795a036-fca9-48b7-9040-e4d686c89061';
  v_prov_san          UUID := 'a9187547-983a-43df-90c8-dc323231d27e';

  v_turno UUID := gen_random_uuid();

  -- Variables auxiliares
  v_cli UUID; v_veh UUID; v_ord UUID; v_comp UUID; v_mov UUID;
BEGIN
  -- ============================================================================
  -- 1. LIMPIEZA TOTAL DE DATOS TRANSACCIONALES DE COVA
  -- ============================================================================
  DELETE FROM public.caja_movimientos WHERE empresa_id = v_emp;
  DELETE FROM public.caja_turnos WHERE empresa_id = v_emp;
  DELETE FROM public.proveedores_abonos WHERE empresa_id = v_emp;
  DELETE FROM public.pagos_orden WHERE empresa_id = v_emp;
  DELETE FROM public.orden_servicio_refacciones WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = v_emp);
  DELETE FROM public.orden_servicio_servicios WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = v_emp);
  DELETE FROM public.inspecciones_dvi WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = v_emp);
  DELETE FROM public.trabajos_diferidos WHERE empresa_id = v_emp;
  DELETE FROM public.compras_proveedores WHERE empresa_id = v_emp;
  DELETE FROM public.ordenes_servicio WHERE empresa_id = v_emp;
  DELETE FROM public.cotizaciones WHERE empresa_id = v_emp;
  DELETE FROM public.vehiculos WHERE empresa_id = v_emp;
  DELETE FROM public.clientes WHERE empresa_id = v_emp;

  -- ============================================================================
  -- 2. APERTURA DE TURNO (MARTES 03 NOV 2026 - FONDO INICIAL $1,000.00)
  -- ============================================================================
  INSERT INTO public.caja_turnos (
    id, empresa_id, sucursal_id, usuario_apertura_id, usuario_cierre_id,
    fecha_apertura, fecha_cierre, estado,
    monto_apertura_fondo1, monto_apertura_fondo2,
    monto_cierre_declarado_f1, monto_cierre_declarado_f2,
    monto_cierre_teorico_f1, monto_cierre_teorico_f2,
    diferencia_f1, diferencia_f2,
    monto_remesa_retirada, monto_fondo_siguiente_f1,
    created_at
  ) VALUES (
    v_turno, v_emp, v_suc, v_cajero, v_cajero,
    '2026-11-03 08:30:00-07', '2026-11-03 19:30:00-07', 'CERRADO',
    1000.00, 0.00,
    6547.68, 0.00,
    6547.68, 0.00,
    0.00, 0.00,
    5547.68, 1000.00,
    '2026-11-03 08:30:00-07'
  );

  -- Gasto general de caja: REC $400.00 en Efectivo
  INSERT INTO public.caja_movimientos (
    id, empresa_id, sucursal_id, tipo, concepto, monto, metodo, responsable,
    created_at, caja_turno_id, caja_fondo_id, categoria, usuario_id, folio_ticket
  ) VALUES (
    gen_random_uuid(), v_emp, v_suc, 'Egreso', 'REC - Gastos varios de caja', 400.00, 'Efectivo', 'Diana Yareli',
    '2026-11-03 14:00:00-07', v_turno, v_f1, 'GASTO_OPERATIVO', v_cajero, 'REC-001'
  );

  -- ============================================================================
  -- VENTA #1: GRISELDA SANCHEZ | CHEVY 2007 | $2,180.00 MP Transfer | Costo $1,608.00 Caja
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid();
  v_comp := gen_random_uuid(); v_mov := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'GRISELDA SANCHEZ', '6671909966', '2026-11-03 09:00:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'CHEVROLET', 'CHEVY', 2007, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1001, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 09:00:00-07', '2026-11-03 09:30:00-07');
  INSERT INTO public.caja_movimientos (id, empresa_id, sucursal_id, tipo, concepto, monto, metodo, responsable, created_at, caja_turno_id, caja_fondo_id, categoria, usuario_id)
  VALUES (v_mov, v_emp, v_suc, 'Egreso', 'Compra Llantas Plus (Venta #1)', 1608.00, 'Efectivo', 'Diana Yareli', '2026-11-03 09:15:00-07', v_turno, v_f1, 'COMPRA_REFACCIONES', v_cajero);
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, caja_turno_id, caja_fondo_id, caja_movimiento_id, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_llantas_plus, v_ord, 'TICK-01', '2x 185/60 R14 BLACKHAWK HH11', 1608.00, 'CAJA_CHICA', v_turno, v_f1, v_mov, 'PAGADO', 1608.00, 0.00, '2026-11-03', 12, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, '185 60 R14 BLACKHAWK HH11', 'Llantas Plus', v_prov_llantas_plus, v_comp, 'CAJA_CHICA', 2, 804.00, 35.57, 1090.00, 2180.00, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'MONTAJE, BALANCEO Y PIVOTE', 2, 0.00, true, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, cuenta_bancaria_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 2180.00, 'Mercado Pago', 'Transferencia Mercado Pago', 'Aprobado', '2026-11-03 09:30:00-07', v_cta_mp, v_turno, v_mp_transf, 0.00, 2180.00);

  -- ============================================================================
  -- VENTA #2: ARNOLDO GUERRERO | SENTRA 2002 | $600.00 Efectivo | Costo $250.00 Crédito
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid(); v_comp := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'ARNOLDO GUERRERO', '6674962050', '2026-11-03 09:40:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'NISSAN', 'SENTRA', 2002, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1002, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 09:40:00-07', '2026-11-03 10:00:00-07');
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_inv_sh, v_ord, 'TICK-02', '1x 185/70 R14 NEXEN USADA', 250.00, 'CREDITO_PENDIENTE', 'PENDIENTE', 0.00, 250.00, '2026-11-03', 1, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, '185 70 R14 NEXEN USADA', 'Inventario SH', v_prov_inv_sh, v_comp, 'CREDITO_PENDIENTE', 1, 250.00, 140.00, 600.00, 600.00, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'MONTAJE', 1, 0.00, true, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, caja_fondo_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 600.00, 'Efectivo', 'Efectivo', 'Aprobado', '2026-11-03 10:00:00-07', v_f1, v_turno, v_mp_efectivo, 0.00, 600.00);

  -- ============================================================================
  -- VENTA #3: ABRAHAM | SENTRA 2002 | $350.00 Efectivo | Costo $150.00 Crédito
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid(); v_comp := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'ABRAHAM', '6672438609', '2026-11-03 10:15:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'NISSAN', 'SENTRA', 2002, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1003, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 10:15:00-07', '2026-11-03 10:35:00-07');
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_inv_sh, v_ord, 'TICK-03', '1x 185/65 R14 USADA', 150.00, 'CREDITO_PENDIENTE', 'PENDIENTE', 0.00, 150.00, '2026-11-03', 1, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, '185 65 R14 USADA + INSTALACION', 'Inventario SH', v_prov_inv_sh, v_comp, 'CREDITO_PENDIENTE', 1, 150.00, 133.33, 350.00, 350.00, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, caja_fondo_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 350.00, 'Efectivo', 'Efectivo', 'Aprobado', '2026-11-03 10:35:00-07', v_f1, v_turno, v_mp_efectivo, 0.00, 350.00);

  -- ============================================================================
  -- VENTA #4: RENE ZAMORA | MARCH 2021 | $1,100.00 Efectivo | Costo $500.00 Crédito
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid(); v_comp := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'RENE ZAMORA', '6672265403', '2026-11-03 10:50:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'NISSAN', 'MARCH', 2021, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1004, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 10:50:00-07', '2026-11-03 11:20:00-07');
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_inv_sh, v_ord, 'TICK-04', 'Llantas 185/60 R14 Green Lander + Kelly', 500.00, 'CREDITO_PENDIENTE', 'PENDIENTE', 0.00, 500.00, '2026-11-03', 1, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES
    (gen_random_uuid(), v_emp, v_ord, '185 60 R14 GREEN LANDER', 'Inventario SH', v_prov_inv_sh, v_comp, 'CREDITO_PENDIENTE', 1, 250.00, 60.00, 400.00, 400.00, 'Aprobado'),
    (gen_random_uuid(), v_emp, v_ord, '185 60 R14 KELLY', 'Inventario SH', v_prov_inv_sh, v_comp, 'CREDITO_PENDIENTE', 1, 250.00, 80.00, 450.00, 450.00, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, notas, cantidad, precio_cobrado, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'ALINEACION', 'No hay garantía detalle en suspensión', 1, 250.00, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, caja_fondo_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 1100.00, 'Efectivo', 'Efectivo', 'Aprobado', '2026-11-03 11:20:00-07', v_f1, v_turno, v_mp_efectivo, 0.00, 1100.00);

  -- ============================================================================
  -- VENTA #5: JUAN | RANGER MO 2011 | $9,160.00 Efectivo | Costo $7,520.00 Caja
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid();
  v_comp := gen_random_uuid(); v_mov := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'JUAN', '6671451902', '2026-11-03 11:30:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'FORD', 'RANGER MO', 2011, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1005, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 11:30:00-07', '2026-11-03 12:15:00-07');
  INSERT INTO public.caja_movimientos (id, empresa_id, sucursal_id, tipo, concepto, monto, metodo, responsable, created_at, caja_turno_id, caja_fondo_id, categoria, usuario_id)
  VALUES (v_mov, v_emp, v_suc, 'Egreso', 'Compra Blue Tyre (Venta #5)', 7520.00, 'Efectivo', 'Diana Yareli', '2026-11-03 11:45:00-07', v_turno, v_f1, 'COMPRA_REFACCIONES', v_cajero);
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, caja_turno_id, caja_fondo_id, caja_movimiento_id, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_blue, v_ord, 'TICK-05', '4x 245/75 R16 LCH TREX ALLTERRAIN', 7520.00, 'CAJA_CHICA', v_turno, v_f1, v_mov, 'PAGADO', 7520.00, 0.00, '2026-11-03', 12, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, '245 75 R16 LCH TREX ALLTERRAIN', 'Blue Tyre', v_prov_blue, v_comp, 'CAJA_CHICA', 4, 1880.00, 21.81, 2290.00, 9160.00, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'MONTAJE, BALANCEO Y PIVOTE', 4, 0.00, true, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, caja_fondo_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 9160.00, 'Efectivo', 'Efectivo', 'Aprobado', '2026-11-03 12:15:00-07', v_f1, v_turno, v_mp_efectivo, 0.00, 9160.00);

  -- ============================================================================
  -- VENTA #6: EDUARDO | CAPTIVA 2013 | $3,865.00 MP Transfer | Costo $3,100.00 Crédito
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid(); v_comp := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'EDUARDO', '6677970195', '2026-11-03 12:20:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'CHEVROLET', 'CAPTIVA', 2013, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1006, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 12:20:00-07', '2026-11-03 13:00:00-07');
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_ayon, v_ord, 'TICK-06', '2x 235/65 R17 NOBHEX JUAGUEY SUC', 3100.00, 'CREDITO_PENDIENTE', 'PENDIENTE', 0.00, 3100.00, '2026-11-03', 12, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, '235 65 R17 NOBHEX JUAGUEY SUC', 'Ayon', v_prov_ayon, v_comp, 'CREDITO_PENDIENTE', 2, 1550.00, 20.65, 1870.00, 3740.00, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES
    (gen_random_uuid(), v_emp, v_ord, 'MONTAJES, BALANCEOS Y PIVOTE', 2, 0.00, true, 'Aprobado'),
    (gen_random_uuid(), v_emp, v_ord, 'ALINEACION', 1, 125.00, false, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, cuenta_bancaria_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 3865.00, 'Mercado Pago', 'Transferencia Mercado Pago', 'Aprobado', '2026-11-03 13:00:00-07', v_cta_mp, v_turno, v_mp_transf, 0.00, 3865.00);

  -- ============================================================================
  -- VENTA #7: YOSELIN | RAV4 2006 | $3,200.00 MP Transfer | Costo $2,500.00 Crédito
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid(); v_comp := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'YOSELIN', '6673002830', '2026-11-03 13:10:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'TOYOTA', 'RAV4', 2006, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1007, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 13:10:00-07', '2026-11-03 13:45:00-07');
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_ayon, v_ord, 'TICK-07', '2x 225/65 R17 JOYROAD GRAND TOURED', 2500.00, 'CREDITO_PENDIENTE', 'PENDIENTE', 0.00, 2500.00, '2026-11-03', 12, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, '225 65 R17 JOYROAD GRAND TOURED', 'Ayon', v_prov_ayon, v_comp, 'CREDITO_PENDIENTE', 2, 1250.00, 24.00, 1550.00, 3100.00, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES
    (gen_random_uuid(), v_emp, v_ord, 'MONTAJE, BALANCEO Y PIVOTE', 2, 0.00, true, 'Aprobado'),
    (gen_random_uuid(), v_emp, v_ord, 'CAMBIOS', 2, 50.00, false, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, cuenta_bancaria_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 3200.00, 'Mercado Pago', 'Transferencia Mercado Pago', 'Aprobado', '2026-11-03 13:45:00-07', v_cta_mp, v_turno, v_mp_transf, 0.00, 3200.00);

  -- ============================================================================
  -- VENTA #8: ADAN | VENTO 2017 | $250.00 Efectivo | Costo $0
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'ADAN', '6672169487', '2026-11-03 14:05:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'VOLKSWAGEN', 'VENTO', 2017, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1008, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 14:05:00-07', '2026-11-03 14:30:00-07');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'ALINEACION', 1, 250.00, false, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, caja_fondo_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 250.00, 'Efectivo', 'Efectivo', 'Aprobado', '2026-11-03 14:30:00-07', v_f1, v_turno, v_mp_efectivo, 0.00, 250.00);

  -- ============================================================================
  -- VENTA #9: MAHARBAL | S/V | $70.00 Efectivo | Costo $0
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'MAHARBAL', NULL, '2026-11-03 14:40:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'MAHARBAL', 'MOSTRADOR', 2020, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1009, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 14:40:00-07', '2026-11-03 14:55:00-07');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'MONTAJE RIN19', 1, 70.00, false, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, caja_fondo_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 70.00, 'Efectivo', 'Efectivo', 'Aprobado', '2026-11-03 14:55:00-07', v_f1, v_turno, v_mp_efectivo, 0.00, 70.00);

  -- ============================================================================
  -- VENTA #10: JORGE | COROLLA 2015 | $2,740.00 MP Transfer | Costo $1,600.00 Crédito
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid(); v_comp := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'JORGE', '6671075272', '2026-11-03 15:00:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'TOYOTA', 'COROLLA', 2015, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1010, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 15:00:00-07', '2026-11-03 15:35:00-07');
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_inv_larissa, v_ord, 'TICK-10', '2x 205/55 R16 NOBHEX', 1600.00, 'CREDITO_PENDIENTE', 'PENDIENTE', 0.00, 1600.00, '2026-11-03', 12, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, '205 55 R16 NOBHEX', 'Inventario Larissa', v_prov_inv_larissa, v_comp, 'CREDITO_PENDIENTE', 2, 800.00, 68.75, 1350.00, 2700.00, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES
    (gen_random_uuid(), v_emp, v_ord, 'MONTAJE', 2, 0.00, true, 'Aprobado'),
    (gen_random_uuid(), v_emp, v_ord, 'ROTACION', 1, 40.00, false, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, cuenta_bancaria_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 2740.00, 'Mercado Pago', 'Transferencia Mercado Pago', 'Aprobado', '2026-11-03 15:35:00-07', v_cta_mp, v_turno, v_mp_transf, 0.00, 2740.00);

  -- ============================================================================
  -- VENTA #11: SERVICIOS CHICOS | COROLLA / JAC | $140.00 Efectivo | Costo $0
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'SERVICIOS CHICOS', NULL, '2026-11-03 15:45:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'VARIOS', 'COROLLA / JAC', 2020, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1011, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 15:45:00-07', '2026-11-03 16:05:00-07');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES
    (gen_random_uuid(), v_emp, v_ord, 'MONTAJE - COROLLA', 1, 50.00, false, 'Aprobado'),
    (gen_random_uuid(), v_emp, v_ord, 'DESPONCHE - JAC', 1, 90.00, false, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, caja_fondo_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 140.00, 'Efectivo', 'Efectivo', 'Aprobado', '2026-11-03 16:05:00-07', v_f1, v_turno, v_mp_efectivo, 0.00, 140.00);

  -- ============================================================================
  -- VENTA #12: PONCIANO GALVAN | COROLLA 2016 | $4,200.00 Efectivo | Costo $2,000.00 Caja
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid();
  v_comp := gen_random_uuid(); v_mov := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'PONCIANO GALVAN', '6672665150', '2026-11-03 16:10:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'TOYOTA', 'COROLLA', 2016, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, notas_recepcion, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1012, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, 'CANDADO ENTREGADO', '2026-11-03 16:10:00-07', '2026-11-03 17:00:00-07');
  INSERT INTO public.caja_movimientos (id, empresa_id, sucursal_id, tipo, concepto, monto, metodo, responsable, created_at, caja_turno_id, caja_fondo_id, categoria, usuario_id)
  VALUES (v_mov, v_emp, v_suc, 'Egreso', 'Compra Omar Reynosa (Venta #12)', 2000.00, 'Efectivo', 'Diana Yareli', '2026-11-03 16:25:00-07', v_turno, v_f1, 'COMPRA_REFACCIONES', v_cajero);
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, caja_turno_id, caja_fondo_id, caja_movimiento_id, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_omar, v_ord, 'TICK-12', '2x BALEROS TRIPOIDES', 2000.00, 'CAJA_CHICA', v_turno, v_f1, v_mov, 'PAGADO', 2000.00, 0.00, '2026-11-03', 6, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'BALEROS TRIPOIDES', 'Omar Reynosa', v_prov_omar, v_comp, 'CAJA_CHICA', 2, 1000.00, 25.00, 1250.00, 2500.00, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'MANO DE OBRA', 1, 1700.00, false, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, caja_fondo_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 4200.00, 'Efectivo', 'Efectivo', 'Aprobado', '2026-11-03 17:00:00-07', v_f1, v_turno, v_mp_efectivo, 0.00, 4200.00);

  -- ============================================================================
  -- VENTA #13: RICARDO CAZAREZ | NP300 | $878.42 MP 1 EXH | Costo $350.00 Crédito
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid(); v_comp := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'RICARDO CAZAREZ', '6671773900', '2026-11-03 17:05:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'NISSAN', 'NP300', 2020, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1013, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, '2026-11-03 17:05:00-07', '2026-11-03 17:25:00-07');
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_inv_hugo, v_ord, 'TICK-13', '1x 255/70 R16 BRIDGESTONE USADA', 350.00, 'CREDITO_PENDIENTE', 'PENDIENTE', 0.00, 350.00, '2026-11-03', 1, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, '255 70 R16 BRIDGESTONE/USADA', 'Inventario Hugo', v_prov_inv_hugo, v_comp, 'CREDITO_PENDIENTE', 1, 350.00, 130.98, 808.42, 808.42, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'BALANCEO', 1, 70.00, false, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, cuenta_bancaria_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 878.42, 'Mercado Pago', 'Mercado Pago Tarjeta (1 Exhibición)', 'Aprobado', '2026-11-03 17:25:00-07', v_cta_mp, v_turno, v_mp_1exh, 0.00, 878.42);

  -- ============================================================================
  -- VENTA #14: RICARDO ESCALANTE | COROLLA 2014 | $6,040.00 Efectivo | Costo $4,651.32 Caja
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'RICARDO ESCALANTE', '6673503081', '2026-11-03 17:30:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'TOYOTA', 'COROLLA', 2014, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, notas_recepcion, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1014, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, 'CANDADO ENTREGADO', '2026-11-03 17:30:00-07', '2026-11-03 18:20:00-07');

  -- Compra DAR $857.14
  v_comp := gen_random_uuid(); v_mov := gen_random_uuid();
  INSERT INTO public.caja_movimientos (id, empresa_id, sucursal_id, tipo, concepto, monto, metodo, responsable, created_at, caja_turno_id, caja_fondo_id, categoria, usuario_id)
  VALUES (v_mov, v_emp, v_suc, 'Egreso', 'Compra Dar Refaccionaria (Venta #14)', 857.14, 'Efectivo', 'Diana Yareli', '2026-11-03 17:45:00-07', v_turno, v_f1, 'COMPRA_REFACCIONES', v_cajero);
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, caja_turno_id, caja_fondo_id, caja_movimiento_id, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_dar, v_ord, 'TICK-14A', '2x BASES DELANTERAS (3M)', 857.14, 'CAJA_CHICA', v_turno, v_f1, v_mov, 'PAGADO', 857.14, 0.00, '2026-11-03', 6, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'BASES DELANTERAS (3M)', 'Dar Refaccionaria', v_prov_dar, v_comp, 'CAJA_CHICA', 2, 428.57, 68.00, 720.00, 1440.00, 'Aprobado');

  -- Compra PAT $3,794.18
  v_comp := gen_random_uuid(); v_mov := gen_random_uuid();
  INSERT INTO public.caja_movimientos (id, empresa_id, sucursal_id, tipo, concepto, monto, metodo, responsable, created_at, caja_turno_id, caja_fondo_id, categoria, usuario_id)
  VALUES (v_mov, v_emp, v_suc, 'Egreso', 'Compra Pat Autopartes (Venta #14)', 3794.18, 'Efectivo', 'Diana Yareli', '2026-11-03 17:50:00-07', v_turno, v_f1, 'COMPRA_REFACCIONES', v_cajero);
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, caja_turno_id, caja_fondo_id, caja_movimiento_id, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_pat, v_ord, 'TICK-14B', '2x AMORTIGUADORES DELANTEROS KYB', 3794.18, 'CAJA_CHICA', v_turno, v_f1, v_mov, 'PAGADO', 3794.18, 0.00, '2026-11-03', 12, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'AMORTIGUADORES DELANTEROS KYB', 'Pat Autopartes', v_prov_pat, v_comp, 'CAJA_CHICA', 2, 1897.09, 21.24, 2300.00, 4600.00, 'Aprobado');

  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'INSTALACION GRATIS', 1, 0.00, true, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, caja_fondo_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 6040.00, 'Efectivo', 'Efectivo', 'Aprobado', '2026-11-03 18:20:00-07', v_f1, v_turno, v_mp_efectivo, 0.00, 6040.00);

  -- ============================================================================
  -- VENTA #15: ALBERTO SAMANIEGO | SUELTAS | $3,226.46 MP 6M | Costo $2,540.00 Crédito
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid(); v_comp := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'ALBERTO SAMANIEGO', '6673163988', '2026-11-03 18:25:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'SUELTAS', 'LLANTAS SUELTAS', 2020, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, notas_recepcion, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1015, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, 'PENDIENTE DE INSTALACION', '2026-11-03 18:25:00-07', '2026-11-03 18:45:00-07');
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_ayon, v_ord, 'TICK-15', '2x 235/60 R15 MASSIMO LEONEL1', 2540.00, 'CREDITO_PENDIENTE', 'PENDIENTE', 0.00, 2540.00, '2026-11-03', 12, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, '235 60 R15 MASSIMO LEONEL1', 'Ayon', v_prov_ayon, v_comp, 'CREDITO_PENDIENTE', 2, 1270.00, 27.03, 1613.23, 3226.46, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'MONTAJES, BALANCEO Y PIVOTE', 2, 0.00, true, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, cuenta_bancaria_id, caja_turno_id, tenant_metodo_pago_id, plazo_msi, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 3226.46, 'Mercado Pago', 'Mercado Pago 6 Meses Sin Intereses', 'Aprobado', '2026-11-03 18:45:00-07', v_cta_mp, v_turno, v_mp_6msi, 6, 0.00, 3226.46);

  -- ============================================================================
  -- VENTA #16: RICARDO ESCALANTE | COROLLA 2014 | $780.00 MP Transfer | Costo $183.00 Caja
  -- ============================================================================
  v_cli := gen_random_uuid(); v_veh := gen_random_uuid(); v_ord := gen_random_uuid();
  v_comp := gen_random_uuid(); v_mov := gen_random_uuid();
  INSERT INTO public.clientes (id, empresa_id, nombre, telefono, fecha_registro) VALUES (v_cli, v_emp, 'RICARDO ESCALANTE (2)', '6674099662', '2026-11-03 18:50:00-07');
  INSERT INTO public.vehiculos (id, empresa_id, cliente_id, marca, modelo, anio, kilometraje_actual) VALUES (v_veh, v_emp, v_cli, 'TOYOTA', 'COROLLA', 2014, 0);
  INSERT INTO public.ordenes_servicio (id, empresa_id, sucursal_id, vehiculo_id, mecanico_id, folio, estado, sub_estado, estatus_pago, nivel_gasolina, kilometraje_ingreso, notas_recepcion, fecha_ingreso, updated_at)
  VALUES (v_ord, v_emp, v_suc, v_veh, v_mec, 1016, 'Entregado', 'Entregado', 'Pagado', '1/2', 0, 'CANDADO ENTREGADO', '2026-11-03 18:50:00-07', '2026-11-03 19:20:00-07');
  INSERT INTO public.caja_movimientos (id, empresa_id, sucursal_id, tipo, concepto, monto, metodo, responsable, created_at, caja_turno_id, caja_fondo_id, categoria, usuario_id)
  VALUES (v_mov, v_emp, v_suc, 'Egreso', 'Compra San Nayarit (Venta #16)', 183.00, 'Efectivo', 'Diana Yareli', '2026-11-03 19:00:00-07', v_turno, v_f1, 'COMPRA_REFACCIONES', v_cajero);
  INSERT INTO public.compras_proveedores (id, empresa_id, sucursal_id, proveedor_id, orden_servicio_id, folio_ticket_nota, descripcion, monto_costo, fuente_pago, caja_turno_id, caja_fondo_id, caja_movimiento_id, estatus_pago, monto_pagado, monto_saldo_pendiente, fecha_compra, meses_garantia, estatus_garantia, usuario_id)
  VALUES (v_comp, v_emp, v_suc, v_prov_san, v_ord, 'TICK-16', '2x HULES DE LA BARRA ESTABILIZADORA', 183.00, 'CAJA_CHICA', v_turno, v_f1, v_mov, 'PAGADO', 183.00, 0.00, '2026-11-03', 6, 'VIGENTE', v_cajero);
  INSERT INTO public.orden_servicio_refacciones (id, empresa_id, orden_servicio_id, nombre, proveedor, proveedor_id, compra_proveedor_id, fuente_pago, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'HULES DE LA BARRA ESTABILIZADORA', 'San Nayarit', v_prov_san, v_comp, 'CAJA_CHICA', 2, 91.50, 107.65, 190.00, 380.00, 'Aprobado');
  INSERT INTO public.orden_servicio_servicios (id, empresa_id, orden_servicio_id, concepto_personalizado, cantidad, precio_cobrado, es_cortesia, estatus_aprobacion)
  VALUES (gen_random_uuid(), v_emp, v_ord, 'MANO DE OBRA', 1, 400.00, false, 'Aprobado');
  INSERT INTO public.pagos_orden (id, empresa_id, sucursal_id, orden_servicio_id, monto_total, proveedor_pago, metodo_detalle, estatus, fecha_pago, cuenta_bancaria_id, caja_turno_id, tenant_metodo_pago_id, comision_monto, monto_neto)
  VALUES (gen_random_uuid(), v_emp, v_suc, v_ord, 780.00, 'Mercado Pago', 'Transferencia Mercado Pago', 'Aprobado', '2026-11-03 19:20:00-07', v_cta_mp, v_turno, v_mp_transf, 0.00, 780.00);

  -- ============================================================================
  -- 3. ACTUALIZAR SALDO FINAL DEL FONDO OPERATIVO ($1,000.00 tras retiro de remesa)
  -- ============================================================================
  UPDATE public.caja_fondos SET saldo_actual = 1000.00 WHERE id = v_f1;
END $$;

COMMIT;
