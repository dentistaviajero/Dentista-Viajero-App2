-- Base escolar para instalaciones que aún no tienen las tablas escolares.
CREATE TABLE IF NOT EXISTS dv2_school_groups (
 id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES dv2_schools(id), grado TEXT NOT NULL, grupo TEXT NOT NULL DEFAULT '', maestro TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS dv2_school_students (
 id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES dv2_school_groups(id), patient_id TEXT REFERENCES dv2_patients(id),
 nombre TEXT NOT NULL, edad INTEGER NOT NULL, sexo TEXT NOT NULL, caries INTEGER NOT NULL, hallazgos TEXT NOT NULL DEFAULT '[]', otro TEXT NOT NULL DEFAULT '',
 updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE dv2_schools ADD COLUMN municipio TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_schools ADD COLUMN zona TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_schools ADD COLUMN nivel TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_schools ADD COLUMN sostenimiento TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_schools ADD COLUMN archivado INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dv2_school_groups ADD COLUMN archivado INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dv2_school_students ADD COLUMN archivado INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dv2_school_students ADD COLUMN fecha_evaluacion TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_school_students ADD COLUMN clave_alumno TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_school_students ADD COLUMN observaciones TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_school_students ADD COLUMN recomendaciones TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_school_students ADD COLUMN adaptaciones TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_school_students ADD COLUMN caries_resueltas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dv2_school_students ADD COLUMN hallazgos_resueltos TEXT NOT NULL DEFAULT '[]';
ALTER TABLE dv2_school_students ADD COLUMN seguimiento TEXT NOT NULL DEFAULT '';
ALTER TABLE dv2_school_students ADD COLUMN ciclo TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS dv2_school_groups_by_school ON dv2_school_groups(school_id);
CREATE INDEX IF NOT EXISTS dv2_school_students_by_group ON dv2_school_students(group_id);
