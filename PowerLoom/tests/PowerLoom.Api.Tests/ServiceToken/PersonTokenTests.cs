using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Infrastructure.ServiceToken;

namespace PowerLoom.Api.Tests.ServiceToken;

[Collection(PowerLoomCollection.Name)]
public sealed class PersonTokenTests(PowerLoomHost host)
{
    private const string Project = "persontoken";
    private const string MailProposalsPath = "/api/mail/replies/proposals";

    [Fact]
    public async Task A_proposal_is_closed_as_a_person_only_with_the_person_token()
    {
        var itemId = await ProposeAsync();

        var status = await CloseDryRunAsync(itemId, personToken: PowerLoomHost.PersonToken);

        Assert.Equal(HttpStatusCode.OK, status);
    }

    [Fact]
    public async Task A_caller_with_only_the_service_token_cannot_close_a_proposal_as_human()
    {
        var itemId = await ProposeAsync();

        var status = await CloseDryRunAsync(itemId, personToken: null);

        Assert.Equal(HttpStatusCode.Forbidden, status);
    }

    [Fact]
    public async Task A_wrong_person_token_cannot_close_a_proposal_as_human()
    {
        var itemId = await ProposeAsync();

        var status = await CloseDryRunAsync(itemId, personToken: "not-the-person-token");

        Assert.Equal(HttpStatusCode.Forbidden, status);
    }

    [Fact]
    public async Task A_caller_with_only_the_service_token_cannot_propose_a_mail_reply_as_human()
    {
        var status = await ProposeMailReplyAsync(personToken: null);

        Assert.Equal(HttpStatusCode.Forbidden, status);
    }

    [Fact]
    public async Task A_person_token_lets_human_propose_a_mail_reply_past_the_actor_check()
    {
        var status = await ProposeMailReplyAsync(personToken: PowerLoomHost.PersonToken);

        Assert.NotEqual(HttpStatusCode.Forbidden, status);
    }

    [Fact]
    public void Another_actor_passes_through_without_the_person_token()
    {
        var actors = ActorsWithPersonToken("secret");

        Assert.Equal("chat:codex", actors.Resolve("chat:codex", null));
        Assert.Null(actors.Resolve(null, "secret"));
    }

    [Fact]
    public void Human_counts_only_with_the_matching_person_token()
    {
        var actors = ActorsWithPersonToken("secret");

        Assert.Equal(FactProposalGuard.Person, actors.Resolve(FactProposalGuard.Person, " secret "));
        Assert.Null(actors.Resolve(FactProposalGuard.Person, "other"));
        Assert.Null(actors.Resolve(FactProposalGuard.Person, null));
    }

    [Fact]
    public void Human_is_trusted_while_no_person_token_is_configured()
    {
        var actors = ActorsWithPersonToken("");

        Assert.Equal(FactProposalGuard.Person, actors.Resolve(FactProposalGuard.Person, null));
    }

    private static PersonActors ActorsWithPersonToken(string token)
    {
        return new PersonActors(Options.Create(new ServiceTokenOptions { PersonValue = token }));
    }

    private async Task<string> ProposeAsync()
    {
        Directory.CreateDirectory(Path.Combine(host.VaultRoot, Project));

        var proposed = await host.Host.PostJson(new ProposeFactRequest(Project, $"Claim {Guid.NewGuid():N}"), $"/api/vaults/{PowerLoomHost.Vault}/fact-proposals").Receive<ProposedFact>();

        return proposed!.ItemId;
    }

    private async Task<HttpStatusCode> CloseDryRunAsync(string itemId, string? personToken)
    {
        var answers = new Dictionary<string, JsonElement> { [FactProposalItem.DecisionField] = JsonSerializer.SerializeToElement(ProposalKinds.ButtonOf(ProposalKinds.Fact)) };
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CloseRequest(null, CloseDecision.Answer, null, false, true, answers)).ToUrl($"/api/items/{itemId}/close");
            WithPersonActor(scenario, personToken);
            scenario.IgnoreStatusCode();
        });

        return (HttpStatusCode)result.Context.Response.StatusCode;
    }

    private async Task<HttpStatusCode> ProposeMailReplyAsync(string? personToken)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { taskId = "NO-SUCH-TASK", text = "Thanks" }).ToUrl(MailProposalsPath);
            WithPersonActor(scenario, personToken);
            scenario.IgnoreStatusCode();
        });

        return (HttpStatusCode)result.Context.Response.StatusCode;
    }

    private static void WithPersonActor(Scenario scenario, string? personToken)
    {
        scenario.WithRequestHeader(FactProposalGuard.ActorHeader, FactProposalGuard.Person);
        scenario.WithRequestHeader(PowerLoomHost.NoPersonTokenMarker, "1");

        if (personToken is not null)
        {
            scenario.WithRequestHeader(PersonActors.TokenHeader, personToken);
        }
    }
}
