"use client";

import React, { useState, useEffect, useMemo, useTransition } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useTenant } from "@/context/TenantContext";
import { ConcurrencyService } from "@/services/concurrencyService";
import { generatePaymentLink } from "@/app/actions/payments";
import { calcularCuotasBNPL } from "@/lib/bnpl";
import { ReceiptModal } from "@/components/caja/ReceiptModal";
import { OrderPrintSheet } from "./OrderPrintSheet";
import { VisualInspectionPanel } from "./VisualInspectionPanel";
import { AuditTimeline } from "@/components/audit/AuditTimeline";
import {
  ENABLE_PROMO_AND_CARD_DIFF_PRICING,
  calcularTotalTarjeta,
} from "@/services/pricingEngineService";
import { TicketEvidenceLightbox } from "@/components/proveedores/TicketEvidenceLightbox";
import { ProveedorEvidenceModal } from "@/components/proveedores/ProveedorEvidenceModal";
import { ProveedorService, type Proveedor } from "@/services/proveedorService";
import { TenantEstacionesService } from "@/services/tenantEstacionesService";
import { TenantGarantiasService } from "@/services/tenantGarantiasService";
import { offlineSyncService, isNetworkError } from "@/services/offlineSyncService";
import { localDB } from "@/lib/offline/db";
import { toast } from "sonner";
import {
  Loader2,
  User,
  Car,
  Clock,
  Wrench,
  Plus,
  Trash2,
  CheckCircle2,
  Package,
  Banknote,
  CreditCard,
  Landmark,
  Building2,
  Smartphone,
  ExternalLink,
  MessageCircle,
  AlertTriangle,
  AlertCircle,
  Ban,
  FileText,
  ClipboardCheck,
  Phone,
  Gauge,
  Printer,
  Receipt,
  ArrowRight,
  Calculator,
  TrendingUp,
  History,
  Check,
  Save,
  Sparkles,
  Camera,
  ShieldCheck,
  CircleDot,
  Zap,
  Copy,
  CheckCheck,
  Layers,
  Gift,
  Pencil,
  Tag,
  FolderTree,
  Percent,
  Unlock,
  Lock,
  Coins,
  Split,
  X,
  ShieldAlert,
} from "lucide-react";

import {
  CajaTurnoService,
  type CajaTurno,
  type CajaFondo,
} from "@/services/cajaTurnoService";
import { AbrirTurnoModal } from "@/components/caja/AbrirTurnoModal";
import { SplitPaymentManager } from "@/components/caja/SplitPaymentManager";
import { Combobox } from "@/components/ui/Combobox";
import { MultiPaymentService, type PaymentSplitItem } from "@/services/multiPaymentService";

import {
  TOP_TIRE_BRANDS,
  PROVEEDORES_LLANTAS,
  POPULAR_RIMS,
  POPULAR_TIRE_SIZES,
  parseMedidaExpress,
  inferOemTireSize,
} from "@/lib/tires/tireSpeedHelpers";

import {
  groupItemsByOperation,
  DEFAULT_OPERATION_PACKAGES,
  OperationGroup,
} from "@/lib/services/serviceOperationsEngine";
import {
  TecnicoSelect,
  EstacionSelect,
  StatusBadgeSelect,
} from "@/components/ui/SpecializedSelects";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CustomSelect, SelectOption } from "@/components/ui/Select";

interface OrderDetailsModalProps {
  orderId: string;
  initialTab?: WorkspaceTab;
  onClose: () => void;
  onUpdate: () => void;
}

type WorkspaceTab = "cotizacion" | "dvi" | "pagos" | "impresion" | "auditoria";

export const PROVEEDORES_REFACCIONES: string[] = [
  "AutoZone Comercial",
  "Rolcar",
  "EuroPartes Culiacán",
  "Orma Autopartes",
  "Agencia OEM",
  "Brembo México",
];

const DEFAULT_COVA_ESTACIONES = [
  "Fosa de diagnóstico",
  "Rampa frenera 1",
  "Rampa frenera 2",
  "Portería",
  "Comodín 1",
  "Comodín 2",
];

const GARANTIA_PART_OPTIONS: SelectOption<string>[] = [
  { value: "", label: "Sin garantía" },
  { value: "30 días", label: "30 días" },
  { value: "60 días", label: "60 días" },
  { value: "90 días", label: "90 días (3 meses)" },
  { value: "6 meses", label: "6 meses" },
  { value: "1 año", label: "1 año" },
  { value: "2 años", label: "2 años" },
  { value: "5 años", label: "5 años" },
];

const CHECKLIST_ITEMS = [
  { key: "llanta_refaccion", label: "Llanta de refacción" },
  { key: "gato_herramienta", label: "Gato y herramienta" },
  { key: "tarjeta_circulacion", label: "Tarjeta de circulación" },
  { key: "objetos_valor", label: "Sin objetos de valor" },
  { key: "birlo_seguridad", label: "Birlo de seguridad" },
];

const DEFAULT_DVI_TEMPLATE = [
  {
    categoria: "Frenos",
    punto_inspeccion: "Balatas y Discos Delanteros / Traseros",
    severidad: "verde",
    observaciones: "Espesor dentro de rango operativo (>6mm).",
    recomendacion: "Limpieza y ajuste en próximo servicio.",
    costo_estimado: 0,
  },
  {
    categoria: "Suspensión y Dirección",
    punto_inspeccion: "Amortiguadores, Horquillas y Terminales",
    severidad: "verde",
    observaciones: "Sin fugas hidráulicas ni juego en rótulas.",
    recomendacion: "Verificar alineación cada 10,000 km.",
    costo_estimado: 0,
  },
  {
    categoria: "Neumáticos",
    punto_inspeccion: "Profundidad de Dibujo y Presión PSI",
    severidad: "amarillo",
    observaciones: "Desgaste ligero en hombros delanteros (4/32\").",
    recomendacion: "Rotación, balanceo y alineación por computadora.",
    costo_estimado: 930,
  },
  {
    categoria: "Motor y Fluidos",
    punto_inspeccion: "Aceite de Motor, Anticongelante y Líquido de Frenos",
    severidad: "verde",
    observaciones: "Niveles completos y viscosidad adecuada.",
    recomendacion: "Cambio programado en 5,000 km.",
    costo_estimado: 0,
  },
  {
    categoria: "Sistema Eléctrico",
    punto_inspeccion: "Batería (CCA), Alternador y Luces Exteriores",
    severidad: "verde",
    observaciones: "Voltaje de carga 14.1V estable.",
    recomendacion: "Sin acción requerida.",
    costo_estimado: 0,
  },
  {
    categoria: "Seguridad y Chasis",
    punto_inspeccion: "Bandas, Mangueras, Escape y Limpiaparabrisas",
    severidad: "verde",
    observaciones: "Sin grietas ni fugas visibles en línea inferior.",
    recomendacion: "Revisión visual completada.",
    costo_estimado: 0,
  },
];

