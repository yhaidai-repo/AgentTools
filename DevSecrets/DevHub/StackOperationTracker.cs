using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub;

// The one operation DevHub runs on a project's stack at a time, and the tail of its output.
public sealed class StackOperationTracker
{
    private const int MaxOutputLines = 200;

    private readonly Lock _gate = new();
    private readonly Queue<string> _output = new();
    private StackOperation _operation = StackOperation.Idle;

    public StackOperation Current
    {
        get
        {
            lock (_gate)
            {
                return _operation;
            }
        }
    }

    public IReadOnlyList<string> Output
    {
        get
        {
            lock (_gate)
            {
                return _output.ToArray();
            }
        }
    }

    // The operation a DevHub before this one left behind.
    public void Restore(StackOperation operation)
    {
        lock (_gate)
        {
            _operation = operation;
        }
    }

    // A new start, or an owner's restart. `replaced` is the operation it takes over from.
    public bool TryBegin(StackOperation operation, out StackOperation replaced)
    {
        lock (_gate)
        {
            replaced = _operation;

            if (IsBusyLocked())
                return false;

            _output.Clear();
            _operation = operation;

            return true;
        }
    }

    // An operation on one service of a settled stack: owner and time limit stay.
    public bool TryBeginUpdate(out StackOperation before)
    {
        lock (_gate)
        {
            before = _operation;

            if (IsBusyLocked())
                return false;

            _output.Clear();
            _operation = _operation with { Phase = StackPhase.Starting, ExitCode = null };

            return true;
        }
    }

    public void AppendOutput(string line)
    {
        lock (_gate)
        {
            _output.Enqueue(line);
            TrimOutput();
        }
    }

    public void CompleteStart(int exitCode)
    {
        lock (_gate)
        {
            // A stop that began meanwhile owns the phase now.
            if (_operation.Phase != StackPhase.Starting)
                return;

            var phase = exitCode == 0 ? StackPhase.Ready : StackPhase.Failed;
            _operation = _operation with { Phase = phase, ExitCode = exitCode };
        }
    }

    // Ends an operation with the stack as `settled` describes it, unless a stop began meanwhile.
    public void Settle(StackOperation settled)
    {
        lock (_gate)
        {
            if (_operation.Phase == StackPhase.Starting)
                _operation = settled;
        }
    }

    public void BeginStop()
    {
        lock (_gate)
        {
            _output.Clear();
            _operation = _operation with { Phase = StackPhase.Stopping };
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            _operation = StackOperation.Idle;
        }
    }

    public bool IsExpired(DateTimeOffset now)
    {
        lock (_gate)
        {
            return _operation.Phase is StackPhase.Starting or StackPhase.Ready or StackPhase.Failed
                && _operation.ExpiresAt <= now;
        }
    }

    // A stack nobody claimed (started by hand, or before DevHub restarted) may be stopped by anyone.
    public bool IsStoppableBy(string? owner)
    {
        lock (_gate)
        {
            return owner is null || _operation.Owner is null || _operation.Owner == owner;
        }
    }

    public bool HasOperation()
    {
        lock (_gate)
        {
            return _operation.Phase != StackPhase.Idle;
        }
    }

    public bool IsBusy()
    {
        lock (_gate)
        {
            return IsBusyLocked();
        }
    }

    private bool IsBusyLocked() => _operation.Phase is StackPhase.Starting or StackPhase.Stopping;

    private void TrimOutput()
    {
        while (_output.Count > MaxOutputLines)
            _output.Dequeue();
    }
}
