using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Localization;

namespace CodeWalkthrough.VisualStudio.Infrastructure;

/// <summary>The user-facing strings that appear in more than one place.</summary>
internal static class ProductText
{
    public static string DisplayName => Text.ManifestDisplayName;

    public static string ChatCaption => Text.WindowChat;

    public static string StepCaption => Text.WindowStep;

    public static string HostNotRunning => Text.HostNotRunning(DisplayName);

    /// <summary>The name of a page's tool window: its caption, and what a screen reader says for it.</summary>
    public static string CaptionOf(PageName page) => page == PageName.Chat ? ChatCaption : StepCaption;

    /// <summary>What a screen reader says after the name of a page's tool window.</summary>
    public static string HelpOf(PageName page) => page == PageName.Chat ? Text.WindowChatTip : Text.WindowStepTip;
}
