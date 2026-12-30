namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of <c>context</c>: what the Next, Previous and Toggle Editor Highlight commands show.</summary>
public sealed record WalkthroughContext(bool CanNext, bool CanPrevious, bool IsEditorShown);
