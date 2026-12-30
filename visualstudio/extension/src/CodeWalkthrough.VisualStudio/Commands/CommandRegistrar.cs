using System;
using System.Collections.Generic;
using System.ComponentModel.Design;
using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Localization;
using Microsoft.VisualStudio.Shell;

namespace CodeWalkthrough.VisualStudio.Commands;

/// <summary>Binds every command of CodeWalkthrough.vsct to its action (microsoft/VSSDK-Extensibility-Samples, Commands).</summary>
internal sealed class CommandRegistrar(CommandServices services)
{
    /// <summary>The commands that are just a <c>command</c> notification to the host, and the name it carries.</summary>
    private static readonly Dictionary<int, string> HostCommands = new()
    {
        [CommandIds.Next] = "next",
        [CommandIds.Previous] = "previous",
        [CommandIds.Cancel] = "cancel",
        [CommandIds.Reset] = "reset",
        [CommandIds.NarrateStep] = "narrate",
        [CommandIds.ShowStep] = "showStep",
        [CommandIds.ToggleEditorHighlight] = "toggleEditor",
        [CommandIds.RefreshAgents] = "refreshAgents",
        [CommandIds.ClearRecents] = "clearRecents"
    };

    public void Register(OleMenuCommandService commandService)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        foreach (var command in HostCommands)
        {
            var name = command.Value;
            Add(commandService, command.Key, $"Command {name}", () => services.Host.NotifyAsync(MethodNames.COMMAND, ExtensionMessages.Command(name)));
        }

        Add(commandService, CommandIds.Ask, "Ask", AskAsync);
        Add(commandService, CommandIds.ReplyToStep, "Reply to Step", services.Prompts.ReplyToStepAsync);
        Add(commandService, CommandIds.ChooseVoice, "Choose Narration Voice", services.Prompts.ChooseVoiceAsync);
        Add(commandService, CommandIds.SetApiKey, "Set API Key", services.Prompts.SetApiKeyAsync);
        Add(commandService, CommandIds.ClearApiKey, "Clear API Key", services.Prompts.ClearApiKeyAsync);
        Add(commandService, CommandIds.OpenSettings, "Open Settings", services.Settings.OpenAsync);
        Add(commandService, CommandIds.ShowChatWindow, "Show Chat", () => services.ToolWindows.ShowAsync(PageName.Chat, true));
        Add(commandService, CommandIds.ShowStepWindow, "Show Step", () => services.ToolWindows.ShowAsync(PageName.Step, false));

        Query(commandService, CommandIds.Next, command => command.Enabled = services.State.Current.CanNext);
        Query(commandService, CommandIds.Previous, command => command.Enabled = services.State.Current.CanPrevious);
        Query(commandService, CommandIds.ToggleEditorHighlight, command => command.Checked = services.State.Current.IsEditorShown);
    }

    private async Task AskAsync()
    {
        await services.JoinableTaskFactory.SwitchToMainThreadAsync();
        var selection = services.Selection.Read();
        await services.Host.NotifyAsync(MethodNames.ASK, ExtensionMessages.Ask(selection));
    }

    private void Add(OleMenuCommandService commandService, int id, string description, Func<Task> action)
    {
        var command = new OleMenuCommand((_, _) => services.Work.Start(description, action), new CommandID(PackageGuids.CommandSet, id));
        if (CommandTexts.Of(id) is { } text)
        {
            command.Text = text;
        }

        commandService.AddCommand(command);
    }

    private static void Query(OleMenuCommandService commandService, int id, Action<OleMenuCommand> update)
    {
        if (commandService.FindCommand(new CommandID(PackageGuids.CommandSet, id)) is OleMenuCommand command)
        {
            command.BeforeQueryStatus += (_, _) => update(command);
        }
    }
}
