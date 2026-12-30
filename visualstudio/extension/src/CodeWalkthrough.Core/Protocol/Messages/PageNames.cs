namespace CodeWalkthrough.Core.Protocol;

/// <summary>The wire spelling of <see cref="PageName"/>.</summary>
public static class PageNames {
  private const string CHAT = "chat";
  private const string STEP = "step";

  public static string ToWire(PageName page) => page == PageName.Chat ? CHAT : STEP;

  public static PageName? Parse(string? value) => value switch {
    CHAT => PageName.Chat,
    STEP => PageName.Step,
    _ => null
  };
}
