namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of <c>notify</c>.</summary>
public sealed record Notification(NotifyLevel Level, string Message);
