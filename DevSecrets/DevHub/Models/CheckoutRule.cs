namespace DevSecrets.DevHub.Models;

// What a named checkout must be to be built as a repo: on this branch, inside one of these folders, and of the same
// repository as the repo's mapped checkout.
public sealed record CheckoutRule(string Branch, IReadOnlyList<string> Roots, string Repo, string MappedCheckout);
