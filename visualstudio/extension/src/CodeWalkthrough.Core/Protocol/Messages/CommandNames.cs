namespace CodeWalkthrough.Core.Protocol;

/// <summary>The <c>CommandName</c> values the <c>command</c> notification carries.</summary>
public static class CommandNames {
  public const string NEXT = "next";
  public const string PREVIOUS = "previous";
  public const string CANCEL = "cancel";
  public const string RESET = "reset";
  public const string NARRATE = "narrate";
  public const string SHOW_STEP = "showStep";
  public const string TOGGLE_EDITOR = "toggleEditor";
  public const string REFRESH_AGENTS = "refreshAgents";
  public const string CLEAR_RECENTS = "clearRecents";
}
