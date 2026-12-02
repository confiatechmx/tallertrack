export interface DeleteBlockerItem {
  key: string;
  label: string;
  detail: string;
  count?: number;
}

export interface DeleteCheckResult {
  canDelete: boolean;
  blockers: DeleteBlockerItem[];
  warnings?: string[];
  error?: string | null;
}

export interface DeleteExecutionResult {
  success: boolean;
  blockers?: DeleteBlockerItem[];
  error: string | null;
}
