using System;
using CodeWalkthrough.Core.Protocol;

namespace CodeWalkthrough.VisualStudio.ToolWindows;

/// <summary>Which tool window shows which page, in both directions.</summary>
internal static class ToolWindowTypes
{
    public static Type Of(PageName page) => page == PageName.Chat ? typeof(ChatToolWindow) : typeof(StepToolWindow);

    public static PageName? PageOf(Type toolWindowType)
    {
        if (toolWindowType == typeof(ChatToolWindow))
        {
            return PageName.Chat;
        }

        return toolWindowType == typeof(StepToolWindow) ? PageName.Step : null;
    }

    public static PageName? PageOf(Guid toolWindowGuid)
    {
        if (toolWindowGuid == typeof(ChatToolWindow).GUID)
        {
            return PageName.Chat;
        }

        return toolWindowGuid == typeof(StepToolWindow).GUID ? PageName.Step : null;
    }
}
