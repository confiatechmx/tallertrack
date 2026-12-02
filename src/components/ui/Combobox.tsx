"use client";

import React from "react";
import { CustomSelect, CustomSelectProps } from "./Select";

export interface ComboboxProps<T extends string | number = string>
  extends Omit<CustomSelectProps<T>, "searchable"> {
  searchable?: boolean;
}

/**
 * Selector buscable con identidad TallerTrack (portal anti-clipping, búsqueda insensible a acentos y navegación por teclado).
 */
export function Combobox<T extends string | number = string>({
  searchable = true,
  searchPlaceholder = "Escribe para buscar...",
  ...props
}: ComboboxProps<T>) {
  return (
    <CustomSelect<T>
      {...props}
      searchable={searchable}
      searchPlaceholder={searchPlaceholder}
    />
  );
}
