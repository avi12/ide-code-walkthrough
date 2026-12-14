using System.Collections.Generic;
using CodeWalkthrough.Core.Protocol;

namespace CodeWalkthrough.VisualStudio.Commands;

/// <summary>The menu commands that are just a <c>command</c> notification to the host.</summary>
internal static class HostCommandTable
{
    public static IReadOnlyDictionary<int, string> Commands { get; } = new Dictionary<int, string>
    {
        [CommandIds.Next] = CommandNames.NEXT,
        [CommandIds.Previous] = CommandNames.PREVIOUS,
        [CommandIds.Cancel] = CommandNames.CANCEL,
        [CommandIds.Reset] = CommandNames.RESET,
        [CommandIds.NarrateStep] = CommandNames.NARRATE,
        [CommandIds.ShowStep] = CommandNames.SHOW_STEP,
        [CommandIds.ToggleEditorHighlight] = CommandNames.TOGGLE_EDITOR,
        [CommandIds.RefreshAgents] = CommandNames.REFRESH_AGENTS,
        [CommandIds.ClearRecents] = CommandNames.CLEAR_RECENTS
    };
}
