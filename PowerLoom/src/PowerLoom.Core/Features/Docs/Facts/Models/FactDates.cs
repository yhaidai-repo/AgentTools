namespace PowerLoom.Features.Docs.Facts.Models;

// The two dates a fact change carries, from one clock reading: the day it happens and the day the fact is re-checked after.
public sealed record FactDates(DateOnly Today, DateOnly RecheckAfter);
