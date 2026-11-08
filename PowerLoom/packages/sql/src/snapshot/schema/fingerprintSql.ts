// Columns of a table, its indexes with their key columns, and the text of every procedure, function, trigger and view,
// each as one hash: nothing of a definition is kept, only whether it changed.
export const FINGERPRINT_SQL = `
SELECT 'table ' + (s.name COLLATE DATABASE_DEFAULT) + '.' + (t.name COLLATE DATABASE_DEFAULT) AS obj, CONVERT(varchar(64), HASHBYTES('SHA2_256', CAST((
  SELECT STRING_AGG(CAST((c.name COLLATE DATABASE_DEFAULT) + ':' + (ty.name COLLATE DATABASE_DEFAULT) + ':' + CAST(c.max_length AS varchar(10)) + ':' + CAST(c.precision AS varchar(5)) + ':' + CAST(c.scale AS varchar(5)) + ':' + CAST(c.is_nullable AS char(1)) + ':' + CAST(c.is_identity AS char(1)) + ':' + CAST(c.is_computed AS char(1)) AS nvarchar(max)) COLLATE DATABASE_DEFAULT, ',') WITHIN GROUP (ORDER BY c.column_id)
  FROM sys.columns c JOIN sys.types ty ON ty.user_type_id = c.user_type_id WHERE c.object_id = t.object_id) AS nvarchar(max))), 2) AS hash
FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id WHERE t.is_ms_shipped = 0
UNION ALL
SELECT 'indexes ' + (s.name COLLATE DATABASE_DEFAULT) + '.' + (t.name COLLATE DATABASE_DEFAULT), CONVERT(varchar(64), HASHBYTES('SHA2_256', CAST(ISNULL((
  SELECT STRING_AGG(CAST(x.def AS nvarchar(max)) COLLATE DATABASE_DEFAULT, ';') WITHIN GROUP (ORDER BY x.index_id)
  FROM (
    SELECT i.index_id, (i.name COLLATE DATABASE_DEFAULT) + ':' + (i.type_desc COLLATE DATABASE_DEFAULT) + ':' + CAST(i.is_unique AS char(1)) + ':' + CAST(i.is_disabled AS char(1)) + ':' + ISNULL((i.filter_definition COLLATE DATABASE_DEFAULT), '') + ':' + ISNULL((
      SELECT STRING_AGG(CAST((col.name COLLATE DATABASE_DEFAULT) + CASE WHEN ic.is_descending_key = 1 THEN ' DESC' ELSE '' END + CASE WHEN ic.is_included_column = 1 THEN ' INCLUDE' ELSE '' END AS nvarchar(max)) COLLATE DATABASE_DEFAULT, ',') WITHIN GROUP (ORDER BY ic.is_included_column, ic.key_ordinal, ic.index_column_id)
      FROM sys.index_columns ic JOIN sys.columns col ON col.object_id = ic.object_id AND col.column_id = ic.column_id WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id), '') AS def
    FROM sys.indexes i WHERE i.object_id = t.object_id AND i.type > 0) x), '') AS nvarchar(max))), 2)
FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id WHERE t.is_ms_shipped = 0
UNION ALL
SELECT 'foreign keys ' + (s.name COLLATE DATABASE_DEFAULT) + '.' + (t.name COLLATE DATABASE_DEFAULT), CONVERT(varchar(64), HASHBYTES('SHA2_256', CAST(ISNULL((
  SELECT STRING_AGG(CAST((f.name COLLATE DATABASE_DEFAULT) + ':' + (OBJECT_SCHEMA_NAME(f.referenced_object_id) COLLATE DATABASE_DEFAULT) + '.' + (OBJECT_NAME(f.referenced_object_id) COLLATE DATABASE_DEFAULT) + ':' + (f.delete_referential_action_desc COLLATE DATABASE_DEFAULT) + ':' + (f.update_referential_action_desc COLLATE DATABASE_DEFAULT) AS nvarchar(max)) COLLATE DATABASE_DEFAULT, ';') WITHIN GROUP (ORDER BY (f.name COLLATE DATABASE_DEFAULT))
  FROM sys.foreign_keys f WHERE f.parent_object_id = t.object_id), '') AS nvarchar(max))), 2)
FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id WHERE t.is_ms_shipped = 0
UNION ALL
SELECT LOWER(REPLACE((o.type_desc COLLATE DATABASE_DEFAULT), '_', ' ')) + ' ' + (s.name COLLATE DATABASE_DEFAULT) + '.' + (o.name COLLATE DATABASE_DEFAULT), CONVERT(varchar(64), HASHBYTES('SHA2_256', CAST(ISNULL(m.definition, '') AS nvarchar(max))), 2)
FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id JOIN sys.sql_modules m ON m.object_id = o.object_id WHERE o.is_ms_shipped = 0 AND o.parent_object_id = 0
UNION ALL
SELECT 'trigger ' + (OBJECT_SCHEMA_NAME(o.parent_object_id) COLLATE DATABASE_DEFAULT) + '.' + (o.name COLLATE DATABASE_DEFAULT), CONVERT(varchar(64), HASHBYTES('SHA2_256', CAST(ISNULL(m.definition, '') AS nvarchar(max))), 2)
FROM sys.objects o JOIN sys.sql_modules m ON m.object_id = o.object_id WHERE o.is_ms_shipped = 0 AND o.type = 'TR'`;
