// `type` is sys.objects.type: P procedure, FN scalar function, TF table-valued function, IF inline table-valued function,
// V view, TR trigger. Only a trigger has a parent and can be disabled.
export interface SchemaModule {
  schema: string;
  name: string;
  type: string;
  quotedIdentifier: boolean;
  ansiNulls: boolean;
  definition: string;
  disabled: boolean;
  parentSchema: string | null;
  parentName: string | null;
}
