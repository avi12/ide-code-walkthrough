using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Commands;
using CodeWalkthrough.VisualStudio.Editor;
using CodeWalkthrough.VisualStudio.Services;
using CodeWalkthrough.VisualStudio.ToolWindows;
using CodeWalkthrough.VisualStudio.WebPages;
using Microsoft.VisualStudio.Threading;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.VisualStudio.Host;

/// <summary>Hands each host-to-extension message of visualstudio/PROTOCOL.md to the part of the package that owns it.</summary>
internal sealed class HostMessageRouter(HostRouterServices services) : IProtocolHandler
{
    public Task HandleNotificationAsync(string method, JObject parameters) => method switch
    {
        MethodNames.PAGE_POST => PostToPageAsync(parameters),
        MethodNames.WINDOW_SHOW => ShowWindowAsync(parameters),
        MethodNames.EDITOR_SHOW => ShowInEditorAsync(parameters),
        MethodNames.EDITOR_CLEAR => services.Editor.ClearAsync(),
        MethodNames.CONTEXT => services.State.UpdateAsync(WalkthroughContext.From(parameters)),
        MethodNames.NOTIFY => services.Notifier.ShowAsync(Notification.From(parameters)),
        MethodNames.OPEN_EXTERNAL => OpenExternalAsync(parameters),
        _ => throw new UnknownMethodException(method)
    };

    public Task<JToken?> HandleRequestAsync(string method, JObject parameters)
    {
        var name = parameters.Value<string>(ParameterNames.NAME) ?? string.Empty;
        switch (method)
        {
            case MethodNames.SECRETS_GET:
                var value = services.Secrets.Get(name);
                return Task.FromResult<JToken?>(value is null ? JValue.CreateNull() : new JValue(value));
            case MethodNames.SECRETS_STORE:
                services.Secrets.Store(name, parameters.Value<string>(ParameterNames.VALUE) ?? string.Empty);
                return Task.FromResult<JToken?>(null);
            case MethodNames.SECRETS_DELETE:
                services.Secrets.Delete(name);
                return Task.FromResult<JToken?>(null);
            case MethodNames.OFFER:
                return OfferAsync(parameters);
            default:
                throw new UnknownMethodException(method);
        }
    }

    private async Task<JToken?> OfferAsync(JObject parameters) => new JValue(await services.Notifier.OfferAsync(
        parameters.Value<string>(ParameterNames.MESSAGE) ?? string.Empty,
        parameters.Value<string>(ParameterNames.ACTION) ?? string.Empty));

    private async Task PostToPageAsync(JObject parameters)
    {
        var message = parameters[ParameterNames.MESSAGE];
        if (!PageNames.TryParse(parameters.Value<string>(ParameterNames.PAGE), out var page) || message is null)
        {
            return;
        }

        await services.JoinableTaskFactory.SwitchToMainThreadAsync();
        services.Pages.Get(page).Post(JsonLine.Print(message));
    }

    private async Task ShowWindowAsync(JObject parameters)
    {
        if (!PageNames.TryParse(parameters.Value<string>(ParameterNames.PAGE), out var page))
        {
            return;
        }

        await services.ToolWindows.ShowAsync(page, parameters.Value<bool?>(ParameterNames.FOCUS_PROMPT) ?? false);
    }

    private Task ShowInEditorAsync(JObject parameters)
    {
        var request = EditorShowRequest.From(parameters);
        return request is null ? Task.CompletedTask : services.Editor.ShowAsync(request);
    }

    private Task OpenExternalAsync(JObject parameters)
    {
        services.Browser.Open(parameters.Value<string>(ParameterNames.URL));
        return Task.CompletedTask;
    }
}
