namespace PowerLoom.Features.Flows.Engine;

// The groups of nodes that can reach each other through the calls (Tarjan): a group of two or more is a cycle, or several that
// share nodes. Used by FlowLoops.
internal sealed class StronglyConnectedGroups
{
    private readonly ILookup<string, string> _next;
    private readonly Dictionary<string, int> _index = [];
    private readonly Dictionary<string, int> _low = [];
    private readonly Stack<string> _stack = new();
    private readonly HashSet<string> _onStack = [];
    private readonly List<List<string>> _groups = [];

    private StronglyConnectedGroups(ILookup<string, string> next)
    {
        _next = next;
    }

    public static List<List<string>> Of(IReadOnlyList<string> nodes, ILookup<string, string> next)
    {
        var finder = new StronglyConnectedGroups(next);

        foreach (var node in nodes)
        {
            if (!finder._index.ContainsKey(node))
            {
                finder.Visit(node);
            }
        }

        return finder._groups;
    }

    private void Visit(string node)
    {
        _index[node] = _low[node] = _index.Count;
        _stack.Push(node);
        _onStack.Add(node);

        foreach (var target in _next[node])
        {
            Follow(node, target);
        }

        if (_low[node] == _index[node])
        {
            _groups.Add(Popped(node));
        }
    }

    private void Follow(string node, string target)
    {
        if (!_index.ContainsKey(target))
        {
            Visit(target);
            _low[node] = Math.Min(_low[node], _low[target]);

            return;
        }

        if (_onStack.Contains(target))
        {
            _low[node] = Math.Min(_low[node], _index[target]);
        }
    }

    private List<string> Popped(string root)
    {
        var group = new List<string>();
        string member;

        do
        {
            member = _stack.Pop();
            _onStack.Remove(member);
            group.Add(member);
        }
        while (member != root);

        return group;
    }
}
