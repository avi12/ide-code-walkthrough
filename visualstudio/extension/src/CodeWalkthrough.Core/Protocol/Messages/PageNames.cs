namespace CodeWalkthrough.Core.Protocol;

/// <summary>The wire spelling of <see cref="PageName"/>.</summary>
public static class PageNames {
  public const string CHAT = "chat";
  public const string STEP = "step";

  public static string ToWire(PageName page) => page == PageName.Chat ? CHAT : STEP;

  public static bool TryParse(string? value, out PageName page) {
    page = PageName.Chat;
    if (value == CHAT) {
      return true;
    }

    if (value != STEP) {
      return false;
    }

    page = PageName.Step;
    return true;
  }
}
