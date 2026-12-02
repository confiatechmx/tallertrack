import { useEffect, useCallback } from "react";

interface UseModalDismissOptions {
  isOpen: boolean;
  onClose: () => void;
  disabled?: boolean;
}

/**
 * Maneja cierre accesible con tecla Escape y clic fuera del contenido (backdrop),
 * respetando estados de guardado (`disabled = true`) para no interrumpir operaciones críticas.
 */
export function useModalDismiss({
  isOpen,
  onClose,
  disabled = false,
}: UseModalDismissOptions) {
  useEffect(() => {
    if (!isOpen || disabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, disabled, onClose]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (disabled) return;
      if (e.target === e.currentTarget) {
        onClose();
      }
    },
    [disabled, onClose]
  );

  return { handleBackdropClick };
}
