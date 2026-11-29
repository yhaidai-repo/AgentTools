using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using PowerLoom.Features.GoogleAccount.Models;
using PowerLoom.GoogleDriveIntegration.Client.Models;
using PowerLoom.Infrastructure.Google;
using PowerLoom.Infrastructure.OAuth;

namespace PowerLoom.GoogleDriveIntegration.Client;

public sealed class GoogleApi(GoogleHttp google, GoogleTokens tokens) : IGoogleApi
{
    private const string FilesUrl = "https://www.googleapis.com/drive/v3/files";
    private const string FolderType = "application/vnd.google-apps.folder";

    // The Drive API answers in camelCase (mimeType), unlike the token endpoint.
    private static readonly JsonSerializerOptions DriveJson = new(JsonSerializerDefaults.Web);

    public async Task<GoogleSignIn> SignInAsync(GoogleClient client, string code, string codeVerifier, string redirectUri, CancellationToken cancellation)
    {
        var answer = await tokens.ExchangeAsync(client, new() { ["grant_type"] = "authorization_code", ["code"] = code, ["code_verifier"] = codeVerifier, ["redirect_uri"] = redirectUri }, cancellation);

        if (string.IsNullOrEmpty(answer.RefreshToken))
            throw new GoogleRequestException(400, "Google gave no refresh token: remove PowerLoom's access at myaccount.google.com/permissions, then sign in again.");

        return new GoogleSignIn(answer.RefreshToken, EmailOf(answer.IdToken), ScopesOf(answer.Scope));
    }

    public async Task<DriveItem?> GetItemAsync(GoogleClient client, string refreshToken, string id, CancellationToken cancellation)
    {
        var accessToken = await tokens.AccessTokenAsync(client, refreshToken, cancellation);
        using var request = new HttpRequestMessage(HttpMethod.Get, $"{FilesUrl}/{Uri.EscapeDataString(id)}?fields=id,name,mimeType&supportsAllDrives=true");

        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        using var response = await google.SendAsync(request, cancellation);

        if (response.StatusCode == HttpStatusCode.NotFound)
            return null;

        var file = await GoogleHttp.ReadAsync<FileDto>(response, DriveJson, cancellation);

        return new DriveItem(file.Id, file.Name, file.MimeType == FolderType);
    }

    // The account's email from the sign-in's ID token (scope `email`); read only for the page, so not verified here.
    private static string EmailOf(string? idToken) => IdTokenClaims.Claim(idToken, "email") ?? "";

    private static string[] ScopesOf(string? scope) => (scope ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries);

    private sealed record FileDto(string Id, string Name, string MimeType);
}
