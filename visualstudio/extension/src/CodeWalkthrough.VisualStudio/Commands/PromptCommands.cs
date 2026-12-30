using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Dialogs;
using CodeWalkthrough.VisualStudio.Host;
using CodeWalkthrough.VisualStudio.Localization;
using Microsoft.VisualStudio.Shell;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.VisualStudio.Commands;

/// <summary>The commands that ask the user something before they ask the host.</summary>
internal sealed class PromptCommands(AsyncPackage package, HostProcess host)
{
    public async Task ReplyToStepAsync()
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var text = TextPrompt.Ask(Text.ReplyTitle, Text.ReplyPrompt, false);
        if (text is not null)
        {
            await RequestAsync(MethodNames.REPLY_TO_STEP, ExtensionMessages.ReplyToStep(text));
        }
    }

    public async Task ChooseVoiceAsync()
    {
        var result = await RequestAsync(MethodNames.VOICES, []);
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var voice = PickThrough(Text.VoiceTitle, JsonLine.Read<PickerStep>(result));
        if (voice is not null)
        {
            await RequestAsync(MethodNames.VOICE_CHOOSE, ExtensionMessages.VoiceChoose(voice.Value));
        }
    }

    public async Task SetApiKeyAsync()
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var provider = await PickProviderAsync(Text.ApiKeyPickSet);
        if (provider is null)
        {
            return;
        }

        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var key = TextPrompt.Ask(Text.ApiKeyTitle, Text.ApiKeyPrompt(provider.Label), true);
        if (key is not null)
        {
            await RequestAsync(MethodNames.API_KEY_SET, ExtensionMessages.ApiKeySet(provider.Value, key));
        }
    }

    public async Task ClearApiKeyAsync()
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var provider = await PickProviderAsync(Text.ApiKeyPickClear);
        if (provider is not null)
        {
            await RequestAsync(MethodNames.API_KEY_CLEAR, ExtensionMessages.ApiKeyClear(provider.Value));
        }
    }

    /// <summary>Shows one list after another, as each pick leads to; null when one is cancelled.</summary>
    private static PickerOption? PickThrough(string title, PickerStep? first)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        PickerOption? picked = null;
        for (var step = first; step is not null; step = step.After(picked))
        {
            picked = OptionPicker.Pick(title, step);
            if (picked is null)
            {
                return null;
            }
        }

        return picked;
    }

    /// <summary>Picks a provider on the UI thread, and stays there for the key prompt that follows.</summary>
    private async Task<PickerOption?> PickProviderAsync(string prompt)
    {
        var result = await RequestAsync(MethodNames.API_PROVIDERS, []);
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        return OptionPicker.Pick(Text.ApiKeyTitle, new PickerStep(prompt, null, false, PickerOption.FromProviders(result!)));
    }

    private Task<JToken?> RequestAsync(string method, JObject parameters) =>
        host.RequestAsync(method, parameters, package.DisposalToken);
}
