import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");

function readAllMigrations(): Array<{ file: string; sql: string }> {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((file) => ({
      file,
      sql: fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"),
    }));
}

describe("Auditoría Automatizada de Aislamiento RLS Multi-Tenant (CI)", () => {
  const migrations = readAllMigrations();
  const combinedSql = migrations.map((m) => `-- ${m.file}\n${m.sql}`).join("\n\n");

  it("existen migraciones SQL versionadas en supabase/migrations", () => {
    expect(migrations.length).toBeGreaterThan(0);
  });

  it("todas las tablas creadas en public.* tienen ENABLE ROW LEVEL SECURITY", () => {
    const createTableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-zA-Z0-9_]+)/gi;
    const createdTables = new Set<string>();
    let match: RegExpExecArray | null;

    while ((match = createTableRegex.exec(combinedSql)) !== null) {
      const tableName = match[1].toLowerCase();
      if (!tableName.startsWith("pg_")) {
        createdTables.add(tableName);
      }
    }

    expect(createdTables.size).toBeGreaterThan(0);

    const missingRls: string[] = [];
    for (const table of createdTables) {
      const rlsRegex = new RegExp(
        `ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+|ONLY\\s+)?(?:public\\.)?${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
        "i"
      );
      if (!rlsRegex.test(combinedSql)) {
        missingRls.push(table);
      }
    }

    expect(missingRls).toEqual([]);
  });

  it("tablas críticas de tesorería, operación y HQ tienen políticas explícitas", () => {
    const criticalTables = [
      "caja_fondos",
      "caja_turnos",
      "caja_arqueos_denominaciones",
      "caja_traspasos_fondos",
      "cuentas_bancarias",
      "hq_telemetry_events",
    ];

    for (const table of criticalTables) {
      const policyRegex = new RegExp(
        `CREATE\\s+POLICY\\s+[^\\n]+\\s+ON\\s+(?:public\\.)?${table}\\b`,
        "i"
      );
      expect(policyRegex.test(combinedSql)).toBe(true);
    }
  });

  it("hq_telemetry_events restringe SELECT/UPDATE exclusivamente a SuperAdmin", () => {
    const hqMigration = migrations.find((m) =>
      m.file.includes("create_hq_telemetry_events")
    );
    expect(hqMigration).toBeDefined();
    expect(hqMigration?.sql).toMatch(/ENABLE ROW LEVEL SECURITY/i);
    expect(hqMigration?.sql).toMatch(/UPPER\(p\.rol\)\s*=\s*'SUPERADMIN'/i);
  });

  it("bloquea regresiones USING (true) en public.empresas y hq_telemetry_events (migración P0 vigente)", () => {
    const p0Fix = migrations.find((m) =>
      m.file.includes("20261221210000_fix_p0_rls_empresas_and_omnichannel")
    );
    expect(p0Fix).toBeDefined();
    expect(p0Fix?.sql).toMatch(/DROP POLICY IF EXISTS "Usuarios pueden ver su empresa" ON public\.empresas/i);
    expect(p0Fix?.sql).toMatch(/id\s*=\s*public\.user_empresa_id\(\)\s*OR\s*public\.is_superadmin\(\)/i);
    expect(p0Fix?.sql).toMatch(/WITH CHECK\s*\(\s*public\.is_superadmin\(\)\s*\)/i);
    expect(p0Fix?.sql).toMatch(/fn_get_public_tenant_branding/i);
    expect(p0Fix?.sql).toMatch(/hq_telemetry_authenticated_insert/i);
    const sqlWithoutComments = (p0Fix?.sql || "").replace(/--.*$/gm, "");
    expect(sqlWithoutComments).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(sqlWithoutComments).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
  });
});
