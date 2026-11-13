using System.Text.Json;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace PowerLoom.Infrastructure.OpenApi;

// A dictionary of JSON values (an item's answers, {fieldId: value}) is an object of any values. The document leaves the values out,
// which a generated client reads as an object that holds nothing.
public static class OpenValueSchemas
{
    public static OpenApiOptions AddOpenValueDictionaries(this OpenApiOptions options)
    {
        return options.AddSchemaTransformer((schema, context, _) =>
        {
            if (context.JsonTypeInfo.Type == typeof(Dictionary<string, JsonElement>))
                schema.AdditionalProperties = new OpenApiSchema();

            return Task.CompletedTask;
        });
    }
}
