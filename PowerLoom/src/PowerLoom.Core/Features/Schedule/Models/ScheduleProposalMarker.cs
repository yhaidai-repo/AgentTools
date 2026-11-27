namespace PowerLoom.Features.Schedule.Models;

// What a proposal's item keeps (`data.workScheduleProposal`): the save to send when the user applies it.
public sealed record ScheduleProposalMarker(SaveScheduleRequest Request, ScheduleDiffSummary Summary);
