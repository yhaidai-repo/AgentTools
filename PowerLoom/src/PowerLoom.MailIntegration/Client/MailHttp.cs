using System.Net.Http.Headers;

namespace PowerLoom.MailIntegration.Client;

// The small things the Gmail and Graph readers and the token calls share.
public static class MailHttp
{
    public static HttpRequestMessage Get(string url, string accessToken, int? pageSize = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, url);

        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        if (pageSize is not null)
            request.Headers.TryAddWithoutValidation("Prefer", $"odata.maxpagesize={pageSize}");

        return request;
    }

    public static async Task EnsureSuccessAsync(HttpResponseMessage response, string service, CancellationToken cancellation)
    {
        if (response.IsSuccessStatusCode)
            return;

        var text = await response.Content.ReadAsStringAsync(cancellation);

        throw new MailRequestException((int)response.StatusCode, $"{service} answered {(int)response.StatusCode}: {(text.Length > 300 ? text[..300] : text)}");
    }
}
