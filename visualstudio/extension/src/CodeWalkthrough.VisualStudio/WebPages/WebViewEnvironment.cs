using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using CodeWalkthrough.Core.Storage;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Localization;
using Microsoft.VisualStudio.Threading;
using Microsoft.Web.WebView2.Core;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>The one WebView2 environment both pages share, with its user data folder under %LOCALAPPDATA%.</summary>
internal sealed class WebViewEnvironment
{
    private readonly AsyncLazy<CoreWebView2Environment> environment;
    private readonly OutputLog log;

    public WebViewEnvironment(JoinableTaskFactory joinableTaskFactory, OutputLog log)
    {
        this.log = log;
        environment = new AsyncLazy<CoreWebView2Environment>(CreateAsync, joinableTaskFactory);
    }

    public Task<CoreWebView2Environment> GetAsync() => environment.GetValueAsync();

    private async Task<CoreWebView2Environment> CreateAsync()
    {
        UseBundledLoader();
        var dataFolder = StorageLocations.WebViewDataFolder;
        Directory.CreateDirectory(dataFolder);
        var options = new CoreWebView2EnvironmentOptions { Language = UiText.LanguageTag };
        return await CoreWebView2Environment.CreateAsync(null, dataFolder, options);
    }

    /// <summary>The loader ships under runtimes\win-*\native; another extension may have loaded one first.</summary>
    private void UseBundledLoader()
    {
        var isArm64 = RuntimeInformation.ProcessArchitecture == Architecture.Arm64;
        try
        {
            CoreWebView2Environment.SetLoaderDllFolderPath(InstallLayout.WebViewLoaderFolder(InstallFolder.Path, isArm64));
        }
        catch (InvalidOperationException exception)
        {
            log.Write($"Using the WebView2 loader already in the process: {exception.Message}");
        }
    }
}
