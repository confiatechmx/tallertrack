"use client";

import React, { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { useTenant } from "@/context/TenantContext";
import { TenantEstacionesService } from "@/services/tenantEstacionesService";
import { generateOfflineFolio } from "@/lib/offline/terminalConfig";
import { offlineSyncService } from "@/services/offlineSyncService";
import { localDB } from "@/lib/offline/db";
import { CustomSelect } from "@/components/ui/Select";
import { Combobox } from "@/components/ui/Combobox";
import {
  Loader2,
  Car,
  User,
  Wrench,
  AlertTriangle,
  Building2,
  Gauge,
  CheckSquare,
  Sparkles,
  Zap,
  Plus,
  X,
} from "lucide-react";

interface Vehicle {
  id: string;
  marca: string;
  modelo: string;
  anio?: number;
  placas: string | null;
  vin?: string | null;
  kilometraje_actual?: number;
}

interface Client {
  id: string;
  nombre: string;
  telefono?: string | null;
  empresa?: string | null;
  rfc?: string | null;
  es_sistema?: boolean | null;
  vehiculos: Vehicle[];
}

export interface OrderFormProps {
  onSuccess: (createdOrderId?: string, tipoRecepcion?: "express" | "inspeccion") => void;
  onCancel: () => void;
  initialClientId?: string | null;
  initialVehicleId?: string | null;
  initialDiferidoId?: string | null;
}

const DEFAULT_COVA_ESTACIONES = [
  "Fosa de diagnóstico",
  "Rampa frenera 1",
  "Rampa frenera 2",
  "Portería",
  "Comodín 1",
  "Comodín 2",
];

export function OrderForm({
  onSuccess,
  onCancel,
  initialClientId,
  initialVehicleId,
  initialDiferidoId,
}: OrderFormProps) {
  const { sucursales, sucursalActiva, empresa } = useTenant();
  const [loading, setLoading] = useState(false);
  const [fetchingData, setFetchingData] = useState(true);
  const [error, setError] = useState("");

  const [clients, setClients] = useState<Client[]>([]);
  const [mechanics, setMechanics] = useState<any[]>([]);
  const [vehicleDeferredWorks, setVehicleDeferredWorks] = useState<any[]>([]);
  const [selectedDeferredIds, setSelectedDeferredIds] = useState<string[]>(
    initialDiferidoId ? [initialDiferidoId] : []
  );

  // Mode: Express vs Inspección Completa (DVI)
  const [tipoRecepcion, setTipoRecepcion] = useState<"express" | "inspeccion">("express");

  const [selectedClientId, setSelectedClientId] = useState(initialClientId || "");
  const [selectedVehicleId, setSelectedVehicleId] = useState(initialVehicleId || "");
  const [estaciones, setEstaciones] = useState<string[]>(DEFAULT_COVA_ESTACIONES);

  // Quick inline creation for Cliente & Vehículo (cero modales anidados)
  const [showQuickCreateClient, setShowQuickCreateClient] = useState(false);
  const [quickClientSaving, setQuickClientSaving] = useState(false);
  const [quickClientError, setQuickClientError] = useState("");
  const [quickClientForm, setQuickClientForm] = useState({
    nombre: "",
    telefono: "",
    empresa: "",
    marca: "",
    modelo: "",
    anio: "",
    placas: "",
  });

  const [showQuickCreateVehicle, setShowQuickCreateVehicle] = useState(false);
  const [quickVehicleSaving, setQuickVehicleSaving] = useState(false);
  const [quickVehicleError, setQuickVehicleError] = useState("");
  const [quickVehicleForm, setQuickVehicleForm] = useState({
    marca: "",
    modelo: "",
    anio: "",
    placas: "",
    kilometraje_actual: "",
  });

  // Ephemeral vehicle for "Público en general" (stored only on ordenes_servicio.checklist_recepcion)
  const [showOcasionalVehicle, setShowOcasionalVehicle] = useState(false);
  const [ocasionalVehicleForm, setOcasionalVehicleForm] = useState({
    marca: "",
    modelo: "",
    anio: "",
    placas: "",
  });

  // Plate-based prior order linking when a real client/vehicle is created
  const [matchingPriorOrders, setMatchingPriorOrders] = useState<{
    ids: string[];
    placas: string;
    clienteId: string;
    vehiculoId: string;
  } | null>(null);
  const [linkingPriorOrders, setLinkingPriorOrders] = useState(false);
  const [linkedPriorCount, setLinkedPriorCount] = useState<number>(0);

  const [formData, setFormData] = useState({
    sucursal_id: sucursalActiva?.id || "",
    mecanico_id: "",
    bahia_rampa: DEFAULT_COVA_ESTACIONES[0] || "",
    prioridad: "normal",
    kilometraje_ingreso: "",
    nivel_gasolina: "No Aplica",
    problema_reportado: "",
    notas_recepcion: "",
  });

  const handleSelectTipoRecepcion = (tipo: "express" | "inspeccion") => {
    setTipoRecepcion(tipo);
    setFormData((prev) => ({
      ...prev,
      bahia_rampa: tipo === "express" ? (estaciones[1] || estaciones[0] || "") : (estaciones[0] || ""),
    }));
  };

  useEffect(() => {
    if (sucursalActiva?.id && !formData.sucursal_id) {
      setFormData((prev) => ({ ...prev, sucursal_id: sucursalActiva.id }));
    } else if (!formData.sucursal_id && sucursales.length > 0) {
      setFormData((prev) => ({ ...prev, sucursal_id: sucursales[0].id }));
    }
  }, [sucursalActiva, sucursales]);

  useEffect(() => {
    async function loadInitialData() {
      setFetchingData(true);

      const targetEmpresaId = empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294";
      const targetSucId = formData.sucursal_id || sucursalActiva?.id || sucursales[0]?.id;

      let clientsQuery = supabase
        .from("clientes")
        .select(
          `
            id,
            nombre,
            telefono,
            empresa,
            rfc,
            es_sistema,
            vehiculos (id, marca, modelo, anio, placas, vin, kilometraje_actual)
          `
        )
        .order("nombre", { ascending: true });

      let mechQuery = supabase
        .from("empleados")
        .select("id, nombre, especialidad, rol")
        .eq("rol", "Mecánico")
        .eq("activo", true)
        .order("nombre");

      if (empresa?.id) {
        clientsQuery = clientsQuery.eq("empresa_id", empresa.id);
        mechQuery = mechQuery.eq("empresa_id", empresa.id);
      }

      const [{ data: clientsData }, { data: mechData }, estacionesRes] = await Promise.all([
        clientsQuery,
        mechQuery,
        TenantEstacionesService.obtenerEstaciones(targetEmpresaId, targetSucId),
      ]);

      if (estacionesRes?.data && estacionesRes.data.length > 0) {
        const loadedNombres = estacionesRes.data.map((e) => e.nombre);
        setEstaciones(loadedNombres);
        setFormData((prev) => ({
          ...prev,
          bahia_rampa: loadedNombres.includes(prev.bahia_rampa)
            ? prev.bahia_rampa
            : (tipoRecepcion === "express" ? (loadedNombres[1] || loadedNombres[0] || "") : (loadedNombres[0] || "")),
        }));
      }

      let finalClients: Client[] = [];
      if (clientsData) {
        finalClients = clientsData as Client[];
        setClients(finalClients);
      } else {
        // Fallback contingencia local
        try {
          const cachedClients = await localDB.clientes.toArray();
          if (cachedClients && cachedClients.length > 0) {
            finalClients = cachedClients.map((c) => ({
              id: c.id,
              nombre: c.nombre,
              telefono: c.telefono,
              vehiculos: [],
            }));
            setClients(finalClients);
          }
        } catch {}
      }

      if (finalClients.length > 0) {
        if (initialVehicleId && !initialClientId) {
          const owner = finalClients.find((c) =>
            c.vehiculos?.some((v) => v.id === initialVehicleId)
          );
          if (owner) {
            setSelectedClientId(owner.id);
            const veh = owner.vehiculos.find((v) => v.id === initialVehicleId);
            if (veh?.kilometraje_actual) {
              setFormData((prev) => ({
                ...prev,
                kilometraje_ingreso: String(veh.kilometraje_actual),
              }));
            }
          }
        } else if (initialClientId) {
          setSelectedClientId(initialClientId);
          const owner = finalClients.find((c) => c.id === initialClientId);
          if (initialVehicleId) {
            setSelectedVehicleId(initialVehicleId);
            const veh = owner?.vehiculos?.find((v) => v.id === initialVehicleId);
            if (veh?.kilometraje_actual) {
              setFormData((prev) => ({
                ...prev,
                kilometraje_ingreso: String(veh.kilometraje_actual),
              }));
            }
          } else if (owner?.vehiculos?.length === 1) {
            const singleVeh = owner.vehiculos[0];
            setSelectedVehicleId(singleVeh.id);
            if (singleVeh.kilometraje_actual) {
              setFormData((prev) => ({
                ...prev,
                kilometraje_ingreso: String(singleVeh.kilometraje_actual),
              }));
            }
          }
        }
      }

      if (mechData) setMechanics(mechData);
      setFetchingData(false);
    }
    loadInitialData();
  }, [initialClientId, initialVehicleId, empresa?.id]);

  // Load unresolved trabajos_diferidos whenever selectedVehicleId changes
  useEffect(() => {
    async function loadVehicleDeferred() {
      if (!selectedVehicleId) {
        setVehicleDeferredWorks([]);
        return;
      }
      const { data } = await supabase
        .from("trabajos_diferidos")
        .select("*")
        .eq("vehiculo_id", selectedVehicleId)
        .eq("resuelto", false)
        .order("created_at", { ascending: false });

      if (data) {
        setVehicleDeferredWorks(data);
        if (initialDiferidoId && data.some((d) => d.id === initialDiferidoId)) {
          setSelectedDeferredIds((prev) =>
            prev.includes(initialDiferidoId) ? prev : [...prev, initialDiferidoId]
          );
        }
      }
    }
    loadVehicleDeferred();
  }, [selectedVehicleId, initialDiferidoId]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));

    if (name === "sucursal_id") {
      const targetEmpresaId = empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294";
      TenantEstacionesService.obtenerEstaciones(targetEmpresaId, value).then((res) => {
        if (!res.error && res.data && res.data.length > 0) {
          const loaded = res.data.map((item) => item.nombre);
          setEstaciones(loaded);
          setFormData((prev) => ({
            ...prev,
            bahia_rampa: loaded.includes(prev.bahia_rampa)
              ? prev.bahia_rampa
              : (tipoRecepcion === "express" ? (loaded[1] || loaded[0] || "") : (loaded[0] || "")),
          }));
        }
      });
    }
  };

  const toggleDeferredSelection = (id: string) => {
    setSelectedDeferredIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const formatVehicleDbError = (
    err: { code?: string; message?: string } | null | undefined,
    fallback: string
  ) => {
    if (err?.code === "23505" || err?.message?.includes("vehiculos_placas_key")) {
      return "Ya existe un vehículo registrado con esas placas. Búscalo en el selector o deja las placas vacías.";
    }
    return err?.message || fallback;
  };

  const publicoGeneralClient = clients.find(
    (c) => c.es_sistema || c.nombre.trim().toLowerCase() === "público en general"
  );

  const isPublicoGeneral = (c?: Client | null) =>
    Boolean(c && (c.es_sistema || c.nombre.trim().toLowerCase() === "público en general"));

  const allowOcasionalVehicle = Boolean(
    (empresa?.custom_metadata as any)?.operacion?.permitir_vehiculo_ocasional_mostrador ?? true
  );

  const checkPriorOcasionalOrdersByPlacas = async (
    placas: string | null,
    clienteId: string,
    vehiculoId: string
  ) => {
    if (!placas) return;
    const targetEmpId = empresa?.id;
    let query = supabase
      .from("ordenes_servicio")
      .select("id")
      .is("vehiculo_id", null)
      .filter("checklist_recepcion->vehiculo_ocasional->>placas", "eq", placas);

    if (targetEmpId) {
      query = query.eq("empresa_id", targetEmpId);
    }

    const { data } = await query;
    if (data && data.length > 0) {
      setMatchingPriorOrders({
        ids: data.map((o) => o.id),
        placas,
        clienteId,
        vehiculoId,
      });
      setLinkedPriorCount(0);
    }
  };

  const handleLinkPriorOrders = async () => {
    if (!matchingPriorOrders) return;
    setLinkingPriorOrders(true);
    const { error: updErr } = await supabase
      .from("ordenes_servicio")
      .update({
        cliente_id: matchingPriorOrders.clienteId,
        vehiculo_id: matchingPriorOrders.vehiculoId,
      })
      .in("id", matchingPriorOrders.ids);
    setLinkingPriorOrders(false);

    if (!updErr) {
      setLinkedPriorCount(matchingPriorOrders.ids.length);
      setMatchingPriorOrders(null);
    }
  };

  const handleSelectPublicoGeneral = () => {
    if (!publicoGeneralClient) {
      setError("No se encontró el cliente del sistema 'Público en general'.");
      return;
    }
    if (selectedClientId === publicoGeneralClient.id) {
      setSelectedClientId("");
      setSelectedVehicleId("");
      setShowOcasionalVehicle(false);
    } else {
      setSelectedClientId(publicoGeneralClient.id);
      setSelectedVehicleId("");
      setShowOcasionalVehicle(false);
    }
    setShowQuickCreateClient(false);
    setShowQuickCreateVehicle(false);
    setError("");
  };

  const handleQuickCreateClient = async () => {
    if (!quickClientForm.nombre.trim()) {
      setQuickClientError("El nombre del cliente es obligatorio.");
      return;
    }
    if (!quickClientForm.telefono.trim()) {
      setQuickClientError("El teléfono del cliente es obligatorio.");
      return;
    }

    const hasMarca = Boolean(quickClientForm.marca.trim());
    const hasModelo = Boolean(quickClientForm.modelo.trim());
    if (hasMarca !== hasModelo) {
      setQuickClientError("Si deseas registrar el vehículo en este paso, indica marca y modelo.");
      return;
    }

    setQuickClientSaving(true);
    setQuickClientError("");

    const payload: Record<string, any> = {
      nombre: quickClientForm.nombre.trim(),
      telefono: quickClientForm.telefono.trim(),
      empresa: quickClientForm.empresa.trim() || null,
    };
    if (empresa?.id) {
      payload.empresa_id = empresa.id;
    }

    const { data, error: insErr } = await supabase
      .from("clientes")
      .insert(payload)
      .select("id, nombre, telefono, empresa, rfc, es_sistema")
      .single();

    if (insErr || !data) {
      setQuickClientSaving(false);
      setQuickClientError(insErr?.message || "No se pudo crear el cliente.");
      return;
    }

    let createdVehicles: Vehicle[] = [];
    let nextSelectedVehicleId = "";
    let shouldOpenVehiclePanel = false;
    let vehicleInsertErrorMsg = "";

    if (hasMarca && hasModelo) {
      const cleanPlacas = quickClientForm.placas
        ? quickClientForm.placas.trim().replace(/\s+/g, "-").toUpperCase()
        : null;
      const vehPayload: Record<string, any> = {
        cliente_id: data.id,
        marca: quickClientForm.marca.trim().toUpperCase(),
        modelo: quickClientForm.modelo.trim().toUpperCase(),
        anio: quickClientForm.anio.trim() ? parseInt(quickClientForm.anio, 10) || null : null,
        placas: cleanPlacas && cleanPlacas !== "MOSTRADOR" ? cleanPlacas : null,
        kilometraje_actual: parseInt(formData.kilometraje_ingreso) || 0,
      };
      if (empresa?.id) {
        vehPayload.empresa_id = empresa.id;
      }

      const { data: vehData, error: vehErr } = await supabase
        .from("vehiculos")
        .insert(vehPayload)
        .select("id, marca, modelo, anio, placas, vin, kilometraje_actual")
        .single();

      if (vehErr || !vehData) {
        shouldOpenVehiclePanel = true;
        vehicleInsertErrorMsg = formatVehicleDbError(vehErr, "Cliente creado, pero no se pudo registrar el vehículo.");
        setQuickVehicleForm({
          marca: quickClientForm.marca.trim().toUpperCase(),
          modelo: quickClientForm.modelo.trim().toUpperCase(),
          anio: quickClientForm.anio || "",
          placas: quickClientForm.placas,
          kilometraje_actual: formData.kilometraje_ingreso || "",
        });
      } else {
        createdVehicles = [
          {
            id: vehData.id,
            marca: vehData.marca,
            modelo: vehData.modelo,
            anio: vehData.anio,
            placas: vehData.placas,
            vin: vehData.vin,
            kilometraje_actual: vehData.kilometraje_actual ?? undefined,
          },
        ];
        nextSelectedVehicleId = vehData.id;
        await checkPriorOcasionalOrdersByPlacas(vehData.placas, data.id, vehData.id);
      }
    }

    setQuickClientSaving(false);

    const createdClient: Client = {
      id: data.id,
      nombre: data.nombre,
      telefono: data.telefono,
      empresa: data.empresa,
      rfc: data.rfc,
      es_sistema: data.es_sistema,
      vehiculos: createdVehicles,
    };

    setClients((prev) =>
      [...prev, createdClient].sort((a, b) => a.nombre.localeCompare(b.nombre))
    );
    setSelectedClientId(createdClient.id);
    setSelectedVehicleId(nextSelectedVehicleId);
    setShowQuickCreateClient(false);
    setQuickClientForm({
      nombre: "",
      telefono: "",
      empresa: "",
      marca: "",
      modelo: "",
      anio: "",
      placas: "",
    });
    setShowQuickCreateVehicle(shouldOpenVehiclePanel);
    setQuickVehicleError(vehicleInsertErrorMsg);
    setError("");
  };

  const handleQuickCreateVehicle = async () => {
    if (!selectedClientId) return;
    if (!quickVehicleForm.marca.trim() || !quickVehicleForm.modelo.trim()) {
      setQuickVehicleError("Marca y modelo son obligatorios.");
      return;
    }

    setQuickVehicleSaving(true);
    setQuickVehicleError("");

    const cleanPlacas = quickVehicleForm.placas
      ? quickVehicleForm.placas.trim().replace(/\s+/g, "-").toUpperCase()
      : null;
    const km = parseInt(quickVehicleForm.kilometraje_actual) || 0;

    const payload: Record<string, any> = {
      cliente_id: selectedClientId,
      marca: quickVehicleForm.marca.trim().toUpperCase(),
      modelo: quickVehicleForm.modelo.trim().toUpperCase(),
      anio: quickVehicleForm.anio.trim() ? parseInt(quickVehicleForm.anio, 10) || null : null,
      placas: cleanPlacas && cleanPlacas !== "MOSTRADOR" ? cleanPlacas : null,
      kilometraje_actual: km,
    };
    if (empresa?.id) {
      payload.empresa_id = empresa.id;
    }

    const { data, error: insErr } = await supabase
      .from("vehiculos")
      .insert(payload)
      .select("id, marca, modelo, anio, placas, vin, kilometraje_actual")
      .single();

    setQuickVehicleSaving(false);

    if (insErr || !data) {
      setQuickVehicleError(formatVehicleDbError(insErr, "No se pudo registrar el vehículo."));
      return;
    }

    const createdVeh: Vehicle = {
      id: data.id,
      marca: data.marca,
      modelo: data.modelo,
      anio: data.anio,
      placas: data.placas,
      vin: data.vin,
      kilometraje_actual: data.kilometraje_actual ?? undefined,
    };

    setClients((prev) =>
      prev.map((c) =>
        c.id === selectedClientId
          ? { ...c, vehiculos: [...(c.vehiculos || []), createdVeh] }
          : c
      )
    );
    setSelectedVehicleId(createdVeh.id);
    await checkPriorOcasionalOrdersByPlacas(createdVeh.placas, selectedClientId, createdVeh.id);
    if (km > 0) {
      setFormData((prev) => ({ ...prev, kilometraje_ingreso: String(km) }));
    }
    setShowQuickCreateVehicle(false);
    setQuickVehicleForm({
      marca: "",
      modelo: "",
      anio: "",
      placas: "",
      kilometraje_actual: "",
    });
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const targetVehicleId = selectedVehicleId;
    const kmIngreso = parseInt(formData.kilometraje_ingreso) || 0;

    const isOffline = typeof navigator !== "undefined" && !navigator.onLine;

    if (!selectedClientId) {
      setError("Debes seleccionar un cliente para crear la orden.");
      setLoading(false);
      return;
    }

    const selectedVehObj = targetVehicleId
      ? availableVehicles.find((v) => v.id === targetVehicleId)
      : undefined;

    const hasOcasionalVehicle =
      isPublicoGeneralSelected &&
      allowOcasionalVehicle &&
      showOcasionalVehicle &&
      Boolean(ocasionalVehicleForm.marca.trim() || ocasionalVehicleForm.modelo.trim() || ocasionalVehicleForm.placas.trim());

    const cleanOcasionalPlacas = ocasionalVehicleForm.placas
      ? ocasionalVehicleForm.placas.trim().replace(/\s+/g, "-").toUpperCase()
      : null;

    const ocasionalPayload = hasOcasionalVehicle
      ? {
          marca: ocasionalVehicleForm.marca.trim().toUpperCase() || "VEHÍCULO",
          modelo: ocasionalVehicleForm.modelo.trim().toUpperCase() || "MOSTRADOR",
          anio: ocasionalVehicleForm.anio.trim() ? parseInt(ocasionalVehicleForm.anio, 10) || null : null,
          placas: cleanOcasionalPlacas && cleanOcasionalPlacas !== "MOSTRADOR" ? cleanOcasionalPlacas : null,
        }
      : null;

    // 3. Create Service Order
    const initialEstado = tipoRecepcion === "express" ? "En Rampa" : "Citas del Día";
    const initialChecklist: Record<string, any> = {
      tipo_recepcion: tipoRecepcion,
      dvi_omitido: tipoRecepcion === "express",
      fecha_ingreso: new Date().toISOString(),
      ...(ocasionalPayload ? { vehiculo_ocasional: ocasionalPayload } : {}),
    };

    const orderPayload: Record<string, any> = {
      cliente_id: selectedClientId,
      vehiculo_id: targetVehicleId || null,
      sucursal_id: formData.sucursal_id || sucursalActiva?.id || sucursales[0]?.id || null,
      mecanico_id: formData.mecanico_id || null,
      bahia_rampa: formData.bahia_rampa || null,
      prioridad: formData.prioridad || "normal",
      nivel_gasolina: formData.nivel_gasolina,
      kilometraje_ingreso: kmIngreso,
      problema_reportado: formData.problema_reportado || formData.notas_recepcion || null,
      notas_recepcion: formData.notas_recepcion || formData.problema_reportado || null,
      checklist_recepcion: initialChecklist,
      estado: initialEstado,
      sub_estado: "Activa",
    };
    if (empresa?.id) {
      orderPayload.empresa_id = empresa.id;
    }

    if (isOffline) {
      const localOrderId = crypto.randomUUID();
      const offlineFolio = generateOfflineFolio("ORD");

      await localDB.ordenes_activas.put({
        id: localOrderId,
        empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
        sucursal_id: orderPayload.sucursal_id,
        folio: offlineFolio,
        cliente_nombre: selectedClient?.nombre || "Cliente Mostrador",
        cliente_telefono: selectedClient?.telefono || null,
        vehiculo_resumen: selectedVehObj
          ? `${selectedVehObj.marca} ${selectedVehObj.modelo} ${selectedVehObj.placas || ""}`.trim()
          : "Venta Mostrador / Sin vehículo",
        placas: selectedVehObj?.placas || null,
        estado: initialEstado,
        total: 0,
        saldo_pendiente: 0,
        pagado: 0,
        notas: orderPayload.notas_recepcion,
        updated_at: new Date().toISOString(),
      });

      await offlineSyncService.enqueueMutation({
        empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
        sucursal_id: orderPayload.sucursal_id,
        mutation_type: "CREAR_ORDEN",
        entity_id: localOrderId,
        payload: {
          ...orderPayload,
          id: localOrderId,
        },
      });

      setLoading(false);
      onSuccess(localOrderId, tipoRecepcion);
      return;
    }

    const { data: createdOrder, error: dbError } = await supabase
      .from("ordenes_servicio")
      .insert(orderPayload)
      .select("id")
      .single();

    if (dbError || !createdOrder) {
      // Fallback si la conexión se cortó justo en el click de enviar
      if (dbError?.message?.includes("fetch") || !navigator.onLine) {
        const localOrderId = crypto.randomUUID();
        const offlineFolio = generateOfflineFolio("ORD");

        await localDB.ordenes_activas.put({
          id: localOrderId,
          empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
          sucursal_id: orderPayload.sucursal_id,
          folio: offlineFolio,
          cliente_nombre: selectedClient?.nombre || "Cliente Mostrador",
          cliente_telefono: selectedClient?.telefono || null,
          vehiculo_resumen: selectedVehObj
            ? `${selectedVehObj.marca} ${selectedVehObj.modelo} ${selectedVehObj.placas || ""}`.trim()
            : "Vehículo en Taller",
          placas: selectedVehObj?.placas || null,
          estado: initialEstado,
          total: 0,
          saldo_pendiente: 0,
          pagado: 0,
          notas: orderPayload.notas_recepcion,
          updated_at: new Date().toISOString(),
        });

        await offlineSyncService.enqueueMutation({
          empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
          sucursal_id: orderPayload.sucursal_id,
          mutation_type: "CREAR_ORDEN",
          entity_id: localOrderId,
          payload: {
            ...orderPayload,
            id: localOrderId,
          },
        });

        setLoading(false);
        onSuccess(localOrderId, tipoRecepcion);
        return;
      }

      setLoading(false);
      setError(dbError?.message || "No se pudo crear la orden.");
      return;
    }

    // Update vehicle kilometraje_actual if greater
    if (targetVehicleId && kmIngreso > 0) {
      await supabase
        .from("vehiculos")
        .update({ kilometraje_actual: kmIngreso })
        .eq("id", targetVehicleId);
    }

    // Attach any selected deferred works to the new order
    if (selectedDeferredIds.length > 0) {
      const selectedItems = vehicleDeferredWorks.filter((d) =>
        selectedDeferredIds.includes(d.id)
      );
      const margenDefault = Number(empresa?.margen_refacciones_default ?? 35);

      for (const item of selectedItems) {
        const precioVenta = Number(item.costo_estimado || 1100);
        const costoUnit = Math.round((precioVenta / (1 + margenDefault / 100)) * 100) / 100;

        await supabase.from("orden_servicio_refacciones").insert({
          ...(empresa?.id ? { empresa_id: empresa.id } : {}),
          orden_servicio_id: createdOrder.id,
          nombre: item.concepto,
          numero_parte: "DIF-PEND",
          proveedor: "AutoZone Comercial",
          cantidad: 1,
          costo_unitario: costoUnit,
          precio_unitario: precioVenta,
          subtotal: precioVenta,
          estatus_aprobacion: "Pendiente",
        });

        await supabase
          .from("trabajos_diferidos")
          .update({ resuelto: true })
          .eq("id", item.id);
      }
    }

    setLoading(false);
    onSuccess(createdOrder.id, tipoRecepcion);
  };

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const isPublicoGeneralSelected = isPublicoGeneral(selectedClient);
  const availableVehicles = isPublicoGeneralSelected ? [] : (selectedClient?.vehiculos || []);

  const inputClasses =
    "w-full text-xs font-semibold border border-slate-300 rounded-md p-2 bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 shadow-2xs";
  const labelClasses = "block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1";

  if (fetchingData) {
    return (
      <div className="p-10 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="animate-spin text-blue-600" size={28} />
        <span className="text-xs font-semibold">Cargando catálogo y clientes...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[85vh] overflow-y-auto dense-scrollbar">
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-md font-semibold">
          {error}
        </div>
      )}

      {/* Modalidad de Entrada: Express vs Inspección Completa */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-1.5 bg-slate-100/90 rounded-lg border border-slate-200">
        <div className="inline-flex rounded-md p-0.5 bg-slate-200/80">
          <button
            type="button"
            onClick={() => handleSelectTipoRecepcion("express")}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              tipoRecepcion === "express"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Servicio Express
          </button>
          <button
            type="button"
            onClick={() => handleSelectTipoRecepcion("inspeccion")}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              tipoRecepcion === "inspeccion"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Inspección Completa
          </button>
        </div>
        <span className="text-[11px] text-slate-500 font-medium px-1">
          {tipoRecepcion === "express" ? "Atención directa en rampa sin DVI" : "Recepción formal con DVI"}
        </span>
      </div>

      {/* Branch Selection if multiple */}
      {sucursales.length > 1 && (
        <div>
          <label className={labelClasses}>Sucursal de Atención</label>
          <CustomSelect
            value={formData.sucursal_id}
            onChange={(val) =>
              handleChange({
                target: { name: "sucursal_id", value: val },
              } as any)
            }
            options={sucursales.map((s) => ({
              value: s.id,
              label: `${s.nombre} (${s.codigo})`,
              icon: <Building2 size={13} className="text-blue-600" />,
            }))}
            placeholder="Seleccionar sucursal..."
            variant="default"
            className="w-full"
            triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
          />
        </div>
      )}

      {/* SECTION 1: Client & Vehicle Identification */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
            <User size={14} className="text-blue-600" /> 1. Cliente y Unidad
          </h3>
          {publicoGeneralClient && (
            <button
              type="button"
              onClick={handleSelectPublicoGeneral}
              className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                selectedClientId === publicoGeneralClient.id
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300"
              }`}
            >
              <Zap size={13} />
              {selectedClientId === publicoGeneralClient.id
                ? "Público en general seleccionado"
                : "Venta Mostrador (Público en general)"}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClasses}>Cliente Titular</label>
            <Combobox
              value={selectedClientId}
              onChange={(cid) => {
                setSelectedClientId(cid);
                setShowQuickCreateVehicle(false);
                setShowOcasionalVehicle(false);
                setError("");
                const cl = clients.find((c) => c.id === cid);
                if (isPublicoGeneral(cl)) {
                  setSelectedVehicleId("");
                } else if (cl?.vehiculos?.length === 1) {
                  setSelectedVehicleId(cl.vehiculos[0].id);
                  if (cl.vehiculos[0].kilometraje_actual) {
                    setFormData((prev) => ({
                      ...prev,
                      kilometraje_ingreso: String(cl.vehiculos[0].kilometraje_actual),
                    }));
                  }
                } else {
                  setSelectedVehicleId("");
                }
              }}
              options={clients.map((c) => {
                const sysClient = isPublicoGeneral(c);
                const vehText = sysClient
                  ? ""
                  : (c.vehiculos || [])
                      .map((v) => `${v.marca} ${v.modelo} ${v.placas || ""}`)
                      .join(" ");
                return {
                  value: c.id,
                  label: c.nombre,
                  description: sysClient
                    ? "Mostrador · Sin historial de vehículos"
                    : `${c.vehiculos?.length || 0} auto${(c.vehiculos?.length || 0) === 1 ? "" : "s"}${
                        c.telefono ? ` · ${c.telefono}` : ""
                      }${c.empresa ? ` · ${c.empresa}` : ""}`,
                  keywords: `${c.telefono || ""} ${c.empresa || ""} ${c.rfc || ""} ${vehText}`,
                  icon: <User size={13} className="text-blue-600" />,
                };
              })}
              placeholder="Buscar o seleccionar cliente..."
              searchPlaceholder="Buscar por nombre, teléfono, placas o empresa..."
              emptyMessage="No se encontraron clientes"
              variant="default"
              className="w-full"
              triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
              actionFooter={
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickCreateClient(true);
                    setShowQuickCreateVehicle(false);
                    setQuickClientError("");
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs transition-colors cursor-pointer"
                >
                  <Plus size={13} /> Crear cliente nuevo
                </button>
              }
            />
          </div>

          <div>
            <label className={labelClasses}>Vehículo a Ingresar (Opcional)</label>
            {isPublicoGeneralSelected ? (
              allowOcasionalVehicle ? (
                <button
                  type="button"
                  onClick={() => setShowOcasionalVehicle((prev) => !prev)}
                  className={`w-full h-9 px-3 rounded-md border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    showOcasionalVehicle
                      ? "border-amber-400 bg-amber-50 text-amber-900"
                      : "border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700"
                  }`}
                >
                  <Car size={14} />
                  {showOcasionalVehicle
                    ? "Vehículo solo para esta orden (activo)"
                    : "+ Anotar vehículo solo para esta orden"}
                </button>
              ) : (
                <div className="w-full h-9 px-3 rounded-md border border-slate-200 bg-slate-50 text-slate-500 text-xs font-medium flex items-center">
                  Venta mostrador sin vehículo
                </div>
              )
            ) : selectedClientId && availableVehicles.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setShowQuickCreateVehicle(true);
                  setShowQuickCreateClient(false);
                  setQuickVehicleError("");
                }}
                className="w-full h-9 px-3 rounded-md border border-dashed border-emerald-400 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={14} /> Registrar vehículo (opcional)
              </button>
            ) : (
              <Combobox
                disabled={!selectedClientId}
                value={selectedVehicleId}
                onChange={(vid) => {
                  setSelectedVehicleId(vid);
                  setError("");
                  const veh = availableVehicles.find((v) => v.id === vid);
                  if (veh?.kilometraje_actual) {
                    setFormData((prev) => ({
                      ...prev,
                      kilometraje_ingreso: String(veh.kilometraje_actual),
                    }));
                  }
                }}
                options={[
                  {
                    value: "",
                    label: "Sin vehículo (Mostrador / Rines / Piezas)",
                    description: "Crear orden solo a nombre del cliente",
                    icon: <Car size={13} className="text-slate-400" />,
                  },
                  ...availableVehicles.map((v) => ({
                    value: v.id,
                    label: `${v.marca} ${v.modelo}${v.anio ? ` (${v.anio})` : ""}${
                      v.placas ? ` [${v.placas}]` : ""
                    }`,
                    description: v.vin ? `VIN: ${v.vin}` : v.placas ? `Placas: ${v.placas}` : undefined,
                    keywords: `${v.marca} ${v.modelo} ${v.anio || ""} ${v.placas || ""} ${v.vin || ""}`,
                    icon: <Car size={13} className="text-slate-600" />,
                  })),
                ]}
                placeholder={
                  !selectedClientId
                    ? "Primero selecciona un cliente"
                    : "Sin vehículo (opcional)..."
                }
                searchPlaceholder="Buscar por marca, modelo, año o placas..."
                emptyMessage="Sin vehículos coincidentes"
                variant="default"
                className="w-full"
                triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
                actionFooter={
                  selectedClientId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickCreateVehicle(true);
                        setShowQuickCreateClient(false);
                        setQuickVehicleError("");
                      }}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs transition-colors cursor-pointer"
                    >
                      <Plus size={13} /> Crear auto nuevo para este cliente
                    </button>
                  ) : undefined
                }
              />
            )}
          </div>
        </div>

          {/* Panel inline de Vehículo Ocasional (Solo para esta orden en Público en general) */}
          {isPublicoGeneralSelected && allowOcasionalVehicle && showOcasionalVehicle && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <Car size={14} className="text-amber-600" />
                  Vehículo solo para esta orden (no se guarda en historial de Público en general)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowOcasionalVehicle(false);
                    setOcasionalVehicleForm({ marca: "", modelo: "", anio: "", placas: "" });
                  }}
                  className="text-slate-500 hover:text-slate-800 p-1 rounded cursor-pointer"
                  aria-label="Quitar vehículo ocasional"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className={labelClasses}>Marca</label>
                  <input
                    type="text"
                    value={ocasionalVehicleForm.marca}
                    onChange={(e) =>
                      setOcasionalVehicleForm((prev) => ({
                        ...prev,
                        marca: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="NISSAN"
                    className={`${inputClasses} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Modelo</label>
                  <input
                    type="text"
                    value={ocasionalVehicleForm.modelo}
                    onChange={(e) =>
                      setOcasionalVehicleForm((prev) => ({
                        ...prev,
                        modelo: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VERSA"
                    className={`${inputClasses} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Año (Opc.)</label>
                  <input
                    type="number"
                    value={ocasionalVehicleForm.anio}
                    onChange={(e) =>
                      setOcasionalVehicleForm((prev) => ({ ...prev, anio: e.target.value }))
                    }
                    placeholder="Ej. 2020"
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Placas (Opc.)</label>
                  <input
                    type="text"
                    value={ocasionalVehicleForm.placas}
                    onChange={(e) =>
                      setOcasionalVehicleForm((prev) => ({
                        ...prev,
                        placas: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VJS-123"
                    className={`${inputClasses} font-mono uppercase`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Banner de vinculación de órdenes previas de mostrador por placas */}
          {matchingPriorOrders && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-blue-950 font-medium">
                Se encontraron <strong>{matchingPriorOrders.ids.length}</strong> orden(es) previa(s) de mostrador con placas{" "}
                <span className="font-mono font-bold">{matchingPriorOrders.placas}</span>. ¿Vincularlas al expediente de este cliente y vehículo?
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMatchingPriorOrders(null)}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-600 hover:bg-blue-100 cursor-pointer"
                >
                  Omitir
                </button>
                <button
                  type="button"
                  disabled={linkingPriorOrders}
                  onClick={handleLinkPriorOrders}
                  className="px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                >
                  {linkingPriorOrders && <Loader2 size={12} className="animate-spin" />}
                  Vincular historial
                </button>
              </div>
            </div>
          )}
          {linkedPriorCount > 0 && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-800">
              Se vincularon {linkedPriorCount} orden(es) previa(s) de mostrador al expediente del vehículo.
            </div>
          )}

          {/* Panel inline de Alta Rápida de Cliente */}
          {showQuickCreateClient && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                  <User size={14} className="text-blue-600" /> Alta Rápida de Cliente
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickCreateClient(false)}
                  className="text-slate-500 hover:text-slate-800 p-1 rounded cursor-pointer"
                  aria-label="Cerrar alta de cliente"
                >
                  <X size={14} />
                </button>
              </div>
              {quickClientError && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  {quickClientError}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className={labelClasses}>Nombre completo *</label>
                  <input
                    type="text"
                    value={quickClientForm.nombre}
                    onChange={(e) =>
                      setQuickClientForm((prev) => ({ ...prev, nombre: e.target.value }))
                    }
                    placeholder="Ej. Roberto Sánchez"
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Teléfono *</label>
                  <input
                    type="tel"
                    value={quickClientForm.telefono}
                    onChange={(e) =>
                      setQuickClientForm((prev) => ({ ...prev, telefono: e.target.value }))
                    }
                    placeholder="Ej. 6671234567"
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Empresa / Flotilla (Opc.)</label>
                  <input
                    type="text"
                    value={quickClientForm.empresa}
                    onChange={(e) =>
                      setQuickClientForm((prev) => ({ ...prev, empresa: e.target.value }))
                    }
                    placeholder="Opcional"
                    className={inputClasses}
                  />
                </div>
              </div>
              <div className="pt-2 border-t border-blue-200/80 space-y-2">
                <p className="text-[11px] font-bold text-blue-900 flex items-center gap-1.5">
                  <Car size={13} className="text-blue-600" />
                  Vehículo inicial (opcional, regístralo en el mismo paso)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className={labelClasses}>Marca</label>
                    <input
                      type="text"
                      value={quickClientForm.marca}
                      onChange={(e) =>
                        setQuickClientForm((prev) => ({
                          ...prev,
                          marca: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="NISSAN"
                      className={`${inputClasses} uppercase`}
                    />
                  </div>
                  <div>
                    <label className={labelClasses}>Modelo</label>
                    <input
                      type="text"
                      value={quickClientForm.modelo}
                      onChange={(e) =>
                        setQuickClientForm((prev) => ({
                          ...prev,
                          modelo: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="VERSA"
                      className={`${inputClasses} uppercase`}
                    />
                  </div>
                  <div>
                    <label className={labelClasses}>Placas (Opc.)</label>
                    <input
                      type="text"
                      value={quickClientForm.placas}
                      onChange={(e) =>
                        setQuickClientForm((prev) => ({
                          ...prev,
                          placas: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="STN-492-B"
                      className={`${inputClasses} font-mono uppercase`}
                    />
                  </div>
                  <div>
                    <label className={labelClasses}>Año</label>
                    <input
                      type="number"
                      value={quickClientForm.anio}
                      onChange={(e) =>
                        setQuickClientForm((prev) => ({
                          ...prev,
                          anio: e.target.value,
                        }))
                      }
                      placeholder="2024"
                      className={inputClasses}
                    />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickCreateClient(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={quickClientSaving}
                  onClick={handleQuickCreateClient}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {quickClientSaving && <Loader2 size={13} className="animate-spin" />}
                  {quickClientForm.marca.trim() && quickClientForm.modelo.trim()
                    ? "Guardar Cliente y Auto"
                    : "Guardar Cliente"}
                </button>
              </div>
            </div>
          )}

          {/* Panel inline de Alta Rápida de Vehículo */}
          {showQuickCreateVehicle && selectedClientId && (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                  <Car size={14} className="text-emerald-600" />
                  Nuevo Vehículo para {selectedClient?.nombre}
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickCreateVehicle(false)}
                  className="text-slate-500 hover:text-slate-800 p-1 rounded cursor-pointer"
                  aria-label="Cerrar alta de vehículo"
                >
                  <X size={14} />
                </button>
              </div>
              {quickVehicleError && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  {quickVehicleError}
                </p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className={labelClasses}>Marca *</label>
                  <input
                    type="text"
                    value={quickVehicleForm.marca}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({
                        ...prev,
                        marca: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="NISSAN"
                    className={`${inputClasses} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Modelo *</label>
                  <input
                    type="text"
                    value={quickVehicleForm.modelo}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({
                        ...prev,
                        modelo: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VERSA"
                    className={`${inputClasses} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Año</label>
                  <input
                    type="number"
                    value={quickVehicleForm.anio}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({ ...prev, anio: e.target.value }))
                    }
                    placeholder="2022"
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Placas (Opc.)</label>
                  <input
                    type="text"
                    value={quickVehicleForm.placas}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({
                        ...prev,
                        placas: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VJS-123"
                    className={`${inputClasses} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Km actual</label>
                  <input
                    type="number"
                    value={quickVehicleForm.kilometraje_actual}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({
                        ...prev,
                        kilometraje_actual: e.target.value,
                      }))
                    }
                    placeholder="45000"
                    className={inputClasses}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickCreateVehicle(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={quickVehicleSaving}
                  onClick={handleQuickCreateVehicle}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {quickVehicleSaving && <Loader2 size={13} className="animate-spin" />}
                  Guardar Auto
                </button>
              </div>
            </div>
          )}

          {/* Active Deferred Works Alert inside New Order Form */}
          {vehicleDeferredWorks.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-md p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-amber-950 flex items-center gap-1.5">
                  <AlertTriangle size={14} className="text-amber-600" />
                  Este vehículo tiene {vehicleDeferredWorks.length} trabajo(s) diferido(s) de visitas anteriores
                </span>
                <span className="text-[10px] font-semibold text-amber-800">
                  Marca para incluir en la orden
                </span>
              </div>
              <div className="space-y-1.5">
                {vehicleDeferredWorks.map((dif) => {
                  const isChecked = selectedDeferredIds.includes(dif.id);
                  return (
                    <label
                      key={dif.id}
                      className={`flex items-center justify-between p-2 rounded border text-xs cursor-pointer transition-colors ${
                        isChecked
                          ? "bg-white border-amber-500 shadow-2xs"
                          : "bg-white/60 border-amber-200 hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleDeferredSelection(dif.id)}
                          className="w-4 h-4 text-blue-600 rounded border-slate-300"
                        />
                        <span className="font-semibold text-slate-800">{dif.concepto}</span>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums">
                        ${Number(dif.costo_estimado || 0).toLocaleString("es-MX")}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
      </div>

      {/* SECTION 2: Operation & Bay Assignment */}
      <div className="space-y-3 pt-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1.5 flex items-center gap-1.5">
          <Wrench size={14} className="text-blue-600" /> 2. Asignación y Operación
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelClasses}>Bahía / Estación de Trabajo</label>
            <CustomSelect
              value={formData.bahia_rampa}
              onChange={(val) =>
                setFormData((prev) => ({ ...prev, bahia_rampa: val }))
              }
              options={[
                { value: "", label: "Sin Asignar (A definir en piso)" },
                ...estaciones.map((b) => ({
                  value: b,
                  label: b,
                })),
              ]}
              variant="default"
              className="w-full"
              triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
            />
          </div>

          <div>
            <label className={labelClasses}>Técnico Mecánico</label>
            <Combobox
              value={formData.mecanico_id}
              onChange={(val) =>
                setFormData((prev) => ({ ...prev, mecanico_id: val }))
              }
              options={[
                { value: "", label: "(Sin asignar en recepción)" },
                ...mechanics.map((m) => ({
                  value: m.id,
                  label: m.nombre,
                  description: m.especialidad || undefined,
                  keywords: `${m.nombre} ${m.especialidad || ""}`,
                  icon: <Wrench size={12} className="text-blue-600" />,
                })),
              ]}
              placeholder="Asignar técnico..."
              searchPlaceholder="Buscar mecánico..."
              variant="default"
              className="w-full"
              triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
            />
          </div>

          <div>
            <label className={labelClasses}>Prioridad</label>
            <CustomSelect
              value={formData.prioridad}
              onChange={(val) =>
                setFormData((prev) => ({ ...prev, prioridad: val }))
              }
              options={[
                { value: "low", label: "Baja", dotColor: "bg-slate-400" },
                { value: "normal", label: "Normal", dotColor: "bg-blue-500" },
                { value: "high", label: "Alta / Flotilla", dotColor: "bg-amber-500" },
                { value: "urgent", label: "Urgente (Espera en Sala)", dotColor: "bg-rose-500" },
              ]}
              variant="default"
              className="w-full"
              triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
            />
          </div>
        </div>

        {tipoRecepcion === "inspeccion" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClasses}>Kilometraje de Entrada (Opc.)</label>
              <input
                type="number"
                min="0"
                name="kilometraje_ingreso"
                value={formData.kilometraje_ingreso}
                onChange={handleChange}
                placeholder="Ej. 68500"
                className={inputClasses}
              />
            </div>

            <div>
              <label className={labelClasses}>Nivel de Gasolina</label>
              <CustomSelect
                value={formData.nivel_gasolina}
                onChange={(val) =>
                  setFormData((prev) => ({ ...prev, nivel_gasolina: val }))
                }
                options={[
                  { value: "No Aplica", label: "No Aplica", dotColor: "bg-slate-400" },
                  { value: "Reserva", label: "Reserva (E)", dotColor: "bg-rose-500" },
                  { value: "1/4", label: "1/4 de Tanque", dotColor: "bg-amber-500" },
                  { value: "1/2", label: "1/2 de Tanque", dotColor: "bg-blue-500" },
                  { value: "3/4", label: "3/4 de Tanque", dotColor: "bg-emerald-500" },
                  { value: "Lleno", label: "Tanque Lleno (F)", dotColor: "bg-emerald-600" },
                ]}
                variant="default"
                className="w-full"
                triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
              />
            </div>
          </div>
        )}

        <div>
          <label className={labelClasses}>Motivo de Ingreso / Falla Reportada por el Cliente (Opcional)</label>
          <textarea
            name="problema_reportado"
            rows={2}
            value={formData.problema_reportado}
            onChange={handleChange}
            placeholder="Ej. Ruido al frenar en frío, venta de rines, cambio de aceite... (opcional)"
            className={`${inputClasses} resize-none`}
          />
        </div>
      </div>

      {/* Buttons */}
      <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="px-4 py-2 rounded-md border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={loading}
          style={{ backgroundColor: empresa?.color_primario || "#0284c7" }}
          className="px-5 py-2 rounded-md text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="animate-spin" size={14} /> Creando Orden...
            </>
          ) : (
            <>
              <Sparkles size={14} /> Crear Orden de Servicio
            </>
          )}
        </button>
      </div>
    </form>
  );
}
