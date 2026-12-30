using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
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
        MethodNames.CONTEXT => services.State.UpdateAsync(JsonLine.Read<WalkthroughContext>(parameters)!),
        MethodNames.NOTIFY => services.Notifier.ShowAsync(JsonLine.Read<Notification>(parameters)!),
        MethodNames.OPEN_EXTERNAL => OpenExternalAsync(parameters),
        _ => throw new UnknownMethodException(method)
    };

    public async Task<JToken?> HandleRequestAsync(string method, JObject parameters)
    {
        var name = parameters.Value<string>(ParameterNames.NAME) ?? string.Empty;
        switch (method)
        {
            case MethodNames.SECRETS_GET:
                return services.Secrets.Get(name);
            case MethodNames.SECRETS_STORE:
                services.Secrets.Store(name, parameters.Value<string>(ParameterNames.VALUE) ?? string.Empty);
                return null;
            case MethodNames.SECRETS_DELETE:
                services.Secrets.Delete(name);
                return null;
            case MethodNames.OFFER:
                return await services.Notifier.OfferAsync(
                    parameters.Value<string>(ParameterNames.MESSAGE) ?? string.Empty,
                    parameters.Value<string>(ParameterNames.ACTION) ?? string.Empty);
            default:
                throw new UnknownMethodException(method);
        }
    }

    private async Task PostToPageAsync(JObject parameters)
    {
        var message = parameters[ParameterNames.MESSAGE];
        if (PageOf(parameters) is not { } page || message is null)
        {
            return;
        }

        await services.JoinableTaskFactory.SwitchToMainThreadAsync();
        services.Pages.Get(page).Post(JsonLine.Print(message));
    }

    private async Task ShowWindowAsync(JObject parameters)
    {
        if (PageOf(parameters) is not { } page)
        {
            return;
        }

        await services.ToolWindows.ShowAsync(page, parameters.Value<bool?>(ParameterNames.FOCUS_PROMPT) ?? false);
    }

    private Task ShowInEditorAsync(JObject parameters) =>
        EditorShowRequest.From(parameters) is { } request ? services.Editor.ShowAsync(request) : Task.CompletedTask;

    private Task OpenExternalAsync(JObject parameters)
    {
        services.Browser.Open(parameters.Value<string>(ParameterNames.URL));
        return Task.CompletedTask;
    }

    private static PageName? PageOf(JObject parameters) => PageNames.Parse(parameters.Value<string>(ParameterNames.PAGE));
}
