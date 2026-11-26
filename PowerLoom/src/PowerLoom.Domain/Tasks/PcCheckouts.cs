namespace PowerLoom.Domain.Tasks;

// The checkout on the person's PC a task names, stored as `data.pcCheckout`: a main checkout or a git worktree, which Better Review
// and Autotest read read-only when their agent's Config ticks "Read PC checkouts". Only a folder inside the PC's repos folder
// (Chat__ReposRoot) is taken, so a task can't point the runner at any other folder of the PC.
public static class PcCheckouts
{
    public const string Key = "pcCheckout";

    public static string? Of(string? path) => string.IsNullOrWhiteSpace(path) ? null : path.Trim();

    public static string? ProblemOf(string? path, string reposRoot)
    {
        var checkout = Of(path);

        if (checkout is null)
        {
            return null;
        }

        return ShapeProblem(checkout) ?? RootProblem(checkout, reposRoot);
    }

    private static string? ShapeProblem(string checkout)
    {
        var isAbsolute = checkout.StartsWith('/') || HasDriveRoot(checkout);
        var climbsUp = Normalized(checkout).Split('/').Contains("..");

        return isAbsolute && !climbsUp ? null : $"PC checkout {checkout} isn't a full path without \"..\": give the checkout's folder, e.g. D:\\Projects\\Repo.";
    }

    private static string? RootProblem(string checkout, string reposRoot)
    {
        var root = Normalized(reposRoot);

        if (root.Length == 0)
        {
            return null;
        }

        var isInside = Normalized(checkout).StartsWith(root + "/", StringComparison.OrdinalIgnoreCase);

        return isInside ? null : $"{checkout} is outside the repos folder {reposRoot}: PowerLoom reads checkouts only there.";
    }

    private static bool HasDriveRoot(string path) => path.Length >= 3 && char.IsAsciiLetter(path[0]) && path[1] == ':' && path[2] is '\\' or '/';

    private static string Normalized(string path) => path.Trim().Replace('\\', '/').TrimEnd('/');
}
