export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_nombre: string
          actor_rol: string
          changes: Json | null
          created_at: string
          empresa_id: string
          entity_id: string
          entity_label: string | null
          entity_type: string
          id: string
          ip_address: string | null
          motivo: string | null
          severity: string
          snapshot: Json | null
          sucursal_id: string | null
          summary: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_nombre?: string
          actor_rol?: string
          changes?: Json | null
          created_at?: string
          empresa_id: string
          entity_id: string
          entity_label?: string | null
          entity_type: string
          id?: string
          ip_address?: string | null
          motivo?: string | null
          severity?: string
          snapshot?: Json | null
          sucursal_id?: string | null
          summary: string
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_nombre?: string
          actor_rol?: string
          changes?: Json | null
          created_at?: string
          empresa_id?: string
          entity_id?: string
          entity_label?: string | null
          entity_type?: string
          id?: string
          ip_address?: string | null
          motivo?: string | null
          severity?: string
          snapshot?: Json | null
          sucursal_id?: string | null
          summary?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      caja_arqueos_denominaciones: {
        Row: {
          b100: number
          b1000: number
          b20: number
          b200: number
          b50: number
          b500: number
          centavos: number
          created_at: string
          fondo_id: string
          id: string
          m1: number
          m10: number
          m2: number
          m20: number
          m5: number
          total_calculado: number
          turno_id: string
        }
        ComputedFields: never
        Insert: {
          b100?: number
          b1000?: number
          b20?: number
          b200?: number
          b50?: number
          b500?: number
          centavos?: number
          created_at?: string
          fondo_id: string
          id?: string
          m1?: number
          m10?: number
          m2?: number
          m20?: number
          m5?: number
          total_calculado?: number
          turno_id: string
        }
        Update: {
          b100?: number
          b1000?: number
          b20?: number
          b200?: number
          b50?: number
          b500?: number
          centavos?: number
          created_at?: string
          fondo_id?: string
          id?: string
          m1?: number
          m10?: number
          m2?: number
          m20?: number
          m5?: number
          total_calculado?: number
          turno_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "caja_arqueos_denominaciones_fondo_id_fkey"
            columns: ["fondo_id"]
            isOneToOne: false
            referencedRelation: "caja_fondos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_arqueos_denominaciones_turno_id_fkey"
            columns: ["turno_id"]
            isOneToOne: false
            referencedRelation: "caja_turnos"
            referencedColumns: ["id"]
          },
        ]
      }
      caja_fondos: {
        Row: {
          activo: boolean
          created_at: string
          empresa_id: string
          id: string
          nombre: string
          saldo_actual: number
          saldo_minimo_alerta: number | null
          sucursal_id: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          empresa_id: string
          id?: string
          nombre: string
          saldo_actual?: number
          saldo_minimo_alerta?: number | null
          sucursal_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          empresa_id?: string
          id?: string
          nombre?: string
          saldo_actual?: number
          saldo_minimo_alerta?: number | null
          sucursal_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "caja_fondos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_fondos_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      caja_movimientos: {
        Row: {
          caja_fondo_id: string | null
          caja_turno_id: string | null
          categoria: string | null
          comprobante_url: string | null
          concepto: string
          created_at: string
          empresa_id: string
          folio_ticket: string | null
          id: string
          idempotency_key: string | null
          metodo: string | null
          monto: number
          responsable: string | null
          sucursal_id: string | null
          tipo: string
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          caja_fondo_id?: string | null
          caja_turno_id?: string | null
          categoria?: string | null
          comprobante_url?: string | null
          concepto: string
          created_at?: string
          empresa_id?: string
          folio_ticket?: string | null
          id?: string
          idempotency_key?: string | null
          metodo?: string | null
          monto: number
          responsable?: string | null
          sucursal_id?: string | null
          tipo: string
          usuario_id?: string | null
        }
        Update: {
          caja_fondo_id?: string | null
          caja_turno_id?: string | null
          categoria?: string | null
          comprobante_url?: string | null
          concepto?: string
          created_at?: string
          empresa_id?: string
          folio_ticket?: string | null
          id?: string
          idempotency_key?: string | null
          metodo?: string | null
          monto?: number
          responsable?: string | null
          sucursal_id?: string | null
          tipo?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "caja_movimientos_caja_fondo_id_fkey"
            columns: ["caja_fondo_id"]
            isOneToOne: false
            referencedRelation: "caja_fondos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_movimientos_caja_turno_id_fkey"
            columns: ["caja_turno_id"]
            isOneToOne: false
            referencedRelation: "caja_turnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_movimientos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_movimientos_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      caja_traspasos_fondos: {
        Row: {
          concepto: string
          created_at: string
          empresa_id: string
          fondo_destino_id: string
          fondo_origen_id: string
          id: string
          monto: number
          sucursal_id: string | null
          turno_id: string | null
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          concepto: string
          created_at?: string
          empresa_id: string
          fondo_destino_id: string
          fondo_origen_id: string
          id?: string
          monto: number
          sucursal_id?: string | null
          turno_id?: string | null
          usuario_id?: string | null
        }
        Update: {
          concepto?: string
          created_at?: string
          empresa_id?: string
          fondo_destino_id?: string
          fondo_origen_id?: string
          id?: string
          monto?: number
          sucursal_id?: string | null
          turno_id?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "caja_traspasos_fondos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_traspasos_fondos_fondo_destino_id_fkey"
            columns: ["fondo_destino_id"]
            isOneToOne: false
            referencedRelation: "caja_fondos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_traspasos_fondos_fondo_origen_id_fkey"
            columns: ["fondo_origen_id"]
            isOneToOne: false
            referencedRelation: "caja_fondos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_traspasos_fondos_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_traspasos_fondos_turno_id_fkey"
            columns: ["turno_id"]
            isOneToOne: false
            referencedRelation: "caja_turnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_traspasos_fondos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      caja_turnos: {
        Row: {
          created_at: string
          diferencia_f1: number | null
          diferencia_f2: number | null
          empresa_id: string
          estado: string
          fecha_apertura: string
          fecha_cierre: string | null
          id: string
          justificacion_descuadre: string | null
          monto_apertura_fondo1: number
          monto_apertura_fondo2: number
          monto_cierre_declarado_f1: number | null
          monto_cierre_declarado_f2: number | null
          monto_cierre_teorico_f1: number | null
          monto_cierre_teorico_f2: number | null
          monto_fondo_siguiente_f1: number | null
          monto_remesa_retirada: number | null
          snapshot_resumen: Json | null
          sucursal_id: string | null
          usuario_apertura_id: string | null
          usuario_cierre_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          diferencia_f1?: number | null
          diferencia_f2?: number | null
          empresa_id: string
          estado?: string
          fecha_apertura?: string
          fecha_cierre?: string | null
          id?: string
          justificacion_descuadre?: string | null
          monto_apertura_fondo1?: number
          monto_apertura_fondo2?: number
          monto_cierre_declarado_f1?: number | null
          monto_cierre_declarado_f2?: number | null
          monto_cierre_teorico_f1?: number | null
          monto_cierre_teorico_f2?: number | null
          monto_fondo_siguiente_f1?: number | null
          monto_remesa_retirada?: number | null
          snapshot_resumen?: Json | null
          sucursal_id?: string | null
          usuario_apertura_id?: string | null
          usuario_cierre_id?: string | null
        }
        Update: {
          created_at?: string
          diferencia_f1?: number | null
          diferencia_f2?: number | null
          empresa_id?: string
          estado?: string
          fecha_apertura?: string
          fecha_cierre?: string | null
          id?: string
          justificacion_descuadre?: string | null
          monto_apertura_fondo1?: number
          monto_apertura_fondo2?: number
          monto_cierre_declarado_f1?: number | null
          monto_cierre_declarado_f2?: number | null
          monto_cierre_teorico_f1?: number | null
          monto_cierre_teorico_f2?: number | null
          monto_fondo_siguiente_f1?: number | null
          monto_remesa_retirada?: number | null
          snapshot_resumen?: Json | null
          sucursal_id?: string | null
          usuario_apertura_id?: string | null
          usuario_cierre_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "caja_turnos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_turnos_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_turnos_usuario_apertura_id_fkey"
            columns: ["usuario_apertura_id"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_turnos_usuario_cierre_id_fkey"
            columns: ["usuario_cierre_id"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_danos: {
        Row: {
          id: string
          orden_servicio_id: string
          tipo_dano: string
          url_foto: string | null
          zona_vehiculo: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          orden_servicio_id: string
          tipo_dano: string
          url_foto?: string | null
          zona_vehiculo: string
        }
        Update: {
          id?: string
          orden_servicio_id?: string
          tipo_dano?: string
          url_foto?: string | null
          zona_vehiculo?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_danos_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
        ]
      }
      citas: {
        Row: {
          bahia_rampa: string | null
          cliente_id: string | null
          creado_en: string
          duracion_minutos: number
          empresa_id: string | null
          estado: string
          fecha_cita: string
          id: string
          kit_servicio_id: string | null
          mecanico_id: string | null
          motivo: string
          notas: string | null
          orden_servicio_id: string | null
          recordatorio_24h_enviado_at: string | null
          sucursal_id: string | null
          vehiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          bahia_rampa?: string | null
          cliente_id?: string | null
          creado_en?: string
          duracion_minutos?: number
          empresa_id?: string | null
          estado?: string
          fecha_cita: string
          id?: string
          kit_servicio_id?: string | null
          mecanico_id?: string | null
          motivo: string
          notas?: string | null
          orden_servicio_id?: string | null
          recordatorio_24h_enviado_at?: string | null
          sucursal_id?: string | null
          vehiculo_id?: string | null
        }
        Update: {
          bahia_rampa?: string | null
          cliente_id?: string | null
          creado_en?: string
          duracion_minutos?: number
          empresa_id?: string | null
          estado?: string
          fecha_cita?: string
          id?: string
          kit_servicio_id?: string | null
          mecanico_id?: string | null
          motivo?: string
          notas?: string | null
          orden_servicio_id?: string | null
          recordatorio_24h_enviado_at?: string | null
          sucursal_id?: string | null
          vehiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "citas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_kit_servicio_id_fkey"
            columns: ["kit_servicio_id"]
            isOneToOne: false
            referencedRelation: "kits_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_mecanico_id_fkey"
            columns: ["mecanico_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          correo: string | null
          credito_habilitado: boolean
          dias_credito: number
          empresa: string | null
          empresa_id: string
          es_sistema: boolean
          fecha_registro: string
          fuente_adquisicion: string | null
          id: string
          limite_credito: number
          nombre: string
          notas_internas: string | null
          rfc: string | null
          tags: string[] | null
          telefono: string | null
        }
        ComputedFields: never
        Insert: {
          correo?: string | null
          credito_habilitado?: boolean
          dias_credito?: number
          empresa?: string | null
          empresa_id?: string
          es_sistema?: boolean
          fecha_registro?: string
          fuente_adquisicion?: string | null
          id?: string
          limite_credito?: number
          nombre: string
          notas_internas?: string | null
          rfc?: string | null
          tags?: string[] | null
          telefono?: string | null
        }
        Update: {
          correo?: string | null
          credito_habilitado?: boolean
          dias_credito?: number
          empresa?: string | null
          empresa_id?: string
          es_sistema?: boolean
          fecha_registro?: string
          fuente_adquisicion?: string | null
          id?: string
          limite_credito?: number
          nombre?: string
          notas_internas?: string | null
          rfc?: string | null
          tags?: string[] | null
          telefono?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clientes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      cola_notificaciones: {
        Row: {
          estado: string
          fecha_creacion: string
          fecha_envio: string | null
          id: string
          mensaje: string
          telefono: string
        }
        ComputedFields: never
        Insert: {
          estado?: string
          fecha_creacion?: string
          fecha_envio?: string | null
          id?: string
          mensaje: string
          telefono: string
        }
        Update: {
          estado?: string
          fecha_creacion?: string
          fecha_envio?: string | null
          id?: string
          mensaje?: string
          telefono?: string
        }
        Relationships: []
      }
      compras_proveedores: {
        Row: {
          caja_fondo_id: string | null
          caja_movimiento_id: string | null
          caja_turno_id: string | null
          cotizacion_id: string | null
          created_at: string
          cuenta_bancaria_id: string | null
          descripcion: string
          empresa_id: string
          estatus_garantia: string
          estatus_pago: string
          evidencia_storage_path: string | null
          evidencia_tipo: string | null
          evidencia_url: string | null
          fecha_compra: string
          fecha_limite_pago: string | null
          fecha_vencimiento_garantia: string | null
          folio_ticket_nota: string
          fuente_pago: string
          id: string
          meses_garantia: number
          monto_costo: number
          monto_pagado: number
          monto_saldo_pendiente: number
          notas_garantia: string | null
          orden_servicio_id: string | null
          proveedor_id: string
          sucursal_id: string | null
          updated_at: string
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          caja_fondo_id?: string | null
          caja_movimiento_id?: string | null
          caja_turno_id?: string | null
          cotizacion_id?: string | null
          created_at?: string
          cuenta_bancaria_id?: string | null
          descripcion: string
          empresa_id: string
          estatus_garantia?: string
          estatus_pago?: string
          evidencia_storage_path?: string | null
          evidencia_tipo?: string | null
          evidencia_url?: string | null
          fecha_compra?: string
          fecha_limite_pago?: string | null
          fecha_vencimiento_garantia?: string | null
          folio_ticket_nota: string
          fuente_pago: string
          id?: string
          meses_garantia?: number
          monto_costo: number
          monto_pagado?: number
          monto_saldo_pendiente?: number
          notas_garantia?: string | null
          orden_servicio_id?: string | null
          proveedor_id: string
          sucursal_id?: string | null
          updated_at?: string
          usuario_id?: string | null
        }
        Update: {
          caja_fondo_id?: string | null
          caja_movimiento_id?: string | null
          caja_turno_id?: string | null
          cotizacion_id?: string | null
          created_at?: string
          cuenta_bancaria_id?: string | null
          descripcion?: string
          empresa_id?: string
          estatus_garantia?: string
          estatus_pago?: string
          evidencia_storage_path?: string | null
          evidencia_tipo?: string | null
          evidencia_url?: string | null
          fecha_compra?: string
          fecha_limite_pago?: string | null
          fecha_vencimiento_garantia?: string | null
          folio_ticket_nota?: string
          fuente_pago?: string
          id?: string
          meses_garantia?: number
          monto_costo?: number
          monto_pagado?: number
          monto_saldo_pendiente?: number
          notas_garantia?: string | null
          orden_servicio_id?: string | null
          proveedor_id?: string
          sucursal_id?: string | null
          updated_at?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compras_proveedores_caja_fondo_id_fkey"
            columns: ["caja_fondo_id"]
            isOneToOne: false
            referencedRelation: "caja_fondos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_proveedores_caja_movimiento_id_fkey"
            columns: ["caja_movimiento_id"]
            isOneToOne: false
            referencedRelation: "caja_movimientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_proveedores_caja_turno_id_fkey"
            columns: ["caja_turno_id"]
            isOneToOne: false
            referencedRelation: "caja_turnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_proveedores_cotizacion_id_fkey"
            columns: ["cotizacion_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_proveedores_cuenta_bancaria_id_fkey"
            columns: ["cuenta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "cuentas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_proveedores_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_proveedores_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_proveedores_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_proveedores_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_proveedores_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      configuracion_pagos: {
        Row: {
          activo: boolean
          comision_porcentaje: number
          created_at: string
          empresa_id: string
          id: string
          proveedor: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          comision_porcentaje?: number
          created_at?: string
          empresa_id?: string
          id?: string
          proveedor: string
        }
        Update: {
          activo?: boolean
          comision_porcentaje?: number
          created_at?: string
          empresa_id?: string
          id?: string
          proveedor?: string
        }
        Relationships: [
          {
            foreignKeyName: "configuracion_pagos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      conversaciones: {
        Row: {
          cliente_id: string | null
          creado_en: string
          estado: string
          id: string
          plataforma: string
        }
        ComputedFields: never
        Insert: {
          cliente_id?: string | null
          creado_en?: string
          estado?: string
          id?: string
          plataforma: string
        }
        Update: {
          cliente_id?: string | null
          creado_en?: string
          estado?: string
          id?: string
          plataforma?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversaciones_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      conversaciones_omnicanal: {
        Row: {
          canal: string
          cliente_id: string | null
          creado_en: string
          empresa_id: string
          estado: string
          id: string
          identificador_externo: string
          ultimo_mensaje_at: string
        }
        ComputedFields: never
        Insert: {
          canal: string
          cliente_id?: string | null
          creado_en?: string
          empresa_id?: string
          estado?: string
          id?: string
          identificador_externo: string
          ultimo_mensaje_at?: string
        }
        Update: {
          canal?: string
          cliente_id?: string | null
          creado_en?: string
          empresa_id?: string
          estado?: string
          id?: string
          identificador_externo?: string
          ultimo_mensaje_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversaciones_omnicanal_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversaciones_omnicanal_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      cotizaciones: {
        Row: {
          caja_turno_id: string | null
          cliente_id: string
          cuenta_bancaria_id: string | null
          empresa_id: string
          estatus: string
          fecha: string
          id: string
          metodos_pago: Json | null
          recordatorio_enviado: boolean
          sucursal_id: string | null
          total: number
          vehiculo_id: string
          vendedor_id: string | null
        }
        ComputedFields: never
        Insert: {
          caja_turno_id?: string | null
          cliente_id: string
          cuenta_bancaria_id?: string | null
          empresa_id?: string
          estatus?: string
          fecha?: string
          id?: string
          metodos_pago?: Json | null
          recordatorio_enviado?: boolean
          sucursal_id?: string | null
          total?: number
          vehiculo_id: string
          vendedor_id?: string | null
        }
        Update: {
          caja_turno_id?: string | null
          cliente_id?: string
          cuenta_bancaria_id?: string | null
          empresa_id?: string
          estatus?: string
          fecha?: string
          id?: string
          metodos_pago?: Json | null
          recordatorio_enviado?: boolean
          sucursal_id?: string | null
          total?: number
          vehiculo_id?: string
          vendedor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cotizaciones_caja_turno_id_fkey"
            columns: ["caja_turno_id"]
            isOneToOne: false
            referencedRelation: "caja_turnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_cuenta_bancaria_id_fkey"
            columns: ["cuenta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "cuentas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_vendedor_id_fkey"
            columns: ["vendedor_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
        ]
      }
      cuentas_bancarias: {
        Row: {
          activo: boolean
          alias: string
          banco: string
          clabe: string | null
          created_at: string
          empresa_id: string
          es_fiscal: boolean
          id: string
          numero_cuenta: string | null
          sucursal_id: string | null
          tipo_cuenta: string | null
          titular: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          alias: string
          banco: string
          clabe?: string | null
          created_at?: string
          empresa_id: string
          es_fiscal?: boolean
          id?: string
          numero_cuenta?: string | null
          sucursal_id?: string | null
          tipo_cuenta?: string | null
          titular?: string | null
        }
        Update: {
          activo?: boolean
          alias?: string
          banco?: string
          clabe?: string | null
          created_at?: string
          empresa_id?: string
          es_fiscal?: boolean
          id?: string
          numero_cuenta?: string | null
          sucursal_id?: string | null
          tipo_cuenta?: string | null
          titular?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cuentas_bancarias_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cuentas_bancarias_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      detalles_cotizacion: {
        Row: {
          cantidad: number
          cotizacion_id: string
          empresa_id: string
          es_cortesia: boolean | null
          estatus_aprobacion: string | null
          garantia_especifica: string | null
          id: string
          llanta_id: string
          notas: string | null
          paquete_operacion: string | null
          precio_unitario: number
          subtotal: number
        }
        ComputedFields: never
        Insert: {
          cantidad: number
          cotizacion_id: string
          empresa_id?: string
          es_cortesia?: boolean | null
          estatus_aprobacion?: string | null
          garantia_especifica?: string | null
          id?: string
          llanta_id: string
          notas?: string | null
          paquete_operacion?: string | null
          precio_unitario: number
          subtotal: number
        }
        Update: {
          cantidad?: number
          cotizacion_id?: string
          empresa_id?: string
          es_cortesia?: boolean | null
          estatus_aprobacion?: string | null
          garantia_especifica?: string | null
          id?: string
          llanta_id?: string
          notas?: string | null
          paquete_operacion?: string | null
          precio_unitario?: number
          subtotal?: number
        }
        Relationships: [
          {
            foreignKeyName: "detalles_cotizacion_cotizacion_id_fkey"
            columns: ["cotizacion_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "detalles_cotizacion_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "detalles_cotizacion_llanta_id_fkey"
            columns: ["llanta_id"]
            isOneToOne: false
            referencedRelation: "inventario_llantas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "detalles_cotizacion_llanta_id_fkey"
            columns: ["llanta_id"]
            isOneToOne: false
            referencedRelation: "inventario_llantas_base"
            referencedColumns: ["id"]
          },
        ]
      }
      empleados: {
        Row: {
          activo: boolean
          color_avatar: string | null
          comision_porcentaje: number | null
          empresa_id: string
          especialidad: string | null
          id: string
          nombre: string
          puesto: string | null
          rol: string
          sucursal_id: string | null
          tarifa_hora: number | null
          telefono: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          color_avatar?: string | null
          comision_porcentaje?: number | null
          empresa_id?: string
          especialidad?: string | null
          id?: string
          nombre: string
          puesto?: string | null
          rol: string
          sucursal_id?: string | null
          tarifa_hora?: number | null
          telefono?: string | null
        }
        Update: {
          activo?: boolean
          color_avatar?: string | null
          comision_porcentaje?: number | null
          empresa_id?: string
          especialidad?: string | null
          id?: string
          nombre?: string
          puesto?: string | null
          rol?: string
          sucursal_id?: string | null
          tarifa_hora?: number | null
          telefono?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "empleados_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "empleados_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      empresas: {
        Row: {
          activo: boolean | null
          ambiente: string | null
          color_primario: string | null
          color_sidebar: string | null
          created_at: string
          custom_metadata: Json | null
          descuento_efectivo_habilitado: boolean | null
          descuento_efectivo_porcentaje: number | null
          direccion: string | null
          email_contacto: string | null
          eslogan: string | null
          id: string
          isotipo_url: string | null
          logo_url: string | null
          logo_url_dark: string | null
          margen_refacciones_default: number | null
          nombre_comercial: string
          plan_suscripcion: string | null
          rfc: string | null
          sitio_web: string | null
          subdominio: string | null
          tarjeta_ajuste_porcentaje: number
          tasa_iva: number | null
          telefono: string | null
          terminos_condiciones: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean | null
          ambiente?: string | null
          color_primario?: string | null
          color_sidebar?: string | null
          created_at?: string
          custom_metadata?: Json | null
          descuento_efectivo_habilitado?: boolean | null
          descuento_efectivo_porcentaje?: number | null
          direccion?: string | null
          email_contacto?: string | null
          eslogan?: string | null
          id?: string
          isotipo_url?: string | null
          logo_url?: string | null
          logo_url_dark?: string | null
          margen_refacciones_default?: number | null
          nombre_comercial: string
          plan_suscripcion?: string | null
          rfc?: string | null
          sitio_web?: string | null
          subdominio?: string | null
          tarjeta_ajuste_porcentaje?: number
          tasa_iva?: number | null
          telefono?: string | null
          terminos_condiciones?: string | null
          updated_at?: string | null
        }
        Update: {
          activo?: boolean | null
          ambiente?: string | null
          color_primario?: string | null
          color_sidebar?: string | null
          created_at?: string
          custom_metadata?: Json | null
          descuento_efectivo_habilitado?: boolean | null
          descuento_efectivo_porcentaje?: number | null
          direccion?: string | null
          email_contacto?: string | null
          eslogan?: string | null
          id?: string
          isotipo_url?: string | null
          logo_url?: string | null
          logo_url_dark?: string | null
          margen_refacciones_default?: number | null
          nombre_comercial?: string
          plan_suscripcion?: string | null
          rfc?: string | null
          sitio_web?: string | null
          subdominio?: string | null
          tarjeta_ajuste_porcentaje?: number
          tasa_iva?: number | null
          telefono?: string | null
          terminos_condiciones?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      facturas_cfdi: {
        Row: {
          cp_receptor: string
          created_at: string
          empresa_id: string
          error_mensaje: string | null
          estatus: string
          facturapi_invoice_id: string | null
          folio: string | null
          forma_pago: string
          id: string
          iva: number
          metadata: NonNullable<Json>
          modo: string
          orden_id: string | null
          pdf_url: string | null
          razon_social_receptor: string
          regimen_receptor: string
          rfc_receptor: string
          serie: string | null
          subtotal: number
          tasa_iva: number
          tipo: string
          total: number
          uso_cfdi: string
          uuid_sat: string | null
          verification_url: string | null
          xml_url: string | null
        }
        ComputedFields: never
        Insert: {
          cp_receptor: string
          created_at?: string
          empresa_id: string
          error_mensaje?: string | null
          estatus?: string
          facturapi_invoice_id?: string | null
          folio?: string | null
          forma_pago?: string
          id?: string
          iva?: number
          metadata?: NonNullable<Json>
          modo?: string
          orden_id?: string | null
          pdf_url?: string | null
          razon_social_receptor: string
          regimen_receptor?: string
          rfc_receptor: string
          serie?: string | null
          subtotal?: number
          tasa_iva?: number
          tipo?: string
          total?: number
          uso_cfdi?: string
          uuid_sat?: string | null
          verification_url?: string | null
          xml_url?: string | null
        }
        Update: {
          cp_receptor?: string
          created_at?: string
          empresa_id?: string
          error_mensaje?: string | null
          estatus?: string
          facturapi_invoice_id?: string | null
          folio?: string | null
          forma_pago?: string
          id?: string
          iva?: number
          metadata?: NonNullable<Json>
          modo?: string
          orden_id?: string | null
          pdf_url?: string | null
          razon_social_receptor?: string
          regimen_receptor?: string
          rfc_receptor?: string
          serie?: string | null
          subtotal?: number
          tasa_iva?: number
          tipo?: string
          total?: number
          uso_cfdi?: string
          uuid_sat?: string | null
          verification_url?: string | null
          xml_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "facturas_cfdi_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturas_cfdi_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
        ]
      }
      historial_servicios: {
        Row: {
          costo: number
          descripcion: string
          fecha: string
          id: string
          vehiculo_id: string
        }
        ComputedFields: never
        Insert: {
          costo?: number
          descripcion: string
          fecha?: string
          id?: string
          vehiculo_id: string
        }
        Update: {
          costo?: number
          descripcion?: string
          fecha?: string
          id?: string
          vehiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "historial_servicios_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      hq_telemetry_events: {
        Row: {
          created_at: string
          empresa_id: string | null
          id: string
          n1d_dispatched: boolean
          nivel_severidad: string
          origen: string
          payload: NonNullable<Json>
          resuelto: boolean
          resuelto_at: string | null
          resuelto_por: string | null
          tipo_evento: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          empresa_id?: string | null
          id?: string
          n1d_dispatched?: boolean
          nivel_severidad?: string
          origen?: string
          payload?: NonNullable<Json>
          resuelto?: boolean
          resuelto_at?: string | null
          resuelto_por?: string | null
          tipo_evento: string
        }
        Update: {
          created_at?: string
          empresa_id?: string | null
          id?: string
          n1d_dispatched?: boolean
          nivel_severidad?: string
          origen?: string
          payload?: NonNullable<Json>
          resuelto?: boolean
          resuelto_at?: string | null
          resuelto_por?: string | null
          tipo_evento?: string
        }
        Relationships: [
          {
            foreignKeyName: "hq_telemetry_events_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      inspecciones_dvi: {
        Row: {
          categoria: string
          costo_estimado: number | null
          created_at: string
          empresa_id: string
          estatus_cliente: string | null
          foto_url: string | null
          id: string
          observaciones: string | null
          orden_servicio_id: string
          punto_inspeccion: string
          recomendacion: string | null
          severidad: string
        }
        ComputedFields: never
        Insert: {
          categoria: string
          costo_estimado?: number | null
          created_at?: string
          empresa_id?: string
          estatus_cliente?: string | null
          foto_url?: string | null
          id?: string
          observaciones?: string | null
          orden_servicio_id: string
          punto_inspeccion: string
          recomendacion?: string | null
          severidad?: string
        }
        Update: {
          categoria?: string
          costo_estimado?: number | null
          created_at?: string
          empresa_id?: string
          estatus_cliente?: string | null
          foto_url?: string | null
          id?: string
          observaciones?: string | null
          orden_servicio_id?: string
          punto_inspeccion?: string
          recomendacion?: string | null
          severidad?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspecciones_dvi_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspecciones_dvi_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
        ]
      }
      inventario_insumos: {
        Row: {
          activo: boolean
          categoria: string
          contenido_envase: number
          costo_unitario: number
          created_at: string
          empresa_id: string
          id: string
          nombre: string
          precio_venta: number
          sku: string | null
          stock_actual: number
          stock_minimo: number
          sucursal_id: string | null
          ubicacion: string | null
          unidad_medida: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          categoria?: string
          contenido_envase?: number
          costo_unitario?: number
          created_at?: string
          empresa_id: string
          id?: string
          nombre: string
          precio_venta?: number
          sku?: string | null
          stock_actual?: number
          stock_minimo?: number
          sucursal_id?: string | null
          ubicacion?: string | null
          unidad_medida?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          categoria?: string
          contenido_envase?: number
          costo_unitario?: number
          created_at?: string
          empresa_id?: string
          id?: string
          nombre?: string
          precio_venta?: number
          sku?: string | null
          stock_actual?: number
          stock_minimo?: number
          sucursal_id?: string | null
          ubicacion?: string | null
          unidad_medida?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventario_insumos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_insumos_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      inventario_llantas_base: {
        Row: {
          ancho: number
          costo_adquisicion: number
          dot_anio: string | null
          empresa_id: string
          id: string
          indice_carga_velocidad: string
          marca: string
          modelo_llanta: string
          perfil: number
          precio_venta: number
          rin: number
          stock_actual: number
          stock_minimo: number
          sucursal_id: string | null
          tipo_terreno: string
          ubicacion_rack: string | null
        }
        ComputedFields: never
        Insert: {
          ancho: number
          costo_adquisicion?: number
          dot_anio?: string | null
          empresa_id?: string
          id?: string
          indice_carga_velocidad: string
          marca: string
          modelo_llanta: string
          perfil: number
          precio_venta?: number
          rin: number
          stock_actual?: number
          stock_minimo?: number
          sucursal_id?: string | null
          tipo_terreno: string
          ubicacion_rack?: string | null
        }
        Update: {
          ancho?: number
          costo_adquisicion?: number
          dot_anio?: string | null
          empresa_id?: string
          id?: string
          indice_carga_velocidad?: string
          marca?: string
          modelo_llanta?: string
          perfil?: number
          precio_venta?: number
          rin?: number
          stock_actual?: number
          stock_minimo?: number
          sucursal_id?: string | null
          tipo_terreno?: string
          ubicacion_rack?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventario_llantas_base_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_llantas_base_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      kit_servicio_items: {
        Row: {
          cantidad: number
          costo_unitario: number
          descripcion: string
          empresa_id: string
          id: string
          insumo_id: string | null
          kit_id: string
          orden: number
          precio_unitario: number
          servicio_id: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          cantidad?: number
          costo_unitario?: number
          descripcion: string
          empresa_id: string
          id?: string
          insumo_id?: string | null
          kit_id: string
          orden?: number
          precio_unitario?: number
          servicio_id?: string | null
          tipo: string
        }
        Update: {
          cantidad?: number
          costo_unitario?: number
          descripcion?: string
          empresa_id?: string
          id?: string
          insumo_id?: string | null
          kit_id?: string
          orden?: number
          precio_unitario?: number
          servicio_id?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "kit_servicio_items_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kit_servicio_items_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "inventario_insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kit_servicio_items_kit_id_fkey"
            columns: ["kit_id"]
            isOneToOne: false
            referencedRelation: "kits_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kit_servicio_items_servicio_id_fkey"
            columns: ["servicio_id"]
            isOneToOne: false
            referencedRelation: "servicios_taller"
            referencedColumns: ["id"]
          },
        ]
      }
      kits_servicio: {
        Row: {
          activo: boolean
          categoria: string
          created_at: string
          descripcion: string | null
          empresa_id: string
          id: string
          nombre: string
          precio_paquete_sugerido: number | null
          tiempo_estimado_horas: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          categoria?: string
          created_at?: string
          descripcion?: string | null
          empresa_id: string
          id?: string
          nombre: string
          precio_paquete_sugerido?: number | null
          tiempo_estimado_horas?: number
          updated_at?: string
        }
        Update: {
          activo?: boolean
          categoria?: string
          created_at?: string
          descripcion?: string | null
          empresa_id?: string
          id?: string
          nombre?: string
          precio_paquete_sugerido?: number | null
          tiempo_estimado_horas?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kits_servicio_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      liquidacion_comision_items: {
        Row: {
          created_at: string
          descripcion: string
          empresa_id: string
          id: string
          liquidacion_id: string
          monto_base: number
          monto_comision: number
          orden_servicio_id: string | null
          orden_servicio_servicio_id: string | null
          porcentaje: number
          tipo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descripcion: string
          empresa_id: string
          id?: string
          liquidacion_id: string
          monto_base?: number
          monto_comision?: number
          orden_servicio_id?: string | null
          orden_servicio_servicio_id?: string | null
          porcentaje?: number
          tipo: string
        }
        Update: {
          created_at?: string
          descripcion?: string
          empresa_id?: string
          id?: string
          liquidacion_id?: string
          monto_base?: number
          monto_comision?: number
          orden_servicio_id?: string | null
          orden_servicio_servicio_id?: string | null
          porcentaje?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "liquidacion_comision_items_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidacion_comision_items_liquidacion_id_fkey"
            columns: ["liquidacion_id"]
            isOneToOne: false
            referencedRelation: "liquidaciones_comisiones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidacion_comision_items_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidacion_comision_items_orden_servicio_servicio_id_fkey"
            columns: ["orden_servicio_servicio_id"]
            isOneToOne: false
            referencedRelation: "orden_servicio_servicios"
            referencedColumns: ["id"]
          },
        ]
      }
      liquidaciones_comisiones: {
        Row: {
          caja_movimiento_id: string | null
          created_at: string
          created_by: string | null
          empleado_id: string
          empleado_nombre: string
          empresa_id: string
          estatus: string
          id: string
          metodo_pago: string
          notas: string | null
          periodo_fin: string
          periodo_inicio: string
          sucursal_id: string | null
          total_bonos_extra: number
          total_comision_bruta: number
          total_descuentos_garantia: number
          total_mano_obra: number
          total_neto_pagar: number
        }
        ComputedFields: never
        Insert: {
          caja_movimiento_id?: string | null
          created_at?: string
          created_by?: string | null
          empleado_id: string
          empleado_nombre: string
          empresa_id: string
          estatus?: string
          id?: string
          metodo_pago?: string
          notas?: string | null
          periodo_fin: string
          periodo_inicio: string
          sucursal_id?: string | null
          total_bonos_extra?: number
          total_comision_bruta?: number
          total_descuentos_garantia?: number
          total_mano_obra?: number
          total_neto_pagar?: number
        }
        Update: {
          caja_movimiento_id?: string | null
          created_at?: string
          created_by?: string | null
          empleado_id?: string
          empleado_nombre?: string
          empresa_id?: string
          estatus?: string
          id?: string
          metodo_pago?: string
          notas?: string | null
          periodo_fin?: string
          periodo_inicio?: string
          sucursal_id?: string | null
          total_bonos_extra?: number
          total_comision_bruta?: number
          total_descuentos_garantia?: number
          total_mano_obra?: number
          total_neto_pagar?: number
        }
        Relationships: [
          {
            foreignKeyName: "liquidaciones_comisiones_caja_movimiento_id_fkey"
            columns: ["caja_movimiento_id"]
            isOneToOne: false
            referencedRelation: "caja_movimientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidaciones_comisiones_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidaciones_comisiones_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidaciones_comisiones_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidaciones_comisiones_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      mensajes_crm: {
        Row: {
          contenido: string
          conversacion_id: string | null
          creado_en: string
          id: string
          sender_type: string
        }
        ComputedFields: never
        Insert: {
          contenido: string
          conversacion_id?: string | null
          creado_en?: string
          id?: string
          sender_type: string
        }
        Update: {
          contenido?: string
          conversacion_id?: string | null
          creado_en?: string
          id?: string
          sender_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "mensajes_crm_conversacion_id_fkey"
            columns: ["conversacion_id"]
            isOneToOne: false
            referencedRelation: "conversaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      mensajes_omnicanal: {
        Row: {
          contenido: string
          conversacion_id: string
          creado_en: string
          empresa_id: string
          id: string
          metadatos: Json | null
          sentido: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          contenido: string
          conversacion_id: string
          creado_en?: string
          empresa_id?: string
          id?: string
          metadatos?: Json | null
          sentido: string
          tipo?: string
        }
        Update: {
          contenido?: string
          conversacion_id?: string
          creado_en?: string
          empresa_id?: string
          id?: string
          metadatos?: Json | null
          sentido?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "mensajes_omnicanal_conversacion_id_fkey"
            columns: ["conversacion_id"]
            isOneToOne: false
            referencedRelation: "conversaciones_omnicanal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mensajes_omnicanal_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      oportunidades_venta: {
        Row: {
          cliente_id: string | null
          creado_en: string
          estado: string
          id: string
          monto_estimado: number | null
        }
        ComputedFields: never
        Insert: {
          cliente_id?: string | null
          creado_en?: string
          estado?: string
          id?: string
          monto_estimado?: number | null
        }
        Update: {
          cliente_id?: string | null
          creado_en?: string
          estado?: string
          id?: string
          monto_estimado?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "oportunidades_venta_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      orden_fotos_inspeccion: {
        Row: {
          alto_px: number | null
          ancho_px: number | null
          created_at: string
          empresa_id: string
          etiqueta: string | null
          expira_en: string
          id: string
          orden_servicio_id: string
          purgado_at: string | null
          retener_indefinidamente: boolean
          storage_bucket: string
          storage_path: string
          subido_por: string | null
          sucursal_id: string | null
          tamano_bytes: number
          tipo_foto: string
        }
        ComputedFields: never
        Insert: {
          alto_px?: number | null
          ancho_px?: number | null
          created_at?: string
          empresa_id?: string
          etiqueta?: string | null
          expira_en?: string
          id?: string
          orden_servicio_id: string
          purgado_at?: string | null
          retener_indefinidamente?: boolean
          storage_bucket?: string
          storage_path: string
          subido_por?: string | null
          sucursal_id?: string | null
          tamano_bytes?: number
          tipo_foto: string
        }
        Update: {
          alto_px?: number | null
          ancho_px?: number | null
          created_at?: string
          empresa_id?: string
          etiqueta?: string | null
          expira_en?: string
          id?: string
          orden_servicio_id?: string
          purgado_at?: string | null
          retener_indefinidamente?: boolean
          storage_bucket?: string
          storage_path?: string
          subido_por?: string | null
          sucursal_id?: string | null
          tamano_bytes?: number
          tipo_foto?: string
        }
        Relationships: [
          {
            foreignKeyName: "orden_fotos_inspeccion_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_fotos_inspeccion_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_fotos_inspeccion_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      orden_servicio_refacciones: {
        Row: {
          cantidad: number
          compra_proveedor_id: string | null
          costo_unitario: number
          created_at: string
          empresa_id: string
          es_cortesia: boolean | null
          estatus_aprobacion: string | null
          evidencia_url: string | null
          folio_ticket_nota: string | null
          fuente_pago: string | null
          garantia_especifica: string | null
          id: string
          margen_porcentaje: number
          nombre: string
          notas: string | null
          numero_parte: string | null
          orden_servicio_id: string
          paquete_operacion: string | null
          precio_unitario: number
          proveedor: string | null
          proveedor_id: string | null
          subtotal: number
        }
        ComputedFields: never
        Insert: {
          cantidad?: number
          compra_proveedor_id?: string | null
          costo_unitario?: number
          created_at?: string
          empresa_id?: string
          es_cortesia?: boolean | null
          estatus_aprobacion?: string | null
          evidencia_url?: string | null
          folio_ticket_nota?: string | null
          fuente_pago?: string | null
          garantia_especifica?: string | null
          id?: string
          margen_porcentaje?: number
          nombre: string
          notas?: string | null
          numero_parte?: string | null
          orden_servicio_id: string
          paquete_operacion?: string | null
          precio_unitario?: number
          proveedor?: string | null
          proveedor_id?: string | null
          subtotal?: number
        }
        Update: {
          cantidad?: number
          compra_proveedor_id?: string | null
          costo_unitario?: number
          created_at?: string
          empresa_id?: string
          es_cortesia?: boolean | null
          estatus_aprobacion?: string | null
          evidencia_url?: string | null
          folio_ticket_nota?: string | null
          fuente_pago?: string | null
          garantia_especifica?: string | null
          id?: string
          margen_porcentaje?: number
          nombre?: string
          notas?: string | null
          numero_parte?: string | null
          orden_servicio_id?: string
          paquete_operacion?: string | null
          precio_unitario?: number
          proveedor?: string | null
          proveedor_id?: string | null
          subtotal?: number
        }
        Relationships: [
          {
            foreignKeyName: "orden_servicio_refacciones_compra_proveedor_id_fkey"
            columns: ["compra_proveedor_id"]
            isOneToOne: false
            referencedRelation: "compras_proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_servicio_refacciones_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_servicio_refacciones_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_servicio_refacciones_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      orden_servicio_servicios: {
        Row: {
          cantidad: number | null
          comision_porcentaje: number | null
          concepto_personalizado: string | null
          created_at: string | null
          empresa_id: string
          es_cortesia: boolean | null
          estatus_aprobacion: string | null
          garantia_especifica: string | null
          horas_labor: number | null
          id: string
          mecanico_id: string | null
          notas: string | null
          orden_servicio_id: string
          paquete_operacion: string | null
          precio_cobrado: number
          servicio_id: string | null
        }
        ComputedFields: never
        Insert: {
          cantidad?: number | null
          comision_porcentaje?: number | null
          concepto_personalizado?: string | null
          created_at?: string | null
          empresa_id?: string
          es_cortesia?: boolean | null
          estatus_aprobacion?: string | null
          garantia_especifica?: string | null
          horas_labor?: number | null
          id?: string
          mecanico_id?: string | null
          notas?: string | null
          orden_servicio_id: string
          paquete_operacion?: string | null
          precio_cobrado: number
          servicio_id?: string | null
        }
        Update: {
          cantidad?: number | null
          comision_porcentaje?: number | null
          concepto_personalizado?: string | null
          created_at?: string | null
          empresa_id?: string
          es_cortesia?: boolean | null
          estatus_aprobacion?: string | null
          garantia_especifica?: string | null
          horas_labor?: number | null
          id?: string
          mecanico_id?: string | null
          notas?: string | null
          orden_servicio_id?: string
          paquete_operacion?: string | null
          precio_cobrado?: number
          servicio_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orden_servicio_servicios_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_servicio_servicios_mecanico_id_fkey"
            columns: ["mecanico_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_servicio_servicios_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_servicio_servicios_servicio_id_fkey"
            columns: ["servicio_id"]
            isOneToOne: false
            referencedRelation: "servicios_taller"
            referencedColumns: ["id"]
          },
        ]
      }
      ordenes_maquila_externa: {
        Row: {
          cargado_a_orden: boolean
          costo_maquila: number
          created_at: string
          created_by: string | null
          empresa_id: string
          estatus: string
          fecha_envio: string
          fecha_promesa: string | null
          fecha_recepcion: string | null
          id: string
          notas: string | null
          orden_servicio_id: string
          pieza_descripcion: string
          precio_cliente: number
          proveedor_id: string | null
          sucursal_id: string | null
          taller_externo_nombre: string
          trabajo_solicitado: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cargado_a_orden?: boolean
          costo_maquila?: number
          created_at?: string
          created_by?: string | null
          empresa_id: string
          estatus?: string
          fecha_envio?: string
          fecha_promesa?: string | null
          fecha_recepcion?: string | null
          id?: string
          notas?: string | null
          orden_servicio_id: string
          pieza_descripcion: string
          precio_cliente?: number
          proveedor_id?: string | null
          sucursal_id?: string | null
          taller_externo_nombre: string
          trabajo_solicitado: string
          updated_at?: string
        }
        Update: {
          cargado_a_orden?: boolean
          costo_maquila?: number
          created_at?: string
          created_by?: string | null
          empresa_id?: string
          estatus?: string
          fecha_envio?: string
          fecha_promesa?: string | null
          fecha_recepcion?: string | null
          id?: string
          notas?: string | null
          orden_servicio_id?: string
          pieza_descripcion?: string
          precio_cliente?: number
          proveedor_id?: string | null
          sucursal_id?: string | null
          taller_externo_nombre?: string
          trabajo_solicitado?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_maquila_externa_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_maquila_externa_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_maquila_externa_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_maquila_externa_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_maquila_externa_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      ordenes_servicio: {
        Row: {
          aprobado_cliente_at: string | null
          aprobado_cliente_nombre: string | null
          asesor_id: string | null
          bahia_rampa: string | null
          causa_garantia: string | null
          checklist_recepcion: Json | null
          cliente_id: string | null
          cotizacion_id: string | null
          descuento_comision_garantia_mxn: number
          descuento_efectivo_monto: number | null
          descuento_efectivo_porcentaje: number | null
          diagnostico_tecnico: string | null
          empresa_id: string
          es_garantia: boolean
          estado: string
          estatus_pago: string
          factura_global_id: string | null
          fecha_entrega: string | null
          fecha_ingreso: string
          fecha_promesa: string | null
          folio: number
          id: string
          kilometraje_ingreso: number
          mecanico_id: string | null
          mecanico_responsable_garantia_id: string | null
          nivel_gasolina: string
          notas_garantia: string | null
          notas_recepcion: string | null
          orden_origen_id: string | null
          prioridad: string | null
          problema_reportado: string | null
          sub_estado: string | null
          sucursal_id: string | null
          tags: string[] | null
          updated_at: string | null
          vehiculo_id: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          aprobado_cliente_at?: string | null
          aprobado_cliente_nombre?: string | null
          asesor_id?: string | null
          bahia_rampa?: string | null
          causa_garantia?: string | null
          checklist_recepcion?: Json | null
          cliente_id?: string | null
          cotizacion_id?: string | null
          descuento_comision_garantia_mxn?: number
          descuento_efectivo_monto?: number | null
          descuento_efectivo_porcentaje?: number | null
          diagnostico_tecnico?: string | null
          empresa_id?: string
          es_garantia?: boolean
          estado?: string
          estatus_pago?: string
          factura_global_id?: string | null
          fecha_entrega?: string | null
          fecha_ingreso?: string
          fecha_promesa?: string | null
          folio?: number
          id?: string
          kilometraje_ingreso: number
          mecanico_id?: string | null
          mecanico_responsable_garantia_id?: string | null
          nivel_gasolina: string
          notas_garantia?: string | null
          notas_recepcion?: string | null
          orden_origen_id?: string | null
          prioridad?: string | null
          problema_reportado?: string | null
          sub_estado?: string | null
          sucursal_id?: string | null
          tags?: string[] | null
          updated_at?: string | null
          vehiculo_id?: string | null
          version?: number
        }
        Update: {
          aprobado_cliente_at?: string | null
          aprobado_cliente_nombre?: string | null
          asesor_id?: string | null
          bahia_rampa?: string | null
          causa_garantia?: string | null
          checklist_recepcion?: Json | null
          cliente_id?: string | null
          cotizacion_id?: string | null
          descuento_comision_garantia_mxn?: number
          descuento_efectivo_monto?: number | null
          descuento_efectivo_porcentaje?: number | null
          diagnostico_tecnico?: string | null
          empresa_id?: string
          es_garantia?: boolean
          estado?: string
          estatus_pago?: string
          factura_global_id?: string | null
          fecha_entrega?: string | null
          fecha_ingreso?: string
          fecha_promesa?: string | null
          folio?: number
          id?: string
          kilometraje_ingreso?: number
          mecanico_id?: string | null
          mecanico_responsable_garantia_id?: string | null
          nivel_gasolina?: string
          notas_garantia?: string | null
          notas_recepcion?: string | null
          orden_origen_id?: string | null
          prioridad?: string | null
          problema_reportado?: string | null
          sub_estado?: string | null
          sucursal_id?: string | null
          tags?: string[] | null
          updated_at?: string | null
          vehiculo_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_servicio_asesor_id_fkey"
            columns: ["asesor_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_cotizacion_id_fkey"
            columns: ["cotizacion_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_factura_global_id_fkey"
            columns: ["factura_global_id"]
            isOneToOne: false
            referencedRelation: "facturas_cfdi"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_mecanico_id_fkey"
            columns: ["mecanico_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_mecanico_responsable_garantia_id_fkey"
            columns: ["mecanico_responsable_garantia_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_orden_origen_id_fkey"
            columns: ["orden_origen_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      pagos_orden: {
        Row: {
          caja_fondo_id: string | null
          caja_turno_id: string | null
          comision_monto: number
          comision_pasarela: number | null
          cotizacion_id: string | null
          cuenta_bancaria_id: string | null
          deleted_at: string | null
          descuento_aplicado: number | null
          empresa_id: string
          estatus: string
          external_transaction_id: string | null
          fecha_pago: string
          id: string
          metodo_detalle: string | null
          monto_neto: number | null
          monto_total: number
          motivo_cancelacion: string | null
          orden_servicio_id: string | null
          plazo_msi: number | null
          proveedor_pago: string
          referencia: string | null
          sucursal_id: string | null
          tenant_metodo_pago_id: string | null
        }
        ComputedFields: never
        Insert: {
          caja_fondo_id?: string | null
          caja_turno_id?: string | null
          comision_monto?: number
          comision_pasarela?: number | null
          cotizacion_id?: string | null
          cuenta_bancaria_id?: string | null
          deleted_at?: string | null
          descuento_aplicado?: number | null
          empresa_id?: string
          estatus?: string
          external_transaction_id?: string | null
          fecha_pago?: string
          id?: string
          metodo_detalle?: string | null
          monto_neto?: number | null
          monto_total: number
          motivo_cancelacion?: string | null
          orden_servicio_id?: string | null
          plazo_msi?: number | null
          proveedor_pago: string
          referencia?: string | null
          sucursal_id?: string | null
          tenant_metodo_pago_id?: string | null
        }
        Update: {
          caja_fondo_id?: string | null
          caja_turno_id?: string | null
          comision_monto?: number
          comision_pasarela?: number | null
          cotizacion_id?: string | null
          cuenta_bancaria_id?: string | null
          deleted_at?: string | null
          descuento_aplicado?: number | null
          empresa_id?: string
          estatus?: string
          external_transaction_id?: string | null
          fecha_pago?: string
          id?: string
          metodo_detalle?: string | null
          monto_neto?: number | null
          monto_total?: number
          motivo_cancelacion?: string | null
          orden_servicio_id?: string | null
          plazo_msi?: number | null
          proveedor_pago?: string
          referencia?: string | null
          sucursal_id?: string | null
          tenant_metodo_pago_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_orden_caja_fondo_id_fkey"
            columns: ["caja_fondo_id"]
            isOneToOne: false
            referencedRelation: "caja_fondos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_caja_turno_id_fkey"
            columns: ["caja_turno_id"]
            isOneToOne: false
            referencedRelation: "caja_turnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_cotizacion_id_fkey"
            columns: ["cotizacion_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_cuenta_bancaria_id_fkey"
            columns: ["cuenta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "cuentas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_tenant_metodo_pago_id_fkey"
            columns: ["tenant_metodo_pago_id"]
            isOneToOne: false
            referencedRelation: "tenant_metodos_pago"
            referencedColumns: ["id"]
          },
        ]
      }
      perfiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          empresa_id: string
          id: string
          nombre: string | null
          rol: string | null
          sucursal_id: string | null
          telefono: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          empresa_id: string
          id: string
          nombre?: string | null
          rol?: string | null
          sucursal_id?: string | null
          telefono?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          empresa_id?: string
          id?: string
          nombre?: string | null
          rol?: string | null
          sucursal_id?: string | null
          telefono?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "perfiles_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perfiles_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      plantillas_notificacion: {
        Row: {
          contenido: string
          empresa_id: string
          id: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          contenido: string
          empresa_id?: string
          id: string
          nombre: string
        }
        Update: {
          contenido?: string
          empresa_id?: string
          id?: string
          nombre?: string
        }
        Relationships: [
          {
            foreignKeyName: "plantillas_notificacion_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      proveedores: {
        Row: {
          activo: boolean
          banco: string | null
          beneficiario: string | null
          categoria: string | null
          clabe: string | null
          condiciones_garantia: string | null
          contacto_nombre: string | null
          created_at: string
          dias_credito: number
          email: string | null
          empresa_id: string
          id: string
          limite_credito: number
          meses_garantia_default: number
          nombre_comercial: string
          numero_cuenta: string | null
          razon_social: string | null
          rfc: string | null
          saldo_deudor_actual: number
          sucursal_id: string | null
          telefono: string | null
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          banco?: string | null
          beneficiario?: string | null
          categoria?: string | null
          clabe?: string | null
          condiciones_garantia?: string | null
          contacto_nombre?: string | null
          created_at?: string
          dias_credito?: number
          email?: string | null
          empresa_id: string
          id?: string
          limite_credito?: number
          meses_garantia_default?: number
          nombre_comercial: string
          numero_cuenta?: string | null
          razon_social?: string | null
          rfc?: string | null
          saldo_deudor_actual?: number
          sucursal_id?: string | null
          telefono?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          activo?: boolean
          banco?: string | null
          beneficiario?: string | null
          categoria?: string | null
          clabe?: string | null
          condiciones_garantia?: string | null
          contacto_nombre?: string | null
          created_at?: string
          dias_credito?: number
          email?: string | null
          empresa_id?: string
          id?: string
          limite_credito?: number
          meses_garantia_default?: number
          nombre_comercial?: string
          numero_cuenta?: string | null
          razon_social?: string | null
          rfc?: string | null
          saldo_deudor_actual?: number
          sucursal_id?: string | null
          telefono?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "proveedores_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedores_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      proveedores_abonos: {
        Row: {
          caja_fondo_id: string | null
          caja_movimiento_id: string | null
          caja_turno_id: string | null
          compra_id: string | null
          comprobante_url: string | null
          created_at: string
          cuenta_bancaria_id: string | null
          empresa_id: string
          fecha_abono: string
          id: string
          metodo_pago: string
          monto: number
          proveedor_id: string
          referencia: string | null
          sucursal_id: string | null
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          caja_fondo_id?: string | null
          caja_movimiento_id?: string | null
          caja_turno_id?: string | null
          compra_id?: string | null
          comprobante_url?: string | null
          created_at?: string
          cuenta_bancaria_id?: string | null
          empresa_id: string
          fecha_abono?: string
          id?: string
          metodo_pago: string
          monto: number
          proveedor_id: string
          referencia?: string | null
          sucursal_id?: string | null
          usuario_id?: string | null
        }
        Update: {
          caja_fondo_id?: string | null
          caja_movimiento_id?: string | null
          caja_turno_id?: string | null
          compra_id?: string | null
          comprobante_url?: string | null
          created_at?: string
          cuenta_bancaria_id?: string | null
          empresa_id?: string
          fecha_abono?: string
          id?: string
          metodo_pago?: string
          monto?: number
          proveedor_id?: string
          referencia?: string | null
          sucursal_id?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "proveedores_abonos_caja_fondo_id_fkey"
            columns: ["caja_fondo_id"]
            isOneToOne: false
            referencedRelation: "caja_fondos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedores_abonos_caja_movimiento_id_fkey"
            columns: ["caja_movimiento_id"]
            isOneToOne: false
            referencedRelation: "caja_movimientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedores_abonos_caja_turno_id_fkey"
            columns: ["caja_turno_id"]
            isOneToOne: false
            referencedRelation: "caja_turnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedores_abonos_compra_id_fkey"
            columns: ["compra_id"]
            isOneToOne: false
            referencedRelation: "compras_proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedores_abonos_cuenta_bancaria_id_fkey"
            columns: ["cuenta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "cuentas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedores_abonos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedores_abonos_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedores_abonos_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedores_abonos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recordatorios_log: {
        Row: {
          canal: string
          cita_id: string | null
          cliente_id: string
          created_at: string
          dedup_key: string
          empresa_id: string
          enviado_at: string | null
          error_detalle: string | null
          estatus: string
          external_message_id: string | null
          id: string
          mensaje: string
          orden_origen_id: string | null
          regla_codigo: string
          regla_id: string | null
          telefono: string
          trabajo_diferido_id: string | null
          vehiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          canal: string
          cita_id?: string | null
          cliente_id: string
          created_at?: string
          dedup_key: string
          empresa_id: string
          enviado_at?: string | null
          error_detalle?: string | null
          estatus?: string
          external_message_id?: string | null
          id?: string
          mensaje: string
          orden_origen_id?: string | null
          regla_codigo: string
          regla_id?: string | null
          telefono: string
          trabajo_diferido_id?: string | null
          vehiculo_id?: string | null
        }
        Update: {
          canal?: string
          cita_id?: string | null
          cliente_id?: string
          created_at?: string
          dedup_key?: string
          empresa_id?: string
          enviado_at?: string | null
          error_detalle?: string | null
          estatus?: string
          external_message_id?: string | null
          id?: string
          mensaje?: string
          orden_origen_id?: string | null
          regla_codigo?: string
          regla_id?: string | null
          telefono?: string
          trabajo_diferido_id?: string | null
          vehiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recordatorios_log_cita_id_fkey"
            columns: ["cita_id"]
            isOneToOne: false
            referencedRelation: "citas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_log_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_log_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_log_orden_origen_id_fkey"
            columns: ["orden_origen_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_log_regla_id_fkey"
            columns: ["regla_id"]
            isOneToOne: false
            referencedRelation: "recordatorios_reglas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_log_trabajo_diferido_id_fkey"
            columns: ["trabajo_diferido_id"]
            isOneToOne: false
            referencedRelation: "trabajos_diferidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_log_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      recordatorios_reglas: {
        Row: {
          activa: boolean
          codigo: string
          created_at: string
          dias_intervalo: number
          empresa_id: string
          id: string
          km_intervalo: number | null
          nombre: string
          palabras_clave: string[]
          plantilla_mensaje: string
          tipo: string
          updated_at: string
          waba_template_lang: string
          waba_template_name: string | null
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          codigo: string
          created_at?: string
          dias_intervalo?: number
          empresa_id: string
          id?: string
          km_intervalo?: number | null
          nombre: string
          palabras_clave?: string[]
          plantilla_mensaje: string
          tipo: string
          updated_at?: string
          waba_template_lang?: string
          waba_template_name?: string | null
        }
        Update: {
          activa?: boolean
          codigo?: string
          created_at?: string
          dias_intervalo?: number
          empresa_id?: string
          id?: string
          km_intervalo?: number | null
          nombre?: string
          palabras_clave?: string[]
          plantilla_mensaje?: string
          tipo?: string
          updated_at?: string
          waba_template_lang?: string
          waba_template_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recordatorios_reglas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      reglas_automatizacion: {
        Row: {
          activa: boolean
          empresa_id: string
          id: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          empresa_id?: string
          id: string
          nombre: string
        }
        Update: {
          activa?: boolean
          empresa_id?: string
          id?: string
          nombre?: string
        }
        Relationships: [
          {
            foreignKeyName: "reglas_automatizacion_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      servicios_taller: {
        Row: {
          activo: boolean | null
          aplica_promo_llantas: boolean | null
          categoria: string | null
          codigo_sku: string | null
          condicion_promo: string | null
          created_at: string | null
          descripcion: string | null
          empresa_id: string
          garantia_meses: number | null
          horas_estimadas: number | null
          id: string
          nombre: string
          precio: number
        }
        ComputedFields: never
        Insert: {
          activo?: boolean | null
          aplica_promo_llantas?: boolean | null
          categoria?: string | null
          codigo_sku?: string | null
          condicion_promo?: string | null
          created_at?: string | null
          descripcion?: string | null
          empresa_id?: string
          garantia_meses?: number | null
          horas_estimadas?: number | null
          id?: string
          nombre: string
          precio?: number
        }
        Update: {
          activo?: boolean | null
          aplica_promo_llantas?: boolean | null
          categoria?: string | null
          codigo_sku?: string | null
          condicion_promo?: string | null
          created_at?: string | null
          descripcion?: string | null
          empresa_id?: string
          garantia_meses?: number | null
          horas_estimadas?: number | null
          id?: string
          nombre?: string
          precio?: number
        }
        Relationships: [
          {
            foreignKeyName: "servicios_taller_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      soporte_tickets: {
        Row: {
          asunto: string
          created_at: string
          descripcion: string
          empresa_id: string
          estado: string
          id: string
          metadata: NonNullable<Json>
          respuesta_hq: string | null
          resuelto_at: string | null
          ruta_actual: string | null
          severidad: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          asunto: string
          created_at?: string
          descripcion: string
          empresa_id: string
          estado?: string
          id?: string
          metadata?: NonNullable<Json>
          respuesta_hq?: string | null
          resuelto_at?: string | null
          ruta_actual?: string | null
          severidad?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          asunto?: string
          created_at?: string
          descripcion?: string
          empresa_id?: string
          estado?: string
          id?: string
          metadata?: NonNullable<Json>
          respuesta_hq?: string | null
          resuelto_at?: string | null
          ruta_actual?: string | null
          severidad?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "soporte_tickets_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_events: {
        Row: {
          empresa_id: string | null
          id: string
          processed_at: string
          type: string
        }
        ComputedFields: never
        Insert: {
          empresa_id?: string | null
          id: string
          processed_at?: string
          type: string
        }
        Update: {
          empresa_id?: string | null
          id?: string
          processed_at?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "stripe_events_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      sucursales: {
        Row: {
          activa: boolean | null
          codigo: string | null
          created_at: string
          direccion: string | null
          empresa_id: string
          es_matriz: boolean | null
          gerente: string | null
          id: string
          nombre: string
          telefono: string | null
        }
        ComputedFields: never
        Insert: {
          activa?: boolean | null
          codigo?: string | null
          created_at?: string
          direccion?: string | null
          empresa_id?: string
          es_matriz?: boolean | null
          gerente?: string | null
          id?: string
          nombre: string
          telefono?: string | null
        }
        Update: {
          activa?: boolean | null
          codigo?: string | null
          created_at?: string
          direccion?: string | null
          empresa_id?: string
          es_matriz?: boolean | null
          gerente?: string | null
          id?: string
          nombre?: string
          telefono?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sucursales_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      superadmin_audit_logs: {
        Row: {
          accion: string
          created_at: string | null
          detalles: Json | null
          id: string
          ip_address: string | null
          superadmin_id: string | null
          target_empresa_id: string | null
        }
        ComputedFields: never
        Insert: {
          accion: string
          created_at?: string | null
          detalles?: Json | null
          id?: string
          ip_address?: string | null
          superadmin_id?: string | null
          target_empresa_id?: string | null
        }
        Update: {
          accion?: string
          created_at?: string | null
          detalles?: Json | null
          id?: string
          ip_address?: string | null
          superadmin_id?: string | null
          target_empresa_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "superadmin_audit_logs_target_empresa_id_fkey"
            columns: ["target_empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_domains: {
        Row: {
          created_at: string | null
          custom_theme: Json | null
          domain: string
          empresa_id: string
          id: string
          is_primary: boolean | null
          updated_at: string | null
          verified: boolean | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          custom_theme?: Json | null
          domain: string
          empresa_id: string
          id?: string
          is_primary?: boolean | null
          updated_at?: string | null
          verified?: boolean | null
        }
        Update: {
          created_at?: string | null
          custom_theme?: Json | null
          domain?: string
          empresa_id?: string
          id?: string
          is_primary?: boolean | null
          updated_at?: string | null
          verified?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_domains_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_estaciones_trabajo: {
        Row: {
          activo: boolean
          codigo: string | null
          created_at: string
          descripcion: string | null
          empresa_id: string
          id: string
          nombre: string
          orden: number
          sucursal_id: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          codigo?: string | null
          created_at?: string
          descripcion?: string | null
          empresa_id: string
          id?: string
          nombre: string
          orden?: number
          sucursal_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          codigo?: string | null
          created_at?: string
          descripcion?: string | null
          empresa_id?: string
          id?: string
          nombre?: string
          orden?: number
          sucursal_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_estaciones_trabajo_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_estaciones_trabajo_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_fiscal_config: {
        Row: {
          autofactura_activa: boolean
          autofactura_dias_limite: number
          codigo_postal: string | null
          created_at: string
          csd_cargado: boolean
          csd_no_certificado: string | null
          csd_vigencia_hasta: string | null
          empresa_id: string
          facturapi_api_key_live: string | null
          facturapi_api_key_test: string | null
          facturapi_org_id: string | null
          id: string
          iva_frontera: boolean
          modo: string
          razon_social: string | null
          regimen_fiscal: string | null
          rfc: string | null
          serie_cfdi: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          autofactura_activa?: boolean
          autofactura_dias_limite?: number
          codigo_postal?: string | null
          created_at?: string
          csd_cargado?: boolean
          csd_no_certificado?: string | null
          csd_vigencia_hasta?: string | null
          empresa_id: string
          facturapi_api_key_live?: string | null
          facturapi_api_key_test?: string | null
          facturapi_org_id?: string | null
          id?: string
          iva_frontera?: boolean
          modo?: string
          razon_social?: string | null
          regimen_fiscal?: string | null
          rfc?: string | null
          serie_cfdi?: string
          updated_at?: string
        }
        Update: {
          autofactura_activa?: boolean
          autofactura_dias_limite?: number
          codigo_postal?: string | null
          created_at?: string
          csd_cargado?: boolean
          csd_no_certificado?: string | null
          csd_vigencia_hasta?: string | null
          empresa_id?: string
          facturapi_api_key_live?: string | null
          facturapi_api_key_test?: string | null
          facturapi_org_id?: string | null
          id?: string
          iva_frontera?: boolean
          modo?: string
          razon_social?: string | null
          regimen_fiscal?: string | null
          rfc?: string | null
          serie_cfdi?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_fiscal_config_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: true
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_integration_secrets: {
        Row: {
          access_token: string
          created_at: string
          empresa_id: string
          extra_secrets: NonNullable<Json>
          id: string
          provider: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          created_at?: string
          empresa_id: string
          extra_secrets?: NonNullable<Json>
          id?: string
          provider: string
          updated_at?: string
        }
        Update: {
          access_token?: string
          created_at?: string
          empresa_id?: string
          extra_secrets?: NonNullable<Json>
          id?: string
          provider?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_integration_secrets_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_integrations: {
        Row: {
          config_publica: NonNullable<Json>
          created_at: string
          empresa_id: string
          estatus: string
          id: string
          provider: string
          ultima_verificacion_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config_publica?: NonNullable<Json>
          created_at?: string
          empresa_id: string
          estatus?: string
          id?: string
          provider: string
          ultima_verificacion_at?: string | null
          updated_at?: string
        }
        Update: {
          config_publica?: NonNullable<Json>
          created_at?: string
          empresa_id?: string
          estatus?: string
          id?: string
          provider?: string
          ultima_verificacion_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_integrations_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_kpi_categorias: {
        Row: {
          activo: boolean
          created_at: string
          empresa_id: string
          id: string
          keywords: string[]
          nombre: string
          orden: number
          unidad: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          empresa_id: string
          id?: string
          keywords?: string[]
          nombre: string
          orden?: number
          unidad?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          empresa_id?: string
          id?: string
          keywords?: string[]
          nombre?: string
          orden?: number
          unidad?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_kpi_categorias_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_metodos_pago: {
        Row: {
          activo: boolean
          ajuste_porcentaje: number
          caja_fondo_id: string | null
          color: string | null
          comision_fija: number
          comision_iva_incluido: boolean
          comision_porcentaje: number
          created_at: string
          cuenta_bancaria_id: string | null
          empresa_id: string
          es_fiscal: boolean
          icono: string | null
          id: string
          nombre: string
          orden: number
          plazo_msi: number | null
          proveedor: string
          sucursal_id: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          ajuste_porcentaje?: number
          caja_fondo_id?: string | null
          color?: string | null
          comision_fija?: number
          comision_iva_incluido?: boolean
          comision_porcentaje?: number
          created_at?: string
          cuenta_bancaria_id?: string | null
          empresa_id: string
          es_fiscal?: boolean
          icono?: string | null
          id?: string
          nombre: string
          orden?: number
          plazo_msi?: number | null
          proveedor: string
          sucursal_id?: string | null
          tipo: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          ajuste_porcentaje?: number
          caja_fondo_id?: string | null
          color?: string | null
          comision_fija?: number
          comision_iva_incluido?: boolean
          comision_porcentaje?: number
          created_at?: string
          cuenta_bancaria_id?: string | null
          empresa_id?: string
          es_fiscal?: boolean
          icono?: string | null
          id?: string
          nombre?: string
          orden?: number
          plazo_msi?: number | null
          proveedor?: string
          sucursal_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_metodos_pago_caja_fondo_id_fkey"
            columns: ["caja_fondo_id"]
            isOneToOne: false
            referencedRelation: "caja_fondos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_metodos_pago_cuenta_bancaria_id_fkey"
            columns: ["cuenta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "cuentas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_metodos_pago_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_metodos_pago_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_plazos_garantia: {
        Row: {
          activo: boolean
          created_at: string
          empresa_id: string
          id: string
          nombre: string
          orden: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          empresa_id: string
          id?: string
          nombre: string
          orden?: number
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          empresa_id?: string
          id?: string
          nombre?: string
          orden?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_plazos_garantia_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_settings: {
        Row: {
          business_profile: string
          caja_mode: string
          empresa_id: string
          firmas_recibo_enabled: boolean
          onboarding_completado: boolean
          portal_dvi_enabled: boolean
          print_format: string
          profeco_garantia_dias: number
          profeco_garantia_km: number
          profeco_rpca_numero: string | null
          recibo_pie_pagina: string | null
          shop_supplies_enabled: boolean
          shop_supplies_label: string
          shop_supplies_max_mxn: number
          shop_supplies_pct: number
          tolerancia_arqueo_mxn: number
          updated_at: string
          whatsapp_plantilla_cotizacion: string | null
          whatsapp_plantilla_orden_lista: string | null
        }
        ComputedFields: never
        Insert: {
          business_profile?: string
          caja_mode?: string
          empresa_id: string
          firmas_recibo_enabled?: boolean
          onboarding_completado?: boolean
          portal_dvi_enabled?: boolean
          print_format?: string
          profeco_garantia_dias?: number
          profeco_garantia_km?: number
          profeco_rpca_numero?: string | null
          recibo_pie_pagina?: string | null
          shop_supplies_enabled?: boolean
          shop_supplies_label?: string
          shop_supplies_max_mxn?: number
          shop_supplies_pct?: number
          tolerancia_arqueo_mxn?: number
          updated_at?: string
          whatsapp_plantilla_cotizacion?: string | null
          whatsapp_plantilla_orden_lista?: string | null
        }
        Update: {
          business_profile?: string
          caja_mode?: string
          empresa_id?: string
          firmas_recibo_enabled?: boolean
          onboarding_completado?: boolean
          portal_dvi_enabled?: boolean
          print_format?: string
          profeco_garantia_dias?: number
          profeco_garantia_km?: number
          profeco_rpca_numero?: string | null
          recibo_pie_pagina?: string | null
          shop_supplies_enabled?: boolean
          shop_supplies_label?: string
          shop_supplies_max_mxn?: number
          shop_supplies_pct?: number
          tolerancia_arqueo_mxn?: number
          updated_at?: string
          whatsapp_plantilla_cotizacion?: string | null
          whatsapp_plantilla_orden_lista?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_settings_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: true
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          empresa_id: string
          estatus: string
          gracia_hasta: string | null
          id: string
          intervalo: string
          moneda: string
          monto_mxn: number
          pending_effective_at: string | null
          pending_intervalo: string | null
          pending_plan: string | null
          periodo_actual_fin: string | null
          periodo_actual_inicio: string | null
          plan: string
          stripe_customer_id: string | null
          stripe_schedule_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          empresa_id: string
          estatus?: string
          gracia_hasta?: string | null
          id?: string
          intervalo?: string
          moneda?: string
          monto_mxn?: number
          pending_effective_at?: string | null
          pending_intervalo?: string | null
          pending_plan?: string | null
          periodo_actual_fin?: string | null
          periodo_actual_inicio?: string | null
          plan?: string
          stripe_customer_id?: string | null
          stripe_schedule_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          empresa_id?: string
          estatus?: string
          gracia_hasta?: string | null
          id?: string
          intervalo?: string
          moneda?: string
          monto_mxn?: number
          pending_effective_at?: string | null
          pending_intervalo?: string | null
          pending_plan?: string | null
          periodo_actual_fin?: string | null
          periodo_actual_inicio?: string | null
          plan?: string
          stripe_customer_id?: string | null
          stripe_schedule_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_subscriptions_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: true
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      terminos_aceptaciones: {
        Row: {
          aceptado_en: string
          empresa_id: string
          id: string
          user_agent: string | null
          user_id: string
          version_privacidad: string
          version_terminos: string
        }
        ComputedFields: never
        Insert: {
          aceptado_en?: string
          empresa_id: string
          id?: string
          user_agent?: string | null
          user_id: string
          version_privacidad: string
          version_terminos: string
        }
        Update: {
          aceptado_en?: string
          empresa_id?: string
          id?: string
          user_agent?: string | null
          user_id?: string
          version_privacidad?: string
          version_terminos?: string
        }
        Relationships: [
          {
            foreignKeyName: "terminos_aceptaciones_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      trabajos_diferidos: {
        Row: {
          categoria: string | null
          cliente_id: string
          concepto: string
          costo_estimado: number | null
          created_at: string
          empresa_id: string
          fecha_recordatorio: string | null
          id: string
          notas: string | null
          orden_origen_id: string | null
          resuelto: boolean | null
          severidad: string | null
          vehiculo_id: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          cliente_id: string
          concepto: string
          costo_estimado?: number | null
          created_at?: string
          empresa_id?: string
          fecha_recordatorio?: string | null
          id?: string
          notas?: string | null
          orden_origen_id?: string | null
          resuelto?: boolean | null
          severidad?: string | null
          vehiculo_id: string
        }
        Update: {
          categoria?: string | null
          cliente_id?: string
          concepto?: string
          costo_estimado?: number | null
          created_at?: string
          empresa_id?: string
          fecha_recordatorio?: string | null
          id?: string
          notas?: string | null
          orden_origen_id?: string | null
          resuelto?: boolean | null
          severidad?: string | null
          vehiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trabajos_diferidos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trabajos_diferidos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trabajos_diferidos_orden_origen_id_fkey"
            columns: ["orden_origen_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trabajos_diferidos_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      vales_almacen_insumos: {
        Row: {
          cantidad: number
          costo_total: number
          created_at: string
          created_by: string | null
          empresa_id: string
          id: string
          insumo_id: string
          mecanico_id: string | null
          notas: string | null
          orden_servicio_id: string | null
          pin_verificado: boolean
          sucursal_id: string | null
        }
        ComputedFields: never
        Insert: {
          cantidad: number
          costo_total?: number
          created_at?: string
          created_by?: string | null
          empresa_id: string
          id?: string
          insumo_id: string
          mecanico_id?: string | null
          notas?: string | null
          orden_servicio_id?: string | null
          pin_verificado?: boolean
          sucursal_id?: string | null
        }
        Update: {
          cantidad?: number
          costo_total?: number
          created_at?: string
          created_by?: string | null
          empresa_id?: string
          id?: string
          insumo_id?: string
          mecanico_id?: string | null
          notas?: string | null
          orden_servicio_id?: string | null
          pin_verificado?: boolean
          sucursal_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vales_almacen_insumos_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vales_almacen_insumos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vales_almacen_insumos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "inventario_insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vales_almacen_insumos_mecanico_id_fkey"
            columns: ["mecanico_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vales_almacen_insumos_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vales_almacen_insumos_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      vehiculos: {
        Row: {
          anio: number | null
          cliente_id: string
          color: string | null
          empresa_id: string
          id: string
          kilometraje: string | null
          kilometraje_actual: number
          marca: string
          medida_oem: string | null
          modelo: string
          placas: string | null
          presion_delantera_psi: number | null
          presion_trasera_psi: number | null
          vin: string | null
        }
        ComputedFields: never
        Insert: {
          anio?: number | null
          cliente_id: string
          color?: string | null
          empresa_id?: string
          id?: string
          kilometraje?: string | null
          kilometraje_actual?: number
          marca: string
          medida_oem?: string | null
          modelo: string
          placas?: string | null
          presion_delantera_psi?: number | null
          presion_trasera_psi?: number | null
          vin?: string | null
        }
        Update: {
          anio?: number | null
          cliente_id?: string
          color?: string | null
          empresa_id?: string
          id?: string
          kilometraje?: string | null
          kilometraje_actual?: number
          marca?: string
          medida_oem?: string | null
          modelo?: string
          placas?: string | null
          presion_delantera_psi?: number | null
          presion_trasera_psi?: number | null
          vin?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehiculos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehiculos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      inventario_llantas: {
        Row: {
          ancho: number | null
          costo_adquisicion: number | null
          empresa_id: string | null
          id: string | null
          indice_carga_velocidad: string | null
          marca: string | null
          modelo_llanta: string | null
          perfil: number | null
          precio_venta: number | null
          rin: number | null
          stock_actual: number | null
          stock_minimo: number | null
          tipo_terreno: string | null
        }
        ComputedFields: never
        Insert: {
          ancho?: number | null
          costo_adquisicion?: never
          empresa_id?: string | null
          id?: string | null
          indice_carga_velocidad?: string | null
          marca?: string | null
          modelo_llanta?: string | null
          perfil?: number | null
          precio_venta?: number | null
          rin?: number | null
          stock_actual?: number | null
          stock_minimo?: number | null
          tipo_terreno?: string | null
        }
        Update: {
          ancho?: number | null
          costo_adquisicion?: never
          empresa_id?: string | null
          id?: string | null
          indice_carga_velocidad?: string | null
          marca?: string | null
          modelo_llanta?: string | null
          perfil?: number | null
          precio_venta?: number | null
          rin?: number | null
          stock_actual?: number | null
          stock_minimo?: number | null
          tipo_terreno?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventario_llantas_base_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      crear_empresa_y_perfil: {
        Args: { p_nombre_empresa: string; p_nombre_usuario: string }
        Returns: undefined
      }
      fn_abrir_turno_caja: {
        Args: {
          p_empresa_id: string
          p_monto_fondo1: number
          p_monto_fondo2: number
          p_sucursal_id: string
          p_usuario_id: string
        }
        Returns: Json
      }
      fn_actualizar_estatus_usuario_tenant: {
        Args: { p_activo: boolean; p_user_id: string }
        Returns: Json
      }
      fn_actualizar_orden_concurrente: {
        Args: {
          p_expected_version: number
          p_orden_id: string
          p_payload: Json
        }
        Returns: Json
      }
      fn_ajustar_stock_llanta: {
        Args: {
          p_cantidad_delta: number
          p_llanta_id: string
          p_permitir_negativo?: boolean
        }
        Returns: Json
      }
      fn_asegurar_cliente_publico_general: {
        Args: { p_empresa_id: string }
        Returns: string
      }
      fn_cancelar_compra_proveedor: {
        Args: { p_compra_id: string; p_motivo?: string }
        Returns: Json
      }
      fn_cerrar_turno_caja: {
        Args: {
          p_declarado_f1: number
          p_declarado_f2: number
          p_denominaciones_f1: Json
          p_denominaciones_f2: Json
          p_justificacion: string
          p_monto_fondo_siguiente: number
          p_monto_remesa: number
          p_turno_id: string
          p_usuario_cierre_id: string
        }
        Returns: Json
      }
      fn_crear_usuario_tenant: {
        Args: {
          p_email: string
          p_empresa_id: string
          p_nombre: string
          p_password: string
          p_puesto?: string
          p_rol: string
          p_sucursal_id: string
          p_telefono?: string
        }
        Returns: Json
      }
      fn_descontar_stock_orden: { Args: { p_items: Json }; Returns: Json }
      fn_despachar_vale_insumo: {
        Args: {
          p_agregar_a_orden?: boolean
          p_cantidad: number
          p_insumo_id: string
          p_mecanico_id?: string
          p_notas?: string
          p_orden_servicio_id?: string
          p_pin_verificado?: boolean
        }
        Returns: Json
      }
      fn_get_public_tenant_branding: {
        Args: { p_domain?: string; p_subdomain?: string }
        Returns: {
          color_primario: string
          color_sidebar: string
          eslogan: string
          id: string
          isotipo_url: string
          logo_url: string
          logo_url_dark: string
          nombre_comercial: string
          sitio_web: string
          subdominio: string
        }[]
      }
      fn_hq_get_tenants_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          empresa_id: string
          errores_p1_24h: number
          ordenes_7d: number
          ordenes_count: number
          perfiles_count: number
          sucursales_count: number
          turnos_abiertos_24h: number
          ultima_actividad_at: string
          ultimo_corte_z_at: string
          vehiculos_count: number
        }[]
      }
      fn_hq_limpiar_datos_tenant: {
        Args: { p_empresa_id: string }
        Returns: Json
      }
      fn_hq_provision_tenant: {
        Args: {
          p_ambiente?: string
          p_business_profile?: string
          p_caja_mode?: string
          p_email_contacto?: string
          p_nombre_comercial: string
          p_plan?: string
          p_subdominio: string
          p_telefono?: string
        }
        Returns: Json
      }
      fn_obtener_usuarios_tenant: {
        Args: { p_empresa_id: string }
        Returns: {
          activo: boolean
          created_at: string
          email: string
          empresa_id: string
          id: string
          last_sign_in_at: string
          nombre: string
          rol: string
          sucursal_id: string
          telefono: string
        }[]
      }
      fn_registrar_abono_multi_ticket: {
        Args: {
          p_caja_fondo_id?: string
          p_caja_turno_id?: string
          p_comprobante_url?: string
          p_empresa_id: string
          p_items?: Json
          p_metodo_pago: string
          p_monto_general_adicional?: number
          p_proveedor_id: string
          p_referencia?: string
          p_sucursal_id?: string
        }
        Returns: Json
      }
      fn_registrar_movimiento_caja:
        | {
            Args: {
              p_concepto: string
              p_idempotency_key?: string
              p_metodo?: string
              p_monto: number
              p_responsable?: string
              p_sucursal_id?: string
              p_tipo: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_caja_fondo_id?: string
              p_caja_turno_id?: string
              p_concepto: string
              p_idempotency_key?: string
              p_metodo?: string
              p_monto: number
              p_responsable?: string
              p_sucursal_id?: string
              p_tipo: string
            }
            Returns: Json
          }
      fn_registrar_pagos_orden_multi: {
        Args: { p_orden_id: string; p_pagos: Json; p_sucursal_id?: string }
        Returns: Json
      }
      fn_registrar_venta_multi_pago:
        | {
            Args: {
              p_cliente_id: string
              p_items: Json
              p_pagos: Json
              p_servicios_adicionales?: Json
              p_sucursal_id?: string
              p_vehiculo_id: string
              p_vendedor_id: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_cliente_id: string
              p_items: Json
              p_pagos: Json
              p_servicios_adicionales?: Json
              p_sucursal_id: string
              p_vehiculo_id: string
              p_vendedor_id: string
            }
            Returns: Json
          }
      fn_reset_password_usuario_tenant: {
        Args: { p_new_password: string; p_user_id: string }
        Returns: Json
      }
      fn_resumen_corte_diario_auditoria: {
        Args: { p_turno_id: string }
        Returns: Json
      }
      fn_traspaso_entre_fondos: {
        Args: {
          p_concepto: string
          p_fondo_destino_id: string
          p_fondo_origen_id: string
          p_monto: number
          p_turno_id: string
          p_usuario_id: string
        }
        Returns: Json
      }
      fn_verify_inspection_purge_secret: {
        Args: { p_token: string }
        Returns: boolean
      }
      is_superadmin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_tenant_admin: { Args: { p_empresa_id: string }; Returns: boolean }
      jsonb_diff: {
        Args: { ignored_keys?: string[]; new_rec: Json; old_rec: Json }
        Returns: Json
      }
      log_custom_audit: {
        Args: {
          p_action: string
          p_details?: Json
          p_entity_id: string
          p_entity_type: string
          p_motivo?: string
          p_severity?: string
          p_summary: string
        }
        Returns: string
      }
      obtener_orden_portal_publico: {
        Args: { p_orden_id: string }
        Returns: Json
      }
      procesar_aprobacion_portal_cliente: {
        Args: {
          p_llantas_diferidas: string[]
          p_nombre_firma: string
          p_orden_id: string
          p_refacciones_diferidas: string[]
          p_servicios_diferidos: string[]
        }
        Returns: Json
      }
      user_empresa_id: { Args: Record<PropertyKey, never>; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
