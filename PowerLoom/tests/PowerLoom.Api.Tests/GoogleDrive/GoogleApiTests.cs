using System.Net;
using System.Text;
using PowerLoom.GoogleDriveIntegration.Client;
using PowerLoom.Features.GoogleAccount.Models;
using PowerLoom.GoogleDriveIntegration.Client.Models;

namespace PowerLoom.Api.Tests.GoogleDrive;

// Google's own answers: the token endpoint in snake_case, the Drive API in camelCase (a folder was read as a file when
// mimeType went through the token's naming).
public sealed class GoogleApiTests
{
    private static readonly GoogleClient Client = new("client-1", "secret-1");

    private const string Tokens = """{"access_token":"ya29.a0Af","expires_in":3599,"scope":"https://www.googleapis.com/auth/drive.readonly","token_type":"Bearer"}""";

    [Fact]
    public async Task A_folder_is_read_as_a_folder_from_drives_camel_case_answer()
    {
        var handler = new ScriptedGoogle(request => request.RequestUri!.Host == "oauth2.googleapis.com"
            ? ScriptedGoogle.Json(Tokens)
            : ScriptedGoogle.Json("""{"id":"1dWN4x3F6s5Dc2rWuWl1WnOtUQOlSMu6Z","name":"TorchIT","mimeType":"application/vnd.google-apps.folder"}"""));

        var item = await Api(handler).GetItemAsync(Client, "refresh-1", "1dWN4x3F6s5Dc2rWuWl1WnOtUQOlSMu6Z", CancellationToken.None);

        Assert.Equal(new DriveItem("1dWN4x3F6s5Dc2rWuWl1WnOtUQOlSMu6Z", "TorchIT", true), item);
        Assert.Equal("Bearer ya29.a0Af", handler.Requests[1].Headers.Authorization!.ToString());
    }

    [Fact]
    public async Task A_file_stays_a_file_and_an_unknown_id_is_none()
    {
        var file = new ScriptedGoogle(request => request.RequestUri!.Host == "oauth2.googleapis.com"
            ? ScriptedGoogle.Json(Tokens)
            : ScriptedGoogle.Json("""{"id":"1FileFileFile","name":"notes.pdf","mimeType":"application/pdf"}"""));
        var missing = new ScriptedGoogle(request => request.RequestUri!.Host == "oauth2.googleapis.com"
            ? ScriptedGoogle.Json(Tokens)
            : new HttpResponseMessage(HttpStatusCode.NotFound));

        var item = await Api(file).GetItemAsync(Client, "refresh-1", "1FileFileFile", CancellationToken.None);
        var none = await Api(missing).GetItemAsync(Client, "refresh-1", "1MissingMissing", CancellationToken.None);

        Assert.Equal(new DriveItem("1FileFileFile", "notes.pdf", false), item);
        Assert.Null(none);
    }

    [Fact]
    public async Task A_sign_in_reads_the_refresh_token_and_the_email_from_the_snake_case_answer()
    {
        var idToken = $"e30.{Convert.ToBase64String(Encoding.UTF8.GetBytes("""{"email":"sam@example.com"}""")).TrimEnd('=').Replace('+', '-').Replace('/', '_')}.sig";
        var handler = new ScriptedGoogle(_ => ScriptedGoogle.Json($$"""{"access_token":"ya29.a0Af","expires_in":3599,"refresh_token":"1//refresh","id_token":"{{idToken}}","scope":"openid https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/calendar.app.created","token_type":"Bearer"}"""));

        var signIn = await Api(handler).SignInAsync(Client, "code", "verifier", "http://127.0.0.1:3100/settings/google-drive/callback", CancellationToken.None);

        Assert.Equal(("1//refresh", "sam@example.com"), (signIn.RefreshToken, signIn.Account));
        Assert.Equal(["openid", "https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/calendar.app.created"], signIn.GrantedScopes);
    }

    private static GoogleApi Api(ScriptedGoogle google)
    {
        var http = new GoogleHttp(google);

        return new GoogleApi(http, new GoogleTokens(http, TimeProvider.System));
    }
}
