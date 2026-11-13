using System.Text.RegularExpressions;

namespace DevHub.AppHost.Models;

// A map.json setting that calls another resource ("@orders.url"): the resource and the named value it reads ("orders-url").
internal sealed partial record Call(string Service, string ValueName)
{
    public static Call? Parse(string raw)
    {
        var match = CallPattern().Match(raw);

        return match.Success
            ? new Call(match.Groups["service"].Value, $"{match.Groups["service"].Value}-{match.Groups["part"].Value}{match.Groups["instance"].Value}")
            : null;
    }

    [GeneratedRegex("^@(?<service>[a-z0-9-]+)\\.(?<part>url|key|user|connection)(?<instance>-[0-9]+)?$")]
    private static partial Regex CallPattern();
}
