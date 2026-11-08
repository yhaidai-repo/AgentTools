import { USER_TABLE_FILTER } from "./userTableFilter";

// What the schema scripts read about a database. Each query ends in ORDER BY, so a caller that pages through the rows
// gets a stable order. Row positions are the contract with buildSchemaCatalog.

export const SCHEMA_NAMES_SQL = `SELECT s.name
FROM sys.schemas s
WHERE s.name NOT IN ('dbo', 'guest', 'sys', 'INFORMATION_SCHEMA')
  AND EXISTS (SELECT 1 FROM sys.objects o WHERE o.schema_id = s.schema_id AND o.is_ms_shipped = 0)
ORDER BY s.name`;

export const TABLE_DEFINITIONS_SQL = `SELECT s.name, t.name, t.is_memory_optimized, t.temporal_type
FROM sys.tables t
JOIN sys.schemas s ON s.schema_id = t.schema_id
WHERE ${USER_TABLE_FILTER}
ORDER BY s.name, t.name`;

export const COLUMN_DEFINITIONS_SQL = `SELECT s.name, t.name, c.name, ty.name, ty.is_user_defined, bt.name, c.max_length, c.precision, c.scale, c.is_nullable,
  c.is_identity, CONVERT(varchar(40), ic.seed_value), CONVERT(varchar(40), ic.increment_value),
  c.is_computed, cc.definition, cc.is_persisted,
  CASE WHEN c.collation_name = CONVERT(sysname, DATABASEPROPERTYEX(DB_NAME(), 'Collation')) THEN NULL ELSE c.collation_name END,
  dc.name, dc.definition
FROM sys.columns c
JOIN sys.tables t ON t.object_id = c.object_id
JOIN sys.schemas s ON s.schema_id = t.schema_id
JOIN sys.types ty ON ty.user_type_id = c.user_type_id
LEFT JOIN sys.types bt ON bt.user_type_id = c.system_type_id
LEFT JOIN sys.identity_columns ic ON ic.object_id = c.object_id AND ic.column_id = c.column_id
LEFT JOIN sys.computed_columns cc ON cc.object_id = c.object_id AND cc.column_id = c.column_id
LEFT JOIN sys.default_constraints dc ON dc.object_id = c.default_object_id
WHERE ${USER_TABLE_FILTER}
ORDER BY s.name, t.name, c.column_id`;

export const INDEX_DEFINITIONS_SQL = `SELECT s.name, t.name, i.name, i.type, i.is_unique, i.is_primary_key, i.is_unique_constraint, i.is_disabled,
  i.filter_definition, ds.type, c.name, ic.key_ordinal, ic.is_descending_key, ic.is_included_column
FROM sys.indexes i
JOIN sys.tables t ON t.object_id = i.object_id
JOIN sys.schemas s ON s.schema_id = t.schema_id
LEFT JOIN sys.data_spaces ds ON ds.data_space_id = i.data_space_id
LEFT JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
LEFT JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
WHERE ${USER_TABLE_FILTER} AND i.type > 0 AND i.is_hypothetical = 0
ORDER BY s.name, t.name, i.index_id, ic.is_included_column, ic.key_ordinal, ic.index_column_id`;

export const FOREIGN_KEY_DEFINITIONS_SQL = `SELECT fk.object_id, fk.name, s.name, t.name, pc.name, rs.name, rt.name, rc.name,
  fk.delete_referential_action, fk.update_referential_action, fk.is_disabled
FROM sys.foreign_keys fk
JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
JOIN sys.tables t ON t.object_id = fk.parent_object_id
JOIN sys.schemas s ON s.schema_id = t.schema_id
JOIN sys.columns pc ON pc.object_id = fkc.parent_object_id AND pc.column_id = fkc.parent_column_id
JOIN sys.tables rt ON rt.object_id = fk.referenced_object_id
JOIN sys.schemas rs ON rs.schema_id = rt.schema_id
JOIN sys.columns rc ON rc.object_id = fkc.referenced_object_id AND rc.column_id = fkc.referenced_column_id
WHERE ${USER_TABLE_FILTER}
ORDER BY fk.object_id, fkc.constraint_column_id`;

export const CHECK_DEFINITIONS_SQL = `SELECT s.name, t.name, ck.name, ck.definition, ck.is_disabled
FROM sys.check_constraints ck
JOIN sys.tables t ON t.object_id = ck.parent_object_id
JOIN sys.schemas s ON s.schema_id = t.schema_id
WHERE ${USER_TABLE_FILTER}
ORDER BY s.name, t.name, ck.name`;

// object_id order is creation order, so a view or function created on top of another comes after it. A trigger's
// parent is the table (or view) it fires on; definition is NULL for an encrypted module.
export const MODULE_DEFINITIONS_SQL = `SELECT s.name, o.name, o.type, m.uses_quoted_identifier, m.uses_ansi_nulls, m.definition,
  COALESCE(tr.is_disabled, 0), ps.name, po.name
FROM sys.sql_modules m
JOIN sys.objects o ON o.object_id = m.object_id
JOIN sys.schemas s ON s.schema_id = o.schema_id
LEFT JOIN sys.triggers tr ON tr.object_id = o.object_id
LEFT JOIN sys.objects po ON po.object_id = tr.parent_id
LEFT JOIN sys.schemas ps ON ps.schema_id = po.schema_id
WHERE o.is_ms_shipped = 0
  AND o.type IN ('P', 'FN', 'IF', 'TF', 'V', 'TR')
  AND NOT (s.name = 'dbo' AND (o.name = 'fn_diagramobjects' OR o.name LIKE 'sp[_]%diagram%'))
ORDER BY o.object_id`;

export const UNSUPPORTED_OBJECTS_SQL = `SELECT 'full-text catalog', c.name
FROM sys.fulltext_catalogs c
UNION ALL
SELECT 'full-text index', s.name + '.' + o.name
FROM sys.fulltext_indexes fi
JOIN sys.objects o ON o.object_id = fi.object_id
JOIN sys.schemas s ON s.schema_id = o.schema_id
UNION ALL
SELECT 'user-defined type', s.name + '.' + ty.name
FROM sys.types ty
JOIN sys.schemas s ON s.schema_id = ty.schema_id
WHERE ty.is_user_defined = 1
UNION ALL
SELECT 'partition scheme', ps.name
FROM sys.partition_schemes ps
UNION ALL
SELECT 'CLR assembly', a.name
FROM sys.assemblies a
WHERE a.is_user_defined = 1
UNION ALL
SELECT 'database trigger', tr.name
FROM sys.triggers tr
WHERE tr.parent_class = 0 AND tr.is_ms_shipped = 0
UNION ALL
SELECT LOWER(REPLACE(o.type_desc, '_', ' ')), s.name + '.' + o.name
FROM sys.objects o
JOIN sys.schemas s ON s.schema_id = o.schema_id
WHERE o.is_ms_shipped = 0 AND o.type IN ('SN', 'SO', 'SQ', 'PC', 'FS', 'FT', 'AF', 'TA', 'X', 'RF', 'R')
ORDER BY 1, 2`;
