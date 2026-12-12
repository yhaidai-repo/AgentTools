namespace PowerLoom.Infrastructure.ChatLaunch.Models;

public sealed record CachedFile<T>(DateTime LastWriteUtc, T? Value) where T : class;