export function OrderDetailsModal({
  orderId,
  initialTab = "cotizacion",
  onClose,
  onUpdate,
}: OrderDetailsModalProps) {
  const { empresa, sucursalActiva, perfil } = useTenant();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [visualPhotoCount, setVisualPhotoCount] = useState<number>(0);
  const [, startTransition] = useTransition();

  useEffect(() => {
    setActiveTab(initialTab);
  }, [orderId, initialTab]);

  const handleSelectTab = (tab: WorkspaceTab) => {
    startTransition(() => {
      setActiveTab(tab);
    });
  };
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<any>(null);
  const [mechanics, setMechanics] = useState<any[]>([]);
  const [availableServices, setAvailableServices] = useState<any[]>([]);
  const [availableTires, setAvailableTires] = useState<any[]>([]);
  const [deferredWorks, setDeferredWorks] = useState<any[]>([]);
  const [activePaymentProviders, setActivePaymentProviders] = useState<any[]>([]);

  // Labor state
  const [isAddingService, setIsAddingService] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [serviceCustomNombre, setServiceCustomNombre] = useState("");
  const [guardarEnCatalogo, setGuardarEnCatalogo] = useState(false);
  const [serviceMechanicId, setServiceMechanicId] = useState("");
  const [servicePrice, setServicePrice] = useState<string>("");
  const [serviceTotalManual, setServiceTotalManual] = useState<string>("");
  const [lastServicePriceEdited, setLastServicePriceEdited] = useState<"unit" | "subtotal">("unit");
  const [serviceCantidad, setServiceCantidad] = useState<string>("1");
  const [serviceCommission, setServiceCommission] = useState<string>("15");
  const [serviceNotes, setServiceNotes] = useState<string>("");
  const [servicePackage, setServicePackage] = useState<string>("Llantas y Ruedas");
  const [serviceIsCortesia, setServiceIsCortesia] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [editingServicePrice, setEditingServicePrice] = useState<string>("");
  const [quoteViewMode, setQuoteViewMode] = useState<"operaciones" | "clasico">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("tallertrack_quote_view_mode");
      if (saved === "clasico" || saved === "operaciones") return saved;
    }
    return "operaciones";
  });
  const [tirePackage, setTirePackage] = useState<string>("Llantas y Ruedas");
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editingBlockValue, setEditingBlockValue] = useState<string>("");
  const [addingServiceLoading, setAddingServiceLoading] = useState(false);

  // Cancelación de orden/cita inline (sin modal anidado)
  const [isCancelConfirmOpen, setIsCancelConfirmOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("Cliente canceló cita");
  const [isCancellingOrder, setIsCancellingOrder] = useState(false);

  const handleSetQuoteViewMode = (mode: "operaciones" | "clasico") => {
    setQuoteViewMode(mode);
    if (typeof window !== "undefined") {
      localStorage.setItem("tallertrack_quote_view_mode", mode);
    }
  };

  // Buyout Refacciones state (Margin Calculator & Garantías Integradas)
  const [isAddingPart, setIsAddingPart] = useState(false);
  const [partNombre, setPartNombre] = useState("");
  const [partNumero, setPartNumero] = useState("");
  const [proveedoresCatalogo, setProveedoresCatalogo] = useState<Proveedor[]>([]);
  const [selectedProveedorId, setSelectedProveedorId] = useState<string>("");
  const [partProveedor, setPartProveedor] = useState(PROVEEDORES_REFACCIONES[0]);
  const [partCantidad, setPartCantidad] = useState<number | string>(1);
  const [partCostoUnitario, setPartCostoUnitario] = useState<string>("");
  const [partMargen, setPartMargen] = useState<string>(
    String(empresa?.margen_refacciones_default ?? 35)
  );
  const [partPrecioVentaManual, setPartPrecioVentaManual] = useState<string>("");
  const [partSubtotalManual, setPartSubtotalManual] = useState<string>("");
  const [lastPartPriceEdited, setLastPartPriceEdited] = useState<"unit" | "subtotal">("unit");
  const [partPackage, setPartPackage] = useState<string>("Suspensión y Dirección");
  const [partGarantia, setPartGarantia] = useState<string>("");
  const [garantiaOptions, setGarantiaOptions] = useState<SelectOption<string>[]>(GARANTIA_PART_OPTIONS);
  const [showNewGarantiaInput, setShowNewGarantiaInput] = useState(false);
  const [newGarantiaNombre, setNewGarantiaNombre] = useState("");
  const [savingNewGarantia, setSavingNewGarantia] = useState(false);
  const [orderCompras, setOrderCompras] = useState<any[]>([]);
  const [addingPartLoading, setAddingPartLoading] = useState(false);

  // Garantía y Evidencias integradas en el alta de refacciones
  const [showGarantiaSection, setShowGarantiaSection] = useState(false);
  const [partFolioTicket, setPartFolioTicket] = useState("");
  const [partMesesGarantia, setPartMesesGarantia] = useState<number>(12);
  const [partFileEvidencia, setPartFileEvidencia] = useState<File | null>(null);
  const [partRegistrarCajaChica, setPartRegistrarCajaChica] = useState(false);
  const [partFuentePago, setPartFuentePago] = useState<"CAJA_CHICA" | "TRANSFERENCIA" | "CREDITO_PENDIENTE">("CAJA_CHICA");

  // Carga de catálogo de proveedores reales
  useEffect(() => {
    const fetchProveedores = async () => {
      const targetEmpresaId = empresa?.id || order?.empresa_id;
      if (!targetEmpresaId) return;
      const { data } = await ProveedorService.obtenerProveedores(targetEmpresaId);
      if (data && data.length > 0) {
        setProveedoresCatalogo(data);
        if (!selectedProveedorId) {
          setSelectedProveedorId(data[0].id);
          setPartProveedor(data[0].nombre_comercial);
          if (data[0].meses_garantia_default) {
            setPartMesesGarantia(data[0].meses_garantia_default);
          }
        }
      }
    };
    fetchProveedores();

    const fetchGarantias = async () => {
      const targetEmpresaId = empresa?.id || order?.empresa_id;
      if (!targetEmpresaId) return;
      const { data } = await TenantGarantiasService.obtenerPlazos(targetEmpresaId);
      if (data && data.length > 0) {
        setGarantiaOptions([
          { value: "", label: "Sin garantía" },
          ...data.map((g) => ({ value: g.nombre, label: g.nombre })),
        ]);
      }
    };
    fetchGarantias();
  }, [empresa?.id, order?.empresa_id]);

  // Supplier Evidence & Warranty modal states
  const [selectedTicketEvidence, setSelectedTicketEvidence] = useState<{
    evidenciaUrl: string | null;
    folio: string;
    proveedorNombre?: string;
    descripcion?: string;
    monto?: number;
    fechaCompra?: string;
    fechaVencimientoGarantia?: string;
    estatusGarantia?: string;
  } | null>(null);
  const [attachingPartForEvidence, setAttachingPartForEvidence] = useState<any | null>(null);
  const [isRegistrarTicketModalOpen, setIsRegistrarTicketModalOpen] = useState(false);
  const [isDeliveryWithBalanceModalOpen, setIsDeliveryWithBalanceModalOpen] = useState(false);
  const [creditDeliveryNotes, setCreditDeliveryNotes] = useState("");
  const [isDeliveringLoading, setIsDeliveringLoading] = useState(false);
  const [inlineEdit, setInlineEdit] = useState<{
    itemType: "servicio" | "refaccion" | "llanta";
    itemId: string;
    field: "nombre" | "cantidad" | "precio" | "costo" | "mecanico" | "horas" | "notas";
    value: string;
  } | null>(null);

  // Tires state
  const [isAddingTire, setIsAddingTire] = useState(false);
  const [tireTab, setTireTab] = useState<"jit" | "catalogo">("jit");
  const [selectedTireId, setSelectedTireId] = useState("");
  const [selectedTireQty, setSelectedTireQty] = useState(4);
  const [addingTireLoading, setAddingTireLoading] = useState(false);

  // Just-In-Time Tire Quoter fields
  const [jitMedidaExpress, setJitMedidaExpress] = useState("");
  const [jitAncho, setJitAncho] = useState<number | string>(205);
  const [jitPerfil, setJitPerfil] = useState<number | string>(55);
  const [jitRin, setJitRin] = useState<number | string>(16);
  const [jitMarca, setJitMarca] = useState("Michelin");
  const [jitModelo, setJitModelo] = useState("Primacy 4");
  const [jitProveedor, setJitProveedor] = useState(PROVEEDORES_LLANTAS[0]);
  const [jitCantidad, setJitCantidad] = useState<number>(4);
  const [jitCostoUnitario, setJitCostoUnitario] = useState<string>("");
  const [jitMargen, setJitMargen] = useState<string>("25");
  const [jitPrecioVentaUnitario, setJitPrecioVentaUnitario] = useState<string>("");
  const [jitPrecioTotal, setJitPrecioTotal] = useState<string>("");
  const [jitIndiceCarga, setJitIndiceCarga] = useState("91V");
  const [jitTipoTerreno, setJitTipoTerreno] = useState("HT");
  const [copiedWhatsAppTireQuote, setCopiedWhatsAppTireQuote] = useState(false);

  // DVI & Reception state
  const [dviItems, setDviItems] = useState<any[]>([]);
  const [isAddingDvi, setIsAddingDvi] = useState(false);
  const [newDviCategoria, setNewDviCategoria] = useState("Frenos");
  const [newDviPunto, setNewDviPunto] = useState("");
  const [newDviSeveridad, setNewDviSeveridad] = useState<"verde" | "amarillo" | "rojo">("amarillo");
  const [newDviObs, setNewDviObs] = useState("");
  const [newDviRec, setNewDviRec] = useState("");
  const [newDviCosto, setNewDviCosto] = useState("");
  const [newDviFoto, setNewDviFoto] = useState("");
  const [savingDviLoading, setSavingDviLoading] = useState(false);

  // Reception fields state
  const [recProblema, setRecProblema] = useState("");
  const [recDiagnostico, setRecDiagnostico] = useState("");
  const [recNotasInternas, setRecNotasInternas] = useState("");
  const [recBahia, setRecBahia] = useState("");
  const [estacionesList, setEstacionesList] = useState<string[]>(DEFAULT_COVA_ESTACIONES);
  const [recKilometraje, setRecKilometraje] = useState<string>("");
  const [recGasolina, setRecGasolina] = useState("1/2");
  const [recChecklist, setRecChecklist] = useState<Record<string, boolean>>({
    llanta_refaccion: true,
    gato_herramienta: true,
    tarjeta_circulacion: true,
    objetos_valor: false,
    birlo_seguridad: true,
  });
  const [savingReception, setSavingReception] = useState(false);
  const [receptionSavedToast, setReceptionSavedToast] = useState(false);

  // Payments & Official POS state
  const [isAddingPayment, setIsAddingPayment] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [selectedReceiptPayment, setSelectedReceiptPayment] = useState<any>(null);
  const [receiptPaymentsList, setReceiptPaymentsList] = useState<any[]>([]);
  const [receiptCashGiven, setReceiptCashGiven] = useState<number | undefined>();
  const [receiptChangeDue, setReceiptChangeDue] = useState<number | undefined>();
  const [turnoActivo, setTurnoActivo] = useState<CajaTurno | null>(null);
  const [fondos, setFondos] = useState<CajaFondo[]>([]);
  const [isAbrirTurnoOpen, setIsAbrirTurnoOpen] = useState(false);
  const [posPaymentMethod, setPosPaymentMethod] = useState<"Efectivo" | "TPV" | "SPEI" | "SPLIT" | "BNPL">("Efectivo");
  const [cashGiven, setCashGiven] = useState<string>("");
  const [tpvType, setTpvType] = useState("BanBajío TPV (Débito/Crédito)");
  const [tpvPlazoMsi, setTpvPlazoMsi] = useState<number | null>(null);
  const [tpvAuth, setTpvAuth] = useState("");
  const [speiRastreo, setSpeiRastreo] = useState("");
  const [bnplProvider, setBnplProvider] = useState<"KueskiPay" | "Atrato" | "Stripe">("KueskiPay");
  const [bnplReference, setBnplReference] = useState("");
  const [splitPayments, setSplitPayments] = useState<PaymentSplitItem[]>([]);
  const [paymentAmount, setPaymentAmount] = useState<string>("");
  const [paymentProvider, setPaymentProvider] = useState("Efectivo");
  const [paymentMetodoDetalle, setPaymentMetodoDetalle] = useState("Efectivo en Caja");
  const [paymentReferencia, setPaymentReferencia] = useState("");
  const [paymentMode, setPaymentMode] = useState<"directo" | "link">("directo");
  const [addingPaymentLoading, setAddingPaymentLoading] = useState(false);
  const [paymentStatusMessage, setPaymentStatusMessage] = useState("");
  const [applyCashDiscount, setApplyCashDiscount] = useState(true);
  const [cuentasBancarias, setCuentasBancarias] = useState<any[]>([]);
  const [selectedCuentaBancariaId, setSelectedCuentaBancariaId] = useState<string>("");

  useEffect(() => {
    if (empresa?.margen_refacciones_default) {
      setPartMargen(String(empresa.margen_refacciones_default));
    }
  }, [empresa?.margen_refacciones_default]);

  const loadWorkspaceData = async () => {
    if (!orderId) return;
    setLoading(true);

    const isOffline = typeof navigator !== "undefined" && !navigator.onLine;

    // Si estamos desconectados, ir DIRECTAMENTE al almacenamiento local (cero lag de red)
    if (isOffline) {
      try {
        const cached = await localDB.ordenes_activas.get(orderId);
        if (cached) {
          const raw = cached.raw_data || {};
          const fallbackOrder = {
            id: cached.id,
            empresa_id: cached.empresa_id,
            sucursal_id: cached.sucursal_id,
            folio: cached.folio,
            estado: cached.estado,
            vehiculos: raw.vehiculos || {
              placas: cached.placas,
              clientes: { nombre: cached.cliente_nombre, telefono: cached.cliente_telefono },
            },
            orden_servicio_servicios: raw.orden_servicio_servicios || [],
            orden_servicio_refacciones: raw.orden_servicio_refacciones || [],
            pagos_orden: (raw.pagos_orden || []).filter((p: any) => !p.deleted_at),
            inspecciones_dvi: raw.inspecciones_dvi || [],
            ...raw,
          };
          setOrder(fallbackOrder);
          setRecProblema(cached.notas || raw.problema_reportado || "");
          setRecDiagnostico(raw.diagnostico_tecnico || "");
          setRecNotasInternas(raw.notas || "");
          setRecBahia(raw.bahia_rampa || "");
          setRecKilometraje(String(raw.kilometraje_ingreso || ""));
          setRecGasolina(raw.nivel_gasolina || "1/2");
          setDviItems(raw.inspecciones_dvi || []);
        }

        const [cachedSrvs, cachedLlantas] = await Promise.all([
          localDB.servicios.toArray().catch(() => []),
          localDB.productos.where("tipo").equals("llanta").toArray().catch(() => []),
        ]);

        if (cachedSrvs && cachedSrvs.length > 0) {
          setAvailableServices(
            cachedSrvs.map((s) => ({
              id: s.id,
              nombre: s.nombre,
              categoria: s.categoria,
              precio: s.precio_sugerido,
              activo: true,
            }))
          );
        }

        if (cachedLlantas && cachedLlantas.length > 0) {
          setAvailableTires(
            cachedLlantas.map((l) => ({
              id: l.id,
              marca: l.marca || "Llantas",
              precio_venta: l.precio_venta,
              stock_actual: l.stock_actual,
            }))
          );
        }
      } catch (err) {
        console.warn("Fallo cargando orden localmente:", err);
      } finally {
        setLoading(false);
      }
      return;
    }

    const [
      { data: orderData, error: orderError },
      { data: mechData },
      { data: srvData },
      { data: tiresData },
      { data: providersData },
      { data: dviData },
      { data: cuentasBancariasData },
      { data: comprasProveedoresData },
    ] = await Promise.all([
      supabase
        .from("ordenes_servicio")
        .select(
          `
          *,
          clientes ( id, nombre, telefono, correo, rfc, empresa ),
          vehiculos (
            id, marca, modelo, anio, color, placas, vin, medida_oem, kilometraje_actual,
            clientes ( id, nombre, telefono, correo, rfc, empresa )
          ),
          orden_servicio_servicios (
            id, servicio_id, concepto_personalizado, mecanico_id, cantidad, horas_labor, precio_cobrado, comision_porcentaje, estatus_aprobacion, notas, paquete_operacion, es_cortesia, garantia_especifica,
            servicios_taller ( id, nombre, codigo_sku, categoria, horas_estimadas, precio, garantia_meses, condicion_promo )
          ),
          orden_servicio_refacciones (
            id, nombre, numero_parte, proveedor, cantidad, costo_unitario, margen_porcentaje, precio_unitario, subtotal, estatus_aprobacion, paquete_operacion, es_cortesia, garantia_especifica, notas, compra_proveedor_id,
            compras_proveedores (
              id, folio_ticket_nota, meses_garantia, fecha_compra, fecha_vencimiento_garantia, estatus_garantia, evidencia_url, evidencia_tipo, descripcion, monto_costo,
              proveedores ( nombre_comercial )
            )
          ),
          cotizaciones (
            id, total,
            detalles_cotizacion (
              id, cantidad, precio_unitario, subtotal, estatus_aprobacion, paquete_operacion, es_cortesia, garantia_especifica, notas,
              inventario_llantas ( id, marca, modelo_llanta, rin, ancho, perfil, stock_actual, costo_adquisicion )
            )
          ),
          pagos_orden (
            id, monto_total, proveedor_pago, metodo_detalle, referencia, estatus, external_transaction_id, comision_pasarela, fecha_pago, deleted_at, descuento_aplicado, cuenta_bancaria_id,
            cuenta_bancaria:cuentas_bancarias ( id, banco, alias, clabe, es_fiscal )
          ),
          orden_fotos_inspeccion (
            id, purgado_at
          )
        `
        )
        .eq("id", orderId)
        .single(),
      supabase
        .from("empleados")
        .select("id, nombre, color_avatar, rol, activo")
        .eq("activo", true)
        .order("nombre"),
      supabase
        .from("servicios_taller")
        .select("id, nombre, codigo_sku, categoria, horas_estimadas, precio, garantia_meses, condicion_promo, activo")
        .eq("activo", true)
        .order("nombre"),
      supabase
        .from("inventario_llantas")
        .select("id, marca, modelo_llanta, rin, ancho, perfil, stock_actual, costo_adquisicion, precio_venta")
        .order("marca"),
      supabase.from("configuracion_pagos").select("id, proveedor, activo").eq("activo", true),
      supabase
        .from("inspecciones_dvi")
        .select("*")
        .eq("orden_servicio_id", orderId)
        .order("created_at", { ascending: true }),
      supabase
        .from("cuentas_bancarias")
        .select("*")
        .eq("activo", true)
        .order("es_fiscal", { ascending: false })
        .order("alias", { ascending: true }),
      supabase
        .from("compras_proveedores")
        .select("*, proveedores(nombre_comercial)")
        .eq("orden_servicio_id", orderId)
        .order("created_at", { ascending: false }),
    ]);

    if (comprasProveedoresData) {
      setOrderCompras(comprasProveedoresData);
    }

    if (!orderError && orderData) {
      const activePagos = (orderData.pagos_orden || []).filter((p: any) => !p.deleted_at);
      const enrichedOrder = {
        ...orderData,
        orden_servicio_servicios: orderData.orden_servicio_servicios || [],
        orden_servicio_refacciones: orderData.orden_servicio_refacciones || [],
        pagos_orden: activePagos,
        inspecciones_dvi: dviData || [],
      };
      setOrder(enrichedOrder);
      setDviItems(dviData || []);
      setVisualPhotoCount(
        ((orderData as any).orden_fotos_inspeccion || []).filter(
          (f: any) => !f.purgado_at
        ).length
      );

      const validCuentas = (cuentasBancariasData as any[]) || [];
      const targetEmpresaId = orderData.empresa_id || empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294";
      const filteredCuentas = validCuentas.filter(
        (cb) => !cb.empresa_id || cb.empresa_id === targetEmpresaId
      );
      setCuentasBancarias(filteredCuentas);
      if (filteredCuentas.length > 0) {
        setSelectedCuentaBancariaId((prev) => prev || filteredCuentas[0].id);
      }

      // Cargar estaciones de trabajo activas de la empresa y sucursal
      TenantEstacionesService.obtenerEstaciones(targetEmpresaId, orderData.sucursal_id).then((estRes) => {
        if (!estRes.error && estRes.data && estRes.data.length > 0) {
          setEstacionesList(estRes.data.map((e) => e.nombre));
        }
      });

      // Init reception fields
      setRecProblema(orderData.problema_reportado || orderData.notas_recepcion || "");
      setRecDiagnostico(orderData.diagnostico_tecnico || "");
      setRecNotasInternas(orderData.notas || "");
      setRecBahia(orderData.bahia_rampa || "");
      setRecKilometraje(String(orderData.kilometraje_ingreso || ""));
      setRecGasolina(orderData.nivel_gasolina || "1/2");
      if (orderData.checklist_recepcion && typeof orderData.checklist_recepcion === "object") {
        setRecChecklist(orderData.checklist_recepcion as Record<string, boolean>);
      }
      setServiceMechanicId(orderData.mecanico_id || "");

      // Load unresolved deferred works for this vehicle
      if (orderData.vehiculo_id) {
        const { data: difData } = await supabase
          .from("trabajos_diferidos")
          .select("*")
          .eq("vehiculo_id", orderData.vehiculo_id)
          .eq("resuelto", false)
          .order("created_at", { ascending: false });
        if (difData) {
          setDeferredWorks(difData);
          setOrder((prev: any) => ({ ...prev, trabajos_diferidos: difData }));
        }
      }
    } else {
      // Fallback offline: intentar recuperar snapshot de localDB
      try {
        const cached = await localDB.ordenes_activas.get(orderId);
        if (cached) {
          const fallbackOrder = {
            id: cached.id,
            empresa_id: cached.empresa_id,
            sucursal_id: cached.sucursal_id,
            folio: cached.folio,
            estado: cached.estado,
            vehiculos: {
              placas: cached.placas,
              clientes: { nombre: cached.cliente_nombre, telefono: cached.cliente_telefono }
            },
            orden_servicio_servicios: [],
            orden_servicio_refacciones: [],
            pagos_orden: [],
            inspecciones_dvi: [],
            ...(cached.raw_data || {}),
          };
          setOrder(fallbackOrder);
          setRecProblema(cached.notas || "");
          toast.info("Orden abierta desde memoria local (Modo contingencia)");
        }
      } catch (cacheErr) {
        console.warn("No se pudo cargar orden localmente:", cacheErr);
      }
    }

    if (mechData) setMechanics(mechData);
    if (srvData) setAvailableServices(srvData);
    if (tiresData) setAvailableTires(tiresData);
    if (providersData) setActivePaymentProviders(providersData);

    // Cargar turno activo y fondos de caja oficiales
    const isCova = (empresa?.subdominio === "cova") || (empresa?.nombre_comercial || "").toLowerCase().includes("cova") || (typeof window !== "undefined" && window.location.hostname.includes("cova"));
    const targetSucId = (orderData && orderData.sucursal_id) || sucursalActiva?.id || (isCova ? "b2ad09db-0a34-4876-9ca3-d584c40bd295" : "b0000000-0000-0000-0000-000000000001");
    const targetEmpId = (orderData && orderData.empresa_id) || empresa?.id || (isCova ? "b2ad09db-0a34-4876-9ca3-d584c40bd294" : "a0000000-0000-0000-0000-000000000001");

    try {
      const [shiftRes, fondosRes] = await Promise.all([
        CajaTurnoService.obtenerTurnoActivo(targetSucId, targetEmpId),
        CajaTurnoService.obtenerFondos(targetSucId, targetEmpId),
      ]);
      setTurnoActivo(shiftRes);
      setFondos(fondosRes);
    } catch (e) {
      console.warn("Error cargando turno/fondos en workspace:", e);
    }

    setLoading(false);
  };

  useEffect(() => {
    loadWorkspaceData();
  }, [orderId]);

  // Financial & Profitability calculations (Memoized strictly to prevent re-render thrashing)
  const servicesList = useMemo(() => order?.orden_servicio_servicios || [], [order?.orden_servicio_servicios]);
  const partsList = useMemo(() => order?.orden_servicio_refacciones || [], [order?.orden_servicio_refacciones]);
  const tiresList = useMemo(() => order?.cotizaciones?.detalles_cotizacion || [], [order?.cotizaciones?.detalles_cotizacion]);
  const pagosList = useMemo(() => order?.pagos_orden || [], [order?.pagos_orden]);

  const activeServices = useMemo(() => {
    return servicesList.filter((s: any) => s.estatus_aprobacion !== "Diferido");
  }, [servicesList]);

  const activeParts = useMemo(() => {
    return partsList.filter((r: any) => r.estatus_aprobacion !== "Diferido");
  }, [partsList]);

  const activeTires = useMemo(() => {
    return tiresList.filter((t: any) => t.estatus_aprobacion !== "Diferido");
  }, [tiresList]);

  // Recomendaciones / Trabajos Pospuestos para la orden actual
  const currentDeferredServices = useMemo(() => {
    return servicesList.filter((s: any) => s.estatus_aprobacion === "Diferido");
  }, [servicesList]);

  const currentDeferredParts = useMemo(() => {
    return partsList.filter((r: any) => r.estatus_aprobacion === "Diferido");
  }, [partsList]);

  const currentDeferredTires = useMemo(() => {
    return tiresList.filter((t: any) => t.estatus_aprobacion === "Diferido");
  }, [tiresList]);

  const totalCurrentDeferredCount =
    currentDeferredServices.length + currentDeferredParts.length + currentDeferredTires.length;

  const totalCurrentDeferredAmount = useMemo(() => {
    const srv = currentDeferredServices.reduce(
      (acc: number, s: any) => acc + Number(s.precio_cobrado || 0) * Number(s.cantidad || 1),
      0
    );
    const prt = currentDeferredParts.reduce(
      (acc: number, r: any) =>
        acc + Number(r.subtotal != null ? r.subtotal : Number(r.precio_unitario || 0) * Number(r.cantidad || 1)),
      0
    );
    const tir = currentDeferredTires.reduce(
      (acc: number, t: any) =>
        acc + Number(t.subtotal != null ? t.subtotal : Number(t.precio_unitario || 0) * Number(t.cantidad || 1)),
      0
    );
    return srv + prt + tir;
  }, [currentDeferredServices, currentDeferredParts, currentDeferredTires]);

  // Trabajos diferidos históricos de visitas anteriores (excluye estrictamente lo pospuesto en la orden actual)
  const historicalDeferredWorks = useMemo(() => {
    return deferredWorks.filter(
      (dif) => String(dif.orden_origen_id || "") !== String(orderId) && !dif.resuelto
    );
  }, [deferredWorks, orderId]);

  const operationGroups = useMemo(() => {
    return groupItemsByOperation(activeTires, activeServices, activeParts);
  }, [activeTires, activeServices, activeParts]);

  const subtotalServicios = useMemo(() => {
    return activeServices.reduce(
      (acc: number, s: any) => acc + Number(s.precio_cobrado || 0) * Number(s.cantidad || 1),
      0
    );
  }, [activeServices]);

  const subtotalRefacciones = useMemo(() => {
    return activeParts.reduce((acc: number, r: any) => acc + Number(r.subtotal || 0), 0);
  }, [activeParts]);

  const costoRefacciones = useMemo(() => {
    return activeParts.reduce(
      (acc: number, r: any) => acc + Number(r.costo_unitario || 0) * Number(r.cantidad || 1),
      0
    );
  }, [activeParts]);

  const totalComprasProveedores = useMemo(() => {
    return (orderCompras || []).reduce((acc: number, c: any) => acc + Number(c.monto_costo || 0), 0);
  }, [orderCompras]);

  const costoRefaccionesOrden = totalComprasProveedores > 0 ? totalComprasProveedores : costoRefacciones;

  const subtotalLlantas = useMemo(() => {
    return activeTires.reduce((acc: number, t: any) => acc + Number(t.subtotal || 0), 0);
  }, [activeTires]);

  const costoLlantas = useMemo(() => {
    return activeTires.reduce(
      (acc: number, t: any) =>
        acc +
        Number(t.inventario_llantas?.costo_adquisicion || Number(t.precio_unitario || 0) * 0.72) *
          Number(t.cantidad || 1),
      0
    );
  }, [activeTires]);

  const comisionTecnicoTotal = useMemo(() => {
    return activeServices.reduce((acc: number, s: any) => {
      const lineTotal = Number(s.precio_cobrado || 0) * Number(s.cantidad || 1);
      const pct = Number(s.comision_porcentaje ?? 15);
      return acc + lineTotal * (pct / 100);
    }, 0);
  }, [activeServices]);

  const granTotal = useMemo(() => {
    return subtotalServicios + subtotalRefacciones + subtotalLlantas;
  }, [subtotalServicios, subtotalRefacciones, subtotalLlantas]);

  const costoTotalDirecto = useMemo(() => {
    return costoRefaccionesOrden + costoLlantas + comisionTecnicoTotal;
  }, [costoRefaccionesOrden, costoLlantas, comisionTecnicoTotal]);

  const utilidadBruta = granTotal - costoTotalDirecto;
  const margenBrutoPct = granTotal > 0 ? (utilidadBruta / granTotal) * 100 : 0;

  const totalPagado = useMemo(() => {
    return pagosList
      .filter((p: any) => (p.estatus === "Aprobado" || p.estatus === "COMPLETADO") && !p.deleted_at)
      .reduce((acc: number, p: any) => acc + Number(p.monto_total || 0), 0);
  }, [pagosList]);

  const totalDescuentosEnPagos = useMemo(() => {
    return pagosList
      .filter((p: any) => (p.estatus === "Aprobado" || p.estatus === "COMPLETADO") && !p.deleted_at)
      .reduce((acc: number, p: any) => acc + Number(p.descuento_aplicado || 0), 0);
  }, [pagosList]);

  const totalDescuentoOrden = Math.max(Number(order?.descuento_efectivo_monto || 0), totalDescuentosEnPagos);
  const saldoPendiente = Math.max(0, granTotal - totalPagado - totalDescuentoOrden);

  // Motor de Precios Modo Cova (Sobretasa Tarjeta +4.3% redondeada a la decena superior en refacciones)
  const tieneRefacciones = (activeParts.length + activeTires.length) > 0;

  const precioTarjetaCalculado = useMemo(() => {
    if (!ENABLE_PROMO_AND_CARD_DIFF_PRICING) return granTotal;
    return calcularTotalTarjeta({
      monto: granTotal,
      porcentaje: Number(empresa?.tarjeta_ajuste_porcentaje ?? 4.3),
      tieneRefacciones,
    });
  }, [granTotal, empresa?.tarjeta_ajuste_porcentaje, tieneRefacciones]);

  const montoTarjetaPendiente = useMemo(() => {
    if (!ENABLE_PROMO_AND_CARD_DIFF_PRICING) return saldoPendiente;
    return calcularTotalTarjeta({
      monto: saldoPendiente,
      porcentaje: Number(empresa?.tarjeta_ajuste_porcentaje ?? 4.3),
      tieneRefacciones,
    });
  }, [saldoPendiente, empresa?.tarjeta_ajuste_porcentaje, tieneRefacciones]);

  // POS Cash Discount & Tender calculations (deshabilitado temporalmente cuando ENABLE_PROMO_AND_CARD_DIFF_PRICING = false)
  const hasCashDiscount =
    ENABLE_PROMO_AND_CARD_DIFF_PRICING &&
    Boolean(
      empresa?.descuento_efectivo_habilitado && Number(empresa?.descuento_efectivo_porcentaje || 0) > 0
    );
  const cashDiscountPct = hasCashDiscount ? Number(empresa?.descuento_efectivo_porcentaje) : 0;
  const cashAhorro = (hasCashDiscount && applyCashDiscount && saldoPendiente > 0)
    ? Math.round((saldoPendiente * (cashDiscountPct / 100)) * 100) / 100
    : 0;
  const cashTotalPorCobrar = Math.max(0, Number((saldoPendiente - cashAhorro).toFixed(2)));

  const cashGivenVal = cashGiven === "" ? 0 : parseFloat(cashGiven) || 0;
  const cashChangeVal = Math.max(0, cashGivenVal - cashTotalPorCobrar);
  const cashFaltanteVal = Math.max(0, cashTotalPorCobrar - cashGivenVal);

  useEffect(() => {
    if (posPaymentMethod === "SPLIT" && splitPayments.length === 0 && saldoPendiente > 0) {
      const mitad = Math.round((saldoPendiente / 2) * 100) / 100;
      const f1 = fondos.find((f) => f.tipo === "OPERATIVO") || fondos[0];
      setSplitPayments([
        {
          id: "sp-1",
          metodo: "Efectivo",
          monto: mitad,
          montoRecibido: mitad,
          cambio: 0,
          cajaFondoId: f1?.id,
          detalle: "Efectivo en Mostrador",
        },
        {
          id: "sp-2",
          metodo: "Tarjeta",
          monto: Number((saldoPendiente - mitad).toFixed(2)),
          detalle: "BanBajío Tarjeta (TPV)",
        },
      ]);
    }
  }, [posPaymentMethod, saldoPendiente, fondos]);

  // Live Buyout Margin Calculator values (Bidireccional)
  const numericCosto = parseFloat(partCostoUnitario) || 0;
  const numericMargen = parseFloat(partMargen) || 0;
  const numericCant = Math.max(1, Number(partCantidad) || 1);
  const calcPrecioUnitario = partPrecioVentaManual !== ""
    ? (parseFloat(partPrecioVentaManual) || 0)
    : Math.round(numericCosto * (1 + numericMargen / 100) * 100) / 100;
  const calcSubtotal = Math.round(calcPrecioUnitario * numericCant * 100) / 100;
  const calcUtilidad = Math.round((calcSubtotal - numericCosto * numericCant) * 100) / 100;

  const handleCostoPartChange = (val: string) => {
    setPartCostoUnitario(val);
    const c = parseFloat(val) || 0;
    if (c > 0 && numericMargen > 0) {
      const p = Math.round(c * (1 + numericMargen / 100) * 100) / 100;
      setPartPrecioVentaManual(String(p));
    }
  };

  const handleMargenPartChange = (val: string) => {
    setPartMargen(val);
    const m = parseFloat(val) || 0;
    if (numericCosto > 0) {
      const p = Math.round(numericCosto * (1 + m / 100) * 100) / 100;
      setPartPrecioVentaManual(String(p));
    }
  };

  const handlePrecioVentaPartChange = (val: string) => {
    setPartPrecioVentaManual(val);
    const p = parseFloat(val) || 0;
    if (numericCosto > 0 && p > 0) {
      const m = Math.round(((p - numericCosto) / numericCosto) * 100 * 10) / 10;
      setPartMargen(String(m));
    }
  };

  // Cálculo bidireccional en Alta Rápida de Refacciones (Precio Unitario <-> Subtotal)
  const handlePartPrecioUnitarioChange = (val: string) => {
    setPartPrecioVentaManual(val);
    setLastPartPriceEdited("unit");
    const pu = parseFloat(val);
    const q = Math.max(1, Number(partCantidad) || 1);
    if (!isNaN(pu) && pu > 0) {
      const sub = Math.round(pu * q * 100) / 100;
      setPartSubtotalManual(String(sub));
    } else if (val === "") {
      setPartSubtotalManual("");
    }
  };

  const handlePartSubtotalChange = (val: string) => {
    setPartSubtotalManual(val);
    setLastPartPriceEdited("subtotal");
    const sub = parseFloat(val);
    const q = Math.max(1, Number(partCantidad) || 1);
    if (!isNaN(sub) && sub > 0) {
      const pu = Math.round((sub / q) * 100) / 100;
      setPartPrecioVentaManual(String(pu));
    } else if (val === "") {
      setPartPrecioVentaManual("");
    }
  };

  const handlePartCantidadChange = (val: string) => {
    setPartCantidad(val);
    const q = Math.max(1, Number(val) || 1);
    if (lastPartPriceEdited === "subtotal" && partSubtotalManual) {
      const sub = parseFloat(partSubtotalManual);
      if (!isNaN(sub) && sub > 0) {
        setPartPrecioVentaManual(String(Math.round((sub / q) * 100) / 100));
      }
    } else if (partPrecioVentaManual) {
      const pu = parseFloat(partPrecioVentaManual);
      if (!isNaN(pu) && pu > 0) {
        setPartSubtotalManual(String(Math.round(pu * q * 100) / 100));
      }
    }
  };

  const handleServicePriceChange = (val: string) => {
    setLastServicePriceEdited("unit");
    setServicePrice(val);
    const pu = parseFloat(val);
    const q = Math.max(1, Number(serviceCantidad) || 1);
    if (!isNaN(pu) && pu > 0) {
      setServiceIsCortesia(false);
      setServiceTotalManual(String(Math.round(pu * q * 100) / 100));
    } else if (pu === 0) {
      setServiceIsCortesia(true);
      setServiceTotalManual("0");
    } else if (val === "") {
      setServiceIsCortesia(false);
      setServiceTotalManual("");
    }
  };

  const handleServiceTotalChange = (val: string) => {
    setLastServicePriceEdited("subtotal");
    setServiceTotalManual(val);
    const sub = parseFloat(val);
    const q = Math.max(1, Number(serviceCantidad) || 1);
    if (!isNaN(sub) && sub > 0) {
      setServiceIsCortesia(false);
      setServicePrice(String(Math.round((sub / q) * 100) / 100));
    } else if (sub === 0) {
      setServiceIsCortesia(true);
      setServicePrice("0");
    } else if (val === "") {
      setServiceIsCortesia(false);
      setServicePrice("");
    }
  };

  const handleServiceCantidadChange = (val: string) => {
    setServiceCantidad(val);
    const q = Math.max(1, Number(val) || 1);
    if (lastServicePriceEdited === "subtotal" && serviceTotalManual) {
      const sub = parseFloat(serviceTotalManual);
      if (!isNaN(sub) && sub >= 0) {
        setServicePrice(String(Math.round((sub / q) * 100) / 100));
      }
    } else if (servicePrice) {
      const pu = parseFloat(servicePrice);
      if (!isNaN(pu) && pu >= 0) {
        setServiceTotalManual(String(Math.round(pu * q * 100) / 100));
      }
    }
  };

  const handleSelectProveedor = (provIdOrName: string) => {
    const found = proveedoresCatalogo.find((p) => p.id === provIdOrName || p.nombre_comercial === provIdOrName);
    if (found) {
      setSelectedProveedorId(found.id);
      setPartProveedor(found.nombre_comercial);
      if (found.meses_garantia_default) {
        setPartMesesGarantia(found.meses_garantia_default);
      }
    } else {
      setSelectedProveedorId("");
      setPartProveedor(provIdOrName);
    }
  };

  // Live Just-in-Time Tire Calculator & Express Parser
  const parseMedidaExpress = (input: string) => {
    setJitMedidaExpress(input);
    const cleaned = input.trim().replace(/\s+/g, "");

    // 1. Detectar marcas en el texto copiado (ej. "205/55R16 Michelin" o "225 65 17 Linglong")
    const brandCandidates = [
      "Michelin", "Bridgestone", "Continental", "Goodyear", "Pirelli", "Hankook",
      "Tornel", "Firestone", "Yokohama", "Kumho", "Nexen", "Goodride", "Linglong",
      "BFGoodrich", "Toyo", "Cooper", "Falken", "General", "Dunlop", "Maxxis",
      "Royal Black", "Haida", "Waterfall", "Westlake"
    ];
    let detectedBrand = "";
    for (const b of brandCandidates) {
      if (new RegExp(`\\b${b}\\b`, "i").test(input)) {
        detectedBrand = b;
        setJitMarca(b);
        break;
      }
    }

    // 2. Medidas milimétricas estándar (ej. 205/55R16, 225-65-17, 265 70 17)
    const match = cleaned.match(/(\d{3})[\/\-]??(\d{2})[rR\/\-]??(\d{2})/i);
    if (match) {
      const a = parseInt(match[1]);
      const p = parseInt(match[2]);
      const r = parseInt(match[3]);
      if (a >= 135 && a <= 335) setJitAncho(a);
      if (p >= 25 && p <= 85) setJitPerfil(p);
      if (r >= 12 && r <= 24) setJitRin(r);
    } else {
      // 3. Medidas de flotación en pulgadas (ej. 33x12.50R15, 35x12.50R17, 31x10.50R15)
      const matchFlot = cleaned.match(/(\d{2})x(\d{2}(?:\.\d{1,2})?)[rR](\d{2})/i);
      if (matchFlot) {
        const diam = parseInt(matchFlot[1]);
        const anchoFlot = Math.round(parseFloat(matchFlot[2]));
        const r = parseInt(matchFlot[3]);
        setJitAncho(diam);
        setJitPerfil(anchoFlot);
        setJitRin(r);
      }
    }

    // 4. Extraer modelo limpio (quitando medida y marca detectada)
    let remainder = input
      .replace(/(\d{3})\s*[\/\-]?\s*(\d{2})\s*[rR\/\-]?\s*(\d{2})/gi, "")
      .replace(/(\d{2})x(\d{2}(?:\.\d{1,2})?)[rR](\d{2})/gi, "")
      .trim();
    if (detectedBrand) {
      remainder = remainder.replace(new RegExp(`\\b${detectedBrand}\\b`, "i"), "").trim();
      setJitModelo(remainder || "Sobre Pedido");
    } else if (remainder) {
      const parts = remainder.split(/\s+/);
      setJitMarca(parts[0]);
      setJitModelo(parts.slice(1).join(" ") || "Sobre Pedido");
    } else {
      setJitMarca("Sobre Pedido");
      setJitModelo("Sobre Pedido");
    }
  };

  const numericJitCosto = parseFloat(jitCostoUnitario) || 0;
  const numericJitMargen = parseFloat(jitMargen) || 0;
  const numericJitCant = Math.max(1, Number(jitCantidad) || 1);

  const handleJitCostoChange = (val: string) => {
    setJitCostoUnitario(val);
    const c = parseFloat(val) || 0;
    const m = parseFloat(jitMargen) || 0;
    if (c > 0) {
      const p = Math.round(c * (1 + m / 100) * 100) / 100;
      setJitPrecioVentaUnitario(String(p));
    }
  };

  const handleJitMargenChange = (val: string) => {
    setJitMargen(val);
    const m = parseFloat(val) || 0;
    const c = parseFloat(jitCostoUnitario) || 0;
    if (c > 0) {
      const p = Math.round(c * (1 + m / 100) * 100) / 100;
      setJitPrecioVentaUnitario(String(p));
    }
  };

  const handleJitPrecioVentaChange = (val: string) => {
    setJitPrecioVentaUnitario(val);
    const p = parseFloat(val) || 0;
    const c = parseFloat(jitCostoUnitario) || 0;
    if (c > 0 && p > 0) {
      const m = Math.round(((p - c) / c) * 1000) / 10;
      setJitMargen(String(m));
    }
    if (val === "") {
      setJitPrecioTotal("");
    } else {
      const total = Math.round(p * numericJitCant * 100) / 100;
      setJitPrecioTotal(String(total));
    }
  };

  const handleJitPrecioTotalChange = (val: string) => {
    setJitPrecioTotal(val);
    const total = parseFloat(val) || 0;
    if (val === "") {
      setJitPrecioVentaUnitario("");
      return;
    }
    const unit = numericJitCant > 0 ? Math.round((total / numericJitCant) * 100) / 100 : 0;
    setJitPrecioVentaUnitario(String(unit));
    const c = parseFloat(jitCostoUnitario) || 0;
    if (c > 0 && unit > 0) {
      const m = Math.round(((unit - c) / c) * 1000) / 10;
      setJitMargen(String(m));
    }
  };

  const handleJitCantidadChange = (val: string) => {
    const qty = Math.max(1, parseInt(val, 10) || 1);
    setJitCantidad(qty);
    const unit = parseFloat(jitPrecioVentaUnitario) || 0;
    if (jitPrecioVentaUnitario !== "" && unit >= 0) {
      const total = Math.round(unit * qty * 100) / 100;
      setJitPrecioTotal(String(total));
    } else {
      const total = parseFloat(jitPrecioTotal) || 0;
      if (jitPrecioTotal !== "" && total > 0) {
        const nextUnit = Math.round((total / qty) * 100) / 100;
        setJitPrecioVentaUnitario(String(nextUnit));
      }
    }
  };

  const calcJitPrecioUnitario = parseFloat(jitPrecioVentaUnitario) || Math.round(numericJitCosto * (1 + numericJitMargen / 100) * 100) / 100;
  const calcJitSubtotal = Math.round(calcJitPrecioUnitario * numericJitCant * 100) / 100;
  const calcJitUtilidad = Math.round((calcJitSubtotal - numericJitCosto * numericJitCant) * 100) / 100;

  // Accelerator 1: Vehicle OEM Tire Size Inference
  const veh = order?.vehiculos;
  const suggestedOemSize = veh?.medida_oem || inferOemTireSize(veh?.marca, veh?.modelo);

  // Accelerator 2: Live Typeahead Size Suggestions
  const allDistinctSizes = useMemo(() => {
    const sizes = new Set<string>();
    POPULAR_TIRE_SIZES.forEach((s) => sizes.add(s));
    availableTires.forEach((t) => {
      if (t.ancho && t.perfil && t.rin) {
        sizes.add(`${t.ancho}/${t.perfil}R${t.rin}`);
      }
    });
    return Array.from(sizes);
  }, [availableTires]);

  const serviceCatalogSelectOptions = useMemo(() => {
    return [
      { value: "", label: "Elegir del catálogo..." },
      ...availableServices.map((s) => ({
        value: s.id,
        label: s.nombre,
        description: `$${Number(s.precio).toLocaleString("es-MX")}${
          s.categoria ? ` · ${s.categoria}` : ""
        }`,
        keywords: `${s.nombre} ${s.categoria || ""} ${s.precio}`,
      })),
    ];
  }, [availableServices]);

  const tireCatalogSelectOptions = useMemo(() => {
    return [
      { value: "", label: "Seleccionar medida y modelo del catálogo..." },
      ...availableTires.map((t) => {
        const medida = `${t.ancho}/${t.perfil} R${t.rin}`;
        const stockText =
          Number(t.stock_actual) > 0 ? `Stock: ${t.stock_actual}` : "Sobre Pedido / JIT";
        return {
          value: t.id,
          label: `${t.marca} ${t.modelo_llanta} (${medida})`,
          description: `${stockText} · $${Number(t.precio_venta).toLocaleString("es-MX")}`,
          keywords: `${t.marca} ${t.modelo_llanta} ${medida} ${t.ancho}${t.perfil}${t.rin}`,
        };
      }),
    ];
  }, [availableTires]);

  const matchingSizes = useMemo(() => {
    const q = jitMedidaExpress.trim().replace(/[\s\/\-R]/gi, "").toLowerCase();
    if (!q || q.length < 2) return [];
    return allDistinctSizes
      .filter((s) => {
        const cleanS = s.replace(/[\s\/\-R]/gi, "").toLowerCase();
        return cleanS.includes(q) && cleanS !== q;
      })
      .slice(0, 5);
  }, [jitMedidaExpress, allDistinctSizes]);

  // Accelerator 3: 3-Tier Presets (Económica / Calidad / Premium)
  const tierPresets = useMemo(() => {
    const exactTires = availableTires.filter(
      (t) =>
        Number(t.ancho) === Number(jitAncho) &&
        Number(t.perfil) === Number(jitPerfil) &&
        Number(t.rin) === Number(jitRin)
    );

    const ecoBrands = ["tornel", "goodride", "linglong", "westlake", "haida", "waterfall", "royal black", "blackhawk", "triangle", "sunfull"];
    const midBrands = ["continental", "firestone", "hankook", "kumho", "nexen", "yokohama", "toyo", "dunlop", "general"];
    const premBrands = ["michelin", "bridgestone", "pirelli", "goodyear", "bfgoodrich"];

    const foundEco = exactTires.find((t) =>
      ecoBrands.some((b) => (t.marca || "").toLowerCase().includes(b))
    );
    const foundMid = exactTires.find((t) =>
      midBrands.some((b) => (t.marca || "").toLowerCase().includes(b))
    );
    const foundPrem = exactTires.find((t) =>
      premBrands.some((b) => (t.marca || "").toLowerCase().includes(b))
    );

    const baseCost = Math.round(900 + Math.max(0, Number(jitRin || 16) - 13) * 320);

    const ecoPreset = foundEco
      ? {
          marca: foundEco.marca,
          modelo: foundEco.modelo_llanta,
          costo: Number(foundEco.costo_adquisicion || 0),
          precio: Number(foundEco.precio_venta || 0),
          margen:
            Number(foundEco.costo_adquisicion) > 0
              ? Math.round(
                  ((Number(foundEco.precio_venta) - Number(foundEco.costo_adquisicion)) /
                    Number(foundEco.costo_adquisicion)) *
                    100
                )
              : 25,
          tipo_terreno: foundEco.tipo_terreno || "HT",
          badge: "Económica",
          source: "Catálogo",
        }
      : {
          marca: "Tornel",
          modelo: "Turbo / Real",
          costo: Math.round(baseCost * 0.85),
          precio: Math.round(baseCost * 0.85 * 1.25),
          margen: 25,
          tipo_terreno: "HT",
          badge: "Económica",
          source: "Estimado JIT",
        };

    const midPreset = foundMid
      ? {
          marca: foundMid.marca,
          modelo: foundMid.modelo_llanta,
          costo: Number(foundMid.costo_adquisicion || 0),
          precio: Number(foundMid.precio_venta || 0),
          margen:
            Number(foundMid.costo_adquisicion) > 0
              ? Math.round(
                  ((Number(foundMid.precio_venta) - Number(foundMid.costo_adquisicion)) /
                    Number(foundMid.costo_adquisicion)) *
                    100
                )
              : 25,
          tipo_terreno: foundMid.tipo_terreno || "HT",
          badge: "Calidad",
          source: "Catálogo",
        }
      : {
          marca: "Continental",
          modelo: "ProContact TX",
          costo: Math.round(baseCost * 1.25),
          precio: Math.round(baseCost * 1.25 * 1.25),
          margen: 25,
          tipo_terreno: "HT",
          badge: "Calidad",
          source: "Estimado JIT",
        };

    const premPreset = foundPrem
      ? {
          marca: foundPrem.marca,
          modelo: foundPrem.modelo_llanta,
          costo: Number(foundPrem.costo_adquisicion || 0),
          precio: Number(foundPrem.precio_venta || 0),
          margen:
            Number(foundPrem.costo_adquisicion) > 0
              ? Math.round(
                  ((Number(foundPrem.precio_venta) - Number(foundPrem.costo_adquisicion)) /
                    Number(foundPrem.costo_adquisicion)) *
                    100
                )
              : 25,
          tipo_terreno: foundPrem.tipo_terreno || "HT",
          badge: "Premium",
          source: "Catálogo",
        }
      : {
          marca: "Michelin",
          modelo: "Primacy 4",
          costo: Math.round(baseCost * 1.7),
          precio: Math.round(baseCost * 1.7 * 1.25),
          margen: 25,
          tipo_terreno: "HT",
          badge: "Premium",
          source: "Estimado JIT",
        };

    return { eco: ecoPreset, mid: midPreset, prem: premPreset };
  }, [availableTires, jitAncho, jitPerfil, jitRin]);

  const handleApplyTierPreset = (preset: any) => {
    setJitMarca(preset.marca);
    setJitModelo(preset.modelo);
    setJitCostoUnitario(String(preset.costo));
    setJitMargen(String(preset.margen));
    setJitPrecioVentaUnitario(String(preset.precio));
    if (preset.tipo_terreno) setJitTipoTerreno(preset.tipo_terreno);
  };

  // Accelerator 4: WhatsApp Tire Quote Generator
  const buildWhatsAppTireQuoteText = () => {
    const clienteNombre = order?.vehiculos?.clientes?.nombre || "Cliente";
    const vehiculoDesc = `${order?.vehiculos?.marca || "Vehículo"} ${order?.vehiculos?.modelo || ""}`.trim();
    const placas = order?.vehiculos?.placas ? ` (${order?.vehiculos?.placas})` : "";
    const tallerNombre = empresa?.nombre_comercial || "Cova Tires - Taller y Llantas";
    const folioDisplay = `#${1000 + Number(order?.folio || 1)}`;

    let lines: string[] = [];
    lines.push(`🛞 *Cotización de Neumáticos | ${tallerNombre}*`);
    lines.push(`¡Hola *${clienteNombre}*! Te compartimos la cotización preparada para tu *${vehiculoDesc}${placas}*:\n`);

    if (activeTires.length > 0) {
      activeTires.forEach((item: any, idx: number) => {
        const llanta = item.inventario_llantas;
        const cant = Number(item.cantidad || 1);
        const pUnit = Number(item.precio_unitario || 0);
        const sub = Number(item.subtotal || pUnit * cant);
        const medida = llanta ? `${llanta.ancho}/${llanta.perfil} R${llanta.rin}` : `${jitAncho}/${jitPerfil} R${jitRin}`;
        const marcaMod = llanta ? `${llanta.marca} ${llanta.modelo_llanta}` : "Neumático";

        lines.push(`*Opción ${idx + 1}:* ${marcaMod}`);
        lines.push(`• Medida: *${medida}*`);
        lines.push(`• Cantidad: ${cant} neumático(s)`);
        lines.push(`• Precio unitario: $${pUnit.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN`);
        lines.push(`• Subtotal: *$${sub.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN*\n`);
      });
    } else {
      lines.push(`*Opción Cotizada:* ${jitMarca} ${jitModelo}`);
      lines.push(`• Medida: *${jitAncho}/${jitPerfil} R${jitRin}*`);
      lines.push(`• Cantidad: ${numericJitCant} neumático(s)`);
      lines.push(`• Precio unitario: $${calcJitPrecioUnitario.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN`);
      lines.push(`• Total estimado: *$${calcJitSubtotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN*\n`);
    }

    lines.push(`✅ *Servicio incluye:*`);
    lines.push(`• Montaje profesional y válvulas nuevas`);
    lines.push(`• Balanceo computarizado de alta precisión`);
    lines.push(`• Garantía por escrito contra defecto de fábrica`);
    lines.push(`\n📍 *Cova Tires* | Folio de Orden: *${folioDisplay}*`);
    lines.push(`¿Deseas que te las reservemos de inmediato? Quedamos a tus órdenes.`);

    return lines.join("\n");
  };

  const handleCopyWhatsAppTireQuote = async () => {
    const text = buildWhatsAppTireQuoteText();
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedWhatsAppTireQuote(true);
        setTimeout(() => setCopiedWhatsAppTireQuote(false), 2500);
      } else {
        alert("Cotización:\n\n" + text);
      }
    } catch (err) {
      console.error("Clipboard copy failed:", err);
    }
  };

  const handleSendWhatsAppTireQuoteDirect = () => {
    const rawPhone = order?.vehiculos?.clientes?.telefono || "";
    const cleanPhone = rawPhone.replace(/\D/g, "");
    if (!cleanPhone || cleanPhone.length < 10) {
      alert("El cliente no tiene un teléfono celular válido registrado para WhatsApp.");
      return;
    }
    const text = buildWhatsAppTireQuoteText();
    window.open(`https://wa.me/52${cleanPhone.slice(-10)}?text=${encodeURIComponent(text)}`, "_blank");
  };

  // Handlers for Order Header
  const handleUpdateStatus = async (newStatus: string) => {
    const res = await ConcurrencyService.actualizarOrdenConcurrente({
      ordenId: orderId,
      expectedVersion: order?.version ?? 1,
      payload: { estado: newStatus },
    });
    if (!res.success) {
      if (res.conflict) {
        alert(res.message || "Conflicto de concurrencia al actualizar estado");
        await loadWorkspaceData();
      }
      return;
    }
    setOrder((prev: any) => ({ ...prev, estado: newStatus, version: res.nuevo_version ?? ((prev.version || 1) + 1) }));
    onUpdate();
  };

  const handleInitiateDelivery = async () => {
    if (saldoPendiente > 0.01) {
      setIsDeliveryWithBalanceModalOpen(true);
      return;
    }
    await executeDelivery();
  };

  const executeDelivery = async (notaCredito?: string) => {
    setIsDeliveringLoading(true);
    try {
      if (notaCredito) {
        const updatePayload: any = {
          estado: "Entregado",
          sub_estado: "Entregado",
        };
        const extraNote = `[Salida a Crédito/Flotilla: ${notaCredito} · Saldo Pendiente: ${saldoPendiente.toLocaleString("es-MX", { minimumFractionDigits: 2 })}]`;
        updatePayload.notas = order.notas ? `${order.notas}\n${extraNote}` : extraNote;

        const { error: delivErr } = await supabase
          .from("ordenes_servicio")
          .update(updatePayload)
          .eq("id", orderId);

        if (delivErr) {
          throw delivErr;
        }

        await localDB.ordenes_activas.update(orderId, { estado: "Entregado" }).catch(() => {});

        toast.warning(
          `Vehículo entregado con saldo pendiente de ${saldoPendiente.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN registrado a crédito/flotilla.`
        );
      } else {
        await handleUpdateStatus("Entregado");
        await handleUpdateSubStatus("Entregado");
        toast.success("Vehículo entregado al cliente con éxito.");
      }
      setIsDeliveryWithBalanceModalOpen(false);
      onClose();
    } catch (err: any) {
      toast.error("Error al entregar vehículo: " + (err.message || err));
    } finally {
      setIsDeliveringLoading(false);
    }
  };

  const handleCancelOrder = async () => {
    if (totalPagado > 0.01) {
      toast.error("Esta orden tiene pagos activos. Anula los pagos en Caja antes de cancelarla.");
      return;
    }
    const reason = cancelReason.trim() || "Cancelada desde tablero";
    setIsCancellingOrder(true);
    try {
      const cancelNote = `[CANCELADA: ${reason}]`;
      const updatedNotas = order?.notas_recepcion
        ? `${order.notas_recepcion}\n${cancelNote}`
        : cancelNote;

      const { error } = await supabase
        .from("ordenes_servicio")
        .update({
          estado: "Cancelado",
          sub_estado: "Cancelado",
          notas_recepcion: updatedNotas,
        })
        .eq("id", orderId);

      if (error) {
        toast.error("No se pudo cancelar la orden: " + (error.message || "Error en base de datos"));
        return;
      }

      await localDB.ordenes_activas.update(orderId, { estado: "Cancelado" }).catch(() => {});
      setIsCancelConfirmOpen(false);
      toast.success("Cita / orden cancelada correctamente.");
      onUpdate();
      onClose();
    } catch (err: any) {
      toast.error("Error al cancelar la orden: " + (err?.message || err));
    } finally {
      setIsCancellingOrder(false);
    }
  };

  const handleUpdateSubStatus = async (newSubStatus: string) => {
    const { error } = await supabase
      .from("ordenes_servicio")
      .update({ sub_estado: newSubStatus })
      .eq("id", orderId);
    if (!error) {
      setOrder((prev: any) => ({ ...prev, sub_estado: newSubStatus }));
      onUpdate();
    }
  };

  const handleUpdateMechanic = async (mechanicId: string) => {
    const val = mechanicId === "" ? null : mechanicId;
    const { error } = await supabase
      .from("ordenes_servicio")
      .update({ mecanico_id: val })
      .eq("id", orderId);
    if (!error) {
      setOrder((prev: any) => ({ ...prev, mecanico_id: val }));
      setServiceMechanicId(val || "");
      onUpdate();
    }
  };

  const handleUpdateBahia = async (newBahia: string) => {
    const val = newBahia === "" ? null : newBahia;
    const { error } = await supabase
      .from("ordenes_servicio")
      .update({ bahia_rampa: val })
      .eq("id", orderId);
    if (!error) {
      setOrder((prev: any) => ({ ...prev, bahia_rampa: val }));
      setRecBahia(val || "");
      toast.success("Estación de trabajo actualizada");
      onUpdate();
    } else {
      toast.error("Error al actualizar la estación");
    }
  };

  // Handler: Add Deferred Work to Current Order
  const handleAddDeferredToOrder = async (dif: any) => {
    // Check if there is a matching service in servicios_taller
    const matchedService = availableServices.find(
      (s) =>
        s.nombre.toLowerCase().includes(dif.concepto.toLowerCase()) ||
        dif.concepto.toLowerCase().includes(s.nombre.toLowerCase())
    );

    if (matchedService) {
      const mech = mechanics.find((m) => m.id === (order.mecanico_id || serviceMechanicId));
      const { data: newSrv } = await supabase
        .from("orden_servicio_servicios")
        .insert({
          orden_servicio_id: orderId,
          servicio_id: matchedService.id,
          mecanico_id: order.mecanico_id || null,
          cantidad: 1,
          horas_labor: matchedService.horas_estimadas || 1.0,
          precio_cobrado: dif.costo_estimado || matchedService.precio,
          comision_porcentaje: mech?.comision_porcentaje ?? 15,
          estatus_aprobacion: "Aprobado",
          notas: `Recuperado de trabajo diferido: ${dif.concepto}`,
        })
        .select(
          "id, servicio_id, mecanico_id, cantidad, horas_labor, precio_cobrado, comision_porcentaje, estatus_aprobacion, notas, servicios_taller(id, nombre, codigo_sku, categoria, horas_estimadas, precio)"
        )
        .single();

      if (newSrv) {
        setOrder((prev: any) => ({
          ...prev,
          orden_servicio_servicios: [...(prev.orden_servicio_servicios || []), newSrv],
        }));
      }
    } else {
      // Insert as Buyout / Part in orden_servicio_refacciones
      const precioVenta = Number(dif.costo_estimado || 1200);
      const margenDefault = Number(empresa?.margen_refacciones_default ?? 35);
      const costoEst = Math.round((precioVenta / (1 + margenDefault / 100)) * 100) / 100;

      const { data: newPart } = await supabase
        .from("orden_servicio_refacciones")
        .insert({
          orden_servicio_id: orderId,
          nombre: dif.concepto,
          numero_parte: "DIF-REC",
          proveedor: "AutoZone Comercial",
          cantidad: 1,
          costo_unitario: costoEst,
          margen_porcentaje: margenDefault,
          precio_unitario: precioVenta,
          subtotal: precioVenta,
          estatus_aprobacion: "Aprobado",
        })
        .select("*")
        .single();

      if (newPart) {
        setOrder((prev: any) => ({
          ...prev,
          orden_servicio_refacciones: [...(prev.orden_servicio_refacciones || []), newPart],
        }));
      }
    }

    await supabase.from("trabajos_diferidos").update({ resuelto: true }).eq("id", dif.id);
    setDeferredWorks((prev) => prev.filter((item) => item.id !== dif.id));
    onUpdate();
  };

  // Handlers for Labor (Mano de Obra)
  const handleSelectCatalogService = (srvId: string) => {
    setSelectedServiceId(srvId);
    const srv = availableServices.find((s) => s.id === srvId);
    if (srv) {
      setServiceCustomNombre(srv.nombre);
      const unit = Number(srv.precio || 0);
      setServicePrice(String(unit));
      setServiceCantidad("1");
      setServiceTotalManual(unit > 0 ? String(unit) : "");
      setLastServicePriceEdited("unit");
      if (srv.categoria) setServicePackage(srv.categoria);
    }
    const mech = mechanics.find((m) => m.id === (serviceMechanicId || order?.mecanico_id));
    if (mech?.comision_porcentaje) {
      setServiceCommission(String(mech.comision_porcentaje));
    }
  };

  const handleAddService = async () => {
    const selectedCatalogSrv = availableServices.find((s) => s.id === selectedServiceId);
    const finalNombre = serviceCustomNombre.trim() || selectedCatalogSrv?.nombre;
    if (!finalNombre) {
      toast.error("Ingresa el nombre o concepto de la mano de obra");
      return;
    }

    setAddingServiceLoading(true);

    let activeServiceId = selectedServiceId;
    const isCova = (empresa?.subdominio === "cova") || (empresa?.nombre_comercial || "").toLowerCase().includes("cova");
    const targetEmpId = order?.empresa_id || empresa?.id || (isCova ? "b2ad09db-0a34-4876-9ca3-d584c40bd294" : "a0000000-0000-0000-0000-000000000001");

    const finalCantidad = Math.max(1, parseInt(serviceCantidad, 10) || 1);
    const parsedUnit = parseFloat(servicePrice);
    const parsedTotal = parseFloat(serviceTotalManual);
    const resolvedUnit = !isNaN(parsedUnit) && parsedUnit >= 0
      ? parsedUnit
      : !isNaN(parsedTotal) && parsedTotal > 0
      ? Math.round((parsedTotal / finalCantidad) * 100) / 100
      : 0;
    const finalPrice = serviceIsCortesia ? 0.0 : resolvedUnit;
    const finalHours = Number(selectedCatalogSrv?.horas_estimadas) || 1.0;
    const finalPackage = servicePackage || "Mantenimiento y Servicios Generales";

    // Si el usuario eligió guardar en catálogo y no existía en availableServices
    if (guardarEnCatalogo && !activeServiceId) {
      try {
        const { data: newCatalogSrv } = await supabase
          .from("servicios_taller")
          .insert({
            nombre: finalNombre,
            precio: finalPrice,
            horas_estimadas: finalHours,
            categoria: finalPackage,
            empresa_id: targetEmpId,
            activo: true,
          })
          .select("id")
          .single();

        if (newCatalogSrv) {
          activeServiceId = newCatalogSrv.id;
          const { data: refreshedSrvs } = await supabase.from("servicios_taller").select("*").eq("activo", true).order("nombre");
          if (refreshedSrvs) setAvailableServices(refreshedSrvs);
        }
      } catch (catErr) {
        console.warn("Guardando servicio directo en orden:", catErr);
      }
    }

    const payload = {
      orden_servicio_id: orderId,
      servicio_id: activeServiceId || null,
      concepto_personalizado: finalNombre,
      mecanico_id: serviceMechanicId || order.mecanico_id || null,
      cantidad: finalCantidad,
      horas_labor: finalHours,
      precio_cobrado: finalPrice,
      comision_porcentaje: parseFloat(serviceCommission) || 15,
      estatus_aprobacion: "Aprobado",
      notas: serviceNotes.trim() || null,
      paquete_operacion: finalPackage,
      es_cortesia: serviceIsCortesia,
    };

    const isOffline = typeof navigator !== "undefined" && !navigator.onLine;

    if (isOffline) {
      const localId = crypto.randomUUID();
      const localServiceItem = {
        ...payload,
        id: localId,
        servicios_taller: { nombre: finalNombre },
      };
      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_servicios: [...(prev.orden_servicio_servicios || []), localServiceItem],
      }));
      await offlineSyncService.enqueueMutation({
        empresa_id: targetEmpId,
        sucursal_id: order?.sucursal_id,
        mutation_type: "AGREGAR_ITEM_ORDEN",
        entity_id: localId,
        payload: { tipo: "servicio", item: localServiceItem },
      });
      setIsAddingService(false);
      setSelectedServiceId("");
      setServiceCustomNombre("");
      setServiceNotes("");
      setServiceIsCortesia(false);
      setServiceCantidad("1");
      setServiceTotalManual("");
      setLastServicePriceEdited("unit");
      setGuardarEnCatalogo(false);
      toast.info("Mano de obra guardada localmente (Modo sin conexión)");
      onUpdate();
      setAddingServiceLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("orden_servicio_servicios")
      .insert(payload)
      .select(
        "id, servicio_id, concepto_personalizado, mecanico_id, cantidad, horas_labor, precio_cobrado, comision_porcentaje, estatus_aprobacion, notas, paquete_operacion, es_cortesia, garantia_especifica, servicios_taller(id, nombre, codigo_sku, categoria, horas_estimadas, precio, garantia_meses, condicion_promo)"
      )
      .single();

    if (!error && data) {
      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_servicios: [...(prev.orden_servicio_servicios || []), data],
      }));
      setIsAddingService(false);
      setSelectedServiceId("");
      setServiceCustomNombre("");
      setServiceNotes("");
      setServiceIsCortesia(false);
      setServiceCantidad("1");
      setServiceTotalManual("");
      setLastServicePriceEdited("unit");
      setGuardarEnCatalogo(false);
      toast.success("Mano de obra agregada a la orden");
      onUpdate();
    } else if (error) {
      if (isNetworkError(error)) {
        // Fallback si la desconexión ocurrió en vuelo
        const localId = crypto.randomUUID();
        const localServiceItem = {
          ...payload,
          id: localId,
          servicios_taller: { nombre: finalNombre },
        };
        setOrder((prev: any) => ({
          ...prev,
          orden_servicio_servicios: [...(prev.orden_servicio_servicios || []), localServiceItem],
        }));
        await offlineSyncService.enqueueMutation({
          empresa_id: targetEmpId,
          sucursal_id: order?.sucursal_id,
          mutation_type: "AGREGAR_ITEM_ORDEN",
          entity_id: localId,
          payload: { tipo: "servicio", item: localServiceItem },
        });
        setIsAddingService(false);
        setSelectedServiceId("");
        setServiceCustomNombre("");
        setServiceNotes("");
        setServiceIsCortesia(false);
        setGuardarEnCatalogo(false);
        toast.info("Mano de obra respaldada localmente");
        onUpdate();
      } else {
        console.error("Error de Supabase al agregar mano de obra:", error);
        toast.error("Error al agregar mano de obra: " + (error.message || "Error en base de datos"));
      }
    }
    setAddingServiceLoading(false);
  };

  const handleRenameBlock = async (oldName: string, newName: string) => {
    const trimmedNew = (newName || "").trim();
    if (!trimmedNew || trimmedNew === oldName) {
      setEditingBlockId(null);
      return;
    }

    try {
      // 1. Update services
      await supabase
        .from("orden_servicio_servicios")
        .update({ paquete_operacion: trimmedNew })
        .eq("orden_id", orderId)
        .eq("paquete_operacion", oldName);

      // 2. Update parts
      await supabase
        .from("orden_servicio_refacciones")
        .update({ paquete_operacion: trimmedNew })
        .eq("orden_servicio_id", orderId)
        .eq("paquete_operacion", oldName);

      // 3. Update tires
      if (order.cotizacion_id) {
        await supabase
          .from("detalles_cotizacion")
          .update({ paquete_operacion: trimmedNew })
          .eq("cotizacion_id", order.cotizacion_id)
          .eq("paquete_operacion", oldName);
      }

      // 4. Update local state
      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_servicios: (prev.orden_servicio_servicios || []).map((s: any) =>
          s.paquete_operacion === oldName ? { ...s, paquete_operacion: trimmedNew } : s
        ),
        orden_servicio_refacciones: (prev.orden_servicio_refacciones || []).map((r: any) =>
          r.paquete_operacion === oldName ? { ...r, paquete_operacion: trimmedNew } : r
        ),
        cotizaciones: prev.cotizaciones
          ? {
              ...prev.cotizaciones,
              detalles_cotizacion: (prev.cotizaciones.detalles_cotizacion || []).map((t: any) =>
                t.paquete_operacion === oldName ? { ...t, paquete_operacion: trimmedNew } : t
              ),
            }
          : prev.cotizaciones,
      }));

      if (servicePackage === oldName) setServicePackage(trimmedNew);
      if (partPackage === oldName) setPartPackage(trimmedNew);
      if (tirePackage === oldName) setTirePackage(trimmedNew);

      toast.success(`Bloque renombrado a "${trimmedNew}"`);
      onUpdate();
    } catch (err: any) {
      toast.error(err.message || "Error al renombrar el bloque");
    } finally {
      setEditingBlockId(null);
    }
  };

  const handleInlineUpdateServicePrice = async (serviceId: string, newPrice: number, isCortesia?: boolean) => {
    const updates: any = { precio_cobrado: Math.max(0, newPrice) };
    if (isCortesia !== undefined) updates.es_cortesia = isCortesia;
    else if (newPrice === 0) updates.es_cortesia = true;

    const { error } = await supabase
      .from("orden_servicio_servicios")
      .update(updates)
      .eq("id", serviceId);

    if (!error) {
      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_servicios: (prev.orden_servicio_servicios || []).map((s: any) =>
          s.id === serviceId ? { ...s, ...updates } : s
        ),
      }));
      setEditingServiceId(null);
      onUpdate();
    }
  };

  const updateInlineEditValue = (val: string) => {
    setInlineEdit((prev) => (prev ? { ...prev, value: val } : null));
  };

  const saveInlineEdit = async (targetOverride?: {
    itemType: "servicio" | "refaccion" | "llanta";
    itemId: string;
    field: "nombre" | "cantidad" | "precio" | "costo" | "mecanico" | "horas" | "notas";
    value: string;
  }) => {
    const target = targetOverride || inlineEdit;
    if (!target) return;
    const { itemType, itemId, field, value } = target;
    setInlineEdit(null);

    try {
      if (itemType === "servicio") {
        const current = (order?.orden_servicio_servicios || []).find((s: any) => s.id === itemId);
        if (!current) return;

        const updates: any = {};
        if (field === "nombre") {
          const valTrim = value.trim();
          if (!valTrim || valTrim === (current.concepto_personalizado || current.servicios_taller?.nombre)) return;
          updates.concepto_personalizado = valTrim;
        } else if (field === "cantidad") {
          const q = Math.max(1, parseInt(value) || 1);
          if (q === Number(current.cantidad || 1)) return;
          updates.cantidad = q;
        } else if (field === "precio") {
          const p = Math.max(0, parseFloat(value) || 0);
          if (p === Number(current.precio_cobrado || 0)) return;
          updates.precio_cobrado = p;
          if (p > 0 && current.es_cortesia) updates.es_cortesia = false;
        } else if (field === "horas") {
          const h = Math.max(0.1, parseFloat(value) || 1.0);
          if (h === Number(current.horas_labor || 1.0)) return;
          updates.horas_labor = h;
        } else if (field === "mecanico") {
          const mId = value || null;
          if (mId === current.mecanico_id) return;
          updates.mecanico_id = mId;
        } else if (field === "notas") {
          const nextNotas = value.trim() || null;
          if (nextNotas === (current.notas || null)) return;
          updates.notas = nextNotas;
        }

        if (Object.keys(updates).length === 0) return;

        setOrder((prev: any) => ({
          ...prev,
          orden_servicio_servicios: (prev.orden_servicio_servicios || []).map((s: any) =>
            s.id === itemId ? { ...s, ...updates } : s
          ),
        }));

        const { error } = await supabase
          .from("orden_servicio_servicios")
          .update(updates)
          .eq("id", itemId);

        if (error) {
          toast.error("Error al actualizar servicio");
        } else {
          toast.success("Servicio actualizado");
        }
        onUpdate();
      } else if (itemType === "refaccion") {
        const current = (order?.orden_servicio_refacciones || []).find((r: any) => r.id === itemId);
        if (!current) return;

        const updates: any = {};
        if (field === "nombre") {
          const valTrim = value.trim();
          if (!valTrim || valTrim === current.nombre) return;
          updates.nombre = valTrim;
        } else if (field === "cantidad") {
          const q = Math.max(1, parseInt(value) || 1);
          if (q === Number(current.cantidad || 1)) return;
          updates.cantidad = q;
          updates.subtotal = Math.round(q * Number(current.precio_unitario || 0) * 100) / 100;
        } else if (field === "precio") {
          const p = Math.max(0, parseFloat(value) || 0);
          if (p === Number(current.precio_unitario || 0)) return;
          updates.precio_unitario = p;
          updates.subtotal = Math.round(Number(current.cantidad || 1) * p * 100) / 100;
          if (Number(current.costo_unitario) > 0) {
            updates.margen_porcentaje = Math.round(
              ((p - Number(current.costo_unitario)) / Number(current.costo_unitario)) * 100
            );
          }
        } else if (field === "costo") {
          const c = Math.max(0, parseFloat(value) || 0);
          if (c === Number(current.costo_unitario || 0)) return;
          updates.costo_unitario = c;
          if (c > 0 && Number(current.precio_unitario) > 0) {
            updates.margen_porcentaje = Math.round(
              ((Number(current.precio_unitario) - c) / c) * 100
            );
          }
        } else if (field === "notas") {
          const nextNotas = value.trim() || null;
          if (nextNotas === (current.notas || null)) return;
          updates.notas = nextNotas;
        }

        if (Object.keys(updates).length === 0) return;

        setOrder((prev: any) => ({
          ...prev,
          orden_servicio_refacciones: (prev.orden_servicio_refacciones || []).map((r: any) =>
            r.id === itemId ? { ...r, ...updates } : r
          ),
        }));

        const { error } = await supabase
          .from("orden_servicio_refacciones")
          .update(updates)
          .eq("id", itemId);

        if (error) {
          toast.error("Error al actualizar refacción");
        } else {
          toast.success("Refacción actualizada");
        }
        onUpdate();
      } else if (itemType === "llanta") {
        const current = (order?.cotizaciones?.detalles_cotizacion || []).find(
          (d: any) => d.id === itemId
        );
        if (!current) return;

        const updates: any = {};
        if (field === "cantidad") {
          const q = Math.max(1, parseInt(value) || 1);
          if (q === Number(current.cantidad || 1)) return;
          updates.cantidad = q;
          updates.subtotal = Math.round(q * Number(current.precio_unitario || 0) * 100) / 100;

          const oldQty = Number(current.cantidad || 1);
          const deltaStock = oldQty - q;
          if (deltaStock !== 0 && current.llanta_id) {
            await ConcurrencyService.ajustarStock({
              llantaId: current.llanta_id,
              delta: deltaStock,
              permitirNegativo: true,
            });
          }
        } else if (field === "precio") {
          const p = Math.max(0, parseFloat(value) || 0);
          if (p === Number(current.precio_unitario || 0)) return;
          updates.precio_unitario = p;
          updates.subtotal = Math.round(Number(current.cantidad || 1) * p * 100) / 100;
        } else if (field === "notas") {
          const nextNotas = value.trim() || null;
          if (nextNotas === (current.notas || null)) return;
          updates.notas = nextNotas;
        }

        if (Object.keys(updates).length === 0) return;

        const updatedDetalles = (order?.cotizaciones?.detalles_cotizacion || []).map(
          (d: any) => (d.id === itemId ? { ...d, ...updates } : d)
        );
        setOrder((prev: any) => ({
          ...prev,
          cotizaciones: {
            ...prev.cotizaciones,
            detalles_cotizacion: updatedDetalles,
          },
        }));

        const { error } = await supabase
          .from("detalles_cotizacion")
          .update(updates)
          .eq("id", itemId);

        if (error) {
          toast.error("Error al actualizar neumático");
        } else {
          toast.success("Neumático actualizado");
        }
        onUpdate();
      }
    } catch (err) {
      console.error("Error en saveInlineEdit:", err);
      toast.error("Error al guardar cambio");
    }
  };

  const handleToggleCortesia = async (row: any) => {
    const isCurrentlyCortesia = row.es_cortesia || Number(row.precio_cobrado) === 0;
    const targetPrice = isCurrentlyCortesia ? Number(row.servicios_taller?.precio || 150) : 0;
    const targetCortesia = !isCurrentlyCortesia;
    await handleInlineUpdateServicePrice(row.id, targetPrice, targetCortesia);
  };

  const handleToggleServiceApproval = async (row: any) => {
    const nextStatus = row.estatus_aprobacion === "Aprobado" ? "Pendiente" : "Aprobado";
    const { error } = await supabase
      .from("orden_servicio_servicios")
      .update({ estatus_aprobacion: nextStatus })
      .eq("id", row.id);
    if (!error) {
      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_servicios: (prev.orden_servicio_servicios || []).map((s: any) =>
          s.id === row.id ? { ...s, estatus_aprobacion: nextStatus } : s
        ),
      }));
      onUpdate();
    }
  };

  const handleDeferService = async (row: any) => {
    const { error } = await supabase
      .from("orden_servicio_servicios")
      .update({ estatus_aprobacion: "Diferido" })
      .eq("id", row.id);

    if (!error) {
      // Also create a record in trabajos_diferidos
      const v = order.vehiculos;
      const c = v?.clientes;
      if (v?.id && c?.id) {
        const srvConcept = row.concepto_personalizado || row.servicios_taller?.nombre || "Mano de Obra";
        const { data: newDif } = await supabase
          .from("trabajos_diferidos")
          .insert({
            vehiculo_id: v.id,
            cliente_id: c.id,
            orden_origen_id: orderId,
            concepto: srvConcept,
            categoria: row.servicios_taller?.categoria || "Mecánica General",
            severidad: "amarillo",
            costo_estimado: Number(row.precio_cobrado || 0) * Number(row.cantidad || 1),
            notas: row.notas || "Pospuesto por el cliente en orden de servicio (deslinde legal)",
            resuelto: false,
          })
          .select("*")
          .single();
        if (newDif) {
          setDeferredWorks((prev) => [newDif, ...prev]);
        }
      }

      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_servicios: (prev.orden_servicio_servicios || []).map((s: any) =>
          s.id === row.id ? { ...s, estatus_aprobacion: "Diferido" } : s
        ),
      }));
      toast.success("Mano de obra pospuesta para próxima visita (deslinde legal).");
      onUpdate();
    } else {
      toast.error("Error al posponer mano de obra: " + error.message);
    }
  };

  const handleReactivateService = async (row: any) => {
    const { error } = await supabase
      .from("orden_servicio_servicios")
      .update({ estatus_aprobacion: "Aprobado" })
      .eq("id", row.id);

    if (!error) {
      const srvConcept = row.concepto_personalizado || row.servicios_taller?.nombre || "";
      if (srvConcept) {
        await supabase
          .from("trabajos_diferidos")
          .update({ resuelto: true })
          .eq("orden_origen_id", orderId)
          .ilike("concepto", `%${srvConcept}%`);

        setDeferredWorks((prev) =>
          prev.filter((d) => !(d.orden_origen_id === orderId && d.concepto.includes(srvConcept)))
        );
      }

      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_servicios: (prev.orden_servicio_servicios || []).map((s: any) =>
          s.id === row.id ? { ...s, estatus_aprobacion: "Aprobado" } : s
        ),
      }));
      toast.success("Mano de obra autorizada e integrada a la orden de hoy.");
      onUpdate();
    } else {
      toast.error("Error al autorizar mano de obra: " + error.message);
    }
  };

  const handleRemoveService = async (relationId: string) => {
    const { error } = await supabase
      .from("orden_servicio_servicios")
      .delete()
      .eq("id", relationId);
    if (!error) {
      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_servicios: (prev.orden_servicio_servicios || []).filter(
          (s: any) => s.id !== relationId
        ),
      }));
      onUpdate();
    }
  };

  // Handlers for Buyout Parts (Refacciones Sobre Pedido & Garantías)
  const handleAddPart = async () => {
    const pNombre = partNombre.trim();
    let pPrecio = parseFloat(partPrecioVentaManual) || 0;
    const pCant = Math.max(1, Number(partCantidad) || 1);
    const pSubtotalManualVal = parseFloat(partSubtotalManual) || 0;

    if (pPrecio <= 0 && pSubtotalManualVal > 0) {
      pPrecio = Math.round((pSubtotalManualVal / pCant) * 100) / 100;
    }

    if (!pNombre || pPrecio <= 0) {
      toast.error("Ingresa el concepto y precio de venta o total de la refacción");
      return;
    }
    setAddingPartLoading(true);

    try {
      const targetEmpresaId = order?.empresa_id || empresa?.id;
      const subtotal = Math.round(pPrecio * pCant * 100) / 100;
      const garantiaVal = partGarantia && partGarantia !== "Sin garantía" ? partGarantia : null;

      const payload = {
        orden_servicio_id: orderId,
        empresa_id: targetEmpresaId,
        nombre: pNombre,
        numero_parte: null,
        proveedor: null,
        cantidad: pCant,
        costo_unitario: 0,
        margen_porcentaje: 0,
        precio_unitario: pPrecio,
        subtotal: subtotal,
        estatus_aprobacion: "Aprobado",
        paquete_operacion: partPackage || "Mecánica General",
        garantia_especifica: garantiaVal,
      };

      const isOffline = typeof navigator !== "undefined" && !navigator.onLine;

      if (isOffline) {
        const localId = crypto.randomUUID();
        const localItem = {
          ...payload,
          id: localId,
        };
        setOrder((prev: any) => ({
          ...prev,
          orden_servicio_refacciones: [...(prev.orden_servicio_refacciones || []), localItem],
        }));
        await offlineSyncService.enqueueMutation({
          empresa_id: targetEmpresaId || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
          sucursal_id: order?.sucursal_id,
          mutation_type: "AGREGAR_ITEM_ORDEN",
          entity_id: localId,
          payload: { tipo: "refaccion", item: localItem },
        });
        setIsAddingPart(false);
        setPartNombre("");
        setPartCantidad(1);
        setPartPrecioVentaManual("");
        setPartSubtotalManual("");
        setPartGarantia("");
        toast.info("Refacción guardada localmente (Modo sin conexión)");
        onUpdate();
        return;
      }

      const { data, error } = await supabase
        .from("orden_servicio_refacciones")
        .insert(payload)
        .select("*, compras_proveedores(*, proveedores(nombre_comercial))")
        .single();

      if (!error && data) {
        setOrder((prev: any) => ({
          ...prev,
          orden_servicio_refacciones: [...(prev.orden_servicio_refacciones || []), data],
        }));
        setIsAddingPart(false);
        setPartNombre("");
        setPartCantidad(1);
        setPartPrecioVentaManual("");
        setPartSubtotalManual("");
        setPartGarantia("");
        toast.success("Refacción agregada con éxito");
        onUpdate();
      } else if (error) {
        if (isNetworkError(error)) {
          // Fallback si la desconexión ocurrió en vuelo
          const localId = crypto.randomUUID();
          const localItem = { ...payload, id: localId };
          setOrder((prev: any) => ({
            ...prev,
            orden_servicio_refacciones: [...(prev.orden_servicio_refacciones || []), localItem],
          }));
          await offlineSyncService.enqueueMutation({
            empresa_id: targetEmpresaId || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
            sucursal_id: order?.sucursal_id,
            mutation_type: "AGREGAR_ITEM_ORDEN",
            entity_id: localId,
            payload: { tipo: "refaccion", item: localItem },
          });
          setIsAddingPart(false);
          setPartNombre("");
          setPartCantidad(1);
          setPartPrecioVentaManual("");
          setPartSubtotalManual("");
          setPartGarantia("");
          toast.info("Refacción respaldada localmente");
          onUpdate();
        } else {
          console.error("Error de Supabase al agregar refacción:", error);
          toast.error("Error al agregar refacción: " + (error.message || "Error en base de datos"));
        }
      }
    } catch (err: any) {
      console.error("Error al procesar refacción:", err);
      toast.error("Ocurrió un error al agregar la refacción");
    } finally {
      setAddingPartLoading(false);
    }
  };

  const handleDeleteCompraProveedor = async (compraId: string) => {
    if (!confirm("¿Deseas cancelar este comprobante de compra? Si se pagó de Caja, se revertirá el movimiento.")) return;
    const res = await ProveedorService.cancelarCompraProveedor(
      compraId,
      "Comprobante cancelado desde detalle de orden"
    );
    if (res.success) {
      setOrderCompras((prev) => prev.filter((c) => c.id !== compraId));
      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_refacciones: (prev.orden_servicio_refacciones || []).map((r: any) =>
          r.compra_proveedor_id === compraId
            ? { ...r, compra_proveedor_id: null, compras_proveedores: null }
            : r
        ),
      }));
      toast.success("Comprobante cancelado correctamente");
      onUpdate();
    } else {
      toast.error("Error al cancelar comprobante: " + (res.error || "Error en base de datos"));
    }
  };

  const handleDeferPart = async (part: any) => {
    const { error } = await supabase
      .from("orden_servicio_refacciones")
      .update({ estatus_aprobacion: "Diferido" })
      .eq("id", part.id);

    if (!error) {
      const v = order.vehiculos;
      const c = v?.clientes;
      if (v?.id && c?.id) {
        const { data: newDif } = await supabase
          .from("trabajos_diferidos")
          .insert({
            vehiculo_id: v.id,
            cliente_id: c.id,
            orden_origen_id: orderId,
            concepto: `${part.nombre} (${part.numero_parte || part.proveedor || "Refacción"})`,
            categoria: "Refacciones",
            severidad: "amarillo",
            costo_estimado: Number(part.subtotal || 0),
            notas: `Pospuesto por cliente · Proveedor: ${part.proveedor || "Externo"}`,
            resuelto: false,
          })
          .select("*")
          .single();
        if (newDif) setDeferredWorks((prev) => [newDif, ...prev]);
      }

      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_refacciones: (prev.orden_servicio_refacciones || []).map((r: any) =>
          r.id === part.id ? { ...r, estatus_aprobacion: "Diferido" } : r
        ),
      }));
      toast.success("Refacción pospuesta para próxima visita (deslinde legal).");
      onUpdate();
    } else {
      toast.error("Error al posponer refacción: " + error.message);
    }
  };

  const handleReactivatePart = async (part: any) => {
    const { error } = await supabase
      .from("orden_servicio_refacciones")
      .update({ estatus_aprobacion: "Aprobado" })
      .eq("id", part.id);

    if (!error) {
      if (part.nombre) {
        await supabase
          .from("trabajos_diferidos")
          .update({ resuelto: true })
          .eq("orden_origen_id", orderId)
          .ilike("concepto", `%${part.nombre}%`);

        setDeferredWorks((prev) =>
          prev.filter((d) => !(d.orden_origen_id === orderId && d.concepto.includes(part.nombre)))
        );
      }

      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_refacciones: (prev.orden_servicio_refacciones || []).map((r: any) =>
          r.id === part.id ? { ...r, estatus_aprobacion: "Aprobado" } : r
        ),
      }));
      toast.success("Refacción autorizada e integrada a la orden de hoy.");
      onUpdate();
    } else {
      toast.error("Error al autorizar refacción: " + error.message);
    }
  };

  const handleRemovePart = async (partId: string) => {
    const { error } = await supabase
      .from("orden_servicio_refacciones")
      .delete()
      .eq("id", partId);
    if (!error) {
      setOrder((prev: any) => ({
        ...prev,
        orden_servicio_refacciones: (prev.orden_servicio_refacciones || []).filter(
          (r: any) => r.id !== partId
        ),
      }));
      onUpdate();
    }
  };

  // Handlers for Stock & Just-in-Time Tires
  const handleAddTire = async () => {
    if (!selectedTireId || selectedTireQty < 1) return;
    const tire = availableTires.find((t) => t.id === selectedTireId);
    if (!tire) return;
    setAddingTireLoading(true);

    try {
      const targetEmpresaId = order.empresa_id || empresa?.id;
      const targetSucursalId = order.sucursal_id || sucursalActiva?.id;

      let currentCotizacionId = order.cotizacion_id;
      if (!currentCotizacionId) {
        const { data: newCotizacion, error: cotError } = await supabase
          .from("cotizaciones")
          .insert({
            cliente_id: order.vehiculos?.clientes?.id || order.cliente_id,
            vehiculo_id: order.vehiculos?.id || order.vehiculo_id,
            estatus: "Aceptada",
            total: Number(tire.precio_venta || 0) * selectedTireQty,
            empresa_id: targetEmpresaId,
            sucursal_id: targetSucursalId || null,
          })
          .select("id")
          .single();
        if (!cotError && newCotizacion) {
          currentCotizacionId = newCotizacion.id;
          await supabase
            .from("ordenes_servicio")
            .update({ cotizacion_id: currentCotizacionId })
            .eq("id", orderId);
        }
      }

      if (currentCotizacionId) {
        const subtotalItem = Number(tire.precio_venta || 0) * selectedTireQty;
        const targetPackage = (tirePackage || "Llantas y Ruedas").trim();
        const { data: newDetail, error: detailError } = await supabase
          .from("detalles_cotizacion")
          .insert({
            cotizacion_id: currentCotizacionId,
            llanta_id: tire.id,
            cantidad: selectedTireQty,
            precio_unitario: Number(tire.precio_venta || 0),
            subtotal: subtotalItem,
            estatus_aprobacion: "Aprobado",
            empresa_id: targetEmpresaId,
            paquete_operacion: targetPackage,
          })
          .select(
            "id, cantidad, precio_unitario, subtotal, estatus_aprobacion, paquete_operacion, inventario_llantas(id, marca, modelo_llanta, rin, ancho, perfil, stock_actual, costo_adquisicion)"
          )
          .single();

        if (!detailError && newDetail) {
          if (Number(tire.stock_actual) > 0) {
            await supabase
              .from("inventario_llantas_base")
              .update({ stock_actual: Math.max(0, Number(tire.stock_actual) - selectedTireQty) })
              .eq("id", tire.id);
          }

          const updatedCotizaciones = order.cotizaciones || { detalles_cotizacion: [] };
          setOrder((prev: any) => ({
            ...prev,
            cotizacion_id: currentCotizacionId,
            cotizaciones: {
              ...updatedCotizaciones,
              detalles_cotizacion: [...(updatedCotizaciones.detalles_cotizacion || []), newDetail],
            },
          }));
          setAvailableTires((prev) =>
            prev.map((t) =>
              t.id === tire.id ? { ...t, stock_actual: Math.max(0, Number(t.stock_actual) - selectedTireQty) } : t
            )
          );
          setIsAddingTire(false);
          setSelectedTireId("");
          setSelectedTireQty(4);
          onUpdate();
        }
      }
    } catch (err: any) {
      alert(err?.message || "Error al agregar neumático");
    } finally {
      setAddingTireLoading(false);
    }
  };

  const handleAddJustInTimeTire = async () => {
    const finalPrice = parseFloat(jitPrecioVentaUnitario) || Math.round(numericJitCosto * (1 + numericJitMargen / 100) * 100) / 100;
    if (finalPrice <= 0 || jitCantidad < 1) {
      alert("Por favor captura un costo o precio de venta válido y cantidad.");
      return;
    }
    setAddingTireLoading(true);

    try {
      const targetEmpresaId = order.empresa_id || empresa?.id;
      const targetSucursalId = order.sucursal_id || sucursalActiva?.id;

      // 1. Buscar si ya existe la medida y marca en catálogo base
      let targetTireId: string | null = null;
      let targetTireData: any = null;

      const { data: existingTires } = await supabase
        .from("inventario_llantas_base")
        .select("id, marca, modelo_llanta, rin, ancho, perfil, stock_actual, costo_adquisicion, precio_venta")
        .eq("empresa_id", targetEmpresaId)
        .eq("ancho", Number(jitAncho) || 205)
        .eq("perfil", Number(jitPerfil) || 55)
        .eq("rin", Number(jitRin) || 16)
        .ilike("marca", jitMarca.trim())
        .limit(1);

      if (existingTires && existingTires.length > 0) {
        targetTireId = existingTires[0].id;
        targetTireData = existingTires[0];
        // Actualizar costo y precio pactado al vuelo
        await supabase
          .from("inventario_llantas_base")
          .update({
            costo_adquisicion: numericJitCosto || existingTires[0].costo_adquisicion,
            precio_venta: finalPrice,
          })
          .eq("id", targetTireId);
      } else {
        const { data: createdTire, error: createErr } = await supabase
          .from("inventario_llantas_base")
          .insert({
            empresa_id: targetEmpresaId,
            sucursal_id: targetSucursalId || null,
            marca: jitMarca.trim().toUpperCase(),
            modelo_llanta: jitModelo.trim() || "Sobre Pedido",
            ancho: Number(jitAncho) || 205,
            perfil: Number(jitPerfil) || 55,
            rin: Number(jitRin) || 16,
            indice_carga_velocidad: jitIndiceCarga.trim() || "N/A",
            tipo_terreno: jitTipoTerreno || "HT",
            costo_adquisicion: numericJitCosto,
            precio_venta: finalPrice,
            stock_actual: 0,
            stock_minimo: 0,
          })
          .select("id, marca, modelo_llanta, rin, ancho, perfil, stock_actual, costo_adquisicion")
          .single();

        if (createErr || !createdTire) {
          throw new Error(createErr?.message || "No se pudo registrar el neumático en catálogo.");
        }
        targetTireId = createdTire.id;
        targetTireData = createdTire;
      }

      // 2. Garantizar cotización
      let currentCotizacionId = order.cotizacion_id;
      if (!currentCotizacionId) {
        const { data: newCotizacion, error: cotError } = await supabase
          .from("cotizaciones")
          .insert({
            cliente_id: order.vehiculos?.clientes?.id || order.cliente_id,
            vehiculo_id: order.vehiculos?.id || order.vehiculo_id,
            estatus: "Aceptada",
            total: finalPrice * jitCantidad,
            empresa_id: targetEmpresaId,
            sucursal_id: targetSucursalId || null,
          })
          .select("id")
          .single();

        if (cotError || !newCotizacion) {
          throw new Error(cotError?.message || "Error al crear la cotización.");
        }
        currentCotizacionId = newCotizacion.id;
        await supabase
          .from("ordenes_servicio")
          .update({ cotizacion_id: currentCotizacionId })
          .eq("id", orderId);
      }

      // 3. Insertar detalle
      const subtotalItem = Math.round(finalPrice * jitCantidad * 100) / 100;
      const targetPackage = (tirePackage || "Llantas y Ruedas").trim();
      const { data: newDetail, error: detailError } = await supabase
        .from("detalles_cotizacion")
        .insert({
          cotizacion_id: currentCotizacionId,
          llanta_id: targetTireId,
          cantidad: jitCantidad,
          precio_unitario: finalPrice,
          subtotal: subtotalItem,
          estatus_aprobacion: "Aprobado",
          empresa_id: targetEmpresaId,
          paquete_operacion: targetPackage,
        })
        .select(
          "id, cantidad, precio_unitario, subtotal, estatus_aprobacion, paquete_operacion, inventario_llantas(id, marca, modelo_llanta, rin, ancho, perfil, stock_actual, costo_adquisicion)"
        )
        .single();

      if (detailError || !newDetail) {
        throw new Error(detailError?.message || "Error al asociar neumático a la cotización.");
      }

      // 4. Actualizar estado reactivo
      const updatedCotizaciones = order.cotizaciones || { detalles_cotizacion: [] };
      setOrder((prev: any) => ({
        ...prev,
        cotizacion_id: currentCotizacionId,
        cotizaciones: {
          ...updatedCotizaciones,
          detalles_cotizacion: [...(updatedCotizaciones.detalles_cotizacion || []), newDetail],
        },
      }));

      setAvailableTires((prev) => {
        if (prev.some((t) => t.id === targetTireId)) {
          return prev.map((t) =>
            t.id === targetTireId ? { ...t, precio_venta: finalPrice, costo_adquisicion: numericJitCosto } : t
          );
        }
        return [
          {
            ...targetTireData,
            precio_venta: finalPrice,
            costo_adquisicion: numericJitCosto,
            stock_actual: 0,
          },
          ...prev,
        ];
      });

      setIsAddingTire(false);
      setJitCostoUnitario("");
      setJitPrecioVentaUnitario("");
      setJitPrecioTotal("");
      setJitMedidaExpress("");
      onUpdate();
    } catch (err: any) {
      alert(err?.message || "Error al cotizar neumático sobre pedido");
    } finally {
      setAddingTireLoading(false);
    }
  };

  const handleRemoveTire = async (detail: any) => {
    const { error } = await supabase.from("detalles_cotizacion").delete().eq("id", detail.id);
    if (!error) {
      const tire = detail.inventario_llantas;
      if (tire?.id) {
        await ConcurrencyService.ajustarStock({
          llantaId: tire.id,
          delta: Number(detail.cantidad || 1),
          permitirNegativo: true,
        });
      }
      const updatedDetalles = (order.cotizaciones?.detalles_cotizacion || []).filter(
        (d: any) => d.id !== detail.id
      );
      setOrder((prev: any) => ({
        ...prev,
        cotizaciones: { ...prev.cotizaciones, detalles_cotizacion: updatedDetalles },
      }));
      onUpdate();
    }
  };

  // Handlers for Persistent DVI & Reception
  const handleLoadDviTemplate = async () => {
    setSavingDviLoading(true);
    const rows = DEFAULT_DVI_TEMPLATE.map((item) => ({
      ...item,
      orden_servicio_id: orderId,
      estatus_cliente: "Pendiente",
    }));
    const { data, error } = await supabase.from("inspecciones_dvi").insert(rows).select("*");
    if (!error && data) {
      setDviItems(data);
      setOrder((prev: any) => ({ ...prev, inspecciones_dvi: data }));
      onUpdate();
    }
    setSavingDviLoading(false);
  };

  const handleAddDviPoint = async () => {
    if (!newDviPunto.trim()) return;
    setSavingDviLoading(true);
    const hallazgoTexto = (newDviObs || newDviRec).trim() || null;
    const { data, error } = await supabase
      .from("inspecciones_dvi")
      .insert({
        orden_servicio_id: orderId,
        categoria: newDviCategoria,
        punto_inspeccion: newDviPunto.trim(),
        severidad: newDviSeveridad,
        observaciones: hallazgoTexto,
        recomendacion: hallazgoTexto,
        costo_estimado: parseFloat(newDviCosto) || 0,
        foto_url: newDviFoto.trim() || null,
        estatus_cliente: "Pendiente",
      })
      .select("*")
      .single();

    if (!error && data) {
      const next = [...dviItems, data];
      setDviItems(next);
      setOrder((prev: any) => ({ ...prev, inspecciones_dvi: next }));
      setIsAddingDvi(false);
      setNewDviPunto("");
      setNewDviObs("");
      setNewDviRec("");
      setNewDviCosto("");
      setNewDviFoto("");
      onUpdate();
    }
    setSavingDviLoading(false);
  };

  const handleUpdateDviItem = async (id: string, updates: Record<string, any>) => {
    const { error } = await supabase.from("inspecciones_dvi").update(updates).eq("id", id);
    if (!error) {
      const next = dviItems.map((item) => (item.id === id ? { ...item, ...updates } : item));
      setDviItems(next);
      setOrder((prev: any) => ({ ...prev, inspecciones_dvi: next }));
      onUpdate();
    }
  };

  const handleRemoveDviItem = async (id: string) => {
    const { error } = await supabase.from("inspecciones_dvi").delete().eq("id", id);
    if (!error) {
      const next = dviItems.filter((item) => item.id !== id);
      setDviItems(next);
      setOrder((prev: any) => ({ ...prev, inspecciones_dvi: next }));
      onUpdate();
    }
  };

  const handleSendDviToDeferred = async (item: any) => {
    const v = order.vehiculos;
    const c = v?.clientes;
    if (!v?.id || !c?.id) return;

    const { data: newDif, error } = await supabase
      .from("trabajos_diferidos")
      .insert({
        vehiculo_id: v.id,
        cliente_id: c.id,
        orden_origen_id: orderId,
        concepto: `${item.punto_inspeccion} - ${item.recomendacion || item.observaciones || "Hallazgo DVI"}`,
        categoria: item.categoria || "DVI",
        severidad: item.severidad === "rojo" ? "rojo" : "amarillo",
        costo_estimado: Number(item.costo_estimado || 1200),
        notas: item.observaciones || "Detectado en Inspección Digital Multipunto",
        resuelto: false,
      })
      .select("*")
      .single();

    if (!error && newDif) {
      setDeferredWorks((prev) => [newDif, ...prev]);
      await handleUpdateDviItem(item.id, { estatus_cliente: "Diferido" });
    }
  };

  const handleSaveReception = async () => {
    setSavingReception(true);
    const km = parseInt(recKilometraje) || order.kilometraje_ingreso || 0;
    const updates = {
      problema_reportado: recProblema.trim() || null,
      notas_recepcion: recProblema.trim() || null,
      diagnostico_tecnico: recDiagnostico.trim() || null,
      bahia_rampa: recBahia || null,
      kilometraje_ingreso: km,
      nivel_gasolina: recGasolina,
      checklist_recepcion: recChecklist,
      notas: recNotasInternas.trim() || null,
    };

    const { error } = await supabase.from("ordenes_servicio").update(updates).eq("id", orderId);
    if (!error) {
      setOrder((prev: any) => ({ ...prev, ...updates }));
      setReceptionSavedToast(true);
      setTimeout(() => setReceptionSavedToast(false), 2500);
      onUpdate();
    }
    setSavingReception(false);
  };

  // Handlers for Payments & Official POS Cobro
  const handleConfirmCobro = async () => {
    if (!turnoActivo) {
      setIsAbrirTurnoOpen(true);
      return;
    }
    if (saldoPendiente <= 0) return;

    setAddingPaymentLoading(true);
    try {
      const targetSucursalId =
        order?.sucursal_id ||
        sucursalActiva?.id ||
        "b0000000-0000-0000-0000-000000000001";
      const targetEmpresaId =
        order?.empresa_id ||
        empresa?.id ||
        "a0000000-0000-0000-0000-000000000001";

      const f1Operativo = fondos.find((f) => f.tipo === "OPERATIVO") || fondos[0];

      if (posPaymentMethod === "SPLIT") {
        if (splitPayments.length === 0) {
          toast.error("Agrega al menos un método de pago en el desglose.");
          setAddingPaymentLoading(false);
          return;
        }
        const totalCubierto = splitPayments.reduce((acc, p) => acc + Number(p.monto || 0), 0);
        if (totalCubierto < saldoPendiente - 0.05) {
          toast.error(`El monto cubierto ($${totalCubierto.toFixed(2)}) no cubre el saldo de $${saldoPendiente.toFixed(2)}.`);
          setAddingPaymentLoading(false);
          return;
        }

        const res = await MultiPaymentService.registrarPagosOrdenMulti({
          ordenId: order.id,
          empresaId: order.empresa_id || empresa?.id || null,
          sucursalId: targetSucursalId,
          pagos: splitPayments,
        });

        if (!res.success) {
          toast.error(res.message || "Error al registrar cobros divididos");
          setAddingPaymentLoading(false);
          return;
        }

        const totalCashChange = splitPayments
          .filter((p) => p.metodo === "Efectivo")
          .reduce((acc, p) => acc + Number(p.cambio || 0), 0);
        const totalCashGiven = splitPayments
          .filter((p) => p.metodo === "Efectivo")
          .reduce((acc, p) => acc + Number(p.montoRecibido || p.monto || 0), 0);

        setReceiptCashGiven(totalCashGiven > 0 ? totalCashGiven : undefined);
        setReceiptChangeDue(totalCashChange > 0 ? totalCashChange : undefined);
      } else {
        // Single payment
        let dbProvider = "Efectivo";
        let detalle = "Efectivo en Mostrador";
        let ref = `AUT-${Math.floor(100000 + Math.random() * 900000)}`;
        let amountNum = saldoPendiente;
        let finalAhorro = 0;

        if (posPaymentMethod === "Efectivo") {
          dbProvider = "Efectivo";
          amountNum = saldoPendiente;
          finalAhorro = 0;
          const cashGivenNum = cashGivenVal > 0 ? cashGivenVal : amountNum;
          const changeDueNum = Math.max(0, cashGivenNum - amountNum);
          setReceiptCashGiven(cashGivenNum);
          setReceiptChangeDue(changeDueNum);
          detalle = `Efectivo en Mostrador (Entregó: ${cashGivenNum.toLocaleString("es-MX")} • Cambio: ${changeDueNum.toLocaleString("es-MX")})`;
        } else if (posPaymentMethod === "TPV") {
          dbProvider = tpvType.includes("BanBajío") ? "BanBajío" : "Mercado Pago";
          amountNum = montoTarjetaPendiente;
          finalAhorro = 0;
          detalle = tpvPlazoMsi ? `${tpvType} (${tpvPlazoMsi} MSI)` : tpvType;
          ref = tpvAuth.trim() || `TPV-${Math.floor(100000 + Math.random() * 900000)}`;
          setReceiptCashGiven(undefined);
          setReceiptChangeDue(undefined);
        } else if (posPaymentMethod === "SPEI") {
          dbProvider = "Transferencia";
          const cta = cuentasBancarias.find((c) => c.id === selectedCuentaBancariaId) || cuentasBancarias[0];
          detalle = cta ? `Transferencia SPEI (${cta.banco} • ${cta.alias})` : "Transferencia Bancaria SPEI";
          ref = speiRastreo.trim() || `SPEI-${Date.now().toString().slice(-8)}`;
          setReceiptCashGiven(undefined);
          setReceiptChangeDue(undefined);
        } else if (posPaymentMethod === "BNPL") {
          if (paymentMode === "link") {
            setPaymentStatusMessage(`Generando link de pago con ${bnplProvider}...`);
            const mappedProvider = (bnplProvider as any) === "Mercado Pago" ? "MercadoPago" : (bnplProvider as any);
            const linkRes = await generatePaymentLink(orderId, saldoPendiente, mappedProvider);
            if (linkRes.success && linkRes.payment_url) {
              window.open(linkRes.payment_url, "_blank");
            }
            await loadWorkspaceData();
            setPaymentStatusMessage("");
            setAddingPaymentLoading(false);
            onUpdate();
            return;
          }
          dbProvider = bnplProvider;
          detalle = `${bnplProvider} (Financiamiento Automotriz)`;
          ref = bnplReference.trim() || `BNPL-${Date.now().toString().slice(-8)}`;
          setReceiptCashGiven(undefined);
          setReceiptChangeDue(undefined);
        }

        const { data: newPago, error: pagoErr } = await supabase
          .from("pagos_orden")
          .insert({
            orden_servicio_id: order.id,
            empresa_id: targetEmpresaId,
            sucursal_id: targetSucursalId,
            monto_total: amountNum,
            proveedor_pago: dbProvider,
            metodo_detalle: detalle,
            referencia: ref,
            estatus: "Aprobado",
            descuento_aplicado: finalAhorro > 0 ? finalAhorro : null,
            plazo_msi: posPaymentMethod === "TPV" ? (tpvPlazoMsi || null) : null,
            fecha_pago: new Date().toISOString(),
            cuenta_bancaria_id: posPaymentMethod === "SPEI" ? (selectedCuentaBancariaId || null) : null,
            caja_turno_id: turnoActivo?.id || null,
            caja_fondo_id: posPaymentMethod === "Efectivo" ? (f1Operativo?.id || null) : null,
          })
          .select()
          .single();

        if (pagoErr) throw pagoErr;

        setSelectedReceiptPayment(newPago);

        const nuevoPagado = totalPagado + amountNum;
        const saldoRequerido = posPaymentMethod === "TPV" ? montoTarjetaPendiente : saldoPendiente;
        const nuevoEstatus = (amountNum >= saldoRequerido - 0.5 || nuevoPagado >= granTotal - 0.5) ? "Pagado" : "Parcial";
        const ordUpdate: any = { estatus_pago: nuevoEstatus };

        await supabase
          .from("ordenes_servicio")
          .update(ordUpdate)
          .eq("id", order.id);
      }

      // Audio Chime
      try {
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.22);
      } catch {}

      toast.success("Cobro registrado exitosamente en caja");
      setShowReceiptModal(true);
      await loadWorkspaceData();
      onUpdate();
    } catch (err: any) {
      console.error("Error al cobrar:", err);
      toast.error(err.message || "Error al procesar el cobro");
    } finally {
      setAddingPaymentLoading(false);
    }
  };

  const handleRemovePayment = async (pagoId: string) => {
    const { error } = await supabase
      .from("pagos_orden")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", pagoId);
    if (!error) {
      const newPagos = (order.pagos_orden || []).filter((p: any) => p.id !== pagoId);
      const newTotalPagado = newPagos
        .filter((p: any) => (p.estatus === "Aprobado" || p.estatus === "COMPLETADO") && !p.deleted_at)
        .reduce((acc: number, curr: any) => acc + Number(curr.monto_total), 0);
      const newTotalDescuentos = newPagos
        .filter((p: any) => (p.estatus === "Aprobado" || p.estatus === "COMPLETADO") && !p.deleted_at)
        .reduce((acc: number, curr: any) => acc + Number(curr.descuento_aplicado || 0), 0);

      const totalCovered = newTotalPagado + newTotalDescuentos;
      let newEstatus = "Pendiente";
      if (totalCovered > 0 && totalCovered < granTotal) newEstatus = "Parcial";
      if (totalCovered >= granTotal - 0.05 && granTotal > 0) newEstatus = "Pagado";

      await supabase
        .from("ordenes_servicio")
        .update({
          estatus_pago: newEstatus,
          descuento_efectivo_monto: newTotalDescuentos,
        })
        .eq("id", orderId);
      setOrder((prev: any) => ({
        ...prev,
        pagos_orden: newPagos,
        estatus_pago: newEstatus,
        descuento_efectivo_monto: newTotalDescuentos,
      }));
      onUpdate();
    }
  };

  if (loading || !order) {
    return (
      <div className="p-16 flex flex-col items-center justify-center text-slate-500 gap-3">
        <Loader2 size={26} className="animate-spin text-blue-600" />
        <p className="text-xs font-medium">Cargando estación de trabajo de la orden...</p>
      </div>
    );
  }

  const v = order.vehiculos || order.checklist_recepcion?.vehiculo_ocasional || {};
  const c = order.clientes || order.vehiculos?.clientes || {};
  const folioStr = `#${1000 + Number(order.folio || 1)}`;
  const assignedMechanic = mechanics.find((m) => m.id === order.mecanico_id);

  // Módulo Opcional: Portal del Cliente (configurable por tenant, apagado por defecto para Taller Cova)
  const activeEmpresa = order.empresa || empresa;
  const customMeta = (activeEmpresa?.custom_metadata as any) || {};
  const tieneModuloPortalCliente = Boolean(
    customMeta?.modulos?.portal_cliente ?? activeEmpresa?.modulo_portal_cliente ?? false
  );

  const handleSendWhatsApp = () => {
    const cleanPhone = (c.telefono || "8112345678").replace(/\D/g, "");
    const portalUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/orden/${orderId}`;
    
    const unitDesc = v.marca ? `Tu unidad *${v.marca} ${v.modelo}* (${v.placas || "S/P"}) con Orden *${folioStr}*` : `Tu Orden *${folioStr}*`;
    let msg = `Hola *${c.nombre || "Cliente"}*, te saludamos de *${
      activeEmpresa?.nombre_comercial || "Cova"
    }*. 🚗\n\n${unitDesc} tiene lista su cotización por *$${granTotal.toLocaleString(
      "es-MX",
      { minimumFractionDigits: 2 }
    )} MXN*.`;

    if (tieneModuloPortalCliente) {
      msg += `\n\nPuedes revisar los conceptos, diagnóstico y autorizar en 1 clic aquí:\n👉 ${portalUrl}`;
    } else {
      msg += `\n\nQuedamos a tus órdenes para cualquier duda o autorización del servicio.`;
    }

    window.open(
      `https://wa.me/52${cleanPhone.slice(-10)}?text=${encodeURIComponent(msg)}`,
      "_blank"
    );
  };

  const isExpressOrder = Boolean(
    order?.checklist_recepcion?.tipo_recepcion === "express" ||
    order?.checklist_recepcion?.dvi_omitido === true
  );

  const dviRedCount = dviItems.filter((i) => i.severidad === "rojo").length;
  const dviYellowCount = dviItems.filter((i) => i.severidad === "amarillo").length;
  const dviGreenCount = dviItems.filter((i) => i.severidad === "verde").length;

  const renderServiceForm = () => (
    <div className="p-4 bg-blue-50/50 border-b border-slate-200 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
          <Wrench size={14} className="text-blue-600" />
          Agregar Mano de Obra / Servicio de Taller
        </span>
        <span className="text-[10px] font-semibold text-blue-800 bg-blue-100 px-2 py-0.5 rounded">
          Catálogo Oficial de Servicios
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-3">
          <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
            Concepto / Mano de Obra *
          </label>
          <input
            type="text"
            required
            placeholder="Ej. Montaje, Alineación, Diagnóstico..."
            value={serviceCustomNombre}
            onChange={(e) => {
              setServiceCustomNombre(e.target.value);
              setSelectedServiceId("");
            }}
            className="w-full h-8 text-xs bg-white border border-slate-300 rounded-md px-2.5 text-slate-900 font-bold focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
          />
          <div className="flex items-center gap-1.5 mt-1">
            <span className="text-[10px] text-slate-400 font-semibold shrink-0">O catálogo:</span>
            <Combobox
              value={selectedServiceId}
              onChange={(val) => handleSelectCatalogService(val)}
              options={serviceCatalogSelectOptions}
              placeholder="Elegir del catálogo..."
              searchPlaceholder="Buscar servicio..."
              variant="compact"
              className="flex-1 min-w-0"
              triggerClassName="h-7 text-[11px] bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700"
            />
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
            Bloque / Operación
          </label>
          <input
            type="text"
            list="operation-packages-list"
            value={servicePackage}
            onChange={(e) => setServicePackage(e.target.value)}
            placeholder="Ej. Operación 1, Frenos..."
            className="w-full h-8 text-xs bg-white border border-slate-300 rounded-md px-2 text-slate-900 font-medium"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
            Técnico
          </label>
          <TecnicoSelect
            value={serviceMechanicId}
            onChange={(val) => setServiceMechanicId(val)}
            mechanics={mechanics}
            variant="compact"
            triggerClassName="h-8 bg-white border border-slate-300 rounded-md"
          />
        </div>

        <div className="sm:col-span-1 min-w-[55px]">
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1 text-center">
            Cant.
          </label>
          <input
            type="number"
            min="1"
            step="1"
            value={serviceCantidad}
            onChange={(e) => handleServiceCantidadChange(e.target.value)}
            onBlur={() => {
              if (!serviceCantidad || parseInt(serviceCantidad, 10) < 1) {
                handleServiceCantidadChange("1");
              }
            }}
            className="w-full h-8 text-xs bg-white border border-slate-300 rounded-md px-1 text-slate-900 tabular-nums text-center font-bold"
          />
        </div>

        <div className="sm:col-span-2">
          <div className="flex items-center justify-between mb-1">
            <label className="text-[10px] font-bold uppercase text-blue-700">
              P. Unitario ($)
            </label>
            <button
              type="button"
              onClick={() => {
                const next = !serviceIsCortesia;
                setServiceIsCortesia(next);
                if (next) {
                  setServicePrice("0");
                  setServiceTotalManual("0");
                } else {
                  const s = availableServices.find((x) => x.id === selectedServiceId);
                  const pu = Number(s?.precio || 150);
                  const q = Math.max(1, Number(serviceCantidad) || 1);
                  setServicePrice(String(pu));
                  setServiceTotalManual(String(Math.round(pu * q * 100) / 100));
                }
              }}
              className={`text-[9px] font-bold px-1.5 py-0.2 rounded cursor-pointer ${
                serviceIsCortesia
                  ? "bg-emerald-600 text-white"
                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-300"
              }`}
            >
              🎁 Cortesía
            </button>
          </div>
          <input
            type="number"
            step="any"
            placeholder="0.00"
            value={servicePrice}
            onChange={(e) => handleServicePriceChange(e.target.value)}
            className={`w-full h-8 text-xs bg-white border rounded-md px-2 font-black tabular-nums font-mono no-spinners ${
              serviceIsCortesia
                ? "border-emerald-400 text-emerald-700 bg-emerald-50/50"
                : "border-blue-300 text-blue-950 focus:ring-1 focus:ring-blue-500 outline-none"
            }`}
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[10px] font-bold uppercase text-emerald-700 mb-1 flex items-center justify-between">
            <span>Total ($)</span>
            <span className="text-[9px] font-normal text-slate-400">subtotal</span>
          </label>
          <input
            type="number"
            step="any"
            placeholder="0.00"
            value={serviceTotalManual}
            onChange={(e) => handleServiceTotalChange(e.target.value)}
            className={`w-full h-8 text-xs border rounded-md px-2 font-black tabular-nums font-mono no-spinners ${
              serviceIsCortesia
                ? "border-emerald-400 text-emerald-700 bg-emerald-50/50"
                : "bg-emerald-50/50 border-emerald-300 text-emerald-950 focus:ring-1 focus:ring-emerald-500 outline-none"
            }`}
          />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
        <input
          type="text"
          placeholder="Notas técnicas de la partida (opcional)..."
          value={serviceNotes}
          onChange={(e) => setServiceNotes(e.target.value)}
          className="w-full sm:flex-1 h-8 text-xs bg-white border border-slate-300 rounded-md px-2.5 text-slate-800"
        />
        <div className="flex items-center gap-3 shrink-0">
          <label className="flex items-center gap-1.5 text-[10.5px] text-slate-600 font-semibold cursor-pointer select-none">
            <input
              type="checkbox"
              checked={guardarEnCatalogo}
              onChange={(e) => setGuardarEnCatalogo(e.target.checked)}
              className="w-3.5 h-3.5 text-blue-600 rounded cursor-pointer"
            />
            Guardar en catálogo
          </label>
          <button
            type="button"
            onClick={() => {
              setIsAddingService(false);
              setServiceCustomNombre("");
              setSelectedServiceId("");
            }}
            className="px-3 h-8 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={(!serviceCustomNombre.trim() && !selectedServiceId) || addingServiceLoading}
            onClick={handleAddService}
            className="px-4 h-8 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {addingServiceLoading ? "Guardando..." : "Guardar Mano de Obra"}
          </button>
        </div>
      </div>
    </div>
  );

  const renderPartForm = () => {
    const pPrecio = parseFloat(partPrecioVentaManual) || 0;
    const pCant = Math.max(1, Number(partCantidad) || 1);
    const subtotalPart = partSubtotalManual !== "" && !isNaN(parseFloat(partSubtotalManual))
      ? parseFloat(partSubtotalManual)
      : Math.round(pPrecio * pCant * 100) / 100;

    return (
      <div className="p-4 bg-indigo-50/40 border-b border-indigo-200/80 space-y-3.5 animate-in fade-in duration-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
            <Package size={15} className="text-indigo-600" />
            Alta Rápida de Refacción (Cálculo Bidireccional)
          </span>
          <span className="text-[10px] text-slate-500 font-medium">
            Ingresa precio unitario o el total de la refacción y se calculará automáticamente.
          </span>
        </div>

        {/* Grid de Alta Rápida */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-4">
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Concepto / Refacción *
            </label>
            <input
              type="text"
              autoFocus
              placeholder="Ej. Juego Balatas Cerámicas Delanteras"
              value={partNombre}
              onChange={(e) => setPartNombre(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && partNombre.trim() && (pPrecio > 0 || parseFloat(partSubtotalManual) > 0)) {
                  handleAddPart();
                }
              }}
              className="w-full h-8 text-xs bg-white border border-slate-300 rounded-md px-2.5 text-slate-900 font-medium focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Bloque / Operación
            </label>
            <input
              type="text"
              list="operation-packages-list"
              value={partPackage}
              onChange={(e) => setPartPackage(e.target.value)}
              placeholder="Ej. Operación 1, Suspensión..."
              className="w-full h-8 text-xs bg-white border border-slate-300 rounded-md px-2 text-slate-900 font-medium"
            />
          </div>

          <div className="sm:col-span-1 min-w-[55px]">
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1 text-center">
              Cant.
            </label>
            <input
              type="number"
              min="1"
              value={partCantidad}
              onChange={(e) => handlePartCantidadChange(e.target.value)}
              onBlur={() => {
                if (!partCantidad || Number(partCantidad) < 1) {
                  handlePartCantidadChange("1");
                }
              }}
              className="w-full h-8 text-xs bg-white border border-slate-300 rounded-md px-1 text-center font-bold tabular-nums"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-indigo-700 mb-1 flex items-center justify-between">
              <span>P. Unitario ($)</span>
              <span className="text-[9px] font-normal text-slate-400">c/u</span>
            </label>
            <input
              type="number"
              step="any"
              placeholder="0.00"
              value={partPrecioVentaManual}
              onChange={(e) => handlePartPrecioUnitarioChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && partNombre.trim() && (parseFloat(e.currentTarget.value) > 0 || parseFloat(partSubtotalManual) > 0)) {
                  handleAddPart();
                }
              }}
              className="w-full h-8 text-xs bg-white border border-indigo-300 rounded-md px-2 text-indigo-950 font-black tabular-nums font-mono focus:ring-1 focus:ring-indigo-500 outline-none no-spinners"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-emerald-700 mb-1 flex items-center justify-between">
              <span>Total ($) *</span>
              <span className="text-[9px] font-normal text-slate-400">subtotal</span>
            </label>
            <input
              type="number"
              step="any"
              placeholder="0.00"
              value={partSubtotalManual}
              onChange={(e) => handlePartSubtotalChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && partNombre.trim() && (parseFloat(e.currentTarget.value) > 0 || pPrecio > 0)) {
                  handleAddPart();
                }
              }}
              className="w-full h-8 text-xs bg-emerald-50/50 border border-emerald-300 rounded-md px-2 text-emerald-950 font-black tabular-nums font-mono focus:ring-1 focus:ring-emerald-500 outline-none no-spinners"
            />
          </div>
        </div>

        {/* Fila Opcional: Selector de Garantía Discreta & Totales */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-indigo-100">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
              <ShieldCheck size={13} className="text-slate-400" />
              Garantía (Opcional):
            </label>
            <CustomSelect
              value={partGarantia}
              onChange={(val) => setPartGarantia(val)}
              options={garantiaOptions}
              variant="compact"
              triggerClassName="h-7 min-w-[140px] bg-white border border-slate-200/90 rounded-md"
              actionFooter={
                <button
                  type="button"
                  onClick={() => {
                    setShowNewGarantiaInput(true);
                    setNewGarantiaNombre("");
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs transition-colors cursor-pointer"
                >
                  <Plus size={12} /> Agregar plazo personalizado
                </button>
              }
            />
            {showNewGarantiaInput && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newGarantiaNombre}
                  onChange={(e) => setNewGarantiaNombre(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Escape") {
                      setShowNewGarantiaInput(false);
                    } else if (e.key === "Enter" && newGarantiaNombre.trim()) {
                      e.preventDefault();
                      const targetEmpId = order?.empresa_id || empresa?.id;
                      if (!targetEmpId) return;
                      setSavingNewGarantia(true);
                      const { data } = await TenantGarantiasService.crearPlazo({
                        empresa_id: targetEmpId,
                        nombre: newGarantiaNombre.trim(),
                        orden: garantiaOptions.length,
                        activo: true,
                      });
                      setSavingNewGarantia(false);
                      if (data) {
                        setGarantiaOptions((prev) => [...prev, { value: data.nombre, label: data.nombre }]);
                        setPartGarantia(data.nombre);
                        setShowNewGarantiaInput(false);
                        setNewGarantiaNombre("");
                        toast.success("Plazo de garantía guardado");
                      }
                    }
                  }}
                  placeholder="Ej. 4 meses"
                  className="h-7 w-28 px-2 text-xs bg-white border border-emerald-400 rounded-md outline-none text-slate-900"
                />
                <button
                  type="button"
                  disabled={savingNewGarantia || !newGarantiaNombre.trim()}
                  onClick={async () => {
                    const targetEmpId = order?.empresa_id || empresa?.id;
                    if (!targetEmpId || !newGarantiaNombre.trim()) return;
                    setSavingNewGarantia(true);
                    const { data } = await TenantGarantiasService.crearPlazo({
                      empresa_id: targetEmpId,
                      nombre: newGarantiaNombre.trim(),
                      orden: garantiaOptions.length,
                      activo: true,
                    });
                    setSavingNewGarantia(false);
                    if (data) {
                      setGarantiaOptions((prev) => [...prev, { value: data.nombre, label: data.nombre }]);
                      setPartGarantia(data.nombre);
                      setShowNewGarantiaInput(false);
                      setNewGarantiaNombre("");
                      toast.success("Plazo de garantía guardado");
                    }
                  }}
                  className="h-7 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingNewGarantia ? "..." : "Guardar"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewGarantiaInput(false)}
                  className="h-7 px-1.5 rounded-md text-slate-500 hover:text-slate-800 cursor-pointer"
                  aria-label="Cancelar nuevo plazo"
                >
                  <X size={13} />
                </button>
              </div>
            )}
            {partGarantia && partGarantia !== "Sin garantía" && (
              <span className="text-[10px] text-slate-400 font-mono">
                • Gtía: {partGarantia}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="text-xs">
              <span className="text-slate-500">Subtotal: </span>
              <strong className="text-indigo-700 font-mono tabular-nums font-black text-sm">
                ${subtotalPart.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
              </strong>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsAddingPart(false)}
                className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-800 cursor-pointer font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!partNombre.trim() || (!(parseFloat(partPrecioVentaManual) > 0) && !(parseFloat(partSubtotalManual) > 0)) || addingPartLoading}
                onClick={handleAddPart}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                {addingPartLoading ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  <>
                    <Plus size={14} />
                    <span>Agregar Refacción</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderTireForm = () => {
    return (
      <div className="p-4 bg-slate-50/90 border border-slate-200 rounded-lg space-y-3.5 shadow-2xs">
        {/* Quoter Subtabs */}
        <div className="flex flex-wrap items-center justify-between border-b border-slate-200 pb-2.5 gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTireTab("jit")}
              className={`px-3 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                tireTab === "jit"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              ⚡ Sobre Pedido / JIT al Vuelo (Cova Express)
            </button>
            <button
              type="button"
              onClick={() => setTireTab("catalogo")}
              className={`px-3 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                tireTab === "catalogo"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              📦 Catálogo Base ({availableTires.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-700 bg-white border border-slate-300 rounded px-2 py-0.5">
              <Layers size={12} className="text-blue-600 shrink-0" />
              <span className="font-semibold text-[11px] shrink-0">Bloque:</span>
              <input
                type="text"
                list="operation-packages-list"
                value={tirePackage}
                onChange={(e) => setTirePackage(e.target.value)}
                placeholder="Ej. Operación 1..."
                className="h-6 w-32 text-xs font-bold bg-transparent outline-none text-slate-900"
              />
            </div>
            <button
              type="button"
              onClick={() => setIsAddingTire(false)}
              className="text-xs text-slate-400 hover:text-slate-600 px-1 py-0.5 cursor-pointer"
            >
              ✕ Cerrar
            </button>
          </div>
        </div>

        {/* TAB A: Just-in-Time Express Quoter (Single-Row Sobre Pedido) */}
        {tireTab === "jit" ? (
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                    Llanta (Marca, Modelo y Medida)
                  </label>
                  {suggestedOemSize && (
                    <button
                      type="button"
                      onClick={() => parseMedidaExpress(suggestedOemSize)}
                      className="text-[10px] font-mono font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-1.5 py-0.5 rounded cursor-pointer transition-colors"
                      title="Aplicar medida OEM del vehículo"
                    >
                      OEM: {suggestedOemSize}
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Ej. Michelin Primacy 4 205/55R16"
                  value={jitMedidaExpress}
                  onChange={(e) => parseMedidaExpress(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 rounded-md font-semibold text-slate-900"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                  Cant.
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={jitCantidad}
                  onChange={(e) => handleJitCantidadChange(e.target.value)}
                  className="w-full h-9 px-2 text-xs bg-white border border-slate-300 rounded-md font-mono font-bold text-center text-slate-900"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                  P. Unitario ($)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder="0.00"
                  value={jitPrecioVentaUnitario}
                  onChange={(e) => handleJitPrecioVentaChange(e.target.value)}
                  className="w-full h-9 px-2 text-xs bg-white border border-slate-300 rounded-md font-mono font-bold text-slate-900"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[10px] font-bold uppercase tracking-wider text-blue-800 block mb-1">
                  P. Total ($)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder="0.00"
                  value={jitPrecioTotal}
                  onChange={(e) => handleJitPrecioTotalChange(e.target.value)}
                  className="w-full h-9 px-2 text-xs bg-blue-50/60 border border-blue-300 focus:border-blue-600 rounded-md font-mono font-black text-blue-950"
                />
              </div>

              <div className="sm:col-span-2 flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={addingTireLoading || calcJitPrecioUnitario <= 0 || !jitMedidaExpress.trim()}
                  onClick={handleAddJustInTimeTire}
                  className="flex-1 h-9 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-md disabled:opacity-50 cursor-pointer transition-colors shadow-2xs"
                >
                  {addingTireLoading ? "Guardando..." : "+ Agregar"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* TAB B: Catalog Selection */
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <Combobox
              value={selectedTireId}
              onChange={(val) => setSelectedTireId(val)}
              options={tireCatalogSelectOptions}
              placeholder="Seleccionar medida y modelo del catálogo..."
              searchPlaceholder="Buscar marca, modelo o medida (ej. 205/55)..."
              variant="compact"
              className="flex-1 min-w-[220px]"
              triggerClassName="h-8 text-xs bg-white border-slate-300 text-slate-900"
            />
            <div className="flex items-center gap-1">
              {[1, 2, 4].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setSelectedTireQty(q)}
                  className={`w-9 h-8 text-xs font-bold rounded cursor-pointer ${
                    selectedTireQty === q
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-700 border border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  x{q}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!selectedTireId || addingTireLoading}
              onClick={handleAddTire}
              className="px-4 h-8 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {addingTireLoading ? "..." : "Agregar del Catálogo"}
            </button>
            <button
              type="button"
              onClick={() => setIsAddingTire(false)}
              className="px-2 h-8 text-xs text-slate-500"
            >
              Cancelar
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col bg-slate-50 text-slate-900">
      {/* Top Action Header Bar (Command Bar Unificada estilo Shopmonkey / Linear) */}
      <div className="relative bg-white px-5 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 pr-14">
        {/* Lado Izquierdo: Ficha de Unidad y Cliente */}
        <div className="flex items-center gap-3">
          <div className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-xs font-bold tracking-tight tabular-nums shrink-0 border border-slate-200">
            {folioStr}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/clientes/${c.id}?vehiculoId=${v.id}`}
                onClick={onClose}
                className="text-base sm:text-lg font-black text-slate-900 hover:text-blue-600 transition-colors flex items-center gap-1.5 tracking-tight"
              >
                {v.marca || "Vehículo"} {v.modelo} {v.anio ? `(${v.anio})` : ""}
                <ExternalLink size={13} className="text-slate-400" />
              </Link>
              <span className="font-mono text-xs font-black uppercase bg-zinc-900 text-white px-2 py-0.5 rounded shadow-2xs">
                {v.placas || "SIN PLACA"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 mt-0.5">
              <Link
                href={`/clientes/${c.id}?vehiculoId=${v.id}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 font-bold text-slate-800 hover:text-blue-600 hover:underline"
              >
                <User size={13} className="text-slate-400" />
                {c.nombre || "Cliente General"}
              </Link>
              {c.telefono && (
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-slate-400">•</span>
                  <a
                    href={`tel:${c.telefono}`}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-emerald-700 tabular-nums transition-colors"
                    title="Llamar o copiar teléfono"
                  >
                    <Phone size={11} className="text-slate-400" />
                    <span>{c.telefono}</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleSendWhatsApp}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100 transition-colors cursor-pointer"
                    title="Abrir WhatsApp para contactar al cliente"
                  >
                    <MessageCircle size={11} />
                    <span>WhatsApp</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Lado Derecho: Segmented Properties Bar (Linear / Shopmonkey Style) + Acción Inteligente */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Píldora Segmentada Unificada de Despacho (Técnico | Bahía | Fase Kanban) */}
          <div className="inline-flex items-center bg-slate-100/90 border border-slate-200/90 rounded-lg p-0.5 divide-x divide-slate-200 shadow-2xs">
            {/* Técnico */}
            <div className="relative flex items-center px-1">
              <TecnicoSelect
                value={order.mecanico_id || ""}
                onChange={(val) => handleUpdateMechanic(val)}
                mechanics={mechanics}
              />
            </div>

            {/* Bahía / Rampa */}
            <div className="relative flex items-center px-1">
              <EstacionSelect
                value={order.bahia_rampa || ""}
                onChange={(val) => handleUpdateBahia(val)}
                estaciones={estacionesList}
              />
            </div>

            {/* Fase Kanban con selector dinámico */}
            <div className="relative flex items-center px-1">
              <StatusBadgeSelect
                value={order.estado}
                onChange={(nextVal) => {
                  if (nextVal === "Entregado") {
                    handleInitiateDelivery();
                  } else if (nextVal === "Cancelado") {
                    setIsCancelConfirmOpen(true);
                  } else {
                    handleUpdateStatus(nextVal);
                  }
                }}
              />
            </div>
          </div>

          {/* Botón de Acción Inteligente según Fase */}
          {order.estado === "Citas del Día" && (
            <button
              type="button"
              onClick={async () => {
                await handleUpdateStatus("En Inspección");
                toast.success("Vehículo pasado a Inspección.");
              }}
              className="h-8 px-3 text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>Iniciar Inspección</span>
              <ArrowRight size={12} />
            </button>
          )}

          {order.estado === "En Inspección" && (
            <button
              type="button"
              onClick={async () => {
                await handleUpdateStatus("En Rampa");
                toast.success("Vehículo pasado a Rampa para trabajo de taller.");
              }}
              className="h-8 px-3 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>Subir a Rampa</span>
              <ArrowRight size={12} />
            </button>
          )}

          {order.estado === "En Rampa" && (
            <button
              type="button"
              onClick={async () => {
                await handleUpdateStatus("Listo para Entrega");
                toast.success("Vehículo marcado como Listo para Entrega.");
              }}
              className="h-8 px-3 text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>Marcar Listo</span>
              <ArrowRight size={12} />
            </button>
          )}

          {order.estado === "Listo para Entrega" && (
            <button
              type="button"
              onClick={handleInitiateDelivery}
              className="h-8 px-3.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
              title="Marcar como entregado y dar salida al vehículo"
            >
              <CheckCircle2 size={13} />
              <span>Entregar Auto</span>
            </button>
          )}

          {order.estado === "Entregado" && (
            <span className="h-8 px-2.5 text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200 rounded-lg flex items-center gap-1">
              <CheckCircle2 size={12} className="text-emerald-600" />
              <span>Entregado</span>
            </span>
          )}

          {order.estado === "Cancelado" && (
            <span className="h-8 px-2.5 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded-lg flex items-center gap-1">
              <Ban size={12} className="text-rose-600" />
              <span>Cancelada</span>
            </span>
          )}

          {order.estado !== "Entregado" && order.estado !== "Cancelado" && (
            <button
              type="button"
              onClick={() => setIsCancelConfirmOpen((prev) => !prev)}
              className="h-8 px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
              title="Cancelar cita u orden"
            >
              <Ban size={12} />
              <span>Cancelar</span>
            </button>
          )}
        </div>

        {/* Botón de Cierre de Modal - Anclado fijamente a la esquina superior derecha */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer z-10"
          title="Cerrar orden (Esc)"
        >
          <X size={18} strokeWidth={2} />
        </button>
      </div>

      {/* Barra inline de confirmación de cancelación (sin modal anidado) */}
      {isCancelConfirmOpen && (
        <div className="bg-rose-50/90 border-b border-rose-200 px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
            <span className="text-xs font-bold text-rose-800 flex items-center gap-1.5 shrink-0">
              <AlertTriangle size={14} className="text-rose-600" />
              Motivo de cancelación:
            </span>
            <CustomSelect
              value={cancelReason}
              onChange={(val) => setCancelReason(val)}
              options={[
                { value: "Cliente canceló cita", label: "Cliente canceló cita" },
                { value: "No-show / Cliente no asistió", label: "No-show / Cliente no asistió" },
                { value: "Presupuesto no autorizado", label: "Presupuesto no autorizado" },
                { value: "Refacción no disponible", label: "Refacción no disponible" },
                { value: "Error de captura", label: "Error de captura" },
              ]}
              variant="compact"
              className="min-w-[210px]"
              triggerClassName="h-8 text-xs font-medium bg-white border-rose-200 text-slate-800"
            />
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Detalle adicional..."
              className="h-8 flex-1 min-w-[180px] text-xs bg-white border border-rose-200 rounded-md px-2.5 text-slate-800 focus:outline-none focus:border-rose-500"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsCancelConfirmOpen(false)}
              disabled={isCancellingOrder}
              className="h-8 px-3 text-xs font-semibold text-slate-600 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer"
            >
              Volver
            </button>
            <button
              type="button"
              onClick={handleCancelOrder}
              disabled={isCancellingOrder}
              className="h-8 px-3.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isCancellingOrder ? <Loader2 size={12} className="animate-spin" /> : <Ban size={12} />}
              <span>Confirmar Cancelación</span>
            </button>
          </div>
        </div>
      )}

      {/* Workspace Navigation Tabs (Sub-navegación limpia estilo Shopmonkey sin números conflictivos) */}
      <div className="bg-slate-100/70 px-5 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 bg-slate-200/60 p-1 rounded-xl">
          {/* Tab 1: Recepción & DVI */}
          <button
            type="button"
            onClick={() => handleSelectTab("dvi")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "dvi"
                ? "bg-white text-slate-900 shadow-2xs border border-slate-200/80"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
            }`}
          >
            <ClipboardCheck size={14} className={activeTab === "dvi" ? "text-blue-600" : "text-slate-400"} />
            <span>{isExpressOrder ? "Recepción Express" : "Recepción & DVI"}</span>
            {visualPhotoCount > 0 && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-bold tabular-nums">
                <Camera size={10} /> {visualPhotoCount}
              </span>
            )}
            {isExpressOrder ? (
              <span className="px-1.5 py-0.2 rounded text-[9.5px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                Sin DVI
              </span>
            ) : dviRedCount > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-red-100 text-red-700 font-bold">
                {dviRedCount} alertas
              </span>
            ) : dviYellowCount + dviGreenCount > 0 ? (
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
            ) : null}
          </button>

          {/* Tab 2: Cotización & Partidas */}
          <button
            type="button"
            onClick={() => handleSelectTab("cotizacion")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "cotizacion"
                ? "bg-white text-slate-900 shadow-2xs border border-slate-200/80"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
            }`}
          >
            <Tag size={14} className={activeTab === "cotizacion" ? "text-blue-600" : "text-slate-400"} />
            <span>Cotización</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-700 tabular-nums font-semibold">
              {activeServices.length + activeParts.length + activeTires.length}
            </span>
          </button>

          {/* Tab 3: Cobro & Caja */}
          <button
            type="button"
            onClick={() => handleSelectTab("pagos")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "pagos"
                ? "bg-white text-slate-900 shadow-2xs border border-slate-200/80"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
            }`}
          >
            <Banknote size={14} className={activeTab === "pagos" ? "text-emerald-600" : "text-slate-400"} />
            <span>Cobro & Caja</span>
            {saldoPendiente <= 0 && granTotal > 0 ? (
              <Badge variant="success" size="sm" dot>
                Pagado
              </Badge>
            ) : saldoPendiente > 0 ? (
              <Badge variant="warning" size="sm" className="font-mono tabular-nums">
                ${saldoPendiente.toLocaleString("es-MX", { maximumFractionDigits: 0 })}
              </Badge>
            ) : null}
          </button>

          {/* Tab 4: Hoja de Impresión */}
          <button
            type="button"
            onClick={() => handleSelectTab("impresion")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "impresion"
                ? "bg-white text-slate-900 shadow-2xs border border-slate-200/80"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
            }`}
          >
            <Printer size={14} className={activeTab === "impresion" ? "text-indigo-600" : "text-slate-400"} />
            <span>Imprimir</span>
          </button>
        </div>

        {/* Acceso Secundario: Bitácora Forense */}
        <button
          type="button"
          onClick={() => handleSelectTab("auditoria")}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            activeTab === "auditoria"
              ? "bg-white text-slate-900 shadow-2xs border border-slate-200"
              : "text-slate-400 hover:text-slate-700 hover:bg-white/60"
          }`}
          title="Ver bitácora de cambios y auditoría forense"
        >
          <ShieldCheck size={13} />
          <span>Bitácora</span>
        </button>
      </div>
      {/* Main Content Area */}
      <div className="p-5">
        {/* TAB 1: PARTIDAS Y COTIZACIÓN */}
        <div className={activeTab === "cotizacion" ? "grid grid-cols-1 lg:grid-cols-12 gap-5" : "hidden"}>
          {/* Left 8 Cols: Deferred Banner + Labor + Buyouts + Tires */}
            <div className="lg:col-span-8 space-y-5">
              {/* Alert Banner for Historical Unresolved Deferred Works from Previous Visits */}
              {historicalDeferredWorks.length > 0 && (
                <div className="bg-amber-50/90 border border-amber-300 rounded-lg p-3.5 shadow-2xs">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Clock size={16} className="text-amber-600 shrink-0" />
                      <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wide">
                        Recomendaciones Pendientes de Visitas Anteriores ({historicalDeferredWorks.length})
                      </h4>
                    </div>
                    <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                      Historial del Vehículo / Upsell
                    </span>
                  </div>
                  <div className="divide-y divide-amber-200/70">
                    {historicalDeferredWorks.map((dif) => (
                      <div
                        key={dif.id}
                        className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span
                            className={`inline-block w-2 h-2 rounded-full mr-1.5 ${
                              dif.severidad === "rojo" ? "bg-red-600" : "bg-amber-500"
                            }`}
                          />
                          <strong className="text-slate-900">{dif.concepto}</strong>
                          {dif.categoria && (
                            <span className="text-slate-500 ml-1.5">({dif.categoria})</span>
                          )}
                          {dif.notas && (
                            <p className="text-[11px] text-slate-600 ml-3.5">{dif.notas}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {dif.costo_estimado && (
                            <span className="font-mono font-bold text-slate-900 tabular-nums">
                              Est: ${Number(dif.costo_estimado).toLocaleString("es-MX")}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAddDeferredToOrder(dif)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            <Plus size={12} /> Agregar a esta Orden
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TOOLBAR UNIFICADA DE COTIZACIÓN */}
              <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-blue-50 border border-blue-200/60 flex items-center justify-center shrink-0">
                    <Layers size={14} className="text-blue-600" />
                  </div>
                  <span className="text-xs font-bold text-slate-900 tracking-tight">
                    Desglose por Paquetes y Operaciones ({operationGroups.length})
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      const nextNum = operationGroups.length + 1;
                      setServicePackage(`Operación ${nextNum}`);
                      setIsAddingService(true);
                      setIsAddingPart(false);
                      setIsAddingTire(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-200/90 shadow-2xs text-xs font-bold active:scale-[0.98] transition-all cursor-pointer"
                    title="Crear un nuevo paquete / operación con mano de obra"
                  >
                    <Wrench size={13} className="text-blue-600" /> + Mano de Obra
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextNum = operationGroups.length + 1;
                      setPartPackage(`Operación ${nextNum}`);
                      setIsAddingPart(true);
                      setIsAddingService(false);
                      setIsAddingTire(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-200/90 shadow-2xs text-xs font-bold active:scale-[0.98] transition-all cursor-pointer"
                    title="Crear un nuevo paquete / operación con refacción"
                  >
                    <Package size={13} className="text-indigo-600" /> + Refacción
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextNum = operationGroups.length + 1;
                      setTirePackage(`Operación ${nextNum}`);
                      setIsAddingTire(true);
                      setIsAddingService(false);
                      setIsAddingPart(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-200/90 shadow-2xs text-xs font-bold active:scale-[0.98] transition-all cursor-pointer"
                    title="Crear un nuevo paquete / operación con neumático"
                  >
                    <CircleDot size={13} className="text-emerald-600" /> + Neumático
                  </button>
                </div>
              </div>

              {/* RENDER DIRECTO DE PAQUETES / OPERACIONES */}
              <div className="space-y-4">
                {/* Add drawers if active */}
                  {isAddingService && renderServiceForm()}
                  {isAddingPart && renderPartForm()}
                  {isAddingTire && renderTireForm()}

                  {/* Operation Cards */}
                  {operationGroups.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-400">
                      No hay operaciones o partidas cargadas en esta orden. Usa los botones superiores para agregar neumáticos, refacciones o mano de obra.
                    </div>
                  ) : (
                    operationGroups.map((group, gIdx) => {
                      const isLlantasCat = group.categoria === "Llantas";
                      return (
                        <div
                          key={group.id}
                          className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden"
                        >
                          {/* Operation Header */}
                          <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="w-5 h-5 rounded-full bg-slate-900 text-white font-mono font-bold text-[10px] flex items-center justify-center">
                                {gIdx + 1}
                              </span>
                              <div>
                                {editingBlockId === group.id ? (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      autoFocus
                                      value={editingBlockValue}
                                      onChange={(e) => setEditingBlockValue(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") handleRenameBlock(group.nombre, editingBlockValue);
                                        else if (e.key === "Escape") setEditingBlockId(null);
                                      }}
                                      className="h-7 text-xs font-bold uppercase border-2 border-blue-500 rounded px-2 text-slate-900 bg-white outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleRenameBlock(group.nombre, editingBlockValue)}
                                      className="p-1 text-emerald-700 hover:bg-emerald-100 rounded cursor-pointer"
                                      title="Guardar nombre"
                                    >
                                      <Check size={14} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingBlockId(null)}
                                      className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                                      title="Cancelar"
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                ) : (
                                  <h3
                                    onClick={() => {
                                      setEditingBlockId(group.id);
                                      setEditingBlockValue(group.nombre);
                                    }}
                                    className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2 cursor-pointer hover:text-blue-700 group"
                                    title="Clic para renombrar este bloque"
                                  >
                                    <span>{group.nombre}</span>
                                    <Pencil size={11} className="text-slate-400 group-hover:text-blue-600 opacity-60 group-hover:opacity-100" />
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 border border-blue-200">
                                      {group.categoria}
                                    </span>
                                  </h3>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono font-bold text-slate-900 tabular-nums">
                                Subtotal: ${group.subtotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                              </span>
                            </div>
                          </div>

                          {/* Warranty Policy Note for this Operation */}
                          {group.garantiaTexto && (
                            <div className="px-4 py-1.5 border-b border-slate-100 bg-slate-50/50 text-[11px] text-slate-500 flex items-center gap-1.5 font-normal">
                              <ShieldCheck size={12} className="text-slate-400 shrink-0" />
                              <span>{group.garantiaTexto}</span>
                            </div>
                          )}

                          {/* Items Table */}
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/50 text-[10px] uppercase font-bold text-slate-500">
                                  <th className="py-2 px-3 w-28">Tipo</th>
                                  <th className="py-2 px-3">Concepto / Partida</th>
                                  <th className="py-2 px-3 text-center w-14">Cant.</th>
                                  <th className="py-2 px-3 text-right w-28">P. Unitario</th>
                                  <th className="py-2 px-3 text-right w-28">Importe</th>
                                  <th className="py-2 px-3 text-right w-28">Acciones</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 text-xs">
                                {/* Tires in this operation */}
                                {group.tires.map((t: any) => {
                                  const tire = t.inventario_llantas || t.llanta;
                                  const medida = tire ? `${tire.ancho}/${tire.perfil} R${tire.rin}` : "";
                                  const name = tire ? `${tire.marca} ${tire.modelo_llanta}` : (t.nombre || "Neumático");
                                  const qty = Number(t.cantidad || 1);
                                  const unit = Number(t.precio_unitario || 0);
                                  const sub = t.subtotal != null ? Number(t.subtotal) : unit * qty;
                                  return (
                                    <tr key={`g-tire-${t.id}`} className="hover:bg-slate-50/70">
                                      <td className="py-2 px-3 font-semibold text-blue-700 text-[11px]">
                                        🛞 Neumático
                                      </td>
                                      <td className="py-2 px-3">
                                        <div className="font-semibold text-slate-900">{name}</div>
                                        <div className="text-[11px] font-mono font-bold text-slate-600">{medida}</div>
                                        {inlineEdit?.itemId === t.id && inlineEdit?.field === "notas" ? (
                                          <input
                                            type="text"
                                            autoFocus
                                            placeholder="Observación o nota técnica..."
                                            value={inlineEdit?.value || ""}
                                            onChange={(e) => updateInlineEditValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit();
                                              else if (e.key === "Escape") setInlineEdit(null);
                                            }}
                                            onBlur={() => saveInlineEdit()}
                                            className="mt-1 h-7 text-[11px] border-2 border-blue-500 rounded px-2 text-slate-800 outline-none w-full max-w-[320px] bg-white"
                                          />
                                        ) : t.notas ? (
                                          <div
                                            onClick={() => setInlineEdit({ itemType: "llanta", itemId: t.id, field: "notas", value: t.notas || "" })}
                                            className="text-[11px] text-slate-600 cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 mt-0.5 inline-block transition-colors"
                                            title="Clic para editar observación"
                                          >
                                            📝 {t.notas}
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setInlineEdit({ itemType: "llanta", itemId: t.id, field: "notas", value: "" })}
                                            className="text-[10px] text-slate-400 hover:text-blue-600 mt-0.5 cursor-pointer block"
                                          >
                                            + Agregar observación
                                          </button>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-center tabular-nums font-bold">
                                        {inlineEdit?.itemId === t.id && inlineEdit?.field === "cantidad" ? (
                                          <input
                                            type="number"
                                            min="1"
                                            autoFocus
                                            value={inlineEdit?.value || ""}
                                            onChange={(e) => updateInlineEditValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit();
                                              else if (e.key === "Escape") setInlineEdit(null);
                                            }}
                                            onBlur={() => saveInlineEdit()}
                                            className="w-14 h-7 text-xs border-2 border-blue-500 rounded px-1 text-center font-bold outline-none"
                                          />
                                        ) : (
                                          <span
                                            onClick={() => setInlineEdit({ itemType: "llanta", itemId: t.id, field: "cantidad", value: String(qty) })}
                                            className="cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 text-slate-900 transition-colors inline-block"
                                            title="Clic para editar cantidad"
                                          >
                                            {qty}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                                        {inlineEdit?.itemId === t.id && inlineEdit?.field === "precio" ? (
                                          <input
                                            type="number"
                                            step="10"
                                            autoFocus
                                            value={inlineEdit?.value || ""}
                                            onChange={(e) => updateInlineEditValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit();
                                              else if (e.key === "Escape") setInlineEdit(null);
                                            }}
                                            onBlur={() => saveInlineEdit()}
                                            className="w-20 h-7 text-xs border-2 border-blue-500 rounded px-1 text-right font-bold outline-none"
                                          />
                                        ) : (
                                          <span
                                            onClick={() => setInlineEdit({ itemType: "llanta", itemId: t.id, field: "precio", value: String(unit) })}
                                            className="cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 text-slate-800 font-medium transition-colors inline-block"
                                            title="Clic para editar precio"
                                          >
                                            ${unit.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right font-bold text-slate-900 tabular-nums">
                                        ${sub.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                                      </td>
                                      <td className="py-2 px-3 text-right">
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveTire(t)}
                                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                          title="Eliminar neumático"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}

                                {/* Parts in this operation */}
                                {group.parts.map((r: any) => {
                                  const qty = Number(r.cantidad || 1);
                                  const unit = Number(r.precio_unitario || 0);
                                  const sub = r.subtotal != null ? Number(r.subtotal) : unit * qty;
                                  const isDeferred = r.estatus_aprobacion === "Diferido";
                                  return (
                                    <tr key={`g-part-${r.id}`} className={isDeferred ? "bg-slate-50 opacity-60" : "hover:bg-slate-50/70"}>
                                      <td className="py-2 px-3 font-semibold text-indigo-700 text-[11px]">
                                        🔩 Refacción
                                      </td>
                                      <td className="py-2 px-3">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          {inlineEdit?.itemId === r.id && inlineEdit?.field === "nombre" ? (
                                            <input
                                              type="text"
                                              autoFocus
                                              value={inlineEdit?.value || ""}
                                              onChange={(e) => updateInlineEditValue(e.target.value)}
                                              onKeyDown={(e) => {
                                                if (e.key === "Enter") saveInlineEdit();
                                                else if (e.key === "Escape") setInlineEdit(null);
                                              }}
                                              onBlur={() => saveInlineEdit()}
                                              className="h-7 text-xs border-2 border-blue-500 rounded px-2 font-bold text-slate-900 outline-none w-full max-w-[240px]"
                                            />
                                          ) : (
                                            <span
                                              onClick={() => setInlineEdit({ itemType: "refaccion", itemId: r.id, field: "nombre", value: r.nombre })}
                                              className="font-semibold text-slate-900 cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 transition-colors"
                                              title="Clic para editar nombre"
                                            >
                                              {r.nombre}
                                            </span>
                                          )}
                                          {/* Garantía discreta: solo si existe y no es 'Sin garantía' */}
                                          {r.garantia_especifica && r.garantia_especifica !== "Sin garantía" && (
                                            <span className="text-[10px] text-slate-400 font-mono">
                                              • Gtía: {r.garantia_especifica}
                                            </span>
                                          )}
                                        </div>
                                        {r.numero_parte && (
                                          <div className="text-[10px] text-slate-400 font-mono">
                                            P/N: {r.numero_parte}
                                          </div>
                                        )}
                                        {inlineEdit?.itemId === r.id && inlineEdit?.field === "notas" ? (
                                          <input
                                            type="text"
                                            autoFocus
                                            placeholder="Observación o nota técnica..."
                                            value={inlineEdit?.value || ""}
                                            onChange={(e) => updateInlineEditValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit();
                                              else if (e.key === "Escape") setInlineEdit(null);
                                            }}
                                            onBlur={() => saveInlineEdit()}
                                            className="mt-1 h-7 text-[11px] border-2 border-blue-500 rounded px-2 text-slate-800 outline-none w-full max-w-[320px] bg-white"
                                          />
                                        ) : r.notas ? (
                                          <div
                                            onClick={() => setInlineEdit({ itemType: "refaccion", itemId: r.id, field: "notas", value: r.notas || "" })}
                                            className="text-[11px] text-slate-600 cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 mt-0.5 inline-block transition-colors"
                                            title="Clic para editar observación"
                                          >
                                            📝 {r.notas}
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setInlineEdit({ itemType: "refaccion", itemId: r.id, field: "notas", value: "" })}
                                            className="text-[10px] text-slate-400 hover:text-blue-600 mt-0.5 cursor-pointer block"
                                          >
                                            + Agregar observación
                                          </button>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-center tabular-nums font-bold">
                                        {inlineEdit?.itemId === r.id && inlineEdit?.field === "cantidad" ? (
                                          <input
                                            type="number"
                                            min="1"
                                            autoFocus
                                            value={inlineEdit?.value || ""}
                                            onChange={(e) => updateInlineEditValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit();
                                              else if (e.key === "Escape") setInlineEdit(null);
                                            }}
                                            onBlur={() => saveInlineEdit()}
                                            className="w-14 h-7 text-xs border-2 border-blue-500 rounded px-1 text-center font-bold outline-none"
                                          />
                                        ) : (
                                          <span
                                            onClick={() => setInlineEdit({ itemType: "refaccion", itemId: r.id, field: "cantidad", value: String(qty) })}
                                            className="cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 text-slate-900 transition-colors inline-block"
                                            title="Clic para editar cantidad"
                                          >
                                            {qty}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                                        {inlineEdit?.itemId === r.id && inlineEdit?.field === "precio" ? (
                                          <input
                                            type="number"
                                            step="10"
                                            autoFocus
                                            value={inlineEdit?.value || ""}
                                            onChange={(e) => updateInlineEditValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit();
                                              else if (e.key === "Escape") setInlineEdit(null);
                                            }}
                                            onBlur={() => saveInlineEdit()}
                                            className="w-20 h-7 text-xs border-2 border-blue-500 rounded px-1 text-right font-bold outline-none"
                                          />
                                        ) : (
                                          <span
                                            onClick={() => setInlineEdit({ itemType: "refaccion", itemId: r.id, field: "precio", value: String(unit) })}
                                            className="cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 text-slate-800 font-medium transition-colors inline-block"
                                            title="Clic para editar precio"
                                          >
                                            ${unit.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right font-bold text-slate-900 tabular-nums">
                                        ${sub.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                                      </td>
                                      <td className="py-2 px-3 text-right">
                                        <div className="inline-flex items-center gap-1">
                                          {!isDeferred && (
                                            <button
                                              type="button"
                                              onClick={() => handleDeferPart(r)}
                                              title="Posponer para próxima visita (deslinde legal)"
                                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                                            >
                                              <Clock size={10} /> Posponer
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => handleRemovePart(r.id)}
                                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                            title="Eliminar refacción"
                                          >
                                            <Trash2 size={13} />
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}

                                {/* Services in this operation */}
                                {group.services.map((s: any) => {
                                  const qty = Number(s.cantidad || 1);
                                  const unit = Number(s.precio_cobrado || 0);
                                  const sub = unit * qty;
                                  const srvName = s.concepto_personalizado || s.servicios_taller?.nombre || s.nombre || "Servicio";
                                  const isCortesia = s.es_cortesia || unit === 0;
                                  const isDeferred = s.estatus_aprobacion === "Diferido";
                                  const isEditing = editingServiceId === s.id;

                                  return (
                                    <tr key={`g-srv-${s.id}`} className={isDeferred ? "bg-slate-50 opacity-60" : "hover:bg-slate-50/70"}>
                                      <td className="py-2 px-3 font-semibold text-emerald-700 text-[11px]">
                                        🔧 Mano Obra
                                      </td>
                                      <td className="py-2 px-3">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          {inlineEdit?.itemId === s.id && inlineEdit?.field === "nombre" ? (
                                            <input
                                              type="text"
                                              autoFocus
                                              value={inlineEdit?.value || ""}
                                              onChange={(e) => updateInlineEditValue(e.target.value)}
                                              onKeyDown={(e) => {
                                                if (e.key === "Enter") saveInlineEdit();
                                                else if (e.key === "Escape") setInlineEdit(null);
                                              }}
                                              onBlur={() => saveInlineEdit()}
                                              className="h-7 text-xs border-2 border-blue-500 rounded px-2 font-bold text-slate-900 outline-none w-full max-w-[240px]"
                                            />
                                          ) : (
                                            <span
                                              onClick={() => setInlineEdit({ itemType: "servicio", itemId: s.id, field: "nombre", value: srvName })}
                                              className="font-semibold text-slate-900 cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 transition-colors"
                                              title="Clic para editar concepto"
                                            >
                                              {srvName}
                                            </span>
                                          )}
                                          {isCortesia && (
                                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-0.5">
                                              <Gift size={10} /> GRATIS
                                            </span>
                                          )}
                                        </div>
                                        {inlineEdit?.itemId === s.id && inlineEdit?.field === "notas" ? (
                                          <input
                                            type="text"
                                            autoFocus
                                            placeholder="Observación o nota técnica..."
                                            value={inlineEdit?.value || ""}
                                            onChange={(e) => updateInlineEditValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit();
                                              else if (e.key === "Escape") setInlineEdit(null);
                                            }}
                                            onBlur={() => saveInlineEdit()}
                                            className="mt-1 h-7 text-[11px] border-2 border-blue-500 rounded px-2 text-slate-800 outline-none w-full max-w-[320px] bg-white"
                                          />
                                        ) : s.notas ? (
                                          <div
                                            onClick={() => setInlineEdit({ itemType: "servicio", itemId: s.id, field: "notas", value: s.notas || "" })}
                                            className="text-[11px] text-slate-600 cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 mt-0.5 inline-block transition-colors"
                                            title="Clic para editar observación"
                                          >
                                            📝 {s.notas}
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setInlineEdit({ itemType: "servicio", itemId: s.id, field: "notas", value: "" })}
                                            className="text-[10px] text-slate-400 hover:text-blue-600 mt-0.5 cursor-pointer block"
                                          >
                                            + Agregar observación
                                          </button>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-center tabular-nums font-bold">
                                        {inlineEdit?.itemId === s.id && inlineEdit?.field === "cantidad" ? (
                                          <input
                                            type="number"
                                            min="1"
                                            autoFocus
                                            value={inlineEdit?.value || ""}
                                            onChange={(e) => updateInlineEditValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit();
                                              else if (e.key === "Escape") setInlineEdit(null);
                                            }}
                                            onBlur={() => saveInlineEdit()}
                                            className="w-14 h-7 text-xs border-2 border-blue-500 rounded px-1 text-center font-bold outline-none"
                                          />
                                        ) : (
                                          <span
                                            onClick={() => setInlineEdit({ itemType: "servicio", itemId: s.id, field: "cantidad", value: String(qty) })}
                                            className="cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 text-slate-900 transition-colors inline-block"
                                            title="Clic para editar cantidad"
                                          >
                                            {qty}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right tabular-nums">
                                        {inlineEdit?.itemId === s.id && inlineEdit?.field === "precio" ? (
                                          <input
                                            type="number"
                                            step="10"
                                            autoFocus
                                            value={inlineEdit?.value || ""}
                                            onChange={(e) => updateInlineEditValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit();
                                              else if (e.key === "Escape") setInlineEdit(null);
                                            }}
                                            onBlur={() => saveInlineEdit()}
                                            className="w-20 h-7 text-xs border-2 border-blue-500 rounded px-1 text-right font-bold outline-none"
                                          />
                                        ) : (
                                          <span
                                            onClick={() => setInlineEdit({ itemType: "servicio", itemId: s.id, field: "precio", value: String(unit) })}
                                            className={`cursor-pointer hover:bg-blue-100/60 rounded px-1.5 py-0.5 transition-colors inline-block ${isCortesia ? "text-emerald-700 font-bold" : "text-slate-800 font-medium"}`}
                                            title="Clic para editar precio"
                                          >
                                            {isCortesia ? "$0.00" : `$${unit.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right font-bold tabular-nums">
                                        {isCortesia ? (
                                          <span className="text-emerald-700 font-black">$0.00</span>
                                        ) : (
                                          <span className="text-slate-900">${sub.toLocaleString("es-MX", { minimumFractionDigits: 2 })}</span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right">
                                        <div className="inline-flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => handleToggleCortesia(s)}
                                            title={isCortesia ? "Restaurar precio normal de catálogo" : "Hacer gratis / cortesía ($0.00)"}
                                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                              isCortesia
                                                ? "bg-emerald-600 text-white border-emerald-700"
                                                : "bg-white hover:bg-emerald-50 text-emerald-700 border-emerald-300"
                                            }`}
                                          >
                                            <Gift size={11} />
                                          </button>
                                          {!isDeferred && (
                                            <button
                                              type="button"
                                              onClick={() => handleDeferService(s)}
                                              title="Posponer para próxima visita (deslinde legal)"
                                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                                            >
                                              <Clock size={10} /> Posponer
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveService(s.id)}
                                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                            title="Eliminar mano de obra"
                                          >
                                            <Trash2 size={13} />
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {/* Operation Card Footer with Quick Add to this package */}
                          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs text-slate-600">
                              <span className="font-semibold text-slate-700 text-[11px]">Añadir a {group.nombre}:</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setServicePackage(group.nombre);
                                  setIsAddingService(true);
                                  setIsAddingPart(false);
                                  setIsAddingTire(false);
                                }}
                                className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-semibold text-slate-700 cursor-pointer shadow-2xs"
                              >
                                <Wrench size={11} className="inline mr-1 text-blue-600" /> + Mano de Obra
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPartPackage(group.nombre);
                                  setIsAddingPart(true);
                                  setIsAddingService(false);
                                  setIsAddingTire(false);
                                }}
                                className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-semibold text-slate-700 cursor-pointer shadow-2xs"
                              >
                                <Package size={11} className="inline mr-1 text-indigo-600" /> + Refacción
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setTirePackage(group.nombre);
                                  setIsAddingTire(true);
                                  setIsAddingService(false);
                                  setIsAddingPart(false);
                                }}
                                className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-semibold text-slate-700 cursor-pointer shadow-2xs"
                              >
                                <CircleDot size={11} className="inline mr-1 text-blue-600" /> + Neumático
                              </button>
                            </div>

                            <div className="text-xs font-mono font-bold text-slate-900">
                              Subtotal {group.nombre}: ${group.subtotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
              </div>
          {/* SECCIÓN: RECOMENDACIONES TÉCNICAS DECLINADAS HOY · DESLINDE LEGAL */}
          {totalCurrentDeferredCount > 0 && (
            <div className="bg-slate-50/90 border border-slate-300 rounded-lg shadow-2xs overflow-hidden">
              <div className="px-4 py-3 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert size={16} className="text-amber-700 shrink-0" />
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                      Recomendaciones Técnicas Declinadas Hoy · Deslinde Legal ({totalCurrentDeferredCount})
                    </h3>
                    <span className="text-[10px] text-slate-500 font-medium">
                      Pospuestas para próximas visitas · Excluidas 100% del saldo a cobrar hoy
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold font-mono text-slate-700 bg-slate-200/80 px-2 py-0.5 rounded">
                    Monto Referencial: ${totalCurrentDeferredAmount.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                  </span>
                </div>
              </div>

              <div className="p-3 bg-amber-50/50 border-b border-amber-200/60 text-[11px] text-slate-700 flex items-start gap-2">
                <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Nota de Deslinde de Responsabilidad:</strong> El cliente fue informado del desgaste o falla en estas partidas y decidió posponer la reparación para una fecha posterior. Aparecen registradas en la nota de servicio como evidencia técnica y quedan archivadas en el historial del vehículo.
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100/70 text-[10px] uppercase font-bold text-slate-500">
                      <th className="py-2 px-3">Tipo</th>
                      <th className="py-2 px-3">Concepto / Partida Pospuesta</th>
                      <th className="py-2 px-3 text-center">Cant.</th>
                      <th className="py-2 px-3 text-right">Cotizado Ref.</th>
                      <th className="py-2 px-3 text-center">Estatus</th>
                      <th className="py-2 px-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 bg-white">
                    {currentDeferredServices.map((s: any) => {
                      const srvName = s.concepto_personalizado || s.servicios_taller?.nombre || "Mano de Obra";
                      const qty = Number(s.cantidad || 1);
                      const unit = Number(s.precio_cobrado || 0);
                      const sub = unit * qty;
                      return (
                        <tr key={`def-srv-${s.id}`} className="hover:bg-slate-50/60">
                          <td className="py-2.5 px-3 font-semibold text-emerald-800 text-[11px]">
                            🔧 Mano Obra
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-semibold text-slate-900">{srvName}</span>
                            {s.servicios_taller?.categoria && (
                              <span className="text-[10px] text-slate-500 ml-1.5 font-medium">
                                ({s.servicios_taller.categoria})
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                            {qty}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-400 line-through">
                            ${sub.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                              Pospuesto
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleReactivateService(s)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-colors cursor-pointer"
                                title="Autorizar e incluir en la orden de hoy"
                              >
                                <Check size={12} strokeWidth={2.5} /> Autorizar hoy
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveService(s.id)}
                                className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                                title="Eliminar partida definitivamente"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {currentDeferredParts.map((part: any) => {
                      const qty = Number(part.cantidad || 1);
                      const sub = part.subtotal != null ? Number(part.subtotal) : Number(part.precio_unitario || 0) * qty;
                      return (
                        <tr key={`def-part-${part.id}`} className="hover:bg-slate-50/60">
                          <td className="py-2.5 px-3 font-semibold text-indigo-800 text-[11px]">
                            🔩 Refacción
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-semibold text-slate-900">{part.nombre}</span>
                            {part.numero_parte && (
                              <span className="text-[10px] text-slate-500 ml-1.5 font-mono">
                                (P/N: {part.numero_parte})
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                            {qty}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-400 line-through">
                            ${sub.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                              Pospuesto
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleReactivatePart(part)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-colors cursor-pointer"
                                title="Autorizar e incluir en la orden de hoy"
                              >
                                <Check size={12} strokeWidth={2.5} /> Autorizar hoy
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemovePart(part.id)}
                                className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                                title="Eliminar partida definitivamente"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECCIÓN GLOBAL: TICKETS Y FACTURAS DE PROVEEDORES (COSTOS REALES DE LA ORDEN) */}
          <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Receipt size={16} className="text-indigo-600" />
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Tickets y Facturas de Proveedores ({orderCompras.length})
                  </h3>
                  <span className="text-[10px] text-slate-500 font-medium">
                    Evidencias de compra, pólizas de garantía y costo real de la orden
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAttachingPartForEvidence(null);
                    setIsRegistrarTicketModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                >
                  <Plus size={13} /> + Registrar Ticket / Factura
                </button>
              </div>
            </div>

            {orderCompras.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 space-y-1">
                <p className="font-medium text-slate-600">No hay facturas o tickets de proveedores registrados en esta orden.</p>
                <p className="text-[11px] text-slate-400">
                  Registra los comprobantes del proveedor (AutoZone, Rolcar, etc.) para vincular las notas/facturas, fotos de evidencia y calcular la utilidad real.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/50 text-[10px] uppercase font-bold text-slate-500">
                      <th className="py-2 px-3">Folio / Ticket</th>
                      <th className="py-2 px-3">Proveedor</th>
                      <th className="py-2 px-3">Fecha</th>
                      <th className="py-2 px-3">Forma de Pago</th>
                      <th className="py-2 px-3 text-right">Monto Costo</th>
                      <th className="py-2 px-3 text-center">Evidencia</th>
                      <th className="py-2 px-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {orderCompras.map((compra: any) => {
                      const provNombre = compra.proveedores?.nombre_comercial || "Proveedor";
                      const monto = Number(compra.monto_costo || 0);
                      return (
                        <tr key={compra.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                            #{compra.folio_ticket_nota || "S/F"}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800">
                            {provNombre}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 tabular-nums">
                            {compra.fecha_compra || compra.created_at?.split("T")[0] || "-"}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                              {compra.fuente_pago === "CAJA_CHICA"
                                ? "Caja Chica (Efectivo)"
                                : compra.fuente_pago === "TRANSFERENCIA"
                                ? "Transferencia"
                                : compra.fuente_pago === "CREDITO_PENDIENTE"
                                ? "Crédito CxP"
                                : "Efectivo mostrador"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                            ${monto.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {compra.evidencia_url ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedTicketEvidence({
                                    evidenciaUrl: compra.evidencia_url,
                                    folio: compra.folio_ticket_nota,
                                    proveedorNombre: provNombre,
                                    descripcion: compra.descripcion || "Compra de refacciones",
                                    monto: monto,
                                    fechaCompra: compra.fecha_compra,
                                    fechaVencimientoGarantia: compra.fecha_vencimiento_garantia,
                                    estatusGarantia: compra.estatus_garantia || "VIGENTE",
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                                title="Ver comprobante"
                              >
                                <FileText size={11} className="text-emerald-600" />
                                <span>Ver</span>
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400">Sin archivo</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteCompraProveedor(compra.id)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              title="Eliminar comprobante"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-xs">
                      <td colSpan={4} className="py-2 px-3 text-slate-700">
                        Total Costo Proveedores (Tickets de la Orden):
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-indigo-900">
                        ${totalComprasProveedores.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>

            {/* Right 4 Cols: Resumen Financiero y Rentabilidad */}
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs space-y-4 sticky top-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-emerald-50 border border-emerald-200/60 flex items-center justify-center shrink-0">
                      <TrendingUp size={14} className="text-emerald-600" />
                    </div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                      Rentabilidad y Finanzas
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/60">
                    IVA {empresa?.tasa_iva ?? 16}%
                  </span>
                </div>

                {/* Revenue Breakdown */}
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Mano de Obra ({activeServices.length}):</span>
                    <span className="font-semibold text-slate-900 tabular-nums font-mono">
                      ${subtotalServicios.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Refacciones Sobre Pedido ({activeParts.length}):</span>
                    <span className="font-semibold text-slate-900 tabular-nums font-mono">
                      ${subtotalRefacciones.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Neumáticos de Stock ({activeTires.length}):</span>
                    <span className="font-semibold text-slate-900 tabular-nums font-mono">
                      ${subtotalLlantas.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Internal Shop Costs & Gross Margin Box */}
                <div className="bg-slate-50/80 border border-slate-200/90 rounded-xl p-3 space-y-1.5 text-[11px]">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Costos Internos de la Orden
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Costo Proveedores (Refacciones):</span>
                    <span className="tabular-nums font-mono">
                      -${costoRefaccionesOrden.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  {totalComprasProveedores > 0 && (
                    <div className="text-[10px] text-slate-400 text-right -mt-1 font-mono">
                      ({orderCompras.length} ticket{orderCompras.length > 1 ? "s" : ""} registrado{orderCompras.length > 1 ? "s" : ""})
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>Costo Adquisición Neumáticos:</span>
                    <span className="tabular-nums font-mono">
                      -${costoLlantas.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Comisión Técnico Asignado:</span>
                    <span className="tabular-nums font-mono">
                      -${comisionTecnicoTotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="border-t border-slate-200/80 pt-2 mt-1 flex justify-between items-center">
                    <span className="font-bold text-slate-800">Utilidad Bruta Estimada:</span>
                    <div className="text-right">
                      <span className="font-black text-emerald-700 text-xs tabular-nums font-mono">
                        ${utilidadBruta.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                      </span>
                      <span className="ml-1.5 px-1.5 py-0.5 rounded-md bg-emerald-100/80 text-emerald-800 font-mono text-[10px] font-bold tabular-nums">
                        {margenBrutoPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Grand Total & Balance */}
                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <div className="flex justify-between items-baseline">
                    <span className="text-xs font-bold uppercase text-slate-500 tracking-wider">Gran Total</span>
                    <span className="text-2xl font-black text-slate-900 tabular-nums font-mono">
                      ${granTotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-500 font-medium">Total Pagado / Abonado:</span>
                    <span className="font-bold text-emerald-600 tabular-nums font-mono">
                      ${totalPagado.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 rounded-xl bg-amber-50/90 border border-amber-200/80">
                    <span className="text-xs font-bold uppercase text-amber-900 tracking-wider">
                      Saldo por Cobrar
                    </span>
                    <span className="text-lg font-black text-amber-800 tabular-nums font-mono">
                      ${saldoPendiente.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  {ENABLE_PROMO_AND_CARD_DIFF_PRICING && (
                    <div className="p-2.5 rounded-md bg-slate-50 border border-slate-200 text-xs flex flex-col gap-1.5">
                      <span className="text-[11px] font-bold text-slate-700">Precios según forma de pago:</span>
                      <div className="flex items-center justify-between text-slate-700">
                        <span>• Precio Promoción (Efectivo / Transferencia):</span>
                        <span className="font-mono font-bold text-slate-900">${granTotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-700">
                        <span>• Pago con Tarjeta TPV:</span>
                        <span className="font-mono font-bold text-slate-900">${precioTarjetaCalculado.toLocaleString("es-MX", { minimumFractionDigits: 2 })}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick Actions */}
                <div className="pt-1 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleSendWhatsApp}
                    className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-xs cursor-pointer"
                  >
                    <MessageCircle size={15} /> Enviar Cotización por WhatsApp
                  </button>
                  {saldoPendiente <= 0.01 ? (
                    <div className="flex flex-col gap-2">
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                          Orden 100% Liquidada
                        </span>
                        <span className="font-mono text-emerald-900 font-black">
                          ${totalPagado.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      {order.estado !== "Entregado" ? (
                        <button
                          type="button"
                          onClick={handleInitiateDelivery}
                          className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer"
                        >
                          <Car size={15} /> Marcar como Entregado al Cliente
                        </button>
                      ) : (
                        <div className="text-center py-2 text-xs font-bold text-slate-500 bg-slate-100 rounded-xl">
                          ✓ Vehículo Entregado al Cliente
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectTab("pagos")}
                      className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-black flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer"
                    >
                      <Banknote size={15} /> Proceder al Cobro en Caja →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSelectTab("impresion")}
                    className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Printer size={14} /> Ver Hoja de Recepción Imprimible
                  </button>
                </div>
              </div>
            </div>
          </div>

        {/* TAB 2: INSPECCIÓN DIGITAL (DVI) Y RECEPCIÓN */}
        <div className={activeTab === "dvi" ? "space-y-4" : "hidden"}>
          <VisualInspectionPanel
            ordenId={order.id}
            empresaId={order.empresa_id || empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294"}
            sucursalId={order.sucursal_id || sucursalActiva?.id || null}
            ordenEstado={order.estado}
            isExpressOrder={isExpressOrder}
            isVisible={activeTab === "dvi"}
            onCountChange={setVisualPhotoCount}
          />
          {isExpressOrder && dviItems.length === 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                      Express
                    </span>
                    <span className="text-xs font-bold text-slate-800">Atención Directa en Rampa</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Esta orden ingresó para servicio rápido sin inspección de patio inicial. Si detectas un hallazgo al desmontar la unidad, puedes registrarlo a continuación.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddingDvi(true)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                >
                  + Registrar Hallazgo en Rampa
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left 7 Cols: Persistent DVI CRUD */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                      Inspección Digital Multipunto (DVI Persistente)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Los cambios se reflejan en tiempo real en el Portal del Cliente (`/orden/{orderId.slice(0, 8)}`).
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {dviItems.length === 0 && (
                      <button
                        type="button"
                        disabled={savingDviLoading}
                        onClick={handleLoadDviTemplate}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <Sparkles size={13} /> Cargar Plantilla Multipunto 6 Puntos
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsAddingDvi(!isAddingDvi)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus size={13} /> Agregar Punto
                    </button>
                  </div>
                </div>

                {isAddingDvi && (
                  <div className="p-4 bg-blue-50/40 border-b border-slate-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Categoría
                        </label>
                        <CustomSelect
                          value={newDviCategoria}
                          onChange={(val) => setNewDviCategoria(val)}
                          options={[
                            { value: "Frenos", label: "Sistema de Frenos" },
                            { value: "Suspensión y Dirección", label: "Suspensión y Dirección" },
                            { value: "Neumáticos", label: "Neumáticos y Alineación" },
                            { value: "Motor y Fluidos", label: "Motor y Fluidos" },
                            { value: "Sistema Eléctrico", label: "Sistema Eléctrico" },
                            { value: "Seguridad y Chasis", label: "Seguridad y Chasis" },
                          ]}
                          variant="compact"
                          className="w-full"
                          triggerClassName="h-8 text-xs bg-white border-slate-300"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Punto de Inspección
                        </label>
                        <input
                          type="text"
                          placeholder="Ej. Balatas Delanteras y Discos Ventilados"
                          value={newDviPunto}
                          onChange={(e) => setNewDviPunto(e.target.value)}
                          className="w-full h-8 text-xs bg-white border border-slate-300 rounded px-2.5"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Severidad Semáforo
                        </label>
                        <CustomSelect<"verde" | "amarillo" | "rojo">
                          value={newDviSeveridad}
                          onChange={(val) => setNewDviSeveridad(val)}
                          options={[
                            { value: "verde", label: "Verde — En Buen Estado", dotColor: "bg-emerald-500" },
                            { value: "amarillo", label: "Amarillo — Precaución / Pronto", dotColor: "bg-amber-500" },
                            { value: "rojo", label: "Rojo — Reparación Urgente", dotColor: "bg-rose-500" },
                          ]}
                          variant="compact"
                          className="w-full"
                          triggerClassName="h-8 text-xs bg-white border-slate-300 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Costo Estimado Reparación ($)
                        </label>
                        <input
                          type="number"
                          placeholder="0.00"
                          value={newDviCosto}
                          onChange={(e) => setNewDviCosto(e.target.value)}
                          className="w-full h-8 text-xs bg-white border border-slate-300 rounded px-2.5 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          URL Evidencia Fotográfica
                        </label>
                        <input
                          type="text"
                          placeholder="https://images.unsplash.com/..."
                          value={newDviFoto}
                          onChange={(e) => setNewDviFoto(e.target.value)}
                          className="w-full h-8 text-xs bg-white border border-slate-300 rounded px-2.5"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Hallazgo / Diagnóstico Técnico y Acción Recomendada
                      </label>
                      <input
                        type="text"
                        placeholder="Ej. Balatas delanteras al 15% de vida, requiere reemplazo urgente y rectificado..."
                        value={newDviObs}
                        onChange={(e) => setNewDviObs(e.target.value)}
                        className="w-full h-8 text-xs bg-white border border-slate-300 rounded px-2.5 focus:border-blue-500 outline-none"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsAddingDvi(false)}
                        className="px-3 h-7 text-xs text-slate-600"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={!newDviPunto.trim() || savingDviLoading}
                        onClick={handleAddDviPoint}
                        className="px-4 h-7 rounded bg-blue-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Guardar Punto DVI
                      </button>
                    </div>
                  </div>
                )}

                {dviItems.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-xs text-slate-500">
                      Esta orden aún no tiene puntos de inspección registrados.
                    </p>
                    <button
                      type="button"
                      onClick={handleLoadDviTemplate}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-slate-900 text-white text-xs font-bold cursor-pointer"
                    >
                      <Sparkles size={14} /> Inicializar Check-list Multipunto Estándar (6 Puntos)
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {dviItems.map((item) => (
                      <div key={item.id} className="p-4 space-y-2.5 hover:bg-slate-50/50">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                              {item.categoria}
                            </span>
                            <h4 className="text-xs font-bold text-slate-900">
                              {item.punto_inspeccion}
                            </h4>
                          </div>

                          {/* Traffic-Light Buttons */}
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleUpdateDviItem(item.id, { severidad: "verde" })}
                              className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                                item.severidad === "verde"
                                  ? "bg-emerald-600 text-white shadow-2xs"
                                  : "bg-slate-100 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700"
                              }`}
                            >
                              Bien
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateDviItem(item.id, { severidad: "amarillo" })
                              }
                              className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                                item.severidad === "amarillo"
                                  ? "bg-amber-500 text-white shadow-2xs"
                                  : "bg-slate-100 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                              }`}
                            >
                              Precaución
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateDviItem(item.id, { severidad: "rojo" })}
                              className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                                item.severidad === "rojo"
                                  ? "bg-red-600 text-white shadow-2xs"
                                  : "bg-slate-100 text-slate-500 hover:bg-red-50 hover:text-red-700"
                              }`}
                            >
                              Urgente
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveDviItem(item.id)}
                              className="p-1 text-slate-400 hover:text-red-600 ml-1 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            type="text"
                            defaultValue={item.observaciones || item.recomendacion || ""}
                            onBlur={(e) =>
                              handleUpdateDviItem(item.id, {
                                observaciones: e.target.value,
                                recomendacion: e.target.value,
                              })
                            }
                            placeholder="Hallazgo técnico y recomendación..."
                            className="sm:col-span-10 h-7 text-[11px] bg-white border border-slate-200 rounded px-2 text-slate-700 focus:border-blue-400 outline-none"
                          />
                          <input
                            type="number"
                            defaultValue={item.costo_estimado || ""}
                            onBlur={(e) =>
                              handleUpdateDviItem(item.id, {
                                costo_estimado: parseFloat(e.target.value) || 0,
                              })
                            }
                            placeholder="$ Est."
                            className="sm:col-span-2 h-7 text-[11px] bg-white border border-slate-200 rounded px-2 text-right font-mono tabular-nums focus:border-blue-400 outline-none"
                          />
                        </div>

                        {(item.severidad === "amarillo" || item.severidad === "rojo") && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-2">
                              {item.foto_url ? (
                                <a
                                  href={item.foto_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 hover:underline"
                                >
                                  <Camera size={12} /> Ver Foto Evidencia Adjunta
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateDviItem(item.id, {
                                      foto_url:
                                        "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=800&q=80",
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-blue-600 cursor-pointer"
                                >
                                  <Camera size={12} /> + Adjuntar Foto Evidencia
                                </button>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleSendDviToDeferred(item)}
                              disabled={item.estatus_cliente === "Diferido"}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 disabled:opacity-50 cursor-pointer"
                            >
                              <History size={11} />
                              {item.estatus_cliente === "Diferido"
                                ? "Enviado a Trabajos Diferidos ✓"
                                : "Enviar a Trabajos Diferidos"}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right 5 Cols: Reception Checklist & Technical Diagnosis */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Datos de Recepción y Diagnóstico
                  </h3>
                  {receptionSavedToast && (
                    <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                      <Check size={13} /> Guardado
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Kilometraje (km)
                    </label>
                    <input
                      type="number"
                      value={recKilometraje}
                      onChange={(e) => setRecKilometraje(e.target.value)}
                      className="w-full h-8 text-xs bg-white border border-slate-300 rounded px-2 font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Nivel Gasolina
                    </label>
                    <CustomSelect
                      value={recGasolina}
                      onChange={(val) => setRecGasolina(val)}
                      options={[
                        { value: "Vacío", label: "Vacío", dotColor: "bg-rose-500" },
                        { value: "1/4", label: "1/4", dotColor: "bg-amber-500" },
                        { value: "1/2", label: "1/2", dotColor: "bg-blue-500" },
                        { value: "3/4", label: "3/4", dotColor: "bg-emerald-500" },
                        { value: "Lleno", label: "Lleno", dotColor: "bg-emerald-600" },
                      ]}
                      variant="compact"
                      className="w-full"
                      triggerClassName="h-8 text-xs bg-white border-slate-300 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Bahía / Rampa
                    </label>
                    <CustomSelect
                      value={recBahia}
                      onChange={(val) => setRecBahia(val)}
                      options={[
                        { value: "", label: "Sin asignar" },
                        ...estacionesList.map((b) => ({ value: b, label: b })),
                      ]}
                      variant="compact"
                      className="w-full"
                      triggerClassName="h-8 text-xs bg-white border-slate-300"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1.5">
                    Inventario de Recepción (Check-in)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-md border border-slate-200">
                    {CHECKLIST_ITEMS.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={!!recChecklist[item.key]}
                          onChange={(e) =>
                            setRecChecklist((prev) => ({
                              ...prev,
                              [item.key]: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        {item.label}
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                      Motivo de Ingreso / Solicitud del Cliente
                    </label>
                    <span className="text-[9.5px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/60">
                      Público · Aparece en Ticket, PDF y WhatsApp
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={recProblema}
                    onChange={(e) => setRecProblema(e.target.value)}
                    placeholder="Describe el síntoma o motivo reportado por el cliente al ingresar el vehículo (ej. Ruido al frenar, testigo encendido, vibración)..."
                    className="w-full text-xs bg-white border border-slate-300 rounded-md p-2.5 text-slate-900 focus:border-blue-500 outline-none"
                  />
                </div>

                <div className="bg-amber-50/70 border border-amber-200/80 rounded-lg p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                      <Lock size={12} className="text-amber-700" />
                      <span>Nota Interna del Taller (Privada)</span>
                    </label>
                    <span className="text-[9.5px] font-semibold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded border border-amber-300/70">
                      🔒 Sólo personal del taller · Oculto al cliente
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={recNotasInternas}
                    onChange={(e) => setRecNotasInternas(e.target.value)}
                    placeholder="Observaciones internas del taller, condiciones especiales de entrega, acuerdos de crédito/pago, advertencias mecánicas del piso..."
                    className="w-full text-xs bg-white border border-amber-300 rounded-md p-2.5 text-slate-900 focus:border-amber-500 outline-none placeholder:text-amber-700/50"
                  />
                </div>

                <button
                  type="button"
                  disabled={savingReception}
                  onClick={handleSaveReception}
                  className="w-full py-2.5 px-4 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Save size={14} />
                  {savingReception ? "Guardando..." : "Guardar Recepción y Notas"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* TAB 3: PAGOS Y COBRANZA */}
        <div className={activeTab === "pagos" ? "grid grid-cols-1 lg:grid-cols-12 gap-5" : "hidden"}>
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Historial de Pagos y Abonos de la Orden ({pagosList.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingPayment(true);
                      if (saldoPendiente > 0) setPaymentAmount(String(saldoPendiente));
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus size={13} /> Registrar Cobro
                  </button>
                </div>

                {pagosList.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    No se han registrado pagos para esta orden todavía.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/60 text-[10px] uppercase font-bold text-slate-500">
                        <th className="py-2.5 px-3">Fecha</th>
                        <th className="py-2.5 px-3">Método / Proveedor</th>
                        <th className="py-2.5 px-3">Referencia</th>
                        <th className="py-2.5 px-3 text-center">Estatus</th>
                        <th className="py-2.5 px-3 text-right">Monto</th>
                        <th className="py-2.5 px-3 text-right"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {pagosList.map((p: any) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 tabular-nums text-slate-600">
                            {new Date(p.fecha_pago).toLocaleString("es-MX", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              {p.proveedor_pago}
                              {p.cuenta_bancaria?.es_fiscal && (
                                <span className="text-[9px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold border border-emerald-200">
                                  SAT
                                </span>
                              )}
                            </div>
                            {p.metodo_detalle && (
                              <div className="text-[10px] text-slate-500">{p.metodo_detalle}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                            {p.referencia || p.external_transaction_id || "CAJA-MOSTRADOR"}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                (p.estatus === "Aprobado" || p.estatus === "COMPLETADO")
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {p.estatus}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="font-bold text-slate-900 tabular-nums">
                              ${Number(p.monto_total).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                            </div>
                            {Number(p.descuento_aplicado || 0) > 0 && (
                              <div className="text-[10px] text-emerald-700 font-bold tabular-nums">
                                Desc. Efectivo: -${Number(p.descuento_aplicado).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                title="Imprimir ticket"
                                onClick={() => {
                                  setSelectedReceiptPayment(p);
                                  setShowReceiptModal(true);
                                }}
                                className="p-1 text-slate-500 hover:text-blue-600 cursor-pointer"
                              >
                                <Receipt size={14} />
                              </button>
                              <button
                                type="button"
                                title="Eliminar pago"
                                onClick={() => handleRemovePayment(p.id)}
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Right 5 Cols: Terminal Oficial de Cobro POS */}
            <div className="lg:col-span-5">
              {saldoPendiente <= 0 ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-center flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                    <CheckCircle2 size={28} />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-emerald-950">Orden 100% Liquidada</h4>
                    <p className="text-xs text-emerald-700 mt-0.5">
                      No hay saldo pendiente por cobrar en esta orden.
                    </p>
                  </div>
                  {order.pagos_orden && order.pagos_orden.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const lastP = order.pagos_orden[order.pagos_orden.length - 1];
                        setSelectedReceiptPayment(lastP || null);
                        setReceiptPaymentsList(order.pagos_orden);
                        setShowReceiptModal(true);
                      }}
                      className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
                    >
                      <Receipt size={14} /> Imprimir Recibo Oficial
                    </button>
                  )}
                </div>
              ) : !turnoActivo ? (
                <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-6 text-center flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-700">
                    <Unlock size={24} />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-amber-950">Caja de Mostrador Cerrada</h4>
                    <p className="text-xs text-amber-800 mt-1 max-w-sm">
                      Para recepcionar dinero en efectivo o terminales y registrar este ingreso en el Corte Z, es necesario iniciar el turno de caja.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAbrirTurnoOpen(true)}
                    className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
                  >
                    <Unlock size={14} /> Abrir Turno de Caja
                  </button>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col gap-4">
                  {/* Header con estatus del turno */}
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                        Terminal de Cobro POS
                      </h3>
                      <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-1 mt-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Turno Abierto • Gaveta Lista
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-slate-500">
                      Folio #{1000 + Number(order.folio || 1)}
                    </span>
                  </div>

                  {/* Banner Total por Cobrar */}
                  <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-500 block">Total por Cobrar</span>
                      <div className="text-2xl font-black text-slate-900 tabular-nums">
                        ${(posPaymentMethod === "Efectivo" ? cashTotalPorCobrar : saldoPendiente).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                        <span className="text-xs font-semibold text-slate-500 ml-1.5">MXN</span>
                      </div>
                    </div>
                    {hasCashDiscount && posPaymentMethod === "Efectivo" && cashAhorro > 0 && (
                      <div className="text-right">
                        <span className="text-[10px] font-bold uppercase text-emerald-700 block">Precio Promoción (-{cashDiscountPct}%)</span>
                        <span className="text-xs font-black text-emerald-700 tabular-nums">Ahorro: -${cashAhorro.toFixed(2)}</span>
                      </div>
                    )}
                  </div>

                  {/* Selector Guiado de Métodos de Pago */}
                  <div className="flex flex-col gap-2.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                      ¿Cómo paga el cliente?
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {/* Efectivo */}
                      <button
                        type="button"
                        onClick={() => setPosPaymentMethod("Efectivo")}
                        className={`p-2.5 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                          posPaymentMethod === "Efectivo"
                            ? "border-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-600/20"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Banknote size={16} className="text-emerald-600" />
                          <span className="text-[8.5px] font-bold uppercase text-emerald-700 bg-emerald-100 px-1 py-0.2 rounded">
                            Directo
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-800">Efectivo</span>
                        <span className="text-[10px] text-slate-400">Gaveta</span>
                      </button>

                      {/* Tarjeta TPV */}
                      <button
                        type="button"
                        onClick={() => setPosPaymentMethod("TPV")}
                        className={`p-2.5 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                          posPaymentMethod === "TPV"
                            ? "border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/20"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <CreditCard size={16} className="text-blue-600" />
                          <span className="text-[8.5px] font-bold uppercase text-blue-700 bg-blue-100 px-1 py-0.2 rounded">
                            TPV
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-800">Tarjeta</span>
                        <span className="text-[10px] text-slate-400">Terminal</span>
                      </button>

                      {/* Transferencia SPEI */}
                      <button
                        type="button"
                        onClick={() => setPosPaymentMethod("SPEI")}
                        className={`p-2.5 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                          posPaymentMethod === "SPEI"
                            ? "border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/20"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Landmark size={16} className="text-indigo-600" />
                          <span className="text-[8.5px] font-bold uppercase text-indigo-700 bg-indigo-100 px-1 py-0.2 rounded">
                            Bancos
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-800">SPEI</span>
                        <span className="text-[10px] text-slate-400">Transferencia</span>
                      </button>
                    </div>

                    {/* Fila secundaria: Multi-Método o BNPL */}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setPosPaymentMethod("SPLIT")}
                        className={`flex-1 py-1.5 px-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          posPaymentMethod === "SPLIT"
                            ? "border-amber-600 bg-amber-50 text-amber-900 ring-2 ring-amber-600/20"
                            : "border-slate-200 hover:border-slate-300 text-slate-600 bg-slate-50/70"
                        }`}
                      >
                        <Split size={13} />
                        Pago Dividido (Multi-Método)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPosPaymentMethod("BNPL")}
                        className={`flex-1 py-1.5 px-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          posPaymentMethod === "BNPL"
                            ? "border-sky-600 bg-sky-50 text-sky-900 ring-2 ring-sky-600/20"
                            : "border-slate-200 hover:border-slate-300 text-slate-600 bg-slate-50/70"
                        }`}
                      >
                        <Smartphone size={13} />
                        Kueski / Atrato
                      </button>
                    </div>
                  </div>

                  {/* FORMULARIO DINÁMICO POR MÉTODO */}
                  {/* 1. EFECTIVO */}
                  {posPaymentMethod === "Efectivo" && (
                    <div className="flex flex-col gap-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200/80">
                      

                      {/* Billetes rápidos */}
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-500 block mb-1.5">Billetes sugeridos</span>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                          {["100", "200", "500", "1000"].map((b) => (
                            <button
                              key={b}
                              type="button"
                              onClick={() => setCashGiven((prev) => String((parseFloat(prev) || 0) + Number(b)))}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-emerald-500 hover:text-emerald-700 text-slate-700 shadow-2xs transition-all cursor-pointer"
                            >
                              +${b}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setCashGiven(String(cashTotalPorCobrar))}
                            className="px-2.5 py-1 rounded-lg bg-emerald-100/70 border border-emerald-300 text-emerald-800 hover:bg-emerald-200 shadow-2xs transition-all cursor-pointer ml-auto"
                          >
                            Pago Exacto
                          </button>
                        </div>
                      </div>

                      {/* Input de Efectivo Recibido y Cambio */}
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            Efectivo Recibido:
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={cashGiven}
                            onChange={(e) => setCashGiven(e.target.value)}
                            placeholder={String(cashTotalPorCobrar)}
                            className="w-full h-10 text-base font-black bg-white border border-slate-300 rounded-xl px-3 text-slate-900 tabular-nums focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div className="bg-white border border-slate-200 rounded-xl p-2.5 flex flex-col justify-center">
                          <span className="text-[10px] font-bold uppercase text-slate-500 block">
                            Cambio a Devolver
                          </span>
                          {cashGivenVal > 0 && cashFaltanteVal > 0 ? (
                            <span className="text-sm font-black text-amber-600 tabular-nums">
                              Faltan ${cashFaltanteVal.toFixed(2)}
                            </span>
                          ) : (
                            <span className="text-xl font-black text-slate-900 tabular-nums">
                              ${cashChangeVal.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 2. TARJETA TPV */}
                  {posPaymentMethod === "TPV" && (
                    <div className="flex flex-col gap-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200/80">
                      <div className="flex items-center justify-between p-2.5 rounded-lg bg-blue-50/70 border border-blue-200/80">
                        <span className="text-xs font-bold text-slate-700">Monto con Tarjeta TPV:</span>
                        <span className="text-sm font-black font-mono text-slate-900">
                          ${montoTarjetaPendiente.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                        </span>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Terminal / Dispositivo TPV
                        </label>
                        <CustomSelect
                          value={tpvType}
                          onChange={(val) => setTpvType(val)}
                          options={[
                            { value: "BanBajío TPV (Débito/Crédito)", label: "BanBajío TPV (Débito / Crédito)" },
                            { value: "Mercado Pago Point Smart", label: "Mercado Pago (Point Smart)" },
                            { value: "Clip Total TPV", label: "Clip Total" },
                          ]}
                          variant="default"
                          className="w-full"
                          triggerClassName="h-9 text-xs font-bold bg-white border-slate-300 rounded-xl text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1.5">
                          Plan de Pago / Mensualidades (MSI)
                        </label>
                        <div className="grid grid-cols-5 gap-1.5">
                          {[
                            { value: null, label: "1 Exh." },
                            { value: 3, label: "3 Meses" },
                            { value: 6, label: "6 Meses" },
                            { value: 9, label: "9 Meses" },
                            { value: 12, label: "12 Meses" },
                          ].map((opt) => {
                            const isSelected = tpvPlazoMsi === opt.value;
                            return (
                              <button
                                key={String(opt.value)}
                                type="button"
                                onClick={() => setTpvPlazoMsi(opt.value)}
                                className={`h-10 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                                  isSelected
                                    ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                                    : "bg-white text-slate-700 border-slate-300 hover:border-blue-400"
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        {tpvPlazoMsi && montoTarjetaPendiente > 0 && (
                          <p className="text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5 mt-2 flex items-center justify-between">
                            <span>{tpvPlazoMsi} mensualidades sin intereses:</span>
                            <span className="font-mono font-black">
                              ${(montoTarjetaPendiente / tpvPlazoMsi).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / mes
                            </span>
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Folio / No. Autorización Voucher
                        </label>
                        <input
                          type="text"
                          value={tpvAuth}
                          onChange={(e) => setTpvAuth(e.target.value)}
                          placeholder="Ej. AUTH-98241"
                          className="w-full h-9 text-xs font-mono bg-white border border-slate-300 rounded-xl px-3 text-slate-900"
                        />
                      </div>
                    </div>
                  )}

                  {/* 3. SPEI */}
                  {posPaymentMethod === "SPEI" && (
                    <div className="flex flex-col gap-3 bg-blue-50/50 p-3.5 rounded-xl border border-blue-200/80">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-blue-900 mb-1">
                          Cuenta Receptora SPEI
                        </label>
                        <CustomSelect
                          value={selectedCuentaBancariaId}
                          onChange={(val) => setSelectedCuentaBancariaId(val)}
                          options={cuentasBancarias.map((cb) => ({
                            value: cb.id,
                            label: `${cb.alias} (${cb.banco})`,
                            description: cb.es_fiscal ? "Fiscal SAT" : "Operativa",
                          }))}
                          placeholder="Seleccionar cuenta..."
                          variant="default"
                          className="w-full"
                          triggerClassName="h-9 text-xs font-bold bg-white border-blue-300 rounded-xl text-slate-900"
                        />
                      </div>

                      {(() => {
                        const cb = cuentasBancarias.find((c) => c.id === selectedCuentaBancariaId) || cuentasBancarias[0];
                        if (!cb) return null;
                        return (
                          <div className="bg-white p-2.5 rounded-xl border border-blue-100 flex items-center justify-between text-xs">
                            <span className="font-mono font-bold text-slate-800">
                              CLABE: {cb.clabe || "Sin asignar"}
                            </span>
                            {cb.clabe && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(cb.clabe);
                                  toast.success("CLABE copiada al portapapeles");
                                }}
                                className="text-blue-600 hover:underline font-bold text-[11px] cursor-pointer"
                              >
                                Copiar
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Clave de Rastreo SPEI / Referencia
                        </label>
                        <input
                          type="text"
                          value={speiRastreo}
                          onChange={(e) => setSpeiRastreo(e.target.value)}
                          placeholder="Ej. SPEI-89421"
                          className="w-full h-9 text-xs font-mono bg-white border border-slate-300 rounded-xl px-3 text-slate-900"
                        />
                      </div>
                    </div>
                  )}

                  {/* 4. SPLIT PAYMENT */}
                  {posPaymentMethod === "SPLIT" && (
                    <div className="p-1">
                      <SplitPaymentManager
                        total={saldoPendiente}
                        payments={splitPayments}
                        onChange={setSplitPayments}
                        cuentasBancarias={cuentasBancarias}
                      />
                    </div>
                  )}

                  {/* 5. BNPL */}
                  {posPaymentMethod === "BNPL" && (
                    <div className="flex flex-col gap-3 bg-sky-50/50 p-3.5 rounded-xl border border-sky-200">
                      <div className="grid grid-cols-3 gap-2">
                        {(["KueskiPay", "Atrato", "Stripe"] as const).map((prov) => (
                          <button
                            key={prov}
                            type="button"
                            onClick={() => setBnplProvider(prov)}
                            className={`p-2 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                              bnplProvider === prov
                                ? "border-sky-600 bg-sky-100 text-sky-900"
                                : "border-slate-200 bg-white text-slate-700"
                            }`}
                          >
                            {prov}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2 bg-white p-1 rounded-lg border border-slate-200 text-xs">
                        <button
                          type="button"
                          onClick={() => setPaymentMode("directo")}
                          className={`flex-1 py-1.5 rounded-md font-bold text-[11px] cursor-pointer ${
                            paymentMode === "directo" ? "bg-slate-900 text-white" : "text-slate-600"
                          }`}
                        >
                          Aprobado en Terminal
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMode("link")}
                          className={`flex-1 py-1.5 rounded-md font-bold text-[11px] cursor-pointer ${
                            paymentMode === "link" ? "bg-blue-600 text-white" : "text-slate-600"
                          }`}
                        >
                          Generar Link Digital
                        </button>
                      </div>

                      {paymentStatusMessage && (
                        <div className="text-xs text-blue-700 bg-blue-50 p-2.5 rounded border border-blue-200">
                          {paymentStatusMessage}
                        </div>
                      )}
                    </div>
                  )}

                  {/* BOTÓN PRINCIPAL DE COBRO */}
                  <button
                    type="button"
                    disabled={
                      addingPaymentLoading ||
                      (posPaymentMethod === "Efectivo" && cashGivenVal > 0 && cashGivenVal < cashTotalPorCobrar) ||
                      (posPaymentMethod === "SPLIT" && splitPayments.reduce((acc, p) => acc + Number(p.monto || 0), 0) < saldoPendiente - 0.05)
                    }
                    onClick={handleConfirmCobro}
                    className="w-full py-3.5 px-4 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-black flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 size={16} />
                    {addingPaymentLoading
                      ? "Procesando Cobro..."
                      : posPaymentMethod === "Efectivo"
                      ? `COBRAR ${saldoPendiente.toLocaleString("es-MX", { minimumFractionDigits: 2 })} E IMPRIMIR RECIBO →`
                      : posPaymentMethod === "TPV"
                      ? `COBRAR ${montoTarjetaPendiente.toLocaleString("es-MX", { minimumFractionDigits: 2 })}${tpvPlazoMsi ? ` (${tpvPlazoMsi} MSI)` : ""} E IMPRIMIR RECIBO →`
                      : posPaymentMethod === "SPLIT"
                      ? `COBRAR ${saldoPendiente.toLocaleString("es-MX", { minimumFractionDigits: 2 })} (PAGO DIVIDIDO) →`
                      : `COBRAR ${saldoPendiente.toLocaleString("es-MX", { minimumFractionDigits: 2 })} E IMPRIMIR RECIBO →`}
                  </button>
                </div>
              )}
            </div>
          </div>

        {/* Modal de Apertura de Turno de Caja */}
        <AbrirTurnoModal
          isOpen={isAbrirTurnoOpen}
          onClose={() => setIsAbrirTurnoOpen(false)}
          onSuccess={async () => {
            setIsAbrirTurnoOpen(false);
            toast.success("Turno de caja abierto correctamente");
            const isCova = (empresa?.subdominio === "cova") || (empresa?.nombre_comercial || "").toLowerCase().includes("cova") || (typeof window !== "undefined" && window.location.hostname.includes("cova"));
            const targetSucId = order?.sucursal_id || sucursalActiva?.id || (isCova ? "b2ad09db-0a34-4876-9ca3-d584c40bd295" : "b0000000-0000-0000-0000-000000000001");
            const targetEmpId = order?.empresa_id || empresa?.id || (isCova ? "b2ad09db-0a34-4876-9ca3-d584c40bd294" : "a0000000-0000-0000-0000-000000000001");
            const shiftRes = await CajaTurnoService.obtenerTurnoActivo(targetSucId, targetEmpId);
            setTurnoActivo(shiftRes);
          }}
          empresaId={order?.empresa_id || empresa?.id || "a0000000-0000-0000-0000-000000000001"}
          sucursalId={order?.sucursal_id || sucursalActiva?.id || "b0000000-0000-0000-0000-000000000001"}
          usuarioId={perfil?.id || "u0000000-0000-0000-0000-000000000001"}
          fondos={fondos}
        />

        <ReceiptModal
          isOpen={showReceiptModal}
          onClose={() => setShowReceiptModal(false)}
          order={order}
          payment={selectedReceiptPayment}
          payments={receiptPaymentsList.length > 0 ? receiptPaymentsList : (order?.pagos_orden || [])}
          empresa={empresa}
          sucursal={sucursalActiva}
          cashGiven={receiptCashGiven}
          changeDue={receiptChangeDue}
        />
        {/* MODAL DE CONFIRMACIÓN: ENTREGA CON SALDO PENDIENTE */}
        {isDeliveryWithBalanceModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-amber-300 overflow-hidden">
              {/* Header de Alerta */}
              <div className="bg-amber-500 text-white px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle size={22} className="text-white shrink-0" />
                  <div>
                    <h3 className="text-base font-black tracking-tight text-white">
                      ¡Atención: Saldo Pendiente de Cobro!
                    </h3>
                    <p className="text-[11px] text-amber-100 font-medium">
                      Orden #{folioStr} · {v.marca} {v.modelo} ({v.placas || "Sin Placa"})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDeliveryWithBalanceModalOpen(false)}
                  className="text-amber-100 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Contenido Informativo */}
              <div className="p-5 space-y-4">
                {/* Card de Monto Pendiente */}
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-center space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                    Saldo No Liquidado en Caja
                  </span>
                  <div className="text-3xl font-mono font-black text-amber-950 tabular-nums">
                    ${saldoPendiente.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                  </div>
                  <p className="text-[11px] text-amber-800 font-medium">
                    (Total de la Orden: ${granTotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })} • Pagado: ${totalPagado.toLocaleString("es-MX", { minimumFractionDigits: 2 })})
                  </p>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  Este vehículo tiene refacciones o servicios autorizados que <strong>aún no han sido liquidados en caja</strong> (los trabajos pospuestos para después están excluidos). Si el cliente va a pagar en este momento (efectivo, tarjeta, transferencia), dirígete a la pestaña de caja antes de darle salida.
                </p>

                {/* Campo de justificación / crédito flotilla */}
                <div className="space-y-1.5 pt-1">
                  <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                    <span>Motivo si es entrega a Crédito / Flotilla:</span>
                    <span className="text-[10px] text-slate-400 font-normal">Opcional</span>
                  </label>
                  <input
                    type="text"
                    value={creditDeliveryNotes}
                    onChange={(e) => setCreditDeliveryNotes(e.target.value)}
                    placeholder="Ej. Flotilla autorizada, crédito a 15 días, pago contra factura..."
                    className="w-full text-xs border border-slate-300 rounded-lg p-2.5 outline-none focus:border-amber-500 font-medium"
                  />
                </div>
              </div>

              {/* Acciones de Confirmación */}
              <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-2">
                {/* Acción Primaria: Cobrar en Caja */}
                <button
                  type="button"
                  onClick={() => {
                    setIsDeliveryWithBalanceModalOpen(false);
                    handleSelectTab("pagos");
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-black flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer"
                >
                  <Banknote size={16} /> Ir a Cobrar a Caja Ahora
                </button>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsDeliveryWithBalanceModalOpen(false)}
                    className="flex-1 py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isDeliveringLoading}
                    onClick={() => executeDelivery(creditDeliveryNotes || "Crédito / Cuenta por Cobrar autorizada")}
                    className="flex-1 py-2 px-3 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                    title="Dar salida al auto registrando el saldo pendiente en el expediente"
                  >
                    {isDeliveringLoading ? "Entregando..." : "Entregar a Crédito"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal de Comprobante / Póliza de Garantía en Pantalla Completa */}
        {selectedTicketEvidence && (
          <TicketEvidenceLightbox
            isOpen={!!selectedTicketEvidence}
            onClose={() => setSelectedTicketEvidence(null)}
            evidenciaUrl={selectedTicketEvidence.evidenciaUrl}
            folio={selectedTicketEvidence.folio}
            proveedorNombre={selectedTicketEvidence.proveedorNombre}
            descripcion={selectedTicketEvidence.descripcion}
            monto={selectedTicketEvidence.monto}
            fechaCompra={selectedTicketEvidence.fechaCompra}
            fechaVencimientoGarantia={selectedTicketEvidence.fechaVencimientoGarantia}
            estatusGarantia={selectedTicketEvidence.estatusGarantia}
          />
        )}

        {/* Modal para Vincular Comprobante de Compra y Garantía a las Refacciones (Multirrefacción / Lote) */}
        {(attachingPartForEvidence || isRegistrarTicketModalOpen) && (
          <ProveedorEvidenceModal
            isOpen={!!attachingPartForEvidence || isRegistrarTicketModalOpen}
            onClose={() => {
              setAttachingPartForEvidence(null);
              setIsRegistrarTicketModalOpen(false);
            }}
            empresaId={empresa?.id || ""}
            sucursalId={sucursalActiva?.id}
            ordenServicioId={orderId}
            refaccionesDisponibles={partsList}
            serviciosDisponibles={servicesList.map((s: any) => ({
              id: s.id,
              nombre: s.servicios_taller?.nombre || s.concepto_personalizado || "Servicio",
              precio: s.precio_cobrado,
              cantidad: s.cantidad || 1,
            }))}
            preselectedRefaccionId={attachingPartForEvidence?.id}
            defaultDescripcion={
              attachingPartForEvidence
                ? `${attachingPartForEvidence.nombre}${
                    attachingPartForEvidence.numero_parte ? ` (P/N: ${attachingPartForEvidence.numero_parte})` : ""
                  }`
                : `Compra de refacciones - Orden #${order?.numero_orden || ""}`
            }
            defaultMonto={
              attachingPartForEvidence
                ? Number(attachingPartForEvidence.costo_unitario || 0) *
                  Number(attachingPartForEvidence.cantidad || 1)
                : 0
            }
            onCompraRegistrada={async (compra, refaccionIds) => {
              setOrderCompras((prev: any[]) => [compra, ...prev.filter((c) => c.id !== compra.id)]);

              const idsToUpdate = refaccionIds && refaccionIds.length > 0
                ? refaccionIds
                : attachingPartForEvidence?.id
                ? [attachingPartForEvidence.id]
                : [];

              if (idsToUpdate.length > 0) {
                setOrder((prev: any) => ({
                  ...prev,
                  orden_servicio_refacciones: (prev.orden_servicio_refacciones || []).map((p: any) =>
                    idsToUpdate.includes(p.id)
                      ? {
                          ...p,
                          compra_proveedor_id: compra.id,
                          proveedor_id: compra.proveedor_id || p.proveedor_id,
                          folio_ticket_nota: compra.folio_ticket_nota,
                          evidencia_url: compra.evidencia_url || p.evidencia_url,
                          garantia_especifica: compra.meses_garantia ? `${compra.meses_garantia} meses` : p.garantia_especifica,
                          compras_proveedores: compra,
                        }
                      : p
                  ),
                }));
              }
              setAttachingPartForEvidence(null);
              setIsRegistrarTicketModalOpen(false);
              toast.success(`Ticket #${compra.folio_ticket_nota} registrado exitosamente`);
              onUpdate();
            }}
          />
        )}

        {/* TAB 4: HOJA DE RECEPCIÓN / IMPRESIÓN */}
        {activeTab === "impresion" && (
          <OrderPrintSheet
            order={{ ...order, fotos_inspeccion_count: visualPhotoCount }}
            mechanicName={assignedMechanic?.nombre}
            initialViewMode={quoteViewMode}
          />
        )}

        {/* TAB 5: BITÁCORA FORENSE */}
        {activeTab === "auditoria" && (
          <div className="p-2 sm:p-4">
            <AuditTimeline
              entityType="ordenes_servicio"
              entityId={order.id}
              title={`Historial Forense de la Orden #${folioStr}`}
              subtitle="Trazabilidad inmutable de cualquier cambio de estatus, bahía, cotización o pago realizado por el equipo."
            />
          </div>
        )}

        {/* Dynamic Datalist for Operation Packages / Blocks */}
        <datalist id="operation-packages-list">
          {operationGroups.map((g) => (
            <option key={g.id} value={g.nombre}>
              Bloque activo: {g.nombre}
            </option>
          ))}
          <option value="Llantas y Ruedas" />
          <option value="Suspensión y Dirección" />
          <option value="Frenos" />
          <option value="Mantenimiento y Servicios Generales" />
        </datalist>
      </div>
    </div>
  );
}
