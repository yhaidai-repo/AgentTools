using System.Text.Json;

namespace PowerLoom.MailIntegration.Client;

// GET calls to a mail API (Gmail, Graph) with the mailbox's access token, answered as JSON or bytes. A refused call becomes a
// MailRequestException. Every body is read through a byte cap (ResponseHeadersRead skips the client's own buffer limit), and a response
// that announces more is not read at all.
public sealed class MailApi(IHttpClientFactory httpClients, Func<CancellationToken, Task<string>> accessToken, string service, long maxJsonBytes = 64L * 1024 * 1024)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // `pageSize`: Graph's Prefer: odata.maxpagesize, so a paged answer has no more items than the caller has room for.
    public async Task<T> GetJsonAsync<T>(string url, CancellationToken cancellation, int? pageSize = null)
    {
        var bytes = await GetBytesAsync(url, maxJsonBytes, cancellation, pageSize);

        return JsonSerializer.Deserialize<T>(bytes, Json) ?? throw new MailRequestException(502, $"{service} returned an empty answer.");
    }

    public async Task<byte[]> GetBytesAsync(string url, long maxBytes, CancellationToken cancellation, int? pageSize = null)
    {
        using var http = httpClients.CreateClient(MailIntegrationSetup.HttpClientName);
        using var response = await SendAsync(http, url, cancellation, pageSize);

        if (response.Content.Headers.ContentLength > maxBytes)
            throw new MailRequestException(413, $"The answer is larger than the {maxBytes / 1024 / 1024} MB cap.");

        await using var body = await response.Content.ReadAsStreamAsync(cancellation);

        return await ReadCappedAsync(body, maxBytes, cancellation);
    }

    private async Task<HttpResponseMessage> SendAsync(HttpClient http, string url, CancellationToken cancellation, int? pageSize)
    {
        using var request = MailHttp.Get(url, await accessToken(cancellation), pageSize);
        var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellation);

        if (response.IsSuccessStatusCode)
            return response;

        using (response)
        {
            await MailHttp.EnsureSuccessAsync(response, service, cancellation);
        }

        return response;
    }

    private static async Task<byte[]> ReadCappedAsync(Stream body, long maxBytes, CancellationToken cancellation)
    {
        using var content = new MemoryStream();
        var buffer = new byte[81920];
        int read;

        while ((read = await body.ReadAsync(buffer, cancellation)) > 0)
        {
            content.Write(buffer, 0, read);

            if (content.Length > maxBytes)
                throw new MailRequestException(413, $"The answer is larger than the {maxBytes / 1024 / 1024} MB cap.");
        }

        return content.ToArray();
    }
}
